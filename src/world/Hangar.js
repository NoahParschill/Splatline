// DOCKING BAY 7: a big starship hangar. Played with blasters and the energy blade (Guns.KITS.blaster):
// slot 1 Long Blaster (sniper), slot 2 Energy Blade (melee, right mouse button blocks 70 % of the
// shots from the front), slot 3 Hand Blaster (full auto).
// ALPHA spawns at the north wall under the control room, BRAVO at the south wall. The short walls
// are open hangar mouths behind shimmering force fields, with a planet and passing ships outside.
// In the middle stands a cargo hauler you can walk under; a fighter and a shuttle with folded wings
// are parked on each side, between them pallets, crate stacks, a cargo container, barrels and carts.
// Hitboxes sit inside the visible shapes (paint lands on the surface, never in the air).
// Point-symmetric like the other maps: pieces are written in north-half coordinates (MapKit.Kit).
import * as THREE from 'three';
import { Occluders } from './Occluders.js';
import { boxAt, worldUV, canvasTexture, lcg } from './ViewKit.js';
import { bakedMaterial } from './BakedLight.js';
import { Kit, darken, lighten, at, colored, panel, face, turn, boxAO, buildBuckets, skyDome, beamMesh } from './MapKit.js';

const HX = 30, HZ = 20, ROOF = 16;
const TEAM = [0x3a8cff, 0xff4a3a];
const KEY_DIR = new THREE.Vector3(0.22, 1, 0.14).normalize();
const STRIP = 0xe8f2ff, ENGINE = 0x6ac8ff, AMBER = 0xffb050;
const LABEL = { bay7: 0, fragile: 1, up: 2, notdroid: 3, fuel: 4, alpha: 5, bravo: 6, parts: 7 };
const labelUV = (k) => [(k % 4) / 4, 1 - (Math.floor(k / 4) + 1) / 2, (k % 4) / 4 + 0.25, 1 - Math.floor(k / 4) / 2];

function lamp(K, x, y, z, color, power, range, o = {}) {
  if (!K.view) return;
  K.lamps.push({ pos: new THREE.Vector3(x * K.s, y, z * K.s), color, power, range, wrap: o.wrap ?? 0.4, los: o.los ? undefined : false, k: o.k });
}
const P = (K, x, y, z) => new THREE.Vector3(x * K.s, y, z * K.s);
const chamfer = (w, h, d, c) => {   // a box with bevelled edges (hull plates)
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + c, -h / 2); s.lineTo(w / 2 - c, -h / 2); s.lineTo(w / 2, -h / 2 + c); s.lineTo(w / 2, h / 2 - c);
  s.lineTo(w / 2 - c, h / 2); s.lineTo(-w / 2 + c, h / 2); s.lineTo(-w / 2, h / 2 - c); s.lineTo(-w / 2, -h / 2 + c); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2);
};

// ------------------------------------------------------------------ cargo
function crate(K, x0, z0, x1, z1, h, col, label = -1, kind) {
  K.solid([x0, 0, z0], [x1, h, z1], kind);
  if (!K.view) return;
  if (!K.model('detail_freight', (x0 + x1) / 2, 0, (z0 + z1) / 2, {
    panel: ['crate', col, 1.25], frame: ['metal', 0x3a3e44], metal: ['metal', 0xa2abb2],
  }, 0, [x1 - x0, h, z1 - z0])) {
    K.box([x0, 0, z0], [x1, h, z1], 'crate', col, { solid: false, uv: 1.25 });
    for (const y of [0.06, h - 0.06]) K.box([x0 - 0.02, y - 0.05, z0 - 0.02], [x1 + 0.02, y + 0.05, z1 + 0.02], 'metal', 0x3a3e44, { solid: false });
  }
  if (label >= 0) K.geo('label', colored(turn(panel(Math.min(1.1, x1 - x0 - 0.2), 0.42, labelUV(label)), 0, -1).translate((x0 + x1) / 2, h * 0.55, z0 - 0.01), 0xffffff));
}
function pallet(K, x0, z0, x1, z1) {   // visual: the wooden pallet under a stack (inside the stack's hitbox footprint)
  if (!K.view) return;
  K.box([x0, 0, z0], [x1, 0.14, z1], 'wood', 0x9a7a52, { solid: false, uv: 1 });
}
function stack(K, x0, z0, x1, z1, layers, seed) {
  // pallet + crates in layers; the hitbox is the whole stack
  const rnd = lcg(seed), h = 0.14 + layers * 1.18;
  K.solid([x0, 0, z0], [x1, h, z1], h > 2 ? 'tall' : h > 1.1 ? 'medium' : 'low');
  if (!K.view) return;
  pallet(K, x0, z0, x1, z1);
  const nx = Math.max(1, Math.round((x1 - x0) / 1.2)), nz = Math.max(1, Math.round((z1 - z0) / 1.2));
  const cw = (x1 - x0) / nx, cd = (z1 - z0) / nz;
  for (let l = 0; l < layers; l++) for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const a = [x0 + i * cw + 0.02, 0.14 + l * 1.18, z0 + j * cd + 0.02], b = [x0 + (i + 1) * cw - 0.02, 0.14 + (l + 1) * 1.18 - 0.02, z0 + (j + 1) * cd - 0.02];
    const col = [0x8a7a5a, 0x6a7a6a, 0x9a8a6a, 0x5a6a7a][Math.floor(rnd() * 4)];
    K.box(a, b, 'crate', col, { solid: false, uv: 1.2 });
    if (j === 0 && rnd() < 0.55) K.geo('label', colored(turn(panel(cw * 0.75, 0.32, labelUV(Math.floor(rnd() * 8))), 0, -1).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2] - 0.01), 0xffffff));
  }
}
function barrels(K, list) {
  for (const [x, z] of list) {
    K.disc(x, z, 0.39, 1.05);
    if (!K.view) continue;
    if (K.model('hangar_drum', x, 0, z, { body: ['metal', 0xb84a2a], band: ['metal', 0xe8c030], metal: ['metal', 0x3a3a3a] }, x * 2.1 + z)) continue;
    K.geo('metal', colored(at(new THREE.CylinderGeometry(0.4, 0.4, 1.05, 16), x, 0.525, z), (c, px, py) => c.setHex(py > 0.3 && py < 0.42 ? 0xe8c030 : 0xb84a2a)));
    for (const y of [0.1, 0.95]) K.geo('metal', colored(at(new THREE.TorusGeometry(0.4, 0.025, 4, 16).rotateX(Math.PI / 2), x, y, z), 0x3a3a3a));
  }
}
function container(K, x0, z0, x1, z1) {   // cargo container lying along x
  K.solid([x0, 0, z0], [x1, 2.6, z1], 'tall');
  if (!K.view) return;
  if (K.model('hangar_container', (x0 + x1) / 2, 0, (z0 + z1) / 2, { ribs: ['ribs', 0x3a5a7a, 2.6], post: ['metal', 0xe8c030], metal: ['metal', 0x2a3a4a] })) {
    K.geo('label', colored(turn(panel(2.0, 0.7, labelUV(LABEL.bay7)), 0, -1).translate((x0 + x1) / 2, 1.5, z0 - 0.02), 0xffffff));
    return;
  }
  K.box([x0, 0, z0], [x1, 2.6, z1], 'ribs', 0x3a5a7a, { solid: false, uv: 2.6 });
  K.box([x0 - 0.04, 2.5, z0 - 0.04], [x1 + 0.04, 2.62, z1 + 0.04], 'metal', 0x2a3a4a, { solid: false });
  K.geo('label', colored(turn(panel(2.0, 0.7, labelUV(LABEL.bay7)), 0, -1).translate((x0 + x1) / 2, 1.5, z0 - 0.02), 0xffffff));
  for (const x of [x0 + 0.1, x1 - 0.1]) K.box([x - 0.08, 0, z0 - 0.03], [x + 0.08, 2.6, z1 + 0.03], 'metal', 0xe8c030, { solid: false });
}
function cart(K, x0, z0, x1, z1, col) {
  K.solid([x0, 0, z0], [x1, 1.0, z1], 'low');
  if (!K.view) return;
  const big = x1 - x0 > 2.2;
  if (K.model(big ? 'hangar_cart_l' : 'hangar_cart_s', (x0 + x1) / 2, 0, (z0 + z1) / 2, { body: ['metal', col], body2: ['metal', darken(col, 0.15)], dark: ['metal', 0x202226], tire: ['metal', 0x151515], hub: ['metal', 0x8a8a8a], metal: ['metal', 0x8a8a8a] })) return;
  K.box([x0, 0.3, z0], [x1, 1.0, z1], 'metal', col, { solid: false });
  K.box([x0 + 0.05, 0, z0 + 0.05], [x1 - 0.05, 0.3, z1 - 0.05], 'metal', 0x202226, { solid: false });
  for (const [x, z] of [[x0 + 0.25, z0 - 0.02], [x1 - 0.25, z0 - 0.02], [x0 + 0.25, z1 + 0.02], [x1 - 0.25, z1 + 0.02]]) K.geo('metal', colored(at(new THREE.CylinderGeometry(0.17, 0.17, 0.1, 12).rotateX(Math.PI / 2), x, 0.17, z), 0x151515));
  K.box([x0 + 0.1, 1.0, z0 + 0.1], [x0 + 0.5, 1.12, z0 + 0.5], 'metal', 0x8a8a8a, { solid: false });
}

// ------------------------------------------------------------------ ships
// the fighter's pod sections (hangar.py fighter(): z, octa(w, y0, y1, cb, ct)), interpolated in z
const FPOD = [[-3.92, 0.12, 1.33, 1.47, 0.04, 0.04], [-3.8, 0.28, 1.1, 1.72, 0.1, 0.1], [-3.4, 0.52, 0.8, 2.0, 0.08, 0.08], [-2.6, 0.96, 0.25, 2.3, 0.33, 0.2],
  [-2.2, 0.98, 0.25, 2.63, 0.34, 0.38], [1.0, 0.99, 0.25, 2.65, 0.34, 0.38], [2.42, 0.98, 0.26, 2.62, 0.34, 0.38], [2.8, 0.94, 0.32, 2.32, 0.3, 0.2], [3.0, 0.78, 0.5, 2.1, 0.24, 0.2]];
const FPOD_Z = [-3.92, -3.8, -3.6, -3.4, -3.2, -3.0, -2.8, -2.6, -2.4, -2.2, 2.42, 2.6, 2.8, 3.0];
function fpod(z) {
  let i = 0;
  while (i < FPOD.length - 2 && FPOD[i + 1][0] < z) i++;
  const a = FPOD[i], b = FPOD[i + 1], t = Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0])));
  return a.slice(1).map((v, k) => v + (b[k + 1] - v) * t);
}

// Fighter: cockpit pod in the middle, high wing over it, an engine hanging under each wing tip.
function fighter(K, cx, cz) {
  const t = K.team, col = t ? 0x9aa0a8 : 0xc8ccd2, trim = TEAM[t];
  // pod: skid, chamfered body, roof (stacked inside the chamfers)
  K.solid([cx - 0.7, 0, cz - 2.4], [cx + 0.7, 0.7, cz + 2.6], 'tall');
  K.solid([cx - 0.9, 0.7, cz - 2.55], [cx + 0.9, 2.1, cz + 2.75], 'tall');
  K.solid([cx - 0.55, 2.1, cz - 2.2], [cx + 0.55, 2.55, cz + 2.4], 'roof');
  // four S-foils: the lower ones are below head height, the upper inner plates form a wall over
  // the engine stack and the outer plates sit above the jump apex; four engine nacelles as one
  // compact stack per side (the gap between them is too tight to walk through).
  for (const s of [-1, 1]) {
    for (const [x0, x1, y0, y1] of [[0.85, 2.4, 1.50, 1.90], [2.4, 3.8, 1.05, 1.55], [3.8, 5.05, 0.58, 1.12]]) {
      K.solid([cx + Math.min(s * x0, s * x1), y0, cz - 1.1], [cx + Math.max(s * x0, s * x1), y1, cz + 0.9], 'roof');
    }
    K.solid([cx + Math.min(s * 0.85, s * 3.8), 1.79, cz - 1.1], [cx + Math.max(s * 0.85, s * 3.8), 3.36, cz + 0.9], 'tall');
    K.solid([cx + Math.min(s * 3.8, s * 5.05), 2.9, cz - 1.1], [cx + Math.max(s * 3.8, s * 5.05), 3.96, cz + 0.9], 'roof');
    const ex = cx + s * 1.55;
    K.solid([ex - 0.5, 1.1, cz - 1.6], [ex + 0.5, 3.0, cz + 2.8], 'tall');
    K.solid([ex - 0.15, 0, cz + 1.63], [ex + 0.15, 1.2, cz + 1.87], 'low');
  }
  K.solid([cx - 0.15, 0, cz - 3.02], [cx + 0.15, 1.0, cz - 2.78], 'low');
  // nose and tail of the lofted pod (hangar.py): slices, each three boxes inside the chamfered section
  for (let i = 0; i < FPOD_Z.length - 1; i++) {
    const za = FPOD_Z[i], zb = FPOD_Z[i + 1], A = fpod(za), B = fpod(zb);
    const w = Math.min(A[0], B[0]), y0 = Math.max(A[1], B[1]), y1 = Math.min(A[2], B[2]), cb = Math.max(A[3], B[3]), ct = Math.max(A[4], B[4]);
    // At the nose the bevels overlap, leaving no full-width middle section.
    if (y0 + cb < y1 - ct) K.solid([cx - w, y0 + cb, cz + za], [cx + w, y1 - ct, cz + zb], 'tall');
    K.solid([cx - w + cb, y0, cz + za], [cx + w - cb, y0 + cb, cz + zb], 'tall');
    K.solid([cx - w + ct, y1 - ct, cz + za], [cx + w - ct, y1, cz + zb], 'tall');
  }
  K.solid([cx - 0.32, 1.2, cz + 2.94], [cx + 0.32, 2.0, cz + 3.18], 'tall');           // tail exhaust ring
  K.solid([cx - 0.35, 2.55, cz - 0.2], [cx + 0.35, 2.95, cz + 2.0], 'roof');          // spine (on the pod, under the foils)
  if (!K.view) return;
  const roles = { hull: ['plate', col, 3], hull2: ['plate', darken(col, 0.2), 3], metal: ['metal', 0x3a3e44], dark: ['metal', 0x1c1e22], glass: ['glass', 0x2a3a4a], glow: ['glow', ENGINE], trim: ['glow', trim] };
  if (!K.model('hangar_fighter', cx, 0, cz, roles)) {
    // pod: chamfered hull on a skid, canopy, nose
    K.geo('hull', colored(chamfer(1.9, 2.3, 5.4, 0.45).translate(cx, 1.4, cz + 0.1), col));
    K.geo('metal', colored(boxAt([cx - 0.7, 0, cz - 2.4], [cx + 0.7, 0.3, cz + 2.6]), 0x2a2c30));
    K.geo('hull', colored(new THREE.ConeGeometry(0.95, 1.6, 8).rotateX(-Math.PI / 2).rotateZ(Math.PI / 8).scale(1, 1.2, 1).translate(cx, 1.4, cz - 3.4), col));
    K.geo('glass', colored(new THREE.SphereGeometry(0.85, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.9, 0.55, 1.6).translate(cx, 2.5, cz - 1.0), 0x2a3a4a));
    K.geo('hull', colored(boxAt([cx - 0.35, 2.5, cz - 0.2], [cx + 0.35, 3.0, cz + 2.4]), darken(col, 0.1)));       // spine to the wing
    // wing with team stripes and fins
    K.geo('hull', colored(boxAt([cx - 5.0, 2.95, cz - 1.1], [cx + 5.0, 3.2, cz + 1.9]), col));
    for (const s of [-1, 1]) {
      K.geo('glow', colored(boxAt([cx + s * 2.2 - 0.6, 3.205, cz - 0.9], [cx + s * 2.2 + 0.6, 3.21, cz + 1.7]), trim));
      K.geo('hull', colored(face([cx + s * 4.9, 3.2, cz + 0.2], [cx + s * 4.9, 3.2, cz + 1.9], [cx + s * 4.9, 4.6, cz + 2.2], [cx + s * 4.9, 4.6, cz + 1.4], [s, 0, 0]), col));
      K.geo('hull', colored(face([cx + s * 4.9, 3.2, cz + 0.2], [cx + s * 4.9, 3.2, cz + 1.9], [cx + s * 4.9, 4.6, cz + 2.2], [cx + s * 4.9, 4.6, cz + 1.4], [-s, 0, 0]), col));
      // engine: cylinder, intake ring, glowing exhaust, pylon to the wing
      const ex = cx + s * 4.3;
      K.geo('hull', colored(new THREE.CylinderGeometry(0.62, 0.55, 4.8, 14).rotateX(Math.PI / 2).translate(ex, 1.8, cz + 0.4), darken(col, 0.15)));
      K.geo('metal', colored(new THREE.TorusGeometry(0.62, 0.06, 6, 16).translate(ex, 1.8, cz - 2.0), 0x3a3e44));
      K.geo('metal', colored(new THREE.CircleGeometry(0.56, 14).rotateY(Math.PI).translate(ex, 1.8, cz - 1.98), 0x15171a));
      K.geo('glow', colored(new THREE.CircleGeometry(0.42, 14).translate(ex, 1.8, cz + 2.82), ENGINE));
      K.geo('metal', colored(boxAt([ex - 0.12, 2.4, cz - 0.6], [ex + 0.12, 2.96, cz + 1.4]), 0x3a3e44));
      // landing legs (inside the engine hitbox footprint)
      for (const dz of [-1.4, 2.0]) K.geo('metal', colored(at(new THREE.CylinderGeometry(0.06, 0.08, 1.2, 6), ex, 0.6, cz + dz), 0x4a4e54));
      for (const dz of [-1.4, 2.0]) K.geo('metal', colored(at(new THREE.CylinderGeometry(0.22, 0.25, 0.08, 10), ex, 0.04, cz + dz), 0x2a2c30));
    }
    // guns on the wing tips
    for (const s of [-1, 1]) K.geo('metal', colored(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 8).rotateX(Math.PI / 2).translate(cx + s * 5.0, 3.05, cz - 1.9), 0x2a2c30));
  }
  for (const s of [-1, 1]) for (const ey of [1.62, 2.50]) {
    lamp(K, cx + s * 1.55, ey, cz + 2.8, ENGINE, 1.4, 5);
    K.halos.push([P(K, cx + s * 1.55, ey, cz + 2.95), ENGINE]);
  }
}

// Shuttle with wings folded up: fuselage on skids, cockpit to the field, engine block behind.
function shuttle(K, cx, cz) {
  const col = 0xd8dce2;
  // fuselage: chamfered box (stacked boxes inside the chamfers), the slanted nose in two steps
  K.solid([cx - 1.0, 0, cz - 4.0], [cx + 1.0, 0.65, cz + 4.2], 'tall');
  K.solid([cx - 1.45, 0.65, cz - 4.0], [cx + 1.45, 1.5, cz + 4.2], 'tall');
  K.solid([cx - 1.45, 1.5, cz - 3.75], [cx + 1.45, 2.45, cz + 4.2], 'tall');
  K.solid([cx - 1.0, 2.45, cz - 3.5], [cx + 1.0, 2.85, cz + 4.2], 'tall');
  K.solid([cx - 1.05, 0.25, cz + 4.2], [cx + 1.05, 2.45, cz + 5.4], 'tall');
  for (const ex of [-0.55, 0.55]) for (const [a, b] of [[0.42, 0.17], [0.17, 0.42], [0.31, 0.31]]) K.solid([cx + ex - a, 1.35 - b, cz + 5.4], [cx + ex + a, 1.35 + b, cz + 5.85], 'tall');   // engines
  K.solid([cx + 1.455, 0.1, cz - 1.0], [cx + 1.905, 0.18, cz + 0.4], 'low');            // boarding steps
  K.solid([cx + 1.545, 0.18, cz - 1.0], [cx + 1.815, 0.3, cz + 0.4], 'low');
  // folded wings on the roof edges: plates 0.2 thick slanting outward (x = 1.08 + 0.109 (y - 2.9)),
  // planform z -2.6 .. 3.6 at the root, 0.6 .. 3.2 at the top (tools/blender/hangar.py); eight
  // steps that stay inside the slanted plate
  for (const s of [-1, 1]) {
    for (let k = 0; k < 8; k++) {
      const y0 = 2.9 + k * 0.6875, y1 = y0 + 0.6875;
      const xin = 1.08 + 0.109 * (y1 - 2.9), xout = 1.28 + 0.109 * (y0 - 2.9);
      const zf = -2.6 + (y1 - 2.9) * (3.2 / 5.5), zb = 3.6 - (y1 - 2.9) * (0.4 / 5.5);
      K.solid([s > 0 ? cx + xin : cx - xout, y0, cz + zf], [s > 0 ? cx + xout : cx - xin, y1, cz + zb], 'roof');
    }
  }
  K.solid([cx - 0.24, 2.85, cz + 0.6], [cx + 0.24, 9.4, cz + 4.35], 'roof');   // tall central fin (sits on the roof box)
  if (!K.view) return;
  const roles = { hull: ['plate', col, 3], hull2: ['plate', darken(col, 0.22), 3], metal: ['metal', 0x3a3e44], dark: ['metal', 0x1c1e22], glow: ['glow', ENGINE], win: ['glow', 0x7ac0ee], trim: ['glow', TEAM[K.team]] };
  if (!K.model('hangar_shuttle', cx, 0, cz, roles)) {
    K.geo('hull', colored(chamfer(3.0, 2.6, 8.6, 0.6).translate(cx, 1.55, cz), col));
    K.geo('metal', colored(boxAt([cx - 1.2, 0, cz - 3.8], [cx + 1.2, 0.3, cz + 3.8]), 0x2a2c30));
    K.geo('hull', colored(chamfer(2.2, 2.2, 1.3, 0.4).translate(cx, 1.35, cz + 4.85), darken(col, 0.2)));
    // cockpit windows on the slanted nose
    K.geo('hull', colored(face([cx - 1.5, 0.3, cz - 4.3], [cx + 1.5, 0.3, cz - 4.3], [cx + 1.2, 2.85, cz - 3.4], [cx - 1.2, 2.85, cz - 3.4], [0, 0.4, -1]), col));
    K.geo('win', colored(face([cx - 1.0, 1.9, cz - 4.02], [cx + 1.0, 1.9, cz - 4.02], [cx + 0.9, 2.6, cz - 3.62], [cx - 0.9, 2.6, cz - 3.62], [0, 0.4, -1]), 0x9ad8ff));
    // folded wings: tall plates rising from the roof edges, team stripe
    for (const s of [-1, 1]) {
      const base = [[cx + s * 1.1, 2.9, cz - 2.6], [cx + s * 1.1, 2.9, cz + 3.6], [cx + s * 1.7, 8.4, cz + 3.2], [cx + s * 1.6, 8.4, cz + 0.6]];
      K.geo('hull', colored(face(...base, [s, 0.15, 0]), col));
      K.geo('hull', colored(face(...base, [-s, -0.15, 0]), darken(col, 0.15)));
      K.geo('glow', colored(face([cx + s * 1.36, 5.2, cz - 1.2], [cx + s * 1.36, 5.2, cz + 3.4], [cx + s * 1.42, 5.7, cz + 3.37], [cx + s * 1.42, 5.7, cz - 0.9], [s, 0.15, 0]), TEAM[K.team]));
    }
    for (const s of [-1, 1]) {
      K.geo('glow', colored(new THREE.CircleGeometry(0.4, 14).translate(cx + s * 0.55, 1.35, cz + 5.52), ENGINE));
    }
    // boarding steps and a pilot's helmet left on them
    K.geo('metal', colored(boxAt([cx + 1.45, 0, cz - 1.0], [cx + 1.9, 0.3, cz + 0.4]), 0x3a3e44));
  }
  lamp(K, cx, 2.3, cz - 4.6, 0x8ac8ff, 0.8, 4);
  for (const s of [-1, 1]) K.halos.push([P(K, cx + s * 0.55, 1.35, cz + 5.8), ENGINE]);
  lamp(K, cx, 1.4, cz + 6.2, ENGINE, 1.6, 6);
  // a pilot's helmet left on the boarding step
  K.geo('hull', colored(new THREE.SphereGeometry(0.17, 14, 10).scale(1, 1.1, 1.15).translate(cx + 1.65, 0.46, cz - 0.3), 0xf0f0ea));
  K.geo('glass', colored(new THREE.SphereGeometry(0.172, 12, 6, -0.9, 1.8, 1.0, 0.7).scale(1, 1.1, 1.15).translate(cx + 1.65, 0.46, cz - 0.3), 0x101418));
}

// Cargo hauler in the middle (drawn once): hull on four struts, you walk under its belly.
function hauler(K) {
  // hull: five bands of the ellipsoid saucer (half-widths sampled at each band's mid-height)
  for (const [y0, y1, hx, hz] of [[2.95, 3.4, 4.95, 2.21], [3.4, 3.85, 7.49, 3.34], [3.85, 4.55, 8.12, 3.62], [4.55, 5.0, 7.34, 3.27], [5.0, 5.4, 4.48, 2.0]]) K.solid([-hx, y0, -hz], [hx, y1, hz], 'roof');
  K.solid([-10.4, 3.3, -2.65], [-7.9, 5.1, 2.65], 'roof');     // three-nozzle engine bank
  K.solid([-4, 5.1, -1.3], [4, 5.55, 1.3], 'roof');            // top deck
  K.solid([0.75, 5.35, -0.45], [1.6, 6.2, 0.45], 'roof');      // quad turret
  K.solid([5.85, 3.95, 1.85], [8.12, 5.2, 3.45], 'roof');      // offset cockpit
  K.solid([5.9, 3.9, -1.95], [8.12, 4.9, -1.05], 'roof');      // mandibles
  K.solid([5.9, 3.9, 1.05], [8.12, 4.9, 1.95], 'roof');
  for (const [x, z] of [[5.6, 2.5], [-5.6, -2.5], [-5.6, 2.5], [5.6, -2.5]]) K.round(x, z, 0.21, 2.95);
  // pallets under the belly (point-symmetric pair)
  for (const s of [1, -1]) { K.s = s; stack(K, -3.7, 0.4, -1.3, 1.6, 1, 50); }
  K.s = 1;
  if (!K.view) return;
  const col = 0xb8b4aa;
  const roles = { hull: ['plate', col, 4], hull2: ['plate', darken(col, 0.2), 4], metal: ['metal', 0x4a4e54], dark: ['metal', 0x1c1e22], glow: ['glow', ENGINE], win: ['glow', 0xffd8a0], trim: ['glow', TEAM[0]], trimB: ['glow', TEAM[1]] };
  if (!K.model('hangar_hauler', 0, 0, 0, roles)) {
    K.geo('hull', colored(chamfer(7.4, 2.5, 16.4, 0.9).rotateY(Math.PI / 2).translate(0, 4.2, 0), col));
    K.geo('hull', colored(boxAt([-6, 5.4, -2.2], [5, 5.9, 2.2]), darken(col, 0.12)));
    // bridge on the front end, windows lit
    K.geo('hull', colored(chamfer(3.0, 1.6, 3.2, 0.5).rotateY(Math.PI / 2).translate(5.4, 6.6, 0), col));
    K.geo('win', colored(turn(panel(2.2, 0.45, [0, 0.5, 0.5, 0.7]), 1, 0).translate(7.02, 6.85, 0), 0xffd8a0));
    // engines at the back end, glowing
    for (const z of [-2.0, 2.0]) {
      K.geo('hull', colored(new THREE.CylinderGeometry(1.1, 1.25, 2.4, 16).rotateZ(Math.PI / 2).translate(-8.8, 4.2, z), darken(col, 0.25)));
      K.geo('glow', colored(new THREE.CircleGeometry(0.95, 16).rotateY(-Math.PI / 2).translate(-10.02, 4.2, z), ENGINE));
    }
    // greebles on the top, team bands on the flanks
    const rnd = lcg(31);
    for (let i = 0; i < 26; i++) { const x = -6 + rnd() * 11, z = (rnd() - 0.5) * 3.6, w = 0.3 + rnd() * 0.9; K.geo('metal', colored(boxAt([x, 5.9, z], [x + w, 5.9 + 0.1 + rnd() * 0.35, z + 0.3 + rnd() * 0.6]), darken(0x8a8a8a, rnd() * 0.4))); }
    for (const s of [-1, 1]) K.geo('glow', colored(face([-6, 3.6, s * 3.72], [6, 3.6, s * 3.72], [6, 3.85, s * 3.72], [-6, 3.85, s * 3.72], [0, 0, s]), TEAM[s > 0 ? 0 : 1]));
    // struts and the belly: cargo door and lights shining down
    for (const [x, z] of [[5.6, 2.5], [-5.6, -2.5], [-5.6, 2.5], [5.6, -2.5]]) {
      K.geo('metal', colored(at(new THREE.CylinderGeometry(0.22, 0.3, 2.95, 10), x, 1.47, z), 0x4a4e54));
      K.geo('metal', colored(at(new THREE.CylinderGeometry(0.55, 0.62, 0.14, 12), x, 0.07, z), 0x2a2c30));
    }
    K.geo('metal', colored(boxAt([-3, 2.94, -1.6], [3, 2.96, 1.6]), 0x3a3e44));
    for (const [x, z] of [[-4, 0], [4, 0], [0, 2.4], [0, -2.4]]) {
      K.geo('glow', colored(boxAt([x - 0.5, 2.9, z - 0.12], [x + 0.5, 2.93, z + 0.12]), STRIP));
    }
  }
  lamp(K, 8.15, 4.7, 2.55, AMBER, 1.2, 6);
  for (const z of [-1.85, 0.0, 1.85]) K.halos.push([new THREE.Vector3(-10.3, 4.2, z), ENGINE, true]);
  lamp(K, -10.9, 4.2, 0, ENGINE, 3, 10);
  // belly lights shining down
  for (const [x, z] of [[-4, 0], [4, 0], [0, 2.4], [0, -2.4]]) {
    K.geo('glow', colored(boxAt([x - 0.5, 2.86, z - 0.12], [x + 0.5, 2.88, z + 0.12]), STRIP));
    lamp(K, x, 2.6, z, STRIP, 1.4, 6);
    K.beams.push({ p: new THREE.Vector3(x, 2.86, z), d: new THREE.Vector3(0, -1, 0), L: 2.86, r0: 0.35, R: 1.3, col: new THREE.Color(STRIP).multiplyScalar(0.12) });
  }
  // a rubber duck sits on the hull (someone lost a bet)
  K.geo('paint', colored(new THREE.SphereGeometry(0.16, 10, 8).scale(1.2, 0.9, 1).translate(1.5, 6.04, 0.8), 0xf8d020));
  K.geo('paint', colored(new THREE.SphereGeometry(0.1, 10, 8).translate(1.64, 6.22, 0.8), 0xf8d020));
  K.geo('paint', colored(new THREE.ConeGeometry(0.04, 0.09, 6).rotateZ(-Math.PI / 2).translate(1.77, 6.2, 0.8), 0xf08020));
}

// ------------------------------------------------------------------ hall
function walls(K) {
  K.solid([-31, 0, 20], [31, ROOF, 21.5], 'tall');
  for (let x = -27; x <= 27; x += 6) K.solid([x - 0.25, 0, 19.6], [x + 0.25, ROOF, 20], 'tall');   // wall pillars
  for (const s of [-1, 1]) K.solid([s * 30 - 0.5, 0, 19.0], [s * 30 + 0.5, ROOF, 20], 'tall');   // mouth frame pillars
  // force fields across the hangar mouths (both short walls)
  K.solid([29.8, 0, 0], [31, 12, 20], 'net');
  K.solid([-31, 0, 0], [-29.8, 12, 20], 'net');
  if (!K.view) return;
  // north wall: ribbed panels, the big blast door, the control room above the spawn
  K.geo('wall', colored(worldUV(face([-30, 0, 20], [30, 0, 20], [30, ROOF, 20], [-30, ROOF, 20], [0, 0, -1]), 4), 0x8a9098));
  for (let x = -27; x <= 27; x += 6) K.box([x - 0.25, 0, 19.6], [x + 0.25, ROOF, 20], 'metal', 0x4a4e56, { solid: false });
  // Keep the artwork upright on both ends of the bay.
  K.geo('door', colored(turn(panel(14, 9.48), 0, -1).translate(0, 4.76, 19.9), 0xffffff));
  K.box([-7.4, 9.5, 19.5], [7.4, 10.1, 20], 'metal', 0x2a2c30, { solid: false });
  K.box([-11, 6.4, 19.2], [11, 6.7, 20], 'metal', 0x3a3e44, { solid: false });
  K.geo('win', colored(turn(panel(20, 2.6), 0, -1).translate(0, 11.9, 19.95), 0xffffff));
  K.box([-10.4, 10.3, 19.3], [10.4, 10.6, 20], 'metal', 0x2a2c30, { solid: false });
  for (let x = -10; x <= 10; x += 2.5) K.box([x - 0.08, 10.6, 19.85], [x + 0.08, 13.2, 19.95], 'metal', 0x2a2c30, { solid: false });
  lamp(K, 0, 11.5, 18.5, AMBER, 2.4, 12);
  K.geo('label', colored(turn(panel(5.2, 1.4, labelUV(K.team ? LABEL.bravo : LABEL.alpha)), 0, -1).translate(-16, 8, 19.9), 0xffffff));
  K.geo('label', colored(turn(panel(5.2, 1.4, labelUV(LABEL.bay7)), 0, -1).translate(16, 8, 19.9), 0xffffff));
  // pipe runs along the wall (with valves) and conduits up the pillars
  for (const [y, r, col] of [[3.4, 0.16, 0x6a5a4a], [3.85, 0.1, 0x5a6470], [12.3, 0.22, 0x5a5048]]) {
    for (const [x0, x1] of [[-29.5, -7.8], [7.8, 29.5]]) K.geo('metal', colored(new THREE.CylinderGeometry(r, r, x1 - x0, 10).rotateZ(Math.PI / 2).translate((x0 + x1) / 2, y, 19.8 - r), col));
  }
  for (const x of [-24, -12, 12, 24]) {
    K.geo('metal', colored(at(new THREE.CylinderGeometry(0.24, 0.24, 0.3, 10).rotateZ(Math.PI / 2), x, 3.4, 19.62), 0xb84a2a));
    K.geo('metal', colored(at(new THREE.CylinderGeometry(0.07, 0.07, ROOF - 0.5, 8), x + 1.0, (ROOF - 0.5) / 2, 19.85), 0x3a3e44));
  }
  // red alarm lights beside the door
  for (const x of [-8.3, 8.3]) { K.geo('glow', colored(at(new THREE.SphereGeometry(0.22, 10, 6), x, 9.2, 19.7), 0xff3020)); K.beacons.push(P(K, x, 9.2, 19.5)); }
  // mouth frames at both short ends: pillars, lintel, hazard edges
  for (const s of [-1, 1]) {
    const x = s * 30;
    K.box([x - 0.5, 0, 19.0], [x + 0.5, ROOF, 20.6], 'metal', 0x4a4e56, { solid: false });
    K.box([x - 0.6, 12, -0.01], [x + 0.6, ROOF, 20.6], 'wall', 0x7a8088, { solid: false, uv: 4 });
    K.box([x - 0.62, 11.6, 0], [x + 0.62, 12.0, 19.0], 'hazard', 0xffffff, { solid: false, uv: 1 });
    K.geo('field', colored(turn(panel(19, 11.6), -s, 0).translate(x, 5.8, 9.5), 0x5ab8ff));
    for (const y of [0.12, 11.48]) K.geo('glow', colored(boxAt([x - 0.06, y - 0.045, 0], [x + 0.06, y + 0.045, 19]), ENGINE));
    K.beacons.push(P(K, x - s * 0.7, 11.2, 18.4));
    K.geo('glow', colored(at(new THREE.SphereGeometry(0.2, 10, 6), x - s * 0.7, 11.2, 18.4), 0xff3020));
    lamp(K, x - s * 2, 4, 9, 0x5ab8ff, 2.2, 10);
  }
  // roof: plates, trusses, light strips with soft beams
  K.geo('ceiling', colored(worldUV(face([-31, ROOF, 0], [31, ROOF, 0], [31, ROOF, 21], [-31, ROOF, 21], [0, -1, 0]), 4), 0x6a7078));
  for (let x = -24; x <= 24; x += 8) K.box([x - 0.25, ROOF - 1.4, 0], [x + 0.25, ROOF, 20], 'truss', 0x4a4e56, { solid: false });
  for (const z of [4, 12]) K.box([-30, ROOF - 0.9, z - 0.2], [30, ROOF - 0.5, z + 0.2], 'truss', 0x4a4e56, { solid: false });
  for (const x of [-22, -11, 0, 11, 22]) for (const z of [6, 14]) {
    K.geo('glow', colored(boxAt([x - 2.2, ROOF - 1.55, z - 0.18], [x + 2.2, ROOF - 1.45, z + 0.18]), STRIP));
    lamp(K, x, ROOF - 2.2, z, STRIP, 2.6, 18, { wrap: 0.2 });
    K.beams.push({ p: P(K, x, ROOF - 1.6, z), d: new THREE.Vector3(0, -1, 0), L: 13, r0: 1.4, R: 3.6, col: new THREE.Color(STRIP).multiplyScalar(0.035) });
  }
  // gantry crane over the hall with a hook block
  K.box([-30, 12.6, 8.6], [30, 13.2, 9.2], 'hazard', 0xffffff, { solid: false, uv: 1 });
  K.box([-3, 11.6, 8.4], [-1.4, 12.6, 9.4], 'metal', 0xc89a30, { solid: false });
  K.geo('metal', colored(at(new THREE.CylinderGeometry(0.03, 0.03, 4, 4), -2.2, 9.6, 8.9), 0x2a2a2a));
  K.geo('metal', colored(boxAt([-2.6, 7.2, 8.6], [-1.8, 7.6, 9.2]), 0xc89a30));
}

function floor(K) {
  if (!K.view) return;
  // Taxi lanes and inset approach lights. The painted stripes share the deck's UVs and splats.
  const stripe = (x, z, w, d, color) => {
    const g = new THREE.PlaneGeometry(w, d, Math.ceil(w), Math.ceil(d)).rotateX(-Math.PI / 2).translate(x, 0.009, z);
    K.geo('floor', colored(worldUV(g, 4), color));
  };
  for (const s of [-1, 1]) {
    stripe(s * 2.24, 11.4, 0.19, 13.6, 0xffc553);
    stripe(s * 2.48, 11.4, 0.06, 13.6, 0xffedc4);
    stripe(s * 5.25, 4.5, 6.2, 0.16, 0xffc553);
    for (let i = 0; i < 6; i++) {
      const z = 5.4 + i * 2.25;
      stripe(s * 1.91, z, 0.24, 0.86, 0x282e37);
      K.geo('glow', colored(new THREE.PlaneGeometry(0.1, 0.68).rotateX(-Math.PI / 2).translate(s * 1.91, 0.021, z), i % 3 ? TEAM[K.team] : STRIP));
    }
  }
  // landing circle near the spawn, guide lights along the lanes
  const ring = new THREE.RingGeometry(3.4, 3.7, 48).rotateX(-Math.PI / 2).translate(-15, 0.012, 8.5);
  K.geo('glow', colored(ring, darken(TEAM[K.team], 0.35)));
  for (let x = -28; x <= 28; x += 2) for (const z of [0.0, 18.8]) {
    if (z === 0 && K.s < 0) continue;
    K.geo('glow', colored(boxAt([x - 0.1, 0, z - 0.05], [x + 0.1, 0.02, z + 0.05]), z ? AMBER : 0x5ab8ff));
  }
  // hazard stripes along the spawn line and at the mouths
  K.geo('stripe', colored(boxAt([-12, 0, 18.4], [12, 0.008, 18.9]), 0xffffff));
  for (const x of [-29, 29]) K.geo('stripe', colored(boxAt([x - 0.25, 0, 0], [x + 0.25, 0.008, 19]), 0xffffff));
}

// The robot that keeps the hangar tidy (Easter egg): drives round the hauler and beeps a light.
function buildRobot(M) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.5, 14), M.robot); body.position.y = 0.4;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.robotHead); head.position.y = 0.65;
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), M.robotEye); eye.position.set(0, 0.76, -0.18);
  const tread = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.42), M.robotDark); tread.position.y = 0.08;
  g.add(body, head, eye, tread);
  g.userData.eye = eye;
  return g;
}

function layout(K) {
  for (const s of [1, -1]) {
    K.s = s;
    walls(K); floor(K);
    fighter(K, -15, 8.5);
    shuttle(K, 17.5, 9);
    // spawn cover
    stack(K, -7.3, 12.9, -4.9, 14.1, 1, 11);
    crate(K, 5.3, 12.6, 6.7, 13.8, 1.55, 0x6a7a6a, LABEL.fragile, 'medium');
    crate(K, -1.6, 9.2, 1.6, 9.8, 1.05, 0x4a4e56, -1, 'low');
    // the floor in between
    stack(K, -25.4, 13.2, -22.6, 15.8, 2, 12);
    crate(K, -9.2, 2.4, -6.8, 3.8, 1.55, 0x8a7a5a, LABEL.up, 'medium');
    stack(K, 7.2, 3.9, 9.8, 5.1, 1, 13);
    container(K, 21.8, 2.6, 26.2, 4.8);
    barrels(K, [[22.8, 15.6], [23.7, 16.3], [22.9, 16.9]]);
    cart(K, 10.8, 13.0, 12.6, 14.0, 0xc89a30);
    cart(K, -27.4, 5.0, -24.8, 6.6, 0xb84a2a);
    crate(K, 12.3, 0.8, 13.7, 2.2, 1.5, 0x5a6a7a, LABEL.notdroid, 'medium');
    crate(K, 1.2, 5.7, 3.8, 6.3, 1.05, 0x4a4e56, -1, 'low');
  }
  K.s = 1;
  hauler(K);
}

// ------------------------------------------------------------------ arena
export function createHangar() {
  const occ = new Occluders();
  occ.bounds = { minX: -HX, maxX: HX, minZ: -HZ, maxZ: HZ };
  const K = new Kit(occ, false);
  layout(K);
  const spawns = [];
  const V = (x, z) => new THREE.Vector3(x, 0, z);
  for (const [x, z] of [[0, 16.6], [-2.6, 16.6], [2.6, 16.6], [-5.2, 16.6], [5.2, 16.6], [-8.4, 16.8], [8.4, 16.4], [-3.4, 12.6], [3.6, 12.4]]) {
    spawns.push({ team: 0, pos: V(x, z), yaw: 0 });
    spawns.push({ team: 1, pos: V(-x, -z), yaw: Math.PI });
  }
  spawns.forEach((s, i) => { s.index = i; });
  return { occluders: occ, shapes: [], spawns, field: { halfX: HX, halfZ: HZ, wallH: ROOF }, kit: 'blaster' };
}

// ------------------------------------------------------------------ view
const MATS = new WeakMap();
function hangarMaterials() {
  if (MATS.has(hangarMaterials)) return MATS.get(hangarMaterials);
  const T = textures();
  const std = (o) => bakedMaterial(new THREE.MeshStandardMaterial(o));
  const add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false };
  const m = {
    floor: std({ map: T.floor, vertexColors: true, roughness: 0.42, metalness: 0.25 }),
    wall: std({ map: T.wall, vertexColors: true, roughness: 0.6, metalness: 0.3 }),
    ceiling: std({ map: T.wall, vertexColors: true, roughness: 0.7, metalness: 0.2 }),
    truss: std({ vertexColors: true, roughness: 0.5, metalness: 0.4 }),
    door: std({ map: T.door, vertexColors: true, roughness: 0.55, metalness: 0.3 }),
    metal: std({ map: T.grime, vertexColors: true, roughness: 0.55, metalness: 0.3 }),
    hull: std({ map: T.hull, vertexColors: true, roughness: 0.5, metalness: 0.15 }),
    plate: std({ map: T.plate, vertexColors: true, roughness: 0.42, metalness: 0.3 }),
    crate: std({ map: T.crate, vertexColors: true, roughness: 0.7 }),
    ribs: std({ map: T.ribs, vertexColors: true, roughness: 0.55, metalness: 0.35 }),
    wood: std({ map: T.wood, vertexColors: true, roughness: 0.85 }),
    hazard: std({ map: T.hazard, vertexColors: true, roughness: 0.6 }),
    stripe: std({ map: T.hazard, vertexColors: true, roughness: 0.6 }),
    label: std({ map: T.labels, vertexColors: true, roughness: 0.7, transparent: true, alphaTest: 0.3 }),
    paint: std({ vertexColors: true, roughness: 0.4 }),
    glass: std({ vertexColors: true, roughness: 0.08, metalness: 0.6 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    win: new THREE.MeshBasicMaterial({ map: T.win, vertexColors: true, toneMapped: false }),
    field: new THREE.MeshBasicMaterial({ map: T.field, vertexColors: true, ...add, side: THREE.DoubleSide, opacity: 0.55 }),
    sky: new THREE.MeshBasicMaterial({ map: T.space, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false }),
    planet: new THREE.MeshBasicMaterial({ map: T.planet, fog: false, toneMapped: false }),
    halo: new THREE.PointsMaterial({ map: T.dot, size: 1.4, vertexColors: true, ...add, fog: false }),
    beacon: new THREE.MeshBasicMaterial({ map: T.beacon, color: 0xff3020, ...add, side: THREE.DoubleSide, fog: false }),
    robot: new THREE.MeshStandardMaterial({ color: 0xe8e4dc, roughness: 0.4 }),
    robotHead: new THREE.MeshStandardMaterial({ color: 0x8a96a8, roughness: 0.3, metalness: 0.6 }),
    robotDark: new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.7 }),
    robotEye: new THREE.MeshBasicMaterial({ color: 0x5ad8ff, toneMapped: false }),
    ship: new THREE.MeshStandardMaterial({ color: 0xb8bcc4, roughness: 0.5, metalness: 0.3, fog: false }),
    engine: new THREE.MeshBasicMaterial({ color: ENGINE, toneMapped: false, fog: false }),
  };
  MATS.set(hangarMaterials, m);
  return m;
}

export function buildHangarView(arena) {
  const M = hangarMaterials();
  const group = new THREE.Group();
  group.name = 'arena';
  const scratch = new Occluders();
  const K = new Kit(scratch, true);
  Object.assign(K, { lamps: [], halos: [], beams: [], beacons: [] });
  layout(K);
  ground(K.b);
  const ao = boxAO(scratch.boxes, { floorK: 0.45, roofK: 0.55 });
  buildBuckets(group, K.b, M, { lamps: K.lamps, boxes: scratch.boxes, ao }, {
    cast: { floor: false, label: false, field: false, stripe: false, ceiling: false, truss: false }, unlit: ['glow', 'win', 'field'], order: { field: 2 },
  });
  group.add(beamMesh(K.beams));
  {   // halos
    const g = new THREE.BufferGeometry(), c = new THREE.Color();
    g.setAttribute('position', new THREE.Float32BufferAttribute(K.halos.flatMap(([p]) => [p.x, p.y, p.z]), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(K.halos.flatMap(([, col]) => c.set(col).multiplyScalar(0.5).toArray()), 3));
    const o = new THREE.Points(g, M.halo); o.frustumCulled = false; o.renderOrder = 4; group.add(o);
  }
  // rotating beacon beams (red), the space outside, the planet, passing ships, the robot
  const beacons = K.beacons.map((p, i) => {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.9).translate(1.6, 0, 0), M.beacon);
    b.position.copy(p); b.renderOrder = 3; group.add(b);
    return { b, ph: i * 1.3 };
  });
  const sky = skyDome(M.sky);
  const planet = new THREE.Mesh(new THREE.SphereGeometry(46, 48, 24), M.planet);
  planet.position.set(-150, 8, -40);
  planet.rotation.z = 0.3;
  sky.add(planet);
  const ring = new THREE.Mesh(new THREE.RingGeometry(58, 84, 64), new THREE.MeshBasicMaterial({ color: 0xc8b89a, transparent: true, opacity: 0.45, side: THREE.DoubleSide, fog: false, toneMapped: false, depthWrite: false }));
  ring.position.copy(planet.position); ring.rotation.set(1.25, 0.2, 0.3);
  sky.add(ring);
  group.add(sky);
  const ships = [0, 1, 2].map((i) => {
    const s = new THREE.Group();
    const hullG = new THREE.ConeGeometry(1.6, 7, 6).rotateX(Math.PI / 2);
    s.add(new THREE.Mesh(hullG, M.ship));
    for (const x of [-1.4, 1.4]) { const e = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 2.4, 8).rotateX(Math.PI / 2), M.ship); e.position.set(x, 0, 2.4); s.add(e); const f = new THREE.Mesh(new THREE.CircleGeometry(0.45, 10), M.engine); f.position.set(x, 0, 3.62); s.add(f); }
    s.scale.setScalar(1 + i * 0.6);
    group.add(s);
    return { s, ph: i * 13, side: i % 2 ? 1 : -1, y: 14 + i * 9, dist: 70 + i * 40 };
  });
  const robot = buildRobot(M);
  robot.traverse((o) => { if (o.isMesh) o.name = 'robot'; });   // a moving actor: no hitbox, like the players
  group.add(robot);

  const update = (dt, t) => {
    beacons.forEach(({ b, ph }) => { b.rotation.set(0, t * 3 + ph, 0); });
    if (M.field.map) { M.field.map.offset.x = t * 0.05; M.field.map.offset.y = -t * 0.11; }
    M.field.opacity = 0.42 + 0.08 * Math.sin(t * 2.3);
    ships.forEach((o) => {   // fly past outside the mouths, one after another
      const u = ((t + o.ph) % 40) / 40;
      const z = -160 + u * 320;
      o.s.position.set(o.side * o.dist, o.y + Math.sin(u * 6) * 2, z * o.side);
      o.s.rotation.set(0, o.side > 0 ? Math.PI : 0, Math.sin(u * 5) * 0.15);
    });
    // robot: an oval round the hauler's struts, eye blinking
    const a = t * 0.12;
    robot.position.set(Math.cos(a) * 7.0, 0, Math.sin(a) * 4.6);
    robot.rotation.y = -a - Math.PI;
    robot.userData.eye.material.color.setHex(Math.sin(t * 5) > 0.6 ? 0xff5a3a : 0x5ad8ff);
    planet.rotation.y = t * 0.004;
  };
  const env = {
    background: 0x04060a, fog: { color: 0x465777, near: 17, far: 122 }, exposure: 1.55,
    hemi: { sky: 0xbdd7f9, ground: 0x736577, intensity: 1.38 },
    sun: { color: 0xeef4ff, intensity: 2.1, dir: KEY_DIR, dist: 60, box: [-36, 36, 26, -26], near: 10, far: 120, bias: -0.0005, normalBias: 0.04, needsShadow: true, key: true },
    fill: { color: 0x8aa8ff, intensity: 0.55, pos: [-30, 8, 0] },
    lamps: [
      { pos: new THREE.Vector3(0, 2.6, 2.4), color: STRIP, intensity: 12, dist: 9 },
      { pos: new THREE.Vector3(0, 2.6, -2.4), color: STRIP, intensity: 12, dist: 9 },
    ],
    decalAmbient: 0.85,
  };
  update(0, 0);   // ships out in space and the robot on its round before the first frame
  group.userData = { lampSpots: [], sky, field: arena.field, sunDir: KEY_DIR, env, paintable: [M.floor], update, weapons: 'blaster' };
  return group;
}

// Deck plates inside, the landing platform beyond the mouths.
function ground(B) {
  const g = new THREE.PlaneGeometry(86, 44, 86, 44).rotateX(-Math.PI / 2);
  worldUV(g, 4);
  B.push('floor', colored(g, (c, x, y, z) => {
    const out = Math.abs(x) > 30;
    c.setHex(out ? 0x4a4c50 : 0x74777c);
    if (!out && Math.abs(z) < 4 && Math.abs(x) < 9) c.setHex(0x5e6064);   // darker under the hauler
  }));
}

// ------------------------------------------------------------------ textures
function textures() {
  const T = {};
  const blob = (g, x, y, r, col) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
  T.floor = canvasTexture(512, 512, (g, w, h) => {
    const rnd = lcg(3);
    g.fillStyle = '#a8a8a8'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) {
      const v = 160 + rnd() * 30; g.fillStyle = `rgb(${v},${v},${v + 2})`; g.fillRect(c * 256 + 3, r * 256 + 3, 250, 250);
      g.strokeStyle = 'rgba(40,44,50,0.7)'; g.lineWidth = 3; g.strokeRect(c * 256 + 2, r * 256 + 2, 252, 252);
      for (const [x, y] of [[14, 14], [242, 14], [14, 242], [242, 242]]) { g.fillStyle = '#6a6e74'; g.beginPath(); g.arc(c * 256 + x, r * 256 + y, 4, 0, 7); g.fill(); }
      const px = c * 256, py = r * 256;
      g.fillStyle = 'rgba(255,255,255,0.48)'; g.fillRect(px + 5, py + 5, 246, 2); g.fillRect(px + 5, py + 5, 2, 246);
      g.fillStyle = 'rgba(44,52,62,0.4)'; g.fillRect(px + 6, py + 248, 244, 3);
      // Recessed lifting sockets at the edges, leaving the middle of the plate clear.
      for (const x of [px + 22, px + 214]) {
        g.fillStyle = '#d4d7da'; g.fillRect(x, py + 105, 20, 48);
        g.fillStyle = '#656d78'; g.fillRect(x, py + 104, 20, 47);
        g.fillStyle = '#313743'; g.fillRect(x + 4, py + 108, 12, 34);
        g.fillStyle = '#a1a7aa'; g.fillRect(x + 4, py + 123, 12, 7);
      }
    }
    for (let i = 0; i < 40; i++) blob(g, rnd() * w, rnd() * h, 20 + rnd() * 50, 'rgba(40,40,40,0.12)');
    for (let i = 0; i < 9; i++) blob(g, rnd() * w, rnd() * h, 14 + rnd() * 30, 'rgba(20,16,10,0.35)');   // oil stains
    for (let i = 0; i < 4; i++) blob(g, rnd() * w, rnd() * h, 40 + rnd() * 40, 'rgba(10,8,6,0.22)');     // scorch marks
    for (let i = 0; i < 30; i++) { g.strokeStyle = `rgba(255,255,255,${rnd() * 0.15})`; g.beginPath(); const x = rnd() * w, y = rnd() * h; g.moveTo(x, y); g.lineTo(x + rnd() * 60 - 30, y + rnd() * 6); g.stroke(); }
  });
  T.wall = canvasTexture(512, 512, (g, w, h) => {
    const rnd = lcg(5);
    g.fillStyle = '#8a8c90'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) {
      const v = 120 + rnd() * 45; g.fillStyle = `rgb(${v},${v + 2},${v + 5})`; g.fillRect(c * 256 + 4, r * 128 + 4, 248, 120);
      g.fillStyle = 'rgba(30,34,40,0.45)'; g.fillRect(c * 256 + 20, r * 128 + 50, 60, 8);
      for (let k = 0; k < 6; k++) g.fillRect(c * 256 + 180, r * 128 + 22 + k * 12, 50, 5);                 // vent slots
      g.strokeStyle = 'rgba(20,22,26,0.5)'; g.lineWidth = 2; g.strokeRect(c * 256 + 120, r * 128 + 30, 40, 60);
    }
    for (let i = 0; i < 26; i++) { const x = rnd() * w, y = rnd() * h * 0.6; const gr = g.createLinearGradient(0, y, 0, y + 140); gr.addColorStop(0, 'rgba(30,24,18,0.3)'); gr.addColorStop(1, 'rgba(30,24,18,0)'); g.fillStyle = gr; g.fillRect(x, y, 4 + rnd() * 10, 140); }
  });
  T.door = canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#6a7078'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 64) { g.fillStyle = 'rgba(20,24,30,0.5)'; g.fillRect(0, y, w, 6); }
    g.fillStyle = '#2a2c30'; g.fillRect(w / 2 - 4, 0, 8, h);
    for (let x = -h; x < w; x += 48) { g.fillStyle = '#e8c030'; g.beginPath(); g.moveTo(x, h); g.lineTo(x + 24, h); g.lineTo(x + 24 + 40, h - 40); g.lineTo(x + 40, h - 40); g.fill(); }
    g.fillStyle = '#1a1a1a'; g.fillRect(0, h - 40, w, 2);
    g.fillStyle = '#d8dfe3'; g.textAlign = 'center'; g.font = '900 194px Arial';
    g.fillText('0', 180, 364); g.fillText('7', 332, 364);
    g.fillStyle = '#344153'; g.fillRect(0, 384, w, 46);
    g.fillStyle = '#ffcb68'; g.font = 'bold 21px Arial'; g.fillText('KEEP CLEAR', 180, 414); g.fillText('KEEP CLEAR', 332, 414);
  }, { repeat: false });
  // clean painted panels for the Blender ships: large plates, fine seams with a lit edge, rivets
  T.plate = canvasTexture(512, 512, (g, w, h) => {
    const rnd = lcg(19);
    g.fillStyle = '#d6d6d2'; g.fillRect(0, 0, w, h);
    const split = (x, y, pw, ph, d) => {
      if (d > 0 && (pw > 150 || ph > 150) && rnd() < 0.85) {
        if (pw > ph) { const c = Math.round(pw * (0.35 + rnd() * 0.3)); split(x, y, c, ph, d - 1); split(x + c, y, pw - c, ph, d - 1); }
        else { const c = Math.round(ph * (0.35 + rnd() * 0.3)); split(x, y, pw, c, d - 1); split(x, y + c, pw, ph - c, d - 1); }
        return;
      }
      const v = 206 + Math.round((rnd() - 0.5) * 14);
      g.fillStyle = `rgb(${v},${v},${v - 3})`; g.fillRect(x + 1, y + 1, pw - 2, ph - 2);
      g.fillStyle = 'rgba(40,42,46,0.55)'; g.fillRect(x, y, pw, 1.5); g.fillRect(x, y, 1.5, ph);
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x + 1.5, y + 1.5, pw - 3, 1); g.fillRect(x + 1.5, y + 1.5, 1, ph - 3);
      g.fillStyle = 'rgba(60,62,66,0.45)';
      if (rnd() < 0.6) for (let i = 8; i < pw - 6; i += 14) { g.beginPath(); g.arc(x + i, y + 6, 1.3, 0, 7); g.fill(); g.beginPath(); g.arc(x + i, y + ph - 6, 1.3, 0, 7); g.fill(); }
      if (rnd() < 0.25) { g.fillStyle = 'rgba(30,32,36,0.18)'; g.fillRect(x + pw * 0.2, y + ph * 0.3, pw * 0.25, 3); }
    };
    split(0, 0, w, h, 6);
  });
  T.hull = canvasTexture(512, 512, (g, w, h) => {
    const rnd = lcg(7);
    g.fillStyle = '#c4c2bc'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) { const x = rnd() * w, y = rnd() * h, pw = 30 + rnd() * 120, ph = 20 + rnd() * 80, v = 170 + rnd() * 50; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, pw, ph); g.strokeStyle = 'rgba(60,60,60,0.35)'; g.strokeRect(x, y, pw, ph); }
    for (let i = 0; i < 25; i++) blob(g, rnd() * w, rnd() * h, 20 + rnd() * 40, 'rgba(90,80,60,0.2)');
    for (let i = 0; i < 8; i++) blob(g, rnd() * w, rnd() * h, 25 + rnd() * 45, 'rgba(20,16,12,0.3)');    // blaster scorch
    for (let i = 0; i < 40; i++) { const x = rnd() * w, y = rnd() * h; g.strokeStyle = 'rgba(40,36,30,0.25)'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd() * 6 - 3, y + 30 + rnd() * 60); g.stroke(); }
  });
  T.crate = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#c8c8c8'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(40,40,40,0.55)'; g.lineWidth = 8; g.strokeRect(6, 6, w - 12, h - 12);
    g.lineWidth = 5; g.beginPath(); g.moveTo(10, 10); g.lineTo(w - 10, h - 10); g.moveTo(w - 10, 10); g.lineTo(10, h - 10); g.stroke();
    const r = lcg(19); g.fillStyle = 'rgba(0,0,0,0.08)'; for (let i = 0; i < 300; i++) g.fillRect(r() * w, r() * h, 3, 3);
  });
  T.grime = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(29);
    g.fillStyle = '#d0d0d0'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 30; i++) blob(g, rnd() * w, rnd() * h, 10 + rnd() * 40, `rgba(40,34,28,${0.1 + rnd() * 0.2})`);
    for (let i = 0; i < 20; i++) { g.fillStyle = `rgba(255,255,255,${rnd() * 0.15})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 20, 1); }
  });
  T.ribs = canvasTexture(256, 256, (g, w, h) => {
    for (let x = 0; x < w; x += 32) { const gr = g.createLinearGradient(x, 0, x + 32, 0); gr.addColorStop(0, '#9a9a9a'); gr.addColorStop(0.5, '#e8e8e8'); gr.addColorStop(1, '#8a8a8a'); g.fillStyle = gr; g.fillRect(x, 0, 32, h); }
  });
  T.wood = canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#c8a878'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) { g.fillStyle = 'rgba(60,40,20,0.5)'; g.fillRect(0, y, w, 4); }
  });
  T.hazard = canvasTexture(256, 64, (g, w, h) => {
    g.fillStyle = '#1a1a1a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e8c030';
    for (let x = -64; x < w + 64; x += 64) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 32, h); g.lineTo(x + 64, 0); g.lineTo(x + 32, 0); g.fill(); }
  });
  T.labels = canvasTexture(1024, 256, (g) => {
    const cell = (k) => [(k % 4) * 256, Math.floor(k / 4) * 128];
    const stencil = (k, lines, col = '#1a1a1a', size = 36) => {
      const [x, y] = cell(k); g.fillStyle = col; g.font = `bold ${size}px "Arial Black", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      lines.forEach((l, i) => g.fillText(l, x + 128, y + 64 + (i - (lines.length - 1) / 2) * (size + 4)));
    };
    g.clearRect(0, 0, 1024, 256);
    stencil(LABEL.bay7, ['BAY 7'], '#e8e8e8', 64);
    stencil(LABEL.fragile, ['FRAGILE', 'HYPERDRIVE PARTS'], '#b82a1a', 26);
    stencil(LABEL.up, ['↑ THIS SIDE UP ↑'], '#1a1a1a', 28);
    stencil(LABEL.notdroid, ['NOT A ROBOT', 'IN THIS BOX'], '#1a1a1a', 26);
    stencil(LABEL.fuel, ['FUEL', 'NO OPEN FLAMES'], '#b82a1a', 28);
    { const [x, y] = cell(LABEL.alpha); g.fillStyle = '#2a6ad8'; g.fillRect(x + 8, y + 16, 240, 96); stencil(LABEL.alpha, ['ALPHA'], '#ffffff', 56); }
    { const [x, y] = cell(LABEL.bravo); g.fillStyle = '#d83a2a'; g.fillRect(x + 8, y + 16, 240, 96); stencil(LABEL.bravo, ['BRAVO'], '#ffffff', 56); }
    stencil(LABEL.parts, ['SPARE PARTS', 'DO NOT STACK'], '#1a1a1a', 26);
  }, { repeat: false });
  T.win = canvasTexture(1024, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#ffe0a8'); gr.addColorStop(1, '#c87a2a');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const rnd = lcg(9);
    g.fillStyle = 'rgba(30,20,10,0.75)';
    for (let i = 0; i < 6; i++) { const x = 30 + rnd() * (w - 60); g.beginPath(); g.arc(x, h * 0.48, 8, 0, 7); g.fill(); g.fillRect(x - 14, h * 0.48 + 7, 28, h); }
    g.fillStyle = '#322a2b'; g.fillRect(0, 98, w, 30);
    for (let i = 0; i < 8; i++) {
      const x = i * 128;
      g.fillStyle = '#fff6db'; g.fillRect(x + 14, 7, 100, 5);
      g.fillStyle = '#192435'; g.fillRect(x + 27, 76, 43, 26);
      g.fillStyle = '#68ddeb'; g.fillRect(x + 30, 79, 37, 3);
      for (let k = 0; k < 3; k++) g.fillRect(x + 30, 85 + k * 4, 9 + rnd() * 25, 2);
    }
  }, { repeat: false });
  T.field = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(11);
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) for (const dx of [0, w, -w]) blob(g, rnd() * w + dx, rnd() * h, 10 + rnd() * 40, `rgba(255,255,255,${0.1 + rnd() * 0.25})`);
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1;
    for (let y = 0; y < h; y += 8) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  });
  T.space = canvasTexture(2048, 1024, (g, w, h) => {
    g.fillStyle = '#020308'; g.fillRect(0, 0, w, h);
    const rnd = lcg(13);
    for (let i = 0; i < 26; i++) blob(g, rnd() * w, h * (0.25 + rnd() * 0.5), 80 + rnd() * 220, `rgba(${rnd() < 0.5 ? '90,60,160' : '40,90,170'},${0.08 + rnd() * 0.1})`);
    for (let i = 0; i < 2600; i++) { const s = rnd(); g.fillStyle = `rgba(${220 + rnd() * 35 | 0},${220 + rnd() * 35 | 0},255,${0.3 + rnd() * 0.7})`; g.fillRect(rnd() * w, rnd() * h, s < 0.05 ? 2 : 1, s < 0.05 ? 2 : 1); }
  }, { repeat: false });
  T.planet = canvasTexture(1024, 512, (g, w, h) => {
    const rnd = lcg(17);
    for (let y = 0; y < h; y++) { const v = Math.sin(y * 0.05) * 0.5 + Math.sin(y * 0.013 + 1) * 0.5; g.fillStyle = `rgb(${190 + v * 40 | 0},${140 + v * 35 | 0},${90 + v * 25 | 0})`; g.fillRect(0, y, w, 1); }
    for (let i = 0; i < 60; i++) blob(g, rnd() * w, rnd() * h, 10 + rnd() * 60, `rgba(${rnd() < 0.5 ? '255,230,190' : '120,70,40'},0.25)`);
    blob(g, w * 0.3, h * 0.6, 40, 'rgba(160,60,40,0.6)');
  }, { repeat: false });
  T.beacon = canvasTexture(128, 32, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const g2 = g.createLinearGradient(0, 0, 0, h); g2.addColorStop(0, 'rgba(0,0,0,1)'); g2.addColorStop(0.5, 'rgba(0,0,0,0)'); g2.addColorStop(1, 'rgba(0,0,0,1)');
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = g2; g.fillRect(0, 0, w, h);
  }, { repeat: false });
  T.dot = canvasTexture(64, 64, (g, w, h) => { blob(g, w / 2, h / 2, w / 2, 'rgba(255,255,255,1)'); }, { repeat: false });
  return T;
}
