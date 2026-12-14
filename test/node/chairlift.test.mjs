import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseModelLib, modelParts } from '../../src/world/ModelLib.js';
import { createArena, buildArenaView } from '../../src/world/Arena.js';

test('Frostpass keeps all painted seats on their hangers in both directions', async () => {
  const arena = createArena('frost');
  const bytes = await readFile(new URL('../../assets/models/frost.glb', import.meta.url));
  await parseModelLib(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  assert.deepEqual(modelParts('frost_lift').map(([key]) => key).sort(),
    ['amber', 'rubber', 'shell', 'snow', 'steel']);
  const group = buildArenaView(arena);
  const lift = group.getObjectByName('chairlift');
  assert.equal(lift.children.length, 2);
  const [hardware, shells] = lift.children;
  assert.ok(hardware.geometry.attributes.color);
  assert.ok(shells.instanceColor);
  for (const mesh of lift.children) {
    assert.equal(mesh.count, 24);
    assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
  }
  for (const t of [0, 1, 21, 60]) {
    group.userData.update(1 / 60, t);
    const matrices = hardware.instanceMatrix.array;
    assert.deepEqual(matrices, shells.instanceMatrix.array);
    assert.ok(matrices.every(Number.isFinite));
    const distance = (t * 2.2) % 132;
    assert.ok(Math.abs(matrices[12] - (66 - distance)) < 1e-4);
    assert.ok(Math.abs(matrices[12 * 16 + 12] - (-66 + distance)) < 1e-4);
  }
});
