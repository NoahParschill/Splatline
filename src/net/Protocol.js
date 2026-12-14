// Multiplayer wire format (JSON over one WebSocket, relayed through the game's own web server, so
// nobody has to open a port: a cloudflared tunnel or any HTTPS host carries it).
//
// The server runs the authoritative Sim. Clients send their command ~60x per second, the server
// answers with snapshots (30 Hz) plus the gameplay events that happened since the last one.
//
// client -> server
//   { t: 'create', name, mode: 'coop'|'ffa', bots, teamSize, difficulty } -> 'welcome' with a 4-digit code
//   { t: 'join', code, name }                                        -> 'welcome' or 'error'
//   { t: 'cmd', s: seq, c: compactCmd }                              (every client tick)
//   { t: 'cfg', bots?, teamSize?, difficulty?, mode?, map? }         (host only; restarts the match)
//   { t: 'ping', at }                                                -> 'pong'
// server -> client
//   { t: 'welcome', code, you, host, mode, roster, snap }
//   { t: 'roster', roster }  { t: 'snap', ... }  { t: 'error', msg }  { t: 'pong', at }
import * as THREE from 'three';
import { GUN_ORDER } from '../weapon/Guns.js';
import { NADES } from '../weapon/Grenades.js';
import { POWERUPS } from '../core/Pickups.js';
import { TICK_DT } from '../core/Loop.js';

export const NET = {
  snapHz: 30,
  maxRooms: 200,
  codeDigits: 4,
  interpDelay: 0.1,   // s remote players are shown in the past (smooth interpolation)
};

const r3 = (v) => Math.round(v * 1000) / 1000;
const r2 = (v) => Math.round(v * 100) / 100;

// ---- commands -------------------------------------------------------------------------------
const CMD_BITS = ['fire', 'aim', 'crouch', 'sprint', 'slide', 'jump', 'reload', 'grenade', 'nextWeapon', 'fly', 'leanL', 'leanR', 'lefty', 'flash', 'head', 'laser', 'scan', 'drone', 'rain', 'intercept', 'autoClimb'];

export function packCmd(c) {
  let b = 0;
  CMD_BITS.forEach((k, i) => { if (c[k]) b |= 1 << i; });
  return [r3(c.moveX || 0), r3(c.moveY || 0), r3(c.yaw || 0), r3(c.pitch || 0), b, c.weaponSlot ?? -1, c.nadeType ?? -1];
}

// Writes a packed command into a Sim command. Edge flags are OR-ed in, so an edge that arrives
// between two server ticks is never lost (the Sim clears edges after each step).
export function applyCmd(target, p) {
  target.moveX = p[0]; target.moveY = p[1]; target.yaw = p[2]; target.pitch = p[3];
  CMD_BITS.forEach((k, i) => {
    const on = !!(p[4] & (1 << i));
    if (['slide', 'jump', 'reload', 'grenade', 'nextWeapon', 'scan', 'drone', 'rain', 'intercept'].includes(k)) { if (on) target[k] = true; } else target[k] = on;
  });
  if (p[5] >= 0) target.weaponSlot = p[5];
  if (p[6] >= 0 && p[6] < NADES.length) target.nadeType = p[6];
}

// Grenade stock in one number: the count of each kind (0..3) in base 4, the selected kind * 256.
export const packNades = (a) => NADES.reduce((v, k, i) => v + Math.min(3, a.nades[k]) * 4 ** i, 0) + 256 * Math.max(0, NADES.indexOf(a.nadeType));
export function unpackNades(v, a, withType = false) {
  NADES.forEach((k, i) => { a.nades[k] = Math.floor(v / 4 ** i) % 4; });
  if (withType) a.nadeType = NADES[Math.floor(v / 256) % 4];
}

// ---- roster / snapshots ---------------------------------------------------------------------
export function rosterOf(sim) {
  return sim.players.map((p) => ({ id: p.id, name: p.name, color: p.color, team: p.team, human: !!p.human, left: !!p.left }));
}

export function snapshotOf(sim, acks = null) {
  const t = sim.time;
  const players = [];
  for (const p of sim.players) {
    if (p.left) continue;
    const a = p.ammo;
    players.push([
      p.id, r3(p.pos.x), r3(p.pos.y), r3(p.pos.z), r3(p.yaw), r3(p.pitch),
      (p.alive ? 1 : 0) | (p.sprinting ? 2 : 0) | (p.onGround ? 4 : 0) | (p.joining ? 8 : 0) | (p.leftHand ? 16 : 0) | (p.downed ? 32 : 0) | (p.flashOn ? 64 : 0) | (p.headOn ? 128 : 0) | (p.laserOn ? 256 : 0),
      r2(p.crouch), r2(p.slideBlend), r2(p.ads),
      GUN_ORDER.indexOf(p.weaponId), p.states.state,
      r2(Math.max(0, p.shieldUntil - t)),
      p.mantle ? [p.mantle.kind, r2(p.mantle.t), r2(p.mantle.dur)] : 0,
      a.reloading > 0 ? Math.max(0.01, r2(a.reloading)) : 0, r3(p.vel.x), r3(p.vel.y), r3(p.vel.z),
      packNades(p), a.mag, a.reserve,
      p.respawnAt > 0 ? r2(Math.max(0, p.respawnAt - t)) : -1,
      p.stats.eliminations, p.stats.deaths,
      // the time this state belongs to: online humans on their own command timeline (so others
      // see them move exactly as smoothly as they played, however bursty their connection),
      // everybody else on the server clock
      r3(acks && acks[p.id] !== undefined ? acks[p.id] * TICK_DT : t),
      p.slowUntil > t ? r2(p.slowUntil - t) : 0,
      r2(p.lean), Math.round(p.hp), Math.round(p.armor),
      POWER_KEYS.map((k) => (p.power[k] > t ? r2(p.power[k] - t) : 0)),
      p.downed ? [r2(Math.max(0, p.downUntil - t)), r2(p.reviveT)] : 0,
      r2(p.crouchH),
    ]);
  }
  const pts = sim.points;
  return {
    t: 'snap', tick: sim.tick, time: r3(t), round: pts.round, roundT: r2(t - sim.roundStartTime),
    p: players, acks,
    pk: sim.pickups ? sim.pickups.list.map((k) => [r2(k.pos.x), r2(k.pos.z), k.type ? POWERUPS.indexOf(k.type) : -1, r2(Math.max(0, k.readyAt - t)), sim.pickups.enabled ? 1 : 0, r2(k.pos.y)]) : null,
    hm: sim.hitMode, drops: sim.streaks?.effects.length ? sim.streaks.pack(t) : undefined,
    kayak: sim.kayak?.pack(t),
    sec: sim.secrets ? sim.secrets.pack(t) : undefined,   // switches / passages / traps of the map (world/Secrets.js)
    sc: { score: pts.score, kills: pts.kills, rounds: pts.rounds, winner: pts.winner, target: pts.target, feed: pts.feed.slice(-5).map((f) => [f.t, f.shooter, f.target, f.zone]) },
  };
}

// Index of each field in a packed player row.
export const P = {
  id: 0, x: 1, y: 2, z: 3, yaw: 4, pitch: 5, flags: 6, crouch: 7, slide: 8, ads: 9, weapon: 10, state: 11,
  shield: 12, mantle: 13, reload: 14, vx: 15, vy: 16, vz: 17, grenades: 18, mag: 19, reserve: 20, respawnIn: 21,
  elims: 22, deaths: 23, ts: 24, frozen: 25, lean: 26, hp: 27, armor: 28, power: 29, down: 30, crouchH: 31,
};
export const POWER_KEYS = ['jetpack', 'shield', 'rapid'];

// ---- events ---------------------------------------------------------------------------------
const v3 = (v) => [r3(v.x), r3(v.y), r3(v.z)];
export const vec = (a) => new THREE.Vector3(a[0], a[1], a[2]);

// Converts Sim events to plain data (actors -> ids, vectors -> arrays). Returns null for events
// the clients do not need.
export function packEvent(type, e) {
  switch (type) {
    case 'paintDrop': return { k:type, o:e.owner.id, p:v3(e.pos), kind:e.kind };
    case 'shot': {   // x: directions of the other pellets of a shotgun shell
      const m = { k: type, o: e.actor.id, p: v3(e.origin), d: v3(e.dir), s: r2(e.ball.vel.length()), w: e.actor.weaponId };
      if (e.extra && e.extra.length) m.x = e.extra.map((p) => v3(p.dir));
      return m;
    }
    case 'elimination': return { k: type, tg: e.target.id, sh: e.shooter.id, z: e.zone, p: v3(e.point), d: v3(e.dir) };
    case 'swing': return { k: type, o: e.actor.id, h: e.hit ? 1 : 0, b: e.blocked ? 1 : 0 };
    case 'deflect': return { k: type, o: e.actor.id, p: v3(e.point), d: v3(e.dir), s: r2(e.speed || 0), c: e.clash ? 1 : 0 };
    case 'bounce': case 'shieldBlock': return { k: type, tg: e.target.id, sh: e.shooter.id, p: v3(e.point) };
    case 'roundStart': return { k: type, round: e.round };
    case 'roundEnd': return { k: type, winner: e.winner, timeout: !!e.timeout };
    case 'matchEnd': return { k: type, winner: e.winner.id, kills: e.kills };
    case 'respawn': return { k: type, id: e.actor.id };
    case 'damage': return { k: type, tg: e.target.id, sh: e.shooter.id, z: e.zone, p: v3(e.point), a: e.amount, hp: e.hp };
    case 'armorBreak': return { k: type, tg: e.target.id, sh: e.shooter.id, p: v3(e.point) };
    case 'pickup': return { k: type, o: e.actor.id, ty: POWERUPS.indexOf(e.type), sp: e.spot };
    case 'revive': return { k: type, o: e.actor.id, by: e.by.id };
    case 'bleedOut': return { k: type, o: e.actor.id };
    case 'secretOpen': return { k: type, ps: e.passage.id, sw: e.switch.id, o: e.by.id };
    case 'trapWarn': return { k: type, tr: e.trap.id, sw: e.switch.id, o: e.by.id };
    case 'trapFire': return { k: type, tr: e.trap.id, o: e.by.id, v: e.victims.map((p) => p.id) };
    case 'grenadeThrow': return { k: type, o: e.owner.id, p: v3(e.grenade.pos), v: v3(e.grenade.vel), ty: NADES.indexOf(e.grenade.type) };
    default: return null;
  }
}

export function randomCode(rng = Math.random, taken = new Set()) {
  for (let i = 0; i < 1000; i++) {
    const c = String(Math.floor(rng() * 10 ** NET.codeDigits)).padStart(NET.codeDigits, '0');
    if (!taken.has(c)) return c;
  }
  return null;
}
