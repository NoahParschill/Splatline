// STORM DRAIN: an underground storm-water system. A pillared cistern hall in the middle, a long
// storm tunnel with a stream on each flank, pump rooms and a maze of maintenance corridors in
// between; daylight falls through street grates down short shafts. Point-symmetric like the yard:
// team ALPHA starts in the north spawn chamber (z > 0), BRAVO in the south one.
//
// The layout is a 1 m grid carved out of solid rock. Collision = merged rock boxes (floor to the
// rock top) + ceiling slabs (from each area's ceiling height up to the rock top). The view emits
// only the faces that border open space, with light baked into the vertices (BakedLight.js).
import * as THREE from 'three';
import { Occluders } from './Occluders.js';
import { Buckets, boxAt, setColor, canvasTexture, lcg } from './ViewKit.js';
import { bakeLight, bakedMaterial } from './BakedLight.js';
import { buildProp, mirrorProp, addPropParts, addCylinder } from './Props.js';
import { modelParts } from './ModelLib.js';

const W = 60, D = 40, X0 = -30, Z0 = -20;
export const DRAIN_TOP = 7;
const TOP = DRAIN_TOP;
// ceiling heights: hall, tunnel, corridor, spawn chamber, pump room
const CEIL = { h: 6.4, t: 4.4, c: 3.3, s: 3.4, r: 3.8 };

// [x0, z0, x1, z1, type] in metres; every rectangle also exists point-mirrored.
const CARVE = [
  [-11, -7, 11, 7, 'h'],                                       // cistern hall
  [-12, 15, 12, 19, 's'],                                      // spawn chamber
  [-26, -17, -21, 17, 't'],                                    // west storm tunnel (mirror: east)
  [-21, 16, -12, 18, 'c'], [12, 15, 21, 17, 'c'],              // spawn -> both storm tunnels
  [-21, 11, -10, 13, 'c'], [-4, 11, 4, 13, 'c'], [10, 11, 21, 13, 'c'],   // ring corridor
  [-8, 13, -6, 15, 'c'], [-1, 13, 1, 15, 'c'], [6, 13, 8, 15, 'c'],      // spawn exits
  [-10, 9, -4, 13, 'r'], [4, 9, 10, 13, 'r'],                 // pump rooms
  [-1, 9, 1, 11, 'c'], [-3, 8, 1, 9, 'c'], [-3, 7, -1, 8, 'c'],         // zig-zag into the hall
  [-9, 7, -7, 9, 'c'], [7, 7, 9, 9, 'c'],                     // pump rooms -> hall
  [-21, 8, -14, 10, 'c'], [-16, 3, -14, 8, 'c'], [-19, 3, -14, 5, 'c'], [-19, -1, -17, 3, 'c'], [-14, 3, -11, 5, 'c'],   // west maze
  [14, 8, 21, 10, 'c'], [14, 4, 16, 8, 'c'], [11, 1, 16, 3, 'c'], [16, 4, 19, 6, 'c'], [17, 6, 19, 8, 'c'],              // east maze
];
const PILLARS = [[-6, 3], [0, 3], [6, 3]];                    // 2 x 2 m hall columns (centres)
const GRATES = [[-4, -1], [-24, 9], [-25, -12], [-1, 16]];    // street grates: lower-left corner of 2 x 2 m
// low cover: [x0, z0, x1, z1, height]
const LOW = [
  [-1.3, -0.35, 1.3, 0.35, 1.0],                               // weir wall in the hall centre
  [-11, 5.2, -9.2, 7, 1.5],                                    // climbable blocks in the hall corners
  [-26, 12, -24.4, 12.6, 1.0], [-22.6, 5, -21, 5.6, 1.0], [-26, -2, -24.4, -1.4, 1.0], [-22.6, -9, -21, -8.4, 1.0],   // tunnel barriers
  [-11.6, 15.5, -10.2, 16.2, 1.1],                             // spawn chamber: workbench
];
const PROPS = [
  { style: 'barrels3', x: -25, z: 15.9 },
  { style: 'pallets', x: -21.9, z: 14.6, rot: Math.PI / 2 },
  { style: 'crates', x: -25.2, z: 2.2 },
  { style: 'barrel', x: -21.7, z: -4.2, color: 0x2e8b57 },
  { style: 'sandbags', x: -23.5, z: -14.2 },
  { style: 'crates', x: -3.6, z: 4.6 },
  { style: 'pallets', x: 3.6, z: 5.6 },
  { style: 'barrels3', x: -9.2, z: 1.2 },
  { style: 'barrel', x: -20.4, z: 9.4, color: 0xc23a2a },
  { style: 'barrel', x: 15.5, z: 4.6, color: 0x2f6fd0 },
  { style: 'spool', x: 17.8, z: 12.1 },
];
// round pumps in the pump rooms: [x, z, r, height]
const PUMPS = [[-7, 11, 0.72, 1.35]];
// stream along each storm tunnel; pools under the hall grates
const STREAMS = [[-24.3, -17, -22.7, 17]];
const POOLS = [[-3, 0, 1.9]];

// wall signs of the north half: [sign, width, height, x, y, z, nx, nz]; the south half mirrors them
// (the team sign swaps A for B). test/node/maps.test.mjs checks that each one sits on solid wall.
export const DRAIN_SIGNS = [
  ['sectorA', 4.8, 1.2, 0, 2.2, 18.98, 0, -1],
  ['exit', 1.6, 0.4, -3.5, 2.75, 15.02, 0, 1], ['exit', 1.6, 0.4, 3.5, 2.75, 15.02, 0, 1],
  ['drain', 4.2, 1.05, -21.02, 2.3, 2.5, -1, 0],
  ['flood', 3.0, 0.75, -25.98, 1.9, 4, 1, 0],
  ['level', 4.0, 1.0, -21.02, 3.1, -3, -1, 0], ['level', 4.0, 1.0, -25.98, 3.1, -11, 1, 0],
  ['cistern', 3.0, 0.75, -17.5, 2.4, 9.98, 0, -1],
  ['pump', 3.0, 0.75, -13.5, 2.4, 12.98, 0, -1],
  ['noentry', 1.9, 0.48, -18, 2.3, -0.98, 0, 1],
  ['hazard', 2.0, 0.42, -8, 3.55, 6.98, 0, -1], ['hazard', 2.0, 0.42, 8, 3.55, 6.98, 0, -1], ['hazard', 2.0, 0.42, -2, 3.55, 6.98, 0, -1],
];
const mirrorRect = ([x0, z0, x1, z1, ...rest]) => [-x1, -z1, -x0, -z0, ...rest];
const both = (list, f) => list.flatMap((r) => [r, f(r)]);

// ------------------------------------------------------------------ layout grid
function layout() {
  const g = new Array(W * D).fill('#');
  const grate = new Uint8Array(W * D);
  const carve = (x0, z0, x1, z1, t) => { for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) g[(z - Z0) * W + (x - X0)] = t; };
  for (const r of both(CARVE, mirrorRect)) carve(...r);
  for (const [px, pz] of PILLARS) for (const [x, z] of [[px, pz], [-px, -pz]]) carve(x - 1, z - 1, x + 1, z + 1, 'O');
  for (const [gx, gz] of GRATES) for (const [x0, z0] of [[gx, gz], [-gx - 2, -gz - 2]]) {
    for (let z = z0; z < z0 + 2; z++) for (let x = x0; x < x0 + 2; x++) grate[(z - Z0) * W + (x - X0)] = 1;
  }
  const type = (i, j) => (i < 0 || j < 0 || i >= W || j >= D ? '#' : g[j * W + i]);
  const solid = (i, j) => { const t = type(i, j); return t === '#' || t === 'O'; };
  const isGrate = (i, j) => i >= 0 && j >= 0 && i < W && j < D && grate[j * W + i] === 1;
  const ceil = (i, j) => (solid(i, j) ? 0 : CEIL[type(i, j)]);
  const top = (i, j) => (solid(i, j) ? 0 : isGrate(i, j) ? TOP : CEIL[type(i, j)]);
  return { g, type, solid, isGrate, ceil, top };
}

// Greedy merge of grid cells with the same key into rectangles [i0, j0, i1, j1) .
function mergeCells(keyOf) {
  const done = new Uint8Array(W * D), out = [];
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
    const k = keyOf(i, j);
    if (k === null || done[j * W + i]) continue;
    let i1 = i + 1;
    while (i1 < W && !done[j * W + i1] && keyOf(i1, j) === k) i1++;
    let j1 = j + 1;
    grow: while (j1 < D) {
      for (let x = i; x < i1; x++) if (done[j1 * W + x] || keyOf(x, j1) !== k) break grow;
      j1++;
    }
    for (let y = j; y < j1; y++) for (let x = i; x < i1; x++) done[y * W + x] = 1;
    out.push({ i0: i, j0: j, i1, j1, key: k });
  }
  return out;
}

const allProps = () => both(PROPS, mirrorProp);
const allLow = () => both(LOW, mirrorRect);
const allPumps = () => PUMPS.flatMap(([x, z, r, h]) => [[x, z, r, h], [-x, -z, r, h]]);

export function createDrain() {
  const L = layout();
  const occ = new Occluders();
  const streams = both(STREAMS, mirrorRect);
  occ.wetFloor = (x,z) => streams.some(([a,b,c,d])=>x>a&&x<c&&z>b&&z<d)
    || POOLS.some(([px,pz,r])=>(x-px)**2+(z-pz)**2<r*r||(x+px)**2+(z+pz)**2<r*r);
  occ.bounds = { minX: X0, maxX: -X0, minZ: Z0, maxZ: -Z0 };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // rock (and the hall columns), floor to rock top
  for (const r of mergeCells((i, j) => (L.solid(i, j) ? L.type(i, j) : null))) {
    occ.add(V(X0 + r.i0, 0, Z0 + r.j0), V(X0 + r.i1, TOP, Z0 + r.j1), 'tall');
  }
  // ceiling slabs, per ceiling height (grate shafts stay open)
  for (const r of mergeCells((i, j) => (L.solid(i, j) || L.isGrate(i, j) ? null : L.ceil(i, j)))) {
    occ.add(V(X0 + r.i0, r.key, Z0 + r.j0), V(X0 + r.i1, TOP, Z0 + r.j1), 'roof');
  }
  // the street grates at the top of the shafts
  for (const [gx, gz] of GRATES) for (const [x0, z0] of [[gx, gz], [-gx - 2, -gz - 2]]) occ.add(V(x0, TOP - 0.12, z0), V(x0 + 2, TOP, z0 + 2), 'roof');
  for (const [x0, z0, x1, z1, h] of allLow()) occ.add(V(x0, 0, z0), V(x1, h, z1), h <= 1.1 ? 'low' : 'medium');
  for (const [x, z, r, h] of allPumps()) {   // pump body, flange, motor on top
    addCylinder(occ, x, z, r, 0, h * 0.75);
    addCylinder(occ, x, z, r * 0.55, h * 0.75, h * 0.3);
    const sx = Math.sign(x);   // the outlet pipe toward the outer wall
    occ.add(V(sx > 0 ? x + r * 0.8 : x - 2.0, 0.38, z - 0.24), V(sx > 0 ? x + 2.0 : x - r * 0.8, 0.82, z + 0.24), 'low');
  }
  for (const s of allProps()) addPropParts(occ, s);
  const spawns = [];
  for (const x of [0, -2.6, 2.6, -5.2, 5.2, -7.8, 7.8, -10.4, 10.4]) {
    spawns.push({ team: 0, pos: V(x, 0, 17.6), yaw: 0 });
    spawns.push({ team: 1, pos: V(-x, 0, -17.6), yaw: Math.PI });
  }
  spawns.forEach((s, i) => { s.index = i; });
  return { occluders: occ, shapes: [], spawns, field: { halfX: -X0, halfZ: -Z0, wallH: TOP }, layout: L };
}

// ------------------------------------------------------------------ view
// lamps of the half (mirrored): [x, y, z, kind]; kinds pick colour / power / range
const LAMP_KINDS = {
  sodium: { color: 0xffa04a, power: 7.5, range: 10 },
  tube: { color: 0xcfe9ff, power: 4.8, range: 7.5, wrap: 0.45 },
  hall: { color: 0xffd7a0, power: 5.5, range: 12 },
  pillar: { color: 0xffe6c0, power: 2.4, range: 6 },
  warm: { color: 0xffb070, power: 7, range: 8 },
  team: { color: [0x45c8ff, 0xff7a2e], power: 5.5, range: 9 },
};
const LAMPS = [
  // storm tunnel (west; the east one is its mirror): wall lamps, alternating sides
  [-25.72, 3.3, 14, 'sodium'], [-21.28, 3.3, 7, 'sodium'], [-25.72, 3.3, 0, 'sodium'], [-21.28, 3.3, -7, 'sodium'], [-25.72, 3.3, -14, 'sodium'],
  // hall: high wall lamps and one on each column (facing the centre line)
  [-5, 5.3, 6.72, 'hall'], [4, 5.3, 6.72, 'hall'], [-10.72, 5.3, 0, 'hall'],
  [-6, 3.6, 1.78, 'pillar'], [0, 3.6, 1.78, 'pillar'], [6, 3.6, 1.78, 'pillar'],
  // corridors: tube lights under the ceiling
  [-18, 3.18, 12, 'tube'], [-13, 3.18, 12, 'tube'], [0, 3.18, 12, 'tube'], [13.5, 3.18, 12, 'tube'], [18.5, 3.18, 12, 'tube'],
  [-16.5, 3.18, 17, 'tube'], [16.5, 3.18, 16, 'tube'], [0, 3.18, 10, 'tube'],
  [-17.5, 3.18, 9, 'tube'], [-15, 3.18, 6.2, 'tube'], [-17, 3.18, 4, 'tube'],
  [17.5, 3.18, 9, 'tube'], [13.5, 3.18, 2, 'tube'], [17.5, 3.18, 5, 'tube'],
  // pump rooms
  [-7, 3.62, 9.28, 'warm'], [-5, 3.62, 12.72, 'warm'],
  // spawn chamber: team-coloured lights
  [-8, 3.28, 17, 'team'], [8, 3.28, 17, 'team'], [0, 3.28, 15.4, 'tube'],
];
const SUN_DIR = new THREE.Vector3(0.16, 1, 0.1).normalize();

const MATS = new WeakMap();
function drainMaterials(mats) {
  if (MATS.has(mats)) return MATS.get(mats);
  const rnd = lcg(31);
  const concrete = canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#8c8a84'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { g.fillStyle = rnd() > 0.5 ? 'rgba(160,158,150,0.25)' : 'rgba(60,60,58,0.25)'; const s = 1 + rnd() * 2.5; g.fillRect(rnd() * w, rnd() * h, s, s); }
    // formwork panels (1.5 m x 1 m at 3 m per tile) with tie holes
    g.strokeStyle = 'rgba(40,40,38,0.55)'; g.lineWidth = 2;
    for (let y = 0; y <= h; y += h / 3) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); g.stroke(); }
    for (let x = 0; x <= w; x += w / 2) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); g.stroke(); }
    g.fillStyle = 'rgba(30,30,30,0.6)';
    for (let y = h / 6; y < h; y += h / 3) for (let x = w / 8; x < w; x += w / 4) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
    // run-down streaks and seepage
    for (let i = 0; i < 70; i++) {
      const x = rnd() * w, y0 = rnd() * h * 0.6, len = 40 + rnd() * 220, a = 0.05 + rnd() * 0.12;
      const gr = g.createLinearGradient(0, y0, 0, y0 + len);
      gr.addColorStop(0, `rgba(30,32,26,${a})`); gr.addColorStop(1, 'rgba(30,32,26,0)');
      g.fillStyle = gr; g.fillRect(x, y0, 2 + rnd() * 6, len);
    }
    for (let i = 0; i < 16; i++) {
      const x = rnd() * w, y = rnd() * h, r = 20 + rnd() * 60;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(${rnd() > 0.5 ? '70,80,55' : '40,38,34'},0.25)`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  });
  const floor = canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#6f6e69'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 12000; i++) { g.fillStyle = rnd() > 0.5 ? 'rgba(140,138,130,0.22)' : 'rgba(40,40,38,0.3)'; const s = 1 + rnd() * 2; g.fillRect(rnd() * w, rnd() * h, s, s); }
    for (let i = 0; i < 22; i++) {
      const x = rnd() * w, y = rnd() * h, r = 25 + rnd() * 80;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(25,28,24,0.35)'); gr.addColorStop(1, 'rgba(25,28,24,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    g.strokeStyle = 'rgba(25,25,24,0.7)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, 1.5); g.lineTo(w, 1.5); g.moveTo(1.5, 0); g.lineTo(1.5, h); g.stroke();
    g.strokeStyle = 'rgba(25,25,24,0.45)'; g.lineWidth = 1;
    for (let i = 0; i < 6; i++) { let x = rnd() * w, y = rnd() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 7; k++) { x += (rnd() - 0.5) * 50; y += (rnd() - 0.5) * 50; g.lineTo(x, y); } g.stroke(); }
  });
  const grate = canvasTexture(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#3a3c3e';
    g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10); g.fillRect(0, 0, 10, h); g.fillRect(w - 10, 0, 10, h);
    for (let x = 10; x < w - 10; x += 16) g.fillRect(x + 6, 0, 6, h);
    g.fillRect(0, h / 2 - 3, w, 6);
  }, { repeat: false });
  const waterN = waterNormals();
  // Dust catches sunlight in the gaps between bars. The bands blur together toward the floor.
  const glowRamp = canvasTexture(128, 128, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
      const u = x / (w - 1), v = 1 - y / (h - 1);
      const edge = Math.min(1, 7 * Math.min(u, 1 - u));
      const bars = 0.68 - 0.32 * v * Math.cos(u * Math.PI * 14);
      const i = (y * w + x) * 4;
      img.data[i + 1] = 255 * edge * bars * v * v;
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, { repeat: false, srgb: false });
  const env = waterEnv();
  const base = (o) => bakedMaterial(new THREE.MeshStandardMaterial(o));
  const m = {
    wall: base({ map: concrete, vertexColors: true, roughness: 0.88 }),
    floor: base({ map: floor, vertexColors: true, roughness: 0.55, metalness: 0.0 }),
    signs: base({ map: drainSigns(), transparent: true, alphaTest: 0.3, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    metal: base({ vertexColors: true, roughness: 0.45, metalness: 0.55 }),
    grate: new THREE.MeshStandardMaterial({ map: grate, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.6, color: 0x9a9fa6 }),
    daylight: new THREE.MeshBasicMaterial({ color: 0xe6f2ff, toneMapped: false, fog: false }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    beam: new THREE.MeshBasicMaterial({ color: 0xbfd8ff, alphaMap: glowRamp, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }),
    water: new THREE.MeshStandardMaterial({ color: 0x1d2a26, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.78, normalMap: waterN, normalScale: new THREE.Vector2(0.55, 0.55), envMap: env, envMapIntensity: 0.9, depthWrite: false }),
    fall: new THREE.MeshStandardMaterial({ color: 0xa9c2c0, roughness: 0.1, transparent: true, opacity: 0.55, alphaMap: fallTexture(), depthWrite: false, side: THREE.DoubleSide, emissive: 0x23302e }),
  };
  // A low reflective base keeps the lettering legible on the unlit sides of columns.
  m.signs.emissiveMap = m.signs.map;
  m.signs.emissive.setHex(0x515659);
  // the yard's prop materials, with baked light
  for (const k of ['rubber', 'plastic', 'wood', 'crate', 'drum', 'burlap', 'hay']) m[k] = bakedMaterial(mats[k].clone());
  m.propMetal = bakedMaterial(mats.metal.clone());
  MATS.set(mats, m);
  return m;
}

function waterNormals() {
  // tileable normal map from a few summed sine ripples
  if (typeof document === 'undefined') return null;
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), img = g.createImageData(S, S);
  const waves = [[3, 1, 0.9], [1, 4, 0.7], [5, -2, 0.45], [-4, 3, 0.4], [7, 5, 0.25], [2, -7, 0.2]];
  const hgt = (x, y) => waves.reduce((s, [a, b, k], n) => s + k * Math.sin((a * x + b * y) * Math.PI * 2 / S + n * 1.7), 0);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = hgt(x + 1, y) - hgt(x - 1, y), dy = hgt(x, y + 1) - hgt(x, y - 1);
    const n = new THREE.Vector3(-dx * 2.2, -dy * 2.2, 1).normalize();
    const o = (y * S + x) * 4;
    img.data[o] = (n.x * 0.5 + 0.5) * 255; img.data[o + 1] = (n.y * 0.5 + 0.5) * 255; img.data[o + 2] = (n.z * 0.5 + 0.5) * 255; img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function waterEnv() {
  // what the water reflects: dark vault, warm lamp spots, the bright grates
  const t = canvasTexture(256, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#2a3236'); gr.addColorStop(0.5, '#141a1c'); gr.addColorStop(1, '#0a0d0e');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const spot = (x, y, r, col) => { const s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, col); s.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2); };
    for (let i = 0; i < 8; i++) spot((i + 0.5) * w / 8, h * 0.42, 9, 'rgba(255,170,90,0.9)');
    spot(w * 0.3, h * 0.1, 18, 'rgba(220,235,255,0.9)'); spot(w * 0.8, h * 0.12, 14, 'rgba(220,235,255,0.8)');
  }, { repeat: false });
  if (t) t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

function fallTexture() {
  return canvasTexture(64, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    const rnd = lcg(5);
    for (let i = 0; i < 60; i++) {
      const x = rnd() * w, len = 40 + rnd() * 160, y = rnd() * h;
      const gr = g.createLinearGradient(0, y, 0, y + len);
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, `rgba(255,255,255,${0.4 + rnd() * 0.6})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(x, y, 2 + rnd() * 5, len);
      g.fillRect(x, y - h, 2 + rnd() * 5, len);
    }
  }, { srgb: false });
}

// sign atlas: 2 columns x 8 rows of 512 x 128
export const SIGN = { drain: 0, sectorA: 1, sectorB: 2, pump: 3, hazard: 4, flood: 5, noentry: 6, cistern: 7, c1: 8, c2: 9, c3: 10, c4: 11, c5: 12, c6: 13, exit: 14, level: 15 };
function drainSigns() {
  return canvasTexture(1024, 1024, (g) => {
    const cell = (k, draw) => { const x = (k % 2) * 512, y = Math.floor(k / 2) * 128; g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, 512, 128); g.clip(); draw(); g.restore(); };
    const stencil = (txt, col, size = 70, y = 88, x = 256) => { g.fillStyle = col; g.font = `900 ${size}px Impact, "Arial Black", sans-serif`; g.textAlign = 'center'; g.fillText(txt, x, y); };
    const rough = (col) => { const r = lcg(txtSeed++); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 260; i++) { g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(r() * 512, r() * 128, 2 + r() * 5, 1 + r() * 3); } g.globalCompositeOperation = 'source-over'; };
    let txtSeed = 3;
    cell(SIGN.drain, () => { stencil('STORM DRAIN 07', '#e9c53a', 64); rough(); });
    cell(SIGN.sectorA, () => { g.fillStyle = '#1fa7d8'; g.fillRect(0, 18, 512, 92); stencil('SECTOR  A', '#07141c', 72, 92); rough(); });
    cell(SIGN.sectorB, () => { g.fillStyle = '#e06a22'; g.fillRect(0, 18, 512, 92); stencil('SECTOR  B', '#1c0d05', 72, 92); rough(); });
    cell(SIGN.pump, () => { stencil('◀  PUMP STATION', '#e8e4da', 58); rough(); });
    cell(SIGN.hazard, () => { for (let x = -128; x < 512; x += 64) { g.fillStyle = '#e8b51c'; g.beginPath(); g.moveTo(x, 128); g.lineTo(x + 32, 128); g.lineTo(x + 160, 0); g.lineTo(x + 128, 0); g.fill(); g.fillStyle = '#16161a'; g.beginPath(); g.moveTo(x + 32, 128); g.lineTo(x + 64, 128); g.lineTo(x + 192, 0); g.lineTo(x + 160, 0); g.fill(); } rough(); });
    cell(SIGN.flood, () => { g.fillStyle = '#c8281e'; g.fillRect(10, 14, 492, 100); g.fillStyle = '#f2efe8'; g.fillRect(20, 24, 472, 80); stencil('CAUTION · FLASH FLOOD', '#c8281e', 46, 80); });
    cell(SIGN.noentry, () => { g.fillStyle = '#c8281e'; g.beginPath(); g.arc(70, 64, 52, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillRect(34, 56, 72, 16); stencil('NO ENTRY', '#e8e4da', 64, 90, 310); rough(); });
    cell(SIGN.cistern, () => { stencil('◀  CISTERN', '#e8e4da', 64); rough(); });
    for (let k = 0; k < 6; k++) cell(SIGN.c1 + k, () => { g.fillStyle = '#e8b51c'; g.fillRect(150, 10, 212, 108); stencil(`C-0${k + 1}`, '#16161a', 84, 96); rough(); });
    cell(SIGN.exit, () => { g.fillStyle = '#1f9a4c'; g.fillRect(96, 16, 320, 96); stencil('EXIT ▲', '#eafff0', 70, 90); });
    cell(SIGN.level, () => { g.fillStyle = '#e8e4da'; g.fillRect(0, 58, 512, 8); stencil('MAX FLOOD LEVEL', '#e8e4da', 40, 46); rough(); });
  }, { repeat: false });
}
const signUV = (k) => { const u0 = (k % 2) * 0.5, v1 = 1 - Math.floor(k / 2) / 8; return [u0, v1 - 1 / 8, u0 + 0.5, v1]; };

// --- quads -----------------------------------------------------------------------------------
class Quads {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; }
  // corners in any winding; flipped to face `n`. uvs: 4 x [u, v]; col: hex or 4 x hex
  add(corners, n, uvs, col) {
    const [a, b, c] = corners;
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    let order = [0, 1, 2, 0, 2, 3];
    if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0) order = [0, 2, 1, 0, 3, 2];
    const cols = Array.isArray(col) ? col : [col, col, col, col];
    const cc = new THREE.Color();
    for (const k of order) {
      this.p.push(...corners[k]); this.n.push(...n); this.uv.push(...uvs[k]);
      cc.set(cols[k]); this.c.push(cc.r, cc.g, cc.b);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    return g;
  }
}

const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), Math.max(0, Math.min(1, t))).getHex();
const REGION_TINT = { h: 0xc6c2b8, t: 0xa9a58f, c: 0xb4b2aa, s: 0xb8b6ae, r: 0xb3ac9c };
const MOSS = 0x4f5536;

export function buildDrainView(arena, mats) {
  const L = arena.layout;
  const M = drainMaterials(mats);
  const group = new THREE.Group();
  group.name = 'arena';
  const B = new Buckets();
  const boxes = arena.occluders.boxes;

  // lamps (both halves) for baking
  const lamps = [];
  const fixtures = [];
  for (const [x, y, z, kind] of LAMPS) {
    for (const side of [0, 1]) {
      const k = LAMP_KINDS[kind];
      const p = side ? new THREE.Vector3(-x, y, -z) : new THREE.Vector3(x, y, z);
      const color = Array.isArray(k.color) ? k.color[side] : k.color;
      lamps.push({ pos: p, color, power: k.power, range: k.range, wrap: k.wrap });
      fixtures.push({ p, kind, color });
    }
  }
  for (const [gx, gz] of GRATES) for (const [x0, z0] of [[gx, gz], [-gx - 2, -gz - 2]]) {
    const i = x0 - X0, j = z0 - Z0, h = L.ceil(i, j);
    lamps.push({ pos: new THREE.Vector3(x0 + 1, h - 0.25, z0 + 1), color: 0xbadaff, power: 10, range: 10, wrap: 0.5, k: 0.34 });
  }

  // distance from a floor point to the nearest rock (for occlusion)
  const rockDist = (x, z) => {
    let d = 3;
    const i0 = Math.floor(x - X0), j0 = Math.floor(z - Z0);
    for (let j = j0 - 3; j <= j0 + 3; j++) for (let i = i0 - 3; i <= i0 + 3; i++) {
      if (!L.solid(i, j)) continue;
      const cx = Math.max(X0 + i, Math.min(x, X0 + i + 1)), cz = Math.max(Z0 + j, Math.min(z, Z0 + j + 1));
      d = Math.min(d, Math.hypot(x - cx, z - cz));
    }
    return d;
  };
  const sstep = (a, b, t) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
  const AMB = 0.36;
  const ao = (x, y, z, nx, ny, nz) => {
    if (ny > 0.5) return AMB * (0.35 + 0.65 * sstep(0, 1.4, rockDist(x, z)));                  // floor
    if (ny < -0.5) return AMB * 0.75 * (0.45 + 0.55 * sstep(0, 1.2, rockDist(x, z)));          // ceiling
    return AMB * (0.45 + 0.55 * sstep(0, 0.9, y));                                             // walls
  };
  const streams = both(STREAMS, mirrorRect);
  const inStream = (x, z, pad = 0) => streams.some(([x0, z0, x1, z1]) => x > x0 - pad && x < x1 + pad && z > z0 - pad && z < z1 + pad)
    || POOLS.some(([px, pz, r]) => Math.hypot(x - px, z - pz) < r + pad || Math.hypot(x + px, z + pz) < r + pad);

  // --- floor, walls, ceilings from the grid
  const floorQ = new Quads(), wallQ = new Quads(), pillarQ = new Quads(), ceilQ = new Quads();
  const pipeRuns = new Map();     // corridor walls facing +x / +z carry a pipe: line key -> unit starts
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const BAND = { s: [1.05, 1.35], c: [0.95, 1.07] };
  const splitY = (y0, y1, t) => {
    const ys = [y0];
    const cuts = [0.3, 0.9, 1.8, 2.7, 3.6, 4.5, 5.4];
    if (y0 === 0 && BAND[t]) cuts.push(...BAND[t]);
    cuts.sort((a, b) => a - b);
    for (const s of cuts) if (s > y0 + 0.05 && s < y1 - 0.05) ys.push(s);
    ys.push(y1);
    return ys;
  };
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
    if (L.solid(i, j)) continue;
    const x0 = X0 + i, z0 = Z0 + j, x1 = x0 + 1, z1 = z0 + 1, t = L.type(i, j);
    const ch = L.ceil(i, j), tp = L.top(i, j);
    // floor (2 x 2 sub-quads so baked light and wet edges have some resolution)
    for (const [ax, az] of [[0, 0], [0.5, 0], [0, 0.5], [0.5, 0.5]]) {
      const qx0 = x0 + ax, qz0 = z0 + az, qx1 = qx0 + 0.5, qz1 = qz0 + 0.5;
      const corners = [[qx0, 0, qz0], [qx1, 0, qz0], [qx1, 0, qz1], [qx0, 0, qz1]];
      const cols = corners.map(([x, , z]) => (inStream(x, z, 0.05) ? 0x2f3430 : inStream(x, z, 0.7) ? 0x55564f : t === 'h' ? 0x8d8b85 : t === 't' ? 0x7d7c70 : 0x878680));
      floorQ.add(corners, [0, 1, 0], corners.map(([x, , z]) => [x / 4, z / 4]), cols);
    }
    if (!L.isGrate(i, j)) {
      const corners = [[x0, ch, z0], [x1, ch, z0], [x1, ch, z1], [x0, ch, z1]];
      ceilQ.add(corners, [0, -1, 0], corners.map(([x, , z]) => [x / 3, z / 3]), mix(REGION_TINT[t], 0x6a6a64, 0.35));
    }
    for (const [di, dj] of DIRS) {
      const ni = i + di, nj = j + dj;
      const tb = L.top(ni, nj);
      if (tb >= tp) continue;
      const n = [-di, 0, -dj];
      const pillar = L.type(ni, nj) === 'O';
      const q = pillar ? pillarQ : wallQ;
      // boundary line
      const bx = di > 0 ? x1 : di < 0 ? x0 : null, bz = dj > 0 ? z1 : dj < 0 ? z0 : null;
      if (t === 'c' && tb === 0 && !pillar && (di === -1 || dj === -1)) {
        const key = di === -1 ? `x${x0}` : `z${z0}`;
        if (!pipeRuns.has(key)) pipeRuns.set(key, []);
        pipeRuns.get(key).push(di === -1 ? z0 : x0);
      }
      const ys = splitY(tb, tp, t);
      // which half the wall belongs to (the mazes count to the side of their spawn)
      const sideA = (z0 + 0.5) - 0.35 * (x0 + 0.5) > 0;
      for (let k = 0; k < ys.length - 1; k++) {
        const ya = ys[k], yb = ys[k + 1];
        const corners = bx !== null ? [[bx, ya, z0], [bx, ya, z1], [bx, yb, z1], [bx, yb, z0]] : [[x0, ya, bz], [x1, ya, bz], [x1, yb, bz], [x0, yb, bz]];
        const uvs = corners.map(([x, y, z]) => [(bx !== null ? z : x) / 3, y / 3]);
        const base = pillar ? 0xcfcac0 : tb > 0 ? mix(REGION_TINT[t], 0x77766f, 0.25) : REGION_TINT[t];
        let cols = corners.map(([, y]) => (tb > 0 || pillar ? base : mix(MOSS, base, (y - 0.12) / 0.7)));
        if (!pillar && tb === 0 && BAND[t] && Math.abs(ya - BAND[t][0]) < 1e-6) {
          const c = t === 's' ? (sideA ? 0x1fa7d8 : 0xe06a22) : (sideA ? 0x2f86a8 : 0xb8622c);
          cols = [c, c, c, c];
        }
        q.add(corners, n, uvs, cols);
      }
    }
  }
  const bk = { lamps, boxes, ao };
  const floorGeo = bakeLight(floorQ.geometry(), bk);
  const wallGeo = bakeLight(wallQ.geometry(), bk);
  const pillarGeo = bakeLight(pillarQ.geometry(), bk);
  const ceilGeo = bakeLight(ceilQ.geometry(), bk);
  const addMesh = (geo, mat, name, cast = false) => { const m = new THREE.Mesh(geo, mat); m.name = name; m.castShadow = cast; m.receiveShadow = true; group.add(m); return m; };
  addMesh(floorGeo, M.floor, 'ground');
  addMesh(wallGeo, M.wall, 'walls', true);
  addMesh(pillarGeo, M.wall, 'pillars', true);
  addMesh(ceilGeo, M.wall, 'ceiling', true);

  // --- low cover: concrete blocks with a painted hazard edge
  const low = new Quads();
  const boxQuads = (q, x0, y0, z0, x1, y1, z1, colFn, uvScale = 3) => {
    const faces = [
      [[1, 0, 0], [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]]], [[-1, 0, 0], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]],
      [[0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]], [[0, 0, -1], [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]]],
      [[0, 1, 0], [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]],
    ];
    for (const [n, corners] of faces) {
      const uvs = corners.map(([x, y, z]) => (n[1] ? [x / uvScale, z / uvScale] : [(n[0] ? z : x) / uvScale, y / uvScale]));
      q.add(corners, n, uvs, corners.map(([x, y, z]) => colFn(x, y, z, n)));
    }
  };
  for (const [x0, z0, x1, z1, h] of allLow()) {
    const hall = Math.abs(x0) < 12 && Math.abs(z0) < 8;
    boxQuads(low, x0, 0, z0, x1, h, z1, (x, y, z, n) => (n[1] ? 0x9c988e : y < 0.2 ? 0x55563f : hall ? 0xbab4a6 : 0xa9a597));
  }
  addMesh(bakeLight(low.geometry(), bk), M.wall, 'lowcover', true);

  // --- props (yard kit) and pumps
  const pb = new Buckets();
  for (const s of allProps()) buildProp(s, (bucket, g, col) => { setColor(g, col); pb.push(bucket === 'metal' ? 'propMetal' : bucket, g); });
  const pumpParts = modelParts('drain_pump');
  const PUMP_COL = { body: 0x2f6c98, dark: 0x3a3f44, steel: 0x50565c, yellow: 0xe0b020 };
  for (const [x, z, r, h] of allPumps()) {
    if (pumpParts) {   // the Blender pump (outlet toward -x; the east one turned round)
      for (const [role, geo] of pumpParts) {
        const g = geo.toNonIndexed();
        g.userData = {};
        if (x > 0) g.rotateY(Math.PI);
        g.translate(x, 0, z);
        setColor(g, PUMP_COL[role] ?? 0x50565c);
        pb.push('propMetal', g);
      }
      continue;
    }
    const body = new THREE.CylinderGeometry(r, r * 1.05, h * 0.75, 24).translate(x, h * 0.375, z);
    setColor(body, (c, px, py, pz, ny) => c.set(ny > 0.5 ? 0x2c5f86 : 0x2f6c98));
    pb.push('propMetal', body);
    const motor = new THREE.CylinderGeometry(r * 0.55, r * 0.55, h * 0.3, 18).translate(x, h * 0.75 + h * 0.15, z);
    setColor(motor, 0x3a3f44); pb.push('propMetal', motor);
    const flange = new THREE.CylinderGeometry(r * 1.12, r * 1.12, 0.08, 24).translate(x, h * 0.75, z);
    setColor(flange, 0x50565c); pb.push('propMetal', flange);
    const outlet = new THREE.CylinderGeometry(0.2, 0.2, 1.6, 12).rotateZ(Math.PI / 2).translate(x + Math.sign(x) * 1.2, 0.6, z);
    setColor(outlet, 0x2c5f86); pb.push('propMetal', outlet);
  }

  // --- pipes along the storm tunnels, brackets, ladders under the shafts
  const pipe = (x0, y, z0, x1, z1, r, col) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const g = new THREE.CylinderGeometry(r, r, len, 14).rotateZ(Math.PI / 2);
    g.rotateY(-Math.atan2(z1 - z0, x1 - x0));
    g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
    setColor(g, col); pb.push('propMetal', g);
  };
  for (const s of [1, -1]) {
    pipe(-25.78 * s, 3.85, -17 * s, -25.78 * s, 17 * s, 0.17, 0x6a5132);
    pipe(-25.82 * s, 3.45, -17 * s, -25.82 * s, 17 * s, 0.09, 0x3e6b4a);
    pipe(-21.2 * s, 4.05, -17 * s, -21.2 * s, 17 * s, 0.12, 0x5b5f63);
    for (let z = -16; z <= 16; z += 4) {
      const g = boxAt([-25.98 * s - 0.04, 3.2, z * s - 0.04], [-25.98 * s + 0.04 + 0.3 * s, 3.26, z * s + 0.04]);
      setColor(g, 0x2b2d2f); pb.push('propMetal', g);
    }
    // a cable tray along the ring corridor ceiling
    pipe(-21 * s, 3.12, 12.6 * s, 21 * s, 12.6 * s, 0.05, 0x23262a);
  }
  // pipes along the corridor walls (merged into straight runs), with brackets
  const PIPE_COLS = [0x6b4a30, 0x3e6b4a, 0x5b5f63, 0x7a3b2c];
  let pipeN = 0;
  for (const [key, starts] of pipeRuns) {
    starts.sort((a, b) => a - b);
    const line = Number(key.slice(1)), alongZ = key[0] === 'x';
    let a = starts[0], prev = a;
    const flush = (s0, s1) => {
      if (s1 - s0 < 3) return;
      const col = PIPE_COLS[pipeN++ % PIPE_COLS.length], y = 2.78 - (pipeN % 2) * 0.22, off = 0.17;
      if (alongZ) pipe(line + off, y, s0, line + off, s1, 0.075, col); else pipe(s0, y, line + off, s1, line + off, 0.075, col);
      for (let u = s0 + 0.75; u < s1 - 0.3; u += 1.5) {
        const g = alongZ ? boxAt([line, y - 0.02, u - 0.03], [line + off + 0.09, y + 0.02, u + 0.03]) : boxAt([u - 0.03, y - 0.02, line], [u + 0.03, y + 0.02, line + off + 0.09]);
        setColor(g, 0x2b2d2f); pb.push('propMetal', g);
      }
    };
    for (const s of starts.slice(1)) { if (s !== prev + 1) { flush(a, prev + 1); a = s; } prev = s; }
    flush(a, prev + 1);
  }
  // access ladders up one wall of each shaft (from the ceiling opening to the grate)
  for (const [gx, gz] of GRATES) for (const [x0, z0, s] of [[gx, gz, 1], [-gx - 2, -gz - 2, -1]]) {
    const wx = x0 + 1, sz = s > 0 ? z0 + 0.02 : z0 + 2 - 0.07;
    const y0 = L.ceil(x0 - X0, z0 - Z0) - 0.15;
    for (let y = y0 + 0.25; y < TOP - 0.3; y += 0.3) { const g = boxAt([wx - 0.25, y, sz], [wx + 0.25, y + 0.035, sz + 0.05]); setColor(g, 0x8d9196); pb.push('propMetal', g); }
    for (const dx of [-0.28, 0.25]) { const g = boxAt([wx + dx, y0, sz], [wx + dx + 0.03, TOP - 0.15, sz + 0.05]); setColor(g, 0x6d7176); pb.push('propMetal', g); }
  }
  // outlet pipes in the tunnel end walls (water falls from them into the stream)
  for (const s of [1, -1]) {
    const zx = 16.97 * s, ox = -23.5 * s;
    const ring = new THREE.TorusGeometry(0.62, 0.12, 10, 28).translate(ox, 1.35, zx);
    setColor(ring, 0x4b4d50); pb.push('propMetal', ring);
    const inner = new THREE.CylinderGeometry(0.6, 0.6, 0.5, 24, 1, true).rotateX(Math.PI / 2).translate(ox, 1.35, zx + 0.2 * s);
    setColor(inner, 0x1b1d1e); pb.push('propMetal', inner);
  }
  // lamp housings and glowing lenses
  const glow = new Buckets();
  for (const f of fixtures) {
    const { p, kind, color } = f;
    if (kind === 'tube' || kind === 'team') {
      const ci = Math.floor(p.x - X0), cj = Math.floor(p.z - Z0);
      const alongX = !L.solid(ci - 1, cj) && !L.solid(ci + 1, cj);
      const [hx, hz] = alongX ? [0.65, 0.09] : [0.09, 0.65];
      const hsg = boxAt([p.x - hx, p.y, p.z - hz], [p.x + hx, p.y + 0.12, p.z + hz]); setColor(hsg, 0x40444a); pb.push('propMetal', hsg);
      const lens = boxAt([p.x - hx * 0.92, p.y - 0.035, p.z - hz * 0.7], [p.x + hx * 0.92, p.y, p.z + hz * 0.7]); setColor(lens, new THREE.Color(color).multiplyScalar(1.6)); glow.push('glow', lens);
    } else {
      // wall lamp: find the wall it sits on (nearest rock cell)
      const i = Math.floor(p.x - X0), j = Math.floor(p.z - Z0);
      let n = [0, 0];
      for (const [di, dj] of DIRS) if (L.solid(i + di, j + dj) && Math.abs((p.x - X0 - i - 0.5) * di + (p.z - Z0 - j - 0.5) * dj) > 0.2) n = [-di, -dj];
      if (kind === 'pillar') n = [0, -Math.sign(p.z)];
      const w = kind === 'hall' ? 0.5 : 0.3;
      const hsg = n[0] ? boxAt([p.x - 0.14 * n[0] - 0.14, p.y - 0.18, p.z - w], [p.x - 0.14 * n[0] + 0.14, p.y + 0.18, p.z + w]) : boxAt([p.x - w, p.y - 0.18, p.z - 0.14 * n[1] - 0.14], [p.x + w, p.y + 0.18, p.z - 0.14 * n[1] + 0.14]);
      setColor(hsg, 0x33363a); pb.push('propMetal', hsg);
      // Move the entire lens along the normal. Moving only the maximum corner flattened
      // half of the fixtures against the housing on the opposite wall.
      const lens = new THREE.BoxGeometry(n[0] ? 0.05 : w * 1.6, 0.24, n[0] ? w * 1.6 : 0.05)
        .translate(p.x + n[0] * 0.022, p.y, p.z + n[1] * 0.022);
      setColor(lens, new THREE.Color(color).multiplyScalar(1.5)); glow.push('glow', lens);
      for (const offset of [-0.5, 0.5]) {
        const rib = new THREE.BoxGeometry(n[0] ? 0.08 : 0.025, 0.32, n[0] ? 0.025 : 0.08);
        rib.translate(p.x + n[0] * 0.025 + n[1] * w * offset, p.y, p.z + n[1] * 0.025 + n[0] * w * offset);
        pb.push('propMetal', setColor(rib, 0x393e42));
      }
    }
  }
  for (const k of ['rubber', 'plastic', 'wood', 'crate', 'drum', 'burlap', 'hay', 'propMetal']) {
    if (!pb.has(k)) continue;
    const list = pb.groups.get(k);
    for (const g of list) bakeLight(g, bk);
    pb.build(group, k, M[k], { cast: true, keep: ['aLight'] });
  }
  glow.build(group, 'glow', M.glow, { receive: false });

  // --- grates, daylight above them, light beams
  const grates = new Buckets(), day = new Buckets(), beams = [];
  for (const [gx, gz] of GRATES) for (const [x0, z0] of [[gx, gz], [-gx - 2, -gz - 2]]) {
    const g = new THREE.PlaneGeometry(2, 2).rotateX(Math.PI / 2).translate(x0 + 1, TOP - 0.06, z0 + 1);
    grates.push('grate', g);
    day.push('day', new THREE.PlaneGeometry(2.4, 2.4).rotateX(Math.PI / 2).translate(x0 + 1, TOP + 1.2, z0 + 1));
    // slanted beam from the grate to the floor (follows the sun direction)
    const h = TOP - 0.1, sx = SUN_DIR.x / SUN_DIR.y, sz = SUN_DIR.z / SUN_DIR.y;
    const beam = new THREE.BoxGeometry(1.7, h, 1.7, 1, 1, 1);
    const bp = beam.attributes.position, buv = beam.attributes.uv;
    for (let k = 0; k < bp.count; k++) {
      const y = bp.getY(k) + h / 2;
      const spread = 1 + 0.4 * (1 - y / h);
      bp.setX(k, bp.getX(k) * spread + x0 + 1 - sx * (h - y));
      bp.setZ(k, bp.getZ(k) * spread + z0 + 1 - sz * (h - y));
      bp.setY(k, y);
      buv.setXY(k, buv.getX(k), y / h);
    }
    beam.deleteAttribute('normal');
    beams.push(beam);
  }
  const gm = grates.build(group, 'grate', M.grate, { cast: true });
  if (gm) gm.receiveShadow = false;
  day.build(group, 'day', M.daylight, { receive: false });
  const bb = new Buckets();
  for (const b of beams) bb.push('beams', b);
  bb.build(group, 'beams', M.beam, { receive: false, renderOrder: 5 });

  // --- water: streams, pools and the outlet falls at the tunnel ends
  const water = new Buckets();
  for (const [x0, z0, x1, z1] of both(STREAMS, mirrorRect)) {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, 1, 1).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0.035, (z0 + z1) / 2);
    const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (x1 - x0) / 3, uv.getY(k) * (z1 - z0) / 3);
    water.push('water', g);
  }
  for (const [px, pz, r] of POOLS) for (const [x, z] of [[px, pz], [-px, -pz]]) {
    const g = new THREE.CircleGeometry(r, 28).rotateX(-Math.PI / 2).translate(x, 0.03, z);
    const pos = g.attributes.position, uv = g.attributes.uv;
    for (let k = 0; k < pos.count; k++) {
      const a = Math.atan2(pos.getZ(k) - z, pos.getX(k) - x), d = Math.hypot(pos.getX(k) - x, pos.getZ(k) - z);
      const w = d > r * 0.5 ? 1 + 0.18 * Math.sin(a * 3 + x) + 0.1 * Math.sin(a * 7) : 1;
      pos.setX(k, x + (pos.getX(k) - x) * w); pos.setZ(k, z + (pos.getZ(k) - z) * w);
      uv.setXY(k, pos.getX(k) / 3, pos.getZ(k) / 3);
    }
    water.push('water', g);
  }
  const wm = water.build(group, 'water', M.water, { receive: true });
  if (wm) wm.renderOrder = 2;
  const falls = new Buckets();
  for (const s of [1, -1]) {
    const f = new THREE.PlaneGeometry(0.9, 1.3).translate(-23.5 * s, 0.68, 16.97 * s - 0.32 * s);
    falls.push('fall', f);
  }
  const fm = falls.build(group, 'fall', M.fall, { receive: false });
  if (fm) fm.renderOrder = 3;

  // --- signs and painted trims
  const signs = new Quads();
  const decal = (q, k, w, h, x, y, z, nx, nz, col = 0xffffff) => {
    const [u0, v0, u1, v1] = signUV(k);
    const tx = nz, tz = -nx;              // tangent along the wall: the reader's right
    const ox = x + nx * 0.02, oz = z + nz * 0.02;
    const corners = [[ox - tx * w / 2, y - h / 2, oz - tz * w / 2], [ox + tx * w / 2, y - h / 2, oz + tz * w / 2], [ox + tx * w / 2, y + h / 2, oz + tz * w / 2], [ox - tx * w / 2, y + h / 2, oz - tz * w / 2]];
    q.add(corners, [nx, 0, nz], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], col);
  };
  for (const [k, w, h, x, y, z, nx, nz] of DRAIN_SIGNS) {
    decal(signs, SIGN[k], w, h, x, y, z, nx, nz);
    decal(signs, SIGN[k === 'sectorA' ? 'sectorB' : k], w, h, -x, y, -z, -nx, -nz);
  }
  // hall columns: hazard band at the foot, number plates
  PILLARS.forEach(([px, pz], k) => {
    for (const [s, idx] of [[1, k], [-1, k + 3]]) {
      const x = px * s, z = pz * s;
      for (const [nx, nz] of DIRS) {
        decal(signs, SIGN.hazard, 2.0, 0.45, x + nx * 1.0, 0.36, z + nz * 1.0, nx, nz);
        decal(signs, SIGN.c1 + idx, 1.92, 0.48, x + nx * 1.0, 2.4, z + nz * 1.0, nx, nz);
      }
    }
  });
  addMesh(bakeLight(signs.geometry(), bk), M.signs, 'signs');

  // --- the rest
  const update = (dt) => {
    if (M.water.normalMap) { M.water.normalMap.offset.x += dt * 0.012; M.water.normalMap.offset.y -= dt * 0.05; }
    if (M.fall.alphaMap) M.fall.alphaMap.offset.y += dt * 1.4;
  };
  const env = {
    background: 0x05080a, fog: { color: 0x1e333b, near: 6, far: 52 }, exposure: 1.18,
    hemi: { sky: 0x96bac3, ground: 0x696052, intensity: 1.16 },
    sun: { color: 0xeaf2ff, intensity: 4.2, dir: SUN_DIR, dist: 40, box: [-34, 34, 24, -24], near: 5, far: 70, bias: -0.0006, normalBias: 0.03, needsShadow: true },
    fill: { color: 0x6f8fd8, intensity: 0.0, pos: [0, 10, 0] },
    lamps: [{ pos: new THREE.Vector3(-4.5, 5.6, 0), color: 0xffd9a8, intensity: 20, dist: 14 }, { pos: new THREE.Vector3(4.5, 5.6, 0), color: 0xffd9a8, intensity: 20, dist: 14 }],
    decalAmbient: 0.4,
  };
  group.userData = { lampSpots: [], sky: null, field: arena.field, sunDir: SUN_DIR, env, paintable: [M.floor], update };
  return group;
}
