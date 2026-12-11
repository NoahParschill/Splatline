import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Sim } from '../../src/core/Sim.js';
import { Ballistics } from '../../src/weapon/Ballistics.js';
import { GRAVITY, GUNS } from '../../src/weapon/Guns.js';
import { TICK_DT } from '../../src/core/Loop.js';

function setup() {
  const sim = new Sim({ seed: 5 });
  sim.ai[0].frozen = true;
  sim.bounceChance = 0; // deterministic hit registration for these tests
  const [me, bot] = sim.players;
  me.shieldUntil = -1; bot.shieldUntil = -1; // no spawn protection for these tests
  return { sim, me, bot };
}

test('projectile follows the gravity arc', () => {
  const o = new THREE.Vector3(0, 2, 0), d = new THREE.Vector3(0, 0, -1);
  const p = Ballistics.predict(o, d, 100, 0.5);
  assert.ok(Math.abs(p.z + 50) < 1e-9);
  assert.ok(Math.abs(p.y - (2 - 0.5 * GRAVITY * 0.25)) < 1e-9);
});

test('ball hits a target volume in the open and registers points + elimination', () => {
  const { sim, me, bot } = setup();
  // open lane: x = 26, no bunkers between z = 10 and z = -5
  me.pos.set(26, 0, 10); bot.pos.set(26, 0, -5);
  me.prevPos.copy(me.pos); bot.prevPos.copy(bot.pos);
  const eye = me.eye();
  const target = new THREE.Vector3(26, 1.1, -5);
  assert.ok(sim.occ.lineOfSight(eye, target), 'test lane must be clear');
  // aim straight with drop compensation
  const dist = eye.distanceTo(target);
  const v = GUNS.pump.muzzleVel;
  const t = dist / v;
  const dir = target.clone().sub(eye).normalize();
  dir.y += (0.5 * GRAVITY * t * t) / dist;
  dir.normalize();
  let hit = null;
  sim.events.on('hit', (e) => { hit = e; });
  sim.ballistics.spawn(me, eye, dir, v, me.color);
  for (let i = 0; i < 60 && !hit; i++) sim.step(TICK_DT);
  assert.ok(hit, 'ball should hit the target');
  assert.equal(hit.target, bot);
  assert.equal(bot.alive, false);
  assert.equal(sim.points.score[0] >= 100, true);
  assert.equal(sim.points.rounds[0], 1);
});

test('ball is stopped by a bunker and never hits a target behind it', () => {
  const { sim, me, bot } = setup();
  // the fort's container row: outer wall at z 4.48..4.6 (solid at x = 0), 2.8 m high
  me.pos.set(0, 0, 8); bot.pos.set(0, 0, -4);
  me.prevPos.copy(me.pos); bot.prevPos.copy(bot.pos);
  const eye = me.eye();
  const dir = new THREE.Vector3(0, 1.1, -4).sub(eye).normalize();
  let hit = null, splat = null;
  sim.events.on('hit', (e) => { hit = e; });
  sim.events.on('splat', (e) => { splat = e; });
  sim.ballistics.spawn(me, eye, dir, 100, me.color);
  for (let i = 0; i < 60; i++) sim.step(TICK_DT);
  assert.equal(hit, null);
  assert.ok(splat && splat.box, 'paint should splat on the bunker');
  assert.ok(Math.abs(splat.point.z - 4.6) < 0.05, 'splat on the container wall');
  assert.equal(bot.alive, true);
});

test('magazine, fire cadence and reload timing', () => {
  const { sim, me } = setup();
  me.selectWeapon('spring');
  sim.step(0.5);
  const cmd = sim.humanCmd;
  cmd.fire = true;
  let shots = 0;
  sim.events.on('shot', (e) => { if (e.actor === me) shots++; });
  // 3 seconds of holding fire with a 1.35 s bolt cycle -> 3 shots (t=0, 1.35, 2.7)
  for (let i = 0; i < 180; i++) sim.step(TICK_DT);
  assert.equal(shots, 3);
  assert.equal(me.ammo.mag, GUNS.spring.magSize - 3);
  cmd.fire = false;
  cmd.reload = true; sim.step(TICK_DT);
  assert.equal(me.ammo.isReloading, true);
  for (let i = 0; i < Math.ceil(GUNS.spring.reloadTime / TICK_DT) + 2; i++) sim.step(TICK_DT);
  assert.equal(me.ammo.mag, GUNS.spring.magSize);
});

test('marker classes behave differently (rate, power, accuracy, capacity)', () => {
  const s = GUNS.spring, p = GUNS.pump, a = GUNS.auto;
  assert.ok(s.muzzleVel > p.muzzleVel && p.muzzleVel > a.muzzleVel);
  assert.ok(s.interval > p.interval && p.interval > a.interval);
  assert.ok(s.spread < p.spread && p.spread < a.spread);
  assert.ok(s.magSize < p.magSize && p.magSize < a.magSize);
  assert.deepEqual([s.sight, p.sight, a.sight], ['acog', 'iron', 'holo']);
});
