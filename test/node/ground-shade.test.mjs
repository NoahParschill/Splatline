import test from 'node:test';
import assert from 'node:assert/strict';
import { groundShade } from '../../src/world/GroundShade.js';

const rect = { minX: -4, minZ: -8, maxX: 4, maxZ: 8 };
const cover = { min: { x: 1, y: 0, z: -6 }, max: { x: 2, y: 2, z: -5 } };

test('ground contact follows the paint coordinates and fades out from each footprint', () => {
  const { data, width, height } = groundShade(rect, [cover]).image;
  const at = (x, z) => data[Math.floor((z + 8) * height / 16) * width + Math.floor((x + 4) * width / 8)];
  assert.ok(at(1.5, -5.5) < at(2.1, -5.5));
  assert.ok(at(2.1, -5.5) < at(2.35, -5.5));
  assert.equal(at(3, -5.5), 255);
  assert.equal(at(1.5, 5.5), 255);
  assert.deepEqual(groundShade(rect, [cover, cover]).image.data, data);
});

test('moving gates, nets, and raised objects leave no baked floor shadows', () => {
  const map = groundShade(rect, [
    { ...cover, off: true }, { ...cover, off: false }, { ...cover, kind: 'net' },
    { ...cover, min: { ...cover.min, y: 1 } },
  ]);
  assert.ok(map.image.data.every((v) => v === 255));
});
