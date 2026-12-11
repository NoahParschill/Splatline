// Client side of a multiplayer match. Looks like a Sim to the Game (players, events, points,
// ballistics, grenades, humanCmd, step), but the server is the authority:
//  - the local player is predicted with the same Actor code and gently corrected towards the
//    server position for the last acknowledged command (no rubber-banding for small errors),
//  - remote players are interpolated between snapshots, shown NET.interpDelay in the past,
//  - balls and grenades are re-simulated locally from 'shot'/'grenadeThrow' events (the physics
//    is deterministic), so paint flies smoothly; eliminations only ever come from the server.
import * as THREE from 'three';
import { Events } from '../core/Events.js';
import { Rng } from '../core/Rng.js';
import { emptyCmd } from '../core/Sim.js';
import { createArena } from '../world/Arena.js';
import { Actor } from '../actor/Actor.js';
import { Ballistics } from '../weapon/Ballistics.js';
import { Grenades } from '../weapon/Grenades.js';
import { GUN_ORDER } from '../weapon/Guns.js';
import { Points } from '../ui/Points.js';
import { NET, P, packCmd, vec } from './Protocol.js';

export function netUrl(loc = globalThis.location) {
  return `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.host}/net`;
}

// Thin WebSocket wrapper with a message queue (messages are applied inside the fixed step).
export class NetClient {
  constructor(url = netUrl()) {
    this.url = url;
    this.inbox = [];
    this.listeners = new Map();
    this.open = false;
    this.rtt = 0;
  }

  connect(timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url);
      this.ws = ws;
      const timer = setTimeout(() => { reject(new Error('connection timed out')); try { ws.close(); } catch { /* */ } }, timeoutMs);
      ws.onopen = () => { clearTimeout(timer); this.open = true; this._ping = setInterval(() => this.send({ t: 'ping', at: performance.now() }), 2000); resolve(this); };
      ws.onerror = () => { clearTimeout(timer); reject(new Error('could not reach the game server')); };
      ws.onclose = () => { this.open = false; clearInterval(this._ping); this.emit('close', {}); };
      ws.onmessage = (e) => {
        let m;
        try { m = JSON.parse(e.data); } catch { return; }
        if (m.t === 'pong') { const r = performance.now() - m.at; this.rtt = this.rtt ? this.rtt * 0.8 + r * 0.2 : r; return; }
        if (m.t === 'snap') this.inbox.push(m);
        this.emit(m.t, m);
      };
    });
  }

  // Resolves with the first message of one of the given types.
  wait(types, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { done(); reject(new Error('no answer from the game server')); }, timeoutMs);
      const fns = types.map((t) => [t, (m) => { done(); resolve(m); }]);
      const done = () => { clearTimeout(timer); for (const [t, f] of fns) this.off(t, f); };
      for (const [t, f] of fns) this.on(t, f);
    });
  }

  send(obj) { if (this.open) this.ws.send(JSON.stringify(obj)); }
  on(t, f) { if (!this.listeners.has(t)) this.listeners.set(t, new Set()); this.listeners.get(t).add(f); }
  off(t, f) { this.listeners.get(t)?.delete(f); }
  emit(t, m) { for (const f of [...(this.listeners.get(t) || [])]) f(m); }
  close() { this.open = false; clearInterval(this._ping); try { this.ws?.close(); } catch { /* */ } }
}

export class NetSim {
  constructor(client, welcome) {
    this.client = client;
    this.net = true;
    this.code = welcome.code;
    this.meId = welcome.you;
    this.isHost = !!welcome.host;
    this.mode = welcome.mode;
    this.botsSetting = welcome.bots;
    this.difficulty = welcome.difficulty;
    this.arena = createArena();
    this.occ = this.arena.occluders;
    this.events = new Events();
    this.ballistics = new Ballistics(this.occ, this.events);
    this.grenades = new Grenades(this.occ, this.events, new Rng(77));
    this.points = new Points(0, { mode: this.mode });
    this.players = [];
    this.ai = [];
    this.time = 0;
    this.tick = 0;
    this.roundStartTime = 0;
    this.humanCmd = emptyCmd();
    this.seq = 0;
    this.history = [];         // { seq, pos } predicted positions of the local player
    this.offset = null;        // server time - local time
    this.forceSpawn = true;
    this.stats = { snaps: 0, corrections: 0, snapsDropped: 0 };
    client.on('host', () => { this.isHost = true; });
    this.applyRoster(welcome.roster);
    this.applySnap(welcome.snap);
  }

  get ffa() { return this.mode === 'ffa'; }
  get me() { return this.players[this.meId]; }

  applyRoster(roster) {
    for (const r of roster) {
      let a = this.players[r.id];
      if (!a) {
        a = new Actor({ id: r.id, team: r.team, name: r.name, color: r.color, rng: new Rng(1000 + r.id) });
        a.netBuf = [];
        a.alive = false;
        this.players[r.id] = a;
      }
      a.name = r.name; a.team = r.team; a.color = r.color; a.human = r.human; a.left = r.left;
      if (r.left && a.alive) a.bench(this.time);
    }
    this.rosterVersion = (this.rosterVersion || 0) + 1;
    this.onRoster?.();
  }

  setDifficulty(level) { if (this.isHost) this.client.send({ t: 'cfg', difficulty: level }); }
  configure(cfg) { if (this.isHost) this.client.send({ t: 'cfg', ...cfg }); }
  leave() { this.client.close(); }

  step(dt) {
    this.time += dt;
    this.tick++;
    while (this.client.inbox.length) this.applySnap(this.client.inbox.shift());
    const me = this.me;

    // 1. local prediction
    if (me && me.alive) {
      const shot = me.tick(this.humanCmd, dt, this.occ, this.time);
      if (shot) {
        const ball = this.ballistics.spawn(me, shot.origin, shot.dir, shot.speed, me.color);
        this.events.emit('shot', { actor: me, origin: shot.origin, dir: shot.dir, ball });
      }
    } else if (me) { me.yaw = this.humanCmd.yaw; me.pitch = this.humanCmd.pitch; }
    this.seq++;
    this.client.send({ t: 'cmd', s: this.seq, c: packCmd(this.humanCmd) });
    if (me) { this.history.push({ seq: this.seq, pos: me.pos.clone() }); if (this.history.length > 180) this.history.shift(); }
    const h = this.humanCmd;
    h.jump = false; h.reload = false; h.nextWeapon = false; h.weaponSlot = -1; h.grenade = false; h.slide = false;

    // 2. remote players
    if (this.offset !== null) this.interpolate(this.time + this.offset - NET.interpDelay);

    // 3. cosmetic paint
    this.ballistics.step(dt, this.players);
    this.grenades.step(dt, this.players, (ev) => {
      for (const s of ev.splats) this.events.emit('splat', { ball: null, point: s.point, normal: s.normal, box: s.box, color: ev.color, grenade: true });
    });
  }

  applySnap(s) {
    this.stats.snaps++;
    if (s.roster) this.applyRoster(s.roster);
    const off = s.time - this.time;
    this.offset = this.offset === null || Math.abs(off - this.offset) > 0.5 ? off : this.offset + (off - this.offset) * 0.05;
    // events first: they happened before this state
    for (const e of s.ev || []) this.applyEvent(e);
    const pts = this.points;
    pts.score = s.sc.score; pts.kills = s.sc.kills; pts.rounds = s.sc.rounds; pts.winner = s.sc.winner; pts.target = s.sc.target;
    pts.round = s.round;
    pts.feed = s.sc.feed.map(([t, shooter, target, zone]) => ({ t, shooter, target, zone }));
    this.roundStartTime = this.time - s.roundT;
    for (const row of s.p) {
      const a = this.players[row[P.id]];
      if (!a) continue;
      if (a === this.me) this.reconcile(row, s.acks ? s.acks[this.meId] : undefined);
      else { a.netBuf.push({ t: s.time, row }); if (a.netBuf.length > 30) a.netBuf.shift(); }
    }
  }

  applyEvent(e) {
    const A = (id) => this.players[id];
    switch (e.k) {
      case 'shot': {
        if (e.o === this.meId) return;               // predicted locally already
        const a = A(e.o); if (!a) return;
        const origin = vec(e.p), dir = vec(e.d);
        const ball = this.ballistics.spawn(a, origin, dir, e.s, a.color);
        a.lastShotTime = this.time;
        this.events.emit('shot', { actor: a, origin, dir, ball, remote: true });
        return;
      }
      case 'elimination': {
        const target = A(e.tg), shooter = A(e.sh); if (!target || !shooter) return;
        const point = vec(e.p);
        if (target.alive) target.eliminate(this.time);
        target.lastHitTime = this.time;
        target.splats.push({ point, color: shooter.color, zone: e.z });
        this.events.emit('elimination', { target, shooter, zone: e.z, point, dir: vec(e.d) });
        return;
      }
      case 'bounce': case 'shieldBlock': {
        const target = A(e.tg), shooter = A(e.sh); if (!target || !shooter) return;
        this.events.emit(e.k, { target, shooter, point: vec(e.p) });
        return;
      }
      case 'roundStart':
        this.ballistics.clear(); this.grenades.clear(); this.forceSpawn = true;
        for (const a of this.players) if (a) a.netBuf.length = 0;
        this.events.emit('roundStart', { round: e.round });
        return;
      case 'roundEnd': this.events.emit('roundEnd', { winner: e.winner, timeout: e.timeout }); return;
      case 'matchEnd': this.events.emit('matchEnd', { winner: A(e.winner), kills: e.kills }); return;
      case 'respawn': if (e.id === this.meId) this.forceSpawn = true; return;
      case 'grenadeThrow': { const a = A(e.o); if (a) this.grenades.spawn(a, vec(e.p), vec(e.v)); return; }
      default:
    }
  }

  // Local player: server is right about life, position (for the acked command) and inventory.
  reconcile(row, ack) {
    const me = this.me;
    const alive = !!(row[P.flags] & 1);
    const spos = new THREE.Vector3(row[P.x], row[P.y], row[P.z]);
    if (alive && (!me.alive || this.forceSpawn)) {
      me.spawn({ pos: spos, yaw: row[P.yaw], index: -1 }, this.time);
      me.weaponId = GUN_ORDER[row[P.weapon]] || me.weaponId;
      this.history.length = 0;
      this.forceSpawn = false;
      this.humanCmd.yaw = me.yaw; this.humanCmd.pitch = 0;
      this.events.emit('respawn', { actor: me });
    } else if (!alive && me.alive) {
      me.bench(this.time);
    } else if (alive && ack !== undefined) {
      const i = this.history.findIndex((h) => h.seq === ack);
      if (i >= 0) {
        const err = spos.clone().sub(this.history[i].pos);
        this.history.splice(0, i + 1);
        const len = err.length();
        if (len > 2.5) { me.pos.add(err); me.prevPos.copy(me.pos); this.stats.corrections++; }
        else if (len > 0.03) {
          err.multiplyScalar(0.35);
          me.pos.add(err);
          for (const h of this.history) h.pos.add(err);
          this.stats.corrections++;
        }
      }
    }
    me.shieldUntil = this.time + row[P.shield];
    me.grenades = row[P.grenades];
    me.joining = !!(row[P.flags] & 8);
    me.respawnAt = row[P.respawnIn] >= 0 ? this.time + row[P.respawnIn] : 0;
    me.stats.eliminations = row[P.elims]; me.stats.deaths = row[P.deaths];
    const a = me.ammo;
    if (!a.isReloading && row[P.reload] === 0 && Math.abs(a.mag - row[P.mag]) > 3) { a.mag = row[P.mag]; a.reserve = row[P.reserve]; }
  }

  interpolate(t) {
    for (const a of this.players) {
      if (!a || a === this.me) continue;
      const buf = a.netBuf;
      if (!buf.length) continue;
      while (buf.length > 2 && buf[1].t <= t) buf.shift();
      let A = buf[0], B = buf[1] || buf[0];
      let k = B.t > A.t ? (t - A.t) / (B.t - A.t) : 1;
      k = Math.max(0, Math.min(1, k));
      const ra = A.row, rb = B.row;
      a.prevPos.copy(a.pos);
      const alive = !!(rb[P.flags] & 1);
      const wasAlive = a.alive;
      a.pos.set(ra[P.x] + (rb[P.x] - ra[P.x]) * k, ra[P.y] + (rb[P.y] - ra[P.y]) * k, ra[P.z] + (rb[P.z] - ra[P.z]) * k);
      if (alive && !wasAlive) { a.prevPos.copy(a.pos); a.splats.length = 0; a.states.state = 'idle'; }
      let dy = rb[P.yaw] - ra[P.yaw];
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      a.yaw = ra[P.yaw] + dy * k;
      a.pitch = ra[P.pitch] + (rb[P.pitch] - ra[P.pitch]) * k;
      if (!alive && wasAlive) a.bench(this.time);
      a.alive = alive;
      a.sprinting = !!(rb[P.flags] & 2);
      a.onGround = !!(rb[P.flags] & 4);
      a.joining = !!(rb[P.flags] & 8);
      a.crouch = rb[P.crouch]; a.slideBlend = rb[P.slide]; a.ads = rb[P.ads];
      a.weaponId = GUN_ORDER[rb[P.weapon]] || a.weaponId;
      if (alive) a.states.state = rb[P.state];
      a.shieldUntil = this.time + rb[P.shield];
      const m = rb[P.mantle];
      a.mantle = m ? { kind: m[0], t: m[1], dur: m[2] } : null;
      a.ammo.reloading = rb[P.reload];
      a.vel.set(rb[P.vx], rb[P.vy], rb[P.vz]);
      const cos = Math.cos(a.yaw), sin = Math.sin(a.yaw);
      a.localVel = { x: a.vel.x * cos - a.vel.z * sin, z: -(a.vel.x * sin + a.vel.z * cos) };
      a.grenades = rb[P.grenades];
      a.respawnAt = rb[P.respawnIn] >= 0 ? this.time + rb[P.respawnIn] : 0;
      a.stats.eliminations = rb[P.elims]; a.stats.deaths = rb[P.deaths];
    }
  }
}
