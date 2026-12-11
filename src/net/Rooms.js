// Authoritative multiplayer rooms (runs in Node next to the static file server). Each room owns
// one Sim. Connections are anything with send(string) — real WebSockets in server.js, plain
// objects in tests. Rooms are found by a 4-digit code; nobody needs an open port because the
// clients reach this server through the same address that serves the game (e.g. a tunnel).
import { Sim, FFA, emptyCmd } from '../core/Sim.js';
import { TICK_DT } from '../core/Loop.js';
import { MAX_HUMANS, MAX_BOTS } from '../world/Materials.js';
import { mapId } from '../world/Arena.js';
import { NET, applyCmd, packEvent, randomCode, rosterOf, snapshotOf } from './Protocol.js';

const EVENT_TYPES = ['shot', 'elimination', 'bounce', 'shieldBlock', 'roundStart', 'roundEnd', 'matchEnd', 'respawn', 'grenadeThrow', 'swing', 'deflect', 'damage', 'armorBreak', 'pickup', 'revive', 'bleedOut'];
const cleanName = (n, fallback) => (String(n || '').replace(/[<>&"'`]/g, '').trim().slice(0, 12) || fallback);
// Lag compensation: the [[playerId, shownTime], ...] a client sends with firing commands.
const viewOf = (v) => {
  if (!Array.isArray(v) || !v.length) return null;
  const out = new Map();
  for (const e of v.slice(0, 8)) {
    if (!Array.isArray(e)) continue;
    const id = Number(e[0]), t = Number(e[1]);
    if (Number.isInteger(id) && id >= 0 && Number.isFinite(t)) out.set(id, t);
  }
  return out.size ? out : null;
};
const clampInt = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : d; };

class Room {
  constructor(code, opts, random) {
    this.code = code;
    this.random = random;
    this.conns = new Map();     // conn -> player id
    this.host = null;
    this.mode = opts.mode === 'ffa' ? 'ffa' : 'coop';
    this.bots = clampInt(opts.bots, 1, MAX_BOTS, 2);
    this.difficulty = ['easy', 'normal', 'hard'].includes(opts.difficulty) ? opts.difficulty : 'normal';
    this.map = mapId(opts.map);
    this.hitMode = opts.hitMode === 'hp' ? 'hp' : 'one';
    this.powerups = opts.powerups !== false;
    this.acc = 0;
    this.snapAcc = 0;
    this.lastActive = 0;
  }

  get capacity() { return this.mode === 'ffa' ? FFA.players : MAX_HUMANS; }

  // (Re)starts the match with the given human names (in id order).
  build(names) {
    this.sim = new Sim({ seed: Math.floor(this.random() * 2 ** 31), mode: this.mode, bots: this.bots, difficulty: this.difficulty, map: this.map, hitMode: this.hitMode, powerups: this.powerups, humans: names.map((name) => ({ name })) });
    this.events = [];
    this.rosterDirty = true;
    for (const type of EVENT_TYPES) this.sim.events.on(type, (e) => { const p = packEvent(type, e); if (p) this.events.push(p); });
    this.sim.events.on('playerJoin', () => { this.rosterDirty = true; });
    this.sim.events.on('playerLeave', () => { this.rosterDirty = true; });
    this.sim.netInputs = new Map();
    this.sim.enableLagCompensation();
  }

  welcome(conn) {
    const you = this.conns.get(conn);
    conn.send(JSON.stringify({ t: 'welcome', code: this.code, you, host: conn === this.host, mode: this.mode, bots: this.bots, difficulty: this.difficulty, map: this.map, hitMode: this.hitMode, powerups: this.powerups, roster: rosterOf(this.sim), snap: snapshotOf(this.sim, Object.fromEntries(this.sim.acks)) }));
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
      this.broadcast(snap);
    }
  }
}

export class Rooms {
  constructor({ random = Math.random } = {}) {
    this.random = random;
    this.rooms = new Map();    // code -> Room
    this.byConn = new Map();   // conn -> Room
  }

  handle(conn, raw) {
    let m;
    try { m = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return; }
    if (!m || typeof m !== 'object') return;
    const room = this.byConn.get(conn);
    if (m.t === 'cmd') {
      if (!room || !Array.isArray(m.c) || m.c.length < 6 || m.c.length > 7) return;
      const id = room.conns.get(conn);
      const a = room.sim.players[id];
      if (!a || a.left) return;
      let q = room.sim.netInputs.get(id);
      if (!q) room.sim.netInputs.set(id, (q = []));
      const cmd = emptyCmd(a.yaw);
      applyCmd(cmd, m.c.map((v) => Number(v) || 0));
      q.push({ s: m.s | 0, cmd, v: viewOf(m.v) });
      return;
    }
    if (m.t === 'ping') { conn.send(JSON.stringify({ t: 'pong', at: m.at })); return; }
    if (m.t === 'create') {
      if (room) this.disconnect(conn);
      if (this.rooms.size >= NET.maxRooms) return this.error(conn, 'server full');
      const code = randomCode(this.random, new Set(this.rooms.keys()));
      const r = new Room(code, m, this.random);
      r.build([cleanName(m.name, 'Player 1')]);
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
      if (!r) return this.error(conn, 'no game with that code');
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
      if (m.mode) room.mode = m.mode === 'ffa' ? 'ffa' : 'coop';
      if (m.bots !== undefined) room.bots = clampInt(m.bots, 1, MAX_BOTS, room.bots);
      if (m.difficulty && ['easy', 'normal', 'hard'].includes(m.difficulty)) room.difficulty = m.difficulty;
      if (m.map) room.map = mapId(m.map);
      if (m.hitMode) room.hitMode = m.hitMode === 'hp' ? 'hp' : 'one';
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
  step(dt) { for (const r of this.rooms.values()) r.step(dt); }
}
