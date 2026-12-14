// Extra cover: small pieces and one-off objects (car wreck, forklift, site toilet, water tank,
// cable spool, sandbags, barriers, hay, tyres, pallets, drums, crates). Placed on the z > 0 half and
// mirrored point-symmetrically like the rest of the yard. Collision is a few axis-aligned boxes or
// upright cylinders per prop that follow the visible shape; rot is a multiple of 90 degrees.
// propParts() is renderer-free (sim, AI, tests); buildProp() makes the geometry for the view.
import * as THREE from 'three';
import { modelParts } from './ModelLib.js';
import { worldUV } from './ViewKit.js';

const R90 = Math.PI / 2;

export const PROPS = [
  { style: 'car', x: -12, z: 10.5, rot: R90, colors: [0x8a3b2e, 0x3b5f8a] },
  { style: 'forklift', x: 13, z: 11, rot: Math.PI },
  { style: 'tires', x: 11, z: 7, n: 4 },
  { style: 'tires', x: 16.1, z: 8.7, n: 3 },
  { style: 'tires', x: 16.95, z: 9.35, n: 4 },
  { style: 'hay', x: -8.8, z: 6.8 },
  { style: 'sandbags', x: 11, z: 14.6 },
  { style: 'ibc', x: 17.5, z: 6 },
  { style: 'booth', x: -19.5, z: 9.5, rot: R90, colors: [0x2f7fd0, 0x3aa655] },
  { style: 'spool', x: 6, z: 14.5 },
  { style: 'pallets', x: -9.5, z: 15.3 },
  { style: 'barrel', x: 2.6, z: 11.2, color: 0x2f6fd0 },
  { style: 'barrel', x: 10.6, z: 2.0, color: 0xc23a2a },
  { style: 'tires', x: -3.2, z: 0.5, n: 4 },            // in the fort courtyard
  { style: 'barrels3', x: -16.2, z: 10.8 },
  { style: 'barrier', x: -2.6, z: 14.6, rot: R90 },
  { style: 'barrier', x: 17.6, z: 1.6 },
  { style: 'crates', x: 15.6, z: 15.2 },
  // small fillers
  { style: 'crates', x: -21.5, z: 15.6 },
  { style: 'barrel', x: 21.2, z: 16.4, color: 0x2e8b57 },
  { style: 'tires', x: 5, z: 8.6, n: 3 },
  { style: 'bales', x: 21.5, z: 7.5 },
];

// Collision in local metres: boxes { x, z, sx, sy, sz } or upright cylinders { x, z, r, sy }
// (the sim makes those an octagon of boxes inside the circle), from the ground or from y0.
const PARTS = {
  car: () => [{ x: 0, z: 0, sx: 1.9, sy: 0.9, sz: 4.2 }, { x: 0, z: -0.2, sx: 1.56, sy: 1.43, sz: 2.0 }],
  forklift: () => [
    { x: 0, z: -0.1, sx: 1.1, sy: 0.83, sz: 1.8 },                                        // body on its wheels
    { x: 0, z: -0.78, y0: 0.83, sx: 1.1, sy: 0.41, sz: 0.42 },                             // counterweight
    { x: 0, z: -0.46, y0: 0.83, sx: 0.5, sy: 0.52, sz: 0.1 },                              // seat back
    ...[[-0.5, -0.65], [0.5, -0.65], [-0.5, 0.55], [0.5, 0.55]].map(([x, z]) => ({ x, z, y0: 0.83, sx: 0.07, sy: 1.32, sz: 0.07 })),   // guard posts
    { x: 0, z: -0.05, y0: 2.15, sx: 1.1, sy: 0.05, sz: 1.35 },                             // overhead guard
    { x: -0.36, z: 1.05, sx: 0.12, sy: 2.3, sz: 0.2 }, { x: 0.36, z: 1.05, sx: 0.12, sy: 2.3, sz: 0.2 },
    { x: 0, z: 1.14, y0: 0.1, sx: 0.84, sy: 1.2, sz: 0.06 },                               // carriage plate
  ],
  tires: (s) => [{ x: 0, z: 0, r: 0.43, sy: s.n * 0.25 + 0.03 }],
  hay: () => [{ x: 0, z: 0, sx: 2.46, sy: 0.6, sz: 0.72 }, { x: 0, z: 0, sx: 1.22, sy: 1.2, sz: 0.72 }],
  bales: () => [{ x: 0, z: 0, sx: 1.22, sy: 1.2, sz: 0.72 }],
  sandbags: () => [{ x: 0, z: 0, sx: 2.36, sy: 0.98, sz: 0.38 }],
  ibc: () => [{ x: 0, z: 0, sx: 1.16, sy: 1.2, sz: 1.16 }],
  booth: () => [{ x: 0, z: 0, sx: 1.25, sy: 2.32, sz: 1.25 }],
  spool: () => [{ x: 0, z: 0, r: 0.8, sy: 0.07 }, { x: 0, z: 0, r: 0.62, sy: 0.83 }, { x: 0, z: 0, y0: 0.83, r: 0.8, sy: 0.07 }],
  pallets: () => [{ x: 0, z: 0, sx: 1.24, sy: 0.98, sz: 0.82 }],
  barrel: () => [{ x: 0, z: 0, r: 0.3, sy: 0.9 }],
  barrels3: () => [{ x: -0.33, z: -0.2, r: 0.3, sy: 0.9 }, { x: 0.33, z: -0.2, r: 0.3, sy: 0.9 }, { x: 0, z: 0.37, r: 0.3, sy: 0.9 }],
  barrier: () => [{ x: 0, z: 0, sx: 0.54, sy: 0.3, sz: 2.0 }, { x: 0, z: 0, y0: 0.3, sx: 0.38, sy: 0.7, sz: 2.0 }],   // a trapezoid in two steps
  crates: () => [{ x: 0, z: 0, sx: 0.8, sy: 1.6, sz: 0.8 }, { x: 0.86, z: 0.1, sx: 0.8, sy: 0.8, sz: 0.8 }],
};

// An upright cylinder as an octagon of three boxes inside it, so paint lands on its surface
// and not in the air off the corners of one square box.
export function addCylinder(occ, x, z, r, y0, h, kind = 'can') {
  for (const [a, b] of [[0.92, 0.38], [0.38, 0.92], [0.7, 0.7]]) occ.add(new THREE.Vector3(x - a * r, y0, z - b * r), new THREE.Vector3(x + a * r, y0 + h, z + b * r), kind);
}

// Adds a prop's collision to the occluders.
export function addPropParts(occ, s) {
  for (const p of propParts(s)) {
    if (p.r) addCylinder(occ, p.x, p.z, p.r, p.y0, p.sy);
    else if (p.y0) occ.add(new THREE.Vector3(p.x - p.sx / 2, p.y0, p.z - p.sz / 2), new THREE.Vector3(p.x + p.sx / 2, p.y0 + p.sy, p.z + p.sz / 2), 'low');
    else occ.addCentered(p.x, p.z, p.sx, p.sy, p.sz, p.sy <= 1.1 ? 'low' : p.sy < 2 ? 'medium' : 'tall');
  }
}

// The prop seen from the other half: same piece, turned half way round.
export const mirrorProp = (s) => ({ ...s, x: -s.x, z: -s.z, rot: (s.rot || 0) + Math.PI, side: 1 });

// World-space collision parts.
export function propParts(s) {
  const rot = s.rot || 0, c = Math.round(Math.cos(rot)), sn = Math.round(Math.sin(rot));
  return PARTS[s.style](s).map((p) => {
    const x = s.x + p.x * c + p.z * sn, z = s.z - p.x * sn + p.z * c;
    const y0 = p.y0 || 0;
    if (p.r) return { x, z, r: p.r, sy: p.sy, y0 };
    return sn !== 0 ? { x, z, y0, sx: p.sz, sy: p.sy, sz: p.sx } : { x, z, y0, sx: p.sx, sy: p.sy, sz: p.sz };
  });
}

// ---------------------------------------------------------------- geometry
const box = (sx, sy, sz, x, y, z) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);       // y = centre
const cyl = (r, h, x, y0, z, seg = 16) => new THREE.CylinderGeometry(r, r, h, seg).translate(x, y0 + h / 2, z);
const wheel = (r, w, x, y, z) => new THREE.CylinderGeometry(r, r, w, 16).rotateZ(R90).translate(x, y, z);
const shade = (hex, k) => new THREE.Color(hex).multiplyScalar(k).getHex();

// Blender model `name` (assets/models/props.glb) through out(): roles maps a model role to
// [bucket, colour, uv tile metres]; place(g) moves this copy (stacks, rows). False when the model
// is not loaded (Node tests, failed download): the procedural look below is drawn then.
function model(name, out, roles, place) {
  const parts = modelParts(name);
  if (!parts) return false;
  for (const [role, geo] of parts) {
    const r = roles[role];
    if (!r) continue;
    const g = geo.toNonIndexed();
    g.userData = {};
    if (place) place(g);
    worldUV(g, r[2] ?? 1);
    out(r[0], g, r[1]);
  }
  return true;
}
const TYRE = 0x1c1c1e;

// Blender versions, used when the model is loaded
const MODEL = {
  car(s, out) {
    const body = s.colors[s.side || 0];
    return model('prop_car', out, {
      body: ['metal', (c, x, y) => c.set(body).multiplyScalar(y < 0.32 ? 0.62 : 0.95)], rust: ['metal', 0x5a3a26],
      glass: ['plastic', 0x1a222c], chrome: ['metal', 0x9aa0a8], dark: ['plastic', 0x202326],
      light: ['plastic', 0xf0e6c0], tail: ['plastic', 0xa02020], tire: ['rubber', TYRE], rim: ['metal', 0x7a7e84],
    });
  },
  forklift(s, out) {
    return model('prop_forklift', out, {
      body: ['metal', 0xf2b01e], dark: ['metal', 0x2c2f34], seat: ['rubber', 0x222326], mast: ['metal', 0x3a3d42],
      steel: ['metal', 0xb8bcc2], beacon: ['plastic', 0xff8a1a], tire: ['rubber', TYRE], rim: ['metal', 0xe0e0e0],
    });
  },
  tires(s, out) {
    if (!modelParts('prop_tire')) return false;
    const cols = [0x1d1d20, 0xd23b3b, 0x1d1d20, 0xf0f0f0, 0x2f6fd0, 0x1d1d20, 0xf2c230];
    const k0 = Math.abs(Math.round(s.x * 3 + s.z * 7)), h = (s.n * 0.25 + 0.03) / s.n;
    for (let i = 0; i < s.n; i++) {
      const j = (((k0 + i) * 37) % 7 - 3) * 0.012, ry = ((k0 + i) * 1.7) % 6.28;
      model('prop_tire', out, { tire: ['rubber', cols[(k0 + i) % cols.length]] }, (g) => g.rotateY(ry).scale(1, h / 0.25, 1).translate(j, i * h, -j));
    }
    out('rubber', cyl(0.18, s.n * h - 0.03, 0, 0.02, 0, 12), 0x0c0c0d);               // dark inside
    return true;
  },
  hay(s, out) {
    const bale = (x, y, z, t) => model('prop_bale', out, { straw: ['hay', t, 1.2], twine: ['plastic', 0xd8572a] }, (g) => g.translate(x, y, z));
    return bale(-0.615, 0, 0, 0xffffff) && bale(0.615, 0, 0, 0xf0e4cc) && bale(0.03, 0.6, 0, 0xe8dcc0);
  },
  bales(s, out) {
    const bale = (x, y, z, t) => model('prop_bale', out, { straw: ['hay', t, 1.2], twine: ['plastic', 0xd8572a] }, (g) => g.translate(x, y, z));
    return bale(0, 0, 0, 0xf4ead4) && bale(-0.02, 0.6, 0.01, 0xffffff);
  },
  sandbags(s, out) {
    return model('prop_sandbags', out, { bag0: ['burlap', 0xffffff, 0.6], bag1: ['burlap', 0xe2dac2, 0.6], bag2: ['burlap', 0xcfc6a8, 0.6] });
  },
  ibc(s, out) {
    return model('prop_ibc', out, {
      pallet: ['wood', 0xd8d0c0], tank: ['plastic', 0xe4eaee], cage: ['metal', 0x9aa0a8], cap: ['plastic', 0x2f6fd0], valve: ['plastic', 0x2a2c30],
    });
  },
  booth(s, out) {
    const c = s.colors[s.side || 0];
    return model('prop_booth', out, {
      base: ['plastic', 0x3a3d42], shell: ['plastic', c], door: ['plastic', shade(c, 1.2)], roof: ['plastic', 0xe8e8e8],
      dark: ['plastic', 0x333333], sign: ['plastic', 0xe8e8e0],
    });
  },
  spool(s, out) {
    return model('prop_spool', out, { wood: ['wood', 0xe8dcc8, 1.2], cable: ['rubber', 0xe0782a], bolt: ['metal', 0x6a6e74] });
  },
  pallets(s, out) {
    if (!modelParts('prop_pallet')) return false;
    const tints = [0xffffff, 0xd8d0c0, 0xbdb5a5, 0xf0e0c8];
    for (let p = 0; p < 8; p++) {
      const dx = ((p * 5) % 3 - 1) * 0.01, t = tints[p % tints.length];
      model('prop_pallet', out, { board: ['wood', t], block: ['wood', shade(t, 0.8)] }, (g) => g.translate(dx, p * 0.122, 0));
    }
    out('wood', box(1.16, 0.95, 0.74, 0, 0.49, 0), 0x4a3c2c);                          // the dark space between them
    return true;
  },
  barrel(s, out) { return drum(out, 0, 0, s.color ?? 0x2f6fd0, s.x + s.z); },
  barrels3(s, out) {
    const cols = [0x2e8b57, 0x3a3d42, 0xc23a2a];
    return [[-0.33, -0.2], [0.33, -0.2], [0, 0.37]].every(([x, z], i) => drum(out, x, z, cols[i], i * 2.1));
  },
  barrier(s, out) {
    return model('prop_barrier', out, { segA: ['plastic', 0xd8322a], segB: ['plastic', 0xf0f0f0], cap: ['plastic', 0x30343a] });
  },
  crates(s, out) {
    const crate = (x, y, z, t, ry) => model(y && modelParts('detail_braced') ? 'detail_braced' : 'prop_crate', out, {
      panel: ['wood', t, 0.8], frame: ['wood', shade(t, 0.82), 0.8], metal: ['metal', 0x5c5750],
    }, (g) => g.rotateY(ry).translate(x, y, z));
    return crate(0, 0, 0, 0xe8e2d6, 0) && crate(0, 0.8, 0, 0xd8cdb8, R90) && crate(0.86, 0, 0.1, 0xf0e6d8, Math.PI);
  },
};
// a drum of radius r and height h (the yard's big cans); false without the model
export function drumModel(x, z, r, h, col, out) {
  const k = r / 0.294;
  return model('prop_drum', out, { drum: ['metal', col], bung: ['metal', 0x8a8e94] }, (g) => g.scale(k, h / 0.9, k).rotateY(x * 0.7 + z).translate(x, 0, z));
}
const drum = (out, x, z, col, ry) => model('prop_drum', out, { drum: ['metal', col], bung: ['metal', 0x8a8e94] }, (g) => g.rotateY(ry).translate(x, 0, z));

// out(bucket, geometry, colour hex or (color, x, y, z, ny) => void) with geometry in local metres
const BUILD = {
  car(s, out) {
    const body = s.colors[s.side || 0];
    const rust = (c, x, y) => c.set(body).multiplyScalar(y < 0.42 ? 0.55 : 0.92);
    out('metal', box(1.8, 0.6, 4.0, 0, 0.55, 0), rust);
    out('metal', box(1.7, 0.08, 1.2, 0, 0.88, 1.35), shade(body, 0.85));                 // bonnet
    out('plastic', box(1.48, 0.5, 1.9, 0, 1.1, -0.2), 0x1a222c);                         // glass
    out('metal', box(1.56, 0.07, 2.0, 0, 1.39, -0.2), body);                             // roof
    for (const x of [-0.75, 0.75]) for (const z of [-1.15, 0.75]) out('metal', box(0.07, 0.5, 0.09, x, 1.1, z), body);
    for (const z of [-2.05, 2.05]) out('metal', box(1.86, 0.18, 0.16, 0, 0.38, z), 0x8c9096);
    for (const x of [-0.6, 0.6]) { out('plastic', box(0.32, 0.12, 0.04, x, 0.7, 2.01), 0xf0e6c0); out('plastic', box(0.3, 0.1, 0.04, x, 0.7, -2.01), 0xa02020); }
    for (const x of [-0.8, 0.8]) for (const z of [-1.35, 1.35]) out('rubber', wheel(0.34, 0.24, x, 0.34, z), 0x1c1c1e);
  },
  forklift(s, out) {
    const yel = 0xf2b01e, dark = 0x2c2f34;
    out('metal', box(1.1, 0.65, 1.8, 0, 0.5, -0.1), yel);
    out('metal', box(1.1, 0.42, 0.42, 0, 1.03, -0.78), dark);                            // counterweight
    out('rubber', box(0.5, 0.12, 0.45, 0, 0.89, -0.2), 0x222326);                        // seat
    out('rubber', box(0.5, 0.42, 0.1, 0, 1.14, -0.46), 0x222326);
    out('metal', new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6).rotateX(-0.45).translate(0, 1.05, 0.3), dark);
    out('rubber', new THREE.TorusGeometry(0.16, 0.025, 6, 14).rotateX(R90 - 0.45).translate(0, 1.27, 0.2), 0x222326);
    for (const x of [-0.5, 0.5]) for (const z of [-0.65, 0.55]) out('metal', cyl(0.035, 1.32, x, 0.83, z, 6), yel);
    out('metal', box(1.1, 0.05, 1.35, 0, 2.17, -0.05), dark);                            // overhead guard
    for (const x of [-0.36, 0.36]) out('metal', box(0.12, 2.3, 0.2, x, 1.15, 1.05), 0x3a3d42);   // mast
    out('metal', box(0.84, 0.08, 0.12, 0, 2.2, 1.05), 0x3a3d42);
    out('metal', box(0.84, 1.2, 0.05, 0, 0.7, 1.14), dark);                              // carriage plate
    for (const x of [-0.25, 0.25]) out('metal', box(0.12, 0.05, 1.1, x, 0.05, 1.72), dark);      // forks
    for (const x of [-0.5, 0.5]) { out('rubber', wheel(0.3, 0.22, x, 0.3, 0.45), 0x1c1c1e); out('rubber', wheel(0.25, 0.2, x, 0.25, -0.7), 0x1c1c1e); }
  },
  tires(s, out) {
    const cols = [0x1d1d20, 0xd23b3b, 0x1d1d20, 0xf0f0f0, 0x2f6fd0, 0x1d1d20, 0xf2c230];
    const k0 = Math.abs(Math.round(s.x * 3 + s.z * 7));
    for (let i = 0; i < s.n; i++) {
      const j = (((k0 + i) * 37) % 7 - 3) * 0.012;
      out('rubber', new THREE.TorusGeometry(0.3, 0.14, 6, 14).rotateX(R90).translate(j, 0.14 + i * 0.25, -j), cols[(k0 + i) % cols.length]);
    }
    out('rubber', cyl(0.17, s.n * 0.25 - 0.04, 0, 0.02, 0, 10), 0x0c0c0d);              // dark inside
  },
  hay(s, out) {
    for (const x of [-0.615, 0.615]) out('hay', box(1.2, 0.6, 0.7, x, 0.3, 0), x < 0 ? 0xffffff : 0xf0e4cc);
    out('hay', box(1.2, 0.6, 0.7, 0.03, 0.9, 0), 0xe8dcc0);
  },
  bales(s, out) {
    out('hay', box(1.2, 0.6, 0.7, 0, 0.3, 0), 0xf4ead4);
    out('hay', box(1.2, 0.6, 0.7, -0.02, 0.9, 0.01), 0xffffff);
  },
  sandbags(s, out) {
    const tints = [0xffffff, 0xe2dac2, 0xcfc6a8, 0xf2ead6];
    let k = 0;
    for (let r = 0; r < 4; r++) {
      const y = 0.125 + r * 0.245;
      const xs = r % 2 ? [[-1.08, 0.5], [-0.62, 1], [0, 1], [0.62, 1], [1.08, 0.5]] : [[-0.93, 1], [-0.31, 1], [0.31, 1], [0.93, 1]];
      for (const [x, l] of xs) out('burlap', new THREE.SphereGeometry(1, 8, 5).scale(0.31 * l, 0.135, 0.22).translate(x, y, 0), tints[k++ % tints.length]);
    }
  },
  ibc(s, out) {
    out('wood', box(1.16, 0.14, 1.16, 0, 0.07, 0), 0xd8d0c0);
    out('plastic', box(1.0, 0.98, 1.0, 0, 0.63, 0), 0xe4eaee);
    const steel = 0x9aa0a8, h = 1.05, e = 0.56;
    for (const sgn of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const o = -e + i * (2 * e / 4);
        out('metal', box(0.035, h, 0.035, o, 0.14 + h / 2, sgn * e), steel);
        out('metal', box(0.035, h, 0.035, sgn * e, 0.14 + h / 2, o), steel);
      }
      for (const y of [0.45, 0.8, 1.17]) { out('metal', box(2 * e, 0.035, 0.035, 0, y, sgn * e), steel); out('metal', box(0.035, 0.035, 2 * e, sgn * e, y, 0), steel); }
    }
    out('plastic', cyl(0.13, 0.07, 0, 1.12, 0, 12), 0x2f6fd0);
  },
  booth(s, out) {
    const c = s.colors[s.side || 0];
    out('plastic', box(1.25, 0.08, 1.25, 0, 0.04, 0), 0x3a3d42);
    out('plastic', box(1.15, 2.1, 1.15, 0, 1.13, 0), c);
    out('plastic', box(1.25, 0.14, 1.25, 0, 2.25, 0), 0xe8e8e8);
    out('plastic', box(0.78, 1.9, 0.04, 0, 1.08, 0.59), shade(c, 1.2));                  // door
    out('metal', box(0.05, 0.16, 0.05, 0.3, 1.1, 0.62), 0x333333);
    out('plastic', box(0.32, 0.2, 0.04, 0, 1.98, -0.59), 0x222222);                      // vent
  },
  spool(s, out) {
    out('wood', cyl(0.8, 0.07, 0, 0, 0, 24), 0xe8dcc8);
    out('rubber', cyl(0.62, 0.76, 0, 0.07, 0, 20), 0xe0782a);                            // wound cable
    out('wood', cyl(0.8, 0.07, 0, 0.83, 0, 24), 0xf4ead8);
  },
  pallets(s, out) {
    const tints = [0xffffff, 0xd8d0c0, 0xbdb5a5, 0xf0e0c8];
    for (let p = 0; p < 8; p++) {
      const y0 = p * 0.122, dx = ((p * 5) % 3 - 1) * 0.01, t = tints[p % tints.length];
      for (const z of [-0.35, 0, 0.35]) { out('wood', box(1.2, 0.022, 0.1, dx, y0 + 0.011, z), t); out('wood', box(1.2, 0.078, 0.1, dx, y0 + 0.061, z), shade(t, 0.8)); }
      for (let i = 0; i < 5; i++) out('wood', box(1.2, 0.022, 0.13, dx, y0 + 0.111, -0.33 + i * 0.165), t);
    }
  },
  barrel(s, out) { out('drum', cyl(0.3, 0.9, 0, 0, 0, 18), s.color ?? 0x2f6fd0); },
  barrels3(s, out) {
    const cols = [0x2e8b57, 0x3a3d42, 0xc23a2a];
    [[-0.33, -0.2], [0.33, -0.2], [0, 0.37]].forEach(([x, z], i) => out('drum', cyl(0.3, 0.9, x, 0, z, 18), cols[i]));
  },
  barrier(s, out) {
    const sh = new THREE.Shape();
    const pts = [[-0.3, 0], [0.3, 0], [0.29, 0.08], [0.22, 0.3], [0.15, 0.97], [0.12, 1.0], [-0.12, 1.0], [-0.15, 0.97], [-0.22, 0.3], [-0.29, 0.08]];
    sh.moveTo(...pts[0]); for (const p of pts.slice(1)) sh.lineTo(...p);
    for (const [z0, col] of [[-1.0, 0xd8322a], [0.02, 0xf0f0f0]]) {
      out('plastic', new THREE.ExtrudeGeometry(sh, { depth: 0.98, bevelEnabled: false }).translate(0, 0, z0), col);
      out('plastic', cyl(0.06, 0.03, 0, 1.0, z0 + 0.49, 10), 0x30343a);
    }
  },
  crates(s, out) {
    out('crate', box(0.8, 0.8, 0.8, 0, 0.4, 0), 0xe8e2d6);
    out('crate', box(0.8, 0.8, 0.8, 0, 1.2, 0), 0xd8cdb8);
    out('crate', box(0.8, 0.8, 0.8, 0.86, 0.4, 0.1), 0xf0e6d8);
  },
};

// Calls out(bucket, geometry, colour) with geometry already in world space.
export function buildProp(s, out) {
  const rot = s.rot || 0;
  const put = (bucket, g, col) => out(bucket, g.rotateY(rot).translate(s.x, 0, s.z), col);
  if (!MODEL[s.style]?.(s, put)) BUILD[s.style](s, put);
}
