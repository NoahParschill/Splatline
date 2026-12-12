// WOLFSDORF (src/world/Voxel.js): a 110 x 88 m, point-symmetric 1 m voxel village. The test builds
// the real block grid (no renderer), checks the Minecraft grass cap and the other painted tiles,
// proves the greedy collision boxes exactly cover the solid blocks, walks the 1-block terraces from
// a spawn (and proves a 2-block ledge is not climbable), resolves the church-tower secret and the
// two gameplay traps, exercises the view budgets and finally lets bots play. Run:
//   node test/node/map-voxel.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MAPS, registerMap, createArena } from '../../src/world/Arena.js';
import { createVoxel, buildVoxelView } from '../../src/world/Voxel.js';
import { buildWorld, SECRETS, standable, reachable } from '../../src/world/VoxelWorld.js';
import { B, INFO, HX, HZ, COLLIDE_PAD, GX, GZ, NY, Y0, isSolid } from '../../src/world/VoxelBlocks.js';
import { TILE_NAMES, TILES, tilePixels } from '../../src/world/VoxelTex.js';
import { Sim } from '../../src/core/Sim.js';
import { TICK_DT } from '../../src/core/Loop.js';
import { ACTOR } from '../../src/actor/Actor.js';

// The integration owns the real registration in Arena.js; this makes the file runnable on its own.
if (!MAPS.voxel) {
  registerMap({ id: 'voxel', name: 'WOLFSDORF', tag: 'Voxel village at night', dark: true, large: true }, createVoxel, buildVoxelView);
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const run = (sim, secs) => { for (let i = 0; i < Math.round(secs / TICK_DT); i++) sim.step(TICK_DT); };
const put = (sim, p, x, z, yaw = 0, y = 0) => {
  p.pos.set(x, y, z); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0); p.yaw = yaw;
  if (p.human) sim.cmds.get(p.id).yaw = yaw;
};
const freeze = (sim) => { for (const c of sim.ai) c.frozen = true; for (const p of sim.players) p.shieldUntil = 0; return sim; };

test('the block grid builds a 110 x 88 village: 1 m cubes, terraced hills, dense cover', () => {
  const arena = createVoxel();
  assert.deepEqual(arena.field, { halfX: 55, halfZ: 44, wallH: 6 });
  assert.equal(arena.large, true);
  assert.equal(arena.ceiling, 20);
  assert.ok(arena.world, 'createVoxel exposes the grid for the view');
  assert.ok(arena.world.boxes.length > 900, `merged hitboxes ${arena.world.boxes.length}`);
  assert.ok(arena.occluders.boxes.length >= arena.world.boxes.length, 'switches/traps add collision');

  let blocks = 0;
  const w = arena.world;
  for (let y = Y0; y < Y0 + NY; y++) for (let z = -HZ; z < HZ; z++) for (let x = -HX; x < HX; x++) if (w.grid.get(x, y, z)) blocks++;
  assert.ok(blocks > 20000, `blocks ${blocks}`);
  // 1 m block grid: every collision box starts and ends on an integer grid line
  for (const b of w.boxes) for (const v of [...b.min, ...b.max]) assert.ok(Number.isInteger(v), `box vertex ${v} is on the 1 m grid`);

  // Terraces: the hills are 1-block steps, not smooth. A few hundred exposed steps are enough.
  let rises = 0, walls = 0;
  const g = w.grid;
  for (let z = -40; z <= 40; z += 2) for (let x = -52; x <= 52; x += 2) {
    for (const [dx, dz] of [[1, 0], [0, 1]]) {
      const a = g.get(x, 1, z), b = g.get(x + dx, 1, z + dz);
      if (isSolid(a) && !isSolid(b)) rises++;
      if (!isSolid(a) && isSolid(b) && isSolid(g.get(x + dx, 2, z + dz))) walls++;
    }
  }
  assert.ok(rises > 100, `terrace edges ${rises}`);
  assert.ok(walls > 10, `stacked block walls ${walls}`);
});

test('painted atlas: Minecraft grass cap with a 2-5 px jagged green edge, dirt below and sides', () => {
  assert.equal(TILE_NAMES[0], 'grass_top');
  assert.equal(TILE_NAMES[1], 'grass_side');
  assert.deepEqual(INFO[B.GRASS].faces, [TILES.grass_side, TILES.grass_side, TILES.grass_top, TILES.dirt, TILES.grass_side, TILES.grass_side]);
  assert.equal(INFO[B.DIRT].faces[0], TILES.dirt);
  // no grass side is ever rendered without the cap tile; the four sides and the top are the tagged ones
  for (const side of [0, 1, 4, 5]) assert.equal(INFO[B.GRASS].faces[side], TILES.grass_side);
  assert.equal(INFO[B.GRASS].faces[2], TILES.grass_top);
  assert.equal(INFO[B.GRASS].faces[3], TILES.dirt);

  const px = tilePixels('grass_side');
  const green = (i) => px[i + 1] > px[i] + 25 && px[i + 1] > 80;
  for (let x = 0; x < 16; x++) {
    assert.ok(green((0 * 16 + x) * 4), `grass cap reaches the top at column ${x}`);
    let depth = 0;
    while (depth < 16 && green((depth * 16 + x) * 4)) depth++;
    assert.ok(depth >= 2 && depth <= 5, `jagged cap is 2-5 px deep at column ${x} (${depth})`);
    for (let y = depth + 1; y < 16; y++) assert.ok(!green((y * 16 + x) * 4), `dirt below the cap at ${x},${y}`);
  }
  // deterministic (fixed seeds): painting twice gives the same pixels; the tile fills its square
  assert.deepEqual(tilePixels('grass_side'), px);
  assert.equal(px.length, 16 * 16 * 4);
  const top = tilePixels('grass_top');
  let greens = 0;
  for (let i = 0; i < top.length; i += 4) if (top[i + 1] > top[i] + 20) greens++;
  assert.ok(greens > 100, `noisy green grass top (${greens} green pixels)`);
  // the atlas tiles are distinct: grass, dirt, stone, oak and leaves do not share a painted tile
  const unique = new Set(['grass_side', 'grass_top', 'dirt', 'stone', 'planks', 'log_side', 'leaves'].map((n) => TILES[n]));
  assert.equal(unique.size, 7);
});

test('Minecraft palette: sand beach, sandstone building, spruce forest and glowstone lamps are real blocks', () => {
  // the new tiles are distinct 16 x 16 paintings, all inside the single 8 x 8 atlas
  for (const n of ['sand', 'sandstone_top', 'sandstone_side', 'spruce_log_side', 'spruce_log_top', 'spruce_leaves', 'glowstone']) {
    assert.ok(TILE_NAMES.includes(n), `tile ${n} exists`);
    assert.equal(tilePixels(n).length, 16 * 16 * 4);
    assert.ok(TILES[n] < 64, `${n} fits the atlas`);
  }
  assert.equal(INFO[B.SAND].faces.filter((f) => f === TILES.sand).length, 6);
  assert.deepEqual(INFO[B.SANDSTONE].faces, [TILES.sandstone_side, TILES.sandstone_side, TILES.sandstone_top, TILES.sandstone_top, TILES.sandstone_side, TILES.sandstone_side]);
  assert.equal(INFO[B.SPRUCE_LEAVES].opaque, false);
  assert.equal(INFO[B.GLOWSTONE].mat, 'emit');

  // sand is pale beige (red > green > blue), sandstone has a hard pale cap over sediment lines,
  // spruce needles are dark green with alpha gaps, glowstone has warm bright pixels.
  const mean = (n, f) => { const p = tilePixels(n); let s = 0, k = 0; for (let i = 0; i < p.length; i += 4) { if (!p[i + 3]) continue; s += f(p, i); k++; } return s / k; };
  assert.ok(mean('sand', (p, i) => p[i]) > mean('sand', (p, i) => p[i + 1]) && mean('sand', (p, i) => p[i + 1]) > mean('sand', (p, i) => p[i + 2]), 'sand is warm beige');
  const side = tilePixels('sandstone_side');
  assert.ok(side[(0 * 16 + 4) * 4] > side[(6 * 16 + 4) * 4] + 10, 'sandstone side has a pale top course');
  assert.ok(mean('spruce_leaves', (p, i) => p[i + 1]) > mean('spruce_leaves', (p, i) => p[i]) + 8, 'spruce needles are green');
  const leaves = tilePixels('spruce_leaves');
  let holes = 0;
  for (let i = 3; i < leaves.length; i += 4) if (leaves[i] === 0) holes++;
  assert.ok(holes > 20, `spruce leaves keep Minecraft-style alpha gaps (${holes})`);
  let bright = 0;
  const glow = tilePixels('glowstone');
  for (let i = 0; i < glow.length; i += 4) if (glow[i] > 210 && glow[i + 1] > 150) bright++;
  assert.ok(bright > 40, `glowstone has bright clusters (${bright})`);

  // placed in the world, not only painted: beach along the brook/pond, a sandstone-and-spruce
  // house, conifers at the forest edge and block lamps in the square/church.
  const w = buildWorld(), g = w.grid;
  const count = (t) => {
    let n = 0;
    for (let y = Y0; y < Y0 + NY; y++) for (let z = -HZ; z < HZ; z++) for (let x = -HX; x < HX; x++) if (g.get(x, y, z) === t) n++;
    return n;
  };
  assert.ok(count(B.SAND) > 120, `sand beach (${count(B.SAND)})`);
  assert.ok(count(B.SANDSTONE) > 40, `sandstone building (${count(B.SANDSTONE)})`);
  assert.ok(count(B.SPRUCE_LOG) > 80, `spruce trunks (${count(B.SPRUCE_LOG)})`);
  assert.ok(count(B.SPRUCE_LEAVES) > 500, `spruce needles (${count(B.SPRUCE_LEAVES)})`);
  assert.ok(count(B.GLOWSTONE) >= 4, `glowstone lamps (${count(B.GLOWSTONE)})`);
  assert.ok(w.glows.length >= 4, `glowstone light positions (${w.glows.length})`);

  // the view keeps one merged emissive mesh for glowstone and lights the new lamps; no extra draws.
  const view = buildVoxelView(createArena('voxel'));
  assert.ok(view.getObjectByName('voxel_emit'), 'emissive glowstone mesh exists');
  let draws = 0;
  view.traverse((o) => { if (o.isMesh || o.isPoints || o.isLine) draws++; });
  assert.ok(draws < 200, `draw calls ${draws}`);
});

test('spawns: 24 point-mirrored, >=7 per team, inside the field, free, 12 FFA; no spawn sees another', () => {
  const sim = new Sim({ map: 'voxel', seed: 3, teamSize: 6 });
  const { spawns, occluders: occ, field } = sim.arena;
  assert.equal(sim.arena.large, true);
  assert.equal(sim.players.length, 12, '8-12 player map');
  assert.equal(sim.slots, 12, '12 FFA slots');
  assert.equal(spawns.length, 24);
  assert.equal(spawns.filter((s) => s.team === 0).length, 12);
  assert.equal(spawns.filter((s) => s.team === 1).length, 12);
  for (let i = 0; i < spawns.length; i += 2) {
    const a = spawns[i], b = spawns[i + 1];
    assert.deepEqual([a.team, b.team], [0, 1]);
    assert.ok(Math.abs(a.pos.x + b.pos.x) < 1e-9 && Math.abs(a.pos.z + b.pos.z) < 1e-9, 'point mirror');
    assert.ok(Math.abs(Math.abs(a.yaw - b.yaw) - Math.PI) < 1e-6, 'opposite facing');
  }
  for (const s of spawns) {
    assert.ok(Math.abs(s.pos.x) < field.halfX && Math.abs(s.pos.z) < field.halfZ, `spawn ${s.index} inside the field`);
    assert.ok(!occ.blocked(s.pos.x, s.pos.z, ACTOR.radius + 0.08), `spawn ${s.index} (${s.pos.x}, ${s.pos.z}) free`);
  }
  assert.equal(sim.arena.ffa.length, 12);
  for (const s of sim.arena.ffa) {
    assert.ok(Math.abs(s.pos.x) < field.halfX && Math.abs(s.pos.z) < field.halfZ, 'FFA spot inside the field');
    assert.ok(!occ.blocked(s.pos.x, s.pos.z, ACTOR.radius + 0.08), 'FFA spot is free');
  }
  assert.ok(sim.ffaSpots().length >= 24, `FFA spots ${sim.ffaSpots().length}`);

  const eye = (s) => V(s.pos.x, ACTOR.eyeStand, s.pos.z);
  const t0 = spawns.filter((s) => s.team === 0), t1 = spawns.filter((s) => s.team === 1);
  for (const a of t0) for (const b of t1) {
    assert.ok(!occ.lineOfSight(eye(a), eye(b)), `spawn ${a.index} sees enemy spawn ${b.index}`);
    assert.ok(sim.nav.findPath(a.pos, b.pos), `path ${a.index} -> ${b.index}`);
  }
  // three lanes/flanks with cover every 6-8 m: dense village waist-to-head cover near every open spot
  const cover = occ.boxes.filter((b) => b.min.y < 0.5 && b.max.y >= 1.0 && b.max.y <= 6.0);
  let samples = 0, worst = 0;
  for (let x = -53; x <= 53; x += 2) for (let z = -42; z <= 42; z += 2) {
    if (occ.blocked(x, z, 0.5)) continue;
    samples++;
    let nearest = Infinity;
    for (const b of cover) {
      const dx = Math.max(b.min.x - x, 0, x - b.max.x), dz = Math.max(b.min.z - z, 0, z - b.max.z);
      nearest = Math.min(nearest, Math.hypot(dx, dz));
    }
    worst = Math.max(worst, nearest);
  }
  assert.ok(samples > 800, `open floor samples ${samples}`);
  assert.ok(worst <= 8, `cover within 8 m everywhere (worst ${worst.toFixed(1)} m)`);

  for (const s of t0) {
    assert.ok(!occ.lineOfSight(eye(s), V(0, 1.6, 0)), `spawn ${s.index} overviews the square`);
    assert.ok(!occ.lineOfSight(eye(s), V(0, 1.6, -39)), `spawn ${s.index} overviews the enemy camp`);
  }
});

test('the greedy hitboxes exactly cover every solid block and nothing else', () => {
  const w = buildWorld();
  const X0 = -HX - COLLIDE_PAD, X1 = HX + COLLIDE_PAD, Z0 = -HZ - COLLIDE_PAD, Z1 = HZ + COLLIDE_PAD;
  const count = new Map();
  for (const b of w.boxes) {
    for (let y = b.min[1]; y < b.max[1]; y++) for (let z = b.min[2]; z < b.max[2]; z++) for (let x = b.min[0]; x < b.max[0]; x++) {
      assert.ok(isSolid(w.grid.get(x, y, z)), `box ${JSON.stringify(b)} covers non-solid ${x},${y},${z}`);
      const k = `${x},${y},${z}`;
      count.set(k, (count.get(k) || 0) + 1);
    }
  }
  for (let y = 0; y < NY - 2; y++) for (let z = Z0; z < Z1; z++) for (let x = X0; x < X1; x++) {
    if (!isSolid(w.grid.get(x, y, z))) continue;
    assert.equal(count.get(`${x},${y},${z}`), 1, `solid block ${x},${y},${z} is covered exactly once`);
  }
  // adjacent boxes do not overlap (a greedy merge, not a pile)
  for (let i = 0; i < w.boxes.length; i++) for (let j = i + 1; j < w.boxes.length; j++) {
    const a = w.boxes[i], b = w.boxes[j];
    const over = a.min[0] < b.max[0] && b.min[0] < a.max[0] && a.min[1] < b.max[1] && b.min[1] < a.max[1] && a.min[2] < b.max[2] && b.min[2] < a.max[2];
    assert.ok(!over, `hitboxes ${i} and ${j} overlap`);
  }
});

test('1-block terraces are reachable; a 2-block ledge is not climbable', () => {
  const w = buildWorld();
  const s = w.spawns[0];
  const walk = reachable(w, [Math.floor(s.x), 0, Math.floor(s.z)]);
  assert.ok(walk.count > 2000, `reachable cells ${walk.count}`);
  for (const [name, x, y, z] of w.goals) assert.ok(walk.has(x, y, z), `${name} is reachable by 1-block steps (${x},${y},${z})`);

  // The walking model climbs exactly one level, never two: physical runs at a real 1-block step
  // and a real 2-block ledge (both found on the map, with a free approach cell).
  const g = w.grid;
  const occ = createVoxel().occluders;
  const free = (x, z) => !occ.blocked(x + 0.5, z + 0.5, ACTOR.radius + 0.08);
  let step1 = null, step2 = null;
  for (let z = -40; z <= 40 && !(step1 && step2); z++) for (let x = -50; x <= 50 && !(step1 && step2); x++) {
    if (!standable(g, x, 0, z) || !free(x, z)) continue;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz;
      if (!free(x - dx, z - dz)) continue;
      if (!step1 && standable(g, nx, 1, nz) && !isSolid(g.get(x, 1, z))) step1 = { x, z, nx, nz };
      if (!step2 && standable(g, nx, 2, nz) && !isSolid(g.get(x, 1, z)) && !isSolid(g.get(x, 2, z))) step2 = { x, z, nx, nz };
    }
  }
  assert.ok(step1, 'the map has an accessible 1-block step');
  assert.ok(step2, 'the map has an accessible 2-block ledge');

  const sim = new Sim({ map: 'voxel', seed: 5, bots: 0 });
  freeze(sim);
  const me = sim.players[0];
  const climb = (st) => {
    put(sim, me, st.x + 0.5, st.z + 0.5, Math.atan2(-(st.nx - st.x), -(st.nz - st.z)));
    const cmd = sim.cmds.get(me.id);
    cmd.moveX = 0; cmd.moveY = 1; cmd.sprint = false; cmd.jump = true;
    let top = 0;
    for (let i = 0; i < Math.round(1.2 / TICK_DT); i++) { sim.step(TICK_DT); top = Math.max(top, me.pos.y); }
    return top;
  };
  const y1 = climb(step1);
  assert.ok(y1 >= 0.75, `a 1-block step is climbable (y ${y1.toFixed(2)} at ${step1.x},${step1.z})`);
  const y2 = climb(step2);
  assert.ok(y2 < 0.75, `a 2-block wall is not climbable (y ${y2.toFixed(2)} at ${step2.x},${step2.z})`);
});

test('the church-tower lever opens the passages; the barn pit and the well keg warn and fire', () => {
  const sim = new Sim({ map: 'voxel', seed: 9, bots: 1 });
  freeze(sim);
  const S = sim.secrets, me = sim.players[0];
  assert.equal(S.switches.length, 10);
  assert.equal(S.passages.length, 4);
  assert.equal(S.traps.length, 8);
  S._link();
  assert.equal(SECRETS.switches.length, 10);
  for (const sw of S.switches) {
    assert.ok(S.ready(sw, sim.time), `${sw.id} ready at start`);
    assert.ok(sw.targets.length > 0);
  }
  for (const t of S.traps) assert.ok(S.switches.some((sw) => sw.targets.includes(t)), `${t.id} is wired to a switch`);

  // lever in the church tower: its passages open under the square, then close again
  const north = S.get('churchDoor_n'), green = S.get('greenDoor_n');
  const a = V(26.4, 1.5, 8.5), b = V(28.6, 1.5, 8.5);
  const inside = V(7, 1.5, 8.5), through = V(20, 1.5, 8.5);
  assert.ok(!north.open && !north.box.off);
  assert.ok(!sim.occ.lineOfSight(a, b), 'closed door hides the church');
  assert.equal(sim.occ.raycast(a, b)?.box, north.box, 'paint stops on the closed door');
  assert.ok(!sim.occ.lineOfSight(inside, through), 'the covered way under the square is sealed');
  const log = [];
  for (const t of ['secretOpen', 'trapWarn', 'trapFire']) sim.events.on(t, (e) => log.push({ type: t, ...e }));
  assert.ok(S.trigger(S.get('bellLever_n'), me, sim), 'the lever is usable');
  assert.ok(north.open && green.open, 'the church door and the village-green door open');
  assert.ok(north.box.off && green.box.off);
  assert.ok(sim.occ.lineOfSight(a, b), 'open: the church doorway is clear');
  assert.ok(sim.occ.lineOfSight(inside, through), 'open: you can walk the covered way under the square');
  assert.equal(log.filter((e) => e.type === 'secretOpen').length, 2);
  // the point mirror has its own lever: same wiring, opposite corner
  assert.ok(S.trigger(S.get('bellLever_s'), me, sim));
  assert.ok(S.get('churchDoor_s').open && S.get('greenDoor_s').open);
  run(sim, north.openFor + 0.5);
  assert.ok(!north.open && !north.box.off, 'the door closes on the timer');
  assert.ok(!sim.occ.lineOfSight(inside, through), 'the covered way seals again');

  // barn plank floor: the lantern arms the pit, warning first, then the lid drops into a real pit
  const pit = S.get('barnPit_n'), lantern = S.get('barnLantern_n');
  S.trigger(lantern, me, sim);
  assert.ok(pit.warnUntil > sim.time, 'pit warns before it opens');
  assert.equal(log.filter((e) => e.type === 'trapWarn' && e.trap === pit).length, 1);
  assert.ok(!S.ready(lantern, sim.time), 'lantern is busy during the warning');
  run(sim, 1.0);
  assert.ok(pit.pit.open, 'the pit lid drops');
  assert.equal(log.filter((e) => e.type === 'trapFire' && e.trap === pit).length, 1);
  assert.ok(pit.cdUntil > sim.time, 'pit has a cooldown');
  put(sim, me, -37, 28.5, 0, 2);
  run(sim, 1.0);
  assert.ok(me.pos.y < -0.2, `a player over the pit falls (y ${me.pos.y.toFixed(2)})`);

  // powder keg at the well: warning, then a burst that can hurt a near player
  const keg = S.get('wellBurst_n'), trigger = S.get('wellKeg_n');
  S.trigger(trigger, me, sim);
  assert.ok(keg.warnUntil > sim.time, 'keg warns');
  run(sim, 1.0);
  assert.equal(log.filter((e) => e.type === 'trapFire' && e.trap === keg).length, 1);
  assert.ok(keg.cdUntil > sim.time);
  assert.ok(!S.ready(trigger, sim.time));
});

test('the view is block-built, animated, paints only solid ground and stays well under 200 draws', () => {
  const arena = createArena('voxel');
  const view = buildVoxelView(arena);
  assert.ok(view.isGroup);
  let draws = 0, tris = 0;
  view.traverse((o) => {
    if (o.isMesh || o.isPoints || o.isLine) {
      draws++;
      const p = o.geometry?.getAttribute('position');
      if (p) tris += (o.geometry.index ? o.geometry.index.count : p.count) / 3;
    }
  });
  assert.ok(draws > 12, `geometry ${draws}`);
  assert.ok(draws < 200, `draw calls ${draws}`);
  assert.ok(tris > 10000, `triangles ${tris}`);

  const u = view.userData;
  assert.equal(u.field.halfX, 55);
  assert.equal(u.field.halfZ, 44);
  assert.ok(u.sunDir.isVector3 && Math.abs(u.sunDir.length() - 1) < 1e-6);
  assert.ok(u.sky && u.sky.material.side === THREE.BackSide, 'moon sky dome');
  assert.ok(u.env.sun && u.env.sun.needsShadow && u.env.sun.far >= 150, 'shadow camera covers the village');
  assert.ok(u.env.fog && u.env.fog.far >= 100 && u.env.far >= 200, 'night fog and far plane');
  assert.ok(u.env.lamps.length >= 8, `lamplight ${u.env.lamps.length}`);
  assert.ok(u.paintable.includes(view.getObjectByName('voxel_solid').material), 'solid blocks can be painted');
  assert.ok(!u.paintable.includes(view.getObjectByName('voxel_water').material), 'water is not painted');
  const atlas = view.getObjectByName('voxel_solid').material.map;
  assert.equal(atlas.magFilter, THREE.NearestFilter);
  assert.equal(atlas.minFilter, THREE.NearestFilter);
  assert.equal(atlas.generateMipmaps, false);

  const sv = u.secretsView;
  assert.equal(sv.passages.size, 4);
  assert.equal(sv.traps.size, 2, 'both barn pit lids are registered');
  assert.equal(sv.glows.size, 10);
  for (const id of ['bellLever_n', 'wellKeg_s', 'scarecrow_n']) assert.ok(sv.glows.has(id));
  const before = new THREE.Vector3();
  sv.glows.get('bellLever_n').getWorldPosition(before);
  assert.doesNotThrow(() => { u.update(0.016, 2.5); sv.update(arena.secrets, 2.5); });
  assert.ok(view.getObjectByName('fireflies').geometry.attributes.position.count >= 100);
});

test('bots play a short match on the voxel map without crashing or getting stuck', () => {
  let stuck = 0, samples = 0, elims = 0;
  for (const [seed, mode] of [[11, 'coop'], [22, 'ffa']]) {
    const sim = new Sim({ seed, botVsBot: true, bots: 3, map: 'voxel', mode });
    sim.events.on('elimination', () => elims++);
    const hist = new Map();
    for (let i = 0; i < 35 / TICK_DT; i++) {
      sim.step(TICK_DT);
      if (i % 60) continue;
      for (const c of sim.ai) {
        const p = c.self;
        if (!p.alive) { hist.delete(p); continue; }
        assert.ok(Number.isFinite(p.pos.x) && Number.isFinite(p.pos.y) && Number.isFinite(p.pos.z), 'position is finite');
        const h = hist.get(p) || [];
        h.push({ x: p.pos.x, z: p.pos.z, moving: !!c.bb.path && c.bb.pathIndex < c.bb.path.length });
        if (h.length > 4) h.shift();
        hist.set(p, h);
        if (h.length === 4 && h.every((e) => e.moving) && Math.hypot(h[3].x - h[0].x, h[3].z - h[0].z) < 0.4) { stuck++; h.length = 0; }
        samples++;
      }
    }
  }
  assert.ok(elims >= 2, `bots find each other (${elims} eliminations)`);
  assert.ok(stuck <= Math.max(2, samples * 0.02), `stuck bots ${stuck} of ${samples}`);
});
