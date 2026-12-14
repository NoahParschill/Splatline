import { Kayak } from '../world/Kayak.js';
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
import { Grenades, NADES, applyNadeEffects } from '../weapon/Grenades.js';
import { GUN_ORDER } from '../weapon/Guns.js';
import { Points } from '../ui/Points.js';
import { NET, P, POWER_KEYS, applyCmd, packCmd, vec, unpackNades } from './Protocol.js';
import { POWERUPS } from '../core/Pickups.js';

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
        if (m.t === 'welcome') this.inbox.length=0; // discard snapshots of the previous field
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

const ammoOf = (me) => ({ weapon: me.weaponId, mag: me.ammo.mag, reserve: me.ammo.reserve, reloading: me.ammo.isReloading });

import { paintDrop } from '../core/Streaks.js';
export class NetSim {
  constructor(client, welcome) {
    this.client = client;
    this.net = true;
    this.code = welcome.code;
    this.meId = welcome.you;
    this.isHost = !!welcome.host;
    this.mode = welcome.mode;
    this.caseSize=welcome.caseSize;
    this.botsSetting = welcome.bots;
    this.teamSizeSetting = welcome.teamSize || 0;
    this.difficulty = welcome.difficulty;
    this.hitMode = welcome.hitMode === 'hp' ? 'hp' : 'one';
    this.powerupsSetting = welcome.powerups !== false;
    this.revives = welcome.revives !== false;
    // power-up spots as the server shows them (see applySnap)
    this.pickups = { list: [], enabled: true, ready: (p, time) => this.pickups.enabled && !!p.type && time >= p.readyAt };
    this.arena = createArena(welcome.map);
    this.map = this.arena.map;
    this.kayak = this.map === 'sweden' ? new Kayak() : null;
    this.occ = this.arena.occluders;
    this.secrets = this.arena.secrets ?? null;   // shows the server's state (see applySnap)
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
    this.history = [];         // { seq, pos, c } local player after each command (+ the command)
    this.pending = new THREE.Vector3();   // correction still to be blended into the view
    this.forceSpawn = true;
    this.stats = { snaps: 0, corrections: 0, snaps2: 0, maxErr: 0, ammoFixes: 0 };
    this.ammoFixSeq = 0;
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
        a = new Actor({ id: r.id, team: r.team, name: r.name, color: r.color, rng: new Rng(1000 + r.id), kit: this.arena.kit });
        a.netBuf = [];
        a.alive = false;
        a.ceiling = this.arena.ceiling ?? 14;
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
    if (this.occ?.doors?.length) this.occ.updateDoors(this.players);
    this.time += dt;
    this.tick++;
    while (this.client.inbox.length) this.applySnap(this.client.inbox.shift());
    const me = this.me;

    // 1. local prediction. The command is quantised exactly like the server receives it, so the
    //    same Actor code gives the same result on both sides. While out, only the view is sent.
    const h = this.humanCmd;
    if (this.caseState?.locked || this.caseState?.winner != null) h.fire = h.grenade = false;
    const c = me && me.alive ? packCmd(h) : packCmd({ yaw: h.yaw, pitch: h.pitch });
    if (me && me.alive) {
      const shot = me.tick(this.cmdOf(c), dt, this.occ, this.time);
      if (shot && shot.melee) this.events.emit('swing', { actor: me, hit: false, blocked: false, local: true });
      else if (shot) {
        const ball = this.ballistics.spawn(me, shot.origin, shot.dir, shot.speed, me.color);
        const extra = shot.pellets ? shot.pellets.map((dir) => ({ dir, ball: this.ballistics.spawn(me, shot.origin, dir, shot.speed, me.color) })) : null;
        this.events.emit('shot', { actor: me, origin: shot.origin, dir: shot.dir, ball, extra });
      }
    } else if (me) { me.yaw = h.yaw; me.pitch = h.pitch; }
    this.seq++;
    // while the trigger is held, tell the server which moment of every other player we are
    // showing, so its hit test matches what we aimed at (lag compensation)
    if (c[4] & 1) this.client.send({ t: 'cmd', s: this.seq, c, v: this.viewTimes() });
    else this.client.send({ t: 'cmd', s: this.seq, c });
    if (me) {
      this.history.push({ seq: this.seq, pos: me.pos.clone().add(this.pending), c, ammo: ammoOf(me) });
      if (this.history.length > 240) this.history.shift();
      // blend outstanding corrections into the view over a few frames (no snapping)
      if (this.pending.lengthSq() > 1e-8) {
        const k = this.pending.length() > 0.6 ? 0.3 : 0.15;
        const step = this.pending.clone().multiplyScalar(k);
        if (this.pending.lengthSq() < 1e-6) step.copy(this.pending);
        me.pos.add(step); me.prevPos.add(step);
        this.pending.sub(step);
      }
    }
    h.scan = h.drone = h.rain = h.intercept = false; h.jump = false; h.reload = false; h.nextWeapon = false; h.weaponSlot = -1; h.grenade = false; h.nadeType = -1; h.slide = false;

    // 2. remote players
    this.interpolate(dt);

    // 3. cosmetic paint
    this.ballistics.step(dt, this.players);
    this.grenades.step(dt, this.players, (ev) => this.onBurst(ev));
  }

  onBurst(ev) {
    for (const s of ev.splats) this.events.emit('splat', { ball: null, point: s.point, normal: s.normal, box: s.box, color: ev.color, grenade: true });
    applyNadeEffects(ev, this.time);   // flash and freeze show at once here (the server decides the rest)
  }

  // A burst / cloud trap goes off here too, for the looks (the server decides who is out).
  trapBurst(trap, by) {
    const g = { id: this.grenades.nextId++, owner: by, type: trap.kind === 'cloud' ? 'smoke' : 'splat', color: by.color, pos: trap.pos.clone() };
    this.grenades.burst(g, this.players, (ev) => this.onBurst(ev));
  }

  applySnap(s) {
    this.stats.snaps++;
    this.caseState=s.caseState;
    this.rewards = s.rewards;
    this.drops = (s.drops || []).map(([id,kind,owner,color,x,y,z,start,end,height])=>({
      id,kind,owner,color,pos:new THREE.Vector3(x,y,z),start:this.time+start,end:this.time+end,height
    }));
    if (s.roster) this.applyRoster(s.roster);
    // events first: they happened before this state
    for (const e of s.ev || []) this.applyEvent(e);
    const pts = this.points;
    pts.score = s.sc.score; pts.kills = s.sc.kills; pts.rounds = s.sc.rounds; pts.winner = s.sc.winner; pts.target = s.sc.target;
    pts.round = s.round;
    pts.feed = s.sc.feed.map(([t, shooter, target, zone]) => ({ t, shooter, target, zone }));
    this.roundStartTime = this.time - s.roundT;
    this.kayak?.unpack(s.kayak,this.time);
    if (s.sec && this.secrets) this.secrets.unpack(s.sec, this.time);
    if (s.pk) {
      const L = this.pickups.list;
      s.pk.forEach(([x, z, ty, readyIn, en, y = 0], i) => {
        const p = L[i] || (L[i] = { id: i, pos: new THREE.Vector3(x, y, z), type: null, readyAt: 0 });
        p.pos.set(x, y, z); p.type = ty >= 0 ? POWERUPS[ty] : null; p.readyAt = this.time + readyIn;
        this.pickups.enabled = !!en;
      });
      L.length = s.pk.length;
    }
    for (const row of s.p) {
      const a = this.players[row[P.id]];
      if (!a) continue;
      if (a === this.me) this.reconcile(row, s.acks ? s.acks[this.meId] : undefined);
      else { a.netHidden = false; this.receive(a, row); }
    }
    // Enemies the server considers out of sight are not sent (anti-wallhack): only their status.
    // They stay hidden until they show up again, then start fresh (no slide from the old spot).
    for (const [id, alive, downed, elims, deaths] of s.hid || []) {
      const a = this.players[id];
      if (!a || a === this.me) continue;
      a.netHidden = true;
      a.netBuf.length = 0; a.netOff = undefined; a.netView = undefined;
      a.alive = !!alive; a.downed = !!downed;
      a.stats.eliminations = elims; a.stats.deaths = deaths;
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
        const extra = e.x ? e.x.map((d) => { const pd = vec(d); return { dir: pd, ball: this.ballistics.spawn(a, origin, pd, e.s, a.color) }; }) : null;
        a.lastShotTime = this.time;
        this.events.emit('shot', { actor: a, origin, dir, ball, extra, remote: true });
        return;
      }
      case 'swing': {
        if (e.o === this.meId) return;               // shown locally already
        const a = A(e.o); if (!a) return;
        a.lastShotTime = this.time;
        this.events.emit('swing', { actor: a, hit: !!e.h, blocked: !!e.b, remote: true });
        return;
      }
      case 'deflect': {
        const a = A(e.o); if (!a) return;
        const point = vec(e.p), dir = vec(e.d);
        const ball = e.s > 0 ? this.ballistics.spawn(a, point.clone().addScaledVector(dir, 0.2), dir, e.s, a.color) : null;
        this.events.emit('deflect', { actor: a, point, dir, speed: e.s, ball, clash: !!e.c, remote: true });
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
      case 'damage': {
        const target = A(e.tg), shooter = A(e.sh); if (!target || !shooter) return;
        target.hp = e.hp; target.lastDamage = this.time;
        this.events.emit('damage', { target, shooter, zone: e.z, point: vec(e.p), amount: e.a, hp: e.hp });
        return;
      }
      case 'armorBreak': { const target = A(e.tg), shooter = A(e.sh); if (target && shooter) { target.armor = 0; this.events.emit('armorBreak', { target, shooter, point: vec(e.p) }); } return; }
      case 'pickup': { const a = A(e.o); if (a) this.events.emit('pickup', { actor: a, type: POWERUPS[e.ty], spot: e.sp }); return; }
      case 'revive': { const a = A(e.o), by = A(e.by); if (a) { if (e.o === this.meId) this.forceSpawn = true; this.events.emit('revive', { actor: a, by }); } return; }
      case 'bleedOut': { const a = A(e.o); if (a) { a.downed = false; this.events.emit('bleedOut', { actor: a }); } return; }
      case 'secretOpen': {
        const passage = this.secrets?.get(e.ps), by = A(e.o);
        if (passage && by) this.events.emit('secretOpen', { passage, switch: this.secrets.get(e.sw), by });
        return;
      }
      case 'trapWarn': {
        const trap = this.secrets?.get(e.tr), by = A(e.o);
        if (trap && by) this.events.emit('trapWarn', { trap, switch: this.secrets.get(e.sw), by });
        return;
      }
      case 'trapFire': {
        const trap = this.secrets?.get(e.tr), by = A(e.o);
        if (!trap || !by) return;
        if (trap.kind === 'burst' || trap.kind === 'cloud') this.trapBurst(trap, by);
        this.events.emit('trapFire', { trap, by, victims: e.v.map(A).filter(Boolean) });
        return;
      }
      case 'paintDrop': if (A(e.o)) paintDrop(this,A(e.o),vec(e.p),e.kind); return;
      case 'grenadeThrow': { const a = A(e.o); if (a) this.grenades.spawn(a, vec(e.p), vec(e.v), NADES[e.ty] || 'splat'); return; }
      default:
    }
  }

  // [[id, time on that player's own timeline currently shown], ...] for the remote players.
  viewTimes() {
    const out = [];
    for (const a of this.players) {
      if (!a || a === this.me || a.left || a.netView === undefined) continue;
      out.push([a.id, Math.round((this.time + a.netView) * 1000) / 1000]);
    }
    return out;
  }

  cmdOf(c) { const cmd = emptyCmd(); applyCmd(cmd, c); return cmd; }

  // Local player: server is right about life, position (for the acked command) and inventory.
  reconcile(row, ack) {
    const me = this.me;
    const alive = !!(row[P.flags] & 1);
    const spos = new THREE.Vector3(row[P.x], row[P.y], row[P.z]);
    const warp=this.caseState?.warp||0;
    const swapped=warp>0 && this.lastCaseWarp!==warp;
    this.lastCaseWarp=warp;
    if(swapped && alive && me.alive && !this.forceSpawn){
      me.pos.copy(spos);me.prevPos.copy(spos);me.vel.set(row[P.vx],row[P.vy],row[P.vz]);
      me.mantle=null;me.slide=null;me.jumpBuf=0;
      this.history.length=0;this.pending.set(0,0,0);
    } else if (alive && (!me.alive || this.forceSpawn)) {
      // (re)spawn where the server has us after `ack`, then replay what we sent since (movement
      // only) so we stand exactly where the server will have us once those commands arrive
      me.spawn({ pos: spos, yaw: row[P.yaw], index: -1 }, this.time);
      me.vel.set(row[P.vx], row[P.vy], row[P.vz]);
      me.weaponId = GUN_ORDER[row[P.weapon]] || me.weaponId;
      this.pending.set(0, 0, 0);
      const replay = ack === undefined ? [] : this.history.filter((h) => h.seq > ack);
      this.history.length = 0;
      for (const h of replay) {
        const cmd = this.cmdOf(h.c);
        cmd.fire = false; cmd.grenade = false; cmd.reload = false;
        me.tick(cmd, 1 / 60, this.occ, this.time);
        this.history.push({ seq: h.seq, pos: me.pos.clone(), c: h.c, ammo: ammoOf(me) });
      }
      me.prevPos.copy(me.pos);
      this.forceSpawn = false;
      this.humanCmd.yaw = me.yaw; this.humanCmd.pitch = 0;
      this.events.emit('respawn', { actor: me });
    } else if (!alive && me.alive) {
      me.bench(this.time);
      this.pending.set(0, 0, 0);
    } else if (alive && ack !== undefined) {
      const i = this.history.findIndex((h) => h.seq === ack);
      if (i >= 0) {
        this.reconcileAmmo(row, ack, this.history[i].ammo);
        const err = spos.clone().sub(this.history[i].pos);
        this.history.splice(0, i + 1);
        const len = err.length();
        this.stats.maxErr = Math.max(this.stats.maxErr, len);
        if (len > 3) {
          // far off (e.g. pushed through a wall edge differently): jump, but only then
          me.pos.add(err).add(this.pending); me.prevPos.copy(me.pos);
          this.pending.set(0, 0, 0);
          for (const h of this.history) h.pos.add(err);
          this.stats.corrections++;
        } else if (len > 0.005) {
          this.pending.add(err);
          for (const h of this.history) h.pos.add(err);
          if (len > 0.05) this.stats.corrections++;
        }
      }
    }
    me.shieldUntil = this.time + row[P.shield];
    unpackNades(row[P.grenades], me);   // the selected kind stays this client's own choice
    if (row[P.frozen] > 0) me.slowUntil = Math.max(me.slowUntil, this.time + row[P.frozen]);
    else if(this.caseState?.used?.includes('phoenix'))me.slowUntil=-1;
    if(this.caseState?.used?.includes('phoenix') && !this.phoenixUsed)me.blindUntil=-1;
    this.phoenixUsed=this.caseState?.used?.includes('phoenix');
    me.joining = !!(row[P.flags] & 8);
    this.applyExtras(me, row);
    me.respawnAt = row[P.respawnIn] >= 0 ? this.time + row[P.respawnIn] : 0;
    me.stats.eliminations = row[P.elims]; me.stats.deaths = row[P.deaths];
  }

  // The server's magazine after command `ack` against what we predicted after that same command
  // (never against the current one: with the auto marker a dozen predicted shots can be under way).
  // Only when neither side was reloading there; a difference is added to the current magazine.
  // Predictions made before a fix are stale, so the next check waits for one made after it.
  reconcileAmmo(row, ack, then) {
    if (!then || ack <= this.ammoFixSeq || then.reloading || row[P.reload] !== 0) return;
    const me = this.me, a = me.ammo;
    if (GUN_ORDER[row[P.weapon]] !== then.weapon || then.weapon !== me.weaponId) return;
    const dm = row[P.mag] - then.mag, dr = row[P.reserve] - then.reserve;
    if (!dm && !dr) return;
    a.mag = Math.min(a.gun.magSize, Math.max(0, a.mag + dm));
    a.reserve = Math.max(0, a.reserve + dr);
    this.ammoFixSeq = this.seq;
    this.stats.ammoFixes++;
  }

  // HP, armour, power-ups and the downed state (team mode) as the server has them.
  applyExtras(a, row) {
    if (row[P.hp] === undefined) return;
    a.hp = row[P.hp]; a.armor = row[P.armor];
    const pw = row[P.power] || [];
    POWER_KEYS.forEach((k, i) => { a.power[k] = pw[i] > 0 ? this.time + pw[i] : -1; });
    const d = row[P.down];
    a.downed = !!(row[P.flags] & 32);
    if (d) { a.downUntil = this.time + d[0]; a.reviveT = d[1]; } else { a.reviveT = 0; }
  }

  // Each remote player has their own clock (see Protocol snapshot 'ts'). Per player we track
  // the offset to our clock for the fastest recent arrivals, how much later the rest typically
  // arrive (jitter), and show them that far in the past, so two states are always at hand.
  receive(a, row) {
    const ts = row[P.ts], buf = a.netBuf;
    const off = ts - this.time;
    if (a.netOff === undefined || Math.abs(off - a.netOff) > 1) { a.netOff = off; a.netJit = 0.02; a.netView = undefined; buf.length = 0; }
    else a.netOff = Math.max(off, a.netOff - 0.0004);
    a.netJit += ((a.netOff - off) - a.netJit) * 0.05;
    const last = buf[buf.length - 1];
    if (last && ts <= last.t) { last.row = row; return; }   // no new movement: newest state wins
    buf.push({ t: ts, row });
    if (buf.length > 40) buf.shift();
  }

  interpolate(dt) {
    for (const a of this.players) {
      if (!a || a === this.me || a.netOff === undefined) continue;
      const delay = Math.min(0.4, Math.max(NET.interpDelay, 1 / NET.snapHz + 2.5 * a.netJit));
      const target = a.netOff - delay;
      // the shown clock may run at most 6 % fast/slow while it adapts, so it never jumps
      const buf = a.netBuf;
      if (!buf.length) continue;
      const starving = this.time + (a.netView ?? 0) > buf[buf.length - 1].t;
      const rate = starving ? 0.3 : 0.06;        // out of data: fall back faster
      if (a.netView === undefined || Math.abs(target - a.netView) > 0.5) a.netView = target;
      else a.netView += Math.max(-rate * dt, Math.min(0.06 * dt, target - a.netView));
      const t = this.time + a.netView;
      while (buf.length > 2 && buf[1].t <= t) buf.shift();
      let A = buf[0], B = buf[1] || buf[0];
      let k = B.t > A.t ? (t - A.t) / (B.t - A.t) : 1;
      k = Math.max(0, Math.min(1, k));
      const ra = A.row, rb = B.row;
      a.prevPos.copy(a.pos);
      const alive = !!(rb[P.flags] & 1);
      const wasAlive = a.alive;
      const goal = this._goal || (this._goal = new THREE.Vector3());
      goal.set(ra[P.x] + (rb[P.x] - ra[P.x]) * k, ra[P.y] + (rb[P.y] - ra[P.y]) * k, ra[P.z] + (rb[P.z] - ra[P.z]) * k);
      // ran out of snapshots (late packet): keep moving along the last velocity for a moment
      const over = Math.min(0.1, t - B.t);
      if (over > 0 && alive && (ra[P.flags] & 1)) goal.set(rb[P.x] + rb[P.vx] * over, rb[P.y], rb[P.z] + rb[P.vz] * over);
      // follow the target position; small differences (a guess that was a bit off) are eased
      // out over a few frames instead of popping, real teleports (respawn) are taken directly
      const d = goal.distanceTo(a.pos);
      if (!alive || !wasAlive || d > 2) a.pos.copy(goal);
      else {
        const expect = a.vel.length() * dt;
        if (d > expect + 0.02) a.pos.lerp(goal, Math.min(1, (expect + Math.min(0.08, 0.4 * (d - expect))) / d));
        else a.pos.copy(goal);
      }
      if (alive && !wasAlive) { a.prevPos.copy(a.pos); a.splats.length = 0; a.states.state = 'idle'; }
      let dy = rb[P.yaw] - ra[P.yaw];
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      a.yaw = ra[P.yaw] + dy * k;
      a.pitch = ra[P.pitch] + (rb[P.pitch] - ra[P.pitch]) * k;
      if (!alive && wasAlive) a.bench(this.time);
      a.alive = alive;
      a.flashOn = !!(rb[P.flags] & 64); a.headOn = !!(rb[P.flags] & 128); a.laserOn = !!(rb[P.flags] & 256);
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
      unpackNades(rb[P.grenades], a, true);
      this.applyExtras(a, rb);
      a.lean = ra[P.lean] + (rb[P.lean] - ra[P.lean]) * k;
      a.leftHand = !!(rb[P.flags] & 16);
      a.crouchH = rb[P.crouchH] ?? a.crouchH;
      if (a.lean) a.updateLean(this.occ); else { a.leanX = 0; a.leanZ = 0; }
      a.slowUntil = rb[P.frozen] > 0 ? this.time + rb[P.frozen] : -1;
      a.respawnAt = rb[P.respawnIn] >= 0 ? this.time + rb[P.respawnIn] : 0;
      a.stats.eliminations = rb[P.elims]; a.stats.deaths = rb[P.deaths];
    }
  }
}
