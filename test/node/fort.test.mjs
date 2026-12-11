// The container fort: tunnels and archways can be walked through, a jump inside a tunnel never
// touches the ceiling or pushes through a wall, and bots plan routes through the tunnels.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Sim } from '../../src/core/Sim.js';
import { TICK_DT } from '../../src/core/Loop.js';

function setup() {
  const sim = new Sim({ seed: 3 });
  for (const c of sim.ai) c.frozen = true;
  const me = sim.players[0];
  me.shieldUntil = 0;
  sim.players[1].pos.set(-27, 0, -18); sim.players[1].prevPos.copy(sim.players[1].pos);
  return { sim, me, cmd: sim.humanCmd };
}
const place = (a, x, z) => { a.pos.set(x, 0, z); a.prevPos.copy(a.pos); a.vel.set(0, 0, 0); };
const EAST = -Math.PI / 2;   // yaw that walks towards +x

test('fort: walk the whole container tunnel and out under the archway', () => {
  const { sim, me, cmd } = setup();
  place(me, -7.6, 3.4); cmd.yaw = EAST; cmd.moveY = 1;
  let minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < 3.8 / TICK_DT; i++) {
    sim.step(TICK_DT);
    if (me.pos.x < 8.4) { minZ = Math.min(minZ, me.pos.z); maxZ = Math.max(maxZ, me.pos.z); }
  }
  assert.ok(me.pos.x > 9, `walked out of the far end: x=${me.pos.x.toFixed(2)}`);
  assert.ok(minZ > 2.3 && maxZ < 4.5, `stayed inside the tunnel: z ${minZ.toFixed(2)}..${maxZ.toFixed(2)}`);
  assert.equal(me.pos.y, 0);
  // courtyard -> under the east archway (container overhead from 2.8 m)
  place(me, 0.5, 1.3); cmd.yaw = EAST;
  for (let i = 0; i < 2.2 / TICK_DT; i++) sim.step(TICK_DT);
  assert.ok(me.pos.x > 9, `walked out under the archway: x=${me.pos.x.toFixed(2)}`);
});

test('fort: jumping inside the tunnel stays below the ceiling and inside the walls', () => {
  const { sim, me, cmd } = setup();
  for (const z of [2.7, 3.4, 4.1]) {
    place(me, -1, z); cmd.yaw = EAST; cmd.moveY = 0;
    sim.step(TICK_DT);
    cmd.jump = true; sim.step(TICK_DT); cmd.jump = false;
    let top = 0, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < 70; i++) { sim.step(TICK_DT); top = Math.max(top, me.pos.y); minZ = Math.min(minZ, me.pos.z); maxZ = Math.max(maxZ, me.pos.z); }
    assert.ok(top > 0.5, `jumped (${top.toFixed(2)} m)`);
    assert.ok(top + 1.8 < 2.66, `head stays below the ceiling (${(top + 1.8).toFixed(2)} m)`);
    assert.ok(minZ > 2.3 && maxZ < 4.5 && Math.abs(minZ - maxZ) < 0.05, `not pushed sideways: z ${minZ.toFixed(2)}..${maxZ.toFixed(2)}`);
  }
});

test('fort: paint stops at the tunnel walls, and bots route through the side tunnel', () => {
  const { sim, me } = setup();
  // a shot from outside at the tunnel wall splats on it
  place(me, 0, 9);
  let splat = null;
  sim.events.on('splat', (e) => { splat ??= e; });
  const eye = me.eye();
  sim.ballistics.spawn(me, eye, new THREE.Vector3(0, 1.4, 3.4).sub(eye).normalize(), 100, me.color);
  for (let i = 0; i < 40; i++) sim.step(TICK_DT);
  assert.ok(splat && splat.box && Math.abs(splat.point.z - 4.6) < 0.05, 'paint lands on the outer tunnel wall');
  // path from the team-0 side into the courtyard: through the side tunnel and the row is ~14 m,
  // around through an archway it would be ~28 m
  const path = sim.nav.findPath(new THREE.Vector3(-2.9, 0, 12), new THREE.Vector3(1.9, 0, 0));
  assert.ok(path, 'a path exists');
  assert.ok(path.cost < 20, `short route through the tunnels (cost ${path.cost.toFixed(1)} m)`);
});
