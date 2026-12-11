// 8-12 players: teams of up to 6 (bot teammates fill the humans' side up), 12 slots in free for all on
// large maps (4 elsewhere), distinct colours and names for all, rooms and snapshots that carry 12.
import test from 'node:test';
import assert from 'node:assert/strict';
import './arenas.mjs';
import { Sim, ffaSlots } from '../../src/core/Sim.js';
import { Rooms } from '../../src/net/Rooms.js';
import { snapshotOf } from '../../src/net/Protocol.js';
import { MAX_BOTS, BOT_NAMES, PAINT_COLORS } from '../../src/world/Materials.js';
import { TICK_DT } from '../../src/core/Loop.js';

const teamOf = (sim, t) => sim.players.filter((p) => p.team === t && !p.left);
const distinct = (list) => new Set(list).size === list.length;

test('11 bot names and colours, all different from the human colours', () => {
  assert.equal(MAX_BOTS, 11);
  assert.equal(BOT_NAMES.length, MAX_BOTS);
  assert.equal(PAINT_COLORS.bots.length, MAX_BOTS);
  assert.ok(distinct([...BOT_NAMES]) && distinct([...PAINT_COLORS.bots, ...PAINT_COLORS.humans]));
});

test('6 against 6: you and five bot teammates against six bots, a whole match runs', () => {
  const sim = new Sim({ seed: 4, map: 'biglab', teamSize: 6, botVsBot: true });
  assert.equal(sim.players.length, 12);
  assert.equal(teamOf(sim, 0).length, 6);
  assert.equal(teamOf(sim, 1).length, 6);
  assert.equal(sim.ai.length, 12);
  assert.ok(distinct(sim.players.map((p) => p.color)) && distinct(sim.players.map((p) => p.name)), 'everybody has an own colour and name');
  let elims = 0;
  sim.events.on('elimination', () => elims++);
  sim.run(Math.round(120 / TICK_DT), TICK_DT);
  assert.ok(elims >= 10, `they fight (${elims} eliminations)`);
  assert.ok(sim.players.every((p) => Number.isFinite(p.pos.x + p.pos.y + p.pos.z)));
  assert.equal(sim.report().auditViolations, 0, 'no shot through walls');
  assert.ok(sim.points.round >= 2, 'rounds are decided and restarted');
});

test('team size: humans first, bot teammates up to the size, classic stays the default', () => {
  const six = new Sim({ seed: 1, map: 'biglab', teamSize: 6, humans: [{ name: 'A' }, { name: 'B' }] });
  assert.deepEqual([teamOf(six, 0).length, teamOf(six, 1).length], [6, 6]);
  assert.deepEqual(teamOf(six, 0).filter((p) => p.human).map((p) => p.name), ['A', 'B']);
  const one = new Sim({ seed: 1, map: 'biglab', teamSize: 1 });
  assert.deepEqual([one.players.length, teamOf(one, 0).length], [2, 1], '1 against 1');
  const classic = new Sim({ seed: 1, map: 'biglab', bots: 3 });
  assert.deepEqual([classic.players.length, teamOf(classic, 0).length, teamOf(classic, 1).length, classic.teamSize], [4, 1, 3, 0]);
  // a team size means nothing in free for all
  assert.equal(new Sim({ seed: 1, map: 'biglab', mode: 'ffa', teamSize: 3 }).players.length, 12);
});

test('team size: a joining human replaces a bot teammate, a leaving one is replaced', () => {
  const sim = new Sim({ seed: 2, map: 'biglab', teamSize: 3 });
  assert.equal(teamOf(sim, 0).length, 3);
  const b = sim.addHuman('Bob');
  assert.ok(b && b.team === 0);
  assert.equal(teamOf(sim, 0).length, 3, 'a bot teammate made room');
  assert.deepEqual(teamOf(sim, 0).filter((p) => p.human).map((p) => p.name), ['You', 'Bob']);
  assert.ok(distinct(sim.active.map((p) => p.color)), 'colours stay different');
  assert.ok(sim.addHuman('C'), 'a third human fits');
  assert.equal(sim.addHuman('D'), null, 'but no more than the team size');
  sim.removeHuman(b.id);
  assert.equal(teamOf(sim, 0).length, 3, 'a bot took the place');
  assert.equal(teamOf(sim, 1).length, 3);
});

test('free for all: 12 slots on a large map, 4 on the others', () => {
  assert.equal(ffaSlots(true), 12);
  assert.equal(ffaSlots(false), 4);
  assert.equal(new Sim({ seed: 1, mode: 'ffa', map: 'yard' }).players.length, 4);
  const sim = new Sim({ seed: 6, mode: 'ffa', map: 'biglab', botVsBot: true });
  assert.equal(sim.players.length, 12);
  assert.ok(distinct(sim.players.map((p) => p.team)), 'everybody is a team of its own');
  assert.ok(distinct(sim.players.map((p) => p.color)) && distinct(sim.players.map((p) => p.name)));
  sim.run(Math.round(90 / TICK_DT), TICK_DT);
  const kills = sim.points.kills;
  assert.ok(kills.reduce((a, b) => a + b, 0) >= 8 && kills.filter((k) => k > 0).length >= 4, `several players score: ${kills}`);
  assert.equal(sim.report().auditViolations, 0);
});

test('free for all with 12 humans: colours stay different, a leaver is replaced, a joiner takes a bot slot', () => {
  const names = Array.from({ length: 12 }, (_, i) => ({ name: `P${i}` }));
  const sim = new Sim({ seed: 3, mode: 'ffa', map: 'biglab', humans: names });
  assert.equal(sim.players.length, 12);
  assert.ok(distinct(sim.players.map((p) => p.color)));
  assert.equal(sim.addHuman('X'), null, 'full');
  sim.removeHuman(5);
  assert.equal(sim.active.length, 12);
  assert.ok(sim.ai.length === 1, 'a bot took its place');
  const small = new Sim({ seed: 3, mode: 'ffa', map: 'yard' });
  assert.ok(small.addHuman('Y'), 'a bot makes room for a joiner');
  assert.equal(small.active.length, 4);
});

test('online: 12 players in a large free for all, snapshots carry all of them', () => {
  const rooms = new Rooms({ random: () => 0.42 });
  const conns = Array.from({ length: 13 }, () => { const c = { msgs: [], send(s) { c.msgs.push(JSON.parse(s)); } }; return c; });
  rooms.handle(conns[0], JSON.stringify({ t: 'create', name: 'H', mode: 'ffa', map: 'biglab' }));
  const code = conns[0].msgs[0].code;
  for (let i = 1; i < 12; i++) rooms.handle(conns[i], JSON.stringify({ t: 'join', code, name: `P${i}` }));
  rooms.handle(conns[12], JSON.stringify({ t: 'join', code, name: 'late' }));
  assert.equal(conns[12].msgs.at(-1).msg, 'game is full');
  const sim = rooms.rooms.get(code).sim;
  assert.equal(sim.humans.length, 12);
  for (let i = 0; i < 120; i++) rooms.step(TICK_DT);
  const snap = snapshotOf(sim);
  assert.equal(snap.p.length, 12);
  const bytes = JSON.stringify(snap).length;
  assert.ok(bytes < 14000, `one snapshot of 12 players: ${bytes} bytes`);
  // a small map keeps its four slots, and a team size caps the humans of a co-op room
  const yard = conns.slice(0, 5).map(() => ({ msgs: [], send() {} }));
  const room2 = new Rooms({ random: () => 0.7 });
  yard.forEach((c, i) => { c.send = (s) => c.msgs.push(JSON.parse(s)); room2.handle(c, JSON.stringify(i ? { t: 'join', code: yard[0].msgs[0].code, name: `Q${i}` } : { t: 'create', name: 'H', mode: 'ffa', map: 'yard' })); });
  assert.equal(yard[4].msgs.at(-1).msg, 'game is full');
  const duo = { msgs: [], send(s) { duo.msgs.push(JSON.parse(s)); } }, extra = { msgs: [], send(s) { extra.msgs.push(JSON.parse(s)); } }, third = { msgs: [], send(s) { third.msgs.push(JSON.parse(s)); } };
  const room3 = new Rooms({ random: () => 0.3 });
  room3.handle(duo, JSON.stringify({ t: 'create', name: 'H', mode: 'coop', teamSize: 2, map: 'biglab' }));
  assert.equal(duo.msgs[0].teamSize, 2);
  room3.handle(extra, JSON.stringify({ t: 'join', code: duo.msgs[0].code, name: 'E' }));
  room3.handle(third, JSON.stringify({ t: 'join', code: duo.msgs[0].code, name: 'T' }));
  assert.equal(third.msgs.at(-1).msg, 'game is full');
  const s3 = room3.rooms.get(duo.msgs[0].code).sim;
  assert.deepEqual([teamOf(s3, 0).length, teamOf(s3, 1).length], [2, 2]);
});
