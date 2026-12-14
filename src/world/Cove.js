// SMUGGLER'S COVE: a sandy island at sunset, open to the sea on every side (no walls: the field
// ends in shallow water, marked by a line of buoys). Each team spawns in a sea cave in a rock
// outcrop at its end of the island (treasure inside). In the middle lies a wrecked ship broken in
// two: you can run through the gap between bow and stern. Around it: the fallen mast, palms, an
// upturned rowboat, cannons, cargo, a campfire, nets drying on poles, dunes, a fishing shack and a
// pier on each side (you can climb onto it). Wading through the shallows is slower; paint that lands
// in the water splashes away.
// Easter eggs: a parrot on the crow's nest, a crab walking along the waterline, a skeleton taking
// a nap in a hammock, an X in the sand with a shovel, a bottle bobbing in the surf, and now and
// then a ghost ship sails along the horizon.
// Hitboxes sit inside the visible shapes (the hull tapers in steps inside its planks).
import * as THREE from 'three';
import { Occluders } from './Occluders.js';
import { boxAt, worldUV, canvasTexture, lcg } from './ViewKit.js';
import { bakedMaterial } from './BakedLight.js';
import { cloudSky } from './OutdoorSky.js';
import { Kit, darken, at, colored, face, boxAO, buildBuckets, skyDome } from './MapKit.js';
import { modelGroup } from './ModelLib.js';

const HX = 40, HZ = 32;                       // field (the buoy line)
const RX = 37, RZ = 29.5;                     // the island's shore: |x/RX|^3 + |z/RZ|^3 = 1
// > 1 outside the shore, < 1 on the island
export const islandF = (x, z) => Math.abs(x / RX) ** 3 + Math.abs(z / RZ) ** 3;
// water depth at a point (0 on dry sand): wading slows players down, paint splashes away
export const coveWater = (x, z) => { const f = islandF(x, z); return f <= 0.97 ? 0 : Math.min(0.45, (f - 0.97) * 1.6); };
// a point on the curve islandF = f, at the angle a around the island
const shore = (a, f = 1) => { const c = Math.cos(a), sn = Math.sin(a), k = f ** (1 / 3); return [RX * k * Math.sign(c) * Math.abs(c) ** (2 / 3), RZ * k * Math.sign(sn) * Math.abs(sn) ** (2 / 3)]; };
const SUN_DIR = new THREE.Vector3(-0.86, 0.24, 0.3).normalize();
const PLANK = 0x7a5a3a, ROCK = 0x8a7a6a, SAND = 0xe8d0a0;

// Blender models (assets/models/cove.glb): role -> [material key, colour, uv tile metres]
const WRECK = {
  hull: ['planks', 0xffffff, 2.5], algae: ['planks', 0x8aa07a, 2.5], hullTop: ['planks', 0x8a6a50, 2.5], stripe: ['paint', 0xb88a3a],
  timber: ['wood', 0x5a3a22, 1.5], dark: ['paint', 0x1a1008], metal: ['metal', 0x2a2a2a], bulk: ['wood', 0xb89a7a, 1.5],
  deck: ['wood', 0x9a7a5a, 1.2], mast: ['wood', 0x6a4a2a, 1.5], rope: ['paint', 0x9a8060], sail: ['sail', 0xd8ccb0],
  gold: ['gold', 0xd8a840], castle: ['wood', 0x6a4a30, 1.2], win: ['fire', 0xffc060],
  nest: ['wood', 0x5a3a22, 1.0], sailStripe: ['sail', 0xa04030],
};
const BOAT = { boatPaint: ['paint', 0x2f6f80], boatHull: ['planks', 0xc0a080, 2], timber: ['wood', 0x5a3a22, 1.5] };
const CANNON = { timber: ['wood', 0x5a3a22, 1], wheel: ['wood', 0x4a2a1a, 1], metal: ['metal', 0x2a2a2e], dark: ['paint', 0x0a0806], iron: ['metal', 0x1a1a1a] };
const BARREL = { staves: ['wood', 0x7a5232, 1.0], hoops: ['metal', 0x3a3a3a], lid: ['wood', 0x6a4528, 1] };
const PIER = {
  planks: ['planks', 0x8a6a48, 1.5], planksDark: ['planks', 0x76583a, 1.5], timber: ['wood', 0x5a3a22, 1.5], algae: ['planks', 0x5a7a4a, 1],
  rope: ['paint', 0x9a8060], metal: ['metal', 0x2a2a2a], bucket: ['wood', 0x7a5232, 1], win: ['fire', 0xffc060],
};
const CAMP = {
  stone: ['rock', 0x6a6058], stoneDark: ['rock', 0x56504a], ash: ['mud', 0x3a3632], char: ['wood', 0x2a1e14, 1], ember: ['fire', 0xff6a20],
  timber: ['wood', 0x4a3020, 1], fish: ['paint', 0xb88a4a], fishDark: ['paint', 0x7a5a2a],
};
const HAMMOCK = {
  sail: ['sail', 0xd8c8a0], sailStripe: ['sail', 0xa04030], rope: ['paint', 0x9a8060], bone: ['paint', 0xf0ead8], dark: ['paint', 0x1a1008],
  hat: ['cloth', 0x1a1a1a], bottle: ['paint', 0x3a7a4a],
};
const PALM = {
  bark: ['bark', 0x7a6a4a], barkDark: ['bark', 0x685838], coconut: ['paint', 0x6a4a1a],
  frondA: ['frond', 0x4a8a3a], frondB: ['frond', 0x5a9a3a], frondDry: ['frond', 0x9a8a4a], frondStem: ['frond', 0x5a7a2a],
};

function lamp(K, x, y, z, color, power, range) {
  if (!K.view) return;
  K.lamps.push({ pos: new THREE.Vector3(x * K.s, y, z * K.s), color, power, range, wrap: 0.5, los: false });
}

// a boulder: a jittered dodecahedron (centre 0.38h, half height 0.62h, radius 1.08r) with stacked
// elliptic octagons inside it, as in Forest.js
function rock(K, x, z, r, h, seed, col = ROCK) {
  // the corners are pushed in or out by up to j (relative), at most ~0.35 m on big rocks
  const j = Math.min(0.3, 0.32 / (r * 1.08)), qmin = 0.97 - j / 2, a0 = r * 1.08 * (qmin + 0.04);
  for (const [f0, f1] of [[0, 0.3], [0.3, 0.62], [0.62, 0.84], [0.84, Math.min(0.96, 0.37 + 0.62 * qmin)]]) {
    const ym = h * (f0 + f1) / 2, e = Math.sqrt(Math.max(0, 1 - ((ym - 0.38 * h) / (0.62 * h)) ** 2));
    for (const [a, b] of [[0.92, 0.38], [0.38, 0.92], [0.7, 0.7]]) K.solid([x - a * a0 * e, f0 * h, z - b * a0 * e], [x + a * a0 * e, f1 * h, z + b * a0 * e], 'can');
  }
  if (!K.view) return;
  const rnd = lcg(seed);
  const g = new THREE.DodecahedronGeometry(1, 1);   // already non-indexed: flat faces
  const p = g.attributes.position, key = (v) => `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`, off = new Map(), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = key(v); if (!off.has(k)) off.set(k, qmin + rnd() * j); const q = off.get(k); p.setXYZ(i, v.x * q, v.y * q, v.z * q); }
  g.scale(r * 1.08, h * 0.62, r * 1.08).translate(x, h * 0.38, z);
  g.computeVertexNormals();
  K.geo('rock', colored(g, (c, px, py, pz, ny) => c.setHex(ny > 0.6 && py > h * 0.55 ? 0x7a8a4a : py < 0.25 ? 0x6a5a4a : darken(col, 0.04 + 0.1 * Math.sin(px * 2 + py * 3)))));
}

// a rugged rock face standing on the plane z = z0 (facing -z), pushed only toward the field
function cliffFace(K, x0, x1, z0, h, seed, y0 = 0) {
  if (!K.view) return;
  const nx = Math.max(2, Math.round((x1 - x0) / 0.8)), ny = Math.max(2, Math.round(h / 0.8));
  const g = new THREE.PlaneGeometry(x1 - x0, h, nx, ny).rotateY(Math.PI);
  const p = g.attributes.position, rnd = lcg(seed);
  const ph = [rnd() * 6, rnd() * 6, rnd() * 6];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i) + h / 2;
    const edge = Math.min(1, (x - -(x1 - x0) / 2) / 1.5, ((x1 - x0) / 2 - x) / 1.5);
    const d = (0.18 + 0.15 * Math.sin(x * 1.3 + ph[0]) * Math.sin(y * 1.1 + ph[1]) + 0.1 * Math.sin(x * 3.1 + y * 2.3 + ph[2])) * Math.max(0, edge);
    p.setXYZ(i, x, y, -Math.max(0, d));
  }
  g.computeVertexNormals();
  g.translate((x0 + x1) / 2, y0, z0);
  worldUV(g, 3);
  K.geo('rock', colored(g, (c, px, py) => c.setHex(py < 0.6 ? 0x6a5a4a : py > h - 1 ? 0x7a8a4a : darken(ROCK, 0.1 * Math.sin(py * 2 + px)))));
}

// a flat quad split into ~0.6 m cells, facing `want`
function grid(o, u, v, want, cell = 0.6) {
  const U = new THREE.Vector3(...u), V = new THREE.Vector3(...v), O = new THREE.Vector3(...o);
  const nu = Math.max(1, Math.round(U.length() / cell)), nv = Math.max(1, Math.round(V.length() / cell));
  const pos = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = O.clone().addScaledVector(U, i / nu).addScaledVector(V, j / nv); pos.push(p.x, p.y, p.z); }
  const flip = U.clone().cross(V).dot(new THREE.Vector3(...want)) < 0;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 2, d = a + nu + 1;
    if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ------------------------------------------------------------------ pieces
// A block of rock: the hitbox, and around it a craggy shell that only ever bulges outward (5-25 cm),
// so paint sits on the rock and shots stop where the rock is.
function rockBlock(K, min, max, seed, kind = 'tall', col = ROCK) {
  K.solid(min, max, kind);
  if (!K.view) return;
  const c = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], h = [(max[0] - min[0]) / 2, (max[1] - min[1]) / 2, (max[2] - min[2]) / 2];
  const g = new THREE.BoxGeometry(h[0] * 2, h[1] * 2, h[2] * 2, Math.ceil(h[0] / 0.4), Math.ceil(h[1] / 0.4), Math.ceil(h[2] / 0.4)).translate(...c);
  const p = g.attributes.position, ph = [seed * 1.7, seed * 2.3, seed * 0.9];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // outward direction from the position alone, so vertices shared by two faces move together
    let dx = ((x - c[0]) / h[0]) ** 7, dy = y <= min[1] + 1e-3 ? 0 : ((y - c[1]) / h[1]) ** 7, dz = ((z - c[2]) / h[2]) ** 7;
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l; dy /= l; dz /= l;
    const a = 0.05 + 0.2 * (0.5 + 0.25 * Math.sin(x * 1.3 + y * 0.7 + ph[0]) + 0.15 * Math.sin(z * 2.1 - y * 1.9 + ph[1]) + 0.1 * Math.sin((x + z) * 3.7 + ph[2]));
    p.setXYZ(i, x + dx * a, y + dy * a, z + dz * a);
  }
  const f = g.toNonIndexed();
  f.computeVertexNormals();
  worldUV(f, 3);
  K.geo('rock', colored(f, (cc, px, py, pz, ny) => cc.setHex(ny > 0.7 && py > 2 ? 0x7a8a4a : py < 0.5 ? 0x6a5a4a : darken(col, 0.05 + 0.08 * Math.sin(py * 2 + px)))));
}

// The rock outcrop at the team's end of the island with the spawn cave (open toward the middle).
function outcrop(K) {
  rockBlock(K, [-10.5, 0, 24.4], [-6, 5.6, 29.6], 1);
  rockBlock(K, [6, 0, 24.4], [10.5, 5.6, 29.6], 2);
  rockBlock(K, [-6, 0, 28.5], [6, 5.6, 29.6], 3);
  rockBlock(K, [-6, 3.6, 24.9], [6, 5.6, 28.5], 4, 'roof');      // cave roof
  rockBlock(K, [-13.2, 0, 25.2], [-10.5, 3.2, 28.6], 5);          // lower shoulders
  rockBlock(K, [10.5, 0, 25.4], [13.0, 2.6, 28.4], 6);
  chest(K, -5.8, 27.5, -4.4, 28.4);
  chest(K, 4.4, 27.5, 5.8, 28.4);
  K.solid([-1.2, 0, 27.75], [1.2, 0.25, 28.5], 'low');           // the heap of gold
  // boulders fallen off the outcrop break up its outline
  rock(K, -9.9, 23.6, 1.1, 1.6, 61);
  rock(K, 9.7, 23.7, 1.0, 1.3, 62);
  rock(K, -12.7, 24.5, 0.9, 1.0, 63);
  rock(K, 12.3, 24.7, 0.8, 0.9, 64);
  rock(K, -6.6, 23.9, 0.55, 0.6, 65);
  if (!K.view) return;
  // treasure: coins heaped between the chests, lanterns in the cave
  const rnd = lcg(5);
  for (let i = 0; i < 80; i++) {
    const a = rnd() * 6.3, r = rnd() * 1.6, x = Math.cos(a) * r * 1.6, z = 27.7 + Math.sin(a) * r * 0.4;
    K.geo('gold', colored(new THREE.CylinderGeometry(0.06, 0.06, 0.015, 8).rotateX(rnd() * 0.6).translate(x, 0.02 + (1.6 - r) * 0.12 * rnd(), z), 0xf0c040));
  }
  K.geo('gold', colored(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.6, 0.35, 0.5).translate(0, 0, 28.1), 0xe0b030));
  lamp(K, 0, 1.0, 27.1, 0xffc860, 1.6, 6);
  for (const x of [-3, 3]) {
    K.geo('metal', colored(at(new THREE.CylinderGeometry(0.012, 0.012, 0.8, 4), x, 3.2, 26.7), 0x2a2a2a));
    K.geo('fire', colored(at(new THREE.CylinderGeometry(0.12, 0.14, 0.28, 8), x, 2.7, 26.7), 0xffb050));
    lamp(K, x, 2.6, 26.7, 0xffa040, 3.2, 9);
  }
  K.geo('glow', colored(boxAt([-0.5, 2.2, 28.25], [0.5, 2.9, 28.27]), 0xffffff));   // the jolly flag on the cave wall
  lamp(K, 0, 4.5, 22.5, 0xffb070, 1.0, 10);
}

// A wooden fishing shack on stilts-free sand: plank walls, a door, a sloped roof above head height.
function shack(K, x0, z0, x1, z1) {
  K.solid([x0, 0, z0], [x1, 2.6, z1], 'tall');
  K.solid([x0 + 0.04, 0, z0 - 0.61], [x1 - 0.04, 2.0, z0 - 0.49], 'net');   // the net rack in front
  if (!K.view) return;
  K.box([x0, 0, z0], [x1, 2.6, z1], 'planks', 0x8a6a48, { solid: false, uv: 1.5 });
  const cx = (x0 + x1) / 2;
  K.geo('wood', colored(boxAt([cx - 0.45, 0, z0 - 0.04], [cx + 0.45, 1.95, z0]), 0x5a3a22));                  // door
  K.geo('fire', colored(boxAt([x1 - 0.9, 1.2, z0 - 0.02], [x1 - 0.35, 1.7, z0]), 0xffc060));                 // lit window
  K.geo('wood', colored(new THREE.BoxGeometry(x1 - x0 + 0.8, 0.12, z1 - z0 + 0.9).rotateX(0.18).translate(cx, 3.05, (z0 + z1) / 2), 0x5a3a22));   // roof
  for (const x of [x0 + 0.1, x1 - 0.1]) K.geo('wood', colored(at(new THREE.CylinderGeometry(0.06, 0.06, 2.0, 6), x, 1.0, z0 - 0.55), 0x4a3020));   // net rack
  K.geo('net', colored(face([x0 + 0.1, 0.4, z0 - 0.55], [x1 - 0.1, 0.4, z0 - 0.55], [x1 - 0.1, 1.9, z0 - 0.55], [x0 + 0.1, 1.9, z0 - 0.55], [0, 0, -1]), 0xffffff));
  lamp(K, x1 - 0.6, 1.5, z0 - 0.6, 0xffa040, 1.0, 6);
}

// A dune with beach grass: a low sandy dome; the hitbox is a stack of octagons inside it.
function dune(K, x, z, r, h, seed) {
  const R = (y) => r * Math.sqrt(Math.max(0, 1 - (y / h) ** 2));
  const bands = [0, 0.22, 0.42, 0.6, 0.76, 0.9].map((k) => k * h);
  for (let i = 0; i < bands.length - 1; i++) {
    const a = R(bands[i + 1]) * 0.98;
    for (const [u, v] of [[0.92, 0.38], [0.38, 0.92], [0.7, 0.7]]) K.solid([x - u * a, bands[i], z - v * a * 0.8], [x + u * a, bands[i + 1], z + v * a * 0.8], 'can');
  }
  if (!K.view) return;
  const g = new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(r, h, r * 0.8).translate(x, 0, z);
  worldUV(g, 4);
  K.geo('mud', colored(g, (c, px, py) => c.setHex(py < 0.15 ? 0xc8b088 : darken(SAND, 0.06 + 0.04 * Math.sin(px * 3 + py * 5)))));
  const rnd = lcg(seed * 7);
  for (let i = 0; i < 18; i++) {
    const a = rnd() * 6.3, d = Math.sqrt(rnd()) * r * 0.75, gx = x + Math.cos(a) * d, gz = z + Math.sin(a) * d * 0.8;
    const len = 0.5 + rnd() * 0.3;
    K.geo('frond', colored(new THREE.ConeGeometry(0.1, len, 4).translate(gx, h * Math.sqrt(Math.max(0, 1 - (d / r) ** 2)) + len / 2 - 0.06, gz), rnd() < 0.5 ? 0x8a9a4a : 0xa8a45a));
  }
}

// A palm trunk lying on the sand (two stacked boxes for the round log)
function log(K, x0, x1, z) {
  K.solid([x0, 0, z - 0.3], [x1, 0.42, z + 0.3], 'low');
  K.solid([x0, 0.42, z - 0.16], [x1, 0.58, z + 0.16], 'low');
  if (!K.view) return;
  K.geo('bark', colored(new THREE.CylinderGeometry(0.31, 0.33, x1 - x0, 10).rotateZ(Math.PI / 2).translate((x0 + x1) / 2, 0.3, z), (c, px) => c.setHex(Math.sin(px * 9) > 0.6 ? 0x5a4a32 : 0x7a6a4a)));
}

function chest(K, x0, z0, x1, z1) {
  K.solid([x0, 0, z0], [x1, 0.8, z1], 'low');
  if (!K.view) return;
  if (K.model('detail_chest', (x0 + x1) / 2, 0, (z0 + z1) / 2, {
    wood: ['wood', 0x804823, 1], iron: ['metal', 0x3a3a3a], brass: ['gold', 0xe9b84f],
  }, 0, [x1 - x0, 1, z1 - z0])) return;
  K.box([x0, 0, z0], [x1, 0.55, z1], 'wood', 0x6a3a1a, { solid: false, uv: 1 });
  K.geo('wood', colored(new THREE.CylinderGeometry((z1 - z0) / 2, (z1 - z0) / 2, x1 - x0, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0.55, (z0 + z1) / 2), 0x6a3a1a));
  for (const x of [x0 + 0.15, x1 - 0.15]) K.box([x - 0.05, 0, z0 - 0.01], [x + 0.05, 0.56, z1 + 0.01], 'metal', 0x3a3a3a, { solid: false });
  K.geo('gold', colored(boxAt([(x0 + x1) / 2 - 0.08, 0.4, z0 - 0.02], [(x0 + x1) / 2 + 0.08, 0.56, z0]), 0xd8a840));
}

// One half of the broken ship (the bow for ALPHA's side, the stern for BRAVO's). Lies along x.
function wreckHalf(K) {
  // the hull rounds in toward the keel: three stacked boxes per step stay inside it
  const W = (x) => (x <= 6 ? 2.2 : 2.2 * Math.sqrt(Math.max(0, 1 - ((x - 6) / 3.35) ** 2)));
  // steps follow the taper of the bow: each box as wide as the hull at its narrow end
  const cuts = [1.2, 6.0, 6.6, 7.2, 7.7, 8.2, 8.6, 8.95, 9.2];
  const steps = cuts.slice(0, -1).map((x0, i) => [x0, cuts[i + 1], W(cuts[i + 1]) - 0.03, 2.9]);
  for (const [x0, x1, w, h] of steps) {
    K.solid([x0, 0, -w * 0.68], [x1, 0.45, w * 0.68], 'tall');
    K.solid([x0, 0.45, -w * 0.88], [x1, 1.1, w * 0.88], 'tall');
    K.solid([x0, 1.1, -w], [x1, h, w], 'tall');
  }
  K.disc(4.2, 0, 0.26, 2.3, 'can', 2.9);                        // broken mast stump on the deck
  if (K.team === 1) K.solid([4.6, 2.9, -1.75], [7.6, 4.2, 1.75], 'tall');   // the stern castle
  // ribs left standing beyond the break, each as tall as in the model: boxes in height bands along the curve
  const HWf = (t) => (t < 0.4 ? 1 - 0.32 * (1 - t / 0.4) ** 2 : 1 + 0.03 * Math.sin(((t - 0.4) / 0.6) * Math.PI));
  const RIBS = K.team === 0 ? [[0.3, 1.93, 2.14], [0.6, 1.46, 2.29], [0.95, 1.77, 1.34]] : [[0.3, 2.77, 2.12], [0.6, 1.98, 2.3], [0.95, 2.79, 1.96]];
  for (const [x, ...tops] of RIBS) tops.forEach((top, i) => {
    const sz = i ? 1 : -1;
    for (let y = 0; y < top - 0.01; y += 0.3) {
      const y1 = Math.min(top, y + 0.3), a = 2.2 * HWf(y / 2.95) - 0.05, b = 2.2 * HWf(y1 / 2.95) - 0.05;
      const z0 = Math.min(a, b) - 0.07, z1 = Math.max(a, b) + 0.07;
      K.solid([x - 0.07, y, sz > 0 ? z0 : -z1], [x + 0.07, y1, sz > 0 ? z1 : -z0], 'low');
    }
  });
  for (const x of [2.8, 4.6]) for (const sz of [-1, 1]) {   // cannon muzzles out of the gun ports
    K.solid([x - 0.155, 1.765, sz > 0 ? 2.2 : -2.645], [x + 0.155, 2.075, sz > 0 ? 2.645 : -2.2], 'low');
  }
  if (K.team === 0) {   // the stem in three steps, the gilded figure and its scroll stacked on it
    for (const [y0, y1, x0, x1] of [[0, 0.8, 9.1, 9.48], [0.8, 1.6, 9.24, 9.61], [1.6, 1.93, 9.37, 9.66]]) K.solid([x0, y0, -0.12], [x1, y1, 0.12], 'low');
    K.solid([9.56, 1.93, -0.12], [9.88, 2.4, 0.12], 'low');
    K.solid([9.56, 2.4, -0.12], [10.16, 3.0, 0.12], 'low');
  } else {   // the rudder follows its outline
    for (const [y0, y1, x1] of [[0.12, 2.25, 10.02], [2.25, 2.7, 9.86], [2.7, 3.4, 9.63]]) K.solid([9.4, y0, -0.07], [x1, y1, 0.07], 'low');
  }
  if (!K.view) return;
  if (K.model(K.team === 0 ? 'cove_bow' : 'cove_stern', 0, 0, 0, WRECK)) {
    if (K.team === 1) lamp(K, 8.1, 3.7, 0, 0xffa040, 1.2, 6);
    return;
  }
  const H = (x) => 2.95 + Math.max(0, x - 5) * 0.12;            // the sheer rises toward the bow
  const HW = (t) => (t < 0.4 ? 1 - 0.32 * (1 - t / 0.4) ** 2 : 1 + 0.03 * Math.sin(((t - 0.4) / 0.6) * Math.PI));
  const n = 28, X0 = 1.2, X1 = 9.33, R = 8;
  const xs = Array.from({ length: n + 1 }, (_, i) => X0 + (X1 - X0) * (i / n));
  for (const side of [-1, 1]) {   // hull planks
    const pos = [], uv = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < R; j++) {
      const P = (xi, jj) => { const x = xs[xi], t = jj / R; return [x, t * H(x), side * (W(x) * HW(t) + 0.02)]; };
      const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
      if (side > 0) pos.push(...a, ...c, ...b, ...a, ...d, ...c); else pos.push(...a, ...b, ...c, ...a, ...c, ...d);
      const u0 = xs[i] / 2, u1 = xs[i + 1] / 2, v0 = (j / R) * 1.5, v1 = ((j + 1) / R) * 1.5;
      if (side > 0) uv.push(u0, v0, u1, v1, u1, v0, u0, v0, u0, v1, u1, v1); else uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    K.geo('hull', colored(g, (c, px, py) => c.setHex(py < 0.45 ? 0x4a5a42 : py > 1.55 && py < 1.82 ? 0xd8a850 : py > 2.55 ? 0x5a3420 : 0xffffff)));
  }
  // mast stump with a splintered top and a tattered rag of sail
  K.geo('wood', colored(at(new THREE.CylinderGeometry(0.3, 0.32, 2.3, 10), 4.2, 4.05, 0), 0x6a4a2a));
  for (let i = 0; i < 6; i++) K.geo('wood', colored(new THREE.ConeGeometry(0.09, 0.5, 4).translate(4.2 + Math.cos(i) * 0.18, 5.35 + (i % 3) * 0.08, Math.sin(i) * 0.18), 0x7a5a3a));
  K.geo('sail', colored(new THREE.PlaneGeometry(1.4, 1.6, 3, 3).translate(0.7, -0.8, 0).rotateY(0.4).translate(4.5, 4.9, 0.1), 0xd8ccb0));
  // deck (tilted planks), the broken end with ribs, the rail
  K.geo('wood', colored(worldUV(boxAt([1.2, 2.79, -2.2], [6.4, 2.91, 2.2]), 1.2), 0x8a6a4a));
  const deck = [];   // the deck of the bow follows the hull
  for (let x = 6.2; x <= 9.31; x += 0.1) deck.push(new THREE.Vector2(x, W(x)));
  for (let x = 9.3; x >= 6.19; x -= 0.1) deck.push(new THREE.Vector2(x, -W(x)));
  K.geo('wood', colored(worldUV(new THREE.ShapeGeometry(new THREE.Shape(deck)).rotateX(-Math.PI / 2).translate(0, 2.88, 0), 1.2), 0x8a6a4a));
  // the broken end: splintered planks across the hull
  const outline = [];
  for (let j = 0; j <= R; j++) outline.push(new THREE.Vector2(W(1.2) * HW(j / R) + 0.02, (j / R) * H(1.2)));
  for (let j = R; j >= 0; j--) outline.push(new THREE.Vector2(-(W(1.2) * HW(j / R) + 0.02), (j / R) * H(1.2)));
  const end = new THREE.ShapeGeometry(new THREE.Shape(outline)).rotateY(-Math.PI / 2).translate(1.2, 0, 0);
  worldUV(end, 1.5);
  K.geo('hull', colored(end, 0xb89a7a));
  for (let i = 0; i < 9; i++) { const z = -2.1 + i * 0.5, hh = 2.9 + ((i * 5) % 3) * 0.15; K.geo('wood', colored(new THREE.ConeGeometry(0.12, 0.4, 4).translate(1.18, hh, z), 0x6a4a2a)); }
  for (let i = 0; i < 6; i++) {
    const x = 1.3 + i * 0.12, hh = 1.2 + ((i * 7) % 5) * 0.35;
    K.geo('wood', colored(boxAt([x, 0, -2.0 + i * 0.05], [x + 0.14, hh, 2.0 - i * 0.07]), 0x5a3a22));
  }
  for (let i = 0; i < 5; i++) K.geo('wood', colored(new THREE.TorusGeometry(2.1, 0.09, 5, 12, Math.PI).rotateY(Math.PI / 2).translate(1.5 + i * 0.9, 0.4, 0), 0x4a3020));
  for (const side of [-1, 1]) for (let x = 2; x < 8.6; x += 1.4) K.geo('wood', colored(at(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 6), x, 3.25, side * W(x) * 0.98), 0x5a3a22));
  for (const side of [-1, 1]) K.geo('wood', colored(new THREE.BoxGeometry(7.4, 0.1, 0.14).translate(5.0, 3.55, side * 2.1), 0x5a3a22));
  // gun ports with cannon muzzles
  for (const side of [-1, 1]) for (const x of [2.8, 4.6]) {
    K.geo('wood', colored(boxAt([x - 0.32, 1.65, side * 2.21 - 0.02], [x + 0.32, 2.2, side * 2.21 + 0.02]), 0x1a1008));
    K.geo('metal', colored(new THREE.CylinderGeometry(0.13, 0.15, 0.5, 10).rotateX(Math.PI / 2).translate(x, 1.92, side * 2.35), 0x2a2a2a));
  }
  if (K.team === 0) {   // bow: bowsprit and a mermaid figurehead
    K.geo('wood', colored(new THREE.CylinderGeometry(0.08, 0.14, 4.2, 8).rotateZ(-Math.PI / 2 + 0.35).translate(10.6, 3.6, 0), 0x5a3a22));
    K.geo('paint', colored(new THREE.CapsuleGeometry(0.16, 0.6, 4, 8).rotateZ(-Math.PI / 2 + 0.6).translate(9.55, 2.5, 0), 0xd8b070));
    K.geo('paint', colored(at(new THREE.SphereGeometry(0.15, 10, 8), 9.9, 2.85, 0), 0xd8b070));
  } else {   // stern: raised castle with lit windows and a rudder
    K.geo('wood', colored(boxAt([5.0, 3.0, -1.8], [8.0, 4.2, 1.8]), 0x5a3a22));
    for (const z of [-1.0, 0, 1.0]) K.geo('fire', colored(face([8.01, 3.3, z - 0.3], [8.01, 3.3, z + 0.3], [8.01, 3.9, z + 0.3], [8.01, 3.9, z - 0.3], [1, 0, 0]), 0xffc060));
    K.geo('wood', colored(boxAt([9.0, 0.2, -0.08], [9.7, 2.6, 0.08]), 0x4a2a1a));
    lamp(K, 8.6, 3.6, 0, 0xffa040, 1.2, 6);
  }
}

// fallen mast lying on the sand (two stacked boxes for the round log), crow's nest at the end
function mast(K) {
  const x = -3.5;
  K.solid([x - 0.38, 0, 3.25], [x + 0.38, 0.55, 10.6], 'low');
  K.solid([x - 0.2, 0.55, 3.25], [x + 0.2, 0.74, 10.6], 'low');
  K.disc(x, 11.3, 0.6, 1.0);
  if (!K.view) return;
  if (K.team === 0) K.parrot = new THREE.Vector3(x, 1.08, 11.3);
  if (K.model('cove_mast', 0, 0, 0, WRECK)) return;
  K.geo('wood', colored(new THREE.CylinderGeometry(0.36, 0.4, 7.4, 12).rotateX(Math.PI / 2).translate(x, 0.4, 7.0), 0x6a4a2a));
  K.geo('wood', colored(at(new THREE.CylinderGeometry(0.66, 0.6, 1.0, 14, 1, true), x, 0.5, 11.3), 0x5a3a22));
  K.geo('wood', colored(at(new THREE.CylinderGeometry(0.6, 0.6, 0.1, 14), x, 0.06, 11.3), 0x4a3020));
  K.geo('wood', colored(new THREE.CylinderGeometry(0.12, 0.12, 5.0, 8).rotateZ(Math.PI / 2).translate(x, 0.45, 8.2), 0x5a3a22));   // yard
  K.geo('sail', colored(new THREE.PlaneGeometry(4.6, 3.0, 8, 4).rotateX(-Math.PI / 2 + 0.12).translate(x + 1.0, 0.25, 6.0), 0xe8dcc0));
}

function palm(K, x, z, lean, seed, solid = true) {
  if (solid) {   // the trunk curves away from its foot: stacked slices follow it up past head height
    for (let y = 0; y < 3.0; y += 0.3) {
      const t = (y + 0.15) / 6.2, d = 2.2 * t * t;
      K.disc(x + Math.cos(lean) * d, z + Math.sin(lean) * d, 0.24 - 0.09 * t, 0.3, 'can', y);
    }
  }
  if (!K.view) return;
  if (K.model(seed % 2 ? 'cove_palm_a' : 'cove_palm_b', x, 0, z, PALM, -lean)) return;
  const rnd = lcg(seed);
  const pts = [];
  for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector3(x + Math.cos(lean) * t * t * 2.2, t * 6.2, z + Math.sin(lean) * t * t * 2.2)); }
  const curve = new THREE.CatmullRomCurve3(pts);
  K.geo('bark', colored(new THREE.TubeGeometry(curve, 16, 0.2, 8).translate(0, 0, 0), (c, px, py) => c.setHex(Math.sin(py * 9) > 0.6 ? 0x5a4a32 : 0x7a6a4a)));
  const top = pts[10];
  for (let i = 0; i < 8; i++) {
    const a = i * 0.785 + rnd() * 0.3, L = 2.6 + rnd() * 0.8;
    const g = new THREE.PlaneGeometry(L, 0.5, 6, 1).translate(L / 2, 0, 0);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const u = p.getX(k) / L; p.setY(k, p.getY(k) * (1 - u * 0.7)); p.setZ(k, u * u * 1.3); }
    g.rotateX(Math.PI / 2).rotateY(-a);
    g.computeVertexNormals();
    K.geo('frond', colored(g.translate(top.x, top.y, top.z), rnd() < 0.5 ? 0x4a8a3a : 0x5a9a3a));
  }
  for (let i = 0; i < 3; i++) K.geo('paint', colored(at(new THREE.SphereGeometry(0.13, 8, 6), top.x + Math.cos(i * 2.1) * 0.22, top.y - 0.2, top.z + Math.sin(i * 2.1) * 0.22), 0x6a4a1a));
}

function cannon(K, x, z) {
  K.solid([x - 0.6, 0, z - 0.7], [x + 0.6, 0.6, z + 0.7], 'low');
  for (const [a, b] of [[0.184, 0.076], [0.076, 0.184], [0.14, 0.14]]) K.solid([x - a, 0.8 - b, z - 1.15], [x + a, 0.8 + b, z + 0.7], 'low');
  if (!K.view) return;
  if (K.model('cove_cannon', x, 0, z, CANNON)) return;
  K.box([x - 0.6, 0.15, z - 0.7], [x + 0.6, 0.6, z + 0.7], 'wood', 0x5a3a22, { solid: false });
  for (const sx of [-1, 1]) for (const dz of [-0.5, 0.5]) K.geo('wood', colored(new THREE.CylinderGeometry(0.24, 0.24, 0.1, 12).rotateZ(Math.PI / 2).translate(x + sx * 0.62, 0.24, z + dz), 0x4a2a1a));
  K.geo('metal', colored(new THREE.CylinderGeometry(0.17, 0.24, 1.9, 14).rotateX(Math.PI / 2).translate(x, 0.8, z - 0.25), 0x2a2a2e));
  K.geo('metal', colored(new THREE.TorusGeometry(0.19, 0.04, 6, 14).translate(x, 0.8, z - 1.2), 0x2a2a2e));
  for (let i = 0; i < 3; i++) K.geo('metal', colored(at(new THREE.SphereGeometry(0.13, 10, 8), x + 0.85 + (i % 2) * 0.24, 0.13 + (i === 2 ? 0.2 : 0), z + 0.3 + (i === 2 ? 0.12 : 0)), 0x1a1a1a));
}

function barrels(K, list) {
  for (const [x, z] of list) {
    K.disc(x, z, 0.38, 1.0);
    if (!K.view) continue;
    if (K.model('cove_barrel', x, 0, z, BARREL, x * 1.3 + z)) continue;
    K.geo('wood', colored(new THREE.CylinderGeometry(0.36, 0.36, 1.0, 14).scale(1, 1, 1).translate(x, 0.5, z), 0x7a5232));
    K.geo('wood', colored(new THREE.CylinderGeometry(0.41, 0.41, 0.5, 14).translate(x, 0.5, z), 0x8a6240));
    for (const y of [0.12, 0.88]) K.geo('metal', colored(new THREE.TorusGeometry(0.39, 0.025, 4, 14).rotateX(Math.PI / 2).translate(x, y, z), 0x3a3a3a));
  }
}

function crates(K, x0, z0, x1, z1, h) {
  K.solid([x0, 0, z0], [x1, h, z1]);
  if (!K.view) return;
  K.box([x0, 0, z0], [x1, h, z1], 'crate', 0xc8a878, { solid: false, uv: 1.2 });
}

function rowboat(K, x0, z0, x1, z1) {   // upside down; two stacked boxes inside the rounded hull
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
  // the hull section of cove.py: x slices, each a stack of height bands as wide as the hull at the band's top
  const BL = 1.78, BB = 0.7, BD = 0.74;
  const hb = (u) => (u >= 0 ? BB * Math.max(0, 1 - Math.abs(u) ** 2.4) ** 0.55 : BB * (1 - 0.5 * Math.abs(u) ** 2.6));
  const bk = (u) => BD * (1 - 0.12 * u * u);
  const bz = (u, y) => hb(u) * Math.max(0, 1 - Math.min(1, y / bk(u)) ** 2.5) ** 0.6;
  for (let i = 0; i < 20; i++) {
    const ua = -1 + i * 0.1, ub = ua + 0.1, top = Math.min(bk(ua), bk(ub)) - 0.02;
    for (const [y0, y1] of [[0, 0.2], [0.2, 0.36], [0.36, 0.5], [0.5, 0.6], [0.6, top]]) {
      const w = Math.min(bz(ua, y1), bz(ub, y1));
      if (y1 <= y0 || w < 0.04) break;
      K.solid([cx + ua * BL, y0, cz - w], [cx + ub * BL, y1, cz + w], 'low');
    }
  }
  if (!K.view) return;
  if (K.model('cove_rowboat', cx, 0, cz, BOAT)) return;
  const L = x1 - x0, Wd = z1 - z0;
  const g = new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(L / 2 + 0.12, 0.82, Wd / 2 + 0.1);
  K.geo('hull', colored(g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2), 0xffffff));
  K.geo('wood', colored(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 6).rotateZ(Math.PI / 2 - 0.15).translate((x0 + x1) / 2, 0.1, z1 + 0.4), 0x8a6a4a));
}

function campfire(K, x, z) {
  K.disc(x, z, 0.66, 0.2);                       // the stone ring
  K.disc(x, z, 0.3, 0.3, 'can', 0.2);            // the log teepee
  for (const sx of [-1, 1]) K.solid([x + sx * 0.75 - 0.04, 0, z - 0.04], [x + sx * 0.75 + 0.04, 0.87, z + 0.04], 'low');   // spit posts
  K.solid([x - 0.86, 0.87, z - 0.03], [x + 0.86, 0.93, z + 0.03], 'low');
  K.solid([x - 0.22, 0.82, z - 0.07], [x + 0.22, 0.98, z + 0.07], 'low');   // the fish
  if (!K.view) return;
  if (K.model('cove_campfire', x, 0, z, CAMP)) {
    K.flames.push(new THREE.Vector3(x * K.s, 0.2, z * K.s));
    lamp(K, x, 0.7, z, 0xff9040, 2.4, 8);
    return;
  }
  for (let i = 0; i < 14; i++) { const a = i * 0.449; K.geo('rock', colored(new THREE.IcosahedronGeometry(0.18, 0).scale(1, 1.25, 1).rotateY(i).translate(x + Math.cos(a) * 0.6, 0.13, z + Math.sin(a) * 0.6), i % 3 ? 0x5a5048 : 0x6a6058)); }
  for (let i = 0; i < 4; i++) K.geo('wood', colored(new THREE.CylinderGeometry(0.06, 0.07, 0.9, 6).rotateZ(Math.PI / 2 - 0.4).rotateY(i * 0.8).translate(x, 0.22, z), 0x3a2a1a));
  K.flames.push(new THREE.Vector3(x * K.s, 0.2, z * K.s));
  lamp(K, x, 0.7, z, 0xff9040, 2.4, 8);
  // spit with a fish
  for (const s of [-1, 1]) K.geo('wood', colored(new THREE.CylinderGeometry(0.03, 0.03, 1.0, 4).rotateZ(s * 0.3).translate(x + s * 0.75, 0.45, z), 0x4a3020));
  K.geo('wood', colored(new THREE.CylinderGeometry(0.02, 0.02, 1.7, 4).rotateZ(Math.PI / 2).translate(x, 0.88, z), 0x4a3020));
  K.geo('paint', colored(new THREE.SphereGeometry(0.1, 8, 6).scale(2.2, 0.7, 0.7).translate(x, 0.88, z), 0xb88a4a));
}

function netPoles(K, x0, x1, z) {
  K.solid([x0, 0, z - 0.06], [x1, 2.0, z + 0.06], 'net');
  if (!K.view) return;
  for (const x of [x0, x1]) K.geo('wood', colored(at(new THREE.CylinderGeometry(0.07, 0.09, 2.4, 6), x, 1.2, z), 0x6a4a2a));
  K.geo('net', colored(face([x0, 0.05, z], [x1, 0.05, z], [x1, 2.0, z], [x0, 2.0, z], [0, 0, -1]), 0xffffff));
  for (let i = 0; i < 5; i++) K.geo('paint', colored(at(new THREE.SphereGeometry(0.09, 8, 6), x0 + 0.4 + i * (x1 - x0 - 0.8) / 4, 1.95, z + 0.06), 0xd8a040));
}

function pier(K) {   // east shore, north half: out into the shallows
  K.solid([33.0, 0.31, 5.0], [39.9, 0.55, 7.0], 'low');   // the deck rests on pilings, open below its fascia
  for (let x = 33.4; x < 39.9; x += 1.6) K.solid([x - 0.1, 0, 4.82], [x + 0.1, 0.31, 5.02], 'low');
  // the north pilings rise into rail posts carrying the hand rail
  for (let x = 33.4; x < 39.9; x += 1.6) K.solid([x - 0.1, 0, 7.0], [x + 0.1, 1.12, 7.18], 'low');
  K.solid([33.0, 1.12, 7.0], [39.9, 1.22, 7.16], 'low');
  K.solid([33.14, 0.55, 5.04], [33.26, 2.15, 5.16], 'low');           // lantern post and lantern
  K.solid([33.09, 2.15, 4.99], [33.31, 2.5, 5.21], 'low');
  K.disc(39.3, 5.3, 0.13, 0.35, 'low', 0.55);                         // bollard, rope coil, bucket
  K.disc(37.6, 5.6, 0.29, 0.16, 'low', 0.55);
  K.disc(35.0, 5.45, 0.14, 0.3, 'low', 0.55);
  if (!K.view) return;
  if (K.model('cove_pier_w', 10, 0, 0, PIER)) { lamp(K, 33.2, 2.3, 5.1, 0xffa040, 1.4, 7); return; }
  K.geo('wood', colored(worldUV(boxAt([33.0, 0.42, 5.0], [41.5, 0.55, 7.0]), 1), PLANK));
  for (const z of [5.0, 6.94]) K.geo('wood', colored(worldUV(boxAt([33.0, 0, z], [41.5, 0.42, z + 0.06]), 1), darken(PLANK, 0.25)));
  K.geo('wood', colored(worldUV(boxAt([33.0, 0, 5.0], [33.06, 0.42, 7.0]), 1), darken(PLANK, 0.25)));
  for (let x = 33.4; x < 41.5; x += 1.6) for (const z of [5.1, 6.9]) K.geo('wood', colored(at(new THREE.CylinderGeometry(0.1, 0.1, 1.4, 6), x, 0.0, z), 0x4a3020));
  K.geo('wood', colored(new THREE.CylinderGeometry(0.1, 0.1, 9, 6).rotateZ(Math.PI / 2).translate(37.2, 1.15, 6.95), 0x5a3a22));
  for (let x = 33.4; x < 41.5; x += 1.6) K.geo('wood', colored(at(new THREE.CylinderGeometry(0.06, 0.06, 0.7, 6), x, 0.85, 6.95), 0x5a3a22));
  // a lantern post at the land end
  K.geo('wood', colored(at(new THREE.CylinderGeometry(0.07, 0.07, 2.2, 6), 33.2, 1.1, 5.1), 0x4a3020));
  K.geo('fire', colored(at(new THREE.BoxGeometry(0.2, 0.28, 0.2), 33.2, 2.3, 5.1), 0xffc060));
  lamp(K, 33.2, 2.3, 5.1, 0xffa040, 1.4, 7);
}

function hammock(K) {   // between two palms near ALPHA's cliff; a skeleton naps in it
  palm(K, 17.0, 17.6, 2.4, 81);
  palm(K, 20.6, 16.4, -0.6, 82);
  if (K.team !== 0) return;
  {   // the fabric of cove.py (A -> B, t 0.12..0.88): one box per stretch along it, around the trough's bottom
  const A = [17.1, 17.55], B = [20.5, 16.45], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const D = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], N = [-D[1], D[0]];
  const v = (t) => Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 0.12) / 0.76)));
  const P = (t, s) => { const w = 0.24 + 0.14 * v(t); return [A[0] + D[0] * t * L + N[0] * s * w, 1.45 - 0.62 * v(t) + (0.04 + 0.14 * v(t)) * s * s, A[1] + D[1] * t * L + N[1] * s * w]; };
  for (let i = 0; i < 16; i++) {
    const ta = 0.12 + 0.0475 * i, tb = ta + 0.0475, q = [P(ta, -0.75), P(ta, 0.75), P(tb, -0.75), P(tb, 0.75)];
    const lo = Math.min(P(ta, 0)[1], P(tb, 0)[1]), hi = Math.max(P(ta, 0)[1], P(tb, 0)[1]);
    K.solid([Math.min(...q.map((p) => p[0])), lo - 0.02, Math.min(...q.map((p) => p[2]))], [Math.max(...q.map((p) => p[0])), hi + 0.03, Math.max(...q.map((p) => p[2]))], 'low');
  }
  }
  if (!K.view) return;
  if (K.model('cove_hammock_w', 0, 0, 0, HAMMOCK)) return;
  const a = new THREE.Vector3(17.1, 1.6, 17.55), b = new THREE.Vector3(20.5, 1.6, 16.45);
  const mid = a.clone().lerp(b, 0.5).setY(0.85);
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  K.geo('sail', colored(new THREE.TubeGeometry(curve, 16, 0.32, 6).scale(1, 0.35, 1).translate(0, 0.55, 0), 0xd8c8a0));
  const bone = 0xf0ead8;
  const dir = b.clone().sub(a).normalize();
  const P = (t, dy) => a.clone().lerp(b, t).setY(1.2 - Math.sin(t * Math.PI) * 0.62 + dy);
  K.geo('paint', colored(at(new THREE.SphereGeometry(0.14, 10, 8), ...P(0.25, 0.22).toArray()), bone));
  K.geo('paint', colored(new THREE.CylinderGeometry(0.06, 0.06, 0.9, 6).rotateZ(Math.PI / 2).rotateY(-Math.atan2(dir.z, dir.x)).translate(...P(0.45, 0.12).toArray()), bone));
  for (const t of [0.62, 0.72]) K.geo('paint', colored(new THREE.CylinderGeometry(0.035, 0.035, 0.8, 5).rotateZ(Math.PI / 2).rotateY(-Math.atan2(dir.z, dir.x)).translate(...P(t, 0.16).toArray()), bone));
  K.geo('cloth', colored(new THREE.ConeGeometry(0.3, 0.2, 3).scale(1.4, 1, 0.8).translate(...P(0.22, 0.42).toArray()), 0x1a1a1a));
}

function xMarks(K) {
  if (!K.view || K.team !== 1) return;
  for (const r of [0.6, -0.6]) K.geo('mud', colored(new THREE.PlaneGeometry(1.6, 0.18).rotateX(-Math.PI / 2).rotateY(r).translate(13.5, 0.012, 7.5), 0x8a6a4a));
  K.geo('wood', colored(new THREE.CylinderGeometry(0.025, 0.025, 1.1, 5).rotateZ(0.25).translate(14.0, 0.6, 7.2), 0x6a4a2a));
  K.geo('metal', colored(new THREE.BoxGeometry(0.22, 0.28, 0.02).rotateZ(0.25).translate(13.88, 0.08, 7.2), 0x5a5a5a));
}

function layout(K) {
  for (const s of [1, -1]) {
    K.s = s;
    outcrop(K);
    wreckHalf(K);
    mast(K);
    palm(K, -12, 6.2, 0.6, 11);
    palm(K, 14.5, 11.5, 2.6, 12);
    palm(K, -21, 14.5, -0.4, 13);
    palm(K, 9.2, 4.2, -2.2, 14);
    hammock(K);
    rowboat(K, 9.0, 9.4, 12.4, 10.7);
    cannon(K, -9.4, 13.6);
    cannon(K, 3.6, 13.2);
    barrels(K, [[-16.2, 9.8], [-15.4, 10.5], [-16.3, 10.9], [12.6, 15.8]]);
    crates(K, 16.4, 14.6, 17.8, 16.0, 1.5);
    crates(K, -11.2, 1.6, -9.8, 3.0, 1.05);
    crates(K, 18.6, 7.4, 20.2, 8.8, 1.45);
    campfire(K, 6.0, 16.6);
    netPoles(K, -20.4, -16.4, 5.4);
    pier(K);
    rock(K, -24.0, 9.0, 1.4, 1.7, 21);
    rock(K, 22.0, 12.2, 1.0, 1.2, 22);
    rock(K, -6.8, 7.6, 0.8, 0.95, 23);
    rock(K, 15.4, 3.4, 0.9, 1.05, 24);
    rock(K, -26.5, 19.2, 1.6, 2.6, 25);
    xMarks(K);
    // the outer ring of the island
    palm(K, 27.5, 17.0, 2.0, 31);
    palm(K, -31.0, 9.0, -0.2, 32);
    palm(K, 33.0, -2.5, 2.9, 33);
    palm(K, -17.5, 24.0, 1.2, 34);
    rock(K, 29.0, 12.6, 1.3, 1.5, 41);
    rock(K, 31.0, -12.0, 1.5, 1.8, 42);
    rock(K, -15.0, 22.0, 1.1, 1.3, 43);
    rock(K, 17.5, 24.0, 1.6, 2.2, 44);
    rock(K, -34.0, -2.0, 1.2, 1.4, 45);
    dune(K, -27.0, 19.5, 2.3, 1.1, 51);
    dune(K, 30.0, -18.0, 2.4, 1.15, 52);
    dune(K, 23.0, -24.5, 2.2, 1.05, 53);
    shack(K, -25.6, 23.0, -22.2, 25.6);
    log(K, 21.0, 25.4, 19.6);
    log(K, -31.6, -27.4, -9.0);
    crates(K, 30.6, 1.6, 32.0, 3.0, 1.2);
    crates(K, 30.8, 3.2, 31.8, 4.2, 0.85);
    cannon(K, -30.0, 16.0);
    barrels(K, [[26.0, -20.6], [26.8, -21.2]]);
    rowboat(K, 27.8, 21.4, 31.2, 22.7);
  }
  K.s = 1;
}

// ------------------------------------------------------------------ arena
export function createCove() {
  const occ = new Occluders();
  occ.bounds = { minX: -HX, maxX: HX, minZ: -HZ, maxZ: HZ };
  occ.waterAt = coveWater;
  const K = new Kit(occ, false);
  layout(K);
  const spawns = [];
  const V = (x, z) => new THREE.Vector3(x, 0, z);
  for (const [x, z] of [[0, 26.3], [-2.6, 26.9], [2.6, 26.9], [-4.4, 25.9], [4.4, 25.9], [-3.0, 23.7], [3.2, 23.9], [-7.8, 21.4], [8.2, 21.4]]) {
    spawns.push({ team: 0, pos: V(x, z), yaw: 0 });
    spawns.push({ team: 1, pos: V(-x, -z), yaw: Math.PI });
  }
  spawns.forEach((s, i) => { s.index = i; });
  return { occluders: occ, shapes: [], spawns, field: { halfX: HX, halfZ: HZ, wallH: 0 }, waterAt: coveWater, ceiling: 16 };
}

// ------------------------------------------------------------------ view
const MATS = new WeakMap();
function coveMaterials() {
  if (MATS.has(coveMaterials)) return MATS.get(coveMaterials);
  const T = textures();
  const std = (o) => bakedMaterial(new THREE.MeshStandardMaterial(o));
  const m = {
    sand: std({ map: T.sand, vertexColors: true, roughness: 0.95 }),
    rock: std({ map: T.rock, vertexColors: true, roughness: 0.9 }),
    wood: std({ map: T.wood, vertexColors: true, roughness: 0.8 }),
    hull: std({ map: T.hull, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }),
    planks: std({ map: T.grain, vertexColors: true, roughness: 0.82 }),
    crate: std({ map: T.crate, vertexColors: true, roughness: 0.8 }),
    bark: std({ vertexColors: true, roughness: 0.9 }),
    frond: std({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }),
    sail: std({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }),
    cloth: std({ vertexColors: true, roughness: 0.9 }),
    metal: std({ vertexColors: true, roughness: 0.5, metalness: 0.4 }),
    gold: std({ vertexColors: true, roughness: 0.3, metalness: 0.7, emissive: 0x2a1a00 }),
    paint: std({ vertexColors: true, roughness: 0.5 }),
    mud: std({ vertexColors: true, roughness: 1 }),
    net: std({ map: T.net, vertexColors: true, roughness: 0.9, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide }),
    fire: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    glow: new THREE.MeshBasicMaterial({ map: T.flag, vertexColors: true, transparent: true, alphaTest: 0.3 }),
    buoy: new THREE.MeshStandardMaterial({ roughness: 0.4 }),
    sea: new THREE.MeshStandardMaterial({ map: T.waves, bumpMap: T.waves, bumpScale: 0.075, color: 0x319fa5, roughness: 0.19, metalness: 0.15, transparent: true, opacity: 0.88, depthWrite: false }),
    foam: new THREE.MeshBasicMaterial({ map: T.foam, transparent: true, depthWrite: false, opacity: 0.8 }),
    sky: new THREE.MeshBasicMaterial({ map: T.sky, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false }),
    flame: new THREE.MeshBasicMaterial({ map: T.flame, color: 0xffa040, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
    parrot: new THREE.MeshStandardMaterial({ color: 0xd8281a, roughness: 0.5 }),
    parrotWing: new THREE.MeshStandardMaterial({ color: 0x2a6ad8, roughness: 0.5 }),
    beak: new THREE.MeshStandardMaterial({ color: 0xf0d050, roughness: 0.5 }),
    crab: new THREE.MeshStandardMaterial({ color: 0xd8502a, roughness: 0.5 }),
    bottle: new THREE.MeshStandardMaterial({ color: 0x5a9a6a, roughness: 0.1, transparent: true, opacity: 0.7 }),
    ghost: new THREE.MeshBasicMaterial({ color: 0x8affc8, transparent: true, opacity: 0.0, fog: false, depthWrite: false, side: THREE.DoubleSide }),
  };
  MATS.set(coveMaterials, m);
  return m;
}

export function buildCoveView(arena) {
  const M = coveMaterials();
  const group = new THREE.Group();
  group.name = 'arena';
  const scratch = new Occluders();
  const K = new Kit(scratch, true);
  Object.assign(K, { lamps: [], flames: [], parrot: null, flagAt: null });
  layout(K);
  ground(K.b);
  const ao = boxAO(scratch.boxes);
  buildBuckets(group, K.b, M, { lamps: K.lamps, boxes: scratch.boxes, ao }, { cast: { sand: false, mud: false, fire: false, glow: false }, unlit: ['fire', 'glow'] });
  // the sea all around the island (a hole along the shore), a foam line on the shore, and the buoy
  // line that marks the end of the field
  const ring = (f, n = 160) => Array.from({ length: n }, (_, i) => shore((i / n) * Math.PI * 2, f));
  const seaShape = new THREE.Shape([[-260, -260], [260, -260], [260, 260], [-260, 260]].map(([x, y]) => new THREE.Vector2(x, y)));
  seaShape.holes.push(new THREE.Path(ring(0.97).reverse().map(([x, z]) => new THREE.Vector2(x, -z))));
  const sea = new THREE.Mesh(new THREE.ShapeGeometry(seaShape, 4).rotateX(-Math.PI / 2).translate(0, 0.06, 0), M.sea);
  { const p = sea.geometry.attributes.position, uv = []; for (let i = 0; i < p.count; i++) uv.push(p.getX(i) / 12, p.getZ(i) / 12); sea.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); }
  sea.name = 'sea'; sea.renderOrder = 2; group.add(sea);
  {
    const n = 200, pos = [], uv = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2, spray = 0.026 * Math.sin(a * 31) + 0.014 * Math.cos(a * 53);
      const [x0, z0] = shore(a, 0.91 + spray), [x1, z1] = shore(a, 1.045 + spray);
      pos.push(x0, 0.075, z0, x1, 0.075, z1); uv.push(0.15, i * 0.6, 0.85, i * 0.6);
      if (i < n) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const foam = new THREE.Mesh(g, M.foam); foam.name = 'foam'; foam.renderOrder = 3; group.add(foam);
    group.userData.foam = foam;
  }
  {
    // buoys every 4 m along the edge of the field, joined by a rope just above the water
    const pts = [];
    for (let x = -HX; x < HX; x += 4) pts.push([x, -HZ - 0.4]);
    for (let z = -HZ; z < HZ; z += 4) pts.push([HX + 0.4, z]);
    for (let x = HX; x > -HX; x -= 4) pts.push([x, HZ + 0.4]);
    for (let z = HZ; z > -HZ; z -= 4) pts.push([-HX - 0.4, z]);
    const buoy = new THREE.InstancedMesh(new THREE.SphereGeometry(0.28, 10, 8).scale(1, 0.8, 1), M.buoy, pts.length);
    const m = new THREE.Matrix4();
    pts.forEach(([x, z], i) => { m.makeTranslation(x, 0.12, z); buoy.setMatrixAt(i, m); buoy.setColorAt(i, new THREE.Color(i % 2 ? 0xf0f0f0 : 0xd83a2a)); });
    buoy.name = 'buoy'; group.add(buoy);
    const rope = new THREE.BufferGeometry().setFromPoints([...pts, pts[0]].map(([x, z]) => new THREE.Vector3(x, 0.2, z)));
    group.add(new THREE.Line(rope, new THREE.LineBasicMaterial({ color: 0xe8d8b0 })));
    group.userData.buoys = buoy;
  }
  const sky = skyDome(M.sky);
  group.add(sky);
  // campfire flames
  const flames = K.flames.map((p) => {
    const g = new THREE.Group();
    for (let i = 0; i < 3; i++) { const f = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.0).translate(0, 0.5, 0), M.flame); f.name = 'flame'; f.rotation.y = i * 1.05; g.add(f); }
    g.position.copy(p); group.add(g); return g;
  });
  // parrot on the crow's nest (ALPHA's mast) turns its head and bobs
  const parrot = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8).scale(1, 1.4, 1), M.parrot); body.position.y = 0.15;
  const head = new THREE.Group(); head.position.y = 0.33;
  head.add(new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), M.parrot));
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, 6).rotateX(-Math.PI / 2 - 0.5), M.beak); beak.position.set(0, -0.01, -0.08); head.add(beak);
  for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6).scale(0.35, 1.3, 0.9), M.parrotWing); w.position.set(s * 0.1, 0.14, 0.02); parrot.add(w); }
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.02), M.parrotWing); tail.position.set(0, 0.0, 0.1); tail.rotation.x = 0.5;
  parrot.add(body, head, tail);
  const firstParrot = K.parrot;
  if (firstParrot) parrot.position.copy(firstParrot);
  group.add(parrot);
  // crab
  const crab = new THREE.Group();
  crab.add(new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 6).scale(1.3, 0.5, 1), M.crab));
  for (const s of [-1, 1]) { const c = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 6).scale(1.4, 0.8, 1), M.crab); c.position.set(s * 0.17, 0.03, -0.12); crab.add(c); }
  crab.position.y = 0.05;
  group.add(crab);
  // bottle in the surf
  const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.28, 8).rotateZ(Math.PI / 2), M.bottle);
  group.add(bottle);
  // ghost ship far out at sea
  const ghost = new THREE.Group();
  const ghostModel = modelGroup('cove_ghost', () => M.ghost);
  if (ghostModel) { ghostModel.rotation.y = Math.PI; ghost.add(ghostModel); }   // bow ahead as it sails
  else ghost.add(new THREE.Mesh(new THREE.BoxGeometry(18, 4, 4).translate(0, 2, 0), M.ghost));
  if (!ghostModel) for (const [x, h] of [[-5, 16], [0, 20], [5, 15]]) {
    ghost.add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, h, 6).translate(x, h / 2 + 3, 0), M.ghost));
    ghost.add(new THREE.Mesh(new THREE.PlaneGeometry(7, h * 0.55).translate(x, h * 0.55 + 3, 0.4), M.ghost));
  }
  group.add(ghost);

  const update = (dt, t) => {
    if (M.sea.map) { M.sea.map.offset.x = t * 0.02; M.sea.map.offset.y = t * 0.012; }
    M.foam.opacity = 0.5 + 0.3 * Math.sin(t * 0.8);
    if (M.foam.map) M.foam.map.offset.x = Math.sin(t * 0.8) * 0.12;
    const bu = group.userData.buoys;
    if (bu) bu.position.y = Math.sin(t * 1.3) * 0.04;
    flames.forEach((g, i) => { g.scale.set(1, 0.85 + 0.25 * Math.sin(t * 9 + i) + 0.1 * Math.sin(t * 23), 1); g.rotation.y = t * 0.6; });
    head.rotation.y = Math.sin(t * 0.7) * 1.2 + (Math.sin(t * 0.13) > 0.8 ? 2.4 : 0);
    head.rotation.z = Math.sin(t * 2.1) * 0.15;
    parrot.position.y = (firstParrot ? firstParrot.y : 1) + Math.abs(Math.sin(t * 1.3)) * 0.03;
    // crab: sideways along the east waterline and back
    const u = (t * 0.05) % 2, k = u < 1 ? u : 2 - u;
    const [cx, cz] = shore(-0.5 + k, 0.9);
    crab.position.set(cx + Math.sin(t * 3) * 0.05, 0.05, cz);
    crab.rotation.y = Math.PI / 2 - (-0.5 + k);
    bottle.position.set(-(RX + 6) + Math.sin(t * 0.3) * 0.6, 0.1 + Math.sin(t * 1.4) * 0.04, 8 + Math.sin(t * 0.2) * 2);
    bottle.rotation.set(Math.sin(t * 1.1) * 0.3, t * 0.2, 0);
    // ghost ship: fades in and sails along the western horizon every three minutes
    const g = (t % 180) / 180, vis = g < 0.35 ? Math.sin((g / 0.35) * Math.PI) : 0;
    ghost.visible = vis > 0.01;
    M.ghost.opacity = vis * 0.35;
    ghost.position.set(-150, 0, -120 + (g / 0.35) * 240);
    ghost.rotation.y = Math.PI / 2;
  };
  const env = {
    background: 0xf0a070, fog: { color: 0xefac8b, near: 20, far: 132 }, exposure: 1.05,
    hemi: { sky: 0xa4c5ef, ground: 0xd2976a, intensity: 1.18 },
    sun: { color: 0xffb070, intensity: 3.4, dir: SUN_DIR, dist: 100, box: [-50, 50, 44, -44], near: 30, far: 200, bias: -0.0006, normalBias: 0.04, needsShadow: true, key: true },
    fill: { color: 0x8aa8ff, intensity: 0.4, pos: [30, 25, -20] },
    lamps: [],
    decalAmbient: 1,
  };
  group.userData = { ...group.userData, lampSpots: [], sky, field: arena.field, sunDir: SUN_DIR, env, paintable: [M.sand], update };
  return group;
}

// Dry sand, wet sand at the shore, the sea floor sloping away under the water, darker sand in the caves.
function ground(B) {
  const g = new THREE.PlaneGeometry(2 * HX + 40, 2 * HZ + 40, 2 * HX + 40, 2 * HZ + 40).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const f = islandF(p.getX(i), p.getZ(i));
    p.setY(i, -0.45 * Math.max(0, Math.min(1, (f - 0.9) / 0.45)) ** 1.5);
  }
  g.computeVertexNormals();
  worldUV(g, 4);
  B.push('sand', colored(g, (c, x, y, z) => {
    const f = islandF(x, z);
    c.setHex(SAND);
    c.lerp(new THREE.Color(0x9a7a52), Math.max(0, Math.min(1, (f - 0.8) / 0.17)));
    if (f > 1) c.lerp(new THREE.Color(0x6a7a6a), Math.min(1, (f - 1) * 2));
    if (Math.abs(z) > 24.9 && Math.abs(z) < 28.6 && Math.abs(x) < 6) c.lerp(new THREE.Color(0x8a7258), 0.6);
  }));
}

// ------------------------------------------------------------------ textures
function textures() {
  const T = {};
  const blob = (g, x, y, r, col) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
  T.sand = canvasTexture(512, 512, (g, w, h) => {
    const rnd = lcg(3);
    g.fillStyle = '#e8e0d0'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) { const v = 190 + rnd() * 60; g.fillStyle = `rgba(${v},${v - 12},${v - 35},0.5)`; g.fillRect(rnd() * w, rnd() * h, 1.5, 1.5); }
    g.strokeStyle = 'rgba(150,130,100,0.15)'; g.lineWidth = 3;
    for (let y = 0; y < h; y += 22) { g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x * 0.03 + y) * 5); g.stroke(); }
    for (let i = 0; i < 14; i++) { g.fillStyle = 'rgba(250,240,230,0.8)'; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 3, 2, rnd() * 3, 0, 7); g.fill(); }   // shells
  });
  T.rock = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(5);
    g.fillStyle = '#c8bcae'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) blob(g, rnd() * w, rnd() * h, 8 + rnd() * 34, `rgba(${rnd() < 0.2 ? '90,110,60' : '60,50,42'},${0.12 + rnd() * 0.18})`);
    g.strokeStyle = 'rgba(50,40,30,0.3)'; for (let i = 0; i < 20; i++) { g.beginPath(); g.moveTo(rnd() * w, rnd() * h); g.lineTo(rnd() * w, rnd() * h); g.stroke(); }
  });
  T.wood = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(7);
    g.fillStyle = '#c8a882'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(80,50,30,${0.05 + rnd() * 0.15})`; g.fillRect(0, y, w, 1); }
    for (let y = 0; y < h; y += 32) { g.fillStyle = 'rgba(40,24,14,0.5)'; g.fillRect(0, y, w, 2); }
  });
  T.grain = canvasTexture(256, 256, (g, w, h) => {   // weathered planking along u, no seams (the strakes are modelled)
    const rnd = lcg(13);
    g.fillStyle = '#a4825e'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y++) { g.fillStyle = `rgba(70,45,25,${0.04 + rnd() * 0.12})`; g.fillRect(0, y, w, 1); }
    for (let i = 0; i < 140; i++) { const y = rnd() * h, x = rnd() * w; g.fillStyle = `rgba(60,38,20,${0.2 + rnd() * 0.3})`; g.fillRect(x, y, 20 + rnd() * 60, 1); }
    for (let i = 0; i < 10; i++) { const x = rnd() * w, y = rnd() * h; g.strokeStyle = 'rgba(50,30,15,0.5)'; g.beginPath(); g.ellipse(x, y, 6, 2.5, 0, 0, 7); g.stroke(); }
    for (let i = 0; i < 26; i++) blob(g, rnd() * w, rnd() * h, 12 + rnd() * 30, rnd() < 0.5 ? 'rgba(70,100,70,0.22)' : 'rgba(230,220,200,0.16)');
  });
  T.hull = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(9);
    g.fillStyle = '#8a6a4a'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 21) { const v = 100 + rnd() * 50; g.fillStyle = `rgb(${v},${v * 0.75 | 0},${v * 0.5 | 0})`; g.fillRect(0, y, w, 19); g.fillStyle = 'rgba(30,20,10,0.6)'; g.fillRect(0, y + 19, w, 2); }
    for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(30,20,10,0.7)'; g.fillRect(rnd() * w, rnd() * h, 3, 3); }
    for (let i = 0; i < 20; i++) blob(g, rnd() * w, rnd() * h, 10 + rnd() * 25, 'rgba(60,90,60,0.25)');
  });
  T.crate = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#d8b888'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) { g.fillStyle = 'rgba(60,40,20,0.4)'; g.fillRect(0, y, w, 2); }
    g.strokeStyle = 'rgba(60,40,20,0.6)'; g.lineWidth = 12; g.strokeRect(6, 6, w - 12, h - 12);
    g.beginPath(); g.moveTo(10, 10); g.lineTo(w - 10, h - 10); g.stroke();
  });
  T.net = canvasTexture(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#c8b890'; g.lineWidth = 2;
    for (let i = -h; i < w + h; i += 12) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); g.beginPath(); g.moveTo(i, h); g.lineTo(i + h, 0); g.stroke(); }
  });
  T.flag = canvasTexture(128, 96, (g, w, h) => {
    g.fillStyle = '#141414'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f0ece0';
    g.beginPath(); g.arc(w / 2, h * 0.4, 18, 0, 7); g.fill();
    g.fillRect(w / 2 - 10, h * 0.52, 20, 10);
    g.fillStyle = '#141414'; g.beginPath(); g.arc(w / 2 - 7, h * 0.38, 5, 0, 7); g.arc(w / 2 + 7, h * 0.38, 5, 0, 7); g.fill();
    g.strokeStyle = '#f0ece0'; g.lineWidth = 6;
    g.beginPath(); g.moveTo(w * 0.25, h * 0.7); g.lineTo(w * 0.75, h * 0.92); g.moveTo(w * 0.75, h * 0.7); g.lineTo(w * 0.25, h * 0.92); g.stroke();
  }, { repeat: false });
  T.waves = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(13);
    g.fillStyle = '#bad6d9'; g.fillRect(0, 0, w, h);
    // Intersecting wave trains. Use matching heights at both ends of a tile.
    for (let i = 0; i < 62; i++) {
      const p = rnd() * 6.28, q = rnd() * 6.28;
      g.lineWidth = 1 + rnd() * 1.6;
      g.strokeStyle = i % 2 ? 'rgba(255,248,213,0.42)' : 'rgba(35,90,120,0.28)';
      for (const offset of [-h, 0, h]) {
        g.beginPath();
        for (let x = 0; x <= w; x += 2) {
          const a = x * Math.PI * 2 / w;
          g.lineTo(x, offset + i * h / 62 + Math.sin(a * 3 + p) * 3 + Math.sin(a * 8 + q) * 1.6);
        }
        g.stroke();
      }
    }
  });
  T.foam = canvasTexture(64, 256, (g, w, h) => {
    const rnd = lcg(17);
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) blob(g, w * 0.3 + rnd() * w * 0.4, rnd() * h, 4 + rnd() * 10, 'rgba(255,255,255,0.7)');
  });
  T.flame = canvasTexture(64, 128, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h * 0.8, 2, w / 2, h * 0.65, h * 0.6);
    gr.addColorStop(0, 'rgba(255,240,180,1)'); gr.addColorStop(0.4, 'rgba(255,140,40,0.8)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(w / 2, 0); g.quadraticCurveTo(w, h * 0.7, w / 2, h); g.quadraticCurveTo(0, h * 0.7, w / 2, 0); g.fill();
  }, { repeat: false });
  T.sky = canvasTexture(2048, 1024, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#2a3a78'); gr.addColorStop(0.28, '#8a7ab0'); gr.addColorStop(0.42, '#f08a5a'); gr.addColorStop(0.49, '#ffc070'); gr.addColorStop(0.5, '#3a6a8a'); gr.addColorStop(1, '#1a4a5a');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    cloudSky(g, w, h, SUN_DIR, { seed: 19, shade: [145, 85, 125], light: [255, 195, 139], cover: 0.49, stretch: 3.2, radius: 0.024 });
    // Small chains of distant volcanic islands beyond the buoys.
    for (const [u, span, height] of [[0.17, 0.10, 0.033], [0.29, 0.045, 0.019], [0.55, 0.09, 0.05], [0.76, 0.08, 0.026], [0.94, 0.04, 0.018]]) {
      const haze = g.createLinearGradient(0, h * 0.45, 0, h * 0.501);
      haze.addColorStop(0, '#735575'); haze.addColorStop(1, '#c58a80');
      g.fillStyle = haze;
      g.beginPath();
      for (let i = 0; i <= 160; i++) {
        const t = i / 160;
        const ridge = 0.73 + 0.19 * Math.cos(t * 19 + u * 15) + 0.09 * Math.sin(t * 33) + 0.03 * Math.cos(t * 78);
        g.lineTo(w * (u + (t - 0.5) * span), h * (0.5 - height * Math.sin(t * Math.PI) * ridge));
      }
      g.fill();
    }
  }, { repeat: false });
  return T;
}
