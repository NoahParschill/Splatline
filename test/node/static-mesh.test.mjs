import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { indexBatch } from '../../src/world/StaticMesh.js';
import { boxAO } from '../../src/world/MapKit.js';
import { bakeLight } from '../../src/world/BakedLight.js';

test('batch indexing preserves every corner, including lighting and UV seams', () => {
  const geo = new THREE.BoxGeometry(2, 1, 4, 12, 12, 12).toNonIndexed();
  geo.clearGroups();
  bakeLight(geo);
  geo.attributes.aLight.setW(1, .61);
  const old = geo.clone();
  indexBatch(geo);
  assert.ok(geo.index);
  assert.ok(geo.attributes.position.count < old.attributes.position.count / 2);
  const flat = geo.toNonIndexed();
  for (const [k, attr] of Object.entries(old.attributes)) assert.deepEqual(flat.attributes[k].array, attr.array, k);
});

test('AO falloff crosses grid boundaries on both sides of the origin', () => {
  for (const x of [-10, 0, 5]) {
    const b = new THREE.Box3(new THREE.Vector3(x + .1, 0, 1), new THREE.Vector3(x + .5, 2, 2));
    const ao = boxAO([b]);
    assert.ok(ao(x - .1, 0, 1.5, 0, 1) < 1);
    assert.equal(ao(x - 5, 0, 1.5, 0, 1), 1);
    assert.equal(ao(x - 5, 0, 1.5, 0, -1), .8);
  }
});
