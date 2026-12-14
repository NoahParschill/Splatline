// MIDNIGHT MUSEUM: a natural history and art museum at night. Moonlight falls through the glass
// roof of the atrium onto a giant dinosaur skeleton on its plinth. Around it: a hall of antiquities
// behind each team's spawn (statues, a sarcophagus in a glass case, partition walls with paintings),
// a gem vault with glowing crystals and a security laser grid, an armoury with knights and a horse
// in barding, and long painting galleries along both sides. ALPHA spawns in the north hall.
// Easter eggs: the dinosaur turns its head toward you while you are not looking at it, the eyes of
// a portrait follow you, a rubber duck in a display case ("rare specimen"), a paper crown in the
// crown case, and a blank canvas on an easel with a WET PAINT sign.
// Hitboxes: walls, cases and plinths are exact boxes; figures stand on stacked boxes inside them.
import * as THREE from 'three';
import { Occluders } from './Occluders.js';
import { boxAt, worldUV, canvasTexture, lcg } from './ViewKit.js';
import { bakedMaterial } from './BakedLight.js';
import { modelParts } from './ModelLib.js';
import { Kit, darken, lighten, at, colored, panel, boxAO, buildBuckets, skyDome } from './MapKit.js';

const HX = 24, HZ = 22, WING_H = 5, ATRIUM_H = 10;
const MOON_DIR = new THREE.Vector3(0.3, 0.88, 0.36).normalize();
const WALL = 0xe0d6c4, TRIM = 0x4a3424, GOLD = 0xc8a050, BONE = 0xd8ccb0, MARBLE = 0xf2efe8, STEEL = 0xa8acb4;

// Blender models (assets/models/museum.glb): role -> [bucket, colour, uv tile]
const STATUE = { plinth: ['stone', 0xd8d2c8, 1.5], marble: ['statue', MARBLE, 1], plaque: ['gold', 0x8a7040] };
const KNIGHT = { plinth: ['stone', 0x7a746a, 1.2], steel: ['steel', STEEL], dark: ['trim', 0x111111], leather: ['leather', 0x4a2a1a], gold: ['gold', GOLD] };
const HORSE = { plinth: ['stone', 0x7a746a, 1.5], hide: ['leather', 0x5a3a26], mane: ['leather', 0x2a1a10], hoof: ['leather', 0x222222], cloth: ['cloth', 0x8a1a1a],
  gold: ['gold', GOLD], steel: ['steel', STEEL], leather: ['leather', 0x3a2216] };
const DINO = { plinth: ['stone', 0x5a5650, 2], bone: ['bone', BONE, 1], darkbone: ['bone', 0x9a8a6a, 1], steel: ['steel', 0x3a3a3e], gold: ['gold', 0x8a7040] };
const SCULPTURE = { plinth: ['stone', 0x2a2a2e, 1], bronze: ['bronze', 0xb08040], plaque: ['gold', 0x8a7040] };
const URN = { clay: ['urn', 0xc06a3a], band: ['urn', 0x1a1a1a] };
const RACK = { wood: ['panel', 0xffffff, 1], darkwood: ['trim', 0x3a2a1c], steel: ['steel', STEEL], leather: ['leather', 0x3a2216] };

// a box given in a figure's own frame (turned by a multiple of a right angle) at (x, z)
function turnedSolid(K, x, z, rot, min, max, kind) {
  const c = Math.round(Math.cos(rot)), s = Math.round(Math.sin(rot));
  const P = [[min[0], min[2]], [max[0], max[2]]].map(([a, b]) => [a * c + b * s, -a * s + b * c]);
  K.solid([x + Math.min(P[0][0], P[1][0]), min[1], z + Math.min(P[0][1], P[1][1])], [x + Math.max(P[0][0], P[1][0]), max[1], z + Math.max(P[0][1], P[1][1])], kind);
}
// boxes along a polyline of (x, y) points that rises (or falls) monotonically: one box per height step,
// each standing on the one below (so overhead steps count as stacked); r: half thickness
function stairs(K, pts, r, rz, z, y0, y1, step, kind, dx = 0) {
  const xAt = (y) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
      if ((y - ay) * (y - by) <= 0 && ay !== by) return ax + (bx - ax) * (y - ay) / (by - ay);
    }
    return Math.abs(y - pts[0][1]) < Math.abs(y - pts[pts.length - 1][1]) ? pts[0][0] : pts[pts.length - 1][0];
  };
  const n = Math.max(1, Math.round((y1 - y0) / step));
  for (let i = 0; i < n; i++) {
    const a = y0 + (y1 - y0) * i / n, b = y0 + (y1 - y0) * (i + 1) / n;
    const xs = [xAt(a), xAt(b), ...pts.filter(([, y]) => y > a && y < b).map(([x]) => x)];
    K.solid([dx + Math.min(...xs) - r, a, z - rz], [dx + Math.max(...xs) + r, b, z + rz], kind);
  }
}

function lamp(K, x, y, z, color, power, range, dir = null, los = true) {
  if (!K.view) return;
  // Give the existing pools of light a visible source in each gallery.
  if (y >= 4.6 && y <= 4.7) {
    const r = dir ? 0.19 : 0.31;
    K.geo('trim', colored(at(new THREE.CylinderGeometry(r, r, 0.28, 12), x, WING_H - 0.14, z), 0x392d27));
    K.geo('gold', colored(at(new THREE.CylinderGeometry(r, r, 0.04, 12), x, WING_H - 0.30, z), GOLD));
    K.geo('glow', colored(at(new THREE.CylinderGeometry(r * 0.84, r * 0.84, 0.025, 12), x, WING_H - 0.33, z), color));
    power *= dir ? 2.4 : 1.65;
  }
  const l = { pos: new THREE.Vector3(x * K.s, y, z * K.s), color, power, range, wrap: 0.4 };
  if (!los) l.los = false;
  if (dir) { l.dir = new THREE.Vector3(dir[0] * K.s, dir[1], dir[2] * K.s).normalize(); l.cone = [0.45, 0.85]; }
  K.lamps.push(l);
}

function bone(a, b, r0, r1 = r0, seg = 6) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), L = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, L, seg).translate(0, L / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return g.translate(A.x, A.y, A.z);
}

// ------------------------------------------------------------------ walls and paintings
// A wall along x (axis 'x') or along z, from a0 to a1 on that axis and c0..c1 across it, h high,
// with door gaps [g0, g1] that are gapH high. Wood panelling below, plaster above, flush with the hitbox.
function wall(K, axis, a0, a1, c0, c1, h, gaps = [], gapH = 3.2, o = {}) {
  const B = (u0, u1, y0, y1, e = 0) => (axis === 'x' ? [[u0, y0, c0 - e], [u1, y1, c1 + e]] : [[c0 - e, y0, u0], [c1 + e, y1, u1]]);
  const parts = [];
  let u = a0;
  for (const [g0, g1] of gaps) { if (g0 > u) parts.push([u, g0, 0]); parts.push([g0, g1, gapH]); u = g1; }
  if (a1 > u) parts.push([u, a1, 0]);
  for (const [u0, u1, y0] of parts) {
    const [mn, mx] = B(u0, u1, y0, h);
    K.solid(mn, mx, y0 > 0 ? 'roof' : 'tall');
    if (!K.view) continue;
    if (y0 === 0) {
      K.box(...B(u0, u1, 0, 1.0), 'panel', o.panel ?? 0xffffff, { solid: false, seg: 0.8, uv: 2 });
      K.box(...B(u0, u1, 1.0, h), 'wall', o.col ?? WALL, { solid: false, seg: 0.8, uv: 2.5 });
      K.geo('trim', colored(boxAt(...B(u0, u1, 1.0, 1.07, 0.03)), TRIM));
      K.geo('trim', colored(boxAt(...B(u0, u1, 0, 0.14, 0.015)), darken(TRIM, 0.3)));
    } else K.box(mn, mx, 'wall', o.col ?? WALL, { solid: false, seg: 0.8, uv: 2.5 });
    if (h > 6) K.geo('trim', colored(boxAt(...B(u0, u1, h - 0.6, h - 0.4, 0.06)), lighten(WALL, 0.3)));   // cornice
  }
  if (!K.view) return;
  for (const [g0, g1] of gaps) {   // door frames and exit signs
    for (const g of [g0, g1]) K.geo('trim', colored(boxAt(...B(g - 0.08, g + 0.08, 0, gapH + 0.08, 0.04)), TRIM));
    K.geo('trim', colored(boxAt(...B(g0 - 0.08, g1 + 0.08, gapH, gapH + 0.16, 0.04)), TRIM));
    if (o.exit) {
      const m = (g0 + g1) / 2;
      K.geo('sign', colored(axis === 'x' ? boxAt([m - 0.3, gapH + 0.25, c0 - 0.06], [m + 0.3, gapH + 0.5, c1 + 0.06]) : boxAt([c0 - 0.06, gapH + 0.25, m - 0.3], [c1 + 0.06, gapH + 0.5, m + 0.3]), 0xffffff));
      lamp(K, axis === 'x' ? m : c0 - 0.4, gapH + 0.3, axis === 'x' ? c0 - 0.4 : m, 0x40ff80, 0.35, 2.5, null, false);
    }
  }
}

// a framed painting on a wall surface at (x, y, z) facing (nx, nz), lit by a picture light
const ART = { n: 0 };
function painting(K, x, y, z, w, h, nx, nz, cell = ART.n++ % 8, frame = GOLD) {
  if (!K.view) return;
  const rot = Math.atan2(nx, nz);
  const u0 = (cell % 4) / 4, v0 = 1 - (Math.floor(cell / 4) + 1) / 2;
  K.geo('gold', colored(new THREE.BoxGeometry(w + 0.2, h + 0.2, 0.07).translate(0, 0, 0.035).rotateY(rot).translate(x, y, z), frame));
  // The spotlight is narrow enough to miss the corners of a single quad.
  const canvas = new THREE.PlaneGeometry(w, h, 6, 4);
  const uv = canvas.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * 0.25, v0 + uv.getY(i) * 0.5);
  K.geo('art', colored(canvas.translate(0, 0, 0.075).rotateY(rot).translate(x, y, z), 0xffffff));
  const width = Math.min(0.9, w * 0.52);
  K.geo('gold', colored(new THREE.BoxGeometry(0.045, 0.045, 0.21).translate(0, h / 2 + 0.19, 0.11).rotateY(rot).translate(x, y, z), GOLD));
  K.geo('gold', colored(new THREE.BoxGeometry(width, 0.07, 0.08).translate(0, h / 2 + 0.19, 0.21).rotateY(rot).translate(x, y, z), GOLD));
  K.geo('glow', colored(new THREE.BoxGeometry(width - 0.07, 0.02, 0.05).translate(0, h / 2 + 0.145, 0.21).rotateY(rot).translate(x, y, z), 0xffddaa));
  lamp(K, x + nx * 0.7, y + h / 2 + 0.4, z + nz * 0.7, 0xffe2b8, 2.5, 3.4, [-nx * 0.55, -1, -nz * 0.55]);
}

function floor(K, key, x0, z0, x1, z1, scale) {
  if (!K.view) return;
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, Math.ceil((x1 - x0) / 0.6), Math.ceil((z1 - z0) / 0.6)).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  K.geo(key, colored(worldUV(g, scale), 0xffffff));
}

function ceiling(K, x0, z0, x1, z1, y) {
  K.solid([x0, y, z0], [x1, y + 0.4, z1], 'roof');
  if (!K.view) return;
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, Math.ceil((x1 - x0) / 0.8), Math.ceil((z1 - z0) / 0.8)).rotateX(Math.PI / 2).translate((x0 + x1) / 2, y, (z0 + z1) / 2);
  K.geo('ceiling', colored(worldUV(g, 3), 0xffffff));
  for (let x = x0 + 3; x < x1 - 1; x += 3) K.geo('trim', colored(boxAt([x - 0.1, y - 0.22, z0], [x + 0.1, y, z1]), lighten(WALL, 0.2)));
}

// a display case: a wooden base with a glass hood on top; the hitbox is the whole case
function vitrine(K, x, z, w, d, inner, base = 0.95, top = 1.5) {
  K.solid([x - w / 2, 0, z - d / 2], [x + w / 2, top, z + d / 2], 'medium');
  if (!K.view) return;
  if (!K.model('detail_plinth', x, 0, z, {
    body: ['panel', 0xffffff, 1.2], brass: ['gold', 0xa58143],
  }, 0, [w, base, d])) {
    K.box([x - w / 2, 0, z - d / 2], [x + w / 2, base, z + d / 2], 'panel', 0xffffff, { solid: false, uv: 1.2 });
  }
  K.geo('trim', colored(boxAt([x - w / 2 - 0.02, base - 0.06, z - d / 2 - 0.02], [x + w / 2 + 0.02, base, z + d / 2 + 0.02]), 0x8a7040));
  K.geo('glass', colored(boxAt([x - w / 2 + 0.01, base, z - d / 2 + 0.01], [x + w / 2 - 0.01, top, z + d / 2 - 0.01]), 0xffffff));
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) K.geo('gold', colored(boxAt([x + sx * w / 2 - 0.02, base, z + sz * d / 2 - 0.02], [x + sx * w / 2 + 0.02, top, z + sz * d / 2 + 0.02]), 0x8a7040));
  if (inner) inner(x, base, z);
}

// ------------------------------------------------------------------ figures
function statue(K, x, z, pose) {
  K.solid([x - 0.65, 0, z - 0.65], [x + 0.65, 1.0, z + 0.65], 'low');
  K.disc(x, z, 0.26, 0.55, 'can', 1.0);                                    // drapery
  K.solid([x - 0.2, 1.55, z - 0.13], [x + 0.2, 2.72, z + 0.13], 'can');      // torso
  K.solid([x - 0.11, 2.72, z - 0.11], [x + 0.11, 2.94, z + 0.11], 'can');    // head
  if (!K.view) return;
  if (K.model(pose ? 'museum_statue_b' : 'museum_statue_a', x, 0, z, STATUE)) return;
  K.box([x - 0.65, 0, z - 0.65], [x + 0.65, 1.0, z + 0.65], 'stone', 0xd8d2c8, { solid: false, uv: 1.5 });
  K.geo('stone', colored(boxAt([x - 0.72, 0.9, z - 0.72], [x + 0.72, 1.0, z + 0.72]), 0xe8e2d8));
  const y = 1.0, M = (g) => K.geo('statue', colored(g, MARBLE));
  M(bone([x - 0.1, y, z], [x - 0.12, y + 0.85, z], 0.08, 0.1));
  M(bone([x + 0.1, y, z + (pose ? 0.15 : 0)], [x + 0.12, y + 0.85, z], 0.08, 0.1));
  M(new THREE.ConeGeometry(0.34, 0.75, 10).translate(x, y + 0.75, z));                 // drapery
  M(new THREE.CapsuleGeometry(0.2, 0.45, 4, 10).scale(1.15, 1, 0.75).translate(x, y + 1.35, z));
  M(at(new THREE.SphereGeometry(0.13, 12, 10), x, y + 1.82, z));
  M(bone([x, y + 1.62, z], [x, y + 1.72, z], 0.06));
  M(bone([x - 0.24, y + 1.55, z], pose ? [x - 0.5, y + 2.05, z - 0.1] : [x - 0.3, y + 1.05, z + 0.05], 0.05, 0.045));
  if (pose) M(bone([x + 0.24, y + 1.55, z], [x + 0.32, y + 1.3, z - 0.12], 0.05, 0.04));   // the other arm broke off long ago
  else M(bone([x + 0.24, y + 1.55, z], [x + 0.36, y + 1.1, z - 0.2], 0.05, 0.045));
  M(new THREE.TorusGeometry(0.12, 0.02, 5, 12).rotateX(Math.PI / 2).translate(x, y + 1.9, z));   // laurel
}

function knight(K, x, z, rot, plume = 0xa82a2a) {
  K.solid([x - 0.5, 0, z - 0.5], [x + 0.5, 0.5, z + 0.5], 'low');
  turnedSolid(K, x, z, rot, [-0.2, 0.5, -0.12], [0.2, 1.35, 0.12], 'can');   // legs, torso, helm
  K.disc(x, z, 0.25, 0.65, 'can', 1.35);
  K.disc(x, z, 0.15, 0.4, 'can', 2.0);
  if (!K.view) return;
  if (K.model('museum_knight', x, 0, z, { ...KNIGHT, plume: ['cloth', plume] }, rot)) return;
  K.box([x - 0.5, 0, z - 0.5], [x + 0.5, 0.5, z + 0.5], 'stone', 0x7a746a, { solid: false, uv: 1.2 });
  const parts = [];
  const y = 0.5, S = (g) => parts.push(g);
  for (const s of [-1, 1]) {
    S(bone([s * 0.11, y, 0], [s * 0.11, y + 0.45, 0], 0.07, 0.08));
    S(bone([s * 0.11, y + 0.47, 0], [s * 0.12, y + 0.85, 0], 0.08, 0.09));
    S(at(new THREE.SphereGeometry(0.075, 8, 6), s * 0.11, y + 0.46, -0.04));
    S(new THREE.BoxGeometry(0.12, 0.06, 0.26).translate(s * 0.11, y + 0.03, -0.05));
    S(at(new THREE.SphereGeometry(0.12, 10, 8), s * 0.27, y + 1.42, 0));             // pauldrons
    S(bone([s * 0.29, y + 1.38, 0], [s * 0.31, y + 1.05, -0.08], 0.055, 0.05));
    S(bone([s * 0.31, y + 1.05, -0.08], [s * 0.2, y + 0.95, -0.25], 0.05, 0.05));
  }
  S(new THREE.ConeGeometry(0.3, 0.32, 10, 1, true).translate(0, y + 0.92, 0));      // tassets
  S(new THREE.CapsuleGeometry(0.21, 0.3, 4, 10).scale(1.05, 1, 0.8).translate(0, y + 1.25, 0));
  S(new THREE.CylinderGeometry(0.13, 0.14, 0.26, 10).translate(0, y + 1.66, 0));   // helm
  S(new THREE.ConeGeometry(0.14, 0.14, 10).translate(0, y + 1.86, 0));
  parts.forEach((g) => K.geo('steel', colored(g.rotateY(rot).translate(x, 0, z), STEEL)));
  K.geo('trim', colored(new THREE.BoxGeometry(0.2, 0.025, 0.02).translate(0, y + 1.68, -0.135).rotateY(rot).translate(x, 0, z), 0x111111));   // visor slit
  K.geo('cloth', colored(new THREE.ConeGeometry(0.06, 0.35, 6).rotateX(0.5).translate(0, y + 2.0, 0.08).rotateY(rot).translate(x, 0, z), plume));
  // a halberd in the right hand
  K.geo('trim', colored(bone([0.2, 0.5, -0.25], [0.2, 2.75, -0.25], 0.022).rotateY(rot).translate(x, 0, z), 0x5a3a22));
  K.geo('steel', colored(new THREE.BoxGeometry(0.02, 0.24, 0.2).translate(0.2, 2.5, -0.33).rotateY(rot).translate(x, 0, z), STEEL));
  K.geo('steel', colored(new THREE.ConeGeometry(0.03, 0.25, 4).translate(0.2, 2.86, -0.25).rotateY(rot).translate(x, 0, z), STEEL));
}

function horse(K, cx, cz) {   // a horse in barding on a plinth, head toward +x
  K.solid([cx - 2.6, 0, cz - 1.2], [cx + 2.6, 0.5, cz + 1.2], 'low');
  for (const [lx, lz] of [[-1.05, -0.28], [-1.05, 0.28], [1.05, -0.28], [1.05, 0.28]]) K.round(cx + lx, cz + lz, 0.08, 1.7);
  K.solid([cx - 1.2, 1.38, cz - 0.62], [cx + 1.2, 2.0, cz + 0.62], 'medium');   // the cloth over the body
  K.solid([cx - 1.0, 2.0, cz - 0.3], [cx + 1.0, 2.3, cz + 0.3], 'medium');
  // neck in steps up from the body, the head held high, the tail in steps down to 1.2
  const neck = [[1.06, 2.0], [1.1, 2.05], [1.35, 2.4], [1.6, 2.75], [1.78, 3.0], [1.85, 3.1]];
  stairs(K, neck, 0.3, 0.3, cz, 2.0, 2.56, 0.28, 'medium', cx);
  stairs(K, neck, 0.19, 0.2, cz, 2.56, 3.1, 0.18, 'medium', cx);
  K.solid([cx + 1.72, 2.9, cz - 0.13], [cx + 2.46, 3.18, cz + 0.13], 'medium');
  stairs(K, [[-1.62, 1.15], [-1.62, 1.22], [-1.65, 1.5], [-1.55, 1.85], [-1.35, 2.1]], 0.15, 0.15, cz, 1.15, 2.1, 0.32, 'medium', cx);
  if (!K.view) return;
  if (K.model('museum_horse', cx, 0, cz, HORSE)) return;
  K.box([cx - 2.6, 0, cz - 1.2], [cx + 2.6, 0.5, cz + 1.2], 'stone', 0x7a746a, { solid: false, uv: 1.5 });
  const y = 0.5, H = (g, col = 0x5a3a26, key = 'leather') => K.geo(key, colored(g.translate(cx, 0, cz), col));
  H(new THREE.CapsuleGeometry(0.5, 1.6, 6, 12).rotateZ(Math.PI / 2).scale(1, 1, 0.9).translate(0, y + 1.42, 0));
  for (const [lx, lz] of [[-1.05, -0.28], [-1.05, 0.28], [1.05, -0.28], [1.05, 0.28]]) {
    H(bone([lx, y, lz], [lx, y + 0.6, lz], 0.07, 0.08));
    H(bone([lx, y + 0.6, lz], [lx, y + 1.2, lz], 0.09, 0.13));
    H(new THREE.CylinderGeometry(0.09, 0.1, 0.12, 8).translate(lx, y + 0.06, lz), 0x222222);
  }
  H(bone([1.3, y + 1.6, 0], [1.95, y + 2.35, 0], 0.3, 0.2));                         // neck
  H(new THREE.BoxGeometry(0.75, 0.28, 0.28).translate(0.25, 0, 0).rotateZ(-0.9).translate(2.05, y + 2.3, 0));
  H(new THREE.BoxGeometry(0.62, 0.3, 0.32).rotateZ(-0.9).translate(2.32, y + 2.1, 0), STEEL, 'steel');   // chanfron
  H(new THREE.ConeGeometry(0.04, 0.3, 5).rotateZ(-1.0).translate(2.6, y + 2.25, 0), STEEL, 'steel');
  H(bone([-1.6, y + 1.5, 0], [-1.85, y + 0.75, 0], 0.09, 0.05), 0x2a1a10);             // tail
  // the caparison: a red cloth with a gold hem draped over the body
  H(new THREE.CylinderGeometry(0.66, 0.74, 0.62, 16, 1, true).scale(1.9, 1, 1).translate(0, y + 1.18, 0), 0x8a1a1a, 'cloth');
  H(new THREE.CylinderGeometry(0.75, 0.75, 0.08, 16, 1, true).scale(1.9, 1, 1).translate(0, y + 0.86, 0), GOLD, 'gold');
  H(new THREE.CapsuleGeometry(0.2, 0.3, 4, 8).rotateZ(Math.PI / 2).translate(0, y + 1.98, 0), 0x3a2216);   // saddle
}

// ------------------------------------------------------------------ rooms (north half)
function atriumHalf(K) {
  wall(K, 'x', -9.6, 9.6, 7.0, 7.6, ATRIUM_H, [[-7, -4], [-1.5, 1.5], [4, 7]], 3.4, { exit: true });
  for (const sx of [-1, 1]) {
    const [c0, c1] = sx > 0 ? [9.0, 9.6] : [-9.6, -9.0];
    wall(K, 'z', 0, 7.0, c0, c1, ATRIUM_H, [[2, 5]], 3.4);
    K.round(sx * 6.6, 4.6, 0.42, ATRIUM_H);
    if (K.view) {
      K.geo('stone', colored(at(new THREE.CylinderGeometry(0.46, 0.46, ATRIUM_H, 20), sx * 6.6, ATRIUM_H / 2, 4.6), MARBLE));
      K.geo('stone', colored(at(new THREE.BoxGeometry(1.2, 0.3, 1.2), sx * 6.6, 0.15, 4.6), 0xd8d2c8));
      K.geo('stone', colored(at(new THREE.BoxGeometry(1.2, 0.35, 1.2), sx * 6.6, ATRIUM_H - 0.6, 4.6), 0xd8d2c8));
      for (const y of [0.36, 0.55, 9.02, 9.20]) {
        K.geo('gold', colored(at(new THREE.CylinderGeometry(0.50, 0.50, 0.073, 20), sx * 6.6, y, 4.6), GOLD));
      }
      painting(K, sx * 9.6, 2.2, 1.0, 1.2, 1.4, sx, 0);                                 // gallery side of the atrium wall
      // big banners over the arches on the atrium side
      const bannerX = sx * 5.5;
      K.geo('cloth', colored(panel(1.6, 3.6).rotateY(Math.PI).translate(bannerX, 6.6, 6.97), sx > 0 ? 0x255791 : 0x91253b));
      K.geo('gold', colored(at(new THREE.CylinderGeometry(0.05, 0.05, 1.94, 8).rotateZ(Math.PI / 2), bannerX, 8.4, 6.93), GOLD));
      for (const dx of [-0.71, 0.71]) K.geo('cloth', colored(panel(0.035, 3.6).translate(bannerX + dx, 6.6, 6.94), GOLD));
      K.geo('cloth', colored(new THREE.RingGeometry(0.45, 0.48, 32).translate(bannerX, 6.7, 6.94), GOLD));
      K.geo('cloth', colored(panel(0.41, 0.41).rotateZ(Math.PI / 4).translate(bannerX, 6.7, 6.94), 0xffdda0));
    }
    // benches
    const [b0, b1] = sx > 0 ? [1.8, 3.6] : [-3.6, -1.8];
    K.solid([b0, 0.4, 4.4], [b1, 0.55, 4.9], 'low');
    if (K.view) {
      K.geo('panel', colored(worldUV(boxAt([b0, 0.4, 4.4], [b1, 0.55, 4.9]), 1), 0xffffff));
      for (const x of [b0 + 0.15, b1 - 0.15]) K.geo('trim', colored(boxAt([x - 0.06, 0, 4.45], [x + 0.06, 0.4, 4.85]), 0x2a2a2a));
    }
  }
  K.solid([-9.6, ATRIUM_H, 0], [9.6, ATRIUM_H + 0.4, 7.6], 'roof');   // the glass roof (see skylight)
  floor(K, 'marble', -9.6, 0, 9.6, 7.0, 1.6);
  lamp(K, 0, 8.6, 6.0, 0xffe0b0, 3.0, 14, [0, -0.6, -0.8]);
}

function antiquities(K) {   // the hall behind the spawn
  floor(K, 'parquet', -9.6, 7.0, 9.6, 22, 2);
  ceiling(K, -9.6, 7.6, 9.6, 22, WING_H);
  for (const sx of [-1, 1]) {
    const [c0, c1] = sx > 0 ? [9.0, 9.6] : [-9.6, -9.0];
    wall(K, 'z', 7.6, 22, c0, c1, WING_H, [[12, 15]], 3.0, { exit: true });
    painting(K, sx * 9.0, 2.2, 9.8, 1.4, 1.1, -sx, 0);
    painting(K, sx * 9.0, 2.3, 18.6, 2.2, 1.5, -sx, 0);
    statue(K, sx * 5.2, 11.2, sx > 0);
    lamp(K, sx * 5.2, 4.7, 11.2, 0xfff0d8, 1.8, 5, [0, -1, 0]);
    // partition walls with paintings on both sides
    const [p0, p1] = sx > 0 ? [2.6, 6.6] : [-6.6, -2.6];
    wall(K, 'x', p0, p1, 16.2, 16.6, 2.6);
    painting(K, sx * 4.6, 1.6, 16.2, 1.7, 1.1, 0, -1);
    painting(K, sx * 4.6, 1.6, 16.6, 1.7, 1.1, 0, 1);
    // urns on short plinths by the arches
    const ux = sx * 8.5, uz = 8.6;
    K.solid([ux - 0.4, 0, uz - 0.4], [ux + 0.4, 0.6, uz + 0.4], 'low');
    K.disc(ux, uz, 0.3, 0.95, 'can', 0.6);
    if (K.view && K.model('museum_urn', ux, 0.6, uz, URN)) K.box([ux - 0.4, 0, uz - 0.4], [ux + 0.4, 0.6, uz + 0.4], 'stone', 0x8a8478, { solid: false, uv: 1 });
    else if (K.view) {
      K.box([ux - 0.4, 0, uz - 0.4], [ux + 0.4, 0.6, uz + 0.4], 'stone', 0x8a8478, { solid: false, uv: 1 });
      const urn = new THREE.LatheGeometry([[0, 0], [0.18, 0], [0.22, 0.08], [0.36, 0.42], [0.3, 0.7], [0.16, 0.85], [0.2, 0.98], [0, 0.98]].map(([r, y]) => new THREE.Vector2(r, y)), 18);
      K.geo('urn', colored(urn.translate(ux, 0.6, uz), (c, x, y) => c.setHex(y > 1.0 && y < 1.2 ? 0x1a1a1a : 0xc06a3a)));
    }
  }
  // the sarcophagus in its glass case
  vitrine(K, 0, 13.5, 2.6, 1.4, (x, y, z) => {
    K.geo('gold', colored(new THREE.CapsuleGeometry(0.34, 1.5, 4, 12).rotateZ(Math.PI / 2).scale(1, 0.55, 1).translate(x, y + 0.2, z), 0xd8a840));
    K.geo('paint', colored(new THREE.SphereGeometry(0.24, 12, 10).scale(1, 0.6, 0.9).translate(x + 0.78, y + 0.3, z), 0x2a4a8a));
    K.geo('gold', colored(new THREE.SphereGeometry(0.16, 12, 10).scale(1, 0.6, 1).translate(x + 0.86, y + 0.36, z), 0xe8b850));
    for (let i = 0; i < 5; i++) K.geo('paint', colored(new THREE.BoxGeometry(0.05, 0.02, 0.6).translate(x - 0.6 + i * 0.25, y + 0.39, z), 0x2a4a8a));
  }, 0.75, 1.35);
  lamp(K, 0, 4.7, 13.5, 0xfff0d8, 2.0, 5.5, [0, -1, 0]);
  // the back wall: three paintings, the middle one a portrait
  painting(K, -5.4, 2.4, 22, 2.2, 1.5, 0, -1, 0);
  painting(K, 5.4, 2.4, 22, 2.2, 1.5, 0, -1, 4);
  painting(K, 0, 2.5, 22, 1.2, 1.5, 0, -1, K.team === 0 ? 3 : 7);
  if (K.team === 0 && K.view) K.portrait = { x: 0, y: 2.5, z: 22 - 0.08, w: 1.2, h: 1.5 };
  lamp(K, 0, 4.6, 19.5, 0xffd8a0, 1.6, 9);
  for (const x of [-5.5, 5.5]) lamp(K, x, 4.6, 14.5, 0xffd8a0, 1.2, 8);
  // the guard's desk by the east arch
  K.solid([6.8, 0, 19.4], [8.6, 0.85, 20.4]);
  if (K.view) {
    K.box([6.8, 0, 19.4], [8.6, 0.85, 20.4], 'panel', 0xffffff, { solid: false, uv: 1.2 });
    K.geo('paint', colored(at(new THREE.CylinderGeometry(0.045, 0.04, 0.11, 10), 7.2, 0.905, 19.8), 0xf4f0e8));
    K.geo('glow', colored(at(new THREE.BoxGeometry(0.4, 0.28, 0.04), 8.0, 1.0, 19.85), 0x5a8aff));
    lamp(K, 8.0, 1.1, 19.5, 0x6a9aff, 0.6, 3, null, false);
  }
}

function gemVault(K) {   // the north-east room
  floor(K, 'carpet', 9.0, 7.0, 24, 22, 2);
  ceiling(K, 9.6, 0, 24, 22, WING_H);
  wall(K, 'x', 9.6, 24, 7.0, 7.6, WING_H, [[14, 19]], 3.0, { exit: true });
  const cols = [0xb050ff, 0x40e0ff, 0x60ff90, 0xff50b0];
  const crystal = (x, y, z, col, n = 5, s = 1) => {
    if (!K.view) return;
    const rnd = lcg(Math.round(x * 13 + z * 7));
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.3, tilt = 0.2 + rnd() * 0.4, L = (0.25 + rnd() * 0.25) * s;
      K.geo('crystal', colored(new THREE.ConeGeometry(0.06 * s, L, 6).translate(0, L / 2, 0).rotateZ(tilt).rotateY(a).translate(x, y, z), col));
    }
  };
  // the geode in the middle (cut open, purple crystals inside)
  const gx = 17.5, gz = 15.0;
  K.disc(gx, gz, 1.15, 0.9, 'can');
  K.disc(gx, gz, 0.75, 0.55, 'can', 0.9);
  if (K.view) {
    const g = new THREE.SphereGeometry(1.4, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.05, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 1 + 0.05 * Math.sin(p.getX(i) * 5) * Math.cos(p.getZ(i) * 4); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); }
    g.computeVertexNormals();
    K.geo('stone', colored(g.translate(gx, 0, gz), 0x6a6258));
    for (let i = 0; i < 10; i++) { const a = i * 0.63; crystal(gx + Math.cos(a) * 0.7, 0.9 + Math.sin(i) * 0.25, gz + Math.sin(a) * 0.7, 0xb050ff, 3, 1.6); }
    crystal(gx, 1.35, gz, 0xc070ff, 6, 2.0);
  }
  lamp(K, gx, 2.4, gz, 0xb070ff, 2.6, 7.5, null, false);
  for (const [x, z] of [[13, 11], [13, 19], [21, 15]]) lamp(K, x, 4.6, z, 0x9ab0ff, 1.0, 8);
  K.lasers.push([gx - 3, 0.45, gz - 2.6, gx + 3, 0.45, gz - 2.6], [gx - 3, 0.9, gz + 2.6, gx + 3, 0.9, gz + 2.6]);
  // display cases with glowing crystals
  [[12.6, 10.6], [12.6, 19.4], [21.6, 10.6], [21.0, 19.4]].forEach(([x, z], i) => {
    vitrine(K, x, z, 1.0, 1.0, (cx, y, cz) => {
      if (i === 3 && K.team === 0) {   // a rubber duck: RARE SPECIMEN
        K.geo('paint', colored(new THREE.SphereGeometry(0.13, 12, 10).scale(1.2, 0.9, 1).translate(cx, y + 0.13, cz), 0xffd020));
        K.geo('paint', colored(at(new THREE.SphereGeometry(0.08, 12, 10), cx + 0.1, y + 0.28, cz), 0xffd020));
        K.geo('paint', colored(new THREE.ConeGeometry(0.035, 0.08, 6).rotateZ(-Math.PI / 2).translate(cx + 0.2, y + 0.27, cz), 0xff7a10));
      } else crystal(cx, y, cz, cols[i], 6);
    });
    lamp(K, x, 1.3, z, cols[i], 0.9, 3.5, null, false);
  });
  // wall cabinets on the outer wall
  for (const [z0, z1] of [[9.4, 13.4], [16.6, 20.6]]) {
    K.solid([23.3, 0, z0], [24, 2.2, z1], 'tall');
    if (!K.view) continue;
    K.box([23.3, 0, z0], [24, 0.9, z1], 'panel', 0xffffff, { solid: false, uv: 1.2 });
    K.box([23.3, 2.0, z0], [24, 2.2, z1], 'panel', 0xffffff, { solid: false, uv: 1.2 });
    K.geo('glass', colored(boxAt([23.31, 0.9, z0 + 0.02], [23.98, 2.0, z1 - 0.02]), 0xffffff));
    for (let z = z0 + 0.5; z < z1; z += 0.8) crystal(23.65, 0.9, z, cols[Math.floor(z) % 4], 3, 0.8);
    lamp(K, 23.0, 1.6, (z0 + z1) / 2, 0x80c0ff, 0.8, 3.5, null, false);
  }
  if (K.view) for (const z of [11.4, 18.6]) K.geo('trim', colored(boxAt([9.6, 2.0, z - 1.4], [9.66, 3.4, z + 1.4]), 0x2a2e40));
}

function armoury(K) {   // the north-west room
  floor(K, 'flag', -24, 7.0, -9.0, 22, 2.5);
  ceiling(K, -24, 0, -9.6, 22, WING_H);
  wall(K, 'x', -24, -9.6, 7.0, 7.6, WING_H, [[-19, -14]], 3.0, { exit: true });
  [10.2, 13.6, 17.0, 20.4].forEach((z, i) => {
    knight(K, -23.0, z, -Math.PI / 2, [0xa82a2a, 0x2a4aa8, 0xd8c040, 0x2a8a4a][i]);
    lamp(K, -21.6, 4.6, z, 0xffe0b8, 1.2, 4, [-0.6, -1, 0]);
  });
  horse(K, -16.6, 14.8);
  for (const [x, z] of [[-13, 11], [-13, 19], [-20, 18]]) lamp(K, x, 4.6, z, 0xffd0a0, 1.1, 8);
  lamp(K, -16.6, 4.7, 14.8, 0xfff0d8, 2.0, 6, [0, -1, 0]);
  // weapon racks on the north wall
  for (const [x0, x1] of [[-22.6, -19.4], [-13.6, -10.6]]) {
    K.solid([x0, 0, 21.5], [x1, 0.3, 22], 'low');
    K.solid([x0, 0.3, 21.72], [x1, 1.9, 22], 'tall');
    K.solid([x0, 1.9, 21.5], [x1, 2.2, 22], 'roof');
    if (!K.view) continue;
    if (K.model('museum_rack', (x0 + x1) / 2, 0, 0, RACK, 0, [(x1 - x0) / 3, 1, 1])) continue;
    K.box([x0, 0, 21.5], [x1, 0.3, 22], 'panel', 0xffffff, { solid: false, uv: 1 });
    K.box([x0, 1.9, 21.5], [x1, 2.2, 22], 'panel', 0xffffff, { solid: false, uv: 1 });
    K.geo('trim', colored(boxAt([x0, 0.3, 21.72], [x1, 1.9, 21.76]), 0x3a2a1c));
    for (let x = x0 + 0.3; x < x1 - 0.1; x += 0.45) {
      K.geo('trim', colored(bone([x, 0.3, 21.75], [x, 1.9, 21.75], 0.02), 0x5a3a22));
      K.geo('steel', colored(new THREE.ConeGeometry(0.045, 0.32, 4).translate(x, 2.05, 21.75), STEEL));
    }
  }
  // shields and torches on the walls, banners from the ceiling
  if (K.view) {
    for (const [x, col] of [[-21, 0x8a1a1a], [-18, 0x1a3a7a], [-15, 0xc8a040], [-12, 0x2a6a3a]]) {
      K.geo('paint', colored(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 20).rotateX(Math.PI / 2).translate(x, 2.9, 21.96), col));
      K.geo('steel', colored(new THREE.TorusGeometry(0.42, 0.03, 4, 20).translate(x, 2.9, 21.93), STEEL));
      K.geo('gold', colored(new THREE.BoxGeometry(0.1, 0.5, 0.02).translate(x, 2.9, 21.92), GOLD));
    }
    for (const z of [11.9, 18.7]) {
      K.geo('cloth', colored(panel(1.0, 1.7).rotateY(Math.PI / 2).translate(-23.95, 3.95, z), z < 15 ? 0x7a1a1a : 0x1a2a6a));
      K.geo('trim', colored(bone([-23.9, 2.6, z], [-23.6, 2.9, z], 0.03), 0x2a2a2a));
      K.geo('fire', colored(new THREE.ConeGeometry(0.06, 0.18, 6).translate(-23.6, 3.0, z), 0xffb050));
      lamp(K, -23.3, 3.0, z, 0xff9a40, 1.3, 5, null, false);
    }
  }
  // the crown case
  vitrine(K, -12.4, 19.0, 0.9, 0.9, (x, y, z) => {
    if (K.team === 0) {
      K.geo('gold', colored(new THREE.CylinderGeometry(0.15, 0.13, 0.12, 16, 1, true).translate(x, y + 0.2, z), GOLD));
      for (let i = 0; i < 8; i++) K.geo('gold', colored(new THREE.ConeGeometry(0.025, 0.08, 4).translate(x + Math.cos(i * 0.785) * 0.145, y + 0.3, z + Math.sin(i * 0.785) * 0.145), GOLD));
      K.geo('crystal', colored(at(new THREE.OctahedronGeometry(0.03), x, y + 0.22, z - 0.15), 0xff3050));
    } else {   // only a paper crown is left
      K.geo('paper', colored(new THREE.CylinderGeometry(0.15, 0.15, 0.1, 8, 1, true).translate(x, y + 0.2, z), 0xf4e070));
      for (let i = 0; i < 8; i++) K.geo('paper', colored(new THREE.ConeGeometry(0.04, 0.08, 3).translate(x + Math.cos(i * 0.785) * 0.15, y + 0.29, z + Math.sin(i * 0.785) * 0.15), 0xf4e070));
    }
    K.geo('steel', colored(at(new THREE.CylinderGeometry(0.2, 0.22, 0.1, 16), x, y + 0.05, z), 0x6a1a2a));
  });
  lamp(K, -12.4, 2.2, 19.0, 0xffe0a0, 0.8, 3, null, false);
}

function gallery(K) {   // both long galleries, north half
  for (const sx of [-1, 1]) {
    const R = (a, b) => (sx > 0 ? [a, b] : [-b, -a]);
    const [f0, f1] = R(9.0, 24);
    floor(K, 'parquet', f0, 0, f1, 7.0, 2);
    // partition with paintings on both faces
    const [p0, p1] = R(16.2, 16.6);
    wall(K, 'z', 1.6, 5.4, p0, p1, 2.6);
    painting(K, sx * 16.2, 1.6, 3.5, 2.2, 1.3, -1 * (sx > 0 ? 1 : -1), 0);
    painting(K, sx * 16.6, 1.6, 3.5, 2.2, 1.3, sx > 0 ? 1 : -1, 0);
    // paintings on the outer wall and on the wall to the room
    painting(K, sx * 24, 2.3, 1.8, 1.6, 1.2, -sx, 0);
    painting(K, sx * 24, 2.3, 5.0, 1.6, 1.2, -sx, 0);
    painting(K, sx * 11.8, 2.2, 7.0, 1.6, 1.2, 0, -1);
    painting(K, sx * 21.5, 2.2, 7.0, 1.6, 1.2, 0, -1);
    // a bench in front of the outer paintings
    const [b0, b1] = R(20.6, 21.1);
    K.solid([b0, 0.4, 2.0], [b1, 0.55, 4.6], 'low');
    if (K.view) {
      K.geo('panel', colored(worldUV(boxAt([b0, 0.4, 2.0], [b1, 0.55, 4.6]), 1), 0xffffff));
      for (const z of [2.15, 4.45]) K.geo('trim', colored(boxAt([b0 + 0.04, 0, z - 0.06], [b1 - 0.04, 0.4, z + 0.06]), 0x2a2a2a));
    }
    lamp(K, sx * 13, 4.6, 3.5, 0xffd8a0, 1.3, 8);
    lamp(K, sx * 20, 4.6, 3.5, 0xffd8a0, 1.3, 8);
  }
  // the WET PAINT easel (BRAVO's side only)
  if (K.team === 1) {
    const x = 12.6, z = 5.6;
    K.solid([x - 0.42, 0.75, z - 0.12], [x + 0.42, 1.6, z - 0.08], 'net');
    if (K.view) {
      for (const dx of [-0.35, 0.35]) K.geo('trim', colored(bone([x + dx, 0, z - 0.2], [x + dx * 0.3, 1.8, z], 0.025), 0x8a6a4a));
      K.geo('trim', colored(bone([x, 0, z + 0.35], [x, 1.7, z + 0.02], 0.025), 0x8a6a4a));
      K.geo('paper', colored(boxAt([x - 0.42, 0.75, z - 0.12], [x + 0.42, 1.6, z - 0.08]), 0xfaf8f2));
      K.geo('wetsign', colored(boxAt([x - 0.22, 0.55, z - 0.16], [x + 0.22, 0.72, z - 0.12]), 0xffffff));
      K.geo('paint', colored(at(new THREE.CylinderGeometry(0.13, 0.12, 0.22, 12), x + 0.6, 0.11, z), 0x3a8ad8));
    }
  }
}

function perimeter(K) {
  K.solid([-24.6, 0, 22], [24.6, ATRIUM_H, 22.6], 'tall');
  for (const sx of [-1, 1]) K.solid(sx > 0 ? [24, 0, 0] : [-24.6, 0, 0], sx > 0 ? [24.6, ATRIUM_H, 22.6] : [-24, ATRIUM_H, 22.6], 'tall');
  if (!K.view) return;
  wallSkin(K, 'x', -24.6, 24.6, 22, 22.6);
  wallSkin(K, 'z', 0, 22.6, 24, 24.6);
  wallSkin(K, 'z', 0, 22.6, -24.6, -24);
}
function wallSkin(K, axis, a0, a1, c0, c1) {   // panelling and plaster on a wall that is solid already
  const B = (y0, y1, e = 0) => (axis === 'x' ? [[a0, y0, c0 - e], [a1, y1, c1 + e]] : [[c0 - e, y0, a0], [c1 + e, y1, a1]]);
  K.box(...B(0, 1.0), 'panel', 0xffffff, { solid: false, seg: 0.8, uv: 2 });
  K.box(...B(1.0, WING_H), 'wall', WALL, { solid: false, seg: 0.8, uv: 2.5 });
  K.geo('trim', colored(boxAt(...B(1.0, 1.07, 0.03)), TRIM));
}

function layout(K) {
  ART.n = 0;
  for (const s of [1, -1]) {
    K.s = s;
    atriumHalf(K);
    antiquities(K);
    gemVault(K);
    armoury(K);
    gallery(K);
    perimeter(K);
  }
  K.s = 1;
  dinosaur(K);
  for (const sx of [-1, 1]) sculpture(K, sx * 12.6, 0);
}

function sculpture(K, x, z) {   // an abstract bronze on a round plinth in each gallery
  K.disc(x, z, 0.6, 0.9, 'can');
  K.disc(x, z, 0.24, 1.3, 'can', 0.9);
  if (!K.view) return;
  lamp(K, x, 4.6, z, 0xfff0d8, 1.4, 5, [0, -1, 0]);
  if (K.model('museum_sculpture', x, 0, z, SCULPTURE)) return;
  K.geo('stone', colored(at(new THREE.CylinderGeometry(0.62, 0.66, 0.9, 24), x, 0.45, z), 0x2a2a2e));
  K.geo('bronze', colored(new THREE.TorusKnotGeometry(0.34, 0.09, 80, 10, 2, 3).scale(1, 1.6, 1).translate(x, 1.55, z), 0xb08040));
}

// The dinosaur on its plinth in the middle of the atrium (built once). The head is a separate
// mesh in the view (it moves); here only the body, legs and the plinth.
// the skeleton's spine (museum.py has the same curve): uniform Catmull-Rom, vertebra radius
const SPINE = [[-6.4, 1.35], [-4.6, 2.1], [-2.4, 3.0], [0, 3.5], [1.6, 3.45], [2.8, 3.35]];
function spineAt(t) {
  const n = SPINE.length - 1, f = Math.min(t * n, n - 1e-9), i = Math.floor(f), u = f - i;
  const P = [SPINE[Math.max(i - 1, 0)], SPINE[i], SPINE[i + 1], SPINE[Math.min(i + 2, n)]];
  return [0, 1].map((k) => { const [p0, p1, p2, p3] = P.map((q) => q[k]); return 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3); });
}
const vertR = (t) => 0.05 + 0.11 * Math.min(1, t * 1.6);
const spineY = (x) => { let lo = 0, hi = 1; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (spineAt(m)[0] < x) lo = m; else hi = m; } return spineAt(lo)[1]; };
const RIBS = Array.from({ length: 9 }, (_, k) => [0.4 + 0.27 * k, 0.24 + 0.24 * Math.sin(Math.PI * (k + 0.5) / 9)]);

function dinosaur(K) {
  K.solid([-6.2, 0, -2.0], [6.2, 0.7, 2.0], 'low');
  for (const z of [-0.62, 0.62]) {   // the legs: boxes in steps up the bones, toes on the plinth
    stairs(K, [[0.45, 0.7], [0.45, 0.76], [0.15, 0.95], [0.75, 1.95], [0.1, 3.05], [0.1, 3.1]], 0.13, 0.13, z, 0.7, 3.1, 0.2, 'can');
    K.solid([0.4, 0.7, z - 0.2], [0.95, 0.8, z + 0.2], 'can');
  }
  stairs(K, [[-0.29, 1.75], [0.19, 1.75], [0.19, 1.91], [0.1, 2.4], [0.35, 3.05], [0.35, 3.12]], 0.08, 0.2, 0, 1.75, 3.12, 0.2, 'can');   // pubis and its boot
  K.solid([-0.5, 3.12, -0.2], [0.7, 3.45, 0.2], 'can');                    // ilium
  // the tail rising from 1.35: steps, each on the one below; the back above 2.86 in short lengths
  const S = Array.from({ length: 241 }, (_, i) => { const t = i / 240, [x, y] = spineAt(t); return [x, y, vertR(t)]; });
  const rise = S.slice(0, S.reduce((m, p, i) => (p[1] > S[m][1] ? i : m), 0) + 1);
  for (let k = 0; k < 15; k++) {
    const y0 = 1.3 + k * 0.12, y1 = y0 + 0.12, seg = rise.filter(([, y]) => y >= y0 - 0.02 && y <= y1 + 0.02);
    if (!seg.length) continue;
    const r = Math.max(...seg.map((p) => p[2])) * 0.85;
    K.solid([Math.min(...seg.map((p) => p[0])) - r, y0, -r], [Math.max(...seg.map((p) => p[0])) + r, y1, r], 'can');
  }
  for (let x0 = -2.3; x0 < 2.95; x0 += 0.45) {
    const seg = S.filter(([x]) => x >= x0 && x <= x0 + 0.45);
    const r = Math.max(...seg.map((p) => p[2])) * 0.9, ys = seg.map((p) => p[1]);
    K.solid([x0, Math.max(2.86, Math.min(...ys) - r), -r], [x0 + 0.45, Math.max(...ys) + r, r], 'can');
  }
  // ribs: three boxes down each side of each rib (they stay above 2.86)
  for (const [x, D] of RIBS) {
    const ys = spineY(x) - 0.06, W = D * 0.95;
    const at = (a) => [x - 0.08 * a / (0.8 * Math.PI), ys - D * (1 - Math.cos(a)) / 2, W * Math.sin(a)];
    for (const sz of [-1, 1]) for (const [a0, a1] of [[0.12, 0.27], [0.27, 0.55], [0.55, 0.8]]) {
      const p = [at(a0 * Math.PI), at(((a0 + a1) / 2) * Math.PI), at(a1 * Math.PI)];
      const lo = (k) => Math.min(...p.map((q) => q[k])) - 0.04, hi = (k) => Math.max(...p.map((q) => q[k])) + 0.04;
      K.solid([lo(0), lo(1), sz > 0 ? lo(2) : -hi(2)], [hi(0), hi(1), sz > 0 ? hi(2) : -lo(2)], 'can');
    }
  }
  K.round(-2.6, 0, 0.07, 2.6);
  K.round(2.3, 0, 0.07, 3.2);
  if (!K.view) return;
  for (const [x, z] of [[-4.6, -1.4], [4.6, 1.4], [-4.6, 1.4], [4.6, -1.4]]) lamp(K, x, 7.8, z * 3, 0xfff0d8, 2.6, 12, [-x * 0.15, -1, -z * 0.3]);
  if (K.model('museum_dino_w', 0, 0, 0, DINO)) return;
  K.box([-6.2, 0, -2.0], [6.2, 0.7, 2.0], 'stone', 0x5a5650, { solid: false, uv: 2, seg: 1 });
  K.geo('stone', colored(boxAt([-6.3, 0.62, -2.1], [6.3, 0.7, 2.1]), 0x7a746a));
  K.geo('gold', colored(boxAt([-0.5, 0.25, -2.03], [0.5, 0.5, -2.0]), 0x8a7040));
  K.geo('gold', colored(boxAt([-0.5, 0.25, 2.0], [0.5, 0.5, 2.03]), 0x8a7040));
  const Bn = (g) => K.geo('bone', colored(g, BONE));
  const spine = new THREE.CatmullRomCurve3([[-6.4, 1.35, 0], [-4.6, 2.1, 0], [-2.4, 3.0, 0], [0, 3.5, 0], [1.6, 3.45, 0], [2.8, 3.35, 0]].map((a) => new THREE.Vector3(...a)));
  for (let i = 0; i <= 44; i++) {
    const t = i / 44, p = spine.getPoint(t), r = 0.05 + 0.11 * Math.min(1, t * 1.6);
    Bn(at(new THREE.SphereGeometry(r, 8, 6).scale(1.2, 1, 1), p.x, p.y, p.z));
    if (t > 0.25) Bn(bone([p.x, p.y, 0], [p.x - 0.05, p.y + r * 2.4, 0], r * 0.35, r * 0.15, 4));
  }
  for (let x = 0.35; x <= 2.6; x += 0.25) {   // ribs
    const R = 0.55 + 0.45 * Math.sin(((x - 0.2) / 2.6) * Math.PI), y = spine.getPoint(0.6 + (x / 2.8) * 0.4).y;
    Bn(new THREE.TorusGeometry(R, 0.035, 4, 12, Math.PI).rotateX(Math.PI).rotateY(Math.PI / 2).scale(1, 1.1, 0.72).rotateZ(-0.15).translate(x, y - 0.05, 0));
  }
  Bn(new THREE.BoxGeometry(1.1, 0.5, 0.5).translate(0.1, 3.15, 0));                     // pelvis
  Bn(bone([0.3, 3.0, 0], [-0.2, 2.2, 0], 0.08, 0.06));
  for (const s of [-1, 1]) {
    const z = s * 0.62;
    Bn(bone([0.1, 3.05, z], [0.75, 1.95, z], 0.15, 0.11));
    Bn(bone([0.75, 1.95, z], [0.15, 0.95, z], 0.11, 0.08));
    Bn(bone([0.15, 0.95, z], [0.45, 0.75, z], 0.07, 0.06));
    Bn(at(new THREE.SphereGeometry(0.13, 8, 6), 0.75, 1.95, z));
    for (const a of [-0.35, 0, 0.35]) Bn(bone([0.45, 0.75, z], [0.95, 0.74, z + Math.sin(a) * 0.5], 0.05, 0.025, 4));
    Bn(bone([2.5, 3.1, s * 0.3], [2.75, 2.7, s * 0.35], 0.04, 0.03, 4));                // tiny arms
    Bn(bone([2.75, 2.7, s * 0.35], [2.95, 2.62, s * 0.3], 0.03, 0.02, 4));
  }
  for (const [x, top] of [[-2.6, 2.95], [2.3, 3.4]]) K.geo('steel', colored(bone([x, 0.7, 0], [x, top, 0], 0.035), 0x3a3a3e));
}

// ------------------------------------------------------------------ arena
export function createMuseum() {
  const occ = new Occluders();
  occ.bounds = { minX: -HX, maxX: HX, minZ: -HZ, maxZ: HZ };
  const K = new Kit(occ, false);
  Object.assign(K, { lasers: [] });
  layout(K);
  const spawns = [];
  const V = (x, z) => new THREE.Vector3(x, 0, z);
  for (const [x, z] of [[0, 19.6], [-2.4, 20.4], [2.4, 20.4], [-4.8, 19.4], [4.8, 18.6], [-7.4, 20.6], [-1.6, 17.8], [1.6, 17.8], [-7.6, 17.6]]) {
    spawns.push({ team: 0, pos: V(x, z), yaw: 0 });
    spawns.push({ team: 1, pos: V(-x, -z), yaw: Math.PI });
  }
  spawns.forEach((s, i) => { s.index = i; });
  return { occluders: occ, shapes: [], spawns, field: { halfX: HX, halfZ: HZ, wallH: WING_H } };
}

// ------------------------------------------------------------------ view
const MATS = new WeakMap();
function museumMaterials() {
  if (MATS.has(museumMaterials)) return MATS.get(museumMaterials);
  const T = textures();
  const std = (o) => bakedMaterial(new THREE.MeshStandardMaterial(o));
  const m = {
    marble: std({ map: T.marble, vertexColors: true, roughness: 0.25, metalness: 0.05 }),
    parquet: std({ map: T.parquet, vertexColors: true, roughness: 0.45 }),
    carpet: std({ map: T.carpet, vertexColors: true, roughness: 1 }),
    flag: std({ map: T.flag, vertexColors: true, roughness: 0.85 }),
    wall: std({ map: T.wall, vertexColors: true, roughness: 0.9 }),
    panel: std({ map: T.panel, vertexColors: true, roughness: 0.55 }),
    ceiling: std({ map: T.ceiling, vertexColors: true, roughness: 0.9 }),
    trim: std({ vertexColors: true, roughness: 0.6 }),
    stone: std({ map: T.stone, vertexColors: true, roughness: 0.6 }),
    statue: std({ map: T.stone, vertexColors: true, roughness: 0.35 }),
    bone: std({ map: T.bone, vertexColors: true, roughness: 0.75 }),
    steel: std({ vertexColors: true, roughness: 0.3, metalness: 0.75 }),
    leather: std({ vertexColors: true, roughness: 0.7 }),
    cloth: std({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }),
    gold: std({ vertexColors: true, roughness: 0.3, metalness: 0.75 }),
    bronze: std({ vertexColors: true, roughness: 0.35, metalness: 0.8 }),
    urn: std({ vertexColors: true, roughness: 0.6 }),
    paint: std({ vertexColors: true, roughness: 0.4 }),
    paper: std({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }),
    art: std({ map: T.art, vertexColors: true, roughness: 0.6 }),
    crystal: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    fire: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    sign: new THREE.MeshBasicMaterial({ map: T.sign, toneMapped: false }),
    wetsign: new THREE.MeshBasicMaterial({ map: T.wet }),
    glass: new THREE.MeshStandardMaterial({ color: 0xc8e0f0, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.3, depthWrite: false }),
    skyglass: new THREE.MeshBasicMaterial({ color: 0x8aa0d0, transparent: true, opacity: 0.12, depthWrite: false }),
    frame: std({ vertexColors: true, roughness: 0.5, metalness: 0.6 }),
    sky: new THREE.MeshBasicMaterial({ map: T.sky, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false }),
    laser: new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    eye: new THREE.MeshBasicMaterial({ color: 0xf0ece0 }),
    pupil: new THREE.MeshBasicMaterial({ color: 0x1a1410 }),
  };
  MATS.set(museumMaterials, m);
  return m;
}

export function buildMuseumView(arena) {
  const M = museumMaterials();
  const group = new THREE.Group();
  group.name = 'arena';
  const scratch = new Occluders();
  const K = new Kit(scratch, true);
  Object.assign(K, { lamps: [], lasers: [], portrait: null });
  layout(K);
  skylight(K);
  const ao = boxAO(scratch.boxes);
  buildBuckets(group, K.b, M, { lamps: K.lamps, boxes: scratch.boxes, ao }, {
    cast: { marble: false, parquet: false, carpet: false, flag: false, glass: false, crystal: false, glow: false, sign: false, skyglass: false, art: false },
    unlit: ['crystal', 'glow', 'fire', 'sign', 'wetsign', 'skyglass', 'glass'], order: { glass: 2, skyglass: 2 },
  });
  const sky = skyDome(M.sky);
  group.add(sky);

  // the dinosaur's head and neck: turns toward you while you are not looking at it
  const head = new THREE.Group();
  head.position.set(2.8, 3.35, 0);
  const hg = [];
  hg.push(bone([0, 0, 0], [0.55, 0.35, 0], 0.13, 0.12), bone([0.55, 0.35, 0], [0.95, 0.55, 0], 0.12, 0.11));
  const skull = new THREE.BoxGeometry(1.5, 0.62, 0.52, 6, 2, 2);
  const sp = skull.attributes.position;
  for (let i = 0; i < sp.count; i++) { const x = sp.getX(i), k = 1 - ((x + 0.75) / 1.5) * 0.45; sp.setY(i, sp.getY(i) * k + (x > 0 ? -0.04 : 0)); sp.setZ(i, sp.getZ(i) * k); }
  skull.computeVertexNormals();
  hg.push(skull.translate(1.6, 0.72, 0));
  const jaw = new THREE.BoxGeometry(1.35, 0.14, 0.42).translate(1.62, 0.28, 0);
  hg.push(jaw.rotateZ(0.06));
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) hg.push(new THREE.ConeGeometry(0.03, 0.12, 4).rotateX(Math.PI).translate(1.05 + i * 0.13, 0.42, s * (0.19 - i * 0.008)));
  const holes = new THREE.MeshBasicMaterial({ color: 0x1a1612 });
  const skullParts = modelParts('museum_dino_head');   // the Blender skull, if it is loaded
  if (skullParts) {
    const geo = (roles) => mergeAll(skullParts.filter(([r]) => roles.includes(r)).map(([, g]) => g.clone()));
    const m = new THREE.Mesh(geo(['bone', 'tooth']), M.bone);
    m.castShadow = true;
    head.add(m, new THREE.Mesh(geo(['hole']), holes));
  }
  const headMesh = new THREE.Mesh(mergeAll(hg), M.bone);
  headMesh.castShadow = true;
  if (!skullParts) head.add(headMesh);
  for (const s of skullParts ? [] : [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), holes); eye.position.set(1.05, 0.85, s * 0.2); head.add(eye);
    const fen = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6).scale(1.6, 0.8, 0.5), holes); fen.position.set(1.5, 0.7, s * 0.19); head.add(fen);
  }
  group.add(head);
  // portrait eyes
  const eyes = [];
  if (K.portrait) {
    const P = K.portrait;
    for (const [u, v] of [[110 / 256 - 0.5, 0.5 - 98 / 256], [146 / 256 - 0.5, 0.5 - 98 / 256]]) {
      const base = new THREE.Vector3(P.x + u * P.w, P.y + v * P.h, P.z);
      const white = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8).scale(1, 0.75, 0.4), M.eye); white.position.copy(base);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), M.pupil);
      group.add(white, pupil);
      eyes.push({ base, pupil });
    }
  }
  // security lasers in the gem vault
  const lasers = [];
  const mirror = (a, s) => [a[0] * s, a[1], a[2] * s, a[3] * s, a[4], a[5] * s];
  for (let i = 0; i < K.lasers.length; i++) {
    const l = mirror(K.lasers[i], i < K.lasers.length / 2 ? 1 : -1);
    const a = new THREE.Vector3(l[0], l[1], l[2]), b = new THREE.Vector3(l[3], l[4], l[5]);
    const m = new THREE.Mesh(bone(a.toArray(), b.toArray(), 0.012, 0.012, 4), M.laser);
    m.userData.z = 0;
    group.add(m); lasers.push(m);
  }

  const fwd = new THREE.Vector3(), to = new THREE.Vector3(), skullPos = new THREE.Vector3();
  const update = (dt, t, camera) => {
    if (camera) {
      camera.getWorldDirection(fwd);
      skullPos.set(4.3, 4.0, 0);
      to.copy(skullPos).sub(camera.position);
      const dist = to.length(); to.normalize();
      const looking = fwd.dot(to) > 0.8 || dist > 45;
      if (!looking) {
        const dx = camera.position.x - head.position.x, dz = camera.position.z - head.position.z;
        const want = Math.max(-1.0, Math.min(1.0, Math.atan2(-dz, dx)));
        const pitch = Math.max(-0.35, Math.min(0.15, Math.atan2(camera.position.y - 4, Math.hypot(dx, dz)) * 0.6));
        const k = Math.min(1, dt * 1.2);
        head.rotation.y += (want - head.rotation.y) * k;
        head.rotation.z += (pitch - head.rotation.z) * k;
      }
      for (const e of eyes) {
        to.copy(camera.position).sub(e.base); to.z = Math.min(to.z, -0.5);
        to.normalize();
        e.pupil.position.set(e.base.x + to.x * 0.012, e.base.y + to.y * 0.01, e.base.z - 0.012);
      }
    }
    const o = 0.45 + 0.25 * Math.sin(t * 7);
    M.laser.opacity = o;
    lasers.forEach((m, i) => { m.position.z = Math.sin(t * 0.6 + i) * 1.2 * (i % 2 ? 1 : -1); });
  };
  const env = {
    background: 0x05070f, fog: { color: 0x2b3252, near: 12, far: 85 }, exposure: 1.5,
    hemi: { sky: 0x98aed9, ground: 0x695343, intensity: 1.12 },
    sun: { color: 0xa8c0ff, intensity: 1.3, dir: MOON_DIR, dist: 50, box: [-27, 27, 25, -25], near: 10, far: 110, bias: -0.0005, normalBias: 0.04, needsShadow: true },
    fill: { color: 0xffd8a0, intensity: 0.25, pos: [0, 6, 0] },
    lamps: [{ pos: new THREE.Vector3(0, 7.5, 0), color: 0xffe8c8, intensity: 16, dist: 16 }],
    decalAmbient: 0.85,
  };
  group.userData = { lampSpots: [], sky, field: arena.field, sunDir: MOON_DIR, env, paintable: [M.marble, M.parquet, M.carpet, M.flag], update };
  return group;
}

function mergeAll(geos) {
  const parts = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of parts) { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); if (!g.attributes.normal) g.computeVertexNormals(); }
  const n = parts.reduce((a, g) => a + g.attributes.position.count, 0);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  let o = 0;
  const c = new THREE.Color(BONE);
  for (const g of parts) {
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
    for (let i = 0; i < g.attributes.position.count; i++) { col.set([c.r, c.g, c.b], (o + i) * 3); uv.set([g.attributes.position.getX(i) * 2, g.attributes.position.getY(i) * 2], (o + i) * 2); }
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const light = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { light[i * 4] = 0.25; light[i * 4 + 1] = 0.23; light[i * 4 + 2] = 0.2; light[i * 4 + 3] = 1; }
  out.setAttribute('aLight', new THREE.BufferAttribute(light, 4));
  return out;
}

// the glass roof over the atrium: a grid of iron beams (they throw moon shadows) and glass panes
function skylight(K) {
  K.s = 1;
  const y = ATRIUM_H - 0.02;
  K.geo('skyglass', colored(new THREE.PlaneGeometry(19.2, 15.2).rotateX(Math.PI / 2).translate(0, y, 0), 0xffffff));
  for (let x = -9.6; x <= 9.61; x += 1.6) K.geo('frame', colored(boxAt([x - 0.07, y - 0.3, -7.6], [x + 0.07, y, 7.6]), 0x2a2e36));
  for (let z = -7.6; z <= 7.61; z += 1.9) K.geo('frame', colored(boxAt([-9.6, y - 0.3, z - 0.07], [9.6, y, z + 0.07]), 0x2a2e36));
}

// ------------------------------------------------------------------ textures
function textures() {
  const T = {};
  const blob = (g, x, y, r, col) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
  T.marble = canvasTexture(512, 512, (g, w, h) => {
    const rnd = lcg(3);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#4a4a50' : '#e8e4dc'; g.fillRect(i * w / 2, j * h / 2, w / 2, h / 2); }
    g.lineWidth = 1.5;
    for (let i = 0; i < 40; i++) {
      g.strokeStyle = `rgba(${rnd() < 0.5 ? '150,150,160' : '90,90,100'},0.35)`;
      g.beginPath(); let x = rnd() * w, y = rnd() * h; g.moveTo(x, y);
      for (let k = 0; k < 8; k++) { x += (rnd() - 0.4) * 40; y += (rnd() - 0.5) * 40; g.lineTo(x, y); }
      g.stroke();
    }
    g.fillStyle = 'rgba(40,40,40,0.5)'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h); g.fillRect(0, h / 2, w, 2); g.fillRect(w / 2, 0, 2, h);
  });
  T.parquet = canvasTexture(512, 512, (g, w, h) => {
    const rnd = lcg(5);
    // Chevron parquet. Shear each strip so the mitred joints meet without holes.
    g.fillStyle = '#432818'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 128) for (let y = -96; y < h; y += 32) {
      const reverse = (x / 128) % 2;
      const v = Math.round(147 + rnd() * 38 - reverse * 12);
      g.save(); g.translate(x, y + reverse * 96); g.transform(1, reverse ? -0.75 : 0.75, 0, 1, 0, 0);
      g.fillStyle = `rgb(${v},${v * 0.68 | 0},${v * 0.43 | 0})`; g.fillRect(1, 1, 126, 30);
      g.fillStyle = 'rgba(255,215,146,0.35)'; g.fillRect(1, 1, 126, 1);
      for (let k = 0; k < 15; k++) {
        g.fillStyle = rnd() > 0.5 ? 'rgba(75,35,10,0.14)' : 'rgba(255,198,120,0.16)';
        g.fillRect(2 + rnd() * 46, 2 + rnd() * 27, 24 + rnd() * 54, 1);
      }
      g.restore();
    }
  });
  T.carpet = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#2a2e5a'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(200,170,90,0.45)'; g.lineWidth = 3;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const x = i * 64 + 32, y = j * 64 + 32; g.beginPath(); g.moveTo(x, y - 18); g.lineTo(x + 18, y); g.lineTo(x, y + 18); g.lineTo(x - 18, y); g.closePath(); g.stroke(); }
  });
  T.flag = canvasTexture(512, 512, (g, w, h) => {
    const rnd = lcg(7);
    g.fillStyle = '#3a342c'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 128) for (let x = 0; x < w; x += 128) {
      const v = 120 + rnd() * 40; g.fillStyle = `rgb(${v},${v - 8},${v - 20})`;
      g.fillRect(x + 4 + (y / 128 % 2) * 0, y + 4, 120, 120);
      for (let k = 0; k < 6; k++) blob(g, x + rnd() * 128, y + rnd() * 128, 10 + rnd() * 20, 'rgba(60,50,40,0.2)');
    }
  });
  T.wall = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(9);
    g.fillStyle = '#f4ece0'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) blob(g, rnd() * w, rnd() * h, 10 + rnd() * 40, 'rgba(160,140,110,0.07)');
  });
  T.panel = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(11);
    g.fillStyle = '#7a5236'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(40,20,10,${0.04 + rnd() * 0.1})`; g.fillRect(0, y, w, 1); }
    g.strokeStyle = 'rgba(30,16,8,0.6)'; g.lineWidth = 4; g.strokeRect(16, 16, w / 2 - 24, h - 32); g.strokeRect(w / 2 + 8, 16, w / 2 - 24, h - 32);
    g.strokeStyle = 'rgba(220,180,130,0.25)'; g.lineWidth = 2; g.strokeRect(20, 20, w / 2 - 32, h - 40); g.strokeRect(w / 2 + 12, 20, w / 2 - 32, h - 40);
  });
  T.ceiling = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#e8e2d6'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(120,110,90,0.35)'; g.lineWidth = 6; g.strokeRect(12, 12, w - 24, h - 24);
    g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 2; g.strokeRect(22, 22, w - 44, h - 44);
  });
  T.stone = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(13);
    g.fillStyle = '#f0ece4'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 30; i++) blob(g, rnd() * w, rnd() * h, 10 + rnd() * 30, 'rgba(140,130,120,0.08)');
  });
  T.bone = canvasTexture(128, 128, (g, w, h) => {
    const rnd = lcg(17);
    g.fillStyle = '#e8dcc0'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) blob(g, rnd() * w, rnd() * h, 4 + rnd() * 12, 'rgba(110,80,50,0.18)');
  });
  T.sign = canvasTexture(128, 64, (g, w, h) => {
    g.fillStyle = '#0a7a3a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e8fff0'; g.font = 'bold 34px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('EXIT', w / 2, h / 2 + 2);
  }, { repeat: false });
  T.wet = canvasTexture(128, 48, (g, w, h) => {
    g.fillStyle = '#f8e040'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1a1a1a'; g.font = 'bold 22px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('WET PAINT', w / 2, h / 2 + 1);
  }, { repeat: false });
  T.art = canvasTexture(1024, 512, (g, w, h) => {
    const C = 256, rnd = lcg(21);
    const cell = (i, f) => { g.save(); g.translate((i % 4) * C, Math.floor(i / 4) * C); g.beginPath(); g.rect(0, 0, C, C); g.clip(); f(); g.restore(); };
    const grad = (stops) => { const gr = g.createLinearGradient(0, 0, 0, C); stops.forEach(([t, c]) => gr.addColorStop(t, c)); g.fillStyle = gr; g.fillRect(0, 0, C, C); };
    const hills = (base, amp, col, f) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, C); for (let x = 0; x <= C; x += 4) g.lineTo(x, base - Math.sin(x * f + base) * amp - Math.sin(x * f * 2.3) * amp * 0.4); g.lineTo(C, C); g.fill(); };
    cell(0, () => { grad([[0, '#3a2a6a'], [0.45, '#e86a4a'], [0.6, '#f8c070']]); g.fillStyle = '#fff0c0'; g.beginPath(); g.arc(150, 140, 22, 0, 7); g.fill(); hills(170, 14, '#5a3a5a', 0.03); hills(200, 10, '#3a2a3a', 0.05); hills(235, 8, '#1a141e', 0.07); });
    cell(1, () => {   // a stormy sea with a small sailing boat
      grad([[0, '#2a3440'], [0.5, '#6a7a84'], [0.55, '#2a4a5a'], [1, '#12222a']]);
      for (let i = 0; i < 40; i++) { g.strokeStyle = 'rgba(220,230,230,0.5)'; g.lineWidth = 2; g.beginPath(); const x = rnd() * C, y = 150 + rnd() * 100; g.arc(x, y, 10 + rnd() * 14, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
      g.fillStyle = '#2a1a10'; g.beginPath(); g.moveTo(100, 160); g.lineTo(160, 160); g.lineTo(150, 172); g.lineTo(108, 172); g.fill();
      g.fillStyle = '#e8e0c8'; g.beginPath(); g.moveTo(128, 90); g.lineTo(128, 158); g.lineTo(158, 156); g.fill();
    });
    cell(2, () => { g.fillStyle = '#e8e0cc'; g.fillRect(0, 0, C, C); [['#c8302a', 20, 20, 120, 130], ['#1a4a9a', 150, 20, 86, 80], ['#f0c020', 150, 110, 86, 126], ['#1a1a1a', 20, 160, 120, 76]].forEach(([c, x, y, ww, hh]) => { g.fillStyle = c; g.fillRect(x, y, ww, hh); }); });
    const portrait = (bg, coat, hair, moustache) => {
      grad([[0, bg], [1, '#0a0a08']]);
      g.fillStyle = coat; g.beginPath(); g.ellipse(128, 250, 100, 80, 0, 0, 7); g.fill();
      g.fillStyle = '#f0f0e8'; g.beginPath(); g.moveTo(108, 175); g.lineTo(128, 215); g.lineTo(148, 175); g.fill();
      g.fillStyle = '#e0b090'; g.beginPath(); g.ellipse(128, 110, 42, 56, 0, 0, 7); g.fill();
      g.fillStyle = hair; g.beginPath(); g.ellipse(128, 66, 46, 24, 0, Math.PI, 0); g.fill();
      g.fillStyle = 'rgba(120,70,50,0.4)'; g.beginPath(); g.ellipse(128, 118, 6, 14, 0, 0, 7); g.fill();
      if (moustache) { g.fillStyle = hair; g.beginPath(); g.ellipse(116, 136, 16, 5, 0.25, 0, 7); g.ellipse(140, 136, 16, 5, -0.25, 0, 7); g.fill(); }
      g.strokeStyle = 'rgba(100,50,40,0.6)'; g.lineWidth = 2; g.beginPath(); g.moveTo(118, 146); g.quadraticCurveTo(128, 150, 138, 146); g.stroke();
      g.strokeStyle = 'rgba(200,160,60,0.6)'; g.lineWidth = 6; g.strokeRect(3, 3, C - 6, C - 6);
    };
    cell(3, () => portrait('#2a3a2a', '#1a1a22', '#3a2a1a', true));   // the eyes are real meshes in the view
    cell(4, () => { grad([[0, '#8ab0d8'], [0.5, '#d8e8f0'], [0.55, '#5a8aa0'], [1, '#2a4a5a']]); hills(140, 40, '#6a7a8a', 0.02); g.fillStyle = '#f8f8ff'; g.beginPath(); g.moveTo(80, 100); g.lineTo(100, 120); g.lineTo(60, 120); g.fill(); hills(170, 8, '#2a4a2a', 0.06); for (let i = 0; i < 12; i++) { g.fillStyle = '#1a3a1a'; g.beginPath(); const x = rnd() * C; g.moveTo(x, 150); g.lineTo(x + 8, 180); g.lineTo(x - 8, 180); g.fill(); } });
    cell(5, () => { g.fillStyle = '#1a1a2a'; g.fillRect(0, 0, C, C); for (let i = 0; i < 26; i++) { g.fillStyle = ['#f0c020', '#e04a2a', '#2a8ad8', '#f0f0e0', '#40b060'][i % 5]; g.beginPath(); g.arc(rnd() * C, rnd() * C, 6 + rnd() * 30, 0, 7); g.fill(); } });
    cell(6, () => {   // still life: a bowl of fruit on a table
      grad([[0, '#3a2a1a'], [0.6, '#2a1a10'], [0.62, '#6a4a2a'], [1, '#4a3018']]);
      for (const [x, y, r, c] of [[100, 140, 22, '#c8302a'], [135, 132, 24, '#e8a020'], [165, 145, 20, '#7aa03a'], [120, 118, 18, '#6a2a6a'], [150, 112, 16, '#c8302a']]) { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); blob(g, x - r * 0.3, y - r * 0.3, r * 0.6, 'rgba(255,255,255,0.35)'); }
      g.fillStyle = '#b8b0a0'; g.beginPath(); g.ellipse(132, 162, 70, 18, 0, 0, Math.PI); g.fill();
    });
    cell(7, () => portrait('#3a2a3a', '#4a1a2a', '#1a1410', false));
  }, { repeat: false });
  T.sky = canvasTexture(1024, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#02030a'); gr.addColorStop(0.45, '#0a1430'); gr.addColorStop(0.5, '#1a2440'); gr.addColorStop(1, '#05070c');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const rnd = lcg(23);
    for (let i = 0; i < 900; i++) { const v = 150 + rnd() * 105; g.fillStyle = `rgba(${v},${v},255,${0.4 + rnd() * 0.6})`; g.fillRect(rnd() * w, rnd() * h * 0.5, rnd() < 0.1 ? 2 : 1, rnd() < 0.1 ? 2 : 1); }
    const u = ((Math.atan2(MOON_DIR.z, -MOON_DIR.x) / (2 * Math.PI)) + 1) % 1, v = Math.acos(MOON_DIR.y) / Math.PI;
    blob(g, u * w, v * h, 90, 'rgba(160,190,255,0.35)');
    g.fillStyle = '#eef2ff'; g.beginPath(); g.arc(u * w, v * h, 14, 0, 7); g.fill();
  }, { repeat: false });
  return T;
}
