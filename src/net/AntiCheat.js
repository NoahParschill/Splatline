// Server-side anti-cheat. The server already simulates everything itself (movement, ammo, fire
// rate, grenades, hits, power-ups), so a modified client can only send commands. This module guards
// what is left:
//  - message flooding: token buckets per connection (commands at about the tick rate, everything
//    else much slower); room codes cannot be guessed by trying many (join attempts per address)
//  - command values: anything out of range is clamped, NaN / Infinity replaced
//  - simulated time: a player is never simulated faster than real time (a flood of commands does
//    not make anyone move, fire or throw faster), see Sim.tickQueued / netBudget
//  - throw / fire rates: a second, independent check on top of the Actor's cooldowns
//  - wallhacks: every player only receives the enemies that could be visible to them (Room.step)
//  - aimbots: statistics per human player (snaps onto heads, inhuman headshot and hit rates)
// Strikes add up; past a limit the player is removed from the game with a message.
import * as THREE from 'three';
import { NADES } from '../weapon/Grenades.js';

export const AC = {
  cmdRate: 66, cmdBurst: 45,          // commands per second (60 Hz ticks), burst after a hiccup
  msgRate: 8, msgBurst: 20,           // all other messages (ping, cfg, create, join)
  joinWindow: 30, joinMax: 24,        // join / create attempts per address per 30 s (12 players can sit behind one address)
  failMax: 6,                         // wrong room codes per address per 30 s
  kickStrikes: 12,                    // strikes until removal (strikes decay: -1 per 10 s)
  throwsPer10s: 9,                    // grenades (cooldown 1 s: 10 s cannot hold more than ~10)
  cullNear: 7,                        // enemies closer than this are always sent (footsteps, sounds)
  cullLead: 0.35,                     // s of movement both sides may do before the next snapshot
};

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const fin = (v, d = 0) => (Number.isFinite(v) ? v : d);

// Clamps a decoded command in place. Returns the number of corrections (0 for a normal client).
export function sanitizeCmd(c) {
  let bad = 0;
  const lim = (v, lo, hi) => { const n = fin(v, 0); const r = Math.max(lo, Math.min(hi, n)); if (r !== v) bad++; return r; };
  c.moveX = lim(c.moveX, -1, 1); c.moveY = lim(c.moveY, -1, 1);
  const l = Math.hypot(c.moveX, c.moveY); if (l > 1.0001) { c.moveX /= l; c.moveY /= l; }
  if (!Number.isFinite(c.yaw) || Math.abs(c.yaw) > 1e4) { bad++; c.yaw = 0; } else c.yaw = wrap(c.yaw);
  c.pitch = lim(c.pitch, -1.5, 1.5);
  if (c.weaponSlot !== -1 && !(Number.isInteger(c.weaponSlot) && c.weaponSlot >= 0 && c.weaponSlot <= 2)) { bad++; c.weaponSlot = -1; }
  if (c.nadeType !== -1 && !(Number.isInteger(c.nadeType) && c.nadeType >= 0 && c.nadeType < NADES.length)) { bad++; c.nadeType = -1; }
  return bad;
}

class Bucket {
  constructor(rate, burst) { this.rate = rate; this.burst = burst; this.tokens = burst; this.t = null; }
  take(now) {
    if (this.t !== null) this.tokens = Math.min(this.burst, this.tokens + (now - this.t) * this.rate);
    this.t = now;
    if (this.tokens < 1) return false;
    this.tokens--;
    return true;
  }
}

export class AntiCheat {
  constructor({ now = () => performance.now() / 1000, log = (m) => console.log(m) } = {}) {
    this.now = now;
    this.log = log;
    this.conns = new WeakMap();   // conn -> { cmd, msg, strikes, lastDecay, reasons }
    this.addrs = new Map();       // address -> { joins: [t], fails: [t] }
    this.players = new Map();     // `${roomCode}:${id}` -> per player stats (aim)
  }

  state(conn) {
    let s = this.conns.get(conn);
    if (!s) { s = { cmd: new Bucket(AC.cmdRate, AC.cmdBurst), msg: new Bucket(AC.msgRate, AC.msgBurst), strikes: 0, lastDecay: this.now(), reasons: {} }; this.conns.set(conn, s); }
    return s;
  }

  // Returns false when the message must be dropped.
  allow(conn, type) {
    const s = this.state(conn), now = this.now();
    if (type === 'cmd') {
      if (s.cmd.take(now)) return true;
      this.strike(conn, 'command flood', 0.05);
      return false;
    }
    if (s.msg.take(now)) return true;
    this.strike(conn, 'message flood', 0.5);
    return false;
  }

  addr(conn) {
    const a = conn.addr || 'local';
    let r = this.addrs.get(a);
    if (!r) { r = { joins: [], fails: [] }; this.addrs.set(a, r); }
    const t = this.now();
    r.joins = r.joins.filter((x) => t - x < AC.joinWindow);
    r.fails = r.fails.filter((x) => t - x < AC.joinWindow);
    if (this.addrs.size > 5000) this.addrs.clear();
    return r;
  }

  // join / create: limited per address (guessing room codes, rejoining for fresh grenades)
  allowJoin(conn) {
    const r = this.addr(conn);
    if (r.joins.length >= AC.joinMax || r.fails.length >= AC.failMax) {
      if (!r.warned || this.now() - r.warned > AC.joinWindow) { r.warned = this.now(); this.log(`[anticheat] ${conn.addr || 'local'}: too many join attempts`); }
      return false;
    }
    r.joins.push(this.now());
    return true;
  }
  joinFailed(conn) { this.addr(conn).fails.push(this.now()); }

  // Adds `w` strikes. Returns true when the connection has to be removed.
  strike(conn, reason, w = 1) {
    const s = this.state(conn), now = this.now();
    s.strikes = Math.max(0, s.strikes - Math.floor((now - s.lastDecay) / 10));
    if (now - s.lastDecay >= 10) s.lastDecay = now;
    s.strikes += w;
    s.reasons[reason] = (s.reasons[reason] || 0) + 1;
    if (s.reasons[reason] === 1 || s.reasons[reason] % 50 === 0) this.log(`[anticheat] ${conn.addr || 'local'} ${conn.playerName || ''}: ${reason} (strikes ${s.strikes.toFixed(1)})`);
    if (s.strikes >= AC.kickStrikes && !s.kicked) { s.kicked = reason; return true; }
    return false;
  }
  kicked(conn) { return this.conns.get(conn)?.kicked || null; }

  // ---- aim statistics (per human player of a room) -------------------------------------------
  stats(room, id) {
    const k = `${room.code}:${id}`;
    let s = this.players.get(k);
    if (!s) { s = { shots: 0, hits: 0, heads: 0, elims: 0, snaps: [], lastYaw: null, turn: [], flagged: 0 }; this.players.set(k, s); }
    return s;
  }
  forget(room) { for (const k of [...this.players.keys()]) if (k.startsWith(`${room.code}:`)) this.players.delete(k); }

  // A command was simulated: remember how far the view turned (to recognise snaps).
  onCmd(room, id, yaw) {
    const s = this.stats(room, id);
    const d = s.lastYaw === null ? 0 : Math.abs(wrap(yaw - s.lastYaw));
    s.lastYaw = yaw;
    s.turn.push(d); if (s.turn.length > 3) s.turn.shift();
  }

  // Shot fired by a human: tag the ball with the turn of the last 3 commands (50 ms).
  onShot(room, actor, ball) {
    const s = this.stats(room, actor.id);
    s.shots++;
    if (ball) ball.acTurn = s.turn.reduce((a, b) => a + b, 0);
  }

  // A ball of a human hit a player. Returns a reason when the player looks like an aimbot.
  onHit(room, shooter, ball, zone, time) {
    const s = this.stats(room, shooter.id);
    s.hits++;
    if (zone === 'head') s.heads++;
    // snap: the view jumped more than 35 degrees within 50 ms and the ball went into a head
    if (zone === 'head' && (ball?.acTurn || 0) > 0.6) s.snaps.push(time);
    s.snaps = s.snaps.filter((t) => time - t < 90);
    if (s.snaps.length >= 7) return `snap headshots (${s.snaps.length} in 90 s)`;
    if (s.hits >= 40 && s.heads / s.hits > 0.85) return `headshot rate ${Math.round((100 * s.heads) / s.hits)} %`;
    if (s.shots >= 80 && s.hits / s.shots > 0.92 && s.heads / s.hits > 0.5) return `accuracy ${Math.round((100 * s.hits) / s.shots)} %`;
    return null;
  }
}

// ---- wallhack protection: which enemies may a player know about right now? --------------------
// Potentially visible: line of sight from the viewer's eye (and a little to its sides and above,
// for the movement both sides can make before the next snapshot) to the enemy's head, chest or
// legs (also where it will be shortly). Close enemies are always sent (you hear them).
const _e = new THREE.Vector3(), _t = new THREE.Vector3(), _s = new THREE.Vector3();
export function maybeVisible(occ, viewer, target) {
  if (!target.alive) return true;
  const dx = target.pos.x - viewer.pos.x, dz = target.pos.z - viewer.pos.z;
  const d = Math.hypot(dx, dz);
  if (d < AC.cullNear) return true;
  const eye = viewer.eye(_e);
  const sx = -dz / d, sz = dx / d;   // sideways
  const lead = AC.cullLead;
  const eyes = [[0, 0, 0], [sx * 0.7, 0, sz * 0.7], [-sx * 0.7, 0, -sz * 0.7], [0, 0.35, 0],
    [viewer.vel.x * lead, 0, viewer.vel.z * lead]];
  const h = target.bodyHeight;
  const pts = [];
  for (const [ox, oz] of [[0, 0], [target.vel.x * lead, target.vel.z * lead], [sx * 0.45, sz * 0.45], [-sx * 0.45, -sz * 0.45]]) {
    for (const y of [h + 0.12, h * 0.62, 0.35]) pts.push([target.pos.x + ox + (target.leanX || 0), target.pos.y + y, target.pos.z + oz + (target.leanZ || 0)]);
  }
  for (const [ex, ey, ez] of eyes) {
    _s.set(eye.x + ex, eye.y + ey, eye.z + ez);
    for (const p of pts) if (occ.lineOfSight(_s, _t.set(p[0], p[1], p[2]))) return true;
  }
  return false;
}
