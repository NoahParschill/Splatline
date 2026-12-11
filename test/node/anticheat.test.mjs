// Online anti-cheat: command values, floods, join spam, the grenade cap and the wallhack culling.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Rooms } from '../../src/net/Rooms.js';
import { NetSim } from '../../src/net/NetSim.js';
import { packCmd } from '../../src/net/Protocol.js';
import { emptyCmd } from '../../src/core/Sim.js';
import { sanitizeCmd, maybeVisible } from '../../src/net/AntiCheat.js';
import { TICK_DT } from '../../src/core/Loop.js';


const quiet = { log() {} };
const client = () => { const c = { inbox: [], closed: false, send(s) { c.inbox.push(JSON.parse(s)); }, close() { c.closed = true; } }; return c; };

test('anti-cheat: command values are clamped, NaN and out-of-range slots removed', () => {
  const c = { ...emptyCmd(), moveX: 9, moveY: 9, yaw: 7, pitch: -4, weaponSlot: 17, nadeType: 99 };
  assert.ok(sanitizeCmd(c) >= 5);
  assert.ok(Math.hypot(c.moveX, c.moveY) <= 1.0001);
  assert.ok(Math.abs(c.yaw) <= Math.PI && c.pitch === -1.5);
  assert.equal(c.weaponSlot, -1); assert.equal(c.nadeType, -1);
  const ok = { ...emptyCmd(), moveX: 0.3, yaw: 1, weaponSlot: 1, nadeType: 0 };
  assert.equal(sanitizeCmd(ok), 0, 'a normal command is untouched');
});

test('anti-cheat: a command flood with the grenade bit does not throw faster and gets kicked', () => {
  const rooms = new Rooms({ random: () => 0.42, antiCheat: quiet });
  const host = client();
  rooms.handle(host, JSON.stringify({ t: 'create', name: 'Host', mode: 'ffa', map: 'yard' }));
  const code = host.inbox[0].code;
  const cheat = client();
  rooms.handle(cheat, JSON.stringify({ t: 'join', code, name: 'Cheat' }));
  for (let i = 0; i < 400; i++) rooms.step(TICK_DT);
  let throws = 0, seq = 0;
  for (let t = 0; t < 300; t++) {
    for (let k = 0; k < 10; k++) { const c = emptyCmd(0); c.grenade = true; c.nadeType = seq % 4; rooms.handle(cheat, JSON.stringify({ t: 'cmd', s: ++seq, c: packCmd(c) })); }
    rooms.step(TICK_DT);
    for (const m of host.inbox.splice(0)) for (const e of m.ev || []) if (e.k === 'grenadeThrow') throws++;
  }
  assert.ok(throws <= 5, `throws in 5 s: ${throws}`);
  assert.ok(cheat.closed, 'flooding client removed');
  assert.match(cheat.inbox.filter((m) => m.t === 'error').at(-1).msg, /anti-cheat/);
});

test('anti-cheat: room codes cannot be guessed / rejoined in a loop', () => {
  const rooms = new Rooms({ random: () => 0.42, antiCheat: quiet });
  const host = client();
  rooms.handle(host, JSON.stringify({ t: 'create', name: 'Host', mode: 'coop' }));
  let wrong = 0;
  const g = client(); g.addr = '1.2.3.4';
  for (let i = 0; i < 40; i++) {
    rooms.handle(g, JSON.stringify({ t: 'join', code: String(1000 + i), name: 'G' }));
    if (g.inbox.at(-1).msg === 'no game with that code') wrong++;
    rooms.step(0.2);   // within the message rate
  }
  assert.ok(wrong <= 6, `code guesses answered: ${wrong}`);
  assert.match(g.inbox.at(-1).msg, /too many attempts/);
});

test('anti-cheat: enemies behind walls are not sent, close or visible ones are', () => {
  const rooms = new Rooms({ random: () => 0.42, antiCheat: quiet });
  const A = client(), B = client();
  rooms.handle(A, JSON.stringify({ t: 'create', name: 'A', mode: 'ffa', map: 'yard' }));
  const w = A.inbox[0];
  rooms.handle(B, JSON.stringify({ t: 'join', code: w.code, name: 'B' }));
  const room = rooms.rooms.get(w.code), sim = room.sim, occ = sim.occ;
  for (const c of sim.ai) c.frozen = true;
  for (let i = 0; i < 400; i++) rooms.step(TICK_DT);
  const a = sim.players[0], b = sim.players[room.conns.get(B)];
  assert.ok(a.alive && b.alive);
  // find two standing spots more than 10 m apart with a wall in between, and two in plain view
  const spots = sim.ffaSpots().map((s) => s.pos);
  let hiddenPair = null, openPair = null;
  for (let i = 0; i < spots.length * spots.length && !(hiddenPair && openPair); i++) {
    const p = spots[i % spots.length], q = spots[(i * 7919) % spots.length];
    if (p.distanceTo(q) < 12) continue;
    a.pos.copy(p); b.pos.copy(q); a.vel.set(0, 0, 0); b.vel.set(0, 0, 0);
    const v = maybeVisible(occ, a, b);
    if (!v && !hiddenPair) hiddenPair = [p, q];
    if (v && occ.lineOfSight(a.eye(), b.eye()) && !openPair) openPair = [p, q];
  }
  assert.ok(hiddenPair && openPair, 'test spots found');
  const snapFor = (conn, [p, q]) => {
    a.pos.copy(p); b.pos.copy(q); conn.inbox.length = 0;
    room.sendCulled({ t: 'snap', p: sim.players.map((x) => [x.id]), ev: [] });
    return conn.inbox.at(-1);
  };
  let s = snapFor(A, hiddenPair);
  assert.ok(!s.p.some((r) => r[0] === b.id), 'hidden enemy not in the snapshot');
  assert.ok(s.hid.some((h) => h[0] === b.id), 'only listed as hidden');
  s = snapFor(A, openPair);
  assert.ok(s.p.some((r) => r[0] === b.id), 'visible enemy sent');
  b.pos.copy(a.pos).add(new THREE.Vector3(4, 0, 0));
  assert.ok(maybeVisible(occ, a, b), 'close enemies are always sent');
});

test('anti-cheat: the client hides culled enemies and shows them again', () => {
  const rooms = new Rooms({ random: () => 0.42, antiCheat: quiet });
  const conn = { inbox: [], listeners: new Map(), on(t, f) { this.listeners.set(t, f); }, send(o) { rooms.handle(raw, JSON.stringify(o)); } };
  const raw = { send(s) { conn.inbox.push(JSON.parse(s)); } };
  conn.send({ t: 'create', name: 'A', mode: 'ffa' });
  const ns = new NetSim(conn, conn.inbox.find((m) => m.t === 'welcome'));
  const other = ns.players.find((p) => p && p !== ns.me);
  ns.applySnap({ ...conn.inbox.find((m) => m.t === 'welcome').snap, p: [], hid: [[other.id, 1, 0, 2, 1]] });
  assert.ok(other.netHidden && other.alive);
  assert.equal(other.stats.eliminations, 2);
});
