// Authoritative multiplayer rooms (runs in Node next to the static file server). Each room owns
// one Sim. Connections are anything with send(string) — real WebSockets in server.js, plain
// objects in tests. Rooms are found by a 4-digit code; nobody needs an open port because the
// clients reach this server through the same address that serves the game (e.g. a tunnel).
import { slotsFor } from '../core/Undercover.js';
import { Sim, ffaSlots, emptyCmd } from '../core/Sim.js';
import { TICK_DT } from '../core/Loop.js';
import { MAX_HUMANS, MAX_BOTS } from '../world/Materials.js';
import { mapId, isLargeMap } from '../world/Arena.js';
import { NET, P, applyCmd, packEvent, randomCode, rosterOf, snapshotOf } from './Protocol.js';
import { AntiCheat, maybeVisible, sanitizeCmd } from './AntiCheat.js';

const EVENT_TYPES = ['paintDrop', 'shot', 'elimination', 'bounce', 'shieldBlock', 'roundStart', 'roundEnd', 'matchEnd', 'respawn', 'grenadeThrow', 'swing', 'deflect', 'damage', 'armorBreak', 'pickup', 'revive', 'bleedOut', 'secretOpen', 'trapWarn', 'trapFire'];
const cleanName = (n, fallback) => (String(n || '').replace(/[<>&"'`]/g, '').trim().slice(0, 12) || fallback);
// Lag compensation: the [[playerId, shownTime], ...] a client sends with firing commands.
const viewOf = (v) => {
  if (!Array.isArray(v) || !v.length) return null;
  const out = new Map();
  for (const e of v.slice(0, 12)) {
    if (!Array.isArray(e)) continue;
    const id = Number(e[0]), t = Number(e[1]);
    if (Number.isInteger(id) && id >= 0 && Number.isFinite(t)) out.set(id, t);
  }
  return out.size ? out : null;
};
const AC_KICK = 100;   // weight of a statistics finding: removal at once
const clampInt = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : d; };

class Room {
  constructor(code, opts, random, ac = null, onCheat = null) {
    this.code = code;
    this.ac = ac;
    this.onCheat = onCheat;      // (playerId, reason): an aimbot was recognised
    this.lastCfg = -1e9;
    this.random = random;
    this.conns = new Map();     // conn -> player id
    this.host = null;
    this.mode = ['ffa','undercover'].includes(opts.mode) ? opts.mode : 'coop';
    this.caseSize=slotsFor(opts.caseSize);
    this.bots = clampInt(opts.bots, 1, MAX_BOTS, 2);
    this.teamSize = clampInt(opts.teamSize, 0, 6, 0);
    this.difficulty = ['easy', 'normal', 'hard'].includes(opts.difficulty) ? opts.difficulty : 'normal';
    this.map = mapId(opts.map);
    this.hitMode = opts.hitMode === 'hp' ? 'hp' : 'one';
    this.powerups = opts.powerups !== false;
    this.revives = opts.revives !== false;
    this.acc = 0;
    this.snapAcc = 0;
    this.lastActive = 0;
  }

  // humans the room takes: all slots in free for all (12 on large maps), else the team size (or 4)
  get capacity() { if(this.mode==='undercover')return this.caseSize; return this.mode === 'ffa' ? ffaSlots(isLargeMap(this.map)) : this.teamSize ? Math.min(MAX_HUMANS, this.teamSize) : MAX_HUMANS; }

  // (Re)starts the match with the given human names (in id order).
  build(names) {
    this.sim = new Sim({ seed: Math.floor(this.random() * 2 ** 31), mode: this.mode, caseSize:this.caseSize, bots: this.bots, teamSize: this.teamSize, difficulty: this.difficulty, map: this.map, hitMode: this.hitMode, powerups: this.powerups, revives: this.revives, humans: names.map((name) => ({ name })) });
    this.events = [];
    this.rosterDirty = true;
    for (const type of EVENT_TYPES) this.sim.events.on(type, (e) => { const p = packEvent(type, e); if (p) this.events.push(p); });
    this.sim.events.on('playerJoin', () => { this.rosterDirty = true; });
    this.sim.events.on('playerLeave', () => { this.rosterDirty = true; });
    this.sim.netInputs = new Map();
    this.sim.enableLagCompensation();
    if (this.ac) {
      this.ac.forget(this);
      const human = (a) => a && a.human && !a.left;
      this.sim.events.on('shot', (e) => { if (human(e.actor)) { this.ac.onShot(this, e.actor, e.ball); for (const x of e.extra || []) if (x.ball) x.ball.acTurn = e.ball?.acTurn; } });
      this.sim.events.on('hit', (e) => {
        if (!human(e.shooter) || !e.ball || e.ball.acCounted) return;
        e.ball.acCounted = true;
        const why = this.ac.onHit(this, e.shooter, e.ball, e.zone, this.sim.time);
        if (why) this.onCheat?.(e.shooter.id, why);
      });
      this.sim.events.on('cheat', (e) => this.onCheat?.(e.actor.id, e.reason, e.weight ?? 1));
    }
  }

  welcome(conn) {
    const you = this.conns.get(conn);
    conn.send(JSON.stringify({ t: 'welcome', code: this.code, you, host: conn === this.host, mode: this.mode, caseSize:this.caseSize, bots: this.bots, teamSize: this.teamSize, difficulty: this.difficulty, map: this.map, hitMode: this.hitMode, powerups: this.powerups, revives: this.revives, roster: rosterOf(this.sim), snap: { ...snapshotOf(this.sim, Object.fromEntries(this.sim.acks)), caseState:this.sim.caseGame?.view(this.sim.players[you]), rewards:this.sim.streaks.state(this.sim.players[you],this.sim) } }));
  }

  // Wallhack protection: each player gets only the enemies it could possibly see (see AntiCheat).
  // A dead player in team mode sees what its living teammates see (no calling out positions from
  // the spectator camera); in free-for-all a dead player sees everyone.
  sendCulled(snap) {
    const sim = this.sim, occ = sim.occ, cache = new Map();
    const seen = (viewers, target) => viewers.some((v) => {
      const k = v.id * 64 + target.id;
      if (!cache.has(k)) cache.set(k, maybeVisible(occ, v, target));
      return cache.get(k);
    });
    for (const [c, id] of this.conns) {
      const me = sim.players[id];
      let viewers = null;   // null: sees everything
      if (this.cull !== false && me && !me.left) {
        if (me.alive) viewers = [me];
        else if (!sim.ffa) {
          const mates = sim.players.filter((p) => p && !p.left && p.alive && p.team === me.team);
          if (mates.length) viewers = mates;
        }
      }
      let out = snap;
      if (viewers) {
        const rows = [], hid = [];
        for (const row of snap.p) {
          const t = sim.players[row[P.id]];
          const enemy = t && t !== me && (sim.ffa || t.team !== me.team);
          if (!enemy || !t.alive || seen(viewers, t)) rows.push(row);
          else hid.push([t.id, 1, t.downed ? 1 : 0, t.stats.eliminations, t.stats.deaths]);
        }
        if (hid.length) out = { ...snap, p: rows, hid };
      }
      try { c.send(JSON.stringify({ ...out, caseState:sim.caseGame?.view(me), rewards:sim.streaks.state(me,sim) })); } catch { /* closed */ }
    }
  }

  broadcast(obj) {
    const s = JSON.stringify(obj);
    for (const c of this.conns.keys()) { try { c.send(s); } catch { /* closed */ } }
  }

  step(dt) {
    this.acc = Math.min(this.acc + dt, TICK_DT * 10);
    while (this.acc >= TICK_DT) { this.sim.step(TICK_DT); this.acc -= TICK_DT; }
    this.snapAcc += dt;
    if (this.snapAcc >= 1 / NET.snapHz) {
      this.snapAcc = 0;
      const snap = snapshotOf(this.sim, Object.fromEntries(this.sim.acks));
      snap.ev = this.events; this.events = [];
      if (this.rosterDirty) { snap.roster = rosterOf(this.sim); this.rosterDirty = false; }
      this.sendCulled(snap);
    }
  }
}

export class Rooms {
  constructor({ random = Math.random, antiCheat = {}, cull = true } = {}) {
    this.random = random;
    this.cull = cull;          // send each player only the enemies they could see (anti-wallhack)
    this.clock = 0;            // seconds stepped (real time on the server, simulated time in tests)
    this.ac = antiCheat === false ? null : new AntiCheat({ now: () => this.clock, ...antiCheat });
    this.rooms = new Map();    // code -> Room
    this.byConn = new Map();   // conn -> Room
  }

  handle(conn, raw) {
    let m;
    try { m = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return; }
    if (!m || typeof m !== 'object') return;
    const ac = this.ac;
    if (ac) {
      if (ac.kicked(conn)) return;
      if (!ac.allow(conn, m.t === 'cmd' ? 'cmd' : 'msg')) { if (ac.kicked(conn)) this.kick(conn, ac.kicked(conn)); return; }
    }
    const room = this.byConn.get(conn);
    if(m.t==='case'){
      if(room?.sim.caseGame)room.sim.caseGame.action(room.sim.players[room.conns.get(conn)],m.action);
      return;
    }
    if (m.t === 'cmd') {
      if (!room || !Array.isArray(m.c) || m.c.length < 6 || m.c.length > 7) return;
      const id = room.conns.get(conn);
      const a = room.sim.players[id];
      if (!a || a.left) return;
      let q = room.sim.netInputs.get(id);
      if (!q) room.sim.netInputs.set(id, (q = []));
      if (q.length > 120) return;   // nobody is that far behind: drop, the budget would not run it anyway
      const cmd = emptyCmd(a.yaw);
      applyCmd(cmd, m.c.map((v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; }));
      if (ac) {
        const bad = sanitizeCmd(cmd);
        if (bad && ac.strike(conn, 'invalid command values', 0.5)) return this.kick(conn, 'invalid command values');
        ac.onCmd(room, id, cmd.yaw);
      }
      q.push({ s: m.s | 0, cmd, v: viewOf(m.v) });
      return;
    }
    if (m.t === 'ping') { conn.send(JSON.stringify({ t: 'pong', at: m.at })); return; }
    if ((m.t === 'create' || m.t === 'join') && ac && !ac.allowJoin(conn)) {
      if (ac.kicked(conn)) return this.kick(conn, ac.kicked(conn));
      return this.error(conn, 'too many attempts, wait a moment');
    }
    if (m.t === 'create') {
      if (room) this.disconnect(conn);
      if (this.rooms.size >= NET.maxRooms) return this.error(conn, 'server full');
      const code = randomCode(this.random, new Set(this.rooms.keys()));
      const r = new Room(code, m, this.random, this.ac, (pid, why, w) => this.onCheat(r, pid, why, w));
      r.cull = this.cull;
      r.build([cleanName(m.name, 'Player 1')]);
      conn.playerName = cleanName(m.name, 'Player 1');
      r.conns.set(conn, 0);
      r.host = conn;
      this.rooms.set(code, r);
      this.byConn.set(conn, r);
      r.welcome(conn);
      return;
    }
    if (m.t === 'join') {
      if (room) this.disconnect(conn);
      const r = this.rooms.get(String(m.code || '').trim());
      if (!r) { ac?.joinFailed(conn); return this.error(conn, 'no game with that code'); }
      conn.playerName = cleanName(m.name, 'Player');
      if (r.sim.humans.length >= r.capacity) return this.error(conn, 'game is full');
      const a = r.sim.addHuman(cleanName(m.name, `Player ${r.sim.humans.length + 1}`));
      if (!a) return this.error(conn, 'game is full');
      r.conns.set(conn, a.id);
      this.byConn.set(conn, r);
      r.welcome(conn);
      return;
    }
    if (m.t === 'cfg') {
      if (!room || conn !== room.host) return;
      // every change restarts the match (fresh grenades, positions): not more than every 3 s
      const now = this.clock;
      if (now - room.lastCfg < 3) return this.error(conn, 'wait a moment before changing the game again');
      room.lastCfg = now;
      if((m.mode||room.mode)==='undercover' && slotsFor(m.caseSize??room.caseSize)<room.conns.size)return this.error(conn,'Too many players for this case');
      if(m.caseSize!==undefined)room.caseSize=slotsFor(m.caseSize);
      if (m.mode) room.mode = ['ffa','undercover'].includes(m.mode) ? m.mode : 'coop';
      if (m.bots !== undefined) room.bots = clampInt(m.bots, 1, MAX_BOTS, room.bots);
      if (m.teamSize !== undefined) room.teamSize = clampInt(m.teamSize, 0, 6, room.teamSize);
      if (m.difficulty && ['easy', 'normal', 'hard'].includes(m.difficulty)) room.difficulty = m.difficulty;
      if (m.map) room.map = mapId(m.map);
      if (m.hitMode) room.hitMode = m.hitMode === 'hp' ? 'hp' : 'one';
      if (typeof m.revives === 'boolean') room.revives = m.revives;
      if (m.powerups !== undefined) room.powerups = !!m.powerups;
      // restart with everybody still connected (ids are re-assigned in join order)
      const conns = [...room.conns.keys()].slice(0, room.capacity);
      const names = conns.map((c) => room.sim.players[room.conns.get(c)].name);
      for (const c of [...room.conns.keys()]) if (!conns.includes(c)) { this.error(c, 'game is full'); room.conns.delete(c); this.byConn.delete(c); }
      room.build(names);
      conns.forEach((c, i) => room.conns.set(c, i));
      for (const c of conns) room.welcome(c);
    }
  }

  // A player recognised as cheating (by the statistics or the Sim's guards).
  onCheat(room, playerId, reason, weight = AC_KICK) {
    for (const [c, id] of room.conns) {
      if (id !== playerId) continue;
      if (this.ac.strike(c, reason, weight)) this.kick(c, reason);
    }
  }

  kick(conn, reason) {
    this.error(conn, `Removed by anti-cheat: ${reason}`);
    this.disconnect(conn);
    try { conn.close?.(4001, 'anti-cheat'); } catch { /* closed */ }
  }

  error(conn, msg) { try { conn.send(JSON.stringify({ t: 'error', msg })); } catch { /* closed */ } }

  disconnect(conn) {
    const room = this.byConn.get(conn);
    if (!room) return;
    this.byConn.delete(conn);
    const id = room.conns.get(conn);
    room.conns.delete(conn);
    room.sim.removeHuman(id);
    room.sim.netInputs.delete(id);
    room.sim.acks.delete(id);
    if (room.conns.size === 0) { this.rooms.delete(room.code); return; }
    if (room.host === conn) {
      room.host = room.conns.keys().next().value;
      try { room.host.send(JSON.stringify({ t: 'host' })); } catch { /* closed */ }
    }
  }

  // Advances every room by real elapsed time (called from the server loop).
  step(dt) { this.clock += dt; for (const r of this.rooms.values()) r.step(dt); }
}
