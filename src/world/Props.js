// Extra cover: small pieces and one-off objects (car wreck, forklift, site toilet, water tank,
// cable spool, sandbags, barriers, hay, tyres, pallets, drums, crates). Placed on the z > 0 half and
// mirrored point-symmetrically like the rest of the yard. Collision is a few axis-aligned boxes or
// upright cylinders per prop that follow the visible shape; rot is a multiple of 90 degrees.
// propParts() is renderer-free (sim, AI, tests); buildProp() makes the geometry for the view.
import * as THREE from 'three';

const R90 = Math.PI / 2;

export const PROPS = [
  { style: 'car', x: -12, z: 10.5, rot: R90, colors: [0x8a3b2e, 0x3b5f8a] },
  { style: 'forklift', x: 13, z: 11, rot: Math.PI },
  { style: 'tires', x: 11, z: 7, n: 4 },
  { style: 'tires', x: 16.1, z: 8.7, n: 3 },
  { style: 'tires', x: 16.95, z: 9.35, n: 4 },
  { style: 'hay', x: -9, z: 4.5 },
  { style: 'bales', x: -3, z: 7.2 },
  { style: 'sandbags', x: 11, z: 14.6 },
  { style: 'ibc', x: 17.5, z: 6 },
  { style: 'booth', x: -19.5, z: 9.5, rot: R90, colors: [0x2f7fd0, 0x3aa655] },
  { style: 'spool', x: 6, z: 14.5 },
  { style: 'pallets', x: -9.5, z: 15.3 },
  { style: 'barrel', x: 2.6, z: 11.2, color: 0x2f6fd0 },
  { style: 'barrel', x: 9.6, z: 2.6, color: 0xc23a2a },
  { style: 'barrels3', x: -16.2, z: 10.8 },
  { style: 'barrier', x: -2.6, z: 14.6, rot: R90 },
  { style: 'barrier', x: 17.6, z: 1.6 },
  { style: 'crates', x: 15.6, z: 15.2 },
];

// Collision in local metres: boxes { x, z, sx, sy, sz } or cylinders { x, z, r, sy }, all from the ground.
const PARTS = {
  car: () => [{ x: 0, z: 0, sx: 1.9, sy: 0.9, sz: 4.2 }, { x: 0, z: -0.2, sx: 1.56, sy: 1.43, sz: 2.0 }],
  forklift: () => [
    { x: 0, z: -0.1, sx: 1.25, sy: 1.25, sz: 2.0 },
    { x: -0.36, z: 1.05, sx: 0.14, sy: 2.3, sz: 0.22 }, { x: 0.36, z: 1.05, sx: 0.14, sy: 2.3, sz: 0.22 },
    { x: 0, z: 1.12, sx: 0.86, sy: 1.3, sz: 0.1 },
  ],
  tires: (s) => [{ x: 0, z: 0, r: 0.45, sy: s.n * 0.25 + 0.03 }],
  hay: () => [{ x: 0, z: 0, sx: 2.46, sy: 0.6, sz: 0.72 }, { x: 0, z: 0, sx: 1.22, sy: 1.2, sz: 0.72 }],
  bales: () => [{ x: 0, z: 0, sx: 1.22, sy: 1.2, sz: 0.72 }],
  sandbags: () => [{ x: 0, z: 0, sx: 2.5, sy: 1.0, sz: 0.5 }],
  ibc: () => [{ x: 0, z: 0, sx: 1.16, sy: 1.2, sz: 1.16 }],
  booth: () => [{ x: 0, z: 0, sx: 1.25, sy: 2.32, sz: 1.25 }],
  spool: () => [{ x: 0, z: 0, r: 0.8, sy: 0.9 }],
  pallets: () => [{ x: 0, z: 0, sx: 1.24, sy: 0.98, sz: 0.82 }],
  barrel: () => [{ x: 0, z: 0, r: 0.3, sy: 0.9 }],
  barrels3: () => [{ x: -0.33, z: -0.2, r: 0.3, sy: 0.9 }, { x: 0.33, z: -0.2, r: 0.3, sy: 0.9 }, { x: 0, z: 0.37, r: 0.3, sy: 0.9 }],
  barrier: () => [{ x: 0, z: 0, sx: 0.6, sy: 1.0, sz: 2.02 }],
  crates: () => [{ x: 0, z: 0, sx: 0.8, sy: 1.6, sz: 0.8 }, { x: 0.86, z: 0.1, sx: 0.8, sy: 0.8, sz: 0.8 }],
};

// The prop seen from the other half: same piece, turned half way round.
export const mirrorProp = (s) => ({ ...s, x: -s.x, z: -s.z, rot: (s.rot || 0) + Math.PI, side: 1 });

// World-space collision parts.
export function propParts(s) {
  const rot = s.rot || 0, c = Math.round(Math.cos(rot)), sn = Math.round(Math.sin(rot));
  return PARTS[s.style](s).map((p) => {
    const x = s.x + p.x * c + p.z * sn, z = s.z - p.x * sn + p.z * c;
    if (p.r) return { x, z, r: p.r, sy: p.sy };
    return sn !== 0 ? { x, z, sx: p.sz, sy: p.sy, sz: p.sx } : { x, z, sx: p.sx, sy: p.sy, sz: p.sz };
  });
}

// ---------------------------------------------------------------- geometry
const box = (sx, sy, sz, x, y, z) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);       // y = centre
const cyl = (r, h, x, y0, z, seg = 16) => new THREE.CylinderGeometry(r, r, h, seg).translate(x, y0 + h / 2, z);
const wheel = (r, w, x, y, z) => new THREE.CylinderGeometry(r, r, w, 16).rotateZ(R90).translate(x, y, z);
const shade = (hex, k) => new THREE.Color(hex).multiplyScalar(k).getHex();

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
      out('rubber', new THREE.TorusGeometry(0.3, 0.14, 8, 18).rotateX(R90).translate(j, 0.14 + i * 0.25, -j), cols[(k0 + i) % cols.length]);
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
      for (const [x, l] of xs) out('burlap', new THREE.SphereGeometry(1, 10, 6).scale(0.31 * l, 0.135, 0.22).translate(x, y, 0), tints[k++ % tints.length]);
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
  BUILD[s.style](s, (bucket, g, col) => out(bucket, g.rotateY(rot).translate(s.x, 0, s.z), col));
}
