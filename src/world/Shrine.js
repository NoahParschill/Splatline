// MAPLE SHRINE: a temple garden in autumn, late afternoon. Red maples, falling leaves, a koi pond
// with a zig-zag bridge in the middle (shallow: you can wade through it), a shrine gate before each
// temple hall, stone lanterns, a pagoda and a bell pavilion on the flanks, a raked gravel garden
// and bamboo fences. ALPHA spawns before the north hall, BRAVO before the south hall.
// Easter eggs: koi circling in the pond, a frog hopping from lily pad to lily pad, a lucky cat
// waving on ALPHA's veranda, and a raccoon-dog statue hiding behind the pagoda.
// Hitboxes sit inside the visible shapes (stacked boxes for lanterns and pagoda tiers).
import * as THREE from 'three';
import { Occluders } from './Occluders.js';
import { boxAt, worldUV, canvasTexture, lcg } from './ViewKit.js';
import { bakedMaterial } from './BakedLight.js';
import { cloudSky } from './OutdoorSky.js';
import { Kit, darken, at, colored, face, tri, boxAO, buildBuckets, skyDome, weather } from './MapKit.js';

const HX = 28, HZ = 20;
const SUN_DIR = new THREE.Vector3(-0.72, 0.42, 0.55).normalize();
const LACQUER = 0xb8301e, WOOD = 0x6a3a22, PLASTER = 0xece4d4, TILE = 0x3e4652, STONE = 0x9a968a;
const PX = 6.8, PZ = 4.2;   // pond half-axes

function lamp(K, x, y, z, color, power, range) {
  if (!K.view) return;
  K.lamps.push({ pos: new THREE.Vector3(x * K.s, y, z * K.s), color, power, range, wrap: 0.5, los: false });
}

// ------------------------------------------------------------------ pieces
function hall(K) {
  K.solid([-7, 0, 17.8], [7, 4.0, 21], 'tall');
  for (const x of [-7.6, -3.8, 3.8, 7.6]) K.round(x, 16.5, 0.15, 4.0);
  K.solid([-9, 4.0, 15.8], [9, 4.4, 21], 'roof');
  K.solid([-1.0, 0, 16.6], [1.0, 0.85, 17.4], 'low');            // offering box
  K.disc(0, 16.9, 0.44, 1.04, 'can', 2.9);                         // the big paper lantern
  K.solid([1.36, 1.5, 16.86], [1.44, 3.9, 16.94], 'can');          // bell rope
  if (K.team === 0) K.disc(5.6, 17.28, 0.15, 0.62);                // lucky cat
  if (!K.view) return;
  K.box([-7, 0, 17.8], [7, 0.35, 21], 'stone', STONE, { solid: false, uv: 1.5 });
  K.box([-7, 0.35, 17.9], [7, 4.0, 21], 'wood', darken(WOOD, 0.2), { solid: false, uv: 2 });
  // shoji screens between lacquered posts, glowing from inside
  for (let i = 0; i < 4; i++) {
    const x0 = -7 + i * 3.5, x1 = x0 + 3.5;
    K.geo('paper', colored(face([x0 + 0.2, 0.45, 17.79], [x1 - 0.2, 0.45, 17.79], [x1 - 0.2, 3.3, 17.79], [x0 + 0.2, 3.3, 17.79], [0, 0, -1]), 0xffffff));
  }
  for (const x of [-7, -3.5, 0, 3.5, 7]) K.box([x - 0.18, 0, 17.6], [x + 0.18, 4.0, 17.95], 'lacquer', LACQUER, { solid: false });
  K.box([-7.2, 3.3, 17.62], [7.2, 3.6, 17.95], 'lacquer', LACQUER, { solid: false });
  for (const x of [-7.6, -3.8, 3.8, 7.6]) {
    K.geo('lacquer', colored(at(new THREE.CylinderGeometry(0.2, 0.2, 4.0, 12), x, 2.0, 16.5), LACQUER));
    K.geo('stone', colored(at(new THREE.CylinderGeometry(0.3, 0.34, 0.2, 10), x, 0.1, 16.5), STONE));
  }
  K.box([-8.2, 3.7, 16.3], [8.2, 4.0, 16.7], 'lacquer', LACQUER, { solid: false });
  // veranda planks
  K.geo('wood', colored(worldUV(boxAt([-8.4, 0, 15.9], [8.4, 0.04, 17.8]), 1), 0x8a6a4a));
  // hip roof with a ridge and upturned corners
  K.box([-9, 4.0, 15.8], [9, 4.4, 21], 'wood', darken(WOOD, 0.35), { solid: false });
  const E = 4.4, R = 7.2;
  K.geo('tile', colored(face([-9.4, E, 15.4], [9.4, E, 15.4], [5, R, 18.4], [-5, R, 18.4], [0, 1, -1]), TILE));
  K.geo('tile', colored(face([-9.4, E, 21.4], [9.4, E, 21.4], [5, R, 18.4], [-5, R, 18.4], [0, 1, 1]), TILE));
  for (const s of [-1, 1]) K.geo('tile', colored(tri([s * 9.4, E, 15.4], [s * 5, R, 18.4], [s * 9.4, E, 21.4], [s, 1, 0]), TILE));
  K.geo('tile', colored(at(new THREE.BoxGeometry(10.6, 0.35, 0.35), 0, R + 0.1, 18.4), darken(TILE, 0.25)));
  for (const s of [-1, 1]) {
    K.geo('tile', colored(new THREE.ConeGeometry(0.25, 0.9, 6).rotateZ(-s * 0.9).translate(s * 9.6, E + 0.3, 15.3), darken(TILE, 0.2)));
    K.geo('tile', colored(new THREE.ConeGeometry(0.3, 1.0, 6).translate(s * 5.3, R + 0.5, 18.4), darken(TILE, 0.25)));
  }
  // offering box, bell rope, a big paper lantern in the entrance
  K.box([-1.0, 0, 16.6], [1.0, 0.85, 17.4], 'wood', WOOD, { solid: false });
  for (let i = 0; i < 7; i++) K.geo('wood', colored(boxAt([-0.95 + i * 0.28, 0.85, 16.62], [-0.83 + i * 0.28, 0.9, 17.38]), 0x4a2a1a));
  K.geo('paper', colored(new THREE.SphereGeometry(0.5, 16, 12).scale(1, 1.1, 1).translate(0, 3.4, 16.9), 0xff5a3a));
  K.geo('rope', colored(at(new THREE.CylinderGeometry(0.04, 0.04, 2.4, 6), 1.4, 2.7, 16.9), 0xd8c8a0));
  lamp(K, 0, 3.2, 16.4, 0xffa060, 1.4, 6);
  if (K.team === 0) {   // lucky cat waving on the veranda (its paw moves in the view)
    K.geo('paint', colored(new THREE.SphereGeometry(0.16, 12, 10).scale(1, 1.15, 0.9).translate(5.6, 0.2, 17.3), 0xfaf6ee));
    K.geo('paint', colored(new THREE.SphereGeometry(0.13, 12, 10).translate(5.6, 0.45, 17.28), 0xfaf6ee));
    for (const s of [-1, 1]) K.geo('paint', colored(new THREE.ConeGeometry(0.04, 0.08, 5).translate(5.6 + s * 0.07, 0.58, 17.28), 0xfaf6ee));
    K.geo('lacquer', colored(at(new THREE.TorusGeometry(0.1, 0.012, 6, 14).rotateX(Math.PI / 2), 5.6, 0.36, 17.26), LACQUER));
    K.cat = new THREE.Vector3(5.6, 0.32, 17.18);
  } else {   // a pyramid of oranges on the offering box
    for (const [x, y, z] of [[-0.12, 0.96, 17.0], [0.12, 0.96, 17.0], [0, 0.96, 17.2], [0, 1.12, 17.07]]) K.geo('paint', colored(at(new THREE.SphereGeometry(0.09, 10, 8), x, y, z), 0xf08a1a));
  }
}

function gate(K) {
  for (const s of [-1, 1]) K.round(s * 2.7, 11.0, 0.17, 4.6);
  K.solid([-3.4, 3.4, 10.85], [3.4, 3.7, 11.15], 'roof');
  K.solid([-4.0, 4.2, 10.75], [4.0, 4.65, 11.25], 'roof');
  if (!K.view) return;
  if (K.model('shrine_torii', 0, 0, 11.0, TORII)) return;
  for (const s of [-1, 1]) {
    K.geo('lacquer', colored(at(new THREE.CylinderGeometry(0.22, 0.25, 4.6, 14), s * 2.7, 2.3, 11.0), LACQUER));
    K.geo('wood', colored(at(new THREE.CylinderGeometry(0.28, 0.28, 0.6, 14), s * 2.7, 0.3, 11.0), 0x1a1a1a));
  }
  K.geo('lacquer', colored(boxAt([-3.4, 3.4, 10.85], [3.4, 3.7, 11.15]), LACQUER));
  // the top beam curves up at the ends
  const top = new THREE.BoxGeometry(8.6, 0.45, 0.5, 16, 1, 1);
  const p = top.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setY(i, p.getY(i) + 0.06 * (x / 4.3) ** 4 * 4); }
  top.computeVertexNormals();
  K.geo('wood', colored(top.translate(0, 4.42, 11.0), 0x1a1a1a));
  K.geo('lacquer', colored(boxAt([-4.0, 4.2, 10.77], [4.0, 4.35, 11.23]), LACQUER));
  K.geo('wood', colored(boxAt([-0.45, 3.7, 10.92], [0.45, 4.2, 11.08]), 0x1a1a1a));
  K.geo('gold', colored(boxAt([-0.32, 3.78, 10.9], [0.32, 4.12, 10.92]), 0xd8a840));
}

// stone lantern: base, shaft, fire box, roof; three stacked hitboxes follow the shape
// Blender models (tools/blender/shrine.py -> assets/models/shrine.glb): role -> [bucket, colour, uv tile]
const MAPLE = { bark: ['bark', 0x4a3426, 1], leaf0: ['leaf', 0xd8401e], leaf1: ['leaf', 0xe8642a], leaf2: ['leaf', 0xc82a1a], leaf3: ['leaf', 0xf09030], leaf4: ['leaf', 0xb83a20] };
const LANTERN = { stone: ['stone', 0x9a968a, 1], moss: ['ground', 0x6a7a3a, 1], fire: ['fire', 0xffb050] };
const LANTERN_OFF = { ...LANTERN, fire: ['stone', 0x2a2a2a] };
const BELL = { lacquer: ['lacquer', 0xb8301e], wood: ['wood', 0x3a2416, 1], stone: ['stone', 0x9a968a, 1], tile: ['tile', 0x3e4652, 1.5], ridge: ['tile', 0x2e343c, 1.5],
  bronze: ['bronze', 0x7a5a32], rope: ['rope', 0xd8c8a0], log: ['wood', 0x8a6a4a, 1] };
const PAGODA = { plaster: ['plaster', 0xece4d4], lacquer: ['lacquer', 0xb8301e], wood: ['wood', 0x3a2416, 1], tile: ['tile', 0x3e4652, 1.5], ridge: ['tile', 0x2e343c, 1.5],
  stone: ['stone', 0x9a968a, 1.5], gold: ['gold', 0xb08a3a] };
const TORII = { lacquer: ['lacquer', 0xb8301e], black: ['wood', 0x1a1a1a, 1], gold: ['gold', 0xd8a840] };

function lantern(K, x, z, glow = true) {
  K.solid([x - 0.36, 0, z - 0.36], [x + 0.36, 0.25, z + 0.36], 'low');
  K.solid([x - 0.14, 0.25, z - 0.14], [x + 0.14, 0.85, z + 0.14], 'low');
  K.solid([x - 0.3, 0.85, z - 0.3], [x + 0.3, 1.65, z + 0.3], 'medium');
  if (!K.view) return;
  if (glow) lamp(K, x, 1.2, z, 0xffa850, 1.0, 5);
  if (K.model('shrine_lantern', x, 0, z, glow ? LANTERN : LANTERN_OFF)) return;
  K.geo('stone', colored(at(new THREE.CylinderGeometry(0.4, 0.46, 0.25, 6), x, 0.125, z), STONE));
  K.geo('stone', colored(at(new THREE.CylinderGeometry(0.15, 0.17, 0.6, 10), x, 0.55, z), STONE));
  K.geo('stone', colored(at(new THREE.CylinderGeometry(0.36, 0.3, 0.14, 6), x, 0.92, z), STONE));
  K.geo('stone', colored(boxAt([x - 0.3, 0.99, z - 0.3], [x + 0.3, 1.4, z + 0.3]), darken(STONE, 0.1)));
  for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const g = new THREE.PlaneGeometry(0.22, 0.2).rotateY(Math.atan2(nx, nz)).translate(x + nx * 0.302, 1.2, z + nz * 0.302);
    K.geo(glow ? 'fire' : 'stone', colored(g, glow ? 0xffb050 : 0x2a2a2a));
  }
  K.geo('stone', colored(new THREE.CylinderGeometry(0.12, 0.62, 0.3, 4).rotateY(Math.PI / 4).translate(x, 1.55, z), darken(STONE, 0.05)));
  K.geo('stone', colored(at(new THREE.SphereGeometry(0.09, 8, 6), x, 1.75, z), STONE));
}

function rock(K, x, z, r, h, seed) {
  K.disc(x, z, r * 0.78, h * 0.5, 'can');
  K.disc(x, z, r * 0.5, h * 0.25, 'can', h * 0.5);
  K.disc(x, z, r * 0.3, h * 0.3, 'can', h * 0.75);
  if (!K.view) return;
  if (K.model('detail_zen' + seed % 3, x, 0, z, {
    stone: ['stone', (c, px, py, pz, ny) => c.setHex(py > h * 0.68 && ny > 0.33 ? 0x85935e : STONE)
      .multiplyScalar(0.69 + py / h * 0.31), 1.3],
  }, seed, [r, h, r])) return;
  const g = new THREE.IcosahedronGeometry(1, 2);
  const p = g.attributes.position, rnd = lcg(seed);
  const bumps = [rnd() * 6, rnd() * 6, rnd() * 6];
  for (let i = 0; i < p.count; i++) {
    const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
    const k = 1 + 0.08 * Math.sin(vx * 3 + bumps[0]) + 0.06 * Math.sin(vz * 4 + bumps[1]) + 0.05 * Math.sin(vy * 5 + bumps[2]);
    p.setXYZ(i, vx * k * r, Math.max(-0.1, vy) * k * h, vz * k * r);
  }
  g.computeVertexNormals();
  K.geo('stone', colored(g.translate(x, 0, z), (c, px, py) => c.setHex(py > h * 0.7 ? 0x7a8a5a : darken(STONE, 0.1 + 0.15 * Math.sin(px * 3)))));
}

function maple(K, x, z, s = 1, solid = true, seed = 1) {
  if (solid) K.round(x, z, 0.13 * s, 3.2 * s);
  if (!K.view) return;
  if (K.model(solid ? 'shrine_maple_' + 'abc'[seed % 3] : 'shrine_maple_lo', x, 0, z, MAPLE, seed * 1.7, [s, s, s])) return;
  K.geo('bark', colored(at(new THREE.CylinderGeometry(0.17 * s, 0.26 * s, 3.4 * s, 8), x, 1.7 * s, z), 0x4a3426));
  const rnd = lcg(seed);
  for (let i = 0; i < 2; i++) { const a = rnd() * 6.3; K.geo('bark', colored(new THREE.CylinderGeometry(0.06 * s, 0.11 * s, 1.8 * s, 6).translate(0, 0.9 * s, 0).rotateZ(0.7).rotateY(a).translate(x, 2.6 * s, z), 0x4a3426)); }
  const cols = [0xd8401e, 0xe8642a, 0xc82a1a, 0xf09030, 0xb83a20];
  for (let i = 0; i < 9; i++) {
    const a = rnd() * 6.3, r = (0.6 + rnd() * 1.3) * s, y = (3.2 + rnd() * 1.8) * s, rad = (0.9 + rnd() * 0.7) * s;
    const g = new THREE.IcosahedronGeometry(rad, 1);
    K.geo('leaf', colored(g.translate(x + Math.cos(a) * r, y, z + Math.sin(a) * r), cols[Math.floor(rnd() * cols.length)]));
  }
}

function pagoda(K, cx, cz) {
  const tiers = [[2.2, 0, 3.0, 3.3], [1.7, 3.5, 5.6, 2.7], [1.2, 6.0, 7.8, 2.1]];
  for (const [hw, y0, y1, ew] of tiers) {
    K.solid([cx - hw, y0, cz - hw], [cx + hw, y1, cz + hw], y0 ? 'roof' : 'tall');
    K.solid([cx - ew, y1, cz - ew], [cx + ew, y1 + 0.25, cz + ew], 'roof');
  }
  if (K.team === 0) {   // the raccoon-dog statue
    K.disc(cx - 2.0, cz + 3.1, 0.34, 0.7);
    K.disc(cx - 2.0, cz + 3.1, 0.22, 0.54, 'can', 0.7);
    K.disc(cx - 2.0, cz + 2.85, 0.2, 0.5);
  }
  if (!K.view) return;
  if (!K.model('shrine_pagoda', cx, 0, cz, PAGODA)) pagodaFallback(K, cx, cz, tiers);
  if (K.team === 0) {   // raccoon-dog statue hiding behind the pagoda
    const x = cx - 2.0, z = cz + 3.1;
    K.geo('stone', colored(new THREE.SphereGeometry(0.34, 12, 10).scale(1, 1.1, 0.9).translate(x, 0.36, z), 0x8a6a4a));
    K.geo('stone', colored(new THREE.SphereGeometry(0.22, 12, 10).translate(x, 0.88, z), 0x8a6a4a));
    K.geo('paint', colored(new THREE.ConeGeometry(0.26, 0.2, 12).translate(x, 1.14, z), 0xd8c088));
    K.geo('stone', colored(new THREE.SphereGeometry(0.2, 10, 8).scale(1, 0.8, 1).translate(x, 0.32, z - 0.25), 0xc8a87a));
  }
}

function pagodaFallback(K, cx, cz, tiers) {
  K.box([cx - 2.6, 0, cz - 2.6], [cx + 2.6, 0.3, cz + 2.6], 'stone', STONE, { solid: false, uv: 1.5 });
  for (const [hw, y0, y1, ew] of tiers) {
    K.box([cx - hw, y0 + (y0 ? 0 : 0.3), cz - hw], [cx + hw, y1, cz + hw], 'plaster', PLASTER, { solid: false, uv: 2 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.box([cx + sx * hw - 0.14, y0, cz + sz * hw - 0.14], [cx + sx * hw + 0.14, y1, cz + sz * hw + 0.14], 'lacquer', LACQUER, { solid: false });
    K.box([cx - ew, y1, cz - ew], [cx + ew, y1 + 0.2, cz + ew], 'wood', darken(WOOD, 0.3), { solid: false });
    K.geo('tile', colored(new THREE.CylinderGeometry(hw * 0.75, ew * 1.414 + 0.25, 0.7, 4, 1).rotateY(Math.PI / 4).translate(cx, y1 + 0.55, cz), TILE));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.geo('tile', colored(new THREE.ConeGeometry(0.12, 0.6, 5).rotateZ(-sx * 0.8).rotateX(sz * 0.8).translate(cx + sx * (ew + 0.15), y1 + 0.35, cz + sz * (ew + 0.15)), darken(TILE, 0.2)));
  }
  // spire with rings
  K.geo('gold', colored(at(new THREE.CylinderGeometry(0.06, 0.1, 3.2, 8), cx, 10.4, cz), 0x8a6a3a));
  for (let i = 0; i < 6; i++) K.geo('gold', colored(new THREE.TorusGeometry(0.22 - i * 0.02, 0.04, 5, 12).rotateX(Math.PI / 2).translate(cx, 9.3 + i * 0.38, cz), 0x9a7a3a));
}

function bellPavilion(K, cx, cz) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.round(cx + sx * 1.6, cz + sz * 1.6, 0.15, 3.4);
  K.solid([cx - 2.3, 3.4, cz - 2.3], [cx + 2.3, 3.85, cz + 2.3], 'roof');
  K.disc(cx, cz, 0.56, 0.6, 'can', 1.3);
  K.disc(cx, cz, 0.42, 0.85, 'can', 1.9);
  K.solid([cx + 0.6, 1.75, cz - 0.13], [cx + 2.2, 2.01, cz + 0.13], 'can');   // striker log
  if (!K.view) return;
  if (K.model('shrine_bell', cx, 0, cz, BELL)) return;
  K.box([cx - 2.2, 0, cz - 2.2], [cx + 2.2, 0.06, cz + 2.2], 'stone', STONE, { solid: false, uv: 1.5 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.geo('lacquer', colored(at(new THREE.CylinderGeometry(0.18, 0.2, 3.4, 10), cx + sx * 1.6, 1.7, cz + sz * 1.6), LACQUER));
  K.box([cx - 2.3, 3.4, cz - 2.3], [cx + 2.3, 3.65, cz + 2.3], 'wood', darken(WOOD, 0.3), { solid: false });
  K.geo('tile', colored(new THREE.CylinderGeometry(0.4, 3.4, 1.4, 4, 1).rotateY(Math.PI / 4).translate(cx, 4.35, cz), TILE));
  K.geo('wood', colored(boxAt([cx - 1.7, 3.0, cz - 0.1], [cx + 1.7, 3.2, cz + 0.1]), darken(WOOD, 0.3)));
  const bell = new THREE.LatheGeometry([[0, 1.55], [0.3, 1.52], [0.42, 1.35], [0.48, 0.6], [0.6, 0.08], [0.62, 0], [0.5, 0.02]].map(([r, y]) => new THREE.Vector2(r, y)), 20);
  K.geo('bronze', colored(bell.translate(cx, 1.3, cz), 0x7a5a32));
  for (let i = 0; i < 4; i++) K.geo('bronze', colored(new THREE.TorusGeometry(0.47 + i * 0.03, 0.02, 4, 20).rotateX(Math.PI / 2).translate(cx, 1.6 + i * 0.3, cz), 0x5a4224));
  // the striker log on two ropes
  K.geo('wood', colored(new THREE.CylinderGeometry(0.13, 0.13, 1.6, 10).rotateZ(Math.PI / 2).translate(cx + 1.4, 1.88, cz), 0x8a6a4a));
  for (const dx of [0.9, 1.9]) K.geo('rope', colored(at(new THREE.CylinderGeometry(0.015, 0.015, 1.1, 4), cx + dx, 2.6, cz), 0xd8c8a0));
}

function plasterWall(K, x0, z0, x1, z1, h = 1.5) {
  K.solid([x0, 0, z0], [x1, h, z1], 'medium');
  if (!K.view) return;
  K.box([x0, 0, z0], [x1, 0.3, z1], 'stone', STONE, { solid: false, uv: 1.2 });
  K.box([x0, 0.3, z0], [x1, h, z1], 'plaster', PLASTER, { solid: false, uv: 2 });
  const alongX = x1 - x0 > z1 - z0;
  const cap = alongX ? [[x0 - 0.1, h, z0 - 0.18], [x1 + 0.1, h + 0.12, z1 + 0.18]] : [[x0 - 0.18, h, z0 - 0.1], [x1 + 0.18, h + 0.12, z1 + 0.1]];
  K.geo('tile', colored(boxAt(cap[0], cap[1]), TILE));
  const ridge = alongX ? [[x0 - 0.1, h + 0.12, z0 + 0.02], [x1 + 0.1, h + 0.24, z1 - 0.02]] : [[x0 + 0.02, h + 0.12, z0 - 0.1], [x1 - 0.02, h + 0.24, z1 + 0.1]];
  K.geo('tile', colored(boxAt(ridge[0], ridge[1]), darken(TILE, 0.2)));
}

function bambooFence(K, x0, z0, x1, z1, h = 1.8) {
  K.solid([x0, 0, z0], [x1, h, z1], 'tall');
  if (!K.view) return;
  K.box([x0, 0, z0], [x1, h, z1], 'bamboo', 0xffffff, { solid: false, uv: 1.8 });
  const alongX = x1 - x0 > z1 - z0, L = alongX ? x1 - x0 : z1 - z0;
  for (let i = 0; i <= Math.round(L / 1.8); i++) {
    const u = (alongX ? x0 : z0) + (L * i) / Math.round(L / 1.8);
    const [x, z] = alongX ? [u, (z0 + z1) / 2] : [(x0 + x1) / 2, u];
    K.geo('bark', colored(at(new THREE.CylinderGeometry(0.07, 0.07, h + 0.25, 8), x, (h + 0.25) / 2, z), 0x6a5a2a));
  }
  for (const y of [0.5, 1.3]) K.geo('rope', colored(alongX ? boxAt([x0, y, z0 - 0.03], [x1, y + 0.06, z1 + 0.03]) : boxAt([x0 - 0.03, y, z0], [x1 + 0.03, y + 0.06, z1]), 0x2a1a10));
}

function bambooGrove(K, x0, z0, x1, z1, seed) {
  if (!K.view) return;
  const rnd = lcg(seed);
  for (let i = 0; i < 40; i++) {
    const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0), h = 5 + rnd() * 4;
    K.geo('bamboo', colored(at(new THREE.CylinderGeometry(0.06, 0.08, h, 6), x, h / 2, z), 0xffffff));
    K.geo('leaf', colored(new THREE.ConeGeometry(0.5, 1.6, 5).translate(x, h - 0.4, z), rnd() < 0.5 ? 0x6a8a3a : 0x8a9a3a));
  }
}

function zenGarden(K) {
  rock(K, 15.6, 16.4, 0.85, 1.25, 7);
  rock(K, 17.8, 15.0, 0.55, 0.8, 8);
  plasterWall(K, 12.4, 13.6, 12.9, 18.8);
  if (!K.view) return;
  K.geo('gravel', colored(worldUV(boxAt([13.0, 0, 13.4], [19.6, 0.03, 19.4]), 3), 0xffffff));
  K.geo('stone', colored(boxAt([12.9, 0, 13.3], [19.7, 0.1, 13.45]), STONE));
}

function pond(K) {   // the middle, once
  rock(K, 3.4, 2.3, 0.95, 1.2, 3);
  rock(K, -3.4, -2.3, 0.95, 1.2, 4);
  rock(K, -1.6, 2.4, 0.55, 0.7, 5);
  rock(K, 1.6, -2.4, 0.55, 0.7, 6);
  if (!K.view) return;
  // pond bed (dark), edge stones, the zig-zag bridge
  const bed = new THREE.CircleGeometry(1, 48).scale(PX, PZ, 1).rotateX(-Math.PI / 2).translate(0, 0.006, 0);
  K.geo('mud', colored(bed, 0x2a3a2a));
  const rnd = lcg(12);
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2, r = 1.03 + rnd() * 0.04;
    const g = new THREE.CylinderGeometry(0.32 + rnd() * 0.2, 0.4 + rnd() * 0.2, 0.12 + rnd() * 0.1, 7).scale(1, 1, 0.7).rotateY(a);
    K.geo('stone', colored(g.translate(Math.cos(a) * PX * r, 0.05, Math.sin(a) * PZ * r), darken(STONE, rnd() * 0.25)));
  }
  for (const [x0, x1, z] of [[-7.6, -4.5, 0.5], [-4.5, -1.5, -0.5], [-1.5, 1.5, 0], [1.5, 4.5, 0.5], [4.5, 7.6, -0.5]]) {
    K.geo('wood', colored(worldUV(boxAt([x0 - 0.2, 0.06, z - 0.45], [x1 + 0.2, 0.14, z + 0.45]), 1), 0x8a6a4a));
    for (const x of [x0 + 0.1, x1 - 0.1]) for (const dz of [-0.4, 0.4]) K.geo('wood', colored(at(new THREE.CylinderGeometry(0.06, 0.06, 0.2, 6), x, 0.06, z + dz), 0x4a3426));
  }
  // lily pads
  for (const [x, z, r] of [[-4.6, 2.2, 0.35], [-5.4, 1.4, 0.28], [4.9, -2.0, 0.35], [2.2, 2.9, 0.3], [-2.6, -3.0, 0.3], [5.6, 1.4, 0.26]]) {
    K.geo('leaf', colored(new THREE.CircleGeometry(r, 12, 0.3, 5.8).rotateX(-Math.PI / 2).translate(x, 0.045, z), 0x4a7a3a));
    // Keep the frog's landing pad free. Small buds and open flowers float beside it.
    const cx = x + (x > 0 ? -1 : 1) * (r + 0.19);
    for (let i = 0; i < 10; i++) {
      const inner = i % 2, angle = i * Math.PI / 5;
      const petal = new THREE.OctahedronGeometry(1).scale(0.055, 0.026, 0.105)
        .translate(0, 0, 0.07).rotateX(inner ? -0.83 : -0.32).rotateY(angle).translate(cx, 0.058, z);
      K.geo('leaf', colored(petal, inner ? 0xffe6cc : 0xf19aa1));
    }
    K.geo('leaf', colored(at(new THREE.IcosahedronGeometry(0.05), cx, 0.105, z), 0xffb84f));
    K.pads.push(new THREE.Vector3(x, 0.05, z));
  }
}

function layout(K) {
  for (const s of [1, -1]) {
    K.s = s;
    hall(K); gate(K);
    lantern(K, -5.2, 11.0); lantern(K, 5.2, 11.0);
    lantern(K, 7.8, 2.8); lantern(K, -8.6, 1.6);
    lantern(K, -13.2, 9.8, false);
    pagoda(K, -21.5, 12.5);
    bellPavilion(K, 21.5, 10.5);
    zenGarden(K);
    plasterWall(K, 9.5, 6.2, 15.5, 6.7);
    plasterWall(K, -16, 5.0, -10.5, 5.5);
    bambooFence(K, -14.6, 15.6, -9.6, 16.0);
    bambooFence(K, 18.2, 1.0, 18.6, 6.0);
    rock(K, -6.0, 6.6, 0.95, 1.1, 21);
    rock(K, 5.4, 7.8, 0.8, 0.95, 22);
    rock(K, 24.6, 2.2, 1.1, 1.5, 23);
    maple(K, -9.6, 9.0, 1, true, 31);
    maple(K, 8.6, 3.4, 0.9, true, 32);
    maple(K, -23.8, 3.0, 1.1, true, 33);
    maple(K, 13.5, 10.6, 0.8, true, 34);
    // the garden wall round the field, trees and bamboo beyond it
    K.solid([-28.6, 0, 20.2], [28.6, 2.4, 20.8], 'tall');
    K.solid([28.2, 0, 0], [28.8, 2.4, 20.8], 'tall');
    K.solid([-28.8, 0, 0], [-28.2, 2.4, 20.8], 'tall');
    if (K.view) {
      K.box([-28.8, 0, -0.01], [-28.2, 2.4, 20.8], 'plaster', PLASTER, { solid: false, uv: 2 });
      K.geo('tile', colored(boxAt([-29.0, 2.4, 0], [-28.0, 2.55, 21.0]), TILE));
      K.box([-28.6, 0, 20.2], [28.6, 2.4, 20.8], 'plaster', PLASTER, { solid: false, uv: 2 });
      K.geo('tile', colored(boxAt([-28.8, 2.4, 20.0], [28.8, 2.55, 21.0]), TILE));
      K.box([28.2, 0, -0.01], [28.8, 2.4, 20.8], 'plaster', PLASTER, { solid: false, uv: 2 });
      K.geo('tile', colored(boxAt([28.0, 2.4, 0], [29.0, 2.55, 21.0]), TILE));
      for (let i = 0; i < 9; i++) maple(K, -26 + i * 6.6, 23.5 + (i % 2) * 2.4, 1.3, false, 40 + i);
      for (let i = 0; i < 4; i++) maple(K, 31 + (i % 2) * 2, 2 + i * 5.2, 1.2, false, 60 + i);
      bambooGrove(K, -28, 21.2, -18, 24, 70);
      bambooGrove(K, 29.2, 12, 32, 20, 71);
    }
  }
  K.s = 1;
  pond(K);
}

// ------------------------------------------------------------------ arena
export function createShrine() {
  const occ = new Occluders();
  occ.bounds = { minX: -HX, maxX: HX, minZ: -HZ, maxZ: HZ };
  const K = new Kit(occ, false);
  Object.assign(K, { pads: [] });
  layout(K);
  const spawns = [];
  const V = (x, z) => new THREE.Vector3(x, 0, z);
  for (const [x, z] of [[0, 14.6], [-2.6, 14.4], [2.6, 14.4], [-5.4, 14.2], [5.4, 14.2], [-8.6, 13.2], [8.6, 13.6], [-3.4, 8.6], [3.8, 9.0]]) {
    spawns.push({ team: 0, pos: V(x, z), yaw: 0 });
    spawns.push({ team: 1, pos: V(-x, -z), yaw: Math.PI });
  }
  spawns.forEach((s, i) => { s.index = i; });
  return { occluders: occ, shapes: [], spawns, field: { halfX: HX, halfZ: HZ, wallH: 2.4 } };
}

// ------------------------------------------------------------------ view
const MATS = new WeakMap();
function shrineMaterials() {
  if (MATS.has(shrineMaterials)) return MATS.get(shrineMaterials);
  const T = textures();
  const std = (o) => bakedMaterial(new THREE.MeshStandardMaterial(o));
  const m = {
    ground: std({ map: T.ground, vertexColors: true, roughness: 0.95 }),
    gravel: std({ map: T.gravel, vertexColors: true, roughness: 1 }),
    mud: std({ vertexColors: true, roughness: 0.9 }),
    stone: std({ map: T.stone, vertexColors: true, roughness: 0.9 }),
    plaster: std({ map: T.plaster, vertexColors: true, roughness: 0.85 }),
    wood: std({ map: T.wood, vertexColors: true, roughness: 0.75 }),
    lacquer: std({ vertexColors: true, roughness: 0.4 }),
    tile: std({ map: T.tile, vertexColors: true, roughness: 0.6, metalness: 0.1 }),
    bark: std({ vertexColors: true, roughness: 0.9 }),
    bamboo: std({ map: T.bamboo, vertexColors: true, roughness: 0.7 }),
    leaf: std({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }),
    rope: std({ vertexColors: true, roughness: 0.9 }),
    gold: std({ vertexColors: true, roughness: 0.35, metalness: 0.5 }),
    bronze: std({ vertexColors: true, roughness: 0.45, metalness: 0.35 }),
    paint: std({ vertexColors: true, roughness: 0.4 }),
    paper: new THREE.MeshBasicMaterial({ map: T.paper, vertexColors: true, toneMapped: false }),
    fire: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    water: new THREE.MeshStandardMaterial({ map: T.ripples, bumpMap: T.ripples, bumpScale: 0.026, color: 0x5aa5a0, transparent: true, opacity: 0.64, roughness: 0.11, metalness: 0.12, depthWrite: false }),
    sky: new THREE.MeshBasicMaterial({ map: T.sky, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false }),
    leaves: new THREE.PointsMaterial({ map: T.leafDot, size: 0.2, vertexColors: false, color: 0xe8642a, transparent: true, alphaTest: 0.3, depthWrite: false }),
    koi: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }),
    frog: new THREE.MeshStandardMaterial({ color: 0x5a9a3a, roughness: 0.5 }),
    catPaw: new THREE.MeshStandardMaterial({ color: 0xfaf6ee, roughness: 0.4 }),
  };
  MATS.set(shrineMaterials, m);
  return m;
}

export function buildShrineView(arena) {
  const M = shrineMaterials();
  const group = new THREE.Group();
  group.name = 'arena';
  const scratch = new Occluders();
  const K = new Kit(scratch, true);
  Object.assign(K, { lamps: [], pads: [], cat: null });
  layout(K);
  ground(K.b);
  const ao = boxAO(scratch.boxes);
  buildBuckets(group, K.b, M, { lamps: K.lamps, boxes: scratch.boxes, ao }, {
    cast: { gravel: false, mud: false, paper: false, fire: false }, unlit: ['paper', 'fire'],
  });
  // water surface over the pond bed
  const water = new THREE.Mesh(new THREE.CircleGeometry(1, 48).scale(PX * 1.02, PZ * 1.02, 1).rotateX(-Math.PI / 2).translate(0, 0.035, 0), M.water);
  water.renderOrder = 2; water.receiveShadow = true;
  group.add(water);
  const sky = skyDome(M.sky);
  group.add(sky);
  const leaves = weather({ count: 700, box: [-30, 30, -0.5, 9, -22, 22], speed: 0.7, drift: 2.2, seed: 9, material: M.leaves });
  group.add(leaves.root);
  // koi: a few fish circling in the pond
  const koiGeo = new THREE.SphereGeometry(0.11, 10, 6).scale(1, 0.55, 2.6);
  const tailGeo = new THREE.ConeGeometry(0.08, 0.16, 4).rotateX(-Math.PI / 2).scale(1, 0.2, 1).translate(0, 0, 0.36);
  const fishCols = [0xf07a2a, 0xffffff, 0xe84a1a, 0xf8b040, 0xf4f0e8, 0xd83a1a];
  const koi = fishCols.map((c, i) => {
    const f = new THREE.Group();
    const body = new THREE.Mesh(koiGeo, M.koi.clone()); body.material.vertexColors = false; body.material.color.setHex(c);
    const tail = new THREE.Mesh(tailGeo, body.material);
    f.add(body, tail); f.position.y = -0.02; group.add(f);
    return { f, tail, r: 0.45 + (i % 3) * 0.17, sp: (0.14 + i * 0.025) * (i % 2 ? 1 : -1), ph: i * 1.7 };
  });
  // frog hopping between lily pads
  const frog = new THREE.Group();
  const fb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8).scale(1, 0.7, 1.2), M.frog); fb.position.y = 0.05;
  const fe = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 6), M.frog);
  for (const s of [-1, 1]) { const e = fe.clone(); e.position.set(s * 0.035, 0.1, -0.05); frog.add(e); }
  frog.add(fb);
  group.add(frog);
  // the lucky cat's paw
  let paw = null;
  if (K.cat) {
    paw = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.1, 4, 8), M.catPaw);
    paw.geometry.translate(0, 0.06, 0);
    paw.position.copy(K.cat).add(new THREE.Vector3(0.12, 0.08, 0));
    group.add(paw);
  }

  const update = (dt, t) => {
    leaves.update(t);
    if (M.water.map) { M.water.map.offset.x = t * 0.01; M.water.map.offset.y = t * 0.006; }
    koi.forEach((k) => {
      const a = t * k.sp + k.ph;
      const x = Math.cos(a) * PX * k.r, z = Math.sin(a) * PZ * k.r;
      k.f.position.set(x, -0.02 + 0.01 * Math.sin(t + k.ph), z);
      k.f.rotation.y = Math.atan2(-Math.sin(a) * PX * k.r * k.sp, Math.cos(a) * PZ * k.r * k.sp) + Math.PI;
      k.tail.rotation.y = Math.sin(t * 8 + k.ph) * 0.4;
    });
    const hop = 9, i = Math.floor(t / hop), u = (t % hop) / hop;
    const a = K.pads[i % K.pads.length], b = K.pads[(i + 1) % K.pads.length];
    const j = u > 0.9 ? (u - 0.9) / 0.1 : 0;
    frog.position.lerpVectors(a, b, j);
    frog.position.y = a.y + Math.sin(j * Math.PI) * 0.6;
    frog.rotation.y = Math.atan2(-(b.x - a.x), -(b.z - a.z));
    if (paw) paw.rotation.z = -0.4 + Math.sin(t * 3) * 0.5;
  };
  const env = {
    background: 0xe8b884, fog: { color: 0xe8bd9e, near: 16, far: 125 }, exposure: 1.05,
    hemi: { sky: 0xb0cbf2, ground: 0xb68252, intensity: 1.22 },
    sun: { color: 0xffc888, intensity: 3.2, dir: SUN_DIR, dist: 90, box: [-38, 38, 32, -32], near: 30, far: 180, bias: -0.0006, normalBias: 0.04, needsShadow: true, key: true },
    fill: { color: 0x9ab4ff, intensity: 0.35, pos: [30, 25, -20] },
    lamps: [],
    decalAmbient: 1,
  };
  group.userData = { lampSpots: [], sky, field: arena.field, sunDir: SUN_DIR, env, paintable: [M.ground, M.gravel], update };
  return group;
}

// Moss and grass, autumn leaf litter, gravel paths from the gates to the pond and the halls.
function ground(B) {
  const g = new THREE.PlaneGeometry(76, 56, 152, 112).rotateX(-Math.PI / 2);
  worldUV(g, 4);
  B.push('ground', colored(g, (c, x, y, z) => {
    const ax = Math.abs(x), az = Math.abs(z);
    const litter = 0.5 + 0.5 * Math.sin(x * 0.7 + z * 0.3) * Math.sin(z * 0.9 - x * 0.2);
    c.setHex(0x6a7a3a).lerp(new THREE.Color(0xb8642a), litter * 0.55);
    const path = (ax < 1.8 && az > 4 && az < 17.8) || (az > 14.6 && az < 17.8 && ax < 9) || ((x / (PX + 1.3)) ** 2 + (z / (PZ + 1.3)) ** 2 < 1 && (x / (PX + 0.2)) ** 2 + (z / (PZ + 0.2)) ** 2 > 1);
    if (path) c.setHex(0xc8bca4);
    if (ax > 28.4 || az > 20.4) c.setHex(0x5a6a32);
  }));
}

// ------------------------------------------------------------------ textures
function textures() {
  const T = {};
  const blob = (g, x, y, r, col) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
  T.ground = canvasTexture(512, 512, (g, w, h) => {
    const rnd = lcg(3);
    g.fillStyle = '#d8d0c0'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { const v = 170 + rnd() * 70; g.fillStyle = `rgba(${v},${v - 10},${v - 30},0.35)`; g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 3, 2 + rnd() * 3); }
    for (let i = 0; i < 160; i++) {   // fallen maple leaves
      const x = rnd() * w, y = rnd() * h, r = 4 + rnd() * 5;
      g.fillStyle = ['#e8502a', '#f09030', '#c83a1a', '#f8b040'][Math.floor(rnd() * 4)];
      g.beginPath(); for (let k = 0; k < 10; k++) { const a = k * 0.628, rr = k % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.fill();
    }
  });
  T.gravel = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(7);
    g.fillStyle = '#d8d4cc'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1500; i++) { const v = 180 + rnd() * 60; g.fillStyle = `rgb(${v},${v},${v - 8})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
    g.strokeStyle = 'rgba(120,114,100,0.45)'; g.lineWidth = 3;
    for (let y = 8; y < h; y += 16) { g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x * 0.05) * 2); g.stroke(); }
  });
  T.stone = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(11);
    g.fillStyle = '#c8c4b8'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) blob(g, rnd() * w, rnd() * h, 8 + rnd() * 30, `rgba(${rnd() < 0.3 ? '90,110,60' : '70,66,60'},${0.12 + rnd() * 0.15})`);
  });
  T.plaster = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(13);
    g.fillStyle = '#f4efe4'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) blob(g, rnd() * w, rnd() * h, 10 + rnd() * 30, 'rgba(150,130,100,0.08)');
  });
  T.wood = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(17);
    g.fillStyle = '#c8a882'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(80,50,30,${0.05 + rnd() * 0.12})`; g.fillRect(0, y, w, 1); }
    for (let y = 0; y < h; y += 32) { g.fillStyle = 'rgba(40,24,14,0.4)'; g.fillRect(0, y, w, 2); }
  });
  T.tile = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#9aa0a8'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) { const gr = g.createLinearGradient(x, 0, x + 32, 0); gr.addColorStop(0, '#7a8088'); gr.addColorStop(0.5, '#c8ced6'); gr.addColorStop(1, '#6a7078'); g.fillStyle = gr; g.fillRect(x, 0, 32, h); }
    for (let y = 0; y < h; y += 32) { g.fillStyle = 'rgba(30,34,40,0.4)'; g.fillRect(0, y, w, 3); }
  });
  T.bamboo = canvasTexture(256, 256, (g, w, h) => {
    for (let x = 0; x < w; x += 16) {
      const gr = g.createLinearGradient(x, 0, x + 16, 0); gr.addColorStop(0, '#8a8a3a'); gr.addColorStop(0.5, '#d8d08a'); gr.addColorStop(1, '#7a7a2a');
      g.fillStyle = gr; g.fillRect(x, 0, 15, h);
      for (let y = (x * 7) % 64; y < h; y += 64) { g.fillStyle = 'rgba(80,70,20,0.6)'; g.fillRect(x, y, 15, 3); }
    }
  });
  T.paper = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#ffe8c0'; g.fillRect(0, 0, w, h);
    blob(g, w / 2, h / 2, 160, 'rgba(255,200,120,0.5)');
    g.fillStyle = '#4a2a1a';
    for (let x = 0; x <= w; x += 42) g.fillRect(x, 0, 4, h);
    for (let y = 0; y <= h; y += 42) g.fillRect(0, y, w, 4);
  });
  T.ripples = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(19);
    g.fillStyle = '#c8d8d8'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(255,255,255,${0.2 + rnd() * 0.3})`; g.lineWidth = 1; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 8 + rnd() * 30, 3 + rnd() * 8, 0, 0, 7); g.stroke(); }
  });
  T.leafDot = canvasTexture(32, 32, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.beginPath();
    for (let k = 0; k < 10; k++) { const a = k * 0.628, r = k % 2 ? 6 : 14; g.lineTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); }
    g.fill();
  }, { repeat: false });
  T.sky = canvasTexture(2048, 1024, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#3a5a90'); gr.addColorStop(0.3, '#7a96c0'); gr.addColorStop(0.44, '#f0b882'); gr.addColorStop(0.5, '#ffd498'); gr.addColorStop(0.52, '#e8c8a0'); gr.addColorStop(1, '#a88a6a');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    cloudSky(g, w, h, SUN_DIR, { seed: 23, shade: [184, 142, 147], light: [255, 222, 169], cover: 0.51, stretch: 3 });
    const rnd = lcg(23);
    // Layered mist in the valleys. Tree silhouettes and tiered roofs on the nearer ridges.
    for (const [base, amp, col, n] of [[0.441, 0.079, '#a68b99', 5], [0.465, 0.054, '#78647a', 8], [0.49, 0.037, '#48435a', 11]]) {
      const ph = rnd() * 6;
      const ridge = (x) => {
        const a = x / w * Math.PI * 2;
        return h * (base - amp * (0.46 * Math.sin(a * n + ph) + 0.32 * Math.cos(a * 3) + 0.16 * Math.sin(a * 23) + 0.06 * Math.sin(a * 59)));
      };
      const haze = g.createLinearGradient(0, (base - amp) * h, 0, h * 0.53);
      haze.addColorStop(0, col); haze.addColorStop(1, n === 11 ? '#81655e' : '#f8c99e');
      g.fillStyle = haze; g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w; x++) g.lineTo(x, ridge(x));
      g.lineTo(w, h); g.fill();
      if (n === 5) continue;
      g.beginPath();
      for (let x = 1; x < w; x += 2) {
        const y = ridge(x);
        g.moveTo(x - 2, y + 3); g.lineTo(x, y - 2 - rnd() * 9); g.lineTo(x + 2, y + 3);
      }
      g.fill();
      if (n !== 8) continue;
      for (const u of [0.225, 0.535, 0.798]) {
        const x = w * u, y = ridge(x);
        g.fillRect(x - 0.7, y - 48, 1.4, 50);
        for (let i = 0; i < 4; i++) {
          const r = 14 - 1.5 * i, top = y - 8 - i * 8;
          g.fillRect(x - r * 0.52, top, r * 1.04, 12);
          g.beginPath(); g.moveTo(x - r, top - 3);
          g.quadraticCurveTo(x - r * 0.7, top, x, top - 8);
          g.quadraticCurveTo(x + r * 0.7, top, x + r, top - 3);
          g.lineTo(x + r - 2, top); g.lineTo(x - r + 2, top); g.fill();
        }
      }
    }
  }, { repeat: false });
  return T;
}
