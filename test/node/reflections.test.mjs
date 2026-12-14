import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { EnvProbe } from '../../src/world/DynLights.js';

for (const every of [1, 2]) {
  test(`floor reflections blend every frame over ${6 * every} frames`, () => {
    const scene = new THREE.Scene();
    const renderer = {
      coordinateSystem: THREE.WebGLCoordinateSystem,
      shadowMap: { autoUpdate: true },
      getRenderTarget: () => null, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
      setRenderTarget() {}, render() { assert.equal(scene.environment, null); },
    };
    const probe = new EnvProbe(renderer, scene);
    probe.setSize(64, every);
    const targets = new Set();
    probe.filter.fromCubemap = (_, target = new THREE.WebGLCubeRenderTarget(64)) => {
      targets.add(target);
      return target;
    };
    const pos = new THREE.Vector3();
    probe.update(pos);
    assert.equal(probe.previous.value, scene.environment);
    const period = 6 * every;
    for (let frame = 1; frame < 5 * period; frame++) {
      const old = scene.environment;
      probe.update(pos);
      assert.equal(scene.environment !== old, frame % period === 0);
      if (frame >= period) {
        assert.notEqual(probe.previous.value, scene.environment);
        assert.ok(Math.abs(probe.mix.value - (frame % period + 1) / period) < 1e-6);
      }
    }
    probe.primed = false;
    probe.update(pos);
    assert.equal(probe.previous.value, scene.environment);
    assert.equal(probe.mix.value, 1);
    assert.equal(targets.size, 2);
    // Standing still should cost fewer captures, even when the camera rotates.
    // Walking again must finish the current fade before reusing its texture.
    const idle = scene.environment;
    for (let i = 0; i < 17; i++) probe.update(pos, 1);
    assert.equal(scene.environment, idle);
    probe.update(pos, 1);
    assert.notEqual(scene.environment, idle);
    const resumed = scene.environment;
    pos.x += 1;
    for (let i = 0; i < period - 1; i++) {
      const prev = probe.mix.value;
      probe.update(pos, 1);
      assert.ok(probe.mix.value >= prev);
    }
    assert.equal(probe.mix.value, 1);
    probe.update(pos, 1);
    assert.notEqual(scene.environment, resumed);
    probe.setSize(0);
    assert.equal(scene.environment, null);
    assert.equal(probe.previous.value, null);
    assert.equal(renderer.shadowMap.autoUpdate, true);
  });
}
