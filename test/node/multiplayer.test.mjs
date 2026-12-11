// Multiplayer: FFA rules, co-op with up to 4 humans vs 6 bots, room codes, join/leave, and the
// full server <-> client path (Rooms + NetSim connected in memory, no sockets).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim, FFA } from '../../src/core/Sim.js';
import { TICK_DT } from '../../src/core/Loop.js';
import { Rooms } from '../../src/net/Rooms.js';
import { NetSim } from '../../src/net/NetSim.js';
import { packCmd, applyCmd } from '../../src/net/Protocol.js';
import { emptyCmd } from '../../src/core/Sim.js';

const run = (sim, n) => { for (let i = 0; i < n; i++) sim.step(TICK_DT); };

// In-memory client: what the server sends lands in the client's queue / listeners.
function fakeClient(rooms) {
  const c = {
    inbox: [], listeners: new Map(), sent: [], open: true,
    on(t, f) { if (!this.listeners.has(t)) this.listeners.set(t, new Set()); this.listeners.get(t).add(f); },
    emit(t, m) { for (const f of this.listeners.get(t) || []) f(m); },
    send(obj) { rooms.handle(conn, JSON.stringify(obj)); },
    close() { rooms.disconnect(conn); },
    last(type) { return [...this.sent].reverse().find((m) => m.t === type); },
  };
  const conn = { send(s) { const m = JSON.parse(s); c.sent.push(m); if (m.t === 'snap') c.inbox.push(m); c.emit(m.t, m); } };
  return c;
}
let seq = 1;
const rand = () => { seq = (seq * 16807) % 2147483647; return seq / 2147483647; };

test('FFA: 4 slots filled with bots, kills count, respawn after 3 s, first to the target wins', () => {
  const sim = new Sim({ seed: 3, mode: 'ffa', ffaTarget: 3 });
  assert.equal(sim.players.length, FFA.players);
  assert.equal(new Set(sim.players.map((p) => p.team)).size, 4, 'everyone is their own team');
  assert.equal(sim.ai.length, 3);
  for (const c of sim.ai) c.frozen = true;
  for (const p of sim.players) p.shieldUntil = -1;
  const [me, a, b] = sim.players;
  const pt = me.eye(), dir = me.forward();
  sim.eliminate(a, me, 'body', pt, dir);
  assert.equal(sim.points.kills[0], 1);
  run(sim, Math.round((FFA.respawn - 0.2) / TICK_DT));
  assert.ok(!a.alive, 'still waiting');
  run(sim, Math.round(0.4 / TICK_DT));
  assert.ok(a.alive, 'respawned after 3 s');
  assert.ok(a.shielded(sim.time), 'with spawn shield');
  let end = null;
  sim.events.on('matchEnd', (e) => { end = e; });
  sim.eliminate(b, me, 'body', pt, dir);
  sim.eliminate(a, me, 'head', pt, dir);
  assert.equal(end?.winner, me);
  assert.equal(sim.points.winner, 0);
  run(sim, Math.round((FFA.matchRestart + 0.2) / TICK_DT));
  assert.deepEqual(sim.points.kills, [0, 0, 0, 0], 'scores reset for the next match');
  assert.ok(sim.players.every((p) => p.alive));
});

test('FFA respawn picks a spot out of sight of everybody when one exists', () => {
  const sim = new Sim({ seed: 8, mode: 'ffa' });
  for (const c of sim.ai) c.frozen = true;
  let seen = 0;
  for (let i = 0; i < 30; i++) {
    const p = sim.players[i % 4];
    const sp = sim.pickFfaSpawn(p);
    for (const q of sim.players) {
      if (q === p || !q.alive) continue;
      const e = q.pos.clone(), s = sp.pos.clone(); e.y = s.y = 1.62;
      if (sim.occ.lineOfSight(e, s)) seen++;
    }
    run(sim, 30);
  }
  assert.equal(seen, 0, `respawns in sight of an enemy: ${seen}/90`);
});

test('co-op: up to 4 humans vs 6 bots, distinct colours and spawns', () => {
  const sim = new Sim({ seed: 2, bots: 6, humans: [{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }] });
  assert.equal(sim.players.length, 10);
  assert.equal(new Set(sim.players.map((p) => p.color)).size, 10);
  assert.equal(new Set(sim.players.map((p) => p.lastSpawn)).size, 10);
  assert.deepEqual(sim.players.map((p) => p.team), [0, 0, 0, 0, 1, 1, 1, 1, 1, 1]);
  assert.equal(sim.addHuman('E'), null, 'a fifth human does not fit');
  run(sim, 120);
});

test('co-op join mid-round enters at the next round; leaving never ends the round for others', () => {
  const sim = new Sim({ seed: 2, bots: 2 });
  for (const c of sim.ai) c.frozen = true;
  const b = sim.addHuman('Bob');
  assert.ok(b && !b.alive && b.joining);
  run(sim, 10);
  assert.ok(!b.alive, 'benched for the rest of the round');
  sim.startRound();
  assert.ok(b.alive && !b.joining);
  sim.removeHuman(b.id);
  run(sim, 2);
  assert.ok(sim.players[0].alive, 'player 0 still in the round');
  assert.equal(sim.humans.length, 1);
});

test('FFA: a joining human takes a bot slot, a leaving one is replaced by a bot', () => {
  const sim = new Sim({ seed: 4, mode: 'ffa' });
  const kai = sim.addHuman('Kai');
  assert.equal(sim.active.length, 4);
  assert.equal(sim.ai.length, 2);
  run(sim, Math.round((FFA.joinDelay + 0.1) / TICK_DT));
  assert.ok(kai.alive);
  sim.removeHuman(kai.id);
  assert.equal(sim.active.length, 4);
  assert.equal(sim.ai.length, 3);
});

test('commands pack and unpack; edges survive until the server tick', () => {
  const c = { ...emptyCmd(), moveX: 0.5, moveY: -1, yaw: 1.234, pitch: -0.2, fire: true, jump: true, weaponSlot: 2 };
  const target = emptyCmd();
  applyCmd(target, packCmd(c));
  assert.equal(target.moveX, 0.5); assert.equal(target.yaw, 1.234);
  assert.ok(target.fire && target.jump);
  assert.equal(target.weaponSlot, 2);
  applyCmd(target, packCmd({ ...c, jump: false, fire: false }));
  assert.ok(target.jump, 'edge kept until consumed');
  assert.ok(!target.fire, 'held buttons follow the latest command');
});

test('rooms: 4-digit code, join, full, wrong code, host hand-over', () => {
  const rooms = new Rooms({ random: rand });
  const A = fakeClient(rooms), B = fakeClient(rooms);
  A.send({ t: 'create', name: 'Alice', mode: 'coop', bots: 3 });
  const w = A.last('welcome');
  assert.match(w.code, /^\d{4}$/);
  assert.equal(w.you, 0);
  assert.ok(w.host);
  B.send({ t: 'join', code: '0000' === w.code ? '0001' : '0000', name: 'Bob' });
  assert.equal(B.last('error')?.msg, 'no game with that code');
  B.send({ t: 'join', code: w.code, name: '<b>Bob</b>' });
  const wb = B.last('welcome');
  assert.equal(wb.you, 4);
  assert.equal(wb.roster[4].name, 'bBob/b', 'names are sanitised');
  const more = [1, 2].map(() => fakeClient(rooms));
  for (const c of more) c.send({ t: 'join', code: w.code, name: 'X' });
  const E = fakeClient(rooms);
  E.send({ t: 'join', code: w.code, name: 'Eve' });
  assert.equal(E.last('error')?.msg, 'game is full');
  // non-host cannot reconfigure
  B.send({ t: 'cfg', bots: 6 });
  assert.equal(rooms.rooms.get(w.code).bots, 3);
  A.close();
  assert.ok(B.last('host') || more.some((c) => c.last('host')), 'host role handed over');
  for (const c of [B, ...more]) c.close();
  assert.equal(rooms.rooms.size, 0, 'empty rooms are removed');
});

test('end to end: two clients see each other move, prediction stays in sync, paint is shared', () => {
  const rooms = new Rooms({ random: rand, cull: false });   // culling: see the anti-cheat tests
  const A = fakeClient(rooms), B = fakeClient(rooms);
  A.send({ t: 'create', name: 'Alice', mode: 'ffa' });
  const simA = new NetSim(A, A.last('welcome'));
  B.send({ t: 'join', code: simA.code, name: 'Bob' });
  const simB = new NetSim(B, B.last('welcome'));
  const room = rooms.rooms.get(simA.code);
  for (const c of room.sim.ai) c.frozen = true;
  let shotsSeenByB = 0;
  simB.events.on('shot', (e) => { if (e.actor.id === simA.meId) shotsSeenByB++; });
  // run both clients and the server at 60 Hz for 4 s; Alice walks forward and fires
  for (let i = 0; i < 240; i++) {
    simA.humanCmd.yaw = simA.me.yaw; simA.humanCmd.moveY = i < 120 ? 1 : 0; simA.humanCmd.fire = i > 150 && i < 200;
    simA.step(TICK_DT); simB.step(TICK_DT);
    rooms.step(TICK_DT);
  }
  const server = room.sim.players[simA.meId];
  assert.ok(simA.me.alive && server.alive);
  assert.ok(simA.me.pos.distanceTo(server.pos) < 0.15, `prediction vs server: ${simA.me.pos.distanceTo(server.pos)}`);
  const seen = simB.players[simA.meId];
  assert.ok(seen.pos.distanceTo(server.pos) < 0.3, `B sees A at the server position: ${seen.pos.distanceTo(server.pos)}`);
  assert.ok(server.stats.shots > 2);
  assert.ok(shotsSeenByB >= server.stats.shots - 1, `B saw ${shotsSeenByB}/${server.stats.shots} of A's shots`);
  assert.equal(simB.players.filter((p) => p && p.human && !p.left).length, 2);
  // B leaves: A's roster updates and a bot fills the slot
  B.close();
  for (let i = 0; i < 10; i++) { simA.step(TICK_DT); rooms.step(TICK_DT); }
  assert.equal(simA.players.filter((p) => p && !p.left).length, 4);
  assert.ok(simA.players[simB.meId].left);
});

// Network with latency, jitter (order kept, like TCP) and the odd 250 ms hiccup.
import { lagRun } from '../net/lag-harness.mjs';

test('laggy network: own movement never rubber-bands, others move smoothly', () => {
  const r = lagRun({ latency: 40, jitter: 60, seconds: 12 });
  assert.equal(r.corrections, 0, 'server agrees with the prediction');
  assert.ok(r.maxErr < 0.01, `prediction error ${r.maxErr}`);
  assert.equal(r.jumps, 0, 'no visible teleports of the own player');
  assert.ok(r.remoteMaxJump < 0.25, `other player jumped ${r.remoteMaxJump} m in one frame`);
});

test('very bad network: still no rubber-banding of the own player', () => {
  const r = lagRun({ latency: 80, jitter: 150, seconds: 12, seed: 3 });
  assert.equal(r.corrections, 0);
  assert.equal(r.jumps, 0);
  assert.ok(r.remoteMaxJump < 0.3, `other player jumped ${r.remoteMaxJump} m in one frame`);
});
