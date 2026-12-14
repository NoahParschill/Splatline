// Grenade kinds (splat, smoke, flash, freeze), the grenade wheel on the G key and the network packing.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Sim } from '../../src/core/Sim.js';
import { TICK_DT } from '../../src/core/Loop.js';
import { ACTOR } from '../../src/actor/Actor.js';
import { NADES, NADE } from '../../src/weapon/Grenades.js';
import { Input, WHEEL_TAP, WHEEL } from '../../src/core/Input.js';
import { packCmd, applyCmd, packNades, unpackNades } from '../../src/net/Protocol.js';
import { emptyCmd } from '../../src/core/Sim.js';
import { yawTo } from '../../src/core/math.js';

const run = (sim, n) => { for (let i = 0; i < n; i++) sim.step(TICK_DT); };
const place = (a, x, z, y = 0) => { a.pos.set(x, y, z); a.prevPos.copy(a.pos); a.vel.set(0, 0, 0); };
function frozenSim() {
  const sim = new Sim({ seed: 5 });
  for (const c of sim.ai) c.frozen = true;
  for (const p of sim.players) p.shieldUntil = -1;
  sim.bounceChance = 0;
  return sim;
}
const still = (v) => new THREE.Vector3(...v);

test('thrown splat covers three metres reliably without strengthening traps', () => {
  const sim = frozenSim();
  const [me, bot] = sim.players;
  place(bot, 26, 4);
  const g = sim.grenades.spawn(me, still([26, 1, 1]), still([0, 0, 0]), 'splat');
  sim.grenades.rng.chance = () => false;
  const hits = grenade => {
    let count;
    sim.grenades.burst(grenade, [bot], ev => { count = ev.affected.length; });
    return count;
  };
  assert.equal(hits(g), 1);
  assert.equal(hits({ ...g, thrown: false }), 0);
  place(bot, 26, 6.5);
  sim.grenades.rng.chance = () => true;
  assert.equal(hits(g), 0);
});

test('own splat eliminates the thrower without credit and spares teammates', () => {
  const sim = frozenSim();
  const [me, ally] = sim.players;
  ally.team = me.team;
  place(me, 26, 14); place(ally, 26, 12);
  const g = sim.grenades.spawn(me, still([26, 1, 13]), still([0, 0, 0]), 'splat');
  sim.grenades.burst(g, sim.players, ev => sim.onBurst(ev));
  assert.ok(!me.alive && ally.alive);
  assert.equal(sim.points.score[me.id], 0);
  assert.equal(sim.points.kills[me.id], 0);
  assert.equal(me.stats.eliminations, 0);
});

test('two grenades of every kind; the command selects the kind that is thrown', () => {
  const sim = frozenSim();
  const [me] = sim.players;
  place(me, 26, 14);
  assert.deepEqual(NADES.map((k) => me.nades[k]), [2, 2, 2, 2]);
  assert.equal(me.nadeType, 'splat');
  let thrown = null;
  sim.events.on('grenadeThrow', (e) => { thrown = e.grenade; });
  sim.humanCmd.yaw = 0; sim.humanCmd.pitch = 0.2; sim.humanCmd.nadeType = NADES.indexOf('flash'); sim.humanCmd.grenade = true;
  run(sim, 2);
  assert.equal(me.nadeType, 'flash');
  assert.equal(thrown?.type, 'flash');
  assert.deepEqual(NADES.map((k) => me.nades[k]), [2, 2, 1, 2]);
  assert.equal(me.grenades, 1);
  // empty kind: nothing is thrown
  run(sim, 70);
  sim.humanCmd.grenade = true; run(sim, 2);
  run(sim, 70);
  sim.humanCmd.grenade = true; run(sim, 2);
  assert.equal(me.nades.flash, 0);
  assert.equal(me.stats.grenades, 2);
  // a respawn refills all kinds
  me.spawn(sim.arena.spawns[0], sim.time);
  assert.deepEqual(NADES.map((k) => me.nades[k]), [ACTOR.grenades, ACTOR.grenades, ACTOR.grenades, ACTOR.grenades]);
});

test('smoke grenade: the cloud hides players from bots for a while, then clears', () => {
  const sim = frozenSim();
  const [me, bot] = sim.players;
  place(me, 26, 14); place(bot, 26, 0);
  bot.yaw = yawTo(bot.pos, me.pos);
  const per = sim.ai[0].perception;
  assert.ok(per.canSee(me), 'clear line of sight before the smoke');
  let burst = null;
  sim.events.on('grenadeBurst', (e) => { burst = e; });
  sim.grenades.spawn(me, still([26, 0.2, 7]), still([0, 0, 0]), 'smoke');
  run(sim, Math.round((NADE.smoke.fuse + NADE.smoke.grow + 0.3) / TICK_DT));
  assert.equal(burst?.type, 'smoke');
  assert.equal(burst.affected.length, 0, 'smoke hurts nobody');
  assert.equal(sim.grenades.clouds.length, 1);
  assert.equal(per.canSee(me), false, 'hidden in the smoke');
  run(sim, Math.round(NADE.smoke.time / TICK_DT));
  assert.equal(sim.grenades.clouds.length, 0);
  assert.ok(per.canSee(me), 'visible again after the smoke');
});

test('flash grenade blinds enemies that see it (longer when they look at it), including the thrower', () => {
  const sim = new Sim({ seed: 5, bots: 3 });
  for (const c of sim.ai) c.frozen = true;
  for (const p of sim.players) p.shieldUntil = -1;
  const [me, looker, away, behind] = sim.players;
  place(me, 26, 14); place(looker, 24, 2); place(away, 28, 2); place(behind, 26, -6);
  const P = still([26, 0.2, 5]);
  looker.yaw = yawTo(looker.pos, P); away.yaw = yawTo(away.pos, P) + Math.PI;
  sim.grenades.spawn(me, P, still([0, 0, 0]), 'flash');
  run(sim, Math.round((NADE.flash.fuse + 0.1) / TICK_DT));
  assert.ok(looker.blindUntil > sim.time && looker.blindK > 0.9, `looker k ${looker.blindK}`);
  assert.ok(away.blindUntil > sim.time && away.blindK < 0.5, `away k ${away.blindK}`);
  assert.ok(looker.blindUntil > away.blindUntil, 'looking at it blinds longer');
  assert.ok(me.blindUntil > sim.time, 'own grenade blinds the thrower');
  const per = sim.ai.find((c) => c.self === looker).perception;
  looker.yaw = yawTo(looker.pos, me.pos);
  assert.equal(per.canSee(me), false, 'a blinded bot sees nothing');
  run(sim, Math.round((NADE.flash.time + 0.2) / TICK_DT));
  assert.ok(per.canSee(me), 'sight returns');
});

test('freeze grenade slows enemies in its radius (no sprint, weaker jump) for a few seconds', () => {
  const sim = frozenSim();
  const [me, bot] = sim.players;
  place(me, 26, 14);
  const free = (() => { sim.humanCmd.yaw = Math.PI; sim.humanCmd.moveY = 1; run(sim, 40); return Math.hypot(me.vel.x, me.vel.z); })();
  sim.humanCmd.moveY = 0; run(sim, 30);
  place(me, 26, 14);
  sim.grenades.spawn(bot, still([26, 0.2, 13]), still([0, 0, 0]), 'freeze');
  let burst = null;
  sim.events.on('grenadeBurst', (e) => { burst = e; });
  run(sim, Math.round((NADE.freeze.fuse + 0.05) / TICK_DT));
  assert.equal(burst?.type, 'freeze');
  assert.ok(me.frozen, 'frozen');
  sim.humanCmd.moveY = 1; sim.humanCmd.sprint = true; run(sim, 40);
  const slow = Math.hypot(me.vel.x, me.vel.z);
  assert.ok(!me.sprinting, 'no sprint while frozen');
  assert.ok(slow < free * 0.45, `frozen speed ${slow.toFixed(2)} vs ${free.toFixed(2)}`);
  assert.ok(me.alive, 'freezing does not eliminate');
  run(sim, Math.round(NADE.freeze.time / TICK_DT));
  assert.ok(!me.frozen, 'thawed');
  // The thrower can freeze themselves.
  sim.humanCmd.moveY = 0;
  place(me, 26, 14);
  sim.grenades.spawn(me, still([26, 0.2, 13]), still([0, 0, 0]), 'freeze');
  run(sim, Math.round((NADE.freeze.fuse + 0.05) / TICK_DT));
  assert.ok(me.frozen);
});

test('grenade wheel: tap G throws; hold G and push the mouse to pick a kind without throwing', () => {
  const inp = new Input();
  // tap
  inp.wheelDown(1000); inp.wheelUp(1000 + WHEEL_TAP - 40);
  let s = inp.sample(1200);
  assert.equal(s.grenade, true); assert.equal(s.nadeType, -1);
  // hold and push right: flash, the view does not turn
  inp.wheelDown(2000);
  inp.mouseMove(25, 4, 2100); inp.mouseMove(30, -3, 2120);
  assert.equal(inp.wheelInfo(2200).open, true);
  assert.equal(inp.wheelInfo(2200).dir, 1);
  inp.wheelUp(2400);
  s = inp.sample(2410);
  assert.equal(s.grenade, false); assert.equal(s.nadeType, NADES.indexOf('flash')); assert.equal(s.lookDX, 0);
  // the four directions
  for (const [dx, dy, kind] of [[0, -60, 'splat'], [60, 0, 'flash'], [0, 60, 'smoke'], [-60, 0, 'freeze']]) {
    inp.wheelDown(3000); inp.mouseMove(dx, dy, 3050); inp.wheelUp(3400);
    assert.equal(NADES[inp.sample(3410).nadeType], kind);
  }
  assert.deepEqual(WHEEL.map((i) => NADES[i]), ['splat', 'flash', 'smoke', 'freeze']);
  // held long without a push: nothing happens
  inp.wheelDown(4000); inp.mouseMove(5, 3, 4100); inp.wheelUp(4600);
  s = inp.sample(4610);
  assert.equal(s.grenade, false); assert.equal(s.nadeType, -1);
  // after the wheel the mouse turns the view again
  inp.mouseMove(10, 0, 4700);
  assert.ok(inp.sample(4710).lookDX > 0);
});

test('network: the selected kind travels in the command, the stock in the snapshot', () => {
  const c = emptyCmd(); c.nadeType = 3; c.grenade = true;
  const t = emptyCmd(); applyCmd(t, packCmd(c));
  assert.equal(t.nadeType, 3); assert.equal(t.grenade, true);
  const old = emptyCmd(); applyCmd(old, packCmd(emptyCmd()).slice(0, 6));   // older 6-field command
  assert.equal(old.nadeType, -1);
  const sim = new Sim({ seed: 2 });
  const [a, b] = sim.players;
  a.nades.splat = 0; a.nades.smoke = 1; a.nades.flash = 2; a.nades.freeze = 1; a.nadeType = 'freeze';
  unpackNades(packNades(a), b, true);
  assert.deepEqual(NADES.map((k) => b.nades[k]), [0, 1, 2, 1]);
  assert.equal(b.nadeType, 'freeze');
});
