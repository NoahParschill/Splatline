// WOLFSDORF (voxel village): the collision/spawn side and the Minecraft-style block view.
//
// Every visible thing is a 1 m cube from the block grid in VoxelWorld.js. There is no smooth or
// rounded geometry anywhere: hills are terraces, roofs are blocky gables, trees are trunks plus
// leaf cubes, and only visible faces become triangles. Faces are merged per material (and per
// secret group, because those pieces move), so the whole village is a handful of draw calls.
// Textures are one 128 x 128 atlas of hand-painted 16 x 16 tiles, sampled with NearestFilter.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { modelParts } from './ModelLib.js';
import { setColor } from './ViewKit.js';
import { ACTOR } from '../actor/Actor.js';
import { Occluders } from './Occluders.js';
import { Secrets } from './Secrets.js';
import { SecretsView } from './SecretsView.js';
import { bakedMaterial } from './BakedLight.js';
import { buildWorld, SECRETS } from './VoxelWorld.js';
import { INFO, B, HX, HZ, PAD, NY, Y0, isOpaque } from './VoxelBlocks.js';
import { TILE, TILE_NAMES, TILES, ATLAS_COLS, ATLAS_ROWS, tilePixels, waterPixels, skyPixels } from './VoxelTex.js';

const FIELD = { halfX: HX, halfZ: HZ, wallH: 6 };
const MOON_DIR = new THREE.Vector3(-0.42, 0.52, -0.34).normalize();
const ATLAS_PX = TILE * ATLAS_COLS;
const WATER_TILE = TILE_NAMES.length;
const FACE = {
  px: { n: [1, 0, 0], v: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], f: 0 },
  nx: { n: [-1, 0, 0], v: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], f: 1 },
  py: { n: [0, 1, 0], v: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], f: 2 },
  ny: { n: [0, -1, 0], v: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], f: 3 },
  pz: { n: [0, 0, 1], v: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], f: 4 },
  nz: { n: [0, 0, -1], v: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], f: 5 },
};
const DIRS = [
  ['px', 1, 0, 0], ['nx', -1, 0, 0], ['py', 0, 1, 0], ['ny', 0, -1, 0], ['pz', 0, 0, 1], ['nz', 0, 0, -1],
];

// A jump reaches ACTOR.height + jumpVel^2 / 2g; maps.test wants another 0.3 m of headroom over
// that. Leaf canopies and a couple of thin roof courses start at y=2, which is a free-floating
// head-bump. Their visible blocks stay; only the collision volume's underside is lifted.
const JUMP_APEX = ACTOR.jumpVel ** 2 / (2 * ACTOR.gravity) + ACTOR.height;
const SAFE_OVERHEAD = Math.ceil((JUMP_APEX + 0.3) * 100) / 100;   // 2.86
const comp = (v, i) => (v[i] !== undefined ? v[i] : i === 0 ? v.x : i === 1 ? v.y : v.z);
const overlapsXZ = (a, b) =>
  comp(a.min, 0) < comp(b.max, 0) && comp(b.min, 0) < comp(a.max, 0) &&
  comp(a.min, 2) < comp(b.max, 2) && comp(b.min, 2) < comp(a.max, 2);

// ------------------------------------------------------------------ collision / spawns
// Converts the greedy-merged block boxes into the box world the simulation uses. Secret doors
// and the trap lid are left out: Secrets.addPassage / addTrap install their own boxes so they can
// open and close. Everything else is a merged block hitbox that exactly covers its blocks.
export function createVoxel() {
  const world = buildWorld();
  const occ = new Occluders();
  occ.bounds = { minX: -HX, maxX: HX, minZ: -HZ, maxZ: HZ };
  const passages = new Set(SECRETS.passages.map((p) => p.id));
  const lids = new Set(SECRETS.traps.filter((t) => t.kind === 'pit').map((t) => t.id));
  const colliders = world.boxes.filter((b) => !(b.group && (passages.has(b.group) || lids.has(b.group))));
  const supported = (b) => colliders.some((o) => o !== b && Math.abs(o.max[1] - b.min[1]) < 0.05 && overlapsXZ(o, b));
  for (const b of colliders) {
    // Lift only the collision underside of a low, unsupported overhead box. Keeping the block
    // visuals and world.boxes intact means the exact-coverage test still sees the real blocks,
    // while actors can no longer bump their head on an overhanging leaf cube.
    const minY = b.min[1] > ACTOR.height && b.min[1] < SAFE_OVERHEAD && b.max[1] > SAFE_OVERHEAD && !supported(b)
      ? SAFE_OVERHEAD : b.min[1];
    const h = b.max[1] - minY;
    occ.add(
      new THREE.Vector3(b.min[0], minY, b.min[2]),
      new THREE.Vector3(b.max[0], b.max[1], b.max[2]),
      h <= 1.1 ? 'low' : h < 2.2 ? 'medium' : 'tall',
    );
  }

  const secrets = new Secrets(occ);
  for (const s of SECRETS.switches) secrets.addSwitch(s);
  for (const p of SECRETS.passages) secrets.addPassage(p);
  for (const t of SECRETS.traps) secrets.addTrap(t);

  // The two y=2.1 switch boxes (the barn lantern and its mirror) are small interaction volumes,
  // not blocks. Lifting them to 2.86 would leave a 4 cm sliver that is hard to paint; instead give
  // each one a thin collider post down to the floor, so it is not a free-floating head-bump and
  // its 0.8 x 0.8 x 0.6 target keeps its size.
  for (const sw of secrets.switches) {
    const b = sw.box;
    if (b.min.y <= ACTOR.height || b.min.y >= SAFE_OVERHEAD) continue;
    if (occ.boxes.some((o) => o !== b && Math.abs(o.max.y - b.min.y) < 0.05 && overlapsXZ(o, b))) continue;
    const s = 0.08;
    const x = b.min.x + 0.04, z = b.min.z + 0.04;
    occ.add(new THREE.Vector3(x, 0, z), new THREE.Vector3(x + s, b.min.y, z + s), 'switch');
  }

  const spawns = world.spawns.map((s, i) => ({ team: s.team, pos: new THREE.Vector3(s.x, 0, s.z), yaw: s.yaw, index: i }));
  const ffa = world.ffa.map((s, i) => ({ pos: new THREE.Vector3(s.x, 0, s.z), yaw: s.yaw, index: 100 + i }));
  return { occluders: occ, shapes: [], spawns, ffa, field: FIELD, secrets, world, large: true, ceiling: 20 };
}

// ------------------------------------------------------------------ atlas + materials
// The tile painters and the UVs count rows from the top, but a DataTexture puts its first row at
// v = 0 (the bottom). Without this every block sampled the mirrored atlas row: logs came out as
// the empty last row (black), many blocks showed water or glowstone, every tile stood upside down
// (grass caps at the bottom) and the sky had its stars below the horizon.
function topDown(data, w, h) {
  const out = new Uint8Array(data.length), row = w * 4;
  for (let y = 0; y < h; y++) out.set(data.subarray(y * row, (y + 1) * row), (h - 1 - y) * row);
  return out;
}

function makeAtlasTexture() {
  const data = new Uint8Array(ATLAS_PX * ATLAS_PX * 4);
  const put = (index, px) => {
    const tx = index % ATLAS_COLS, ty = Math.floor(index / ATLAS_COLS);
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      const s = (y * TILE + x) * 4, d = ((ty * TILE + y) * ATLAS_PX + tx * TILE + x) * 4;
      data[d] = px[s]; data[d + 1] = px[s + 1]; data[d + 2] = px[s + 2]; data[d + 3] = px[s + 3];
    }
  };
  for (let i = 0; i < TILE_NAMES.length; i++) put(i, tilePixels(TILE_NAMES[i]));
  put(WATER_TILE, waterPixels());
  const t = new THREE.DataTexture(topDown(data, ATLAS_PX, ATLAS_PX), ATLAS_PX, ATLAS_PX, THREE.RGBAFormat);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function makeWaterTexture() {
  const px = waterPixels();
  const t = new THREE.DataTexture(topDown(new Uint8Array(px.buffer, px.byteOffset, px.byteLength), TILE, TILE), TILE, TILE, THREE.RGBAFormat);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}

const MATS = new WeakMap();
function voxelMaterials() {
  if (MATS.has(voxelMaterials)) return MATS.get(voxelMaterials);
  const atlas = makeAtlasTexture();
  const std = (o) => new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.94, metalness: 0, ...o });
  const M = {
    solid: bakedMaterial(std({}), 2.4),
    cutout: bakedMaterial(std({ alphaTest: 0.5, side: THREE.DoubleSide }), 2.4),
    glass: std({ transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide }),
    emit: new THREE.MeshBasicMaterial({ map: atlas, alphaTest: 0.5, side: THREE.DoubleSide, toneMapped: false }),
    water: new THREE.MeshStandardMaterial({ map: makeWaterTexture(), transparent: true, opacity: 0.78, depthWrite: false, roughness: 0.25, metalness: 0.1, side: THREE.DoubleSide }),
    sky: null,
  };
  const skyPx = skyPixels(256, 128, { u: 0.18, v: 0.3, r: 16, ring: 1.7, sun: [0.82, 0.56] });
  const sky = new THREE.DataTexture(topDown(new Uint8Array(skyPx.buffer, skyPx.byteOffset, skyPx.byteLength), 256, 128), 256, 128, THREE.RGBAFormat);
  sky.magFilter = THREE.NearestFilter; sky.minFilter = THREE.NearestFilter; sky.generateMipmaps = false;
  sky.colorSpace = THREE.SRGBColorSpace; sky.needsUpdate = true;
  M.sky = new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide, fog: false, toneMapped: false });
  MATS.set(voxelMaterials, M);
  return M;
}

// ------------------------------------------------------------------ meshing
// One geometry builder, shared by the merged world meshes and the per-secret meshes.
function pushFace(a, x, y, z, face, tile) {
  const f = FACE[face];
  const tx = tile % ATLAS_COLS, ty = Math.floor(tile / ATLAS_COLS);
  const e = 0.35 / ATLAS_PX;   // half a texel: no bleeding into the next tile
  const u0 = tx / ATLAS_COLS + e, u1 = (tx + 1) / ATLAS_COLS - e;
  const v1 = 1 - ty / ATLAS_ROWS - e, v0 = 1 - (ty + 1) / ATLAS_ROWS + e;
  // Two sides wind horizontally first. Keep grass edges, shutters and faces upright on all four.
  const uvs = tile === WATER_TILE ? [[0, 0], [0, 1], [1, 1], [1, 0]]
    : face === 'nx' || face === 'pz' ? [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]
    : [[u1, v0], [u1, v1], [u0, v1], [u0, v0]];
  const idx = a.pos.length / 3;
  for (let i = 0; i < 4; i++) {
    const v = f.v[i];
    a.pos.push(x + v[0], y + v[1], z + v[2]);
    a.nrm.push(f.n[0], f.n[1], f.n[2]);
    a.uv.push(uvs[i][0], uvs[i][1]);
  }
  a.idx.push(idx, idx + 1, idx + 2, idx, idx + 2, idx + 3);
}
function pushQuad(a, p0, p1, p2, p3, tile) {
  const tx = tile % ATLAS_COLS, ty = Math.floor(tile / ATLAS_COLS);
  const e = 0.35 / ATLAS_PX;
  const u0 = tx / ATLAS_COLS + e, u1 = (tx + 1) / ATLAS_COLS - e;
  const v1 = 1 - ty / ATLAS_ROWS - e, v0 = 1 - (ty + 1) / ATLAS_ROWS + e;
  const idx = a.pos.length / 3;
  const vs = [p0, p1, p2, p3], uvs = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  for (let i = 0; i < 4; i++) { a.pos.push(...vs[i]); a.nrm.push(0, 1, 0); a.uv.push(...uvs[i]); }
  a.idx.push(idx, idx + 1, idx + 2, idx, idx + 2, idx + 3);
}
function bag() { return { pos: [], nrm: [], uv: [], idx: [] }; }
function geometry(a) {
  if (!a.pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(a.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(a.nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(a.uv, 2));
  g.setIndex(a.idx);
  g.computeBoundingSphere();
  return g;
}

function visible(grid, t, x, y, z, dx, dy, dz) {
  const n = grid.get(x + dx, y + dy, z + dz);
  if (!isOpaque(n)) return n !== t;   // leaves/glass next to their own kind show no inner faces
  return false;
}

function buildBlockMesh(world, M) {
  const g = world.grid;
  const bins = { solid: bag(), cutout: bag(), glass: bag(), emit: bag(), water: bag() };
  const secrets = new Map();
  const secretNames = new Set(SECRETS.passages.map((p) => p.id));
  for (const t of SECRETS.traps) if (t.kind === 'pit') secretNames.add(t.id);
  const secretBag = (name) => { let b = secrets.get(name); if (!b) { b = bag(); secrets.set(name, b); } return b; };

  const x0 = -HX - PAD, x1 = HX + PAD, z0 = -HZ - PAD, z1 = HZ + PAD;
  for (let y = Y0; y < Y0 + NY; y++) for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
    const t = g.get(x, y, z);
    if (t === 0) continue;
    const info = INFO[t];
    const grp = g.groups[g.group(x, y, z)] || null;
    const secret = grp && secretNames.has(grp) ? secretBag(grp) : null;
    const target = secret || null;
    const push = (bin, face, tile) => pushFace(target || bins[bin], x, y, z, face, tile);
    const shape = info.shape;
    if (shape === 'cross') {
      const bin = info.mat === 'emit' ? 'emit' : 'cutout';
      const h = t === 27 || t === 31 || t === 32 ? 0.82 : 1;
      const a = 0.14, b = 0.86;
      const q = (p0, p1, p2, p3) => pushQuad(target || bins[bin], p0, p1, p2, p3, info.faces[0]);
      q([x + a, y, z + a], [x + b, y, z + b], [x + b, y + h, z + b], [x + a, y + h, z + a]);
      q([x + b, y, z + a], [x + a, y, z + b], [x + a, y + h, z + b], [x + b, y + h, z + a]);
      continue;
    }
    if (shape === 'torch') {
      const bin = 'emit';
      const sx = x + 6 / 16, sz = z + 6 / 16, ex = x + 10 / 16, ez = z + 10 / 16;
      const stick = TILES.planks_dark, flame = TILES.torch_flame;
      // a 4 px wooden post, 2 px flame pixels: visible as a cross from every side
      const post = [[sx, sz], [ex, sz], [ex, ez], [sx, ez]];
      for (let i = 0; i < 4; i++) {
        const [ax, az] = post[i], [bx, bz] = post[(i + 1) % 4];
        pushQuad(bins.solid, [bx, y, bz], [ax, y, az], [ax, y + 0.62, az], [bx, y + 0.62, bz], stick);
      }
      pushQuad(target || bins[bin], [sx, y + 0.5, sz], [ex, y + 0.5, sz], [ex, y + 0.92, sz], [sx, y + 0.92, sz], flame);
      pushQuad(target || bins[bin], [sx, y + 0.5, ez], [ex, y + 0.5, ez], [ex, y + 0.92, ez], [sx, y + 0.92, ez], flame);
      pushQuad(target || bins[bin], [sx, y + 0.5, sz], [sx, y + 0.5, ez], [sx, y + 0.92, ez], [sx, y + 0.92, sz], flame);
      pushQuad(target || bins[bin], [ex, y + 0.5, sz], [ex, y + 0.5, ez], [ex, y + 0.92, ez], [ex, y + 0.92, sz], flame);
      continue;
    }
    const bin = info.mat === 'cutout' ? 'cutout' : info.mat === 'glass' ? 'glass' : info.mat === 'emit' ? 'emit' : 'solid';
    if (shape === 'water') {
      if (g.get(x, y + 1, z) !== 0) continue;
      push('water', 'py', WATER_TILE);
      for (const [face, dx, dy, dz] of DIRS) if (!dy && visible(g, t, x, y, z, dx, dy, dz)) push('water', face, WATER_TILE);
      continue;
    }
    for (const [face, dx, dy, dz] of DIRS) if (visible(g, t, x, y, z, dx, dy, dz)) push(bin, face, info.faces[FACE[face].f]);
  }
  return { bins, secrets };
}

// ------------------------------------------------------------------ backdrop
// Blocky hills and spruce woods around the village (looks only: outside the block grid, no
// collision), so the village sits in a valley instead of floating as an island over the sky.
// Terraced hills rise from the ring's edge to ~16 blocks; only faces that can be seen are built.
const RING = 34;
function backdrop(bins) {
  const ix = HX + PAD, iz = HZ + PAD, ox = ix + RING, oz = iz + RING;
  const inside = (x, z) => x >= -ix && x < ix && z >= -iz && z < iz;
  const hash = (x, z) => { const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return n - Math.floor(n); };
  const height = (x, z) => {
    const dx = Math.max(0, Math.abs(x + 0.5) - ix), dz = Math.max(0, Math.abs(z + 0.5) - iz), d = Math.hypot(dx, dz);
    const n = Math.sin(x * 0.11) * Math.cos(z * 0.09) + 0.6 * Math.sin((x + z) * 0.05 + 1.7);
    return Math.min(17, Math.floor(-1 + d * 0.3 + n * 2.6 * Math.min(1, d / 8)));
  };
  const blocks = new Map(), key = (x, y, z) => ((x + 512) * 1024 + (z + 512)) * 64 + (y + 8);
  const put = (x, y, z, t) => { if (!inside(x, z)) blocks.set(key(x, y, z), t); };
  const H = new Map();
  for (let z = -oz; z < oz; z++) for (let x = -ox; x < ox; x++) if (!inside(x, z)) H.set(x * 4096 + z, height(x, z));
  const hAt = (x, z) => H.get(x * 4096 + z) ?? -1;
  for (const [k, h] of H) {
    const x = Math.round(k / 4096), z = k - x * 4096;
    const low = Math.min(hAt(x + 1, z), hAt(x - 1, z), hAt(x, z + 1), hAt(x, z - 1), h) - 1;
    for (let y = Math.max(-4, low); y <= h; y++) put(x, y, z, y === h ? B.GRASS : (y < h - 3 ? B.STONE : B.DIRT));
    // spruce woods: denser further out, none right at the village edge
    const dEdge = Math.max(Math.abs(x) - ix, Math.abs(z) - iz);
    if (dEdge > 3 && hash(x, z) < 0.022 + Math.min(0.03, dEdge * 0.001)) {
      const th = 4 + Math.floor(hash(z, x) * 3);
      for (let y = 1; y <= th; y++) put(x, h + y, z, B.SPRUCE_LOG);
      for (let l = 0; l < 3; l++) {
        const r = 2 - (l >> 1), y = h + th - 1 + l;
        for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
          if ((a || b) && Math.abs(a) + Math.abs(b) <= r + 1 && !blocks.has(key(x + a, y, z + b))) put(x + a, y, z + b, B.SPRUCE_LEAVES);
        }
      }
      put(x, h + th + 1, z, B.SPRUCE_LEAVES); put(x, h + th + 2, z, B.SPRUCE_LEAVES);
    }
  }
  const get = (x, y, z) => blocks.get(key(x, y, z)) || 0;
  for (const [k, t] of blocks) {
    const y = (k % 64) - 8, xz = Math.floor(k / 64), x = Math.floor(xz / 1024) - 512, z = (xz % 1024) - 512;
    const info = INFO[t];
    const bin = info.mat === 'cutout' ? 'cutout' : 'solid';
    for (const [face, dx, dy, dz] of DIRS) {
      if (dy < 0) continue;   // nothing looks at the underside
      // players are always inside the field: faces turned away from it can never be seen
      if ((dx > 0 && x >= ix) || (dx < 0 && x < -ix) || (dz > 0 && z >= iz) || (dz < 0 && z < -iz)) continue;
      const n = get(x + dx, y + dy, z + dz);
      if (isOpaque(n) || n === t) continue;
      if (dx || dz) {
        const nx = x + dx, nz = z + dz;
        if (inside(nx, nz) ? y < 0 : H.has(nx * 4096 + nz) && y <= hAt(nx, nz)) continue;   // buried in the next column
      }
      pushFace(bins[bin], x, y, z, face, info.faces[FACE[face].f]);
    }
  }
}

// Spread firelight through open cells, so even distant windows and torches light nearby
// blocks without more point lights. The largest value wins where light pools overlap.
function blockLight(grid) {
  const light = new Uint8Array(grid.t.length), levels = Array.from({ length: 10 }, () => []);
  const source = { [B.TORCH]: 8, [B.GLOWSTONE]: 9, [B.LIT]: 6, [B.FIRE]: 9, [B.JACK]: 5 };
  for (let y = Y0; y < Y0 + NY; y++) for (let z = -HZ - PAD; z < HZ + PAD; z++) for (let x = -HX - PAD; x < HX + PAD; x++) {
    const i = grid.idx(x, y, z), k = source[grid.t[i]];
    if (k) { light[i] = k; levels[k].push(x, y, z); }
  }
  for (let k = levels.length - 1; k > 1; k--) {
    const cells = levels[k];
    for (let i = 0; i < cells.length; i += 3) for (const [, dx, dy, dz] of DIRS) {
      const x = cells[i] + dx, y = cells[i + 1] + dy, z = cells[i + 2] + dz;
      if (!grid.inside(x, y, z)) continue;
      const j = grid.idx(x, y, z);
      if (light[j] >= k - 1 || isOpaque(grid.t[j])) continue;
      light[j] = k - 1;
      levels[k - 1].push(x, y, z);
    }
  }
  // Sample the four cells touching each corner on the bright side of a face. Solid
  // neighbours shade concave corners. Outside the grid the backdrop gets open sky.
  return (geo) => {
    const { position: p, normal: n } = geo.attributes;
    const data = new THREE.Uint8BufferAttribute(new Uint8Array(p.count * 4), 4, true);
    for (let i = 0; i < p.count; i++) {
      const x = Math.floor(p.getX(i) + n.getX(i) * 0.5);
      const y = Math.floor(p.getY(i) + n.getY(i) * 0.5);
      const z = Math.floor(p.getZ(i) + n.getZ(i) * 0.5);
      let sum = 0, closed = 0;
      for (let k = 0; k < 4; k++) {
        const a = x - (n.getX(i) ? 0 : k & 1);
        const b = y - (n.getY(i) ? 0 : n.getX(i) ? k & 1 : k >> 1);
        const c = z - (n.getZ(i) ? 0 : k >> 1);
        if (!grid.inside(a, b, c)) continue;
        const j = grid.idx(a, b, c);
        if (isOpaque(grid.t[j]) && !light[j]) closed++;
        sum += light[j];
      }
      const warm = Math.min(1, (sum / (9 * Math.max(1, 4 - closed))) ** 3);
      data.setXYZW(i, warm, warm * 0.39, warm * 0.095, 1 - closed * 0.15);
    }
    geo.setAttribute('aLight', data);
  };
}

// ------------------------------------------------------------------ view
export function buildVoxelView(arena) {
  const world = arena.world || buildWorld();
  const M = voxelMaterials();
  const group = new THREE.Group();
  group.name = 'arena';

  const { bins, secrets } = buildBlockMesh(world, M);
  backdrop(bins);
  const bake = blockLight(world.grid);
  const add = (a, mat, name, cast = true) => {
    const geo = geometry(a);
    if (!geo) return null;
    if (mat.userData.baked) bake(geo);
    const m = new THREE.Mesh(geo, mat);
    m.name = name; m.castShadow = cast; m.receiveShadow = true;
    group.add(m);
    return m;
  };
  add(bins.solid, M.solid, 'voxel_solid');
  add(bins.cutout, M.cutout, 'voxel_cutout');
  add(bins.glass, M.glass, 'voxel_glass', false);
  add(bins.emit, M.emit, 'voxel_emit', false);
  add(bins.water, M.water, 'voxel_water', false);

  // secrets: one mesh per moving piece, in world coordinates at its closed place
  const sv = new SecretsView();
  const secretMeshes = new Map();
  for (const [name, bag] of secrets) {
    const m = add(bag, M.solid, 'secret_' + name);
    if (m) secretMeshes.set(name, m);
  }
  for (const p of SECRETS.passages) { const m = secretMeshes.get(p.id); if (m) sv.passage(p.id, m); }
  for (const t of SECRETS.traps) if (t.kind === 'pit') { const m = secretMeshes.get(t.id); if (m) sv.trap(t.id, m); }

  // glows for every switch: a small pulsing cube at the switch box, and the physical look of the
  // lever / lantern / keg / pumpkin / latch where the block grid does not already provide it
  const glowGeo = new THREE.BoxGeometry(1, 1, 1);
  // One mesh per lever, including the brass pins. Keep the pulsing target independent.
  const lever = modelParts('detail_lever');
  const colors = { grip: 0xab6734, mount: 0x504843, pins: 0xc89856 };
  const handleGeo = lever
    ? mergeGeometries(lever.map(([role, g]) => setColor(g.clone(), colors[role])))
    : new THREE.BoxGeometry(0.14, 0.62, 0.14);
  const handleMat = new THREE.MeshStandardMaterial(lever
    ? { vertexColors: true, roughness: 0.85 }
    : { color: 0x6a4a2a, roughness: 1 });
  for (const s of SECRETS.switches) {
    const [a, b] = s.box;
    const mat = new THREE.MeshBasicMaterial({ color: switchColor(s.look), transparent: true, opacity: 0.55, toneMapped: false });
    const mesh = new THREE.Mesh(glowGeo, mat);
    mesh.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    mesh.scale.set(0.33, 0.33, 0.33);
    mesh.name = 'switch_' + s.id;
    group.add(mesh);
    sv.glow(s.id, mesh);
    if (s.look === 'lever') {
      const handle = new THREE.Mesh(handleGeo, handleMat);
      handle.position.copy(mesh.position);
      if (lever) handle.rotation.y = mesh.position.z < 0 ? Math.PI : 0;
      else handle.position.y += 0.1;
      handle.castShadow = true;
      group.add(handle);
    }
  }

  // sky: one equirect pixel dome with the big moon and its ring
  const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 16), M.sky);
  sky.name = 'sky';
  sky.frustumCulled = false;
  group.add(sky);

  // torches: flames get a few real lights (dark map: these are what you see by), plus fireflies
  const lamps = [];
  const torchPos = world.torches
    .map(([x, y, z]) => new THREE.Vector3(x + 0.5, y + 0.9, z + 0.5))
    .sort((a, b) => (Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)));
  for (const p of torchPos.slice(0, 14)) lamps.push({ pos: p, color: 0xffa04a, intensity: 9, dist: 8 });
  for (const [x, y, z] of (world.glows || []).slice(0, 4)) lamps.push({ pos: new THREE.Vector3(x + 0.5, y + 0.5, z + 0.5), color: 0xffcc7a, intensity: 12, dist: 12 });
  for (const p of [[0, 3.5, 0], [0, 3.0, 28], [0, 2.6, -29]]) lamps.push({ pos: new THREE.Vector3(...p), color: 0xffb060, intensity: 7, dist: 10 });

  const ffGeo = new THREE.BufferGeometry();
  const ffPos = [], ffSeed = [];
  for (let i = 0; i < 140; i++) {
    const a = (i / 140) * Math.PI * 2, r = 6 + (i * 37 % 40);
    ffPos.push(Math.cos(a) * r, 1.2 + (i * 13 % 20) / 10, Math.sin(a) * r);
    ffSeed.push(i * 1.7);
  }
  ffGeo.setAttribute('position', new THREE.Float32BufferAttribute(ffPos, 3));
  const fireflies = new THREE.Points(ffGeo, new THREE.PointsMaterial({ color: 0xd8ff8a, size: 0.09, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
  fireflies.name = 'fireflies';
  group.add(fireflies);

  const env = {
    // bright moonlit night: dark enough for lamps and torches to matter, light enough that blocks,
    // paths and players read at 30 m (the earlier values left most of the village black)
    background: 0x111a2c,
    fog: { color: 0x394467, near: 16, far: 128 },
    far: 260,
    exposure: 1.5,
    hemi: { sky: 0x7991c7, ground: 0x645268, intensity: 1.16 },
    sun: { color: 0xb4c8ff, intensity: 2.2, dir: MOON_DIR, dist: 70, box: [-62, 62, 52, -52], near: 4, far: 180, bias: -0.0007, normalBias: 0.06, needsShadow: true },
    fill: { color: 0x4a5f98, intensity: 0.4, pos: [20, 10, 10] },
    lamps,
    decalAmbient: 0.55,
  };

  let t = 0;
  const update = (dt, time) => {
    t = time ?? t + dt;
    for (let i = 0; i < lamps.length; i++) {
      const l = env.live?.[i];
      if (l) l.intensity = lamps[i].intensity * (0.92 + 0.08 * Math.sin(t * 9 + i * 1.7));
    }
    if (fireflies) {
      const p = fireflies.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const s = ffSeed[i];
        p.setX(i, p.getX(i) + Math.sin(t * 0.7 + s) * 0.006);
        p.setY(i, 1.2 + ((Math.sin(t * 0.9 + s) + 1) * 0.8));
        p.setZ(i, p.getZ(i) + Math.cos(t * 0.6 + s) * 0.006);
      }
      p.needsUpdate = true;
    }
    if (M.water.map) { M.water.map.offset.y = -t * 0.035; }
  };

  group.userData = {
    env,
    sunDir: MOON_DIR,
    sky,
    field: arena.field,
    paintable: [M.solid],
    update,
    secretsView: sv,
  };
  return group;
}

function switchColor(look) {
  switch (look) {
    case 'keg': return 0xff7a30;
    case 'pumpkin': return 0xffb02a;
    case 'lantern': return 0xffc060;
    case 'latch': return 0xb8b8c8;
    default: return 0xffd070;
  }
}
