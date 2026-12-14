import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Actor } from '../../src/actor/Actor.js';
import { TICK_DT } from '../../src/core/Loop.js';
import { Occluders } from '../../src/world/Occluders.js';
import { createSweden } from '../../src/world/Sweden.js';

function walk(p, occ, frames) {
  let peak = 0;
  for (let i = 0; i < frames; i++) {
    p.prevPos.copy(p.pos);
    p.tickMove({}, 0, 1, TICK_DT, occ, i * TICK_DT);
    assert.ok(p.onGround, 'lost contact at ' + p.pos.toArray());
    peak = Math.max(peak, p.pos.y);
  }
  return peak;
}

test('Sweden: cross both raised road bridges on foot in both directions', () => {
  const { occluders } = createSweden();
  for (const side of [-1, 1]) for (const dir of [-1, 1]) for (const sprint of [false, true]) {
    const p = new Actor({});
    p.pos.set(side * (dir === 1 ? -32 : -7), 0, side * 21);
    p.yaw = -dir * side * Math.PI / 2;
    p.sprinting = sprint;
    assert.equal(walk(p, occluders, sprint ? 205 : 296), 2.5);
    assert.ok(dir * side * p.pos.x >= (dir === 1 ? -7 : 32));
    assert.equal(p.pos.y, 0);
  }
});

test('ordinary cover below knee height is walkable with sufficient headroom', () => {
  for (const [height, roof, allowed] of [[0.49, false, true], [0.5, false, false], [0.35, true, false]]) {
    const p = new Actor({}), occ = new Occluders();
    occ.add(new Vector3(-1, 0, -5), new Vector3(1, height, -1));
    if (roof) occ.add(new Vector3(-1, 2, -5), new Vector3(1, 3, 0));
    assert.equal(walk(p, occ, 40), allowed ? height : 0);
    assert.equal(p.pos.z < -2, allowed);
  }
});
