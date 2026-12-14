// STARSHIP HALCYON: one deck of a starship, played with the pulse pistol only (Guns.KITS.pulse):
// slot 1 Precise, slot 2 Spread, slot 3 Auto: the same small pistol in three modes.
// ALPHA spawns on the forward bridge (north), BRAVO on the aft bridge (south). Each bridge has a
// big window to space, the captain's chair, helm consoles and stations. Between them: a crew mess
// and a teleport bay on each side, a short corridor to the atrium with the glowing reactor core
// under a skylight, and along both hulls a promenade with windows to space.
// Sliding doors (Occluders.addDoor) open by themselves when somebody comes near; closed, they stop
// shots and sight. Hitboxes sit inside the visible shapes (paint lands on surfaces, not in the air).
// Easter eggs: the ship's cat asleep on the captain's chair, a steaming cup of tea in the mess,
// the teleport pad sparkles when you stand on it, and now and then something big drifts past.
import * as THREE from 'three';
import { Occluders } from './Occluders.js';
import { boxAt, worldUV, canvasTexture, lcg } from './ViewKit.js';
import { bakedMaterial } from './BakedLight.js';
import { Kit, darken, at, colored, panel, face, turn, boxAO, buildBuckets, skyDome } from './MapKit.js';

const HX = 22, HZ = 24, DOOR_H = 2.9;
const TEAM = [0x3a9cff, 0xff6a3a];
const KEY_DIR = new THREE.Vector3(0.18, 1, 0.1).normalize();
// TNG/DS9/VOY palette: warm cream panels, dark LCARS glass, amber/blue/magenta pills.
const PANEL = 0xffcc88, CORE = 0x5ae8ff, WARM = 0xffc98a;
// TNG hull palette: cool pearl-grey panels, graphite trim, walnut accent bands. The warm cream
// survives in the practicals, LCARS cream and the wood, not as a wall-wide wash.
const HULL = 0xb6bec6, HULL_LIGHT = 0xc8cdd1, CEIL = 0xaab2ba, GRAPHITE = 0x49525b, WALNUT = 0x6a5642;
const LC = { orange: 0xff9c00, amber: 0xffcc66, blue: 0x99ccff, magenta: 0xcc6699, lavender: 0xcc99ff, cream: 0xfff2cc, red: 0xcc4a32, dark: 0x080b12 };
const LABEL = { bridge: 0, mess: 1, teleport: 2, atrium: 3, deck: 4, alpha: 5, bravo: 6, halcyon: 7, nowater: 8, airlock: 9, core: 10, prom: 11, tenforward: 12, turbolift: 13, dedication: 14, lounge: 15 };
const labelUV = (k) => [(k % 4) / 4, 1 - (Math.floor(k / 4) + 1) / 4, (k % 4) / 4 + 0.25, 1 - Math.floor(k / 4) / 4];
const SCREEN = (k) => [(k % 4) / 4, 1 - (Math.floor(k / 4) + 1) / 2, (k % 4) / 4 + 0.25, 1 - Math.floor(k / 4) / 2];
const LCARS = (k) => [(k % 4) / 4, 1 - (Math.floor(k / 4) + 1) / 4, (k % 4) / 4 + 0.25, 1 - Math.floor(k / 4) / 4];

// map a 0..1 quad onto one cell of a canvas atlas
function cellUV(g, uv) {
  const a = g.attributes.uv;
  for (let i = 0; i < a.count; i++) a.setXY(i, uv[0] + a.getX(i) * (uv[2] - uv[0]), uv[1] + a.getY(i) * (uv[3] - uv[1]));
  return g;
}
// A wall-mounted LCARS status panel: dark glass with the orange/blue/magenta pills of the atlas.
function lcarsPanel(K, x, y, z, w, h, nx, nz, k) {
  if (!K.view) return;
  K.geo('lcars', colored(cellUV(turn(panel(w, h), nx, nz), LCARS(k)).translate(x, y, z), 0xffffff));
}
function lamp(K, x, y, z, color, power, range, o = {}) {
  if (!K.view) return;
  K.lamps.push({ pos: new THREE.Vector3(x * K.s, y, z * K.s), color, power, range, wrap: o.wrap ?? 0.45, los: false, k: o.k });
}

// ------------------------------------------------------------------ walls and doors
// Axis-aligned wall [x0..x1] x [z0..z1] (one side thin), height h, with gaps along its length:
// [from, to, 'door' | 'arch']. A lintel closes the wall above every gap; a door fills a 'door' gap.
function wall(K, x0, z0, x1, z1, h, gaps = [], col = HULL) {
  const alongX = x1 - x0 > z1 - z0;
  const [a0, a1] = alongX ? [x0, x1] : [z0, z1];
  const seg = (u0, u1, y0, y1) => (alongX ? [[u0, y0, z0], [u1, y1, z1]] : [[x0, y0, u0], [x1, y1, u1]]);
  let s = a0;
  const piece = (u0, u1, y0, y1, kind) => {
    const [mn, mx] = seg(u0, u1, y0, y1);
    K.solid(mn, mx, kind);
    if (!K.view) return;
    K.box(mn, mx, 'wall', col, { solid: false, uv: 3 });
  };
  const sorted = [...gaps].sort((p, q) => p[0] - q[0]);
  for (const [g0, g1, type = 'door'] of sorted) {
    if (g0 > s) piece(s, g0, 0, h, 'tall');
    piece(g0, g1, DOOR_H, h, 'roof');
    if (type === 'door') door(K, ...seg(g0, g1, 0, DOOR_H), alongX);
    if (K.view) frame(K, seg, g0, g1, alongX, type === 'door');
    s = g1;
  }
  if (s < a1) piece(s, a1, 0, h, 'tall');
  if (!K.view) return;
  // TNG wall dressing on both faces: dark wainscot with a warm bevel, a continuous LCARS strip,
  // a dark light housing and the warm soffit strip. Kept to the solid stretches between gaps.
  const spans = [];
  s = a0;
  for (const [g0, g1] of sorted) { if (g0 > s) spans.push([s, g0]); s = g1; }
  if (s < a1) spans.push([s, a1]);
  for (const side of [0, 1]) {
    const f = alongX ? (side ? z1 + 0.012 : z0 - 0.012) : (side ? x1 + 0.012 : x0 - 0.012);
    const bar = (u0, u1, y0, y1, key, c, d = 0.012) => {
      const p = alongX ? [[u0, y0, f - d], [u1, y1, f + d]] : [[f - d, y0, u0], [f + d, y1, u1]];
      K.geo(key, colored(boxAt(p[0], p[1]), c));
    };
    for (const [u0, u1] of spans) {
      bar(u0, u1, 0, 0.16, 'metal', 0x1b2026, 0.028);
      bar(u0, u1, 0.16, 0.8, 'metal', 0x3b444d, 0.016);              // graphite wainscot
      bar(u0, u1, 0.8, 0.86, 'metal', 0x7c6a54, 0.02);               // walnut bevel
      bar(u0, u1, 0.86, 0.88, 'glow', 0x5d87a8, 0.012);              // cool blue accent line
      bar(u0, u1, 2.18, 2.22, 'metal', 0x141a20, 0.02);              // LCARS rail
      // LCARS pills: amber for the middle, blue near the ends
      const n = Math.max(1, Math.round((u1 - u0) / 1.7));
      for (let i = 0; i < n; i++) {
        const v0 = u0 + (u1 - u0) * i / n + 0.04, v1 = u0 + (u1 - u0) * (i + 0.62) / n;
        bar(v0, v1, 2.23, 2.27, 'glow', i % 3 === 2 ? LC.blue : LC.orange, 0.014);
      }
      bar(u0, u1, 3.1, 3.15, 'metal', 0x2b333b, 0.018);
      bar(u0, u1, 3.15, 3.22, 'glow', darken(PANEL, 0.15), 0.012);
      bar(u0, u1, 3.22, 3.25, 'glow', 0x8fb6d2, 0.01);
    }
  }
}
function door(K, min, max, alongX) {
  const [a, b] = K.mir(min, max);
  K.occ.addDoor(new THREE.Vector3(...a), new THREE.Vector3(...b));
  if (K.view) K.doorLooks.push({ min: a, max: b, alongX });
}
// door frame: jambs standing out of both faces, a header with the status light
function frame(K, seg, g0, g1, alongX, isDoor) {
  const [mn, mx] = seg(g0, g1, 0, DOOR_H);
  const c = (g0 + g1) / 2;
  const fz = (mn[2] + mx[2]) / 2, fx = (mn[0] + mx[0]) / 2;
  if (isDoor) {
    for (const side of [-1, 1]) {
      const p = alongX ? [c, DOOR_H + 0.3, (side < 0 ? mn[2] : mx[2]) + side * 0.03] : [(side < 0 ? mn[0] : mx[0]) + side * 0.03, DOOR_H + 0.3, c];
      K.doorLights.push(new THREE.Vector3(p[0] * K.s, p[1], p[2] * K.s));
    }
    // TNG door surround from Blender (opening 2.2 m, scaled to this doorway). Falls back below.
    if (K.model('ship_doorframe', alongX ? c : fx, 0, alongX ? fz : c,
      { frame: ['metal', 0x414a53], dark: ['metal', 0x141a20], glow: ['glow', LC.orange] },
      alongX ? 0 : Math.PI / 2, [(g1 - g0) / 2.2, 1, 1])) return;
  }
  const t = 0.09;
  const out = (p, q) => (alongX ? [[p[0], p[1], mn[2] - t], [q[0], q[1], mx[2] + t]] : [[mn[0] - t, p[1], p[2]], [mx[0] + t, q[1], q[2]]]);
  const J = 0.17;
  const jambs = alongX
    ? [[[g0 - J, 0, 0], [g0, DOOR_H + J, 0]], [[g1, 0, 0], [g1 + J, DOOR_H + J, 0]], [[g0, DOOR_H, 0], [g1, DOOR_H + J, 0]]]
    : [[[0, 0, g0 - J], [0, DOOR_H + J, g0]], [[0, 0, g1], [0, DOOR_H + J, g1 + J]], [[0, DOOR_H, g0], [0, DOOR_H + J, g1]]];
  for (const [p, q] of jambs) { const [a, b] = out(p, q); K.geo('metal', colored(boxAt(a, b), 0x3f4851)); }
  if (!isDoor) return;
  // LCARS strips beside the opening and a small header readout, on both faces
  for (const side of [-1, 1]) {
    const f = alongX ? (side < 0 ? mn[2] - t - 0.006 : mx[2] + t + 0.006) : (side < 0 ? mn[0] - t - 0.006 : mx[0] + t + 0.006);
    for (const u of [g0 - 0.33, g1 + 0.33]) {
      lcarsPanel(K, alongX ? u : f, 1.95, alongX ? f : u, 0.16, 0.72, alongX ? 0 : side, alongX ? side : 0, side < 0 ? 4 : 5);
    }
    lcarsPanel(K, alongX ? c : f, DOOR_H + 0.07, alongX ? f : c, Math.min(0.9, (g1 - g0) * 0.45), 0.16, alongX ? 0 : side, alongX ? side : 0, 6);
  }
}

// window wall (outer hull): lower and upper panels, mullions, glass; solid behind the glass
function windowWall(K, x0, z0, x1, z1, h, sill = 0.85, top = 3.4) {
  K.solid([x0, 0, z0], [x1, h, z1], 'tall');
  if (!K.view) return;
  const alongX = x1 - x0 > z1 - z0;
  const inner = alongX ? (z0 > 0 ? z0 : z1) : (x0 > 0 ? x0 : x1);
  const dir = alongX ? (z0 > 0 ? -1 : 1) : (x0 > 0 ? -1 : 1);   // toward the inside
  const [a0, a1] = alongX ? [x0, x1] : [z0, z1];
  const slab = (y0, y1, d, key, col) => {
    const p = alongX ? [[a0, y0, inner + dir * d], [a1, y1, inner]] : [[inner + dir * d, y0, a0], [inner, y1, a1]];
    const g = boxAt(p[0].map((v, i) => Math.min(v, p[1][i])), p[0].map((v, i) => Math.max(v, p[1][i])));
    worldUV(g, 3);
    K.geo(key, colored(g, col));
  };
  slab(0, sill, 0.12, 'wall', HULL_LIGHT);
  slab(top, h, 0.12, 'wall', HULL_LIGHT);
  slab(sill - 0.06, sill, 0.22, 'metal', 0x3c444d);
  slab(top - 0.1, top, 0.16, 'glow', LC.amber);
  const n = Math.max(1, Math.round((a1 - a0) / 2.6));
  for (let i = 0; i <= n; i++) {
    const u = a0 + (a1 - a0) * (i / n);
    const p = alongX ? [[u - 0.11, sill, inner + dir * 0.16], [u + 0.11, top, inner]] : [[inner + dir * 0.16, sill, u - 0.11], [inner, top, u + 0.11]];
    K.geo('metal', colored(boxAt(p[0].map((v, k) => Math.min(v, p[1][k])), p[0].map((v, k) => Math.max(v, p[1][k]))), 0x414a53));
  }
  const g = alongX
    ? face([a0, sill, inner + dir * 0.02], [a1, sill, inner + dir * 0.02], [a1, top, inner + dir * 0.02], [a0, top, inner + dir * 0.02], alongX ? [0, 0, dir] : [dir, 0, 0])
    : face([inner + dir * 0.02, sill, a0], [inner + dir * 0.02, sill, a1], [inner + dir * 0.02, top, a1], [inner + dir * 0.02, top, a0], [dir, 0, 0]);
  K.geo('glass', colored(g, 0x9ad0ff));
}

// ------------------------------------------------------------------ furniture
function console_(K, x0, z0, x1, z1, h, facing, screen, col = 0x4a3d2c) {
  // body + a slanted screen top facing `facing` ([nx, nz]); hitbox = the body
  K.solid([x0, 0, z0], [x1, h, z1], 'low');
  if (!K.view) return;
  const [nx, nz] = facing;
  const rot = nz < 0 ? 0 : nz > 0 ? Math.PI : nx > 0 ? -Math.PI / 2 : Math.PI / 2, along = nz !== 0;
  const scale = [along ? x1 - x0 : z1 - z0, (h - 0.12) / 0.92, along ? z1 - z0 : x1 - x0];
  if (!K.model('ship_console', (x0 + x1) / 2, 0, (z0 + z1) / 2, { body: ['metal', col], frame: ['metal', 0x424b54], dark: ['metal', 0x14110e], glow: ['glow', LC.orange] }, rot, scale)) {
    K.box([x0, 0, z0], [x1, h - 0.12, z1], 'metal', col, { solid: false });
  }
  const y0 = h - 0.12, y1 = h;
  // slanted top: higher at the back
  const pts = nz !== 0
    ? [[x0, y0 + 0.02, nz > 0 ? z1 : z0], [x1, y0 + 0.02, nz > 0 ? z1 : z0], [x1, y1, nz > 0 ? z0 : z1], [x0, y1, nz > 0 ? z0 : z1]]
    : [[nx > 0 ? x1 : x0, y0 + 0.02, z0], [nx > 0 ? x1 : x0, y0 + 0.02, z1], [nx > 0 ? x0 : x1, y1, z1], [nx > 0 ? x0 : x1, y1, z0]];
  const scr = face(...pts, [nx * 0.5, 1, nz * 0.5]);
  const uv = SCREEN(screen);
  const a = scr.attributes.uv;
  for (let i = 0; i < a.count; i++) a.setXY(i, uv[0] + a.getX(i) * (uv[2] - uv[0]), uv[1] + a.getY(i) * (uv[3] - uv[1]));
  K.geo('screen', colored(scr, 0xffffff));
}
function chair(K, x, z, rot, col = 0x3a2e24) {
  // swivel chair (starship.py chair(), sitter facing local -z): the seat as a disc on its column,
  // the backrest (local z 0.17..0.26, x +-0.25) in three pieces that follow any turn
  K.disc(x, z, 0.24, 0.09, 'low', 0.455);
  K.round(x, z, 0.04, 0.455);
  const c = Math.cos(rot), sn = Math.sin(rot), P = (lx, lz) => [x + lx * c + lz * sn, z - lx * sn + lz * c];
  for (let i = 0; i < 3; i++) {
    const q = [P(-0.25 + i / 6, 0.17), P(-0.25 + (i + 1) / 6, 0.17), P(-0.25 + i / 6, 0.26), P(-0.25 + (i + 1) / 6, 0.26)];
    K.solid([Math.min(...q.map((p) => p[0])), 0.6, Math.min(...q.map((p) => p[1]))], [Math.max(...q.map((p) => p[0])), 1.08, Math.max(...q.map((p) => p[1]))], 'low');
  }
  if (!K.view) return;
  if (K.model('ship_chair', x, 0, z, { seat: ['fabric', col], frame: ['metal', 0x3b444c], base: ['metal', 0x1a1e23] }, rot)) return;
  const parts = [
    at(new THREE.BoxGeometry(0.5, 0.1, 0.5), 0, 0.48, 0), at(new THREE.BoxGeometry(0.5, 0.55, 0.08), 0, 0.78, 0.22),
    at(new THREE.CylinderGeometry(0.04, 0.04, 0.45, 6), 0, 0.22, 0), at(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 10), 0, 0.02, 0),
  ];
  for (const p of parts) K.geo('metal', colored(p.rotateY(rot).translate(x, 0, z), col));
}
// Command chair in the middle of the bridge, turned toward the window (+z). TNG proportions: a
// compact dark upholstered seat on a low pedestal, curved armrest consoles, headrest and walnut
// caps. Scaled down so it no longer fills the bridge camera behind it.
function captainChair(K) {
  const cx = 0, cz = 19.5, CS = 0.84;
  const seat = K.team ? 0x2a2526 : 0x242a33;
  // the command chair and a smaller second seat beside it (starship.py captain(), scaled)
  for (const [x, z, k] of [[cx, cz, 1], [-1.45, 19.0, 0.66]]) {
    const s = k * CS;
    K.disc(x, z, 0.34 * s, 0.45 * s);
    K.solid([x - 0.4 * s, 0.45 * s, z - 0.35 * s], [x + 0.4 * s, 0.61 * s, z + 0.4 * s], 'low');
    K.solid([x - 0.37 * s, 0.61 * s, z - 0.42 * s], [x + 0.37 * s, 1.33 * s, z - 0.27 * s], 'low');
    K.solid([x - 0.23 * s, 1.33 * s, z - 0.42 * s], [x + 0.23 * s, 1.47 * s, z - 0.27 * s], 'low');
  }
  if (!K.view) return;
  const roles = (c) => ({
    seat: ['fabric', c], frame: ['metal', 0x5b646d], base: ['metal', 0x242a30],
    dark: ['metal', 0x080a0c], trim: ['glow', TEAM[K.team]], wood: ['metal', WALNUT],
  });
  if (K.model('ship_captain', cx, 0, cz, roles(seat), 0, [CS, CS, CS])
    && K.model('ship_captain', -1.45, 0, 19.0, roles(darken(seat, 0.12)), 0, [0.66 * CS, 0.66 * CS, 0.66 * CS])) {
    captainExtras(K, cx, cz, CS);
    return;
  }
  K.geo('metal', colored(at(new THREE.CylinderGeometry(0.27, 0.38, 0.45, 16), cx, 0.22, cz), 0x171b20));
  K.geo('fabric', colored(at(new THREE.BoxGeometry(0.72, 0.15, 0.66), cx, 0.52, cz), seat));
  K.geo('fabric', colored(at(new THREE.BoxGeometry(0.72, 0.72, 0.14), cx, 0.95, cz - 0.32), seat));
  K.geo('metal', colored(at(new THREE.BoxGeometry(0.76, 0.06, 0.17), cx, 1.34, cz - 0.34), 0x353c44));
  for (const s of [-1, 1]) {
    K.geo('metal', colored(at(new THREE.BoxGeometry(0.12, 0.11, 0.58), cx + s * 0.44, 0.74, cz + 0.02), 0x353c44));
    K.geo('glow', colored(at(new THREE.BoxGeometry(0.09, 0.01, 0.2), cx + s * 0.44, 0.8, cz + 0.16), TEAM[K.team]));
  }
  // second seat (smaller)
  K.geo('metal', colored(at(new THREE.CylinderGeometry(0.16, 0.25, 0.4, 12), -1.45, 0.2, 19.0), 0x171b20));
  K.geo('fabric', colored(at(new THREE.BoxGeometry(0.56, 0.13, 0.52), -1.45, 0.46, 19.0), darken(seat, 0.12)));
  K.geo('fabric', colored(at(new THREE.BoxGeometry(0.56, 0.55, 0.11), -1.45, 0.78, 18.75), darken(seat, 0.12)));
  captainExtras(K, cx, cz, CS);
}
function captainExtras(K, cx, cz, s = 1) {
  if (K.team === 0) {   // the ship's cat, asleep on the seat
    const fur = 0xe0802a, y = 0.58 * s;
    K.geo('fabric', colored(new THREE.SphereGeometry(0.17 * s, 14, 10).scale(1.35, 0.6, 1).translate(cx, y, cz + 0.02), fur));
    K.geo('fabric', colored(new THREE.SphereGeometry(0.085 * s, 12, 10).translate(cx + 0.17 * s, y + 0.02, cz + 0.1), fur));
    for (const q of [-1, 1]) K.geo('fabric', colored(new THREE.ConeGeometry(0.03 * s, 0.06 * s, 6).translate(cx + 0.19 * s + q * 0.034 * s, y + 0.1 * s, cz + 0.1 + q * 0.025 * s), darken(fur, 0.2)));
    K.geo('fabric', colored(new THREE.TorusGeometry(0.17 * s, 0.03 * s, 6, 14, 2.4).rotateX(Math.PI / 2).translate(cx - 0.02, y - 0.045 * s, cz + 0.04), darken(fur, 0.1)));
  } else {   // a mug on the armrest
    const x = cx + 0.44 * s, y = 0.84 * s;
    K.geo('paint', colored(at(new THREE.CylinderGeometry(0.04, 0.035, 0.09, 12), x, y, cz - 0.1), 0xf4f0e8));
    K.geo('paint', colored(new THREE.TorusGeometry(0.026, 0.007, 6, 10).rotateY(Math.PI / 2).translate(x, y, cz - 0.145), 0xf4f0e8));
  }
}
// Curved railing round the command circle (open toward the doors): a thin box per post and per
// stretch of the hand rail between two posts.
function railing(K, cx, cz, r) {
  for (const [a0, a1] of [[Math.PI * 1.08, Math.PI * 1.38], [Math.PI * 1.62, Math.PI * 1.92]]) {
    const n = 7, pt = (i) => { const a = a0 + (a1 - a0) * (i / n); return [cx + Math.cos(a) * r, cz + Math.sin(a) * r]; };
    for (let i = 0; i <= n; i++) {
      const [x, z] = pt(i);
      K.solid([x - 0.035, 0, z - 0.035], [x + 0.035, 0.92, z + 0.035], 'low');
      if (i === n) continue;
      const [x2, z2] = pt(i + 1);
      K.solid([Math.min(x, x2) - 0.04, 0.92, Math.min(z, z2) - 0.04], [Math.max(x, x2) + 0.04, 1.04, Math.max(z, z2) + 0.04], 'low');
    }
  }
  if (!K.view) return;
  for (const [a0, a1] of [[Math.PI * 1.08, Math.PI * 1.38], [Math.PI * 1.62, Math.PI * 1.92]]) {
    const n = 7;
    for (let i = 0; i <= n; i++) {
      const a = a0 + (a1 - a0) * (i / n), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      K.geo('metal', colored(at(new THREE.CylinderGeometry(0.035, 0.035, 0.95, 8), x, 0.475, z), 0x8a7659));
    }
    const arc = (y, rad, col, key) => {
      const g = new THREE.TorusGeometry(r, rad, 6, 28, a1 - a0).rotateX(Math.PI / 2);
      // torus arcs start at +x and run toward +y (= +z after the turn): rotate to a0
      g.rotateY(-a0).translate(cx, y, cz);
      K.geo(key, colored(g, col));
    };
    arc(0.98, 0.06, 0xd8c6a8, 'metal');
    arc(0.6, 0.02, TEAM[K.team], 'glow');
  }
}
// Panoramic window at the bow: a wide central pane in a deep bezel, side panes under a roof line
// that sweeps down toward the corners, raked mullions. The hitbox is the flat wall behind the glass.
function bridgeWindow(K) {
  K.solid([-16.4, 0, 24], [16.4, 5.9, 24.6], 'tall');
  K.solid([-16.4, 0, 23.75], [16.4, 0.7, 24], 'tall');            // dado under the glass
  K.solid([-6.4, 0.7, 23.4], [6.4, 0.86, 24], 'low');             // the viewscreen sill
  K.solid([-6.2, 4.8, 23.4], [6.2, 5.5, 24], 'roof');             // and its deep top bezel
  if (!K.view) return;
  const Z = 23.98, W = HULL_LIGHT;
  // side panes still show space; the centre is the curved viewscreen
  for (const s of [-1, 1]) {
    K.geo('glass', colored(face([s * 6.4, 0.7, Z], [s * 16.4, 0.7, Z], [s * 16.4, 5.5, Z], [s * 6.4, 5.5, Z], [0, 0, -1]), 0x9ad0ff));
  }
  K.box([-16.4, 0, 23.75], [16.4, 0.7, 24.6], 'wall', W, { solid: false, uv: 3 });            // dado
  K.geo('glow', colored(boxAt([-16.4, 0.62, 23.73], [16.4, 0.66, 23.76]), darken(PANEL, 0.2)));
  // roof line sweeping down to the corners (opaque panels in front of the glass)
  for (const s of [-1, 1]) {
    const q = (x0, y0, x1, y1) => K.geo('wall', colored(worldUV(face([s * x0, y0, Z - 0.02], [s * x1, y1, Z - 0.02], [s * x1, 5.9, Z - 0.02], [s * x0, 5.9, Z - 0.02], [0, 0, -1]), 3), W));
    q(6.2, 4.8, 16.4, 3.5);
    // raked mullions between the side panes
    for (const [xb, xt] of [[6.2, 6.2], [9.2, 8.7], [12.2, 11.2], [15.2, 13.8]]) {
      const yb = 0.7, yt = 4.8 - (xt - 6.2) * (1.3 / 10.2);
      const len = Math.hypot(xt - xb, yt - yb), ang = Math.atan2(xt - xb, yt - yb);
      K.geo('metal', colored(new THREE.BoxGeometry(xb === 6.2 ? 0.34 : 0.16, len, 0.22).rotateZ(-ang * s).translate(s * (xb + xt) / 2, (yb + yt) / 2, Z - 0.1), xb === 6.2 ? 0x4a525a : 0x3c444c));
    }
    // edge trim along the roof line
    const L = Math.hypot(10.2, 1.3);
    K.geo('glow', colored(new THREE.BoxGeometry(L, 0.06, 0.05).rotateZ(-Math.atan2(1.3, 10.2) * s).translate(s * 11.3, 4.15, Z - 0.05), darken(PANEL, 0.15)));
  }
  // the main viewer: a concave cylindrical screen, exactly the TNG silhouette
  const R = 18, TH = 0.36, y0 = 0.92, y1 = 4.62;
  const arc = (rad, y, h, col, th0 = TH) => {
    const g = new THREE.CylinderGeometry(rad, rad, h, 56, 1, true, -th0, th0 * 2);
    g.translate(0, y, 6);
    K.geo('bowTrim', colored(g, col));
  };
  const scr = new THREE.CylinderGeometry(R, R, y1 - y0, 64, 1, true, -TH, TH * 2);
  scr.translate(0, (y0 + y1) / 2, 6);
  K.geo('viewscreen', scr);
  arc(R + 0.05, y0 - 0.08, 0.18, 0x140f0a, TH + 0.008);
  arc(R + 0.05, y1 + 0.08, 0.18, 0x140f0a, TH + 0.008);
  arc(R - 0.015, y0 + 0.02, 0.035, LC.orange);
  arc(R - 0.015, y1 - 0.02, 0.035, LC.blue);
  // vertical bezel posts at the ends of the arc, with a lit inner edge
  for (const s of [-1, 1]) {
    K.box([s * 6.29, 0.74, 22.78], [s * 6.45, 4.8, 23.48], 'metal', 0x3f4851, { solid: false });
    K.geo('glow', colored(boxAt([s * 6.28, 0.86, 22.8], [s * 6.3, 4.62, 23.0]), LC.orange));
  }
  // deep bezel and LCARS readouts above and below the viewer
  K.geo('wall', colored(boxAt([-6.2, 4.8, 23.4], [6.2, 5.5, 24.0]), W));
  K.geo('glow', colored(boxAt([-6.0, 4.76, 23.42], [6.0, 4.8, 23.46]), PANEL));
  K.geo('wall', colored(boxAt([-6.4, 0.7, 23.4], [6.4, 0.86, 24.0]), W));
  lcarsPanel(K, 0, 5.02, 23.39, 9.2, 0.34, 0, -1, 0);
  lcarsPanel(K, 0, 0.78, 23.39, 9.0, 0.16, 0, -1, 1);
}
function holoTable(K, x, z) {
  // the pedestal of starship.py holotable(): waisted, flaring out to the top
  for (const [y0, y1, r] of [[0, 0.08, 0.55], [0.08, 0.7, 0.43], [0.7, 0.85, 0.55], [0.85, 1.0, 0.74]]) K.disc(x, z, r, y1 - y0, 'can', y0);
  if (!K.view) return;
  if (!K.model('ship_holotable', x, 0, z, { base: ['metal', 0x2c241c], frame: ['metal', 0xb09a78], glow: ['glow', CORE] })) K.geo('metal', colored(at(new THREE.CylinderGeometry(0.8, 0.55, 1.0, 20), x, 0.5, z), 0x2c241c));
  K.geo('glow', colored(at(new THREE.CylinderGeometry(0.7, 0.7, 0.02, 20), x, 1.01, z), darken(CORE, 0.4)));
  K.holos.push(new THREE.Vector3(x * K.s, 1.75, z * K.s));
}
function crates(K, x0, z0, x1, z1, h, col = 0x6b6252) {
  K.solid([x0, 0, z0], [x1, h, z1]);
  if (!K.view) return;
  const roles = { body: ['metal', col], corner: ['metal', 0xb09a78], glow: ['glow', TEAM[K.team]], label: ['paint', 0xf2ead8] };
  if (K.model('ship_crate', (x0 + x1) / 2, 0, (z0 + z1) / 2, roles, 0, [x1 - x0, h, z1 - z0])) return;
  K.box([x0, 0, z0], [x1, h, z1], 'crate', col, { solid: false, uv: 1.2 });
  K.geo('glow', colored(boxAt([x0 + 0.1, h * 0.5 - 0.03, z0 - 0.01], [x1 - 0.1, h * 0.5 + 0.03, z0]), TEAM[K.team]));
}
function planter(K, x0, z0, x1, z1) {
  K.solid([x0, 0, z0], [x1, 0.95, z1], 'low');
  if (!K.view) return;
  K.box([x0, 0, z0], [x1, 0.95, z1], 'wall', 0x6b5a48, { solid: false });
  K.geo('leaf', colored(boxAt([x0 + 0.06, 0.95, z0 + 0.06], [x1 - 0.06, 0.98, z1 - 0.06]), 0x3a2a1a));
  const rnd = lcg(Math.round(x0 * 7 + z0 * 13) >>> 0);
  const n = Math.max(2, Math.round((x1 - x0) / 0.6));
  let planted = true;
  for (let i = 0; i < n && planted; i++) {
    const k = 0.55 + rnd() * 0.35;
    planted = K.model('ship_plant', x0 + (x1 - x0) * (i + 0.5) / n, 0.97, (z0 + z1) / 2 + (rnd() - 0.5) * 0.3, LEAVES, rnd() * 6, [k, k, k]);
  }
  if (planted) return;
  for (let i = 0; i < 9; i++) {
    const x = x0 + 0.25 + rnd() * (x1 - x0 - 0.5), z = z0 + 0.2 + rnd() * (z1 - z0 - 0.4), hh = 0.4 + rnd() * 0.7;
    K.geo('leaf', colored(new THREE.ConeGeometry(0.12 + rnd() * 0.1, hh, 5).translate(x, 0.95 + hh / 2, z), rnd() < 0.5 ? 0x3a8a4a : 0x5aa85a));
  }
}
const LEAVES = { leaf: ['leaf', 0x4a9a5a], leafDark: ['leaf', 0x3a7a4a] };
function pot(K, x, z, h = 1.25) {
  K.disc(x, z, 0.34, 0.6);
  if (!K.view) return;
  K.geo('wall', colored(at(new THREE.CylinderGeometry(0.36, 0.28, 0.6, 14), x, 0.3, z), HULL_LIGHT));
  const k = h - 0.45;
  if (K.model('ship_plant', x, 0.56, z, LEAVES, x + z, [k, k, k])) return;
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05, l = h - 0.5;
    K.geo('leaf', colored(new THREE.ConeGeometry(0.1, l, 4).translate(0, l / 2, 0).rotateZ(0.35 * Math.cos(a)).rotateX(0.35 * Math.sin(a)).translate(x, 0.58, z), 0x4a9a5a));
  }
}
function bench(K, x0, z0, x1, z1) {
  K.solid([x0, 0, z0], [x1, 0.55, z1], 'low');
  if (!K.view) return;
  const w = x1 - x0, d = z1 - z0;
  if (K.model('detail_bench', (x0 + x1) / 2, 0, (z0 + z1) / 2, {
    seat: ['fabric', 0x783e3a], piping: ['fabric', 0xb6785a], base: ['metal', 0x453b34],
  }, w < d ? Math.PI / 2 : 0, [Math.max(w, d), 1, Math.min(w, d)])) return;
  K.box([x0, 0.4, z0], [x1, 0.55, z1], 'fabric', 0x6a3a36, { solid: false });
  K.box([x0 + 0.1, 0, z0 + 0.1], [x1 - 0.1, 0.4, z1 - 0.1], 'metal', 0x3a2f24, { solid: false });
}
function label(K, key, w, h, x, y, z, nx, nz) {
  if (!K.view) return;
  K.geo('label', colored(turn(panel(w, h, labelUV(key)), nx, nz).translate(x, y, z), 0xffffff));
}

// ------------------------------------------------------------------ the deck (north half)
function bridge(K) {
  // panoramic window at the bow, side walls with doors to the promenades, back wall with three doors
  bridgeWindow(K);
  wall(K, -16.4, 15.2, 16.4, 15.6, 5.5, [[-1.4, 1.4], [-10.6, -8.4], [8.4, 10.6]]);
  wall(K, 16, 15.6, 16.4, 24, 5.5, [[18.6, 20.8]]);
  wall(K, -16.4, 15.6, -16, 24, 5.5, [[18.6, 20.8]]);
  K.solid([-16.4, 5.5, 15.2], [16.4, 5.9, 24.6], 'roof');
  // command circle: chair turned to the window, helm and navigation in front, railing behind
  captainChair(K);
  console_(K, -3.4, 21.6, -0.8, 22.4, 1.0, [0, -1], 0);
  console_(K, 0.8, 21.6, 3.4, 22.4, 1.0, [0, -1], 1);
  for (const x of [-2.1, 2.1]) chair(K, x, 21.0, Math.PI);
  railing(K, 0, 19.6, 3.9);
  // stations round the outer ring, each under a big wall display
  console_(K, 14.7, 21.6, 16, 23.6, 1.15, [-1, 0], 2);
  console_(K, -16, 21.6, -14.7, 23.6, 1.15, [1, 0], 4);
  console_(K, -16, 15.6, -14.7, 17.4, 1.15, [1, 0], 3);
  console_(K, 14.7, 15.6, 16, 17.4, 1.15, [-1, 0], 6);
  console_(K, 3.2, 15.6, 6.6, 16.4, 1.15, [0, 1], 7);
  console_(K, -6.6, 15.6, -3.2, 16.4, 1.15, [0, 1], 0);
  console_(K, 7.6, 19.8, 9.6, 21.0, 1.15, [0, -1], 4);
  holoTable(K, -8.5, 20.4);
  for (const [x, z, r] of [[15.0, 22.6, -Math.PI / 2], [-15.0, 22.6, Math.PI / 2], [8.6, 21.6, Math.PI], [4.9, 16.9, 0], [-4.9, 16.9, 0]]) chair(K, x, z, r);
  if (!K.view) return;
  const display = (x, z, w, nx, nz, k) => K.geo('screen', colored(turn(panel(w, 1.5, SCREEN(k)), nx, nz).translate(x, 2.55, z), 0xffffff));
  display(15.98, 22.6, 2.4, -1, 0, 2); display(-15.98, 22.6, 2.4, 1, 0, 4); display(-15.98, 16.5, 1.8, 1, 0, 3); display(15.98, 16.5, 1.8, -1, 0, 6);
  display(4.9, 15.62, 3.0, 0, 1, 7); display(-4.9, 15.62, 3.0, 0, 1, 1);
  // LCARS status boards above the mission stations and the aft stations
  for (const [x, z, w, nx, nz, k] of [[15.97, 22.6, 2.2, -1, 0, 10], [-15.97, 22.6, 2.2, 1, 0, 11], [15.97, 16.5, 1.7, -1, 0, 12], [-15.97, 16.5, 1.7, 1, 0, 13]]) lcarsPanel(K, x, 3.62, z, w, 0.52, nx, nz, k);
  lcarsPanel(K, 4.9, 3.42, 15.61, 2.8, 0.5, 0, 1, 8);
  lcarsPanel(K, -4.9, 3.42, 15.61, 2.8, 0.5, 0, 1, 9);
  // turbolift alcove: a closed pair of doors between the aft console and the mess door
  K.box([6.62, 0.05, 15.56], [8.42, 2.86, 15.62], 'metal', 0x343b42, { solid: false });
  K.box([6.72, 0.18, 15.54], [7.49, 2.72, 15.57], 'metal', 0x11161b, { solid: false });
  K.box([7.51, 0.18, 15.54], [8.32, 2.72, 15.57], 'metal', 0x161b20, { solid: false });
  K.box([7.47, 0.18, 15.53], [7.53, 2.72, 15.55], 'glow', LC.orange, { solid: false });
  lcarsPanel(K, 7.52, 3.02, 15.61, 1.35, 0.22, 0, 1, 7);
  label(K, LABEL.turbolift, 1.35, 0.3, 7.52, 3.3, 15.62, 0, 1);
  // dedication plaque beside the aft stations
  label(K, LABEL.dedication, 2.6, 0.55, -5.0, 3.85, 15.62, 0, 1);
  // ceiling: a clean illuminated TNG command ring and soffit, no dark recess reading as a hole
  K.geo('ceiling', colored(worldUV(face([-16.4, 5.5, 15.2], [16.4, 5.5, 15.2], [16.4, 5.5, 24.6], [-16.4, 5.5, 24.6], [0, -1, 0]), 4), CEIL));
  K.geo('ceiling', colored(new THREE.CircleGeometry(2.48, 48).rotateX(Math.PI / 2).translate(0, 5.44, 19.6), 0xd7dcdf));
  K.geo('glow', colored(new THREE.RingGeometry(2.48, 3.45, 64).rotateX(Math.PI / 2).translate(0, 5.435, 19.6), 0xffe7c8));
  K.geo('metal', colored(new THREE.RingGeometry(2.4, 2.48, 64).rotateX(Math.PI / 2).translate(0, 5.43, 19.6), 0x39424a));
  K.geo('metal', colored(new THREE.RingGeometry(3.45, 3.56, 64).rotateX(Math.PI / 2).translate(0, 5.43, 19.6), 0x39424a));
  K.geo('ceiling', colored(new THREE.RingGeometry(3.56, 4.55, 64).rotateX(Math.PI / 2).translate(0, 5.435, 19.6), 0xb8bec4));
  K.geo('glow', colored(new THREE.RingGeometry(4.55, 4.59, 64).rotateX(Math.PI / 2).translate(0, 5.43, 19.6), 0x86b6d6));
  for (let i = 0; i < 12; i++) {   // clean radial seams across the lit ring
    const a = i * Math.PI / 6;
    K.geo('metal', colored(new THREE.BoxGeometry(0.045, 0.005, 0.96).rotateY(-a).translate(Math.sin(a) * 2.96, 5.432, 19.6 + Math.cos(a) * 2.96), 0x9aa1a8));
  }
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    K.geo('metal', colored(new THREE.BoxGeometry(0.14, 0.06, 3.5).rotateY(-a).translate(Math.sin(a) * 7.2, 5.44, 19.6 + Math.cos(a) * 7.2), 0x6d757d));
  }
  for (const [x0, z0, x1, z1] of [[-15.8, 15.6, -15.5, 24.0], [15.5, 15.6, 15.8, 24.0], [-15.8, 23.7, 15.8, 24.0], [-15.8, 15.6, 15.8, 15.9]]) K.geo('glow', colored(boxAt([x0, 5.4, z0], [x1, 5.45, z1]), WARM));
  lamp(K, 0, 4.8, 19.6, WARM, 3.0, 12);
  for (const x of [-11, 11]) for (const z of [17.4, 21.8]) {
    K.geo('glow', colored(boxAt([x - 1.6, 5.42, z - 0.5], [x + 1.6, 5.47, z + 0.5]), WARM));
    lamp(K, x, 5.0, z, WARM, 1.7, 10);
  }
  lamp(K, 0, 1.2, 23.2, TEAM[K.team], 1.2, 9);
  lamp(K, 0, 3.4, 22.7, 0x86b8dc, 0.7, 8);   // cool fill at the viewer so the palette stays TNG
  K.geo('glow', colored(boxAt([-3.3, 0.14, 21.54], [3.3, 0.19, 21.58]), 0x4f8fb8));
  K.geo('glow', colored(new THREE.RingGeometry(3.94, 3.98, 64).rotateX(-Math.PI / 2).translate(0, 0.012, 19.6), K.team ? 0xb46049 : 0x487da4));
  label(K, LABEL.halcyon, 5, 0.85, 0, 5.15, 23.38, 0, -1);
  label(K, K.team ? LABEL.bravo : LABEL.alpha, 3.2, 0.9, -12.6, 4.2, 15.62, 0, 1);
  label(K, LABEL.bridge, 3.2, 0.9, 12.6, 4.2, 15.62, 0, 1);
}

function mess(K) {   // north-east room (x 2.2..16, z 9.4..15.2)
  // counter with the food dispenser in the wall behind it
  K.solid([2.2, 0, 10.6], [3.3, 1.1, 14.4], 'low');
  for (const [x, z] of [[7.0, 12.4], [11.0, 11.6]]) {   // round tables: the top and a pedestal
    K.disc(x, z, 0.64, 0.06, 'can', 0.77);
    K.round(x, z, 0.12, 0.77);
  }
  bench(K, 4.6, 14.5, 7.8, 15.2);
  for (const [x, z] of [[7.0, 12.4], [11.0, 11.6]]) for (let i = 0; i < 3; i++) { const a = i * 2.09 + 0.4; chair(K, x + Math.cos(a) * 1.05, z + Math.sin(a) * 1.05, -a - Math.PI / 2, 0x4a5a7a); }
  if (!K.view) return;
  K.box([2.2, 0, 10.6], [3.3, 1.0, 14.4], 'wall', HULL_LIGHT, { solid: false });
  K.box([2.15, 1.0, 10.55], [3.35, 1.1, 14.45], 'metal', WALNUT, { solid: false });
  K.geo('glow', colored(face([2.21, 1.4, 11.4], [2.21, 1.4, 13.6], [2.21, 2.4, 13.6], [2.21, 2.4, 11.4], [1, 0, 0]), WARM));
  K.geo('screen', (() => { const g = face([2.22, 2.5, 11.6], [2.22, 2.5, 13.4], [2.22, 3.0, 13.4], [2.22, 3.0, 11.6], [1, 0, 0]); const uv = SCREEN(5), a = g.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, uv[0] + a.getX(i) * (uv[2] - uv[0]), uv[1] + a.getY(i) * (uv[3] - uv[1])); return colored(g, 0xffffff); })());
  for (const [x, z] of [[7.0, 12.4], [11.0, 11.6]]) {
    K.geo('wall', colored(at(new THREE.CylinderGeometry(0.66, 0.66, 0.06, 20), x, 0.8, z), 0xe2d2b4));
    K.geo('metal', colored(at(new THREE.CylinderGeometry(0.1, 0.25, 0.77, 10), x, 0.385, z), 0x3a2f24));
  }
  // tea, hot (steam rises in the view)
  K.geo('paint', colored(at(new THREE.CylinderGeometry(0.05, 0.04, 0.09, 12), 2.75, 1.145, 12.2), 0xf4f0e8));
  K.geo('paint', colored(at(new THREE.CylinderGeometry(0.085, 0.085, 0.008, 14), 2.75, 1.104, 12.2), 0xf4f0e8));
  K.geo('glow', colored(at(new THREE.CylinderGeometry(0.044, 0.044, 0.005, 12), 2.75, 1.18, 12.2), 0x8a5a2a));
  K.steam.push(new THREE.Vector3(2.75 * K.s, 1.2, 12.2 * K.s));
  K.geo('ceiling', colored(worldUV(face([2.2, 4, 9.4], [16, 4, 9.4], [16, 4, 15.2], [2.2, 4, 15.2], [0, -1, 0]), 3), CEIL));
  for (const [x, z] of [[6, 12.3], [12, 12.3]]) { K.geo('glow', colored(boxAt([x - 1.2, 3.94, z - 0.6], [x + 1.2, 3.98, z + 0.6]), WARM)); lamp(K, x, 3.5, z, WARM, 1.8, 8); }
  lcarsPanel(K, 2.21, 3.32, 12.5, 2.7, 0.36, 1, 0, 14);
  label(K, LABEL.mess, 2.4, 0.66, 9.5, 3.5, 15.18, 0, -1);
}

function teleportBay(K) {   // north-west room (x -16..-2.2, z 9.4..15.2)
  console_(K, -10.8, 10.4, -9.6, 11.6, 1.15, [1, 0], 6);
  K.solid([-15.6, 0, 14.6], [-12.2, 2.3, 15.2], 'tall');          // lockers
  crates(K, -4.6, 9.9, -3.0, 11.1, 0.95);
  if (!K.view) return;
  K.box([-15.6, 0, 14.6], [-12.2, 2.3, 15.2], 'locker', HULL_LIGHT, { solid: false, uv: 1 });
  // the pad: a flush platform with six emitters and a ring in the ceiling
  const px = -7.2, pz = 12.4;
  K.geo('metal', colored(new THREE.CylinderGeometry(2.1, 2.1, 0.04, 6).translate(px, 0.02, pz), 0x3a4250));
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3, x = px + Math.cos(a) * 1.15, z = pz + Math.sin(a) * 1.15;
    K.geo('glow', colored(new THREE.CylinderGeometry(0.42, 0.42, 0.012, 16).translate(x, 0.046, z), 0x8ad8ff));
  }
  K.geo('glow', colored(new THREE.TorusGeometry(1.9, 0.06, 6, 36).rotateX(Math.PI / 2).translate(px, 3.92, pz), 0x8ad8ff));
  K.pads.push(new THREE.Vector3(px * K.s, 0, pz * K.s));
  lamp(K, px, 2.6, pz, 0x8ad8ff, 2.0, 7);
  K.geo('ceiling', colored(worldUV(face([-16, 4, 9.4], [-2.2, 4, 9.4], [-2.2, 4, 15.2], [-16, 4, 15.2], [0, -1, 0]), 3), CEIL));
  for (const x of [-13.5, -4]) { K.geo('glow', colored(boxAt([x - 1, 3.94, 11.7], [x + 1, 3.98, 12.9]), WARM)); lamp(K, x, 3.5, 12.3, WARM, 1.5, 7); }
  lcarsPanel(K, -13.9, 1.95, 15.18, 1.55, 0.42, 0, -1, 15);
  lcarsPanel(K, -4.6, 2.1, 15.18, 1.5, 0.4, 0, -1, 9);
  label(K, LABEL.teleport, 2.4, 0.66, -9.5, 3.5, 15.18, 0, -1);
  label(K, LABEL.airlock, 1.6, 0.44, -13.9, 2.55, 14.58, 0, -1);
}

function atrium(K) {   // x -16..16, z 0..9.4 (the core is added once, see layout)
  wall(K, -16.4, 9.0, 16.4, 9.4, 6.5, [[-1.8, 1.8, 'arch'], [11.6, 13.8], [-13.8, -11.6]]);
  K.solid([-16.4, 6.5, 0], [16.4, 6.9, 9.0], 'roof');
  K.solid([-16.4, 4.0, 9.4], [16.4, 4.4, 15.2], 'roof');
  // corridor from the bridge
  wall(K, -2.2, 9.4, -1.8, 15.2, 4.0);
  wall(K, 1.8, 9.4, 2.2, 15.2, 4.0);
  // black LCARS status panels line the corridor: more TNG readouts, no new draw calls
  lcarsPanel(K, -1.79, 1.78, 10.9, 1.25, 0.44, 1, 0, 0);
  lcarsPanel(K, 1.79, 1.78, 12.1, 1.15, 0.4, -1, 0, 2);
  lcarsPanel(K, -1.79, 1.78, 13.4, 1.05, 0.38, 1, 0, 6);
  lcarsPanel(K, 1.79, 2.55, 14.1, 0.95, 0.34, -1, 0, 9);
  // cover
  planter(K, -10.4, 4.2, -7.4, 5.4);
  K.solid([5.8, 0, 5.4], [7.0, 2.4, 6.6], 'tall');                        // info pillar
  bench(K, 9.4, 1.0, 12.4, 1.7);
  crates(K, -5.4, 1.4, -3.8, 3.0, 1.4);
  K.solid([12.8, 0, 6.6], [14.6, 1.7, 7.4], 'medium');                     // drinks machine
  pot(K, -14.6, 0.8);
  if (!K.view) return;
  K.box([5.8, 0, 5.4], [7.0, 2.4, 6.6], 'metal', 0x3a3024, { solid: false });
  for (const [nx, nz, x, z] of [[0, 1, 6.4, 6.61], [0, -1, 6.4, 5.39], [1, 0, 7.01, 6.0], [-1, 0, 5.79, 6.0]]) {
    const g = turn(panel(1.0, 1.4, SCREEN(7)), nx, nz).translate(x, 1.5, z);
    K.geo('screen', colored(g, 0xffffff));
  }
  lcarsPanel(K, 6.4, 2.32, 5.38, 1.0, 0.28, 0, -1, 2);
  lcarsPanel(K, 5.78, 2.32, 6.0, 1.0, 0.28, -1, 0, 3);
  K.box([12.8, 0, 6.6], [14.6, 1.7, 7.4], 'metal', 0x2a2218, { solid: false });
  K.geo('glow', colored(face([12.95, 0.9, 6.59], [14.45, 0.9, 6.59], [14.45, 1.55, 6.59], [12.95, 1.55, 6.59], [0, 0, -1]), LC.amber));
  lcarsPanel(K, 13.7, 1.72, 7.42, 1.1, 0.2, 0, 1, 4);
  // Two consoles per half. The central reactor and its deck rings are built once in layout().
  for (const [nx, nz, x, z] of [[0, 1, 0, 2.8], [1, 0, 2.8, 0]]) {
    K.geo('metal', colored(boxAt([x - 0.08, 0.55, z - 0.08], [x + 0.08, 1.12, z + 0.08]), 0x2a2218));
    lcarsPanel(K, x, 1.34, z, 0.75, 0.42, nx, nz, 5);
  }
  for (const [x, z, nx, nz] of [[6.6, 8.98, 0, -1], [-6.6, 8.98, 0, -1]]) lcarsPanel(K, x, 3.6, z, 2.6, 0.52, nx, nz, 6);
  // ceiling: a ring of panels round the skylight
  K.geo('ceiling', colored(worldUV(face([-16.4, 6.5, 0], [16.4, 6.5, 0], [16.4, 6.5, 9.4], [-16.4, 6.5, 9.4], [0, -1, 0]), 4), CEIL));
  for (const x of [-11, 11]) { K.geo('glow', colored(boxAt([x - 2, 6.42, 4.2], [x + 2, 6.47, 5.4]), WARM)); lamp(K, x, 5.8, 4.8, WARM, 2.4, 13); }
  K.geo('glow', colored(boxAt([-2.8, 6.4, 2.3], [2.8, 6.46, 2.6]), LC.amber));
  K.geo('ceiling', colored(worldUV(face([-1.8, 4, 9.4], [1.8, 4, 9.4], [1.8, 4, 15.2], [-1.8, 4, 15.2], [0, -1, 0]), 3), CEIL));
  // Recessed ceiling panels between the corridor's chamfered bulkheads.
  const arch = [9.56, 12.02, 15.04];
  for (const z of arch) {
    K.geo('metal', colored(boxAt([-1.28, 3.78, z - 0.1], [1.28, 4, z + 0.1]), GRAPHITE));
    for (const s of [-1, 1]) {
      K.geo('metal', colored(new THREE.BoxGeometry(1.0, 0.16, 0.2).rotateZ(-s * Math.PI / 4).translate(s * 1.53, 3.53, z), GRAPHITE));
      K.geo('glow', colored(new THREE.BoxGeometry(0.61, 0.018, 0.08).rotateZ(-s * Math.PI / 4).translate(s * 1.455, 3.455, z), LC.blue));
    }
  }
  for (let i = 1; i < arch.length; i++) {
    const z0 = arch[i - 1] + 0.13, z1 = arch[i] - 0.13;
    K.geo('metal', colored(boxAt([-0.47, 3.92, z0], [0.47, 4, z1]), GRAPHITE));
    K.geo('glow', colored(boxAt([-0.4, 3.905, z0 + 0.08], [0.4, 3.92, z1 - 0.08]), 0xffe6bf));
  }
  for (const s of [-1, 1]) {
    const accent = K.team ? 0xfa8868 : 0x69bee9;
    K.geo('glow', colored(boxAt([s * 1.75 - 0.01, 0.13, 9.4], [s * 1.75 + 0.01, 0.17, 15.2]), accent));
    for (const [x, w, col] of [[1.24, 0.16, 0x6a594a], [1.08, 0.035, 0xdab481]]) {
      const strip = new THREE.PlaneGeometry(w, 6, 1, 12).rotateX(-Math.PI / 2).translate(s * x, 0.01, 12.3);
      K.geo('floor', colored(worldUV(strip, 3), col));
    }
  }
  lamp(K, 0, 3.5, 12.3, WARM, 1.3, 6);
  label(K, LABEL.atrium, 2.4, 0.66, 0, 3.45, 9.0 - 0.01, 0, -1);
  label(K, LABEL.deck, 1.8, 0.45, -1.76, 2.7, 12.3, 1, 0);
}

function promenades(K) {
  for (const sx of [1, -1]) {
    // inner wall with three doors, the hull with windows, a bulkhead across at z 15.2
    const [ix0, ix1] = sx > 0 ? [16, 16.4] : [-16.4, -16];
    wall(K, ix0, 0, ix1, 15.6, sx > 0 ? 6.5 : 6.5, [[3, 5.2], [11.2, 13.4]]);
    windowWall(K, sx > 0 ? 22 : -22.6, 0, sx > 0 ? 22.6 : -22, 24.6, 4.4);
    windowWall(K, sx > 0 ? 16.4 : -22, 24, sx > 0 ? 22 : -16.4, 24.6, 4.4);
    wall(K, sx > 0 ? 16.4 : -22, 15.2, sx > 0 ? 22 : -16.4, 15.6, 4.4, [sx > 0 ? [18.0, 20.4] : [-20.4, -18.0]]);
    K.solid([sx > 0 ? 16.4 : -22.6, 4.0, 0], [sx > 0 ? 22.6 : -16.4, 4.4, 24.6], 'roof');
    if (K.view) {
      const [x0, x1] = sx > 0 ? [16.4, 22] : [-22, -16.4];
      K.geo('ceiling', colored(worldUV(face([x0, 4, 0], [x1, 4, 0], [x1, 4, 24.6], [x0, 4, 24.6], [0, -1, 0]), 3), CEIL));
      for (const z of [2.5, 9.5, 19.5]) { K.geo('glow', colored(boxAt([sx * 17.0 - 0.15, 3.94, z - 1.5], [sx * 17.0 + 0.15, 3.98, z + 1.5]), WARM)); lamp(K, sx * 18, 3.5, z, WARM, 1.7, 9); }
      for (const [z, k] of [[6.9, sx > 0 ? 1 : 3], [9.6, sx > 0 ? 8 : 11]]) lcarsPanel(K, sx * 15.99, 2.05, z, 1.15, 0.42, -sx, 0, k);
      label(K, LABEL.prom, 2.4, 0.66, sx * 16.42, 3.5, 8.0, sx, 0);
    }
  }
  // east (north half): Ten Forward lounge along the windows, a plant, a telescope near the bow
  bench(K, 20.8, 2.6, 21.9, 5.6);
  K.disc(19.55, 4.1, 0.52, 0.62, 'low');
  chair(K, 18.55, 3.55, Math.PI / 2, 0x6a3a36);
  chair(K, 18.55, 4.65, Math.PI / 2, 0x6a3a36);
  bench(K, 20.7, 6.0, 21.7, 8.8);
  pot(K, 17.0, 1.4);
  // telescope (starship.py telescope()): tripod legs in short pieces, the post, the tube
  for (let k = 0; k < 3; k++) {
    const a = k * 2 * Math.PI / 3 + 0.5, fx = Math.cos(a) * 0.32, fz = Math.sin(a) * 0.32;
    for (let i = 0; i < 3; i++) {
      const u0 = i / 3, u1 = (i + 1) / 3, xa = 21.0 + fx * u0, xb = 21.0 + fx * u1, za = 21.6 + fz * u0, zb = 21.6 + fz * u1;
      K.solid([Math.min(xa, xb) - 0.025, 0.9 * (1 - u1), Math.min(za, zb) - 0.025], [Math.max(xa, xb) + 0.025, 0.9 * (1 - u0), Math.max(za, zb) + 0.025], 'can');
    }
  }
  K.solid([20.94, 0.9, 21.54], [21.06, 1.18, 21.66], 'can');
  K.solid([20.75, 1.18, 21.48], [21.55, 1.42, 21.72], 'can');
  K.solid([18.4, 0, -0.7], [19.8, 1.1, 0.7], 'low');
  // west (north half): cargo cases and a bench
  crates(K, -21.7, 8.4, -20.4, 10.4, 1.35);
  bench(K, -21.7, 18.4, -20.7, 21.0);
  pot(K, -17.0, 22.8, 1.0);
  if (!K.view) return;
  // Ten Forward: low table, a floor lamp and the lounge menu board on the inner wall
  K.geo('wall', colored(at(new THREE.CylinderGeometry(0.52, 0.52, 0.06, 24), 19.55, 0.59, 4.1), 0xe2d2b4));
  K.geo('metal', colored(at(new THREE.CylinderGeometry(0.07, 0.22, 0.56, 12), 19.55, 0.28, 4.1), 0x3a2f24));
  K.geo('paint', colored(at(new THREE.CylinderGeometry(0.045, 0.04, 0.08, 12), 19.4, 0.66, 3.95), 0xf4f0e8));
  K.geo('paint', colored(at(new THREE.CylinderGeometry(0.045, 0.04, 0.08, 12), 19.7, 0.66, 4.25), 0xf4f0e8));
  K.geo('metal', colored(at(new THREE.CylinderGeometry(0.05, 0.05, 1.35, 10), 19.05, 0.675, 5.85), 0x8a7659));
  K.geo('metal', colored(at(new THREE.CylinderGeometry(0.24, 0.03, 0.34, 16), 19.05, 1.5, 5.85), 0xcbb895));
  K.geo('glow', colored(at(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 16), 19.05, 1.33, 5.85), WARM));
  lamp(K, 19.05, 1.45, 5.85, WARM, 1.3, 5);
  lcarsPanel(K, 16.42, 2.72, 6.2, 2.3, 0.5, 1, 0, 10);
  label(K, LABEL.tenforward, 2.7, 0.4, 16.42, 3.3, 6.2, 1, 0);
  K.box([18.4, 0, -0.7], [19.8, 1.1, 0.7], 'wall', HULL_LIGHT, { solid: false });
  K.geo('glow', colored(boxAt([18.35, 0.9, -0.5], [18.4, 0.96, 0.5]), CORE));
  // telescope on a tripod, aimed out of the window
  if (!K.model('ship_telescope', 21.0, 0, 21.6, { base: ['metal', 0x2c241c], tube: ['paint', 0xe8dcbe], frame: ['metal', 0xb09a78], lens: ['glass', 0x5ab8ff] })) {
    K.geo('metal', colored(at(new THREE.CylinderGeometry(0.3, 0.36, 0.1, 12), 21.0, 0.05, 21.6), 0x2c241c));
    K.geo('metal', colored(at(new THREE.CylinderGeometry(0.05, 0.07, 1.1, 8), 21.0, 0.6, 21.6), 0x6a5844));
    K.geo('paint', colored(new THREE.CylinderGeometry(0.09, 0.13, 0.9, 12).rotateZ(Math.PI / 2 - 0.35).translate(21.15, 1.3, 21.6), 0xe8dcbe));
    K.geo('glass', colored(new THREE.CircleGeometry(0.12, 12).rotateY(Math.PI / 2).rotateZ(0.35).translate(21.58, 1.46, 21.6), 0x5ab8ff));
  }
  label(K, LABEL.nowater, 0.5, 0.17, 17.0, 0.4, 1.06, 0, -1);
}

function layout(K) {
  for (const s of [1, -1]) {
    K.s = s;
    bridge(K); mess(K); teleportBay(K); atrium(K); promenades(K);
  }
  K.s = 1;
  // reactor core in the middle of the atrium, under the skylight
  K.disc(0, 0, 2.0, 6.5);              // the glass column (r 1.95) with its ribs
  K.disc(0, 0, 2.45, 0.55);             // the base ring
  if (K.view) {
    if (!K.model('ship_core', 0, 0, 0, { base: ['metal', 0x3d4658], dark: ['metal', 0x14100c], frame: ['metal', 0x8a7659], pipe: ['metal', 0x8a6a3a], glow: ['glow', LC.orange], trim: ['glow', CORE] })) {
      K.geo('metal', colored(at(new THREE.CylinderGeometry(2.3, 2.5, 0.55, 32), 0, 0.275, 0), 0x2c241c));
      K.geo('metal', colored(at(new THREE.CylinderGeometry(2.3, 2.1, 0.5, 32), 0, 6.25, 0), 0x2c241c));
      for (const y of [1.6, 3.3, 5.0]) K.geo('metal', colored(new THREE.TorusGeometry(1.97, 0.07, 6, 40).rotateX(Math.PI / 2).translate(0, y, 0), 0x8a7659));
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; K.geo('metal', colored(at(new THREE.BoxGeometry(0.12, 5.5, 0.12), Math.cos(a) * 1.97, 3.3, Math.sin(a) * 1.97), 0x8a7659)); }
    }
    K.geo('glass', colored(at(new THREE.CylinderGeometry(1.95, 1.95, 5.5, 32, 1, true), 0, 3.3, 0), 0x9ad8ff));
    // Thin cyan inner edge and a segmented amber safety band, facing up toward the deck.
    K.geo('glow', colored(new THREE.RingGeometry(2.55, 2.63, 64).rotateX(-Math.PI / 2).translate(0, 0.013, 0), darken(CORE, 0.45)));
    for (let i = 0; i < 32; i++) {
      const arc = new THREE.RingGeometry(2.91, 3.08, 3, 1, i * Math.PI / 16 + 0.024, 0.148);
      K.geo('glow', colored(arc.rotateX(-Math.PI / 2).translate(0, 0.013, 0), i % 4 ? 0xa2652e : LC.amber));
    }
    for (const y of [0.75, 1.55, 2.35, 3.15, 3.95, 4.75, 5.55]) K.geo('glow', colored(new THREE.TorusGeometry(1.98, 0.028, 5, 40).rotateX(Math.PI / 2).translate(0, y, 0), y === 0.75 || y === 5.55 ? LC.orange : CORE));
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      K.geo('metal', colored(at(new THREE.BoxGeometry(0.34, 0.16, 0.34), Math.cos(a) * 2.25, 0.62, Math.sin(a) * 2.25), 0x8a7659));
      K.geo('glow', colored(at(new THREE.BoxGeometry(0.26, 0.02, 0.26), Math.cos(a) * 2.25, 0.71, Math.sin(a) * 2.25), LC.orange));
    }
    lamp(K, 0, 3.2, 2.6, CORE, 2.2, 14); lamp(K, 0, 3.2, -2.6, CORE, 2.2, 14);
    label(K, LABEL.core, 1.6, 0.44, 0, 0.32, 2.51, 0, 1);
    label(K, LABEL.core, 1.6, 0.44, 0, 0.32, -2.51, 0, -1);
  }
}

// ------------------------------------------------------------------ arena
export function createStarship() {
  const occ = new Occluders();
  occ.bounds = { minX: -HX, maxX: HX, minZ: -HZ, maxZ: HZ };
  const K = new Kit(occ, false);
  layout(K);
  const spawns = [];
  const V = (x, z) => new THREE.Vector3(x, 0, z);
  for (const [x, z] of [[0, 16.6], [-5.6, 17.6], [5.6, 17.6], [-5.0, 21.8], [5.0, 21.8], [-11.6, 17.2], [11.6, 17.2], [-12.4, 21.4], [12.2, 19.6]]) {
    spawns.push({ team: 0, pos: V(x, z), yaw: 0 });
    spawns.push({ team: 1, pos: V(-x, -z), yaw: Math.PI });
  }
  spawns.forEach((s, i) => { s.index = i; });
  return { occluders: occ, shapes: [], spawns, field: { halfX: HX, halfZ: HZ, wallH: 6.9 }, kit: 'pulse' };
}

// ------------------------------------------------------------------ view
const MATS = new WeakMap();
function starshipMaterials() {
  if (MATS.has(starshipMaterials)) return MATS.get(starshipMaterials);
  const T = textures();
  const std = (o) => bakedMaterial(new THREE.MeshStandardMaterial(o));
  const add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false };
  const m = {
    floor: std({ map: T.floor, vertexColors: true, roughness: 0.85, metalness: 0.02 }),
    wall: std({ map: T.wall, vertexColors: true, roughness: 0.6, metalness: 0.04 }),
    ceiling: std({ map: T.wall, vertexColors: true, roughness: 0.75 }),
    metal: std({ vertexColors: true, roughness: 0.45, metalness: 0.3 }),
    fabric: std({ vertexColors: true, roughness: 0.9 }),
    crate: std({ map: T.crate, vertexColors: true, roughness: 0.6, metalness: 0.1 }),
    locker: std({ map: T.locker, vertexColors: true, roughness: 0.5, metalness: 0.2 }),
    leaf: std({ vertexColors: true, roughness: 0.8 }),
    paint: std({ vertexColors: true, roughness: 0.3 }),
    label: std({ map: T.labels, vertexColors: true, roughness: 0.6, transparent: true, alphaTest: 0.3 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    screen: new THREE.MeshBasicMaterial({ map: T.screens, vertexColors: true, toneMapped: false }),
    lcars: new THREE.MeshBasicMaterial({ map: T.lcars, vertexColors: true, toneMapped: false }),
    viewscreen: new THREE.MeshBasicMaterial({ map: T.viewscreen, vertexColors: true, side: THREE.DoubleSide, toneMapped: false }),
    bowTrim: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false }),
    glass: new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.14, roughness: 0.05, metalness: 0.5, depthWrite: false, side: THREE.DoubleSide }),
    door: new THREE.MeshStandardMaterial({ map: T.door, roughness: 0.45, metalness: 0.25 }),
    doorLight: new THREE.MeshBasicMaterial({ toneMapped: false }),
    sky: new THREE.MeshBasicMaterial({ map: T.space, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false }),
    planet: new THREE.MeshBasicMaterial({ map: T.planet, fog: false, toneMapped: false }),
    atmo: new THREE.MeshBasicMaterial({ color: 0x6ab8ff, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }),
    moon: new THREE.MeshBasicMaterial({ map: T.moon, fog: false, toneMapped: false }),
    stars: new THREE.PointsMaterial({ map: T.dot, size: 1.6, color: 0xeef4ff, ...add, fog: false, sizeAttenuation: true }),
    core: new THREE.MeshBasicMaterial({ map: T.energy, color: CORE, ...add, side: THREE.DoubleSide }),
    coreSolid: new THREE.MeshBasicMaterial({ color: CORE, toneMapped: false, transparent: true, opacity: 0.85 }),
    holo: new THREE.MeshBasicMaterial({ color: CORE, wireframe: true, ...add, opacity: 0.55 }),
    spark: new THREE.PointsMaterial({ map: T.dot, size: 0.16, color: 0xbfefff, ...add }),
    steam: new THREE.PointsMaterial({ map: T.dot, size: 0.12, color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false }),
    whale: new THREE.MeshBasicMaterial({ color: 0x3a6a9a, transparent: true, opacity: 0.85, fog: false }),
    whaleGlow: new THREE.MeshBasicMaterial({ color: 0x8af0ff, ...add, fog: false }),
  };
  MATS.set(starshipMaterials, m);
  return m;
}

export function buildStarshipView(arena) {
  const M = starshipMaterials();
  const group = new THREE.Group();
  group.name = 'arena';
  const scratch = new Occluders();
  const K = new Kit(scratch, true);
  Object.assign(K, { lamps: [], doorLooks: [], doorLights: [], holos: [], steam: [], pads: [] });
  layout(K);
  ground(K.b);
  const ao = boxAO(scratch.boxes, { floorK: 0.45, roofK: 0.0 });
  buildBuckets(group, K.b, M, { lamps: K.lamps, boxes: scratch.boxes, ao }, {
    cast: { floor: false, label: false, ceiling: false, glass: false, screen: false, lcars: false, viewscreen: false, bowTrim: false }, unlit: ['glow', 'screen', 'glass', 'lcars', 'viewscreen', 'bowTrim'], order: { glass: 2 },
  });

  // sliding doors: two panels each (one instanced mesh) and a status light on both faces
  const D = K.doorLooks;
  const panels = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), M.door, D.length * 2);
  panels.frustumCulled = false; panels.castShadow = false; panels.receiveShadow = true;
  group.add(panels);
  const lights = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.08, 0.03), M.doorLight, K.doorLights.length);
  lights.frustumCulled = false;
  const tmp = new THREE.Object3D(), col = new THREE.Color();
  K.doorLights.forEach((p, i) => {
    tmp.position.copy(p);
    tmp.rotation.set(0, D[Math.floor(i / 2)].alongX ? 0 : Math.PI / 2, 0);
    tmp.updateMatrix(); lights.setMatrixAt(i, tmp.matrix); lights.setColorAt(i, col.setHex(0xff4030));
  });
  group.add(lights);
  const openK = new Float32Array(D.length);
  const lightOf = D.map((d) => {   // the two status lights of each door (nearest pair)
    const c = new THREE.Vector3((d.min[0] + d.max[0]) / 2, DOOR_H + 0.3, (d.min[2] + d.max[2]) / 2);
    return K.doorLights.map((p, i) => [p.distanceToSquared(c), i]).sort((a, b) => a[0] - b[0]).slice(0, 2).map(([, i]) => i);
  });
  const placeDoors = () => {
    D.forEach((d, i) => {
      const k = openK[i], [x0, , z0] = d.min, [x1, , z1] = d.max;
      const w = d.alongX ? x1 - x0 : z1 - z0, half = w / 2, slide = half * 0.96 * k;
      for (const side of [-1, 1]) {
        const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, off = side * (half / 2 + slide);
        tmp.position.set(d.alongX ? cx + off : cx, DOOR_H / 2, d.alongX ? cz : cz + off);
        tmp.rotation.set(0, d.alongX ? 0 : Math.PI / 2, 0);
        tmp.scale.set(half + 0.06, DOOR_H - 0.02, 0.14);   // the outer edges reach 3 cm into the frame (no seam)
        tmp.updateMatrix();
        panels.setMatrixAt(i * 2 + (side > 0 ? 1 : 0), tmp.matrix);
      }
    });
    panels.instanceMatrix.needsUpdate = true;
  };
  placeDoors();

  // space: dome, planet with atmosphere and moon ahead of the bow, star field drifting past
  const sky = skyDome(M.sky);
  const planet = new THREE.Mesh(new THREE.SphereGeometry(52, 48, 24), M.planet);
  planet.position.set(40, -30, 150);
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(55, 48, 24), M.atmo);
  planet.add(atmo);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(9, 24, 12), M.moon);
  moon.position.set(-60, 30, -150);
  sky.add(planet, moon);
  group.add(sky);
  const starPos = [], rnd = lcg(91);
  for (let i = 0; i < 900; i++) {
    const a = rnd() * Math.PI * 2, r = 40 + rnd() * 80, y = (rnd() - 0.5) * 160;
    starPos.push(Math.cos(a) * r, y, (rnd() - 0.5) * 300);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(sg, M.stars);
  stars.frustumCulled = false; stars.renderOrder = -1;
  group.add(stars);

  // reactor core: energy column turning inside the glass
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 5.5, 24, 1, true), M.core);
  core.position.set(0, 3.3, 0); core.renderOrder = 3;
  const core2 = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 5.5, 16, 1, true), M.core);
  core2.position.copy(core.position); core2.renderOrder = 3;
  // TNG warp core: counter-rotating containment rings and a pulsing collar at the base
  const coreSpin = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.045, 6, 36), M.coreSolid);
    m.rotation.x = Math.PI / 2; m.position.y = 0.95 + i * 0.92; m.renderOrder = 4;
    coreSpin.add(m);
  }
  const corePulse = new THREE.Mesh(new THREE.TorusGeometry(2.16, 0.06, 8, 48), M.coreSolid);
  corePulse.rotation.x = Math.PI / 2; corePulse.position.y = 0.66; corePulse.renderOrder = 4;
  group.add(core, core2, coreSpin, corePulse);
  // holograms over the holo tables
  const holos = K.holos.map((p) => { const h = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), M.holo); h.name = 'holo'; h.position.copy(p); h.renderOrder = 3; group.add(h); return h; });
  // tea steam
  const steamN = 24, stG = new THREE.BufferGeometry(), stP = new Float32Array(K.steam.length * steamN * 3);
  stG.setAttribute('position', new THREE.BufferAttribute(stP, 3));
  const steam = new THREE.Points(stG, M.steam); steam.frustumCulled = false; group.add(steam);
  // teleport sparkles (when the player stands on a pad)
  const spN = 160, spG = new THREE.BufferGeometry(), spP = new Float32Array(spN * 3);
  spG.setAttribute('position', new THREE.BufferAttribute(spP, 3));
  const sparks = new THREE.Points(spG, M.spark); sparks.frustumCulled = false; sparks.visible = false; sparks.renderOrder = 4; group.add(sparks);
  let sparkT = 0;
  // the visitor outside
  const whale = buildWhale(M);
  group.add(whale);

  const update = (dt, t, camera, sim) => {
    // doors follow the sim (fall back to the camera when there is no sim)
    const doors = sim?.occ?.doors;
    if (doors && doors.length === D.length) {
      let moved = false;
      for (let i = 0; i < D.length; i++) {
        const target = doors[i].open ? 1 : 0;
        if (openK[i] !== target) {
          openK[i] = target > openK[i] ? Math.min(1, openK[i] + dt * 5) : Math.max(0, openK[i] - dt * 3.2);
          moved = true;
          for (const li of lightOf[i]) lights.setColorAt(li, col.setHex(doors[i].open ? 0x40ff70 : 0xff4030));
        }
      }
      if (moved) { placeDoors(); lights.instanceColor.needsUpdate = true; }
    }
    // stars drift aft
    stars.position.z = 150 - ((t * 6) % 300);
    planet.rotation.y = t * 0.01;
    core.rotation.y = t * 0.8; core2.rotation.y = -t * 1.3;
    coreSpin.rotation.y = -t * 0.45;
    coreSpin.children.forEach((m, i) => m.scale.setScalar(1 + 0.035 * Math.sin(t * 2.1 + i * 1.3)));
    corePulse.scale.setScalar(1 + 0.035 * Math.sin(t * 1.6));
    M.coreSolid.opacity = 0.65 + 0.25 * Math.sin(t * 2.4);
    if (M.core.map) M.core.map.offset.y = -t * 0.35;
    M.core.opacity = 0.75 + 0.15 * Math.sin(t * 3.1);
    holos.forEach((h, i) => { h.rotation.set(t * 0.3, t * 0.5 + i, 0); h.scale.setScalar(1 + 0.04 * Math.sin(t * 2 + i)); });
    // steam: little puffs rising and fading (re-seeded by phase)
    K.steam.forEach((c, j) => {
      for (let i = 0; i < steamN; i++) {
        const ph = ((t * 0.35 + i / steamN) % 1), o = (j * steamN + i) * 3;
        stP[o] = c.x + Math.sin(i * 7.1 + t * 1.3) * 0.03 * (1 + ph * 2);
        stP[o + 1] = c.y + ph * 0.45;
        stP[o + 2] = c.z + Math.cos(i * 5.3 + t) * 0.03 * (1 + ph * 2);
      }
    });
    stG.attributes.position.needsUpdate = true;
    // teleport pad
    let on = null;
    if (camera) for (const p of K.pads) if (Math.hypot(camera.position.x - p.x, camera.position.z - p.z) < 2.0 && camera.position.y < 2.6) on = p;
    sparkT = on ? Math.min(1, sparkT + dt * 2) : Math.max(0, sparkT - dt * 1.5);
    sparks.visible = sparkT > 0.01;
    if (sparks.visible) {
      const c = on || K.pads[0];
      const cx = on ? camera.position.x : c.x, cz = on ? camera.position.z : c.z;
      for (let i = 0; i < spN; i++) {
        const a = i * 2.39996 + t * 2.2, r = 0.45 + 0.08 * Math.sin(i + t * 5), ph = (i / spN + t * 0.6) % 1;
        spP[i * 3] = cx + Math.cos(a) * r; spP[i * 3 + 1] = ph * 2.2; spP[i * 3 + 2] = cz + Math.sin(a) * r;
      }
      spG.attributes.position.needsUpdate = true;
      M.spark.opacity = sparkT;
    }
    // something big drifts past the windows every two minutes, one side after the other
    const cyc = 120, u = (t % cyc) / cyc, lap = Math.floor(t / cyc) % 2 ? -1 : 1;
    whale.visible = u < 0.6;
    if (whale.visible) {
      const k = u / 0.6;
      whale.position.set(lap * 46, 6 + Math.sin(k * 5) * 2.5, lap * (-90 + k * 180));
      whale.rotation.set(0, lap > 0 ? 0 : Math.PI, Math.sin(t * 0.7) * 0.08);
      whale.userData.tail.rotation.x = Math.sin(t * 1.6) * 0.35;
      for (const f of whale.userData.fins) f.rotation.z = f.userData.base + Math.sin(t * 1.2 + f.userData.ph) * 0.25;
    }
  };
  const env = {
    background: 0x020308, fog: { color: 0x0a1020, near: 60, far: 220 }, exposure: 1.22,
    hemi: { sky: 0xfbead4, ground: 0x766c71, intensity: 1.22 },
    sun: { color: 0xf4f8ff, intensity: 1.4, dir: KEY_DIR, dist: 50, box: [-26, 26, 28, -28], near: 10, far: 100, bias: -0.0005, normalBias: 0.04, needsShadow: true, key: true },
    fill: { color: 0xffc98a, intensity: 0.38, pos: [0, 5, 0] },
    lamps: [
      { pos: new THREE.Vector3(0, 3.2, 3.0), color: CORE, intensity: 14, dist: 12 },
      { pos: new THREE.Vector3(0, 3.2, -3.0), color: CORE, intensity: 14, dist: 12 },
      { pos: new THREE.Vector3(0, 4.4, 12.4), color: WARM, intensity: 9, dist: 10 },
    ],
    decalAmbient: 0.9,
  };
  update(0, 0);   // the whale starts out in space, not in the middle of the ship
  group.userData = { lampSpots: [], sky, field: arena.field, sunDir: KEY_DIR, env, paintable: [M.floor], update, weapons: 'pulse' };
  return group;
}

function buildWhale(M) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(4, 24, 16).scale(1, 0.75, 3.2), M.whale);
  g.add(body);
  for (let i = 0; i < 14; i++) {   // glowing dots along the flanks
    const z = -9 + i * 1.3, s = i % 2 ? 1 : -1;
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), M.whaleGlow);
    d.position.set(s * 3.4 * Math.sqrt(Math.max(0.05, 1 - (z / 12.8) ** 2)), 0.6, z);
    g.add(d);
  }
  const tail = new THREE.Group();
  tail.position.set(0, 0, 12);
  const fluke = new THREE.Mesh(new THREE.ConeGeometry(3.2, 3.5, 4).rotateX(Math.PI / 2).scale(1.6, 0.18, 1), M.whale);
  fluke.position.z = 1.8;
  tail.add(fluke);
  g.add(tail);
  const fins = [-1, 1].map((s) => {
    const f = new THREE.Mesh(new THREE.ConeGeometry(1.4, 5, 4).scale(0.3, 1, 1), M.whale);
    f.position.set(s * 4.2, -1, -3); f.userData = { base: s * 1.2, ph: s }; g.add(f); return f;
  });
  g.userData = { tail, fins };
  g.scale.setScalar(1.6);
  return g;
}

// Deck plates: carpet on the bridges, plates elsewhere, a pattern round the core.
function ground(B) {
  const g = new THREE.PlaneGeometry(46, 50, 92, 100).rotateX(-Math.PI / 2);
  worldUV(g, 3);
  B.push('floor', colored(g, (c, x, y, z) => {
    const ax = Math.abs(x), az = Math.abs(z), r = Math.hypot(x, z);
    let h = 0x2b3038;
    if (az > 15.4 && ax < 16) {                                              // bridges: TNG carpet, command circle and ring
      const rc = Math.hypot(x, az - 19.6);
      h = rc < 3.9 ? (z > 0 ? 0x182238 : 0x341b1a) : rc < 4.05 ? 0x6a5642 : 0x111823;
      if (rc > 5.6 && rc < 5.7) h = 0x735a26;
    }
    else if (ax > 16.2) h = 0x24282f;                                        // promenade carpet
    else if (r < 4.5) h = r < 2.9 ? 0x231d15 : r < 3.15 ? 0x6a4a18 : 0x1c1d20; // round the core
    else if (az > 9.2 && ax < 1.8) h = 0x111722;                             // corridor
    c.setHex(h);
  }));
}

// ------------------------------------------------------------------ textures
function textures() {
  const T = {};
  const blob = (g, x, y, r, col) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
  const bar = (g, x, y, w, h, col, r = h / 2) => {
    g.fillStyle = col; g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, h, Math.min(r, h / 2)); else g.rect(x, y, w, h);
    g.fill();
  };
  const text = (g, s, x, y, size, col = '#ffedc8', align = 'left') => {
    g.fillStyle = col; g.font = `bold ${size}px Arial, sans-serif`; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y);
  };
  T.floor = canvasTexture(512, 512, (g, w, h) => {
    const rnd = lcg(3);
    g.fillStyle = '#d5d9dd'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) { g.fillStyle = y % 8 ? 'rgba(150,158,168,0.16)' : 'rgba(245,248,250,0.22)'; g.fillRect(0, y, w, 2); }
    for (let x = 0; x < w; x += 4) { g.fillStyle = 'rgba(120,130,142,0.1)'; g.fillRect(x, 0, 2, h); }
    for (let i = 0; i < 200; i++) { g.fillStyle = `rgba(80,90,104,${0.03 + rnd() * 0.05})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2); }
  });
  T.wall = canvasTexture(512, 512, (g, w, h) => {
    const rnd = lcg(5);
    g.fillStyle = '#c3c8cc'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) {
      const x = c * 256, y = r * 256;
      g.fillStyle = '#d4d8dc'; g.fillRect(x + 6, y + 8, 244, 240);
      // angled top edge, TNG wall panel
      g.strokeStyle = 'rgba(52,62,72,0.5)'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(x + 10, y + 46); g.lineTo(x + 246, y + 22); g.stroke();
      g.strokeStyle = 'rgba(246,249,251,0.5)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(x + 10, y + 50); g.lineTo(x + 246, y + 26); g.stroke();
      g.fillStyle = 'rgba(52,62,72,0.2)'; g.fillRect(x + 26, y + 78, 108, 8);
      g.fillStyle = 'rgba(52,62,72,0.12)'; g.fillRect(x + 26, y + 96, 70, 5);
      g.strokeStyle = 'rgba(52,62,72,0.35)'; g.lineWidth = 2; g.strokeRect(x + 8, y + 10, 240, 236);
      g.fillStyle = 'rgba(45,55,65,0.18)'; g.fillRect(x + 6, y + 246, 244, 4);
      g.fillStyle = `rgba(250,252,255,${0.04 + rnd() * 0.04})`; g.fillRect(x + 14, y + 120, 228, 100);
    }
  });
  T.door = canvasTexture(256, 512, (g, w, h) => {
    g.fillStyle = '#78828b'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) { g.fillStyle = x % 64 ? 'rgba(235,240,245,0.07)' : 'rgba(28,36,44,0.1)'; g.fillRect(x, 0, 16, h); }
    g.fillStyle = 'rgba(20,26,32,0.7)'; g.fillRect(w / 2 - 2, 0, 4, h);
    g.fillStyle = '#141a20'; g.fillRect(0, h * 0.42, w, 46);
    bar(g, 12, h * 0.42 + 8, w - 24, 12, '#ff9c00');
    bar(g, 12, h * 0.42 + 24, 74, 10, '#99ccff');
    bar(g, 96, h * 0.42 + 24, 52, 10, '#cc6699');
    bar(g, 158, h * 0.42 + 24, w - 170, 10, '#ffe9c4');
    text(g, '47', w - 18, h * 0.42 + 14, 14, '#ffe9c4', 'right');
    g.strokeStyle = 'rgba(18,24,30,0.8)'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8);
    g.fillStyle = 'rgba(20,26,32,0.28)'; g.fillRect(w * 0.24, h * 0.08, w * 0.52, h * 0.2);
    // inset brushed panels either side of the seam
    for (const x of [16, w / 2 + 12]) { g.fillStyle = 'rgba(160,170,180,0.2)'; g.fillRect(x, h * 0.1, w / 2 - 28, h * 0.26); g.strokeStyle = 'rgba(40,50,60,0.6)'; g.lineWidth = 2; g.strokeRect(x, h * 0.1, w / 2 - 28, h * 0.26); }
  }, { repeat: false });
  T.crate = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#8a7c62'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,244,220,0.1)'; g.fillRect(10, 10, w - 20, 70);
    g.strokeStyle = 'rgba(40,32,22,0.6)'; g.lineWidth = 10; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#2a2218'; g.fillRect(34, 34, 92, 26);
    bar(g, 38, 40, 62, 6, '#ff9c00');
    bar(g, 38, 50, 40, 5, '#99ccff');
    g.fillStyle = 'rgba(40,32,22,0.45)'; g.fillRect(34, 74, 120, 8); g.fillRect(34, 90, 80, 5);
  });
  T.locker = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#7d868f'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 64) {
      g.fillStyle = '#919aa2'; g.fillRect(x + 3, 3, 58, h - 6);
      g.strokeStyle = 'rgba(24,32,40,0.65)'; g.lineWidth = 3; g.strokeRect(x + 2, 2, 60, h - 4);
      g.fillStyle = 'rgba(24,32,40,0.5)'; for (let y = 20; y < 58; y += 8) g.fillRect(x + 14, y, 36, 3);
      bar(g, x + 14, 74, 36, 8, '#ff9c00');
      bar(g, x + 14, 88, 22, 6, '#99ccff');
      g.fillStyle = 'rgba(18,24,30,0.75)'; g.fillRect(x + 48, h / 2, 6, 24);
    }
  });
  T.screens = canvasTexture(1024, 512, (g) => {
    const rnd = lcg(21);
    const cellRect = (k) => [(k % 4) * 256, Math.floor(k / 4) * 256];
    for (let k = 0; k < 8; k++) {
      const [x, y] = cellRect(k);
      g.fillStyle = '#05070c'; g.fillRect(x, y, 256, 256);
      g.fillStyle = '#06080e'; g.fillRect(x + 8, y + 8, 240, 240);
      if (k === 5) {   // Ten Forward menu board
        bar(g, x + 12, y + 12, 232, 26, '#ff9c00');
        text(g, 'TEN FORWARD', x + 22, y + 26, 18, '#1a1006');
        g.font = 'bold 20px Arial, sans-serif';
        [['SOUP OF THE DAY', '#ffe9c4'], ['NOODLES', '#99ccff'], ['TEA, HOT', '#ffcc66'], ['BORETH', '#cc6699']].forEach(([s, c], i) => text(g, s, x + 20, y + 72 + i * 38, 20, c));
        bar(g, x + 20, y + 230, 216, 8, '#99ccff');
        continue;
      }
      bar(g, x + 10, y + 10, 150, 20, k % 2 ? '#99ccff' : '#ff9c00');
      bar(g, x + 166, y + 10, 80, 20, k % 3 ? '#cc6699' : '#ffcc66');
      for (let i = 0; i < 7; i++) bar(g, x + 12, y + 44 + i * 22, 40 + rnd() * 130, 11, i % 3 === 0 ? '#ffcc66' : i % 3 === 1 ? '#99ccff' : '#ffe9c4');
      g.beginPath(); g.strokeStyle = 'rgba(255,156,0,0.9)'; g.lineWidth = 3;
      for (let i = 0; i <= 18; i++) { const px = x + 14 + i * 12.6, py = y + 188 - rnd() * 54; i ? g.lineTo(px, py) : g.moveTo(px, py); }
      g.stroke();
      g.strokeStyle = 'rgba(153,204,255,0.8)'; g.beginPath(); g.arc(x + 196, y + 74, 28, 0.6, 5.2); g.lineWidth = 7; g.stroke();
      text(g, String(11 + k * 7), x + 244, y + 232, 18, '#ffe9c4', 'right');
    }
  }, { repeat: false });
  // 4x4 LCARS status atlas (cells 256x128): black panels with orange/blue/magenta elbows and labels
  T.lcars = canvasTexture(1024, 512, (g) => {
    const panel = (k, draw) => {
      const x = (k % 4) * 256, y = Math.floor(k / 4) * 128;
      g.save(); g.beginPath(); g.rect(x, y, 256, 128); g.clip();
      g.fillStyle = '#05070b'; g.fillRect(x, y, 256, 128);
      g.fillStyle = '#0b0f16'; g.fillRect(x + 4, y + 4, 248, 120);
      draw(x, y); g.restore();
    };
    const header = (x, y, l, r, col = '#ff9c00') => { bar(g, x + 8, y + 8, 116, 18, col); bar(g, x + 130, y + 8, 74, 18, '#cc6699'); bar(g, x + 210, y + 8, 38, 18, '#99ccff'); text(g, l, x + 16, y + 17, 11, '#140c04'); if (r) text(g, r, x + 244, y + 17, 11, '#cfe6ff', 'right'); };
    const rows = (x, y, n, colA = '#ffe9c4', colB = '#99ccff') => { for (let i = 0; i < n; i++) bar(g, x + 10, y + 36 + i * 13, 46 + ((i * 37) % 120), 7, i % 3 === 0 ? colA : i % 3 === 1 ? colB : '#cc6699'); };
    panel(0, (x, y) => { header(x, y, 'LCARS', '47'); rows(x, y, 6); bar(g, x + 210, y + 40, 36, 66, '#ffcc66'); text(g, 'NCC', x + 228, y + 104, 10, '#3a2408', 'center'); });
    panel(1, (x, y) => { header(x, y, 'OPS', '218'); bar(g, x + 10, y + 34, 18, 84, '#99ccff'); bar(g, x + 30, y + 34, 212, 10, '#ff9c00'); for (let i = 0; i < 5; i++) bar(g, x + 34, y + 54 + i * 14, 30 + i * 34, 8, i % 2 ? '#cc6699' : '#ffe9c4'); g.strokeStyle = '#ff9c00'; g.lineWidth = 2; g.strokeRect(x + 176, y + 88, 58, 26); text(g, 'OK', x + 205, y + 101, 12, '#ffcc66', 'center'); });
    panel(2, (x, y) => { header(x, y, 'SCIENCE', '07'); g.strokeStyle = '#99ccff'; g.lineWidth = 2; for (let i = 0; i <= 7; i++) { g.beginPath(); g.moveTo(x + 14, y + 40 + i * 11); g.lineTo(x + 240, y + 40 + i * 11); g.stroke(); } g.beginPath(); g.strokeStyle = '#ff9c00'; g.lineWidth = 3; for (let i = 0; i <= 24; i++) { const px = x + 16 + i * 9.4, py = y + 76 + Math.sin(i * 0.9) * 22; i ? g.lineTo(px, py) : g.moveTo(px, py); } g.stroke(); });
    panel(3, (x, y) => { header(x, y, 'WARP', '9.2'); for (let i = 0; i < 7; i++) bar(g, x + 18 + i * 32, y + 34, 20, 54 + (i * 13) % 26, i < 5 ? '#ffcc66' : '#cc6699'); bar(g, x + 10, y + 108, 236, 8, '#99ccff'); });
    panel(4, (x, y) => { header(x, y, 'ENGINEERING', '54'); g.strokeStyle = '#ff9c00'; g.lineWidth = 3; g.beginPath(); g.arc(x + 64, y + 76, 30, 0, 7); g.stroke(); g.beginPath(); g.arc(x + 64, y + 76, 16, 0, 7); g.stroke(); for (let i = 0; i < 5; i++) bar(g, x + 112, y + 36 + i * 16, 40 + ((i * 29) % 80), 9, i % 2 ? '#99ccff' : '#ffe9c4'); });
    panel(5, (x, y) => { header(x, y, 'CORE', '47'); bar(g, x + 116, y + 32, 24, 84, '#99ccff'); for (let i = 0; i < 9; i++) bar(g, x + 112, y + 34 + i * 9, 32, 4, '#eaffff'); bar(g, x + 12, y + 40, 92, 8, '#ff9c00'); bar(g, x + 12, y + 54, 74, 7, '#cc6699'); bar(g, x + 12, y + 68, 84, 7, '#ffe9c4'); bar(g, x + 12, y + 82, 52, 7, '#ffcc66'); });
    panel(6, (x, y) => { header(x, y, 'NAV', '318'); g.fillStyle = '#0a1830'; g.fillRect(x + 10, y + 32, 236, 88); const rnd = lcg(64); for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(180,220,255,${0.3 + rnd() * 0.6})`; g.fillRect(x + 12 + rnd() * 230, y + 34 + rnd() * 82, 2, 2); } g.strokeStyle = '#ff9c00'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 30, y + 100); g.lineTo(x + 210, y + 50); g.stroke(); g.strokeStyle = '#99ccff'; g.beginPath(); g.arc(x + 210, y + 50, 8, 0, 7); g.stroke(); });
    panel(7, (x, y) => { header(x, y, 'SECURITY', '3'); g.fillStyle = '#3a0a08'; g.fillRect(x + 10, y + 34, 236, 84); bar(g, x + 20, y + 44, 120, 22, '#cc4a32'); text(g, 'ALERT', x + 26, y + 55, 14, '#ffe9c4'); for (let i = 0; i < 4; i++) bar(g, x + 20, y + 76 + i * 10, 60 + i * 38, 7, '#ff9c00'); });
    panel(8, (x, y) => { header(x, y, 'MEDICAL', '12'); bar(g, x + 16, y + 40, 60, 60, '#99ccff'); bar(g, x + 32, y + 48, 28, 44, '#cc6699'); rows(x + 90, y, 6); });
    panel(9, (x, y) => { header(x, y, 'COMMS', '88'); g.beginPath(); g.strokeStyle = '#cc6699'; g.lineWidth = 3; for (let i = 0; i <= 30; i++) { const px = x + 14 + i * 7.6, py = y + 74 + Math.sin(i * 1.7) * 26; i ? g.lineTo(px, py) : g.moveTo(px, py); } g.stroke(); bar(g, x + 12, y + 108, 232, 7, '#ff9c00'); });
    panel(10, (x, y) => { header(x, y, 'TEN FORWARD', '6'); bar(g, x + 14, y + 38, 228, 24, '#ffcc66'); text(g, 'MENU', x + 24, y + 50, 14, '#1a1006'); bar(g, x + 14, y + 70, 150, 9, '#99ccff'); bar(g, x + 14, y + 86, 190, 9, '#cc6699'); bar(g, x + 14, y + 102, 120, 9, '#ffe9c4'); });
    panel(11, (x, y) => { header(x, y, 'DECK', '04'); for (let i = 0; i < 9; i++) { bar(g, x + 12, y + 34 + i * 10, 16, 7, '#ff9c00'); bar(g, x + 34, y + 34 + i * 10, 60 + ((i * 41) % 140), 7, i % 2 ? '#99ccff' : '#ffe9c4'); } });
    panel(12, (x, y) => { header(x, y, 'TURBO', '7'); bar(g, x + 18, y + 38, 30, 76, '#ff9c00'); bar(g, x + 58, y + 38, 30, 76, '#99ccff'); bar(g, x + 98, y + 38, 30, 76, '#cc6699'); text(g, 'LIFT', x + 146, y + 54, 16, '#ffe9c4'); text(g, 'A', x + 146, y + 78, 20, '#ffcc66'); text(g, '4', x + 184, y + 78, 20, '#99ccff'); });
    panel(13, (x, y) => { header(x, y, 'STATUS', '99'); for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) bar(g, x + 12 + j * 58, y + 38 + i * 24, 46, 15, ['#ff9c00', '#99ccff', '#cc6699', '#ffe9c4'][(i + j) % 4]); });
    panel(14, (x, y) => { header(x, y, 'POWER', '72'); g.strokeStyle = '#ffcc66'; g.lineWidth = 3; g.beginPath(); g.arc(x + 64, y + 80, 34, 0, 7); g.stroke(); g.fillStyle = '#ff9c00'; g.beginPath(); g.arc(x + 64, y + 80, 34, -1.5, 0.9); g.lineTo(x + 64, y + 80); g.fill(); for (let i = 0; i < 4; i++) bar(g, x + 112, y + 38 + i * 18, 70 + i * 22, 10, i % 2 ? '#99ccff' : '#ffe9c4'); });
    panel(15, (x, y) => { header(x, y, 'HALCYON', '54'); bar(g, x + 10, y + 36, 46, 80, '#ff9c00'); bar(g, x + 62, y + 36, 26, 50, '#99ccff'); bar(g, x + 62, y + 92, 26, 24, '#cc6699'); bar(g, x + 96, y + 36, 148, 10, '#ffe9c4'); bar(g, x + 96, y + 54, 120, 9, '#ffcc66'); bar(g, x + 96, y + 70, 140, 9, '#99ccff'); bar(g, x + 96, y + 86, 90, 9, '#cc6699'); });
  }, { repeat: false });
  // the main viewer: a star field with a nebula and a planet, in an LCARS frame (no readable text, it wraps)
  T.viewscreen = canvasTexture(1024, 512, (g, w, h) => {
    const rnd = lcg(77);
    const sky = g.createLinearGradient(0, 0, w, h);
    sky.addColorStop(0, '#03040a'); sky.addColorStop(0.55, '#07101e'); sky.addColorStop(1, '#02030a');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 7; i++) blob(g, rnd() * w, rnd() * h, 90 + rnd() * 170, i % 2 ? 'rgba(60,40,120,0.20)' : 'rgba(20,70,110,0.22)');
    for (let i = 0; i < 460; i++) { const v = 150 + rnd() * 105; g.fillStyle = `rgba(${v},${v},${Math.min(255, v + 20)},${0.35 + rnd() * 0.65})`; const s = rnd() < 0.08 ? 2 : 1; g.fillRect(rnd() * w, rnd() * h, s, s); }
    // A banded class-M world with a real terminator, limb glow and a tilted ring system: the main
    // viewer is the biggest surface on the bridge, so it carries most of the "we are in space" read.
    const px = w * 0.69, py = h * 0.48, pr = 96, tilt = -0.26;
    const halo = g.createRadialGradient(px, py, pr * 0.8, px, py, pr * 1.55);
    halo.addColorStop(0, 'rgba(90,160,240,0.32)'); halo.addColorStop(0.55, 'rgba(40,90,160,0.15)'); halo.addColorStop(1, 'rgba(10,30,70,0)');
    g.fillStyle = halo; g.beginPath(); g.arc(px, py, pr * 1.55, 0, 7); g.fill();
    // back half of the rings, hidden behind the planet where the body covers them
    const ring = (rad, alpha, lw, front) => {
      g.save();
      if (front) { g.beginPath(); g.rect(px - pr * 2, py - 2, pr * 4, pr * 2.2); g.clip(); }
      g.strokeStyle = `rgba(214,222,235,${alpha})`; g.lineWidth = lw;
      g.beginPath(); g.ellipse(px, py, pr * rad, pr * rad * 0.3, tilt, 0, Math.PI * 2); g.stroke();
      g.restore();
    };
    ring(1.36, 0.22, 7, false); ring(1.5, 0.16, 4, false); ring(1.63, 0.1, 2, false);
    // the world: a cool ocean/cloud marble lit from the upper left
    const body = g.createRadialGradient(px - pr * 0.38, py - pr * 0.44, pr * 0.08, px, py, pr);
    body.addColorStop(0, '#cfe7ff'); body.addColorStop(0.28, '#7fb4e4'); body.addColorStop(0.62, '#3d72a4'); body.addColorStop(0.9, '#1c3a5c'); body.addColorStop(1, '#0d1c30');
    g.fillStyle = body; g.beginPath(); g.arc(px, py, pr, 0, 7); g.fill();
    g.save(); g.beginPath(); g.arc(px, py, pr, 0, 7); g.clip();
    // soft cloud belts, thinner toward the poles, plus two storm ovals
    for (let i = 0; i < 17; i++) {
      const yy = py - pr + (i / 17) * pr * 2, hh = pr * (0.035 + 0.03 * Math.abs(Math.sin(i * 1.4)));
      g.fillStyle = i % 3 === 0 ? 'rgba(228,242,255,0.2)' : 'rgba(16,42,74,0.13)';
      g.beginPath(); g.ellipse(px + Math.sin(i * 1.1) * 8, yy, pr * 1.04, hh, tilt, 0, 7); g.fill();
    }
    g.fillStyle = 'rgba(238,248,255,0.24)'; g.beginPath(); g.ellipse(px - pr * 0.34, py - pr * 0.42, pr * 0.32, pr * 0.09, -0.3, 0, 7); g.fill();
    g.fillStyle = 'rgba(12,30,54,0.22)'; g.beginPath(); g.ellipse(px + pr * 0.25, py + pr * 0.16, pr * 0.2, pr * 0.07, 0.25, 0, 7); g.fill();
    g.fillStyle = 'rgba(244,250,255,0.35)'; g.beginPath(); g.ellipse(px, py - pr * 0.92, pr * 0.5, pr * 0.16, 0, 0, 7); g.fill();
    // terminator: the lower-right limb falls into night, the upper-left keeps a lit edge
    const term = g.createLinearGradient(px - pr * 0.4, py - pr * 0.7, px + pr * 0.95, py + pr * 0.8);
    term.addColorStop(0, 'rgba(2,6,16,0)'); term.addColorStop(0.42, 'rgba(2,6,16,0.08)'); term.addColorStop(1, 'rgba(1,3,10,0.92)');
    g.fillStyle = term; g.fillRect(px - pr, py - pr, pr * 2, pr * 2);
    // a thin shadow of the ring plane across the world
    g.save(); g.translate(px, py); g.rotate(tilt);
    const shadow = g.createLinearGradient(-pr, 0, pr, 0);
    shadow.addColorStop(0, 'rgba(4,10,20,0)'); shadow.addColorStop(0.5, 'rgba(4,10,20,0.24)'); shadow.addColorStop(1, 'rgba(4,10,20,0)');
    g.fillStyle = shadow; g.fillRect(-pr, -2.5, pr * 2, 5); g.restore();
    g.strokeStyle = 'rgba(220,240,255,0.5)'; g.lineWidth = 3; g.beginPath(); g.arc(px, py, pr - 1, Math.PI * 0.86, Math.PI * 1.72); g.stroke();
    g.restore();
    // front half of the rings: they pass in front of the planet's lower limb
    ring(1.36, 0.32, 7, true); ring(1.5, 0.2, 4, true); ring(1.63, 0.14, 2, true);
    const mx = w * 0.49, my = h * 0.72, mr = 13;   // a small companion moon
    g.fillStyle = '#9a978e'; g.beginPath(); g.arc(mx, my, mr, 0, 7); g.fill();
    g.fillStyle = 'rgba(220,220,210,0.55)'; g.beginPath(); g.arc(mx - mr * 0.3, my - mr * 0.3, mr * 0.7, 0, 7); g.fill();
    g.fillStyle = 'rgba(15,25,40,0.85)'; g.fillRect(0, 0, w, 18); g.fillRect(0, h - 16, w, 16);
    for (let x = 0; x < w; x += 128) { bar(g, x + 6, 3, 74, 9, '#ff9c00'); bar(g, x + 86, 3, 34, 9, '#99ccff'); }
    for (let x = 0; x < w; x += 160) bar(g, x + 10, h - 12, 60 + (x % 3) * 20, 6, '#cc6699');
  }, { repeat: false });
  T.labels = canvasTexture(1024, 512, (g) => {
    const cell = (k) => [(k % 4) * 256, Math.floor(k / 4) * 128];
    const sign = (k, label, size = 34, cap = '#ff9c00') => {
      const [x, y] = cell(k);
      g.fillStyle = '#070a10'; g.fillRect(x + 5, y + 12, 246, 104);
      bar(g, x + 5, y + 12, 14, 104, cap, 4);
      bar(g, x + 25, y + 20, 208, 8, '#ff9c00');
      bar(g, x + 25, y + 100, 150, 6, '#99ccff');
      bar(g, x + 181, y + 100, 52, 6, '#cc6699');
      text(g, label, x + 26, y + 66, size, '#ffe9c4');
      text(g, String(11 + k * 3), x + 240, y + 34, 13, '#ffcc66', 'right');
    };
    g.clearRect(0, 0, 1024, 512);
    sign(LABEL.bridge, 'BRIDGE', 38);
    sign(LABEL.mess, 'MESS HALL', 30);
    sign(LABEL.teleport, 'TRANSPORTER', 24, '#99ccff');
    sign(LABEL.atrium, 'ATRIUM', 34);
    sign(LABEL.deck, 'DECK 4', 34);
    sign(LABEL.alpha, 'ALPHA', 40, '#99ccff');
    sign(LABEL.bravo, 'BRAVO', 40, '#cc6699');
    {
      const [x, y] = cell(LABEL.halcyon);
      bar(g, x + 8, y + 24, 240, 80, '#0a0d12', 6);
      bar(g, x + 8, y + 24, 240, 6, '#ff9c00');
      text(g, 'U.S.S.  HALCYON', x + 128, y + 58, 30, '#ffe9c4', 'center');
      text(g, 'NCC-71854', x + 128, y + 84, 18, '#99ccff', 'center');
    }
    {
      const [x, y] = cell(LABEL.nowater);
      g.fillStyle = '#e8dcc4'; g.fillRect(x + 20, y + 34, 216, 60);
      g.fillStyle = '#2a2a2a'; g.font = 'bold 24px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('DO NOT WATER', x + 128, y + 64);
      bar(g, x + 20, y + 94, 60, 5, '#ff9c00');
    }
    sign(LABEL.airlock, 'SUITS', 36);
    sign(LABEL.core, 'WARP CORE', 28, '#cc6699');
    sign(LABEL.prom, 'PROMENADE', 30);
    sign(LABEL.tenforward, 'TEN FORWARD', 27);
    sign(LABEL.turbolift, 'TURBOLIFT', 27, '#99ccff');
    {
      const [x, y] = cell(LABEL.dedication);
      g.fillStyle = '#0a0d12'; g.fillRect(x + 10, y + 10, 236, 108);
      g.strokeStyle = '#ff9c00'; g.lineWidth = 3; g.strokeRect(x + 14, y + 14, 228, 100);
      text(g, 'U.S.S. HALCYON', x + 128, y + 40, 22, '#ffe9c4', 'center');
      text(g, 'NCC-71854', x + 128, y + 64, 16, '#99ccff', 'center');
      text(g, 'TO BOLDLY GO', x + 128, y + 90, 15, '#ffcc66', 'center');
    }
    sign(LABEL.lounge, 'LOUNGE', 32, '#cc6699');
  }, { repeat: false });
  T.space = canvasTexture(2048, 1024, (g, w, h) => {
    g.fillStyle = '#020309'; g.fillRect(0, 0, w, h);
    const rnd = lcg(33);
    for (let i = 0; i < 30; i++) blob(g, rnd() * w, h * (0.2 + rnd() * 0.6), 90 + rnd() * 260, `rgba(${rnd() < 0.5 ? '160,60,150' : '40,110,190'},${0.06 + rnd() * 0.1})`);
    for (let i = 0; i < 3000; i++) { const s = rnd(); g.fillStyle = `rgba(255,255,255,${0.25 + rnd() * 0.75})`; g.fillRect(rnd() * w, rnd() * h, s < 0.04 ? 2 : 1, s < 0.04 ? 2 : 1); }
  }, { repeat: false });
  T.planet = canvasTexture(1024, 512, (g, w, h) => {
    const rnd = lcg(37);
    g.fillStyle = '#1a4a8a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) blob(g, rnd() * w, h * (0.15 + rnd() * 0.7), 30 + rnd() * 90, `rgba(${60 + rnd() * 40 | 0},${120 + rnd() * 40 | 0},${60 | 0},0.8)`);
    for (let i = 0; i < 120; i++) { g.fillStyle = `rgba(255,255,255,${0.2 + rnd() * 0.4})`; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 20 + rnd() * 80, 4 + rnd() * 10, 0, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(240,248,255,0.9)'; g.fillRect(0, 0, w, 18); g.fillRect(0, h - 18, w, 18);
  }, { repeat: false });
  T.moon = canvasTexture(256, 128, (g, w, h) => {
    const rnd = lcg(41);
    g.fillStyle = '#9a968e'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) { g.strokeStyle = 'rgba(60,56,50,0.5)'; g.beginPath(); g.arc(rnd() * w, rnd() * h, 2 + rnd() * 10, 0, 7); g.stroke(); }
  }, { repeat: false });
  T.energy = canvasTexture(128, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    const rnd = lcg(43);
    for (let i = 0; i < 40; i++) { const y = rnd() * h; const gr = g.createLinearGradient(0, y - 10, 0, y + 10); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, `rgba(255,255,255,${0.3 + rnd() * 0.6})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, y - 10, w, 20); }
  });
  T.dot = canvasTexture(64, 64, (g, w, h) => { blob(g, w / 2, h / 2, w / 2, 'rgba(255,255,255,1)'); }, { repeat: false });
  return T;
}
