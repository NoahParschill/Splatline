import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Box3 } from 'three';
import { parseModelLib, modelParts } from '../../src/world/ModelLib.js';
import { MAP_IDS, createArena } from '../../src/world/Arena.js';

const assets = {
  freight: 'frame metal panel', fieldcase: 'frame metal panel signal', braced: 'frame metal panel',
  frostlamp: 'bars frame glass roof', paper: 'fringe paper', book: 'cover foil pages',
  chest: 'brass iron wood', plinth: 'body brass', bench: 'base piping seat',
  pan: 'pigment rim', lever: 'grip mount pins',
};
for (let i = 0; i < 3; i++) {
  assets['slab' + i] = assets['zen' + i] = 'stone';
  assets['stump' + i] = 'bark cut grain';
  assets['memorial' + i] = 'base face relief';
}

function bounds(map) {
  return createArena(map).occluders.boxes.map(({ min, max }) => [...min.toArray(), ...max.toArray()]);
}

test('Blender details load with their material roles and preserve collision bounds on every map', async () => {
  const before = MAP_IDS.map(bounds);
  const bytes = await readFile(new URL('../../assets/models/details.glb', import.meta.url));
  await parseModelLib(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  for (const [name, roles] of Object.entries(assets)) {
    const parts = modelParts('detail_' + name);
    assert.ok(parts, name);
    assert.deepEqual(parts.map(([role]) => role).sort(), roles.split(' '), name);
    const box = new Box3();
    for (const [role, geo] of parts) {
      box.union(geo.boundingBox);
      for (const key of ['position', 'normal']) {
        assert.ok(geo.attributes[key].array.every(Number.isFinite), name + ' ' + role + ' ' + key);
      }
      assert.ok(geo.index.count && geo.index.count % 3 === 0);
    }
    assert.ok(!box.isEmpty());
    if (['freight', 'fieldcase', 'book', 'bench', 'plinth', 'chest', 'braced'].includes(name)) {
      assert.ok(Math.abs(box.min.y) < .001, name + ' grounded');
      assert.ok(box.max.y <= 1.02 && box.min.x >= -.53 && box.max.x <= .53, name + ' footprint');
    }
  }
  MAP_IDS.forEach((map, i) => assert.deepEqual(bounds(map), before[i], map));
});
