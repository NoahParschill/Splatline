// Secrets (world/Secrets.js): a paint hit on a switch opens a passage or springs a trap. Closed
// passages block walking, paint and sight, open ones do not and never shut on somebody; traps only
// hit inside their area, count for the one who hit the switch and cool down; the whole thing is
// deterministic and shows up online (snapshot + events) and in the bots' navigation.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import './arenas.mjs';
import { Sim } from '../../src/core/Sim.js';
import { Rooms } from '../../src/net/Rooms.js';
import { NetSim } from '../../src/net/NetSim.js';
import { TICK_DT } from '../../src/core/Loop.js';
import { Secrets, SECRET } from '../../src/world/Secrets.js';
import { Occluders } from '../../src/world/Occluders.js';
import { Kit } from '../../src/world/MapKit.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const run = (sim, secs) => { for (let i = 0; i < Math.round(secs / TICK_DT); i++) sim.step(TICK_DT); };
// (a human's view comes from its command, a bot's own)
const put = (sim, p, x, z, yaw = p.yaw, y = 0) => { p.pos.set(x, y, z); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0); p.yaw = yaw; if (p.human) sim.cmds.get(p.id).yaw = yaw; };

// A frozen-bot match on the secret lab; spawn protection off so that traps can take players out.
function lab(opts = {}) {
  const sim = new Sim({ seed: 5, map: 'secretlab', bots: 1, ...opts });
  for (const c of sim.ai) c.frozen = true;
  for (const p of sim.players) p.shieldUntil = 0;
  return sim;
}
// A paint ball from the north (z = 5) straight at the switch.
function shoot(sim, id, by = sim.players[0]) {
  const b = sim.secrets.get(id).box, x = (b.min.x + b.max.x) / 2, y = (b.min.y + b.max.y) / 2;
  sim.ballistics.spawn(by, V(x, y, 5), V(0, 0, -1), 80, by.color);
  run(sim, 0.15);
}
const record = (sim, ...types) => { const log = []; for (const t of types) sim.events.on(t, (e) => log.push({ type: t, ...e })); return log; };

test('a closed passage blocks walking, paint and sight; open it lets all through', () => {
  const sim = lab();
  const me = sim.players[0], door = sim.secrets.get('door');
  put(sim, me, 0, -3, Math.PI);   // facing +z, towards the passage
  const a = V(0, 1.5, -3), b = V(0, 1.5, 3);
  assert.ok(!sim.occ.lineOfSight(a, b), 'closed: no sight');
  assert.equal(sim.occ.raycast(a, b)?.box, door.box, 'closed: paint stops on it');
  assert.equal(sim.nav.findPath(V(0, 0, -3), V(0, 0, 3)), null, 'closed: bots find no way');
  sim.humanCmd.moveY = 1;
  run(sim, 2);
  assert.ok(me.pos.z < -0.2, `closed: stopped in front of it (z ${me.pos.z.toFixed(2)})`);
  shoot(sim, 'lever');
  assert.ok(door.open);
  assert.ok(sim.occ.lineOfSight(a, b), 'open: sight');
  assert.equal(sim.occ.raycast(a, b), null, 'open: paint flies through');
  assert.ok(sim.nav.findPath(V(0, 0, -3), V(0, 0, 3)), 'open: the bots\' grid has a way');
  run(sim, 2);
  assert.ok(me.pos.z > 1, `open: walked through (z ${me.pos.z.toFixed(2)})`);
});

test('a passage closes after openFor seconds, but never on somebody standing in it', () => {
  const sim = lab();
  const me = sim.players[0], door = sim.secrets.get('door');
  put(sim, me, 0, 4, Math.PI);
  shoot(sim, 'lever');
  assert.ok(door.open);
  run(sim, SECRET.openFor - 1);
  assert.ok(door.open, 'still open shortly before the end');
  put(sim, me, 0, 0);                       // steps into the doorway
  run(sim, 6);
  assert.ok(door.open && door.box.off, 'held open while somebody is in it');
  put(sim, me, 0, -4);
  run(sim, 2);
  assert.ok(!door.open && !door.box.off, 'closed once the doorway is free');
  assert.ok(!sim.occ.lineOfSight(V(0, 1.5, -3), V(0, 1.5, 3)));
  assert.equal(sim.nav.findPath(V(0, 0, -3), V(0, 0, 3)), null);
  assert.ok(sim.secrets.ready(sim.secrets.get('lever'), sim.time), 'the switch glows again');
});

test('a fall trap only takes out the enemies inside its area, credited to the one who hit the switch', () => {
  const sim = lab({ teamSize: 3 });   // me + 2 bot teammates against 3 bots
  const [me, foeIn, foeOut, , mateIn, mateOut] = sim.players;
  assert.deepEqual([foeIn.team, foeOut.team, mateIn.team, mateOut.team], [1, 1, 0, 0]);
  const log = record(sim, 'trapWarn', 'trapFire', 'elimination');
  put(sim, foeIn, 0, 10); put(sim, foeOut, 20, 10); put(sim, mateIn, 2, 12); put(sim, mateOut, -20, 12); put(sim, me, 4, 9);   // me: inside the area too
  shoot(sim, 'chain');
  assert.equal(log.filter((e) => e.type === 'trapWarn').length, 1);
  run(sim, 0.5);
  assert.ok(foeIn.alive, 'a warning first: nobody is out yet');
  run(sim, 0.6);
  assert.ok(!foeIn.alive, 'the enemy under it is out');
  assert.ok(foeOut.alive && mateIn.alive && mateOut.alive && me.alive, 'outside the area, and the shooter\'s team, are safe');
  const elim = log.find((e) => e.type === 'elimination');
  assert.deepEqual([elim.zone, elim.shooter, elim.target], ['trap', me, foeIn]);
  assert.equal(sim.points.kills[me.id], 1);
  assert.equal(sim.points.score[me.id], 100);
  assert.equal(sim.points.feed.at(-1).zone, 'trap');
  assert.match(sim.points.feed.at(-1).text, /trap/);
  assert.deepEqual([me.stats.eliminations, me.stats.hits, foeIn.stats.deaths], [1, 0, 1]);
  assert.deepEqual(log.find((e) => e.type === 'trapFire').victims, [foeIn]);
});

test('the spawn shield saves somebody from a trap', () => {
  const sim = lab();
  const foe = sim.players[1];
  put(sim, foe, 0, 10);
  foe.shieldUntil = sim.time + 5;
  shoot(sim, 'chain');
  run(sim, 1);
  assert.ok(foe.alive);
});

test('a trap cools down; the switch shows when it is ready', () => {
  const sim = lab({ bots: 3 });   // (more than one bot, or the round would end with the first one out)
  const foe = sim.players[1], sw = sim.secrets.get('chain');
  const log = record(sim, 'trapWarn');
  put(sim, foe, 0, 10);
  assert.ok(sim.secrets.ready(sw, sim.time), 'ready at the start');
  shoot(sim, 'chain');
  assert.ok(!sim.secrets.ready(sw, sim.time), 'busy while the trap warns');
  run(sim, 1);
  assert.ok(!foe.alive);
  shoot(sim, 'chain');
  run(sim, 5);
  assert.equal(log.length, 1, 'a second hit during the cooldown does nothing');
  assert.ok(!sim.secrets.ready(sw, sim.time));
  run(sim, 33);
  assert.ok(sim.secrets.ready(sw, sim.time), 'ready again after the cooldown');
  shoot(sim, 'chain');
  assert.equal(log.length, 2, 'and it works again');
});

test('a new round resets passages and cooldowns', () => {
  const sim = lab();
  shoot(sim, 'lever'); shoot(sim, 'chain');
  assert.ok(sim.secrets.get('door').open);
  sim.startRound();
  assert.ok(!sim.secrets.get('door').open && !sim.secrets.get('door').box.off);
  assert.ok(sim.secrets.ready(sim.secrets.get('chain'), sim.time));
  assert.equal(sim.nav.findPath(V(0, 0, -3), V(0, 0, 3)), null, 'the nav grid closed with it');
});

test('burst and cloud traps go off like a splat and a smoke grenade', () => {
  const sim = lab({ teamSize: 3 });
  const [me, foe, , , mate] = sim.players;
  const splats = [];
  sim.events.on('splat', (e) => { if (e.grenade) splats.push(e); });
  put(sim, foe, 10, 11); put(sim, mate, 10.5, 9);
  shoot(sim, 'barrel');
  run(sim, 0.6);
  assert.ok(!foe.alive, 'the enemy at the barrel is painted out');
  assert.ok(mate.alive, 'its own team is not');
  assert.ok(splats.length > 3, 'the surroundings are painted');
  assert.equal(sim.points.kills[me.id], 1);
  shoot(sim, 'spore');
  run(sim, 2.5);
  assert.equal(sim.grenades.clouds.length, 1);
  assert.ok(sim.grenades.smokeBlocks(V(-24, 1.2, 10), V(-16, 1.2, 10)), 'the cloud hides what is behind it');
});

test('a pit trap drops players into a pit they can climb out of; it closes behind them', () => {
  const sim = lab();
  const me = sim.players[0], pit = sim.secrets.get('trapdoor').pit;
  put(sim, me, -12, 10, Math.PI / 2);   // facing -x
  shoot(sim, 'floor');
  run(sim, 1.8);
  assert.ok(pit.open);
  assert.ok(me.alive && me.pos.y < -1.2, `in the pit (y ${me.pos.y.toFixed(2)})`);
  const h = sim.humanCmd;
  for (let i = 0; i < 360 && me.pos.y < -0.05; i++) { h.moveY = 1; h.jump = true; sim.step(TICK_DT); }
  h.moveY = 0;
  run(sim, 0.5);
  assert.ok(me.pos.y > -0.05 && me.pos.x < -14.2, `climbed out (${me.pos.x.toFixed(2)}, ${me.pos.y.toFixed(2)})`);
  run(sim, SECRET.pitFor);
  assert.ok(!pit.open, 'the floor closes again');
  assert.equal(sim.occ.supportHeight(-12, 10, 0.2, 0), 0);
});

test('bots do not walk through a closed passage, and use it when it is open', () => {
  const sim = lab();
  const bot = sim.players[1];
  put(sim, bot, 0, -6, Math.PI);
  const c = sim.controllerFor(bot);
  c.pathTo(V(0, 0, 6));
  assert.equal(c.bb.path, null, 'no route through the wall');
  shoot(sim, 'lever');
  c.pathTo(V(0, 0, 6));
  assert.ok(c.bb.path.some((p) => p.z > 1), 'a route through the open passage');
});

test('bots shoot a switch when an enemy stands in the trap and it is in sight', () => {
  const sim = lab();
  const bot = sim.players[1];
  const c = sim.controllerFor(bot);
  c.frozen = false;
  for (const p of sim.players) if (p !== bot) put(sim, p, 0, 12, 0);   // the human stands under the chandelier
  put(sim, bot, -10, 3, Math.PI);                                         // in front of the 'chain' switch, looking at it
  const log = record(sim, 'trapWarn', 'trapFire');
  run(sim, 4);
  assert.equal(log[0]?.by, bot, 'the bot sprang the trap');
  assert.deepEqual(log.find((e) => e.type === 'trapFire')?.victims, [sim.players[0]], 'and took out the enemy');
});

test('deterministic: the same seed gives the same secrets and the same match', () => {
  const play = () => {
    const sim = new Sim({ seed: 9, map: 'secretlab', botVsBot: true, bots: 3 });
    const out = [];
    for (let i = 0; i < 90 / TICK_DT; i++) {
      sim.step(TICK_DT);
      if (i === 300) shoot(sim, 'lever', sim.players[2]);
      if (i === 900) shoot(sim, 'chain', sim.players[2]);
      if (i % 600 === 0) out.push(JSON.stringify(sim.secrets.pack(sim.time)));
    }
    return JSON.stringify([sim.report(), out]);
  };
  assert.equal(play(), play());
});

test('online: the snapshot carries the state, the events reach the client, the client\'s walls follow', () => {
  const rooms = new Rooms({ random: () => 0.42, cull: false });
  const sent = [];
  const c = { inbox: [], listeners: new Map(), open: true, on(t, f) { if (!this.listeners.has(t)) this.listeners.set(t, new Set()); this.listeners.get(t).add(f); },
    send(obj) { rooms.handle(link, JSON.stringify(obj)); }, close() { rooms.disconnect(link); } };
  const link = { send(s) { const m = JSON.parse(s); sent.push(m); if (m.t === 'snap') c.inbox.push(m); for (const f of c.listeners.get(m.t) || []) f(m); } };
  c.send({ t: 'create', name: 'Host', mode: 'coop', map: 'secretlab', bots: 1 });
  const client = new NetSim(c, sent.find((m) => m.t === 'welcome'));
  const room = rooms.rooms.get(client.code);
  for (const ctl of room.sim.ai) ctl.frozen = true;
  for (const p of room.sim.players) p.shieldUntil = 0;
  const log = [];
  for (const t of ['secretOpen', 'trapWarn', 'trapFire']) client.events.on(t, (e) => log.push(t));
  const tick = (n) => { for (let i = 0; i < n; i++) { rooms.step(TICK_DT); client.step(TICK_DT); } };
  const a = V(0, 1.5, -3), b = V(0, 1.5, 3);
  tick(5);
  assert.ok(!client.occ.lineOfSight(a, b), 'closed on the client');
  room.sim.players[1].pos.set(0, 0, 10);
  shoot(room.sim, 'lever'); shoot(room.sim, 'chain');
  tick(40);
  assert.ok(client.secrets.get('door').open && client.occ.lineOfSight(a, b), 'open on the client');
  assert.deepEqual(log.filter((t) => t !== 'trapFire'), ['secretOpen', 'trapWarn']);
  tick(60);
  assert.ok(log.includes('trapFire'));
  assert.ok(!client.players[1].alive, 'the elimination arrived');
  assert.ok(client.secrets.get('drop').cdUntil > client.time + 25, 'the cooldown is known to the client');
  tick(60 * 11);
  assert.ok(!client.secrets.get('door').open && client.occ.lineOfSight(a, b) === false, 'closed again on the client');
});

test('bots spring a trap under the enemy they see, and nothing they shoot counts as a wall shot', () => {
  let fires = 0, violations = 0;
  for (const seed of [2, 3, 5]) {
    const sim = new Sim({ seed, map: 'secretlab', botVsBot: true, bots: 3 });
    sim.events.on('trapFire', () => fires++);
    // the field is big and the spawns far from the wall: every round starts by it, one side near the chandelier
    const byWall = () => sim.players.forEach((p, i) => (p.team ? put(sim, p, i - 2, 11) : put(sim, p, -14 + i * 3, 4)));
    sim.events.on('roundStart', byWall);
    byWall();
    sim.run(Math.round(150 / TICK_DT), TICK_DT);
    violations += sim.report().auditViolations;
  }
  assert.ok(fires >= 1, `traps sprung by bots: ${fires}`);
  assert.equal(violations, 0, 'shots at switches are no wall-shot violations');
});

test('Kit: pieces written once for the north half are mirrored to the south half', () => {
  const occ = new Occluders();
  const K = new Kit(occ, false);
  K.secrets = new Secrets(occ);
  const def = () => ({ id: 'book', box: [[1, 1, 2], [2, 2, 3]], triggers: ['shelf', 'pit'] });
  for (const s of [1, -1]) {
    K.s = s;
    K.addSwitch(def());
    K.addPassage({ id: 'shelf', door: [[4, 0, 2], [7, 3, 2.3]], motion: 'swing', hinge: [4, 2] });
    K.addTrap({ id: 'pit', area: [[-3, -1.4, 5], [0, 1, 8]], kind: 'pit' });
  }
  const n = K.secrets.get('book'), s = K.secrets.get('book-s');
  assert.deepEqual(n.triggers, ['shelf', 'pit']);
  assert.deepEqual(s.triggers, ['shelf-s', 'pit-s']);
  assert.deepEqual([s.box.min.x, s.box.max.x, s.box.min.z, s.box.max.z], [-2, -1, -3, -2]);
  const p = K.secrets.get('shelf-s');
  assert.deepEqual([p.box.min.x, p.box.max.x, p.hinge.x, p.hinge.z], [-7, -4, -4, -2]);
  assert.deepEqual([K.secrets.get('pit-s').min.x + 0, K.secrets.get('pit-s').max.z], [0, -5]);
  assert.ok(K.secrets.ready(s, 0));   // every id in `triggers` exists
});
