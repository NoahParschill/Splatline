// VERDANT RIFT: a ravine on an alien jungle planet at dusk (110 x 88 m, dark). A glowing stream
// winds along the floor of the ravine (east-west, shallow: it slows you down, paint splashes away).
// North and south of it lie the two research camps (a landed capsule, hab tents, crates); three
// lanes run from each camp to the ravine: a crystal canyon (left), a giant-mushroom grove (middle)
// and a fern hollow with a cave (right). Cliff bands line both banks, broken by five crossings: two
// flank fords, the left and right fords and the alien ruin in the middle (a flat step pyramid cut
// by two channels, with the stream running through the east-west one, ringed by monoliths).
// Two natural bridges (long rock spines at x = -22 / +22) hold a hidden tunnel under the ravine
// that is sealed at both ends by a sliding rock face (see SECRETS at the bottom of this file; the
// switches, passages and traps are built with the shared Secrets API in createAlien, the visible
// faces / bulbs / vents are registered with a SecretsView in buildAlienView).
// The sky holds two moons and a ringed planet; glowing plants, drifting spores, hopping critters
// and, now and then, a huge creature far away on the horizon.
// The sim is flat (the stream bed is only drawn lower); hitboxes sit inside the visible shapes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Occluders } from './Occluders.js';
import { Secrets } from './Secrets.js';
import { SecretsView } from './SecretsView.js';
import { boxAt, worldUV, canvasTexture, lcg, setColor } from './ViewKit.js';
import { bakedMaterial, bakeLight } from './BakedLight.js';
import { Kit, darken, lighten, at, colored, boxAO, buildBuckets, skyDome } from './MapKit.js';

export const HX = 55, HZ = 44;                   // half the field (the bounds)
const BAND_Z0 = 4.9, BAND_Z1 = 7.4, BAND_H = 3.6;   // the cliff bands on both banks of the ravine
const SPINE_X0 = -26.4, SPINE_X1 = -17.6, SPINE_Z = 17;   // the natural bridge (west one, authored)
const CH_X0 = -22.75, CH_X1 = -21.25;                      // the tunnel channel inside it (1.5 m wide)

const smooth = (a, b, t) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
// ------------------------------------------------------------------ the stream
// centre line and half width of the stream; both odd / even in x so that the map stays point-symmetric
export const streamC = (x) => 1.5 * Math.sin(x * 0.13) * smooth(8, 18, Math.abs(x));
export const streamW = (x) => 1.6 + 1.0 * smooth(8, 16, Math.abs(x));
// water depth (m) at a point: 0 on dry ground, up to 0.34 in the middle of the stream
export const alienWater = (x, z) => {
  const w = streamW(x), t = Math.abs(z - streamC(x));
  if (t >= w) return 0;
  return 0.34 * Math.sqrt(1 - (t / w) ** 2);
};
// ground height outside the field (hills round the rift; 0 inside)
export const terrain = (x, z) => {
  const out = Math.max(Math.abs(x) - HX - 1, Math.abs(z) - HZ - 1, 0);
  return out > 0 ? Math.min(out, 14) * 0.5 + Math.sin(x * 0.21) * Math.cos(z * 0.17) * Math.min(1, out / 6) * 1.4 : 0;
};

// ------------------------------------------------------------------ palette
const ROCK = 0x6e6492, ROCK_DARK = 0x524a72,   // light enough to read on the side away from the moon
 MOSS = 0x2f6a58, STONE = 0x6a7080;
const CYAN = 0x4ff0e0, MAGENTA = 0xe05cf0, LIME = 0xa8f060, AMBER = 0xffb050, VIOLET = 0x8a6cff;

function lamp(K, x, y, z, color, power, range) {
  if (!K.view) return;
  K.lamps.push({ pos: new THREE.Vector3(x * K.s, y, z * K.s), color, power, range, wrap: 0.5, los: false });
}
function halo(K, x, y, z, color, big = false) {
  if (!K.view) return;
  (big ? K.halosBig : K.halos).push([new THREE.Vector3(x * K.s, y, z * K.s), color]);
}
// facet-shaded colours from the normals (for crystals): base colour, brighter toward the tip
function facet(g, base, tip, h) {
  const f = g.index ? g.toNonIndexed() : g;
  f.computeVertexNormals();
  const n = f.attributes.normal, p = f.attributes.position, c0 = new THREE.Color(base), c1 = new THREE.Color(tip), c = new THREE.Color();
  const arr = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const l = 0.55 + 0.45 * Math.max(0, n.getX(i) * 0.4 + n.getY(i) * 0.6 + n.getZ(i) * 0.25);
    c.copy(c0).lerp(c1, Math.max(0, Math.min(1, p.getY(i) / h))).multiplyScalar(l);
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
  }
  f.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return f;
}

// ------------------------------------------------------------------ rock
// A block of rock: the hitbox, and around it a craggy shell that only bulges outward (amp scales it).
function rockBlock(K, min, max, seed, kind = 'tall', col = ROCK, amp = 1, moss = true) {
  K.solid(min, max, kind);
  if (!K.view) return;
  const c = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], h = [(max[0] - min[0]) / 2, (max[1] - min[1]) / 2, (max[2] - min[2]) / 2];
  const g = new THREE.BoxGeometry(h[0] * 2, h[1] * 2, h[2] * 2, Math.ceil(h[0] / 0.6), Math.ceil(h[1] / 0.6), Math.ceil(h[2] / 0.6)).translate(...c);
  const p = g.attributes.position, ph = [seed * 1.7, seed * 2.3, seed * 0.9];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let dx = ((x - c[0]) / h[0]) ** 7, dy = y <= min[1] + 1e-3 ? 0 : ((y - c[1]) / h[1]) ** 7, dz = ((z - c[2]) / h[2]) ** 7;
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l; dy /= l; dz /= l;
    const a = amp * (0.05 + 0.2 * (0.5 + 0.25 * Math.sin(x * 1.3 + y * 0.7 + ph[0]) + 0.15 * Math.sin(z * 2.1 - y * 1.9 + ph[1]) + 0.1 * Math.sin((x + z) * 3.7 + ph[2])));
    p.setXYZ(i, x + dx * a, y + dy * a, z + dz * a);
  }
  const f = g.toNonIndexed();
  f.computeVertexNormals();
  worldUV(f, 3);
  const top = max[1];
  K.geo('rock', colored(f, (cc, px, py, pz, ny) => {
    cc.setHex(darken(col, 0.06 + 0.1 * Math.sin(py * 2 + px * 0.7 + pz * 0.5)));
    if (py < 0.4) cc.lerp(new THREE.Color(0x2a3a44), 0.5);
    if (moss && ny > 0.6 && py > top - 0.5) cc.setHex(MOSS).multiplyScalar(0.8 + 0.3 * Math.sin(px * 1.9 + pz * 1.3));
    else if (moss && ny > 0.2 && py > 0.9 && Math.sin(px * 2.3 + pz * 1.7 + py * 0.4) > 0.55) cc.lerp(new THREE.Color(0x3a8a6a), 0.45);
  }));
}

// a boulder: a jittered dodecahedron, hitbox = stacked octagons inside it
function boulder(K, x, z, r, h, seed, col = ROCK) {
  const j = Math.min(0.3, 0.32 / (r * 1.08)), qmin = 0.97 - j / 2, a0 = r * 1.08 * (qmin + 0.04);
  for (const [f0, f1] of [[0, 0.34], [0.34, 0.68], [0.68, Math.min(0.94, 0.37 + 0.62 * qmin)]]) {
    const ym = h * (f0 + f1) / 2, e = Math.sqrt(Math.max(0, 1 - ((ym - 0.38 * h) / (0.62 * h)) ** 2));
    for (const [a, b] of [[0.92, 0.38], [0.38, 0.92]]) K.solid([x - a * a0 * e, f0 * h, z - b * a0 * e], [x + a * a0 * e, f1 * h, z + b * a0 * e], 'can');
  }
  if (!K.view) return;
  const rnd = lcg(seed);
  const g = new THREE.DodecahedronGeometry(1, 1);
  const p = g.attributes.position, key = (v) => `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`, off = new Map(), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = key(v); if (!off.has(k)) off.set(k, qmin + rnd() * j); const q = off.get(k); p.setXYZ(i, v.x * q, v.y * q, v.z * q); }
  g.scale(r * 1.08, h * 0.62, r * 1.08).translate(x, h * 0.38, z);
  g.computeVertexNormals();
  worldUV(g, 3);
  K.geo('rock', colored(g, (c, px, py, pz, ny) => c.setHex(ny > 0.6 && py > h * 0.55 ? MOSS : py < 0.25 ? 0x2a3a44 : darken(col, 0.04 + 0.1 * Math.sin(px * 2 + py * 3)))));
}

// ------------------------------------------------------------------ plants
// A crystal: hexagonal prism with a pointed tip, leaning a little; hitbox inside the prism.
function crystal(K, x, z, r, h, seed, col = CYAN, solid = true, lean = 0.1, light = true) {
  const rnd = lcg(seed);
  const lx = (rnd() - 0.5) * lean * 2, lz = (rnd() - 0.5) * lean * 2;
  if (solid) K.solid([x - r * 0.78, 0, z - r * 0.78], [x + r * 0.78, h * 0.86, z + r * 0.78], h * 0.86 < 1.1 ? 'low' : h * 0.86 < 2 ? 'medium' : 'tall');
  if (!K.view) return;
  const body = new THREE.CylinderGeometry(r * 0.9, r, h * 0.7, 6, 1).translate(0, h * 0.35, 0);
  const tip = new THREE.ConeGeometry(r * 0.9, h * 0.3, 6).translate(0, h * 0.85, 0);
  const g = mergeGeometries([body, tip]).rotateX(lx).rotateZ(lz).rotateY(rnd() * 3).translate(x, 0, z);
  K.geo('crystal', facet(g, darken(col, 0.45), lighten(col, 0.25), h));
  if (light && rnd() < 0.5) lamp(K, x, h * 0.5, z, col, 2.4, 6.5);
}
// a cluster: one tall crystal and a few shorter ones round it
function crystals(K, x, z, h, seed, col = CYAN, solid = true) {
  const rnd = lcg(seed);
  crystal(K, x, z, 0.4 + h * 0.07, h, seed, col, solid);
  const n = 3 + Math.floor(rnd() * 2);
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.3 + i * 1.6, d = 0.7 + rnd() * 0.6, hh = h * (0.35 + rnd() * 0.35);
    crystal(K, x + Math.cos(a) * d, z + Math.sin(a) * d, 0.22 + hh * 0.06, hh, seed + i + 1, rnd() < 0.25 ? MAGENTA : col, solid, 0.25, false);
  }
  if (K.view) { lamp(K, x, h * 0.6, z, col, 3.2, 8); halo(K, x, h * 0.9, z, col, true); }
}

// a giant mushroom: the stem is solid, the cap hangs high above it
function mushroom(K, x, z, hs, rc, seed, col = MAGENTA, solid = true) {
  const rs = 0.4 + rc * 0.12;
  if (solid) K.disc(x, z, rs * 0.9, hs * 0.85, 'can');
  if (!K.view) return;
  const prof = [[rs * 1.7, 0], [rs * 1.15, 0.5], [rs * 0.95, hs * 0.45], [rs * 0.8, hs * 0.85], [rs * 1.0, hs]].map(([a, b]) => new THREE.Vector2(a, b));
  const stem = new THREE.LatheGeometry(prof, 8).translate(x, 0, z);
  worldUV(stem, 2);
  K.geo('stem', colored(stem, (c, px, py) => c.setHex(py < 0.6 ? 0x6a5a7a : lighten(0xc8b8d8, 0.1 * Math.sin(py * 1.7 + seed)))));
  const cap = new THREE.SphereGeometry(rc, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.45, 1).translate(x, hs, z);
  worldUV(cap, 3);
  const c0 = new THREE.Color(col), c1 = new THREE.Color(0x1a1040);
  K.geo('cap', colored(cap, (c, px, py) => { const k = Math.max(0, Math.min(1, (py - hs) / (rc * 0.45))); c.copy(c1).lerp(c0, 0.45 + 0.55 * k); }));
  // Pleated bioluminescent gills. Use the existing glow mesh for the entire underside.
  const gill = new THREE.RingGeometry(rs * 0.76, rc * 0.98, 56, 3).rotateX(Math.PI / 2);
  const p = gill.attributes.position, core = c0.clone().lerp(new THREE.Color(0xc4fff9), 0.5);
  for (let i = 0; i < p.count; i++) {
    const r = Math.floor(i / 57) / 3;
    p.setY(i, -0.02 - (1 - r) * 0.28 - ((i % 57) % 2) * Math.sin(r * Math.PI) * 0.11);
  }
  K.geo('glow', colored(gill.translate(x, hs, z), (c, px, py, pz, ny, i) => {
    const r = Math.floor(i / 57) / 3;
    c.copy(core).lerp(c0, r).multiplyScalar((i % 57) % 2 ? 0.27 : 0.78);
  }));
  const rnd = lcg(seed);
  for (let i = 0; i < 5; i++) {
    const a = rnd() * 6.3, d = rc * (0.25 + rnd() * 0.5), yy = hs + rc * 0.45 * Math.sqrt(Math.max(0, 1 - (d / rc) ** 2)) - 0.03;
    K.geo('glow', colored(new THREE.SphereGeometry(0.12 + rc * 0.04, 5, 4).scale(1, 0.4, 1).translate(x + Math.cos(a) * d, yy, z + Math.sin(a) * d), lighten(col, 0.5)));
  }
  lamp(K, x, hs - 0.3, z, col, 3.0, Math.min(10, 5 + rc));
  halo(K, x, hs + 0.2, z, col, true);
}
// a low dome mushroom you can take cover behind (stacked octagons inside the cap)
function dome(K, x, z, r, h, seed, col = VIOLET) {
  for (const [y0, y1] of [[0, 0.45], [0.45, 0.8]]) {
    const e = Math.sqrt(Math.max(0, 1 - ((y1 * h) / (h * 1.0)) ** 2 * 0.9)) * r * 0.9;
    for (const [a, b] of [[0.92, 0.38], [0.38, 0.92], [0.7, 0.7]]) K.solid([x - a * e, y0 * h, z - b * e], [x + a * e, y1 * h, z + b * e], 'can');
  }
  if (!K.view) return;
  const stem = new THREE.CylinderGeometry(r * 0.35, r * 0.5, h * 0.4, 8).translate(x, h * 0.2, z);
  K.geo('stem', colored(worldUV(stem, 2), 0xb8a8c8));
  const cap = new THREE.SphereGeometry(r, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, h / r * 0.9, 1).translate(x, h * 0.12, z);
  const c0 = new THREE.Color(col);
  K.geo('cap', colored(worldUV(cap, 3), (c, px, py) => c.copy(c0).multiplyScalar(0.55 + 0.6 * Math.min(1, py / h))));
  const rnd = lcg(seed);
  for (let i = 0; i < 4; i++) { const a = rnd() * 6.3, d = r * (0.2 + rnd() * 0.45); K.geo('glow', colored(new THREE.SphereGeometry(0.09, 5, 4).scale(1, 0.4, 1).translate(x + Math.cos(a) * d, h * 0.12 + h * 0.9 * Math.sqrt(Math.max(0, 1 - (d / r) ** 2)) - 0.02, z + Math.sin(a) * d), lighten(col, 0.55))); }
  if (seed % 2) lamp(K, x, h * 0.7, z, col, 1.6, 5);
}
// a spore bloom: a bulb on a short stem. The bulb is the switch of a spore cloud (see SECRETS).
// The bulb itself is its own small group so the SecretsView can shake it while the cloud is about
// to burst; with no trap id (a decorative bloom) it joins the normal buckets.
function sporeBloom(K, x, z, col = LIME, trapId = null) {
  K.disc(x, z, 0.32, 1.1, 'low');
  if (!K.view) return;
  K.geo('stem', colored(worldUV(new THREE.CylinderGeometry(0.2, 0.34, 1.2, 8).translate(x, 0.6, z), 2), 0x9a8aa8));
  if (trapId) K.sporeMeshes.push({ id: trapId, x: x * K.s, z: z * K.s, col });
  else {
    K.geo('cap', colored(new THREE.SphereGeometry(0.62, 10, 8).scale(1, 0.8, 1).translate(x, 1.5, z), (c, px, py) => c.setHex(col).multiplyScalar(0.55 + 0.5 * (py - 1) / 0.5)));
    for (let i = 0; i < 7; i++) { const a = i * 0.9; K.geo('glow', colored(new THREE.SphereGeometry(0.07, 5, 4).translate(x + Math.cos(a) * 0.55, 1.3 + (i % 3) * 0.2, z + Math.sin(a) * 0.55), lighten(col, 0.5))); }
  }
  lamp(K, x, 1.5, z, col, 2.0, 6);
  halo(K, x, 1.6, z, col, true);
}
// a fern clump: arching leaf cards (alpha texture); a tree fern has a trunk that is solid cover
function frond(len, wid, bend, tint0, tint1) {
  const g = new THREE.PlaneGeometry(len, wid, 6, 1).rotateX(-Math.PI / 2).translate(len / 2, 0, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / len;
    p.setY(i, len * bend * (1.4 * u - 1.05 * u * u));
    p.setZ(i, p.getZ(i) * (1 - u * 0.65));
  }
  g.computeVertexNormals();
  const c0 = new THREE.Color(tint0), c1 = new THREE.Color(tint1);
  return colored(g, (c, px) => c.copy(c0).lerp(c1, Math.min(1, px / len)));
}
function fern(K, x, z, s, seed, n = 7, tint = [0x1f5a48, 0x58d890]) {
  if (!K.view) return;
  const rnd = lcg(seed);
  for (let i = 0; i < n; i++) {
    const L = (1.2 + rnd() * 0.7) * s;
    const g = frond(L, 0.55 * s, 0.7 + rnd() * 0.4, tint[0], tint[1]).rotateY((i / n) * 6.28 + rnd() * 0.4).translate(x, 0.04, z);
    K.geo('fern', g);
  }
}
function treeFern(K, x, z, h, seed, solid = true) {
  if (solid) K.disc(x, z, 0.3, h * 0.85, 'can');
  if (!K.view) return;
  const trunk = new THREE.CylinderGeometry(0.2, 0.36, h, 7).translate(x, h / 2, z);
  K.geo('stem', colored(worldUV(trunk, 1.5), (c, px, py) => c.setHex(py % 0.5 < 0.08 ? 0x3a2a20 : 0x5a4636)));
  const rnd = lcg(seed);
  for (let i = 0; i < 9; i++) {
    const L = 2.0 + rnd() * 0.8;
    K.geo('fern', frond(L, 0.8, 0.55 + rnd() * 0.25, 0x1f5a48, 0x78f0a0).rotateY((i / 9) * 6.28 + rnd() * 0.3).translate(x, h - 0.05, z));
  }
  lamp(K, x, h, z, 0x58e0a0, 1.0, 5);
}
// glowing bulbs on thin stalks
function bulbs(K, x, z, col, n, seed, h = 0.7) {
  if (!K.view) return;
  const rnd = lcg(seed);
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.3, d = rnd() * 0.7, hh = h * (0.6 + rnd() * 0.9), lx = (rnd() - 0.5) * 0.5, lz = (rnd() - 0.5) * 0.5;
    const bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d;
    K.geo('leaf', colored(new THREE.CylinderGeometry(0.012, 0.02, hh, 4).translate(0, hh / 2, 0).rotateX(lz).rotateZ(lx).translate(bx, 0, bz), 0x2a6a4a));
    K.geo('glow', colored(new THREE.SphereGeometry(0.06 + rnd() * 0.05, 5, 4).translate(bx - Math.sin(lx) * hh, hh * Math.cos(lx) * Math.cos(lz), bz + Math.sin(lz) * hh), rnd() < 0.2 ? MAGENTA : col));
  }
  lamp(K, x, 0.6, z, col, 1.4, 5);
  halo(K, x, 0.55, z, col);
}
// small glowing mushrooms on the ground
function shrooms(K, x, z, col, n, seed, r = 0.7) {
  if (!K.view) return;
  const rnd = lcg(seed);
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.3, d = rnd() * r, hh = 0.1 + rnd() * 0.16, rr = 0.07 + rnd() * 0.07, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    K.geo('leaf', colored(new THREE.CylinderGeometry(0.015, 0.02, hh, 4).translate(px, hh / 2, pz), 0xb0a0c0));
    K.geo('glow', colored(new THREE.SphereGeometry(rr, 6, 4, 0, 6.3, 0, 1.6).scale(1, 0.6, 1).translate(px, hh, pz), rnd() < 0.3 ? MAGENTA : col));
  }
  halo(K, x, 0.2, z, col);
}
// a fallen alien trunk (low cover along x or z)
function trunk(K, x0, z0, x1, z1, r = 0.5, seed = 1) {
  const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, L = Math.hypot(x1 - x0, z1 - z0);
  const hx = alongX ? L / 2 : r, hz = alongX ? r : L / 2;
  K.solid([cx - hx, 0, cz - hz], [cx + hx, r * 1.05, cz + hz], 'low');
  K.solid([cx - (alongX ? hx : r * 0.5), r * 1.05, cz - (alongX ? r * 0.5 : hz)], [cx + (alongX ? hx : r * 0.5), r * 1.75, cz + (alongX ? r * 0.5 : hz)], 'medium');
  if (!K.view) return;
  const g = new THREE.CylinderGeometry(r, r * 1.08, L, 9, 1).rotateX(Math.PI / 2 * 0).translate(0, 0, 0);
  if (alongX) g.rotateZ(Math.PI / 2);
  else g.rotateX(Math.PI / 2);
  g.translate(cx, r, cz);
  K.geo('stem', colored(worldUV(g, 1.5), (c, px, py, pz, ny) => c.setHex(ny > 0.5 ? 0x3a6a58 : 0x5a4a6a).multiplyScalar(0.85 + 0.2 * Math.sin(px * 3 + pz * 3 + seed))));
  K.geo('glow', colored(new THREE.CircleGeometry(r * 0.9, 9).rotateY(alongX ? -Math.PI / 2 : Math.PI).translate(alongX ? x0 - 0.02 : cx, r, alongX ? cz : z0 - 0.02), darken(AMBER, 0.5)));
  shrooms(K, cx, cz, 0xff8aff, 6, seed, L * 0.3);
}

// ------------------------------------------------------------------ the camp
function capsule(K, x, z, sc = 1, seed = 1) {
  K.disc(x, z, 2.5 * sc, 5.0 * sc, 'tall');
  if (!K.view) return;
  const R = [[0, 0.3], [2.6, 0.3], [3.0, 1.1], [3.15, 2.6], [2.9, 4.2], [2.0, 5.3], [0.8, 5.9], [0, 6.05]].map(([a, b]) => new THREE.Vector2(a * sc, b * sc));
  const hull = new THREE.LatheGeometry(R, 20).translate(x, 0.9 * sc, z);
  worldUV(hull, 2.5);
  K.geo('hull', colored(hull, (c, px, py) => c.setHex(py < 2.1 * sc ? 0xc8ccd4 : py < 2.4 * sc ? 0xe07a2a : 0xe4e8ee)));
  for (let i = 0; i < 4; i++) {   // landing legs
    const a = i * Math.PI / 2 + 0.78;
    K.geo('metal', colored(new THREE.CylinderGeometry(0.1 * sc, 0.16 * sc, 2.4 * sc, 6).rotateZ(0.5).rotateY(-a).translate(x + Math.cos(a) * 3.1 * sc, 0.55 * sc, z + Math.sin(a) * 3.1 * sc), 0x6a7078));
    K.geo('metal', colored(new THREE.CylinderGeometry(0.42 * sc, 0.5 * sc, 0.12, 8).translate(x + Math.cos(a) * 3.9 * sc, 0.06, z + Math.sin(a) * 3.9 * sc), 0x50555e));
  }
  // porthole band and hatch on the side that faces the arena (-z)
  K.geo('glow', colored(new THREE.CylinderGeometry(3.19 * sc, 3.19 * sc, 0.45 * sc, 20, 1, true, Math.PI * 0.62, Math.PI * 0.76).translate(x, 4.0 * sc, z), 0xaaf4ff));
  K.geo('metal', colored(boxAt([x - 0.65 * sc, 1.0 * sc, z - 3.18 * sc], [x + 0.65 * sc, 2.9 * sc, z - 2.95 * sc]), 0x30343c));
  K.geo('glow', colored(boxAt([x - 0.5 * sc, 1.2 * sc, z - 3.2 * sc], [x + 0.5 * sc, 2.7 * sc, z - 3.16 * sc]), 0xffe8c0));
  K.geo('glow', colored(new THREE.TorusGeometry(3.4 * sc, 0.06, 4, 28).rotateX(Math.PI / 2).translate(x, 0.05, z), 0x58f0ff));   // beacon ring on the ground
  K.geo('metal', colored(new THREE.CylinderGeometry(0.04, 0.05, 2.0, 5).translate(x + 0.6, 7.0 * sc, z), 0x8a9098));   // antenna
  K.geo('glow', colored(new THREE.SphereGeometry(0.12, 6, 4).translate(x + 0.6, 7.0 * sc + 1.0, z), 0xff3a3a));
  lamp(K, x, 1.8 * sc, z - 4.2 * sc, 0xffe4b8, 6, 12);
  lamp(K, x, 4.5 * sc, z - 3.6 * sc, 0xaaf0ff, 3, 9);
  halo(K, x, 4.0 * sc, z - 3.3 * sc, 0xaaf0ff, true);
}
// a dome tent module (half cylinder along x or z) with a lit door; hitboxes: two stacked boxes inside the dome
function hab(K, cx, cz, len, wid, alongX = true, col = 0xe8e4dc, stripe = 0xe07a2a) {
  const r = wid / 2, H = r * 0.8;
  const layers = [[0, 0.55 * H], [0.55 * H, 0.9 * H]];
  for (const [y0, y1] of layers) {
    const hw = r * Math.sqrt(1 - (y1 / H) ** 2) * 0.97;
    const a = alongX ? [len / 2, hw] : [hw, len / 2];
    K.solid([cx - a[0], y0, cz - a[1]], [cx + a[0], y1, cz + a[1]], y1 > 1.1 ? 'medium' : 'low');
  }
  if (!K.view) return;
  const g = new THREE.CylinderGeometry(r, r, len, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).scale(1, H / r, 1);   // arch along x
  if (!alongX) g.rotateY(Math.PI / 2);
  g.translate(cx, 0, cz);
  K.geo('tent', colored(worldUV(g, 2.2), (c, px, py, pz) => c.setHex(Math.floor((alongX ? px : pz) / 1.1) % 2 ? col : stripe)));
  for (const e of [-1, 1]) {   // end caps
    const cap = new THREE.CircleGeometry(r, 14, 0, Math.PI).scale(1, H / r, 1);
    if (alongX) cap.rotateY(e * Math.PI / 2); else if (e < 0) cap.rotateY(Math.PI);
    cap.translate(cx + (alongX ? e * len / 2 : 0), 0, cz + (alongX ? 0 : e * len / 2));
    K.geo('tent', colored(cap, darken(col, 0.15)));
  }
  // a lit door in the end that faces the arena (-x / -z)
  const door = new THREE.PlaneGeometry(1.0, 1.3).translate(0, 0.65, 0);
  if (alongX) door.rotateY(-Math.PI / 2); else door.rotateY(Math.PI);
  K.geo('glow', colored(door.translate(cx - (alongX ? len / 2 + 0.03 : 0), 0.02, cz - (alongX ? 0 : len / 2 + 0.03)), 0xffe0a8));
  lamp(K, cx - (alongX ? len / 2 + 0.8 : 0), 1.1, cz - (alongX ? 0 : len / 2 + 0.8), 0xffd8a0, 2.2, 7);
}
function crates(K, x0, z0, x1, z1, h, col = 0x3a8a8a, seed = 1) {
  K.solid([x0, 0, z0], [x1, h, z1]);
  if (!K.view) return;
  if (K.model('detail_fieldcase', (x0 + x1) / 2, 0, (z0 + z1) / 2, {
    panel: ['crate', col, 1.2], frame: ['metal', 0x364856], metal: ['metal', 0xc2bbb0],
    signal: ['glow', seed % 2 ? 0xff9a3a : 0x7aff9a],
  }, 0, [x1 - x0, h, z1 - z0])) return;
  const g = boxAt([x0, 0, z0], [x1, h, z1], 1);
  worldUV(g, 1.2);
  K.geo('crate', setColor(g, (c, px, py, pz, ny) => c.setHex(ny > 0.5 ? lighten(col, 0.15) : col).multiplyScalar(0.9 + 0.12 * Math.sin(px * 5 + pz * 4 + seed))));
  K.geo('glow', colored(boxAt([x0 - 0.01, h * 0.6, z0 - 0.01], [x0 + 0.1, h * 0.7, z0 + 0.1]), seed % 2 ? 0xff9a3a : 0x7aff9a));   // a status light
}
function solar(K, x, z, ry = 0) {
  K.solid([x - 0.06, 0, z - 0.06], [x + 0.06, 1.2, z + 0.06], 'low');
  if (!K.view) return;
  const panel = new THREE.BoxGeometry(2.4, 0.06, 1.3).rotateX(-0.5).rotateY(ry).translate(x, 1.4, z);
  K.geo('metal', colored(worldUV(panel, 1), 0x1a2a5a));
  K.geo('metal', colored(at(new THREE.CylinderGeometry(0.05, 0.05, 1.3, 5), x, 0.65, z), 0x8a9098));
}
function mast(K, x, z, col = 0xff5a3a) {
  K.solid([x - 0.1, 0, z - 0.1], [x + 0.1, 3.4, z + 0.1], 'can');
  if (!K.view) return;
  K.geo('metal', colored(at(new THREE.CylinderGeometry(0.05, 0.09, 6, 6), x, 3, z), 0x7a8088));
  K.geo('glow', colored(at(new THREE.SphereGeometry(0.14, 6, 4), x, 6.05, z), col));
  lamp(K, x, 5.4, z, col, 1.6, 9);
  halo(K, x, 6.05, z, col);
}

// ------------------------------------------------------------------ the ruin
function monolith(K, x, z, w, h, seed) {
  const q = w * 0.34;
  K.solid([x - q, 0, z - q], [x + q, h, z + q], 'tall');
  if (!K.view) return;
  const g = boxAt([x - w / 2, 0, z - w / 2], [x + w / 2, h, z + w / 2], 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = 1 - 0.32 * (p.getY(i) / h); p.setX(i, x + (p.getX(i) - x) * k); p.setZ(i, z + (p.getZ(i) - z) * k); }
  g.computeVertexNormals();
  worldUV(g, 3.5, 6);
  K.geo('ruin', colored(g, (c, px, py) => c.setHex(0x8a90a8).multiplyScalar(0.7 + 0.35 * (py / h) + 0.05 * Math.sin(seed + py * 3))));
  K.geo('glow', colored(new THREE.ConeGeometry(w * 0.3, h * 0.12, 4).rotateY(Math.PI / 4).translate(x, h + h * 0.04, z), seed % 2 ? CYAN : MAGENTA));
  lamp(K, x, h * 0.6, z, seed % 2 ? CYAN : MAGENTA, 2.2, 8);
  halo(K, x, h + 0.3, z, seed % 2 ? CYAN : MAGENTA, true);
}
function ruinBox(K, min, max, col = 0x8a90a8, kind) {
  return K.box(min, max, 'ruin', col, { uv: 3.5, kind });
}
// glowing trim along an edge
function trim(K, x0, y, z0, x1, z1, col = CYAN) {
  if (!K.view) return;
  K.geo('glow', colored(boxAt([Math.min(x0, x1) - 0.03, y, Math.min(z0, z1) - 0.03], [Math.max(x0, x1) + 0.03, y + 0.06, Math.max(z0, z1) + 0.03]), col));
}
// the step pyramid: four quadrant blocks of three tiers around two crossing channels
function pyramid(K) {
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const R = (x0, x1, z0, z1, y0, y1, col) => ruinBox(K, [Math.min(sx * x0, sx * x1), y0, Math.min(sz * z0, sz * z1)], [Math.max(sx * x0, sx * x1), y1, Math.max(sz * z0, sz * z1)], col);
    R(1.6, 9, 1.6, 7.5, 0, 1.3, 0x7a8098);
    R(1.6, 6.4, 1.6, 5.0, 1.3, 2.6, 0x8a90a8);
    R(1.6, 3.8, 1.6, 3.4, 2.6, 3.9, 0x9aa0b8);
    if (!K.view) continue;
    for (const [y, x1, z1] of [[1.3, 9, 7.5], [2.6, 6.4, 5.0], [3.9, 3.8, 3.4]]) {   // glowing step edges
      trim(K, sx * 1.6, y + 0.01, sz * z1, sx * x1, z1 * sz, y > 3 ? MAGENTA : CYAN);
      trim(K, sx * x1, y + 0.01, sz * 1.6, sx * x1, sz * z1, y > 3 ? MAGENTA : CYAN);
    }
    lamp(K, sx * 4, 4.4, sz * 2.6, CYAN, 3.0, 9);
  }
  // gates: two stubby pillars and a lintel over each end of the two channels (the lintel is above jump height)
  for (const [gx, gz, alongX] of [[-10.3, 0, true], [10.3, 0, true], [0, -8.7, false], [0, 8.7, false]]) {
    const hx = alongX ? 0.6 : 0.5, hz = alongX ? 0.5 : 0.6;
    for (const sg of [-1, 1]) {
      const px = alongX ? gx : sg * 2.1, pz = alongX ? sg * 2.1 : gz;
      ruinBox(K, [px - hx, 0, pz - hz], [px + hx, 3.0, pz + hz], 0x9aa0b8);
    }
    ruinBox(K, [gx - (alongX ? 0.6 : 2.6), 3.0, gz - (alongX ? 2.6 : 0.6)], [gx + (alongX ? 0.6 : 2.6), 3.8, gz + (alongX ? 2.6 : 0.6)], 0x9aa0b8, 'roof');
  }
  // the altar in the middle of the plaza (in the stream): a pedestal with a floating orb
  ruinBox(K, [-0.55, 0, -0.55], [0.55, 0.9, 0.55], 0x9aa0b8);
  if (K.view) {
    K.geo('glow', colored(new THREE.IcosahedronGeometry(0.34, 1).translate(0, 1.7, 0), 0xe8ffff));
    K.geo('glow', colored(new THREE.TorusGeometry(0.55, 0.03, 4, 18).rotateX(Math.PI / 2 - 0.4).translate(0, 1.7, 0), MAGENTA));
    K.geo('glow', colored(new THREE.TorusGeometry(0.62, 0.03, 4, 18).rotateX(Math.PI / 2 + 0.5).rotateY(0.7).translate(0, 1.7, 0), CYAN));
    lamp(K, 0, 1.7, 0, 0xc8f8ff, 4, 11);
    halo(K, 0, 1.7, 0, 0xc8f8ff, true);
  }
}

// ------------------------------------------------------------------ the cave
// A pocket in the rock open to the south (-z): back wall, side walls and a roof above head height.
function cave(K, x0, x1, zFront, zBack, seed, col = CYAN) {
  rockBlock(K, [x0 - 1.8, 0, zBack], [x1 + 1.8, 4.6, zBack + 1.6], seed, 'tall', ROCK_DARK);
  rockBlock(K, [x0 - 1.8, 0, zFront], [x0, 4.6, zBack], seed + 1);
  rockBlock(K, [x1, 0, zFront], [x1 + 1.8, 4.6, zBack], seed + 2);
  rockBlock(K, [x0, 2.9, zFront], [x1, 4.6, zBack], seed + 3, 'roof', ROCK_DARK);
  if (!K.view) return;
  const cx = (x0 + x1) / 2, cz = (zFront + zBack) / 2;
  crystals(K, x0 + 0.7, zBack - 0.3, 1.6, seed + 4, col, false);
  crystals(K, x1 - 0.7, zBack - 0.3, 1.2, seed + 5, MAGENTA, false);
  bulbs(K, cx, cz, LIME, 5, seed + 6);
  lamp(K, cx, 2.3, cz, col, 3.0, 9);
}

// ------------------------------------------------------------------ layout (north half; K.s mirrors)
function layout(K) {
  for (const s of [1, -1]) {
    K.s = s;
    edges(K);
    ravine(K);
    camp(K);
    leftLane(K);
    middleLane(K);
    rightLane(K);
    outside(K);
  }
  K.s = 1;
  pyramid(K);                    // in the middle: point-symmetric by itself
  monoliths(K);
}

function edges(K) {
  rockBlock(K, [-HX, 0, 42.6], [HX, 6.5, HZ], 11, 'tall', ROCK_DARK);
  rockBlock(K, [53.4, 0, 0], [HX, 6.5, 42.6], 12, 'tall', ROCK_DARK);
  rockBlock(K, [-HX, 0, 0], [-53.4, 6.5, 42.6], 13, 'tall', ROCK_DARK);
}

// the cliff bands on the north bank, the natural bridge with its tunnel, the boulders in the ravine
function ravine(K) {
  const bands = [[-46, -40], [-31, SPINE_X0], [SPINE_X1, -14], [14, 17.6], [26.4, 31], [40, 46]];
  bands.forEach(([a, b], i) => rockBlock(K, [a, 0, BAND_Z0], [b, BAND_H, BAND_Z1], 20 + i, 'tall', ROCK));
  // the natural bridge: two rock walls with the tunnel channel between them, a roof over the channel
  rockBlock(K, [SPINE_X0, 0, -SPINE_Z], [CH_X0, 4.2, SPINE_Z], 31, 'tall', ROCK, 0.25);
  rockBlock(K, [CH_X1, 0, -SPINE_Z], [SPINE_X1, 4.2, SPINE_Z], 32, 'tall', ROCK, 0.25);
  rockBlock(K, [CH_X0, 2.9, -SPINE_Z], [CH_X1, 4.2, SPINE_Z], 33, 'roof', ROCK_DARK, 0.1);
  // the two rock faces that seal the tunnel: their collision boxes come from the Secrets passages
  // (createAlien); here they are only the sliding meshes of the view
  for (const [end, zA, zB] of [['n', SPINE_Z - 1.1, SPINE_Z], ['s', -SPINE_Z, -SPINE_Z + 1.1]]) {
    if (K.view) K.secretFaces.push({ id: doorId(K, end), geo: secretFace(K, zA, zB, end) });
  }
  if (K.view) {
    // glowing glyph strips and lamps inside the tunnel, crystals and trim on the roof of the bridge
    for (const z of [-12, -6, 0, 6, 12]) { lamp(K, (CH_X0 + CH_X1) / 2, 2.2, z, 0x58f0d0, 1.6, 5.5); K.geo('glow', colored(boxAt([CH_X0 + 0.005, 1.3, z - 0.3], [CH_X0 + 0.04, 1.4, z + 0.3]), 0x58f0d0)); }
    crystals(K, -22, 12, 1.4, 41, CYAN, false); crystals(K, -24, -9, 1.0, 42, MAGENTA, false);
    // the culvert: a dark arch where the stream runs under the bridge
    K.geo('glow', colored(new THREE.CircleGeometry(1.0, 10, 0, Math.PI).rotateY(0).translate(SPINE_X0 - 0.3, 0.05, streamC(SPINE_X0)).rotateY(Math.PI / 2 * 0), 0x050810));
  }
  // switches: crystals set into the end faces of the bridge (hit them with paint, see SECRETS)
  crystal(K, -24.6, SPINE_Z + 0.22, 0.28, 1.4, 51, 0x66fff0, false, 0.05, true);
  crystal(K, -19.4, -SPINE_Z - 0.22, 0.28, 1.4, 52, 0xff7af0, false, 0.05, true);
  // boulders and logs on the ravine floor (they break the 100 m line of sight along the stream)
  boulder(K, -43.5, 2.4, 1.4, 1.5, 61);
  boulder(K, -29.2, 3.3, 1.1, 1.2, 62);
  boulder(K, -35.5, 3.4, 0.8, 0.9, 63);
  boulder(K, 29.0, -2.4, 1.2, 1.4, 64);
  boulder(K, 44.5, 1.8, 1.2, 1.3, 65);
  boulder(K, -50.5, -1.0, 1.1, 1.2, 66);
  trunk(K, 33.0, 3.9, 37.5, 3.9, 0.45, 5);
  trunk(K, -49.5, 3.6, -46.6, 3.6, 0.4, 6);
  boulder(K, -15.5, 1.6, 0.9, 1.0, 67);
  boulder(K, 15.8, -1.4, 0.9, 1.0, 68);
  // glowing plants along the banks
  bulbs(K, -33, 4.2, CYAN, 6, 71); bulbs(K, 36, 4.4, MAGENTA, 6, 72); bulbs(K, -47.5, 4.0, LIME, 5, 73);
  bulbs(K, 17.5, 4.1, CYAN, 5, 74); bulbs(K, -13, 4.1, MAGENTA, 5, 75); bulbs(K, 47.5, 3.8, CYAN, 5, 76);
  shrooms(K, -38, 3.8, CYAN, 9, 77); shrooms(K, 40, 3.6, 0xff8aff, 9, 78); shrooms(K, 8, 4.4, CYAN, 8, 79);
  fern(K, -40.5, 4.5, 1.1, 81); fern(K, 31.5, 4.5, 1.1, 82); fern(K, -10, 4.4, 1.0, 83); fern(K, 48.5, 4.2, 1.0, 84);
  // the geyser vent beside the east ford and its valve crystal on the band (see SECRETS)
  if (K.view) {
    K.ventMeshes.push({ id: K.s > 0 ? 'geyser_a' : 'geyser_b', x: 29.0 * K.s, z: 2.4 * K.s });
    K.vents.push(new THREE.Vector3(29.0 * K.s, 0.25, 2.4 * K.s));
  }
  crystal(K, 28.7, 4.65, 0.2, 1.0, 53, 0xffe070, false, 0.04, true);
}
// physical id of one end of the tunnel: authored north end of the east-side (mirrored) tunnel is its south end
function doorId(K, end) {
  const w = K.s > 0;
  const e = w ? end : end === 'n' ? 's' : 'n';
  return `tunnel_${w ? 'w' : 'e'}_${e}`;
}
// the rock face that closes one end of the tunnel: a slab with moss and a glowing glyph, its own mesh (secret_<id>)
function secretFace(K, zA, zB, end) {
  const w = CH_X1 - CH_X0, h = 2.9, d = zB - zA, cx = (CH_X0 + CH_X1) / 2, cz = (zA + zB) / 2;
  const g = new THREE.BoxGeometry(w - 0.02, h, d - 0.02, 3, 6, 2).translate(cx, h / 2, cz);
  const p = g.attributes.position, out = end === 'n' ? 1 : -1;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i), edge = (z - cz) * out > d * 0.4;
    if (edge) p.setZ(i, z + out * (0.06 + 0.08 * Math.sin(p.getX(i) * 9 + p.getY(i) * 7)));
  }
  const f = g.toNonIndexed();
  f.computeVertexNormals();
  worldUV(f, 2);
  colored(f, (c, px, py, pz, ny) => c.setHex(py < 0.3 ? 0x2a3a44 : darken(ROCK, 0.1 + 0.1 * Math.sin(py * 3 + px * 5))).lerp(new THREE.Color(0x58f0d0), Math.abs(pz - (cz + out * d * 0.5)) < 0.12 && Math.abs(px - cx) < 0.45 && py > 0.9 && py < 2.0 ? 0.55 : 0));
  if (K.s < 0) f.rotateY(Math.PI);
  return f;
}

function camp(K) {
  capsule(K, 0, 39.5, 1.0, 1);
  capsule(K, -23, 38.5, 0.62, 2);
  capsule(K, 23, 38.5, 0.62, 3);
  hab(K, -9.5, 37.0, 5.2, 3.6, true, 0xe8e4dc, 0x2fb8b0);
  hab(K, 9.5, 37.0, 5.2, 3.6, true, 0xe8e4dc, 0x2fb8b0);
  hab(K, -15.5, 33.5, 4.4, 3.2, false, 0xe8e4dc, 0xe07a2a);
  hab(K, 15.5, 33.5, 4.4, 3.2, false, 0xe8e4dc, 0xe07a2a);
  hab(K, -31, 37.5, 5.0, 3.4, true, 0xd8d4cc, 0xe07a2a);
  hab(K, 31, 37.5, 5.0, 3.4, true, 0xd8d4cc, 0xe07a2a);
  crates(K, -4.2, 33.4, -2.8, 34.8, 1.2, 0x3a8a8a, 1);
  crates(K, 2.8, 33.4, 4.4, 34.8, 1.2, 0xc8702a, 2);
  crates(K, -13.4, 39.6, -11.6, 41.0, 1.1, 0xc8702a, 3);
  crates(K, 11.8, 39.6, 13.4, 41.0, 1.2, 0x3a8a8a, 4);
  crates(K, -20.4, 32.6, -18.8, 34.2, 1.3, 0x3a8a8a, 5);
  crates(K, 18.8, 32.6, 20.4, 34.2, 1.0, 0xc8702a, 6);
  crates(K, -28.2, 33.0, -26.6, 34.6, 1.2, 0xc8702a, 7);
  crates(K, 26.6, 33.0, 28.2, 34.6, 1.3, 0x3a8a8a, 8);
  crates(K, -0.7, 30.0, 0.7, 31.4, 1.0, 0x3a8a8a, 9);
  solar(K, -35.5, 40.5, 0.3); solar(K, 35.5, 40.5, -0.3); solar(K, -5, 41.2, 0); solar(K, 6, 41.4, 0.2);
  mast(K, -18, 41); mast(K, 18, 41, 0x58f0d0);
  // the screen line in front of the camp: rock, mushrooms and crystals with gaps for the lanes
  boulder(K, -6.5, 28.0, 1.4, 1.5, 101);
  boulder(K, 6.5, 28.5, 1.3, 1.4, 102);
  boulder(K, -20, 28.5, 1.7, 2.0, 103);
  boulder(K, 21, 29.5, 1.6, 1.8, 104);
  boulder(K, -34, 30, 1.5, 1.6, 105);
  boulder(K, 35, 30.5, 1.4, 1.6, 106);
  rockBlock(K, [-12, 0, 27.0], [-9.6, 1.5, 29.5], 111, 'medium', ROCK);
  rockBlock(K, [10, 0, 27.4], [12.2, 1.4, 29.8], 112, 'medium', ROCK);
  crystals(K, -26.5, 27.5, 2.0, 121, CYAN);
  crystals(K, 27.5, 28.0, 1.8, 122, MAGENTA);
  mushroom(K, -14.5, 25.5, 4.5, 3.0, 123, MAGENTA);
  mushroom(K, 15.5, 26.0, 4.2, 2.8, 124, CYAN);
  mushroom(K, -40.5, 33.5, 5.5, 3.6, 125, VIOLET);
  mushroom(K, 41.5, 34.5, 5.2, 3.4, 126, 0xff7a8a);
  mushroom(K, -48, 38, 6.5, 4.2, 127, MAGENTA);
  mushroom(K, 49, 38.5, 6.2, 4.0, 128, CYAN);
  bulbs(K, -7, 32, CYAN, 5, 131); bulbs(K, 8, 31, MAGENTA, 5, 132); bulbs(K, -24, 34.5, LIME, 4, 133); bulbs(K, 25, 35, CYAN, 4, 134);
  shrooms(K, -2, 36, CYAN, 8, 135); shrooms(K, 12, 35, 0xff8aff, 8, 136); shrooms(K, -18, 37, 0xff8aff, 8, 137);
  fern(K, -11, 31, 1.1, 141); fern(K, 12.5, 32, 1.0, 142); fern(K, -29, 31, 1.2, 143); fern(K, 30, 33, 1.2, 144);
  if (K.view) {
    // supply lines between the modules (cables on the ground)
    for (const [x0, x1] of [[-9.5, 0], [9.5, 0], [-31, -23], [31, 23]]) K.geo('metal', colored(new THREE.PlaneGeometry(Math.abs(x1 - x0), 0.1).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0.02, 35.2), 0x2a2e36));
    lamp(K, 0, 5, 33, 0xfff0d8, 3, 16);
  }
}

function leftLane(K) {
  // crystal canyon
  crystals(K, -40, 12, 2.6, 201, CYAN);
  crystals(K, -46, 19, 2.2, 202, MAGENTA);
  crystals(K, -33, 24.5, 2.4, 203, CYAN);
  crystals(K, -49, 29, 3.0, 204, MAGENTA);
  crystals(K, -36, 35, 1.8, 205, CYAN);
  crystals(K, -28.5, 12, 1.6, 206, MAGENTA, false);
  boulder(K, -30, 10.5, 1.4, 1.6, 211);
  boulder(K, -44, 9.8, 1.2, 1.3, 212);
  boulder(K, -36, 15.5, 1.1, 1.2, 213);
  boulder(K, -29, 22, 1.5, 1.7, 214);
  boulder(K, -41, 26.5, 1.3, 1.4, 215);
  boulder(K, -51, 15.5, 1.3, 1.4, 216);
  boulder(K, -44, 31.5, 1.2, 1.3, 217);
  // rock arch over the lane
  rockBlock(K, [-40, 0, 20], [-38.2, 5.4, 22.6], 221, 'tall', ROCK);
  rockBlock(K, [-33.8, 0, 20], [-32, 5.4, 22.6], 222, 'tall', ROCK);
  rockBlock(K, [-40.6, 3.6, 20], [-31.4, 5.4, 22.6], 223, 'roof', ROCK_DARK);
  mushroom(K, -47.5, 23.5, 5.0, 3.2, 231, VIOLET);
  mushroom(K, -31, 30, 4.8, 3.0, 232, MAGENTA);
  dome(K, -42, 18, 1.5, 1.2, 233, VIOLET);
  dome(K, -34.5, 11.8, 1.3, 1.1, 234, MAGENTA);
  dome(K, -39, 30.5, 1.4, 1.3, 235, CYAN);
  treeFern(K, -28, 16, 3.2, 241);
  treeFern(K, -46, 13, 3.0, 242);
  treeFern(K, -50, 34, 3.4, 243);
  trunk(K, -44.5, 28.6, -38.8, 28.6, 0.5, 7);
  sporeBloom(K, -30.5, 17.5, LIME, K.s > 0 ? 'spore_a' : 'spore_b');
  bulbs(K, -38, 18, CYAN, 6, 251); bulbs(K, -45, 24, MAGENTA, 6, 252); bulbs(K, -32, 20, LIME, 5, 253); bulbs(K, -50, 22, CYAN, 5, 254); bulbs(K, -41, 36, MAGENTA, 5, 255);
  shrooms(K, -37, 22, CYAN, 9, 256); shrooms(K, -47, 31, 0xff8aff, 9, 257);
  fern(K, -35, 28, 1.2, 261); fern(K, -43, 14, 1.1, 262); fern(K, -48, 27, 1.2, 263); fern(K, -32, 14, 1.0, 264); fern(K, -51, 21, 1.1, 265);
  // the secret's alcove: crystals on the face of the bridge, nothing blocks the way
  boulder(K, -23.5, 21.5, 1.2, 1.5, 271);
  boulder(K, -21, 24, 1.0, 1.1, 272);
  mushroom(K, -22, 28, 4.0, 2.6, 273, CYAN);
  dome(K, -25.5, 20, 1.2, 1.0, 274, VIOLET);
}

function middleLane(K) {
  // mushroom grove with a small ruin outpost half way (z ~ 20)
  mushroom(K, -9, 22.5, 5.2, 3.4, 301, MAGENTA);
  mushroom(K, 9.5, 18.5, 5.5, 3.6, 302, CYAN);
  mushroom(K, 0.5, 13.2, 4.6, 3.0, 303, VIOLET);
  mushroom(K, -3, 31, 4.8, 3.2, 304, 0xff7a8a);
  dome(K, -12.5, 17, 1.5, 1.2, 311, MAGENTA);
  dome(K, 13, 23, 1.5, 1.2, 312, VIOLET);
  dome(K, -6, 11.5, 1.3, 1.1, 313, CYAN);
  dome(K, 7, 11.2, 1.4, 1.1, 314, 0xff7a8a);
  // the outpost: four small monoliths, low walls and a glowing slab
  monolith(K, -3.2, 19.2, 1.0, 3.4, 321);
  monolith(K, 3.4, 20.8, 1.0, 3.8, 322);
  ruinBox(K, [-1.2, 0, 17.2], [1.2, 0.9, 17.9], 0x7a8098);
  ruinBox(K, [-5.2, 0, 22.4], [-2.4, 1.1, 23.0], 0x7a8098);
  ruinBox(K, [2.0, 0, 23.6], [4.8, 1.0, 24.2], 0x7a8098);
  ruinBox(K, [-6.8, 0, 17.8], [-6.2, 1.4, 20.6], 0x8a90a8);
  if (K.view) {
    trim(K, -1.2, 0.91, 17.2, 1.2, 17.2, MAGENTA);
    K.geo('glow', colored(boxAt([-0.6, 0.01, 19.4], [0.6, 0.04, 20.6]), 0x3a8a9a));
    lamp(K, 0, 1.4, 20, CYAN, 3.4, 10);
  }
  boulder(K, -13.5, 26.5, 1.2, 1.3, 331);
  boulder(K, 12.5, 29.5, 1.1, 1.2, 332);
  boulder(K, 5.5, 33, 1.0, 1.1, 333);
  trunk(K, -12.5, 12.0, -9.0, 12.0, 0.45, 8);
  trunk(K, 10.6, 14.6, 10.6, 17.8, 0.45, 9);
  crystals(K, -14, 10.5, 1.5, 341, CYAN);
  crystals(K, 14.5, 12, 1.8, 342, MAGENTA);
  treeFern(K, 4.5, 26.5, 3.0, 351);
  treeFern(K, -7, 28, 3.0, 352);
  bulbs(K, -1, 26, CYAN, 6, 361); bulbs(K, 6, 14, MAGENTA, 5, 362); bulbs(K, -8, 15, LIME, 5, 363); bulbs(K, 12, 19.5, CYAN, 5, 364);
  shrooms(K, 0, 22, 0xff8aff, 9, 365); shrooms(K, -10, 26, CYAN, 8, 366); shrooms(K, 8, 27, CYAN, 8, 367);
  fern(K, -4, 27, 1.2, 371); fern(K, 3, 29, 1.1, 372); fern(K, -11, 14, 1.0, 373); fern(K, 9, 15, 1.1, 374); fern(K, 13, 26, 1.0, 375);
  // stepping stones up to the ruin
  if (K.view) for (let i = 0; i < 7; i++) K.geo('rock', colored(new THREE.CylinderGeometry(0.4, 0.46, 0.1, 7).translate(-0.9 + (i % 2) * 1.2, 0.04, 9.6 - (i % 3) * 0.2 + i * 0.0), 0x7a8098));
}

function rightLane(K) {
  // fern hollow: a cave in the rock, tree ferns and big fern clumps, a spore bloom
  cave(K, 35, 42, 17.5, 24, 401, CYAN);
  rockBlock(K, [44, 0, 12], [47.5, 3.2, 14.2], 411, 'tall', ROCK);
  rockBlock(K, [28, 0, 22], [30.2, 2.2, 25.2], 412, 'tall', ROCK);
  boulder(K, 31, 11.5, 1.3, 1.4, 421);
  boulder(K, 39.5, 12.5, 1.1, 1.2, 422);
  boulder(K, 49, 19, 1.3, 1.5, 423);
  boulder(K, 33, 29, 1.4, 1.6, 424);
  boulder(K, 46, 27, 1.2, 1.4, 425);
  boulder(K, 28.5, 15.5, 1.0, 1.1, 426);
  rockBlock(K, [18.6, 0, 20], [25.6, 3.0, 22.5], 431, 'tall', ROCK);   // east of the middle lane: closes it off in part
  mushroom(K, 30, 19.5, 4.6, 3.0, 441, CYAN);
  mushroom(K, 47.5, 31, 5.6, 3.6, 442, VIOLET);
  mushroom(K, 36, 33, 5.0, 3.2, 443, MAGENTA);
  dome(K, 44, 21, 1.5, 1.2, 451, CYAN);
  dome(K, 33, 14.5, 1.4, 1.2, 452, 0xff7a8a);
  dome(K, 41, 29, 1.4, 1.2, 453, VIOLET);
  dome(K, 28, 27, 1.3, 1.1, 454, MAGENTA);
  for (const [x, z, h, sd] of [[31.5, 17, 3.2, 461], [46, 15, 3.4, 462], [38, 26.5, 3.0, 463], [50, 24, 3.2, 464], [28, 33, 3.0, 465]]) treeFern(K, x, z, h, sd);
  crystals(K, 47, 9.8, 1.8, 471, MAGENTA, false);
  crystals(K, 40.8, 22.6, 1.4, 472, CYAN);
  trunk(K, 41, 34.6, 46.6, 34.6, 0.5, 10);
  trunk(K, 32.4, 22.2, 32.4, 25.4, 0.45, 11);
  sporeBloom(K, 40.5, 13.5, 0xff7ae0, K.s > 0 ? 'spore_c' : 'spore_d');
  for (const [x, z, sd] of [[34, 9.5, 481], [43, 18, 482], [29, 24, 483], [48, 22, 484], [37, 30, 485], [44, 33, 486], [31, 36, 487], [51, 14, 488]]) fern(K, x, z, 1.3, sd);
  bulbs(K, 36, 20, LIME, 6, 491); bulbs(K, 46, 18, MAGENTA, 6, 492); bulbs(K, 31, 28, CYAN, 5, 493); bulbs(K, 49, 29, LIME, 5, 494); bulbs(K, 40, 37, CYAN, 5, 495);
  shrooms(K, 38, 16, 0xff8aff, 9, 496); shrooms(K, 48, 27, CYAN, 9, 497);
}

// monoliths round the pyramid (centre, once)
function monoliths(K) {
  const list = [[-12.5, 10.5, 5.8], [12.5, -10.5, 5.8], [-13.5, -9.5, 4.6], [13.5, 9.5, 4.6], [-7.5, 11.5, 3.6], [7.5, -11.5, 3.6], [-6, -12.5, 5.0], [6, 12.5, 5.0]];
  list.forEach(([x, z, h], i) => monolith(K, x, z, 1.4, h, 500 + i));
  for (const [x0, z0, x1, z1] of [[-9.5, 8.6, -7.7, 9.8], [7.7, -9.8, 9.5, -8.6], [-14.8, -2.6, -14.2, 1.2], [14.2, -1.2, 14.8, 2.6]]) ruinBox(K, [x0, 0, z0], [x1, 0.9, z1], 0x7a8098);
}

// the world outside the field (not solid): giant mushrooms, spires and crystals on the hills
function outside(K) {
  if (!K.view) return;
  const rnd = lcg(900 + (K.s > 0 ? 0 : 1));
  for (let i = 0; i < 26; i++) {
    const side = rnd();
    let x, z;
    if (side < 0.45) { x = (rnd() * 2 - 1) * (HX + 18); z = HZ + 4 + rnd() * 18; } else if (side < 0.75) { x = HX + 4 + rnd() * 18; z = rnd() * (HZ + 8); } else { x = -HX - 4 - rnd() * 18; z = rnd() * (HZ + 8); }
    const gy = terrain(x, z), hs = 7 + rnd() * 9, rc = 3.5 + rnd() * 3.5, col = [MAGENTA, CYAN, VIOLET, 0xff7a8a][Math.floor(rnd() * 4)];
    const rs = 0.5 + rc * 0.14;
    K.geo('stem', colored(worldUV(new THREE.CylinderGeometry(rs * 0.8, rs * 1.3, hs + 1, 7).translate(x, gy + hs / 2 - 0.5, z), 3), 0x8a7a9a));
    const cap = new THREE.SphereGeometry(rc, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1).translate(x, gy + hs, z);
    const c0 = new THREE.Color(col);
    K.geo('cap', colored(worldUV(cap, 3), (c, px, py) => c.copy(c0).multiplyScalar(0.5 + 0.7 * Math.min(1, (py - gy - hs) / (rc * 0.5)))));
    K.geo('glow', colored(new THREE.CircleGeometry(rc * 0.95, 10).rotateX(Math.PI / 2).translate(x, gy + hs - 0.02, z), darken(col, 0.6)));
    if (i % 3 === 0) { lamp(K, x, 2.5, z, col, 3, 10); halo(K, x, gy + hs + 0.3, z, col, true); }
  }
  for (let i = 0; i < 14; i++) {   // crystal spires on the ridge
    const a = rnd() * 6.3, x = Math.cos(a) * (HX + 8 + rnd() * 16), z = Math.sin(a) * (HZ + 6 + rnd() * 14);
    const h = 3 + rnd() * 4, gy = terrain(x, z), col = rnd() < 0.5 ? CYAN : MAGENTA;
    const g = mergeGeometries([new THREE.CylinderGeometry(0.7, 0.9, h * 0.7, 6).translate(0, h * 0.35, 0), new THREE.ConeGeometry(0.7, h * 0.3, 6).translate(0, h * 0.85, 0)]).rotateZ((rnd() - 0.5) * 0.3).translate(x, gy - 0.3, z);
    K.geo('crystal', facet(g, darken(col, 0.45), lighten(col, 0.25), h));
    if (i % 2 === 0) { lamp(K, x, gy + h * 0.5, z, col, 3, 9); halo(K, x, gy + h * 0.8, z, col, true); }
  }
}

// ------------------------------------------------------------------ the secrets (authored data)
// The switches, passages and traps in physical (world) coordinates, mirrored for both halves. The
// Secrets instance itself is built in createAlien; the view reads the same list for its meshes:
//  - switch:  { id, box: [min, max], color, triggers: [id...], glow: [x, y, z] }
//  - passage: { id, door: [min, max], travel: [x, y, z] (slide), openFor }
//  - trap:    { id, area: [min, max], kind: 'burst' | 'cloud', warn, cooldown, at: [x, y, z] }
const mirrorBox = (b, s) => (s > 0 ? b : [[-b[1][0], b[0][1], -b[1][2]], [-b[0][0], b[1][1], -b[0][2]]]);
const mirrorPt = (p, s) => [p[0] * s, p[1], p[2] * s];
function secretData() {
  const out = { switches: [], passages: [], traps: [] };
  const door = (id, zA, zB, dir, s) => out.passages.push({
    id, door: mirrorBox([[CH_X0, 0, zA], [CH_X1, 2.9, zB]], s), travel: [dir * s * 1.7, 0, 0], openFor: 12,
  });
  const sw = (id, box, color, triggers, glow) => out.switches.push({ id, box, color, triggers, glow });
  for (const s of [1, -1]) {
    const w = s > 0 ? 'w' : 'e', nId = `tunnel_${w}_${s > 0 ? 'n' : 's'}`, sId = `tunnel_${w}_${s > 0 ? 's' : 'n'}`;
    door(nId, SPINE_Z - 1.1, SPINE_Z, -1, s);
    door(sId, -SPINE_Z, -SPINE_Z + 1.1, 1, s);
    sw(`crystal_${nId.slice(7)}`, mirrorBox([[-24.95, 0.7, SPINE_Z - 0.05], [-24.25, 2.1, SPINE_Z + 0.5]], s), 0x66fff0, [nId, sId], mirrorPt([-24.6, 1.5, SPINE_Z + 0.24], s));
    sw(`crystal_${sId.slice(7)}`, mirrorBox([[-19.75, 0.7, -SPINE_Z - 0.5], [-19.05, 2.1, -SPINE_Z + 0.05]], s), 0xff7af0, [nId, sId], mirrorPt([-19.4, 1.5, -SPINE_Z - 0.24], s));
    // geyser at the east ford (authored), valve crystal on the cliff band
    const g = s > 0 ? 'a' : 'b';
    sw(`valve_${g}`, mirrorBox([[28.35, 0.5, 4.5], [29.05, 1.7, BAND_Z0 + 0.05]], s), 0xffe070, [`geyser_${g}`], mirrorPt([28.7, 1.15, 4.7], s));
    out.traps.push({ id: `geyser_${g}`, kind: 'burst', area: mirrorBox([[26.8, 0, 0], [31.2, 2.5, 4.6]], s), at: mirrorPt([29.0, 0.3, 2.4], s), warn: 0.8, cooldown: 35 });
    // spore blooms: the bulb is the switch, the cloud fills the area round it
    const sp = [['spore_' + (s > 0 ? 'a' : 'b'), -30.5, 17.5], ['spore_' + (s > 0 ? 'c' : 'd'), 40.5, 13.5]];
    for (const [id, x, z] of sp) {
      sw(`bloom_${id.slice(6)}`, mirrorBox([[x - 0.65, 1.0, z - 0.65], [x + 0.65, 2.0, z + 0.65]], s), 0xb8ff70, [id], mirrorPt([x, 2.16, z], s));
      out.traps.push({ id, kind: 'cloud', area: mirrorBox([[x - 4, 0, z - 4], [x + 4, 2.6, z + 4]], s), at: mirrorPt([x, 1.2, z], s), warn: 0.5, cooldown: 40 });
    }
  }
  return out;
}
export const SECRETS = secretData();

// ------------------------------------------------------------------ arena
export function createAlien() {
  const occ = new Occluders();
  occ.bounds = { minX: -HX, maxX: HX, minZ: -HZ, maxZ: HZ };
  occ.waterAt = alienWater;
  const K = new Kit(occ, false);
  layout(K);
  const secrets = new Secrets(occ);
  for (const p of SECRETS.passages) secrets.addPassage({ id: p.id, door: p.door, motion: 'slide', travel: p.travel, openFor: p.openFor, kind: 'tall' });
  for (const s of SECRETS.switches) secrets.addSwitch({ id: s.id, box: s.box, look: 'crystal', triggers: s.triggers });
  for (const t of SECRETS.traps) secrets.addTrap({ id: t.id, area: t.area, kind: t.kind, warn: t.warn, cooldown: t.cooldown, pos: t.at });
  const spawns = [];
  const V = (x, z) => new THREE.Vector3(x, 0, z);
  const pts = [[0, 32], [-5, 29.2], [7, 30.6], [-7.5, 33], [7.5, 33], [-13, 31.5], [11.5, 30.5], [-17, 36.5], [17, 36.5], [-23.5, 34], [23.5, 34]];
  for (const [x, z] of pts) {
    spawns.push({ team: 0, pos: V(x, z), yaw: 0 });
    spawns.push({ team: 1, pos: V(-x, -z), yaw: Math.PI });
  }
  spawns.forEach((s, i) => { s.index = i; });
  return { occluders: occ, shapes: [], spawns, field: { halfX: HX, halfZ: HZ, wallH: 0 }, waterAt: alienWater, ceiling: 40, secrets };
}

// ------------------------------------------------------------------ view
const MATS = new WeakMap();
function alienMaterials() {
  if (MATS.has(alienMaterials)) return MATS.get(alienMaterials);
  const T = textures();
  const std = (o) => bakedMaterial(new THREE.MeshStandardMaterial(o));
  const add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false };
  const m = {
    ground: std({ map: T.moss, vertexColors: true, roughness: 0.95 }),
    rock: std({ map: T.rock, vertexColors: true, roughness: 0.9, flatShading: true }),
    ruin: std({ map: T.ruin, vertexColors: true, roughness: 0.8, emissive: T.ruinGlow ? 0x58f0d0 : 0x000000, emissiveMap: T.ruinGlow, emissiveIntensity: 1.1 }),
    stem: std({ map: T.stem, vertexColors: true, roughness: 0.85 }),
    cap: std({ map: T.cap, vertexColors: true, roughness: 0.6, emissive: 0x201030, emissiveIntensity: 0.6 }),
    fern: std({ map: T.fern, vertexColors: true, roughness: 0.8, alphaTest: 0.45, side: THREE.DoubleSide }),
    leaf: std({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }),
    hull: std({ map: T.hull, vertexColors: true, roughness: 0.45, metalness: 0.3 }),
    metal: std({ vertexColors: true, roughness: 0.45, metalness: 0.5 }),
    tent: std({ map: T.fabric, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }),
    crate: std({ map: T.crate, vertexColors: true, roughness: 0.7, metalness: 0.15 }),
    crystal: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    water: new THREE.MeshStandardMaterial({ map: T.water, color: 0xffffff, emissive: 0x1a8a8a, emissiveMap: T.water, emissiveIntensity: 0.9, roughness: 0.2, metalness: 0.2, transparent: true, opacity: 0.92, depthWrite: false }),
    mist0: new THREE.MeshBasicMaterial({ map: T.mist, color: 0x6a9ad0, transparent: true, opacity: 0.2, depthWrite: false }),
    mist1: new THREE.MeshBasicMaterial({ map: T.mist, color: 0x9a7ad0, transparent: true, opacity: 0.12, depthWrite: false }),
    sky: new THREE.MeshBasicMaterial({ map: T.sky, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false }),
    halo: new THREE.PointsMaterial({ map: T.dot, size: 0.7, vertexColors: true, ...add, fog: false }),
    haloBig: new THREE.PointsMaterial({ map: T.dot, size: 2.0, vertexColors: true, ...add, fog: false }),
    spore: new THREE.PointsMaterial({ map: T.dot, size: 0.16, vertexColors: true, ...add }),
    beast: new THREE.MeshBasicMaterial({ color: 0x120a24, fog: false }),
    beastGlow: new THREE.MeshBasicMaterial({ color: 0x58f0d0, fog: false, toneMapped: false }),
    critter: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    steam: new THREE.PointsMaterial({ map: T.dot, size: 1.6, color: 0xbff4ff, ...add, opacity: 0.5 }),
  };
  MATS.set(alienMaterials, m);
  return m;
}

export function buildAlienView(arena) {
  const M = alienMaterials();
  const group = new THREE.Group();
  group.name = 'arena';
  const scratch = new Occluders();
  const K = new Kit(scratch, true);
  const sv = new SecretsView();
  Object.assign(K, { lamps: [], halos: [], halosBig: [], secretFaces: [], vents: [], ventMeshes: [], sporeMeshes: [] });
  layout(K);
  ground(K.b);
  const ao = boxAO(scratch.boxes, { floorK: 0.5, roofK: 0.6 });
  const bk = { lamps: K.lamps, boxes: scratch.boxes, ao };
  buildBuckets(group, K.b, M, bk, { cast: { ground: false, fern: false, leaf: false, glow: false, crystal: false }, unlit: ['glow', 'crystal'] });
  // the secret rock faces, one mesh each (the SecretsView slides them aside while open)
  K.secretFaces.forEach(({ id, geo }) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    bakeLightInto(g, bk);
    const mesh = new THREE.Mesh(g, M.rock);
    mesh.name = `secret_${id}`;
    mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh);
    sv.passage(id, mesh);
  });
  // the crystal switches: one small emissive sphere each, pulsed by the SecretsView
  for (const s of SECRETS.switches) {
    const mat = new THREE.MeshBasicMaterial({ color: s.color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.17, 6, 4).translate(s.glow[0], s.glow[1], s.glow[2]), mat);
    mesh.name = `switch_${s.id}`; mesh.renderOrder = 4; group.add(mesh);
    sv.glow(s.id, mesh);
  }
  // the trap ends: the geyser vent rings and the spore bulbs (both shake while the trap warns)
  for (const v of K.ventMeshes) {
    const g = new THREE.Group(); g.name = `trap_${v.id}`;
    const ring = new THREE.Mesh(colored(worldUV(new THREE.CylinderGeometry(0.7, 1.1, 0.35, 9).translate(v.x, 0.05, v.z), 2), 0x6a6490), M.rock);
    ring.receiveShadow = true; g.add(ring);
    g.add(new THREE.Mesh(colored(new THREE.CircleGeometry(0.45, 9).rotateX(-Math.PI / 2).translate(v.x, 0.24, v.z), 0x203a40), M.glow));
    group.add(g); sv.trap(v.id, g);
  }
  for (const sp of K.sporeMeshes) {
    const g = new THREE.Group(); g.name = `trap_${sp.id}`;
    g.add(new THREE.Mesh(colored(worldUV(new THREE.SphereGeometry(0.62, 10, 8).scale(1, 0.8, 1).translate(sp.x, 1.5, sp.z), 2), (c, px, py) => c.setHex(sp.col).multiplyScalar(0.55 + 0.5 * (py - 1.0))), M.cap));
    const spots = [];
    for (let i = 0; i < 7; i++) { const a = i * 0.9; spots.push(colored(new THREE.SphereGeometry(0.07, 5, 4).translate(sp.x + Math.cos(a) * 0.55, 1.3 + (i % 3) * 0.2, sp.z + Math.sin(a) * 0.55), lighten(sp.col, 0.5))); }
    g.add(new THREE.Mesh(mergeGeometries(spots), M.glow));
    group.add(g); sv.trap(sp.id, g);
  }
  const sky = skyDome(M.sky);
  group.add(sky);

  // the stream: one ribbon along the ravine, the bed drawn lower (see ground)
  const water = new THREE.Mesh(waterRibbon(), M.water);
  water.name = 'water'; water.renderOrder = 2;
  group.add(water);

  // halos round the glowing things
  const points = (list, mat) => {
    const g = new THREE.BufferGeometry(), c = new THREE.Color();
    g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(([p]) => [p.x, p.y, p.z]), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(list.flatMap(([, col]) => c.set(col).multiplyScalar(0.5).toArray()), 3));
    const o = new THREE.Points(g, mat); o.frustumCulled = false; o.renderOrder = 4; group.add(o); return o;
  };
  points(K.halos, M.halo); points(K.halosBig, M.haloBig);

  // mist over the ravine, two slow layers
  const mists = [[0.35, 'mist0'], [1.1, 'mist1']].map(([y, k]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(128, 26).rotateX(-Math.PI / 2), M[k]);
    m.position.y = y; m.renderOrder = 2; group.add(m); return m;
  });

  // drifting spores and fireflies
  const rnd = lcg(808);
  const N = 160, spores = Array.from({ length: N }, () => ({ x: (rnd() * 2 - 1) * (HX + 4), z: (rnd() * 2 - 1) * (HZ + 4), y: 0.3 + rnd() * 3.2, ph: rnd() * 60, sp: 0.15 + rnd() * 0.35, r: 0.5 + rnd() * 1.6, hue: rnd() }));
  const spG = new THREE.BufferGeometry();
  spG.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(N * 3), 3));
  spG.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(N * 3), 3));
  const sporePts = new THREE.Points(spG, M.spore); sporePts.frustumCulled = false; group.add(sporePts);
  const palette = [new THREE.Color(CYAN), new THREE.Color(MAGENTA), new THREE.Color(LIME), new THREE.Color(0xffffff)];

  // geyser steam (rises from the vents now and then)
  const NV = 24, ventG = new THREE.BufferGeometry();
  ventG.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(K.vents.length * NV * 3), 3));
  const steam = new THREE.Points(ventG, M.steam); steam.frustumCulled = false; group.add(steam);

  // small hopping critters (one instanced mesh)
  const critterGeo = (() => {
    const body = colored(new THREE.SphereGeometry(0.2, 8, 6, 0, 6.3, 0, Math.PI * 0.62).scale(1, 0.85, 1.15).translate(0, 0.2, 0).toNonIndexed(), 0xffffff);
    const eyes = [-1, 1].map((s) => colored(new THREE.SphereGeometry(0.045, 5, 4).translate(s * 0.09, 0.3, -0.17).toNonIndexed(), 0x10061a));
    const ears = [-1, 1].map((s) => colored(new THREE.ConeGeometry(0.05, 0.22, 4).rotateZ(-s * 0.4).translate(s * 0.12, 0.45, 0).toNonIndexed(), 0xffffff));
    return mergeGeometries([body, ...eyes, ...ears].map((g) => { g.deleteAttribute('uv'); return g; }));
  })();
  const CRIT = 8, critters = new THREE.InstancedMesh(critterGeo, M.critter, CRIT);
  critters.name = 'critters';
  critters.frustumCulled = false;
  const crit = Array.from({ length: CRIT }, (_, i) => ({ cx: [-36, 38, -12, 14, -44, 44, 5, -6][i], cz: [20, 18, 31, -30, -22, -26, 12, -14][i], ph: i * 2.1, r: 1.5 + (i % 3) * 0.5 }));
  const cc = [CYAN, MAGENTA, LIME, 0xffb050];
  crit.forEach((c, i) => critters.setColorAt(i, new THREE.Color(cc[i % 4])));
  group.add(critters);

  // the big creature far away: long body, four tall legs, a neck with a small head, glowing spots
  const beast = new THREE.Group();
  beast.name = 'beast';
  {
    const geos = [];
    const body = new THREE.SphereGeometry(1, 10, 8).scale(7, 3.2, 3.4).translate(0, 13, 0);
    geos.push(body);
    for (const [x, z] of [[-4.5, -1.6], [-4.5, 1.6], [4.5, -1.6], [4.5, 1.6]]) geos.push(new THREE.CylinderGeometry(0.7, 0.5, 11, 6).translate(x, 5.5, z));
    geos.push(new THREE.CylinderGeometry(0.7, 1.3, 11, 7).rotateZ(0.55).translate(9.5, 18.5, 0));
    geos.push(new THREE.SphereGeometry(1.4, 8, 6).scale(1.6, 1, 1).translate(13.6, 23.8, 0));
    geos.push(new THREE.CylinderGeometry(0.3, 0.9, 9, 6).rotateZ(-1.35).translate(-9.5, 12.5, 0));
    beast.add(new THREE.Mesh(mergeGeometries(geos.map((g) => { g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; })), M.beast));
    const spots = [];
    for (let i = 0; i < 16; i++) spots.push(new THREE.SphereGeometry(0.28, 4, 3).translate(-5 + i * 0.65, 15.8 + Math.sin(i * 1.7) * 0.5, (i % 2 ? 1 : -1) * 1.9));
    spots.push(new THREE.SphereGeometry(0.22, 4, 3).translate(14.6, 24.1, 0.9), new THREE.SphereGeometry(0.22, 4, 3).translate(14.6, 24.1, -0.9));
    beast.add(new THREE.Mesh(mergeGeometries(spots.map((g) => { g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; })), M.beastGlow));
  }
  beast.visible = false;
  group.add(beast);

  const tmp = new THREE.Vector3();
  let steamT = 0;
  const update = (dt, t, camera) => {
    if (M.water.map) { M.water.map.offset.x = -t * 0.06; M.water.emissiveMap && (M.water.emissiveMap.offset.x = -t * 0.06); }
    M.ruin.emissiveIntensity = 0.95 + 0.25 * Math.sin(t * 1.3);
    M.halo.opacity = 0.85 + 0.15 * Math.sin(t * 2.1);
    mists.forEach((m, k) => { const map = m.material.map; if (map) { map.offset.x = t * (0.004 + k * 0.003); map.offset.y = t * (0.002 - k * 0.0015); } });
    const sp = spG.attributes.position, sc = spG.attributes.color;
    spores.forEach((f, i) => {
      const a = t * f.sp + f.ph;
      sp.setXYZ(i, f.x + Math.sin(a) * f.r, f.y + Math.sin(a * 1.7) * 0.4 + Math.sin(t * 0.3 + f.ph) * 0.25, f.z + Math.cos(a * 0.8) * f.r);
      const blink = 0.35 + 0.65 * Math.max(0, Math.sin(t * 1.1 + f.ph * 3)) ** 2, col = palette[Math.floor(f.hue * 4) % 4];
      sc.setXYZ(i, col.r * blink, col.g * blink, col.b * blink);
    });
    sp.needsUpdate = true; sc.needsUpdate = true;
    // geysers puff for a few seconds every half minute (looks only; the secrets system fires the real trap)
    steamT = t % 30;
    const stp = ventG.attributes.position;
    K.vents.forEach((v, vi) => {
      for (let i = 0; i < NV; i++) {
        const life = (t * 0.7 + i / NV) % 1, on = steamT < 4 + vi ? 1 : 0.0;
        const h = on ? life * 5 : -50;
        stp.setXYZ(vi * NV + i, v.x + Math.sin(i * 7.1 + t) * 0.3 * life, v.y + h, v.z + Math.cos(i * 5.3 + t) * 0.3 * life);
      }
    });
    stp.needsUpdate = true;
    // critters hop on little circles
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc3 = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
    crit.forEach((c, i) => {
      const a = t * 0.5 + c.ph, hop = Math.abs(Math.sin(t * 2.6 + c.ph * 1.7)), sq = 1 + 0.15 * (1 - hop);
      const x = c.cx + Math.cos(a) * c.r, z = c.cz + Math.sin(a) * c.r;
      q.setFromAxisAngle(up, -a + Math.PI);
      m4.compose(tmp.set(x, hop * 0.35, z), q, sc3.set(1, sq, 1));
      critters.setMatrixAt(i, m4);
    });
    critters.instanceMatrix.needsUpdate = true;
    // the big creature: crosses the far side of the sky for about 70 s every 4 minutes
    const g = (t % 240) / 240, vis = g < 0.3;
    beast.visible = vis;
    if (vis) {
      const u = g / 0.3;
      beast.position.set(-170 + u * 340, -2 + Math.sin(u * 40) * 0.25, -140);
      beast.rotation.y = 0;
      beast.scale.setScalar(1.6);
    }
    if (env.live) {   // the crystals and the altar breathe a little
      env.live.forEach((l, i) => { l.intensity = env.lamps[i].intensity * (0.9 + 0.12 * Math.sin(t * (1.1 + i * 0.37) + i)); });
    }
  };
  const env = {
    background: 0x120c28, fog: { color: 0x483771, near: 10, far: 118 }, far: 260, exposure: 1.5,
    hemi: { sky: 0x806dc0, ground: 0x246366, intensity: 1.16 },
    sun: { color: 0xa8b8ff, intensity: 1.5, dir: MOON_DIR, dist: 80, box: [-66, 66, 54, -54], near: 10, far: 190, bias: -0.0006, normalBias: 0.05, needsShadow: true },
    fill: { color: 0xe07aff, intensity: 0.35, pos: [50, 30, -30] },
    lamps: [
      { pos: new THREE.Vector3(0, 2.6, 0), color: 0x9ff4ff, intensity: 22, dist: 16 },
      { pos: new THREE.Vector3(-38, 2.4, 20), color: CYAN, intensity: 16, dist: 14 },
      { pos: new THREE.Vector3(38, 2.4, -20), color: MAGENTA, intensity: 16, dist: 14 },
      { pos: new THREE.Vector3(0, 3.5, 34), color: 0xfff0d8, intensity: 12, dist: 16 },
      { pos: new THREE.Vector3(0, 3.5, -34), color: 0xfff0d8, intensity: 12, dist: 16 },
    ],
    decalAmbient: 0.55,
  };
  group.userData = { lampSpots: [], sky, field: arena.field, sunDir: MOON_DIR, env, paintable: [M.ground], update, secretsView: sv };
  return group;
}

// bakes the light into one geometry (for the secret faces, which are not in a bucket)
function bakeLightInto(g, bk) { bakeLight(g, bk); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color', 'aLight'].includes(k)) g.deleteAttribute(k); }

// the stream as one ribbon (u along the flow, v across; the texture fades out toward both banks)
function waterRibbon() {
  const nx = 116, nz = 6, pos = [], uv = [], idx = [];
  for (let i = 0; i <= nx; i++) {
    const x = -58 + i, c = streamC(x), w = streamW(x) + 0.12;
    for (let j = 0; j <= nz; j++) {
      const t = j / nz * 2 - 1;
      pos.push(x, 0.05, c + t * w);
      uv.push(x / 7, j / nz);
    }
  }
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const a = i * (nz + 1) + j, b = a + 1, c = a + nz + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Moss and bare ground, the stream bed sunk below the floor, the land rising outside the field.
function ground(B) {
  const W = 150, D = 130, S = 1;
  const g = new THREE.PlaneGeometry(W, D, W / S, D / S).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    p.setY(i, Math.max(terrain(x, z), 0) - alienWater(x, z) * 1.0);
  }
  g.computeVertexNormals();
  worldUV(g, 4);
  const moss = new THREE.Color(0x2a5a4a), purple = new THREE.Color(0x4a3868), dust = new THREE.Color(0x6a5a52), wet = new THREE.Color(0x14303a), tmp = new THREE.Color();
  B.push('ground', colored(g, (c, x, y, z) => {
    const n = Math.sin(x * 0.31 + z * 0.17) * Math.cos(z * 0.23 - x * 0.09), n2 = Math.sin(x * 0.11 - z * 0.13);
    c.copy(moss).multiplyScalar(0.8 + 0.25 * n);
    c.lerp(purple, Math.max(0, n2) * 0.7);
    const camp = Math.max(0, 1 - Math.hypot(x * 0.6, Math.abs(z) - 36) / 9);
    c.lerp(dust, camp * 0.8);
    const near = Math.max(0, 1 - Math.abs(z - streamC(x)) / (streamW(x) + 2.2));
    c.lerp(wet, near * 0.8);
    const ruin = Math.max(0, 1 - Math.hypot(x / 1.3, z) / 12);
    c.lerp(tmp.setHex(0x5a6070), ruin * 0.7);
    const out = Math.max(Math.abs(x) - HX, Math.abs(z) - HZ, 0);
    if (out > 0) c.lerp(tmp.setHex(0x1c2a3a), Math.min(0.7, out / 20));
  }));
}

// ------------------------------------------------------------------ textures
const MOON_AZ = 205, MOON_EL = 52;
const dirOf = (az, el) => { const a = az * Math.PI / 180, e = el * Math.PI / 180; return new THREE.Vector3(-Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)); };
const MOON_DIR = dirOf(MOON_AZ, MOON_EL).normalize();

function textures() {
  const T = {};
  const blob = (g, x, y, r, col) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
  T.moss = canvasTexture(512, 512, (g, w, h) => {
    const rnd = lcg(3);
    g.fillStyle = '#9ab8a8'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) blob(g, rnd() * w, rnd() * h, 20 + rnd() * 60, `rgba(${rnd() < 0.5 ? '40,70,60' : '170,200,190'},0.28)`);
    for (let i = 0; i < 1600; i++) { const x = rnd() * w, y = rnd() * h, a = rnd() * 6.3, l = 3 + rnd() * 7; g.strokeStyle = `rgba(${rnd() < 0.5 ? '40,90,70' : '120,200,150'},0.5)`; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
    g.strokeStyle = 'rgba(120,255,220,0.35)'; g.lineWidth = 1.4;   // faint glowing veins
    for (let i = 0; i < 12; i++) { g.beginPath(); let x = rnd() * w, y = rnd() * h; g.moveTo(x, y); for (let k = 0; k < 8; k++) { x += (rnd() - 0.5) * 40; y += (rnd() - 0.5) * 40; g.lineTo(x, y); } g.stroke(); }
  });
  T.rock = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(5);
    g.fillStyle = '#b8b0cc'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 80; i++) blob(g, rnd() * w, rnd() * h, 8 + rnd() * 34, `rgba(${rnd() < 0.2 ? '90,160,150' : '40,30,60'},${0.12 + rnd() * 0.2})`);
    g.strokeStyle = 'rgba(30,20,50,0.35)'; for (let i = 0; i < 22; i++) { g.beginPath(); g.moveTo(rnd() * w, rnd() * h); g.lineTo(rnd() * w, rnd() * h); g.stroke(); }
    for (let y = 0; y < h; y += 16) { g.fillStyle = `rgba(20,10,40,${0.04 + rnd() * 0.08})`; g.fillRect(0, y, w, 4); }
  });
  T.stem = canvasTexture(128, 256, (g, w, h) => {
    const rnd = lcg(7);
    g.fillStyle = '#d8ccd8'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 3) { g.fillStyle = `rgba(80,50,90,${0.05 + rnd() * 0.12})`; g.fillRect(x, 0, 1, h); }
    for (let i = 0; i < 40; i++) blob(g, rnd() * w, rnd() * h, 6 + rnd() * 18, 'rgba(70,40,90,0.2)');
  });
  T.cap = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(9);
    g.fillStyle = '#e8e0f0'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) blob(g, rnd() * w, rnd() * h, 6 + rnd() * 20, `rgba(${rnd() < 0.5 ? '255,255,255' : '90,60,140'},0.3)`);
    for (let i = 0; i < 28; i++) { g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 4 + rnd() * 6, 3 + rnd() * 4, rnd() * 3, 0, 7); g.fill(); }
  });
  T.fern = canvasTexture(256, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#ffffff'; g.fillStyle = '#ffffff'; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
    for (let x = 6; x < w - 4; x += 9) {
      const L = (h / 2 - 2) * (1 - 0.55 * x / w);
      for (const s of [-1, 1]) { g.lineWidth = 3; g.beginPath(); g.moveTo(x, h / 2); g.quadraticCurveTo(x + 6, h / 2 + s * L * 0.7, x + 14, h / 2 + s * L); g.stroke(); }
    }
  }, { repeat: false });
  T.ruin = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(11);
    g.fillStyle = '#c0c4d4'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) blob(g, rnd() * w, rnd() * h, 8 + rnd() * 30, `rgba(${rnd() < 0.3 ? '60,110,110' : '40,40,70'},${0.12 + rnd() * 0.2})`);
    g.strokeStyle = 'rgba(30,30,50,0.5)'; g.lineWidth = 2;
    for (let y = 0; y < h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    for (let k = 0; k < 4; k++) for (let x = (k % 2) * 64 + 32; x < w; x += 128) { g.beginPath(); g.moveTo(x, k * 64); g.lineTo(x, k * 64 + 64); g.stroke(); }
  });
  T.ruinGlow = canvasTexture(256, 256, (g, w, h) => {   // alien glyphs, glowing
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    const rnd = lcg(13);
    g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.lineCap = 'round';
    for (let k = 0; k < 4; k++) for (let i = 0; i < 3; i++) {
      const cx = 42 + i * 80 + (rnd() - 0.5) * 8, cy = k * 64 + 32;
      g.beginPath();
      for (let n = 0; n < 4; n++) { const a = rnd() * 6.3, r = 8 + rnd() * 10; g.moveTo(cx + (rnd() - 0.5) * 14, cy + (rnd() - 0.5) * 14); g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
      g.stroke();
      if (rnd() < 0.5) { g.beginPath(); g.arc(cx, cy, 5 + rnd() * 5, 0, 6.3); g.stroke(); }
    }
  });
  T.hull = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(15);
    g.fillStyle = '#e8ecf0'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(40,50,70,0.5)'; g.lineWidth = 2;
    for (let x = 0; x < w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = 0; y < h; y += 85) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    for (let i = 0; i < 150; i++) { g.fillStyle = 'rgba(40,50,70,0.6)'; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
    for (let i = 0; i < 24; i++) blob(g, rnd() * w, rnd() * h, 10 + rnd() * 24, 'rgba(60,90,70,0.2)');
  });
  T.fabric = canvasTexture(128, 128, (g, w, h) => {
    const rnd = lcg(17);
    g.fillStyle = '#e8e8e8'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(60,60,80,${0.04 + rnd() * 0.06})`; g.fillRect(0, y, w, 1); }
    for (let x = 0; x < w; x += 2) { g.fillStyle = `rgba(60,60,80,${0.03 + rnd() * 0.05})`; g.fillRect(x, 0, 1, h); }
  });
  T.crate = canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#e0e0e0'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(30,30,40,0.55)'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8);
    g.lineWidth = 3; g.beginPath(); g.moveTo(10, 10); g.lineTo(w - 10, h - 10); g.stroke();
    g.fillStyle = 'rgba(30,30,40,0.5)'; for (const [x, y] of [[14, 14], [w - 14, 14], [14, h - 14], [w - 14, h - 14]]) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
  });
  T.water = canvasTexture(256, 128, (g, w, h) => {
    const rnd = lcg(19);
    g.clearRect(0, 0, w, h);
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(40,200,190,0)'); gr.addColorStop(0.22, 'rgba(60,220,200,0.75)'); gr.addColorStop(0.5, 'rgba(70,170,255,0.92)'); gr.addColorStop(0.78, 'rgba(60,220,200,0.75)'); gr.addColorStop(1, 'rgba(40,200,190,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(200,255,255,${0.15 + rnd() * 0.35})`; g.lineWidth = 1 + rnd() * 1.5; const x = rnd() * w, y = h * (0.2 + rnd() * 0.6); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 14, y - 4, x + 30 + rnd() * 20, y + (rnd() - 0.5) * 4); g.stroke(); }
    for (let i = 0; i < 18; i++) blob(g, rnd() * w, h * (0.25 + rnd() * 0.5), 6 + rnd() * 10, 'rgba(255,255,255,0.25)');
  });
  T.mist = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(21);
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) blob(g, rnd() * w, rnd() * h, 30 + rnd() * 60, 'rgba(255,255,255,0.4)');
  });
  T.dot = canvasTexture(64, 64, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, { repeat: false });
  T.sky = canvasTexture(2048, 1024, (g, w, h) => {
    const rnd = lcg(23);
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#080620'); gr.addColorStop(0.22, '#1c1050'); gr.addColorStop(0.38, '#3a2a78'); gr.addColorStop(0.46, '#2a7a9a'); gr.addColorStop(0.495, '#7ae8d0'); gr.addColorStop(0.5, '#0a2030'); gr.addColorStop(1, '#06141c');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) blob(g, rnd() * w, h * (0.08 + rnd() * 0.34), 90 + rnd() * 200, `rgba(${rnd() < 0.5 ? '160,60,220' : '40,200,200'},${0.05 + rnd() * 0.1})`);   // nebula
    for (let i = 0; i < 900; i++) { const y = h * rnd() * 0.47, v = 120 + rnd() * 135; g.fillStyle = `rgba(${v},${v},255,${0.3 + rnd() * 0.6})`; g.fillRect(rnd() * w, y, rnd() < 0.06 ? 3 : 1.6, rnd() < 0.06 ? 3 : 1.6); }
    const at = (az, el) => [((az / 360) % 1 + 1) % 1 * w, (90 - el) / 180 * h];
    // the ringed planet
    {
      const [x, y] = at(95, 24), R = 120;
      const ring = (front) => {
        g.save(); g.translate(x, y); g.rotate(-0.35); g.scale(1, 0.26);
        for (const [r, lw, alpha] of [[1.45, 28, 0.16], [1.6, 8, 0.64], [1.82, 30, 0.29], [1.96, 3, 0.85], [2.05, 7, 0.36]]) {
          g.strokeStyle = `rgba(255,220,172,${alpha})`; g.lineWidth = lw;
          g.beginPath(); g.arc(0, 0, R * r, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2); g.stroke();
        }
        g.restore();
      };
      blob(g, x, y, R * 3.2, 'rgba(255,150,100,0.16)');
      ring(false);
      const pg = g.createRadialGradient(x - R * 0.4, y - R * 0.4, R * 0.1, x, y, R);
      pg.addColorStop(0, '#ffd8a8'); pg.addColorStop(0.6, '#d8764a'); pg.addColorStop(1, '#4a2050');
      g.save(); g.beginPath(); g.arc(x, y, R, 0, 2 * Math.PI); g.clip();
      g.fillStyle = pg; g.fill();
      // Storm bands follow the orbital tilt and curve towards the limb.
      g.translate(x, y); g.rotate(-0.35);
      for (let i = -26; i <= 24; i++) {
        const yy = i * 5, bend = 30 * Math.cos(i * 0.06);
        g.strokeStyle = i % 3 ? 'rgba(255,211,167,0.16)' : 'rgba(128,44,66,0.23)';
        g.lineWidth = 2 + 3 * (1 + Math.sin(i * 7.3));
        g.beginPath(); g.moveTo(-R, yy); g.quadraticCurveTo(0, yy + bend, R, yy); g.stroke();
      }
      const shade = g.createLinearGradient(-R, -R, R, R);
      shade.addColorStop(0.38, 'rgba(37,13,66,0)'); shade.addColorStop(0.75, 'rgba(37,13,66,0.83)');
      g.fillStyle = shade; g.fillRect(-R, -R, R * 2, R * 2);
      g.restore();
      ring(true);
    }
    // two moons
    for (const [az, el, r, col, glow] of [[MOON_AZ, MOON_EL, 62, '#e8e4ff', 'rgba(170,170,255,0.35)'], [300, 20, 26, '#b8fff0', 'rgba(120,255,220,0.3)']]) {
      const [x, y] = at(az, el);
      blob(g, x, y, r * 4, glow);
      const mg = g.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
      mg.addColorStop(0, '#ffffff'); mg.addColorStop(1, col);
      g.fillStyle = mg; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      for (let i = 0; i < 9; i++) { g.fillStyle = 'rgba(80,80,140,0.22)'; g.beginPath(); g.arc(x + (rnd() - 0.5) * r * 1.2, y + (rnd() - 0.5) * r * 1.2, r * (0.07 + rnd() * 0.14), 0, 7); g.fill(); }
    }
    // glowing horizon haze and the ridge: spires and giant mushrooms
    blob(g, w * 0.25, h * 0.5, 500, 'rgba(100,255,220,0.16)'); blob(g, w * 0.75, h * 0.5, 500, 'rgba(200,120,255,0.16)');
    // Distant violet mesas break up the horizon behind the mushroom silhouettes.
    for (let layer = 0; layer < 2; layer++) {
      g.fillStyle = layer ? '#243259' : '#405190';
      g.beginPath(); g.moveTo(0, h * 0.5);
      for (let x = 0; x <= w; x += 4) {
        const a = x * Math.PI * 2 / w;
        const ridge = Math.sin(a * 9 + layer) + 0.5 * Math.sin(a * 26) + 0.24 * Math.sin(a * 59 + 3);
        g.lineTo(x, h * 0.45 + layer * 17 - 22 * ridge - 4 * Math.sin(a * 147));
      }
      g.lineTo(w, h * 0.5); g.closePath(); g.fill();
    }
    g.fillStyle = '#10142c';
    g.beginPath(); g.moveTo(0, h * 0.5);
    for (let x = 0; x <= w; x += 10) {
      const base = h * 0.475 + Math.sin(x * 0.011) * 7 + Math.sin(x * 0.037 + 2) * 4;
      g.lineTo(x, base - (Math.sin(x * 0.13) > 0.92 ? 30 + 20 * rnd() : 0));
    }
    g.lineTo(w, h * 0.5); g.closePath(); g.fill();
    for (let i = 0; i < 40; i++) {   // mushroom silhouettes on the ridge
      const x = rnd() * w, hh = 18 + rnd() * 40, r = 10 + rnd() * 16, y = h * 0.485;
      g.fillRect(x - 3, y - hh, 6, hh);
      g.beginPath(); g.ellipse(x, y - hh, r, r * 0.5, 0, Math.PI, 0); g.fill();
    }
    g.fillRect(0, h * 0.495, w, h);
  }, { repeat: false, aniso: 4 });
  return T;
}
