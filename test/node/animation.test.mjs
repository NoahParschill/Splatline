import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildCharacter, BONE_NAMES } from '../../src/actor/SkeletonBuilder.js';
import { AnimationController, ANIMATION_NAMES } from '../../src/actor/AnimationController.js';
import { Actor } from '../../src/actor/Actor.js';
import { Rng } from '../../src/core/Rng.js';

const REQUIRED = ['idle', 'run', 'strafe', 'aimUp', 'aimDown', 'shoot', 'reload', 'hit', 'death'];

function snapshot(bones) {
  return Object.fromEntries(Object.entries(bones).map(([n, b]) => [n, { q: b.quaternion.clone(), p: b.position.clone() }]));
}
function diff(a, b) {
  let d = 0;
  for (const n of Object.keys(a)) d += a[n].q.angleTo(b[n].q) + a[n].p.distanceTo(b[n].p);
  return d;
}

test('skeleton has a full humanoid bone set and one skinned mesh', () => {
  const c = buildCharacter({ team: 1 });
  assert.ok(c.mesh.isSkinnedMesh);
  assert.equal(c.skeleton.bones.length, BONE_NAMES.length);
  for (const b of ['hips', 'spine', 'chest', 'head', 'upperArm.L', 'foreArm.R', 'thigh.L', 'shin.R', 'foot.L']) assert.ok(c.bones[b], b);
});

test('every named animation exists and produces non-zero bone motion when played', () => {
  assert.deepEqual([...ANIMATION_NAMES].sort(), [...REQUIRED].sort());
  for (const name of REQUIRED) {
    const c = buildCharacter({ team: 1 });
    const clip = c.clips[name];
    assert.ok(clip, `${name} missing`);
    const mixer = new THREE.AnimationMixer(c.mesh);
    const action = mixer.clipAction(clip);
    action.play();
    mixer.update(0);
    const a = snapshot(c.bones);
    mixer.update(clip.duration * 0.37);
    const b = snapshot(c.bones);
    const motion = diff(a, b);
    assert.ok(motion > 0.02, `${name}: bone motion ${motion}`);
  }
});

test('controller blends locomotion, aim pitch, shoulder yaw, reload and death from sim state', () => {
  const c = buildCharacter({ team: 1 });
  const ctl = new AnimationController(c);
  const actor = new Actor({ id: 1, team: 1, name: 'b', color: 0, rng: new Rng(1) });
  actor.localVel = { x: 0, z: 0 };
  ctl.update(actor, 0.016, 0, 0);
  const idle = snapshot(c.bones);
  // run forward
  actor.localVel = { x: 0, z: 5 };
  for (let i = 0; i < 20; i++) ctl.update(actor, 0.016, i * 0.016, 0);
  assert.ok(ctl.w.run > 0.8, 'run weight');
  const run = snapshot(c.bones);
  assert.ok(Math.abs(run['thigh.L'].q.angleTo(idle['thigh.L'].q)) > 0.05, 'legs move when running');
  // strafe
  actor.localVel = { x: 5, z: 0 };
  for (let i = 0; i < 30; i++) ctl.update(actor, 0.016, i * 0.016, 0);
  assert.ok(ctl.w.strafe > 0.8, 'strafe weight');
  // aim up: upper-body blend
  actor.localVel = { x: 0, z: 0 };
  for (let i = 0; i < 30; i++) ctl.update(actor, 0.016, 1, 0);
  const level = c.bones.chest.quaternion.clone();
  actor.pitch = 0.9;
  ctl.update(actor, 0.016, 1, 0);
  assert.ok(c.bones.chest.quaternion.angleTo(level) > 0.1, 'chest pitches with aim');
  // shoulder-pivot yaw: aim 40 deg to the side while standing -> chest twists, body stays
  actor.pitch = 0;
  ctl.update(actor, 0.016, 1, 0.7);
  assert.ok(Math.abs(ctl.aimYawOffset) > 0.5, 'upper body takes the yaw difference');
  // death
  actor.alive = false;
  for (let i = 0; i < 60; i++) ctl.update(actor, 0.02, 2 + i * 0.02, 0.7);
  assert.ok(c.bones.hips.position.y < 0.6, 'character falls when eliminated');
});
