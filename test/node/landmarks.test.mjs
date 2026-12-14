import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Group } from 'three';
import { createArena, MAP_IDS } from '../../src/world/Arena.js';
import { dressArena } from '../../src/world/Landmarks.js';
import { parseModelLib, modelParts } from '../../src/world/ModelLib.js';

const data = readFileSync(new URL('../../assets/models/sweden.glb', import.meta.url));
await parseModelLib(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));

test('Sweden has all village assemblies in the shared GLB', () => {
  for (const name of ['villa','guest','barn','boathouse','sauna','bridge','jetty','cellar',
    'wagon','skiff','pole','mill','overpass','moose','paddock','logs','dinghy']) {
    const parts = modelParts('sve_' + name);
    assert.ok(parts?.length, name);
    for (const [, geometry] of parts) {
      assert.ok(geometry.attributes.position.array.every(Number.isFinite), name);
    }
  }
});

for (const id of MAP_IDS) test(id + ' has bounded decorative geometry and preserves map updates', () => {
  const group = new Group();
  const arena = createArena(id);
  let time;
  group.userData.update = (_, t) => { time = t; };
  dressArena(group, arena);
  assert.ok(group.children.length > 0 && group.children.length <= 6);
  group.userData.update(.016, 2.45);
  assert.equal(time, 2.45);
  group.updateMatrixWorld(true);
  let count = 0;
  for (const mesh of group.children) {
    assert.ok(mesh.matrixWorld.elements.every(Number.isFinite));
    const { position, color } = mesh.geometry.attributes;
    assert.equal(color.count, position.count);
    assert.ok(position.array.every(Number.isFinite) && color.array.every(Number.isFinite));
    count += position.count / 3;
  }
  assert.ok(count <= 12000, String(count));
});
