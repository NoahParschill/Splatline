// The maps. createArena(map) is renderer-free (used by sim, AI, server and tests) and returns the
// collision world, spawns and field size; buildArenaView(arena, mats) turns it into a handful of
// merged draw calls (one per material) plus the map's lighting and atmosphere (userData.env).
//
// PAINT YARD (this file): speedball-style arena in a container yard at dusk.
// STORM DRAIN (Drain.js): an underground canal maze.  PLAYROOM (Playroom.js): a giant kids' room.
// FROSTPASS (Frostpass.js): a snowed-in mountain village.
// NIGHT MARKET (Market.js): a neon street market at night, after the rain.
// SKYHOOP STADIUM (Stadium.js): a wizard-sports stadium at golden hour, played with wands.
// HOLLOW PINES (Forest.js): a campground in a foggy pine forest at night, lit by fires and lamps.
// DOCKING BAY 7 (Hangar.js): a starship hangar; blasters and the energy blade (weapon kit 'blaster').
// STARSHIP HALCYON (Starship.js): a starship deck with sliding doors; pulse pistol only (kit 'pulse').
// MAPLE SHRINE (Shrine.js): a temple garden in autumn with a koi pond in the middle.
// SMUGGLER'S COVE (Cove.js): a pirate cove at sunset with a wrecked ship and sea caves.
// MIDNIGHT MUSEUM (Museum.js): a museum at night with a dinosaur skeleton under a glass roof.
// MIDSOMMARSJÖN (Sweden.js): a Swedish midsummer lake with farms, a canal and three crossings.
// WOLFSDORF (Voxel.js): a Minecraft-style voxel village at night.
// BLACKWOOD MANOR (Manor.js): a dark manor estate with a walkable mansion at night.
// VERDANT RIFT (Alien.js): an alien jungle over a glowing crystal ravine.
//
// A MAP ENTRY (MAPS below): { id, name, tag, dark?, large? }.
//  dark:  lamps matter (bots switch theirs on, beams are drawn, LED vests light their surroundings).
//  large: a map for 8-12 players (6 against 6, or 12 in free for all): the menu tags it
//         "LARGE · 8-12 PLAYERS", free for all gets 12 slots (else 4), and the floor paint is
//         stamped at a higher resolution (Quality paintResLarge). It needs at least 6 spawns per
//         team (12 in total are used by 6v6) and space for 12 free-for-all spawns.
//  The map's create function may also return `secrets` (world/Secrets.js: switches, passages, traps)
//  and its view may set `env.far` (camera far plane, default 400) next to the fog and the sun
//  shadow box, which have to cover the whole field (see applyEnv in Game.js).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Occluders } from './Occluders.js';
import { SIGN_CELLS, signUV, YARD_SUN } from './Materials.js';
import { PROPS, mirrorProp, buildProp, addPropParts, addCylinder, drumModel } from './Props.js';
import { fortParts, fortKind, FORT_LIGHTS, FORT_CEIL, SOUTH_COLOR } from './Fort.js';
import { modelParts } from './ModelLib.js';
import { portBackdrop } from './Port.js';
import { dressArena } from './Landmarks.js';
import { indexBatch } from './StaticMesh.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { setColor, worldUV, unshare, keyBias } from './ViewKit.js';
import { createDrain, buildDrainView } from './Drain.js';
import { createPlayroom, buildPlayroomView } from './Playroom.js';
import { createFrostpass, buildFrostpassView } from './Frostpass.js';
import { createMarket, buildMarketView } from './Market.js';
import { createStadium, buildStadiumView } from './Stadium.js';
import { createForest, buildForestView } from './Forest.js';
import { createHangar, buildHangarView } from './Hangar.js';
import { createStarship, buildStarshipView } from './Starship.js';
import { createShrine, buildShrineView } from './Shrine.js';
import { createCove, buildCoveView } from './Cove.js';
import { createMuseum, buildMuseumView } from './Museum.js';
import { createSweden, buildSwedenView } from './Sweden.js';
import { createVoxel, buildVoxelView } from './Voxel.js';
import { createManor, buildManorView } from './Manor.js';
import { createAlien, buildAlienView } from './Alien.js';

export const FIELD = { halfX: 30, halfZ: 20, wallH: 3.2 };

export const MAPS = {
  yard: { id: 'yard', name: 'CONTAINER YARD', tag: 'Container yard at dusk', dark: true },
  drain: { id: 'drain', name: 'STORM DRAIN', tag: 'Underground canal maze', dark: true },
  playroom: { id: 'playroom', name: 'PLAYROOM', tag: 'Giant kids\u2019 room \u00b7 you are toy-sized' },
  frost: { id: 'frost', name: 'FROSTPASS', tag: 'Snowed-in mountain village \u00b7 midday' },
  market: { id: 'market', name: 'NIGHT MARKET', tag: 'Neon street market after the rain', dark: true },
  stadium: { id: 'stadium', name: 'SKYHOOP STADIUM', tag: 'Wizard sports stadium \u00b7 wands only' },
  forest: { id: 'forest', name: 'HOLLOW PINES', tag: 'Foggy campground at night', dark: true },
  hangar: { id: 'hangar', name: 'DOCKING BAY 7', tag: 'Starship hangar \u00b7 blasters & energy blade' },
  starship: { id: 'starship', name: 'STARSHIP HALCYON', tag: 'Starship deck \u00b7 pulse pistol only' },
  shrine: { id: 'shrine', name: 'MAPLE SHRINE', tag: 'Temple garden in autumn' },
  cove: { id: 'cove', name: "SMUGGLER'S COVE", tag: 'Pirate cove at sunset' },
  museum: { id: 'museum', name: 'MIDNIGHT MUSEUM', tag: 'Museum at night', dark: true },
  sweden: { id: 'sweden', name: 'MIDSOMMARSJÖN', tag: 'Swedish midsummer lake farms', large: true },
  voxel: { id: 'voxel', name: 'WOLFSDORF', tag: 'Voxel village at night', dark: true, large: true },
  manor: { id: 'manor', name: 'BLACKWOOD MANOR', tag: 'Manor at night in a thunderstorm', dark: true, large: true },
  alien: { id: 'alien', name: 'VERDANT RIFT', tag: 'Alien jungle over a crystal ravine', dark: true, large: true },
};
export const MAP_IDS = Object.keys(MAPS);
// dark maps: lamps make a difference there (bots switch theirs on, beams are drawn)
export const isDarkMap = (id) => !!MAPS[id]?.dark;
export const isLargeMap = (id) => !!MAPS[id]?.large;
export const mapId = (id) => (MAPS[id] ? id : 'yard');

const CREATE = { drain: createDrain, playroom: createPlayroom, frost: createFrostpass, market: createMarket, stadium: createStadium, forest: createForest, hangar: createHangar, starship: createStarship, shrine: createShrine, cove: createCove, museum: createMuseum, sweden: createSweden, voxel: createVoxel, manor: createManor, alien: createAlien };
const VIEW = { drain: buildDrainView, playroom: buildPlayroomView, frost: buildFrostpassView, market: buildMarketView, stadium: buildStadiumView, forest: buildForestView, hangar: buildHangarView, starship: buildStarshipView, shrine: buildShrineView, cove: buildCoveView, museum: buildMuseumView, sweden: buildSwedenView, voxel: buildVoxelView, manor: buildManorView, alien: buildAlienView };

export function createArena(map = 'yard') {
  const id = mapId(map);
  const arena = (CREATE[id] || createYard)();
  arena.map = id;
  arena.large = isLargeMap(id);
  return arena;
}

// Adds a map at runtime (tests build throwaway arenas this way; the real maps are in the tables above).
export function registerMap(meta, create, view = null) {
  MAPS[meta.id] = meta;
  CREATE[meta.id] = create;
  if (view) VIEW[meta.id] = view;
  if (!MAP_IDS.includes(meta.id)) MAP_IDS.push(meta.id);
}

export function buildArenaView(arena, mats, opts = {}) {
  const group = (VIEW[arena.map] || buildYardView)(arena, mats, opts);
  group.userData.map = arena.map;
  dressArena(group, arena);
  return group;
}

// One half of the field (z > 0 side = player side). Mirrored point-symmetrically for the AI side.
// h: 1.0 = crouch cover, 1.5 = medium, 2.3+ = tall.
const HALF = [
  { type: 'box', x: -24, z: 8, sx: 1.2, sy: 1.0, sz: 10, color: 0x9b59b6 },         // snake (low)
  { type: 'can', x: -12, z: 6, r: 0.75, sy: 2.3, color: 0x2ecc71 },
  { type: 'can', x: 14, z: 4.5, r: 0.75, sy: 2.3, color: 0x2ecc71 },
  { type: 'box', x: 8, z: 10, sx: 2.6, sy: 1.5, sz: 1.2, color: 0xe67e22 },         // temple
  { type: 'box', x: 20, z: 12, sx: 1.6, sy: 1.3, sz: 1.6, color: 0xe74c3c },        // dorito-ish
  { type: 'box', x: -18, z: 14, sx: 1.6, sy: 1.3, sz: 1.6, color: 0xe74c3c },
  { type: 'box', x: -6, z: 12, sx: 4.2, sy: 2.4, sz: 0.8, color: 0x3498db },        // tall wall
  { type: 'box', x: 22, z: 2.5, sx: 0.8, sy: 2.4, sz: 5, color: 0x3498db },
  { type: 'box', x: 0, z: 17, sx: 3.2, sy: 1.5, sz: 1.0, color: 0x1abc9c },         // spawn bunker
  { type: 'box', x: -15, z: 2.2, sx: 3.0, sy: 1.4, sz: 1.2, color: 0xf1c40f },
  { type: 'box', x: 27, z: 15, sx: 1.4, sy: 1.6, sz: 1.4, color: 0x8e44ad },
];

export function arenaShapes() {
  const out = [];
  for (const s of HALF) {
    out.push(s);
    if (s.x === 0 && s.z === 0) continue;
    out.push({ ...s, x: -s.x, z: -s.z });
  }
  for (const p of PROPS) out.push({ type: 'prop', ...p }, { type: 'prop', ...mirrorProp(p) });
  return out;
}

const yardFinish = s => s.sy >= 2 ? 'steel' :
  (s.sy <= 1.1 && Math.max(s.sx,s.sz)>3) || Math.max(s.sx,s.sz)>=2.5 ? 'concrete' : 'crate';

function createYard() {
  const occ = new Occluders();
  occ.bounds = { minX: -FIELD.halfX, maxX: FIELD.halfX, minZ: -FIELD.halfZ, maxZ: FIELD.halfZ };
  const shapes = arenaShapes();
  for (const s of shapes) {
    if (s.type === 'prop') { addPropParts(occ, s); continue; }
    if (s.type === 'can') addCylinder(occ, s.x, s.z, s.r, 0, s.sy);
    else occ.addCentered(s.x, s.z, s.sx, s.sy, s.sz, s.sy <= 1.1 ? 'low' : s.sy < 2 ? 'medium' : 'tall').finish = yardFinish(s);
  }
  // The container fort in the middle (tunnels, courtyard, archways; see Fort.js).
  for (const p of fortParts()) occ.add(new THREE.Vector3(...p.min), new THREE.Vector3(...p.max), fortKind(p)).finish = p.part==='step'?'wood':'steel';
  // Perimeter nets (block movement and paint).
  const { halfX: X, halfZ: Z, wallH: H } = FIELD;
  occ.add(new THREE.Vector3(-X - 0.4, 0, -Z - 0.4), new THREE.Vector3(X + 0.4, H, -Z), 'net');
  occ.add(new THREE.Vector3(-X - 0.4, 0, Z), new THREE.Vector3(X + 0.4, H, Z + 0.4), 'net');
  occ.add(new THREE.Vector3(-X - 0.4, 0, -Z), new THREE.Vector3(-X, H, Z), 'net');
  occ.add(new THREE.Vector3(X, 0, -Z), new THREE.Vector3(X + 0.4, H, Z), 'net');

  // Several spawn points per team along the back line (point-symmetric). Team 0 looks toward -Z.
  const spawns = [];
  for (const x of [0, -11, 11, -22, 22]) {
    spawns.push({ team: 0, pos: new THREE.Vector3(x, 0, 18.6), yaw: 0 });
    spawns.push({ team: 1, pos: new THREE.Vector3(-x, 0, -18.6), yaw: Math.PI });
  }
  // extra spots between them for bigger matches (up to 4 humans vs 6 bots)
  for (const x of [-5.5, 5.5, -16.5, 16.5]) {
    spawns.push({ team: 0, pos: new THREE.Vector3(x, 0, 18.6), yaw: 0 });
    spawns.push({ team: 1, pos: new THREE.Vector3(-x, 0, -18.6), yaw: Math.PI });
  }
  spawns.forEach((s, i) => { s.index = i; });
  return { occluders: occ, shapes, spawns, field: FIELD };
}


// ---------------------------------------------------------------- view helpers
// Crate faces: the frame texture repeats once per ~1.3 m so boards keep their proportions.
function crateUV(geo, sx, sy, sz) {
  const uv = geo.attributes.uv;
  const dims = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]]; // px nx py ny pz nz
  const per = uv.count / 6;
  for (let f = 0; f < 6; f++) {
    const nu = Math.max(1, Math.round(dims[f][0] / 1.3)), nv = Math.max(1, Math.round(dims[f][1] / 1.3));
    for (let k = 0; k < per; k++) { const i = f * per + k; uv.setXY(i, uv.getX(i) * nu, uv.getY(i) * nv); }
  }
  return geo;
}

// A textured quad (sign / floor decal) with UVs into the sign atlas.
function signQuad(cell, w, h, x, y, z, ry = 0, flat = false) {
  const g = new THREE.PlaneGeometry(w, h);
  const [u0, v0, u1, v1] = signUV(cell);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? u1 : u0, uv.getY(i) ? v1 : v0);
  if (flat) g.rotateX(-Math.PI / 2);
  g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}

const SIDE_TINTS = {
  steel: [[0x2f7f8f, 0x2e5f9e], [0xa8452b, 0xc06a2a]],   // [team0 side], [team1 side]
  drum: [0x3a6fb0, 0xb83a3a],
};

function buildYardView(arena, mats) {
  const group = new THREE.Group();
  group.name = 'arena';
  const { halfX: X, halfZ: Z, wallH: H } = arena.field;
  const buckets = { steel: [], skin: [], concrete: [], crate: [], drum: [], signs: [], markings: [], post: [], lampHead: [], rubber: [], plastic: [], metal: [], hay: [], burlap: [], wood: [] };

  // --- ground: one big slab, world-tiled asphalt
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(X * 2 + 60, Z * 2 + 60), mats.ground);
  ground.rotation.x = -Math.PI / 2;
  const guv = ground.geometry.attributes.uv;
  for (let i = 0; i < guv.count; i++) guv.setXY(i, guv.getX(i) * (X * 2 + 60) / 4, guv.getY(i) * (Z * 2 + 60) / 4);
  ground.receiveShadow = true;
  ground.name = 'ground';
  group.add(ground);

  // --- cover pieces
  let tintIdx = 0;
  for (const s of arena.shapes) {
    if (s.type === 'prop') {
      buildProp(s, (bucket, g, col) => { setColor(g, col); buckets[bucket].push(g.index ? g.toNonIndexed() : g); });
      continue;
    }
    const side = s.z > 0.01 ? 0 : s.z < -0.01 ? 1 : (s.x >= 0 ? 0 : 1);
    if (s.type === 'can') {
      const tint0 = new THREE.Color(SIDE_TINTS.drum[side]);
      if (drumModel(s.x, s.z, s.r, s.sy, (c, x, y, z, ny) => c.copy(tint0).multiplyScalar(ny > 0.5 ? 0.75 : 1), (b, g, col) => { setColor(g, col); buckets[b].push(g); })) continue;
      const g = new THREE.CylinderGeometry(s.r, s.r, s.sy, 22, 1);
      const tint = new THREE.Color(SIDE_TINTS.drum[side]);
      setColor(g, (c, x, y, z, ny) => c.copy(tint).multiplyScalar(ny > 0.5 ? 0.7 : 1));
      g.translate(s.x, s.sy / 2, s.z);
      buckets.drum.push(g);
      continue;
    }
    const kind = yardFinish(s);
    const g = kind === 'concrete' ? new RoundedBoxGeometry(s.sx, s.sy, s.sz, 1, 0.045)
      : new THREE.BoxGeometry(s.sx, s.sy, s.sz);
    if (kind === 'crate') {
      crateUV(g, s.sx, s.sy, s.sz);
      const tint = new THREE.Color(side === 0 ? 0xe8e2d6 : 0xf0d8c8).multiplyScalar(0.92 + ((tintIdx++ * 37) % 10) / 100);
      setColor(g, (c, x, y, z, ny) => c.copy(tint).multiplyScalar(ny > 0.5 ? 0.95 : 1));
    } else if (kind === 'concrete') {
      // RoundedBoxGeometry keeps the six BoxGeometry face groups in order.
      // Choose one projection per face: interpolating across a normal threshold
      // would smear the warning stripe over the bevel and onto the cap.
      const { position, uv } = g.attributes;
      for (let i = 0; i < position.count; i++) {
        const axis = Math.floor(3 * i / position.count);
        const u = axis === 0 ? position.getZ(i) : position.getX(i);
        uv.setXY(i, u / 2.2, axis === 1 ? 0.4 + position.getZ(i) * 0.035 : position.getY(i) / s.sy + 0.5);
      }
      setColor(g, (c, x, y, z, ny) => {
        const foot = THREE.MathUtils.smoothstep(y + s.sy / 2, 0, 0.12);
        c.setRGB(1, 0.985, 0.96).multiplyScalar((0.58 + 0.42 * foot) * (ny > 0.5 ? 0.92 : 1));
      });
    } else {
      // containers / steel walls: centre tower gets the yard yellow
      const base = s.x === 0 && s.z === 0 ? new THREE.Color(0xd2a12a) : new THREE.Color(SIDE_TINTS.steel[side][(tintIdx++) % 2]);
      g.translate(0, s.sy / 2, 0);
      worldUV(g, 2.4, s.sy);
      g.translate(0, -s.sy / 2, 0);
      setColor(g, (c, x, y, z, ny) => {
        c.copy(base);
        if (ny > 0.5) c.multiplyScalar(0.75);
        else if (y < -s.sy / 2 + 0.12) c.multiplyScalar(0.55);      // dark bottom rail
        else if (y > s.sy / 2 - 0.1) c.multiplyScalar(0.8);         // top rail
      });
    }
    g.translate(s.x, s.sy / 2, s.z);
    buckets[kind].push(g.index ? g.toNonIndexed() : g);
  }

  // --- container fort
  const boxAt = (min, max) => new THREE.BoxGeometry(max[0] - min[0], max[1] - min[1], max[2] - min[2]).translate((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
  const rails = (c, y, base) => {
    const ly = y % 2.8;
    c.copy(base);
    if (ly < 0.12 && y < 2.79) c.multiplyScalar(0.55);       // bottom rail
    else if (ly > 2.68 || (y > 2.79 && ly < 0.02)) c.multiplyScalar(0.78);
  };
  const corner = (x, z, y0, y1) => buckets.post.push(boxAt([x - 0.09, y0, z - 0.09], [x + 0.09, y1, z + 0.09]));
  // inside faces (tunnels, courtyard) are painted light, like container interiors, so they read in the dusk shade
  const insides = fortParts().filter((p) => p.part === 'roof').map((p) => [p.min[0], p.min[2], p.max[0], p.max[2]]);
  insides.push([-8.4, -2.2, 8.4, 2.2]);
  const inside = (x, z) => insides.some(([x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1);
  const pale = new THREE.Color(0xffffff);
  // Blender model of the fort (tools/blender/yard.py): one half in world coordinates, turned for the other
  const fort = modelParts('yard_fort_w');
  if (fort) {
    const BASE = { row: 0x2f7f8f, side: 0x2e5f9e, upper: 0xd2a12a, arch: 0x3f8f4f };
    for (const side of [0, 1]) for (const [role, geo] of fort) {
      const g = geo.toNonIndexed();
      g.userData = {};
      if (side) g.rotateY(Math.PI);
      if (role === 'frame' || role === 'bar') { buckets.post.push(g); continue; }
      const m = /^(row|side|upper|arch)(In|Top|Under)?$/.exec(role);
      if (!m) continue;
      const c = new THREE.Color(side ? SOUTH_COLOR[BASE[m[1]]] ?? BASE[m[1]] : BASE[m[1]]);
      if (m[2] === 'In') c.lerp(pale, 0.42).multiplyScalar(1.35);
      else if (m[2] === 'Under') c.lerp(pale, 0.6).multiplyScalar(1.35);
      else if (m[2] === 'Top') c.multiplyScalar(0.72);
      worldUV(g, 2.4);
      setColor(g, c.getHex());
      buckets.skin.push(g);
    }
  }
  for (const p of fortParts()) {
    const base = new THREE.Color(p.c);
    const g = boxAt(p.min, p.max);
    if (p.part === 'step') { setColor(g, p.c); buckets.crate.push(g.toNonIndexed()); continue; }
    if (fort) continue;
    worldUV(g, 2.4, 2.8, { vFromHeight: 2.8 });
    setColor(g, p.part === 'roof' ? (c, x, y, z, ny) => c.copy(base).multiplyScalar(ny > 0.5 ? 0.72 : 0.5) : (c, x, y, z, ny) => { if (ny > 0.5) c.copy(base).multiplyScalar(0.72); else rails(c, y, base); });
    {
      const pos = g.attributes.position, nor = g.attributes.normal, col = g.attributes.color, c = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
        const under = ny < -0.5 && p.part === 'roof';
        if (!under && (Math.abs(ny) > 0.5 || !inside(pos.getX(i) + nx * 0.25, pos.getZ(i) + nz * 0.25))) continue;
        c.setRGB(col.getX(i), col.getY(i), col.getZ(i)).lerp(pale, under ? 0.6 : 0.42).multiplyScalar(1.35);
        col.setXYZ(i, c.r, c.g, c.b);
      }
    }
    buckets.steel.push(g.toNonIndexed());
    if (p.part === 'roof') {
      // corner posts of the tunnel container
      const [x0, , z0] = p.min, [x1, , z1] = p.max;
      const alongX = x1 - x0 > z1 - z0;
      const ends = alongX ? [[x0, z0 - 0.12], [x0, z1 + 0.12], [x1, z0 - 0.12], [x1, z1 + 0.12]] : [[x0 - 0.12, z1], [x1 + 0.12, z1]];
      for (const [x, z] of ends) corner(x, z, 0, 2.8);
    }
    if (p.part === 'solid') {
      const [x0, y0, z0] = p.min, [x1, y1, z1] = p.max;
      for (const x of [x0, x1]) for (const z of [z0, z1]) corner(x, z, y0, y1);
      // locking bars on the two end doors
      const alongX = x1 - x0 > z1 - z0;
      for (const e of [0, 1]) for (let k = 0; k < 4; k++) {
        const t = -0.75 + k * 0.5;
        if (alongX) { const x = e ? x1 + 0.03 : x0 - 0.03, z = (z0 + z1) / 2 + t; buckets.post.push(boxAt([x - 0.02, y0 + 0.15, z - 0.02], [x + 0.02, y1 - 0.15, z + 0.02])); }
        else { const z = e ? z1 + 0.03 : z0 - 0.03, x = (x0 + x1) / 2 + t; buckets.post.push(boxAt([x - 0.02, y0 + 0.15, z - 0.02], [x + 0.02, y1 - 0.15, z + 0.02])); }
      }
    }
  }
  for (const m of [1, -1]) for (const [x, z, alongX] of FORT_LIGHTS) {
    buckets.lampHead.push(boxAt([m * x - (alongX ? 0.45 : 0.04), FORT_CEIL - 0.03, m * z - (alongX ? 0.04 : 0.45)], [m * x + (alongX ? 0.45 : 0.04), FORT_CEIL, m * z + (alongX ? 0.04 : 0.45)]));
  }

  // --- signage on the tall pieces (mirrored like the shapes)
  for (const m of [1, -1]) {
    const ry = m > 0 ? 0 : Math.PI;
    buckets.signs.push(signQuad(SIGN_CELLS.bay, 2.4, 1.2, -6 * m, 1.45, (12 + 0.41) * m, ry));
    buckets.signs.push(signQuad(SIGN_CELLS.chevrons, 2.2, 1.1, (22 + 0.41 * m * m) * m, 1.2, 2.5 * m, m > 0 ? Math.PI / 2 : -Math.PI / 2));
    buckets.signs.push(signQuad(SIGN_CELLS.clear, 1.8, 0.9, 1.0 * m, 1.6, 4.615 * m, ry));   // outer wall of the fort row
    buckets.signs.push(signQuad(m > 0 ? SIGN_CELLS.floorA : SIGN_CELLS.floorB, 5, 2.5, 0, 0.012, 14.2 * m, ry, true));
  }

  // --- floor markings: field border, centre line, lane dashes, spawn boxes
  const white = 0xf2f2f2, yellow = 0xf2b51c;
  const stripe = (x, z, w, d, col) => { const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); g.translate(x, 0.008, z); setColor(g, col); buckets.markings.push(g); };
  const lw = 0.14;
  stripe(0, -Z + 0.6, X * 2 - 1.2, lw, white); stripe(0, Z - 0.6, X * 2 - 1.2, lw, white);
  stripe(-X + 0.6, 0, lw, Z * 2 - 1.2, white); stripe(X - 0.6, 0, lw, Z * 2 - 1.2, white);
  stripe(0, 0, X * 2 - 1.2, lw * 1.4, yellow);
  for (const zz of [-10, 10]) for (let x = -X + 2; x < X - 2; x += 3) stripe(x + 0.75, zz, 1.5, lw, white);
  for (const m of [1, -1]) {
    stripe(0, 18.6 * m - 1.4 * m, 46, lw, yellow);
    for (const x of [-22, -11, 0, 11, 22]) stripe(x, 18.6 * m, 1.6, lw, yellow);
  }

  // --- perimeter: chain-link fence + posts + rails
  const fences = [];
  const fence = (w, x, z, ry) => { const g = new THREE.PlaneGeometry(w, H); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 0.45, uv.getY(i) * H / 0.45); g.rotateY(ry); g.translate(x, H / 2, z); fences.push(g); };
  fence(X * 2, 0, -Z, 0); fence(X * 2, 0, Z, Math.PI); fence(Z * 2, -X, 0, Math.PI / 2); fence(Z * 2, X, 0, -Math.PI / 2);
  const fenceMesh = new THREE.Mesh(mergeGeometries(fences), mats.fence);
  fenceMesh.name = 'fence';
  group.add(fenceMesh);
  const postAt = (x, z, h = H, r = 0.05) => { const g = new THREE.CylinderGeometry(r, r, h, 6); g.translate(x, h / 2, z); buckets.post.push(g); };
  for (let x = -X; x <= X; x += 3) { postAt(x, -Z); postAt(x, Z); }
  for (let z = -Z + 2.5; z < Z; z += 2.5) { postAt(-X, z); postAt(X, z); }
  const rail = (w, x, z, ry) => { const g = new THREE.CylinderGeometry(0.035, 0.035, w, 6); g.rotateZ(Math.PI / 2); g.rotateY(ry); g.translate(x, H, z); buckets.post.push(g); };
  rail(X * 2, 0, -Z, 0); rail(X * 2, 0, Z, 0); rail(Z * 2, -X, 0, Math.PI / 2); rail(Z * 2, X, 0, Math.PI / 2);

  // --- surroundings: warehouse walls and stacked containers outside the fence (visual only)
  const outer = (sx, sy, sz, x, z, hex) => {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    g.translate(0, sy / 2, 0); worldUV(g, 2.4, 2.6); g.translate(0, -sy / 2, 0);
    const base = new THREE.Color(hex);
    setColor(g, (c, px, py, pz, ny) => c.copy(base).multiplyScalar(ny > 0.5 ? 0.6 : 1));
    g.translate(x, sy / 2, z);
    buckets.steel.push(g.toNonIndexed());
  };
  const D = 9;
  group.add(portBackdrop(arena.field, mats.port));
  outer(X * 2 + D * 2 + 2, 9, 1, 0, -Z - D, 0x5d6670); outer(X * 2 + D * 2 + 2, 9, 1, 0, Z + D, 0x5d6670);
  outer(1, 9, Z * 2 + D * 2, -X - D, 0, 0x56606a); outer(1, 9, Z * 2 + D * 2, X + D, 0, 0x56606a);
  const stacks = [[-X - 4, -Z - 4, 0x8a3a2a], [X + 4, Z + 4, 0x2a6a7a], [X + 4, -Z - 5, 0x9a6a2a], [-X - 4, Z + 5, 0x3a4f8a], [-12, -Z - 5, 0x6a7a3a], [14, Z + 5, 0x8a3a2a]];
  for (const [x, z, c] of stacks) { outer(6, 2.6, 2.4, x, z, c); outer(6, 2.6, 2.4, x + 0.4, z, new THREE.Color(c).multiplyScalar(0.8).getHex()); buckets.steel[buckets.steel.length - 1].translate(0, 2.6, 0); }
  buckets.signs.push(signQuad(SIGN_CELLS.yard, 9, 4.5, 0, 5.6, -Z - D + 0.52, 0));
  buckets.signs.push(signQuad(SIGN_CELLS.yard, 9, 4.5, 0, 5.6, Z + D - 0.52, Math.PI));
  buckets.signs.push(signQuad(SIGN_CELLS.bay, 6, 3, -X - D + 0.52, 5.2, 0, Math.PI / 2));
  buckets.signs.push(signQuad(SIGN_CELLS.bay, 6, 3, X + D - 0.52, 5.2, 0, -Math.PI / 2));

  // --- lamp posts (emissive heads; the Game adds a few real point lights at `lampSpots`)
  const lampSpots = [];
  for (const [x, z] of [[-X - 3, -Z - 3], [X + 3, -Z - 3], [-X - 3, Z + 3], [X + 3, Z + 3], [0, -Z - 3], [0, Z + 3]]) {
    postAt(x, z, 7, 0.09);
    const arm = new THREE.BoxGeometry(1.4, 0.08, 0.08); arm.translate(x + Math.sign(-x || 1) * 0.6, 7, z); buckets.post.push(arm);
    const head = new THREE.BoxGeometry(0.7, 0.12, 0.35); const hx = x + Math.sign(-x || 1) * 1.1; head.translate(hx, 6.92, z); buckets.lampHead.push(head);
    lampSpots.push(new THREE.Vector3(hx, 6.6, z));
  }

  const add = (key, mat, opts = {}) => {
    if (!buckets[key].length) return;
    const geos = buckets[key].map((g) => (g.index ? g.toNonIndexed() : g));
    for (const g of geos) { if (!g.attributes.color && mat.vertexColors) setColor(g, 0xffffff); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); }
    const keep = ['position', 'normal', 'uv', ...(mat.vertexColors ? ['color'] : [])];
    for (const g of geos) for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k);
    for (const g of geos) unshare(g, keyBias(key));
    const m = new THREE.Mesh(indexBatch(mergeGeometries(geos)), mat);
    m.name = key;
    m.castShadow = !!opts.cast; m.receiveShadow = opts.receive !== false;
    group.add(m);
  };
  add('steel', mats.steel, { cast: true });
  if (mats.skin) add('skin', mats.skin, { cast: true });
  add('concrete', mats.concrete, { cast: true });
  add('crate', mats.crate, { cast: true });
  add('drum', mats.drum, { cast: true });
  add('signs', mats.signs, { receive: true });
  add('markings', mats.markings);
  add('post', mats.post, { cast: true });
  for (const k of ['rubber', 'plastic', 'metal', 'hay', 'burlap', 'wood']) add(k, mats[k], { cast: true });
  add('lampHead', mats.lampHead, { receive: false });

  // --- sky dome (follows the camera, see Game.render)
  const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 16), mats.sky);
  sky.name = 'sky';
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  group.add(sky);

  const sunDir = YARD_SUN;
  const env = {
    background: 0x594866, fog: { color: 0xc28b8a, near: 14, far: 116 }, exposure: 1.22,
    hemi: { sky: 0xb7d2ff, ground: 0xad856d, intensity: 1.46 },
    sun: { color: 0xffc38a, intensity: 2.8, dir: sunDir, dist: 70, box: [-42, 42, 34, -34], near: 10, far: 150, bias: -0.0004, normalBias: 0.04 },
    fill: { color: 0x99baff, intensity: 0.76, pos: [-sunDir.x * 50, 30, -sunDir.z * 50] },
    lamps: [lampSpots[4], lampSpots[5]].map((p) => ({ pos: p, color: 0xffb468, intensity: 160, dist: 42 })),
  };
  group.userData = { lampSpots, sky, field: arena.field, sunDir, env, paintable: [mats.ground, mats.markings, mats.signs] };
  return group;
}
