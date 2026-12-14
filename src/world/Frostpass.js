// FROSTPASS: a snowed-in mountain village at midday. ALPHA's lodge closes the north side, BRAVO's
// the south; under each lodge's balcony is the team's spawn porch. Between them: a frozen pond with
// a bandstand on a stone plinth, a ski-rental hut you can walk through (doors, open shop windows),
// a snow fort, a parked snowcat you can climb, a sun terrace with a snack hut, firewood stacks and
// snowmen. A chairlift crosses the valley overhead, light snow falls, the Alps stand all around.
// Point-symmetric like the other maps: pieces are written in north-half coordinates (MapKit.Kit).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { modelParts } from './ModelLib.js';
import { Occluders } from './Occluders.js';
import { boxAt, setColor, worldUV, canvasTexture, lcg } from './ViewKit.js';
import { bakedMaterial } from './BakedLight.js';
import { cloudSky } from './OutdoorSky.js';
import { Kit, darken, at, cyl, colored, panel, face, tri, turn, boxAO, buildBuckets, skyDome, weather } from './MapKit.js';

const HX = 30, HZ = 20, WALL_H = 3.2;
const TEAM = [0x2f7fd8, 0xd23a36];                              // ALPHA blue, BRAVO red
const SUN_DIR = new THREE.Vector3(0.8, 0.52, 0.22).normalize();
const POND = { rx: 11, rz: 6.6 };
const SNOW = 0xf7f9fd, WHITE = 0xffffff, DARK = 0x8a6a52, TRIM = 0xf1ece2, IRON = 0x2f3338, YEL = 0xf2b632;
const SIGN = { alpha: 0, bravo: 1, rental: 2, bar: 3, village: 4, lift: 5, rink: 6, wood: 7, piste: 8, avalanche: 9, wine: 10, liftL: 11, pisteL: 12, rinkL: 13 };
const ss = (a, b, t) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

// ------------------------------------------------------------------ small pieces
const signUV = (k, flip = false) => { const c = k % 2, r = Math.floor(k / 2), u0 = c / 2, v0 = 1 - (r + 1) / 8, v1 = 1 - r / 8; return flip ? [u0 + 0.5, v0, u0, v1] : [u0, v0, u0 + 0.5, v1]; };
function sign(K, k, x, y, z, w, h, nx, nz, board = true) {
  K.geo('sign', turn(panel(w, h, signUV(k)), nx, nz).translate(x + nx * 0.04, y, z + nz * 0.04));
  if (board) K.geo('wood', colored(worldUV(turn(new THREE.BoxGeometry(w + 0.1, h + 0.1, 0.07), nx, nz).translate(x, y, z), 2), 0x6e4a30));
}
function cap(K, min, max, t = 0.14, over = 0.05) {   // a soft pillow of snow on top of a box
  if (!K.view) return;
  const w = max[0] - min[0] + over * 2, d = max[2] - min[2] + over * 2;
  const g = new RoundedBoxGeometry(w, t * 2, d, w > 1.5 && d > 1.5 ? 2 : 1, Math.min(t * 0.95, w / 2, d / 2));
  K.geo('snow', colored(worldUV(g.translate((min[0] + max[0]) / 2, max[1], (min[2] + max[2]) / 2), 4), SNOW));
}
function lamp(K, x, y, z, power = 1.6, range = 6, color = 0xffc274) {
  if (K.view) K.lamps.push({ pos: new THREE.Vector3(x * K.s, y, z * K.s), color, power, range });
}
function lantern(K, x, y, z, lit = true) {
  if (!K.view) return;
  if (K.model('detail_frostlamp', x, y, z, {
    frame: ['metal', IRON], bars: ['metal', IRON], roof: ['metal', IRON],
    glass: ['glow', lit ? 0xffc879 : 0x8c9aa6],
  })) {
    if (lit) lamp(K, x, y, z, 1.2, 5.5);
    return;
  }
  K.geo('metal', colored(boxAt([x - 0.15, y - 0.24, z - 0.15], [x + 0.15, y + 0.2, z + 0.15]), IRON));
  K.geo('metal', colored(at(new THREE.ConeGeometry(0.22, 0.18, 4).rotateY(Math.PI / 4), x, y + 0.29, z), IRON));
  K.geo('glow', colored(boxAt([x - 0.12, y - 0.2, z - 0.12], [x + 0.12, y + 0.16, z + 0.12]), lit ? 0xffc879 : 0x8c9aa6));
  if (lit) lamp(K, x, y, z, 1.2, 5.5);
}
// Drips freeze in small groups along the eaves. Use the pond's ice bucket for the highlights.
function icicles(K, p, q) {
  const rnd = lcg(Math.floor(137 * p[0] + 81 * p[2]));
  const length = Math.hypot(p[0] - q[0], p[2] - q[2]);
  for (let d = 0.27; d < length - 0.3; d += 0.15 + rnd() * 0.13) {
    if (rnd() < 0.17) { d += 0.56; continue; }
    const x = p[0] + (q[0] - p[0]) * d / length, z = p[2] + (q[2] - p[2]) * d / length;
    const h = 0.14 + 0.42 * rnd() ** 2;
    const g = new THREE.CylinderGeometry(0.045 + 0.07 * h, 0.005, h, 5, 1, true);
    g.translate(x, p[1] - 0.135 - h / 2, z);
    K.geo('ice', colored(worldUV(g, 1), WHITE));
  }
}
// gable roof over x0..x1 / z0..z1, ridge along `axis` at height r, eaves at height e; snow on top
function gable(K, x0, x1, z0, z1, e, r, axis, t = 0.32) {
  const xm = (x0 + x1) / 2, zm = (z0 + z1) / 2, up = (p, k) => [p[0], p[1] + k, p[2]];
  const slopes = axis === 'z'
    ? [[[x0, e, z0], [x0, e, z1], [xm, r, z1], [xm, r, z0], [-1, 1, 0]], [[xm, r, z0], [xm, r, z1], [x1, e, z1], [x1, e, z0], [1, 1, 0]]]
    : [[[x0, e, z0], [x1, e, z0], [x1, r, zm], [x0, r, zm], [0, 1, -1]], [[x0, r, zm], [x1, r, zm], [x1, e, z1], [x0, e, z1], [0, 1, 1]]];
  for (const [a, b, c, d, n] of slopes) {
    K.geo('wood', colored(worldUV(face(a, b, c, d, [-n[0], -n[1], -n[2]]), 1.6), DARK));
    K.geo('snow', colored(worldUV(face(up(a, t), up(b, t), up(c, t), up(d, t), n), 4), SNOW));
    // the snow's edge and a fascia board under it, all round the slope
    for (const [p, q] of [[a, b], [b, c], [c, d], [d, a]]) {
      if (p[1] === r && q[1] === r) continue;                       // the ridge
      if (p[1] === e && q[1] === e) icicles(K, p, q);
      const mid = [(p[0] + q[0]) / 2 - xm, 0, (p[2] + q[2]) / 2 - zm];
      const out = axis === 'z' ? (p[0] === q[0] ? [Math.sign(mid[0]), 0, 0] : [0, 0, Math.sign(mid[2])]) : (p[2] === q[2] ? [0, 0, Math.sign(mid[2])] : [Math.sign(mid[0]), 0, 0]);
      K.geo('snow', colored(worldUV(face(up(p, 0.02), up(q, 0.02), up(q, t), up(p, t), out), 4), SNOW));
      K.geo('wood', colored(worldUV(face(up(p, -0.16), up(q, -0.16), up(q, 0.02), up(p, 0.02), out), 1.6), darken(DARK, 0.2)));
    }
  }
}
function pyramid(K, R, e, p, t = 0.26) {
  const C = [[-R, e, -R], [R, e, -R], [R, e, R], [-R, e, R]], top = [0, p, 0], up = (q, k) => [q[0], q[1] + k, q[2]];
  for (let i = 0; i < 4; i++) {
    const a = C[i], b = C[(i + 1) % 4], n = [(a[0] + b[0]) / 2, R, (a[2] + b[2]) / 2];
    icicles(K, a, b);
    K.geo('wood', colored(worldUV(tri(a, b, top, [-n[0], -n[1], -n[2]]), 1.6), DARK));
    K.geo('snow', colored(worldUV(tri(up(a, t), up(b, t), up(top, t), n), 4), SNOW));
    K.geo('snow', colored(worldUV(face(up(a, 0.02), up(b, 0.02), up(b, t), up(a, t), [n[0], 0, n[2]]), 4), SNOW));
    K.geo('wood', colored(worldUV(face(up(a, -0.16), up(b, -0.16), up(b, 0.02), up(a, 0.02), [n[0], 0, n[2]]), 1.6), darken(DARK, 0.2)));
  }
}
// window on a wall facing (nx, nz): frame, glowing panes with a cross, team shutters
function windowAt(K, x, y0, y1, w, z, tc, { glow = 0xc98f4e, shutters = true, box = false } = {}) {
  if (!K.view) return;
  const x0 = x - w / 2, x1 = x + w / 2, h = y1 - y0;
  K.geo('glow', colored(at(panel(w, h).rotateY(Math.PI), x, (y0 + y1) / 2, z - 0.02), glow));
  for (const [a, b] of [[[x0 - 0.1, y0 - 0.1], [x1 + 0.1, y0]], [[x0 - 0.1, y1], [x1 + 0.1, y1 + 0.1]], [[x0 - 0.1, y0], [x0, y1]], [[x1, y0], [x1 + 0.1, y1]], [[x - 0.04, y0], [x + 0.04, y1]], [[x0, (y0 + y1) / 2 - 0.04], [x1, (y0 + y1) / 2 + 0.04]]]) {
    K.geo('paint', colored(boxAt([a[0], a[1], z - 0.1], [b[0], b[1], z]), TRIM));
  }
  if (shutters) for (const sx of [x0 - 0.1 - w / 2, x1 + 0.1]) {
    K.geo('paint', colored(boxAt([sx, y0 - 0.05, z - 0.08], [sx + w / 2, y1 + 0.05, z - 0.02], 0.3), tc));
    for (let k = 0; k < 4; k++) K.geo('paint', colored(boxAt([sx + 0.06, y0 + 0.12 + k * (h - 0.2) / 4, z - 0.1], [sx + w / 2 - 0.06, y0 + 0.17 + k * (h - 0.2) / 4, z - 0.07]), darken(tc, 0.25)));
  }
  if (box) {   // flower box full of snow and fir sprigs
    K.geo('wood', colored(worldUV(boxAt([x0 - 0.05, y0 - 0.38, z - 0.42], [x1 + 0.05, y0 - 0.12, z - 0.02]), 1.6), 0x7c5236));
    cap(K, [x0 - 0.05, y0 - 0.2, z - 0.42], [x1 + 0.05, y0 - 0.12, z - 0.02], 0.1, 0);
    for (let k = 0; k < 4; k++) K.geo('pine', colored(at(new THREE.ConeGeometry(0.12, 0.28, 6), x0 + 0.2 + k * (w - 0.4) / 3, y0 - 0.02, z - 0.22), 0x2f5a3a));
  }
}
function pine(x, y0, z, h, r, seed = 1, tiers = 4) {
  const out = [], rnd = lcg(seed);
  const trunk = cyl(r * 0.1, h * 0.3, 7).translate(x, y0 + h * 0.15, z);
  out.push(colored(trunk, 0x5b3d27));
  for (let i = 0; i < tiers; i++) {
    const k = i / tiers, tr = r * (1 - k * 0.72), th = h * (0.36 - k * 0.04), base = y0 + h * (0.14 + k * 0.62);
    const g = new THREE.ConeGeometry(tr, th, 11, 3);
    const p = g.attributes.position, ph = rnd() * 6;
    for (let v = 0; v < p.count; v++) {
      const px = p.getX(v), py = p.getY(v), pz = p.getZ(v), a = Math.atan2(pz, px), yy = py / th + 0.5;
      const rim = yy < 0.02 && Math.hypot(px, pz) > tr * 0.5;
      const jag = rim ? 1 + 0.1 * Math.sin(a * 7 + ph) : 1;
      p.setXYZ(v, px * jag, py - (rim ? th * (0.05 + 0.05 * Math.sin(a * 5 + ph)) : 0), pz * jag);
    }
    g.computeVertexNormals();
    g.translate(x, base + th / 2, z);
    const green = new THREE.Color(0x29452f).offsetHSL(0, 0, (rnd() - 0.5) * 0.05), snow = new THREE.Color(0xeef3fa);
    setColor(g, (c, X, Y, Z) => {
      const yy = (Y - base) / th, a = Math.atan2(Z - z, X - x);
      c.copy(green).lerp(snow, 0.88 * ss(0.22, 0.78, yy + 0.22 * Math.sin(a * 3 + ph + i)));
    });
    out.push(g);
  }
  return out;
}

// ------------------------------------------------------------------ pieces (north half)
function lodge(K) {
  const tc = TEAM[K.team];
  K.solid([-10.2, 0, 18], [10.2, 9, 21], 'tall');
  K.solid([-9.3, 3.0, 14.6], [9.3, 3.3, 18], 'roof');                // porch roof = balcony
  for (const x of [-8.4, -3.6, 3.6, 8.4]) K.box([x - 0.16, 0, 14.6], [x + 0.16, 3.0, 14.92], 'logs', WHITE, { kind: 'tall', uv: 1.2 });
  for (const [x0, x1] of [[-7.4, -5.6], [5.6, 7.4]]) K.box([x0, 0, 17.3], [x1, 0.5, 17.85], 'wood', 0xb98a5e);
  skis(K, [8.995, 9.195, 9.445, 9.645], 17.55, 0.2);               // skis leaning on the wall
  K.solid([-9.6, 0, 16.6], [-8.9, 0.32, 17.9], 'low');             // sled
  if (!K.view) return;
  K.box([-10.2, 0, 18], [10.2, 3.6, 19.6], 'stone', WHITE, { solid: false, uv: 2.4 });
  K.box([-10.3, 3.6, 18.15], [10.3, 7.4, 19.8], 'logs', WHITE, { solid: false, uv: 1.2 });
  K.box([-10.25, 3.45, 18.05], [10.25, 3.62, 18.2], 'wood', DARK, { solid: false });
  // door, lanterns, plaque
  K.box([-1.15, 0, 17.93], [1.15, 2.7, 18.0], 'wood', 0x5a3c26, { solid: false });
  K.box([-0.95, 0, 17.88], [0.95, 2.5, 17.95], 'paint', darken(tc, 0.3), { solid: false });
  for (const [a, b] of [[-0.85, -0.05], [0.05, 0.85]]) for (const [c, d] of [[0.25, 1.15], [1.35, 2.35]]) K.box([a + 0.08, c, 17.84], [b - 0.08, d, 17.88], 'paint', darken(tc, 0.1), { solid: false });
  K.geo('metal', colored(at(cyl(0.05, 0.3, 8).rotateZ(Math.PI / 2), 0.55, 1.2, 17.83), 0xc9a44a));
  for (const x of [-1.7, 1.7]) lantern(K, x, 2.25, 17.75);
  sign(K, SIGN.village, 4.6, 2.3, 17.95, 2.6, 0.65, 0, -1);
  // windows: two below, four above with flower boxes
  for (const x of [-6.4, 6.4]) windowAt(K, x, 1.0, 2.35, 1.7, 17.98, tc);
  for (const x of [-6.6, -2.2, 2.2, 6.6]) windowAt(K, x, 4.45, 5.95, 1.3, 18.13, tc, { box: true });
  // balcony on the porch roof: plank floor with snow, a railing of cut boards
  K.box([-9.3, 3.0, 14.6], [9.3, 3.3, 18.15], 'wood', 0xb98a5e, { solid: false });
  cap(K, [-9.2, 3.2, 14.7], [9.2, 3.3, 18.1], 0.1, 0);
  for (let x = -9.2; x < 9.15; x += 0.2) K.box([x, 3.36, 14.6], [x + 0.13, 4.3, 14.7], 'wood', 0xc99a66, { solid: false });
  for (const sx of [-9.3, 9.15]) for (let z = 14.8; z < 18; z += 0.2) K.box([sx, 3.36, z], [sx + 0.15, 4.3, z + 0.13], 'wood', 0xc99a66, { solid: false });
  K.box([-9.35, 4.3, 14.55], [9.35, 4.44, 14.76], 'wood', DARK, { solid: false });
  cap(K, [-9.35, 4.3, 14.55], [9.35, 4.44, 14.76], 0.08, 0);
  // knee braces under the balcony, porch floor
  for (const x of [-8.4, -3.6, 3.6, 8.4]) for (const d of [-1, 1]) {
    const g = new THREE.BoxGeometry(0.12, 0.72, 0.14).rotateZ(d * 0.785).translate(x + d * 0.41, 2.75, 14.76);
    K.geo('logs', colored(worldUV(g, 1.2), WHITE));
  }
  K.box([-9.3, 0, 14.6], [9.3, 0.04, 18], 'wood', 0xb08560, { solid: false });
  // gable roof with the team's name on the gable
  gable(K, -11.6, 11.6, 15.6, 26, 7.4, 12.2, 'z', 0.38);
  K.geo('wood', colored(worldUV(tri([-10.3, 7.4, 18.1], [10.3, 7.4, 18.1], [0, 11.9, 18.1], [0, 0, -1]), 0.9), 0xa77c57));
  for (let x = -9.6; x < 9.7; x += 0.6) K.box([x, 7.4, 18.0], [x + 0.08, 7.4 + 4.4 * (1 - Math.abs(x + 0.04) / 10.3), 18.08], 'wood', DARK, { solid: false, seg: 0 });
  sign(K, K.team ? SIGN.bravo : SIGN.alpha, 0, 8.9, 17.98, 5.2, 1.3, 0, -1);
  K.geo('glow', colored(at(new THREE.CircleGeometry(0.42, 20).rotateY(Math.PI), 0, 10.4, 17.96), 0xb88446));
  K.box([4.4, 8, 21.4], [5.8, 13.9, 22.8], 'stone', 0xb8b2a8, { solid: false, uv: 2.4 });
  K.box([4.25, 13.9, 21.25], [5.95, 14.15, 22.95], 'stone', 0x8e8a84, { solid: false });
  cap(K, [4.25, 13.9, 21.25], [5.95, 14.15, 22.95], 0.12, 0);
  // skis and a sled by the wall
  [[8.95, tc], [9.15, YEL], [9.4, 0x2a2a2a], [9.6, tc]].forEach(([x, col]) => K.geo('paint', colored(new THREE.BoxGeometry(0.09, 1.75, 0.035).translate(0, 0.875, 0).rotateX(0.2).translate(x + 0.045, 0, 17.55), col)));
  K.box([-9.6, 0.25, 16.6], [-8.9, 0.32, 17.9], 'wood', 0xb3402e, { solid: false });
  for (const x of [-9.55, -8.95]) K.geo('metal', colored(boxAt([x, 0, 16.6], [x + 0.05, 0.25, 17.9]), 0x9aa3ad));
}

function woodshed(K) {
  K.solid([-17, 0, 18.4], [-12.4, WALL_H, 19.7], 'tall');
  K.solid([-17.3, 3.0, 15.2], [-12.1, 3.25, 19.7], 'roof');
  for (const x of [-17, -12.7]) K.box([x, 0, 15.3], [x + 0.3, 3.0, 15.6], 'logs', WHITE, { kind: 'tall', uv: 1.2 });
  K.box([-16.7, 0, 17.2], [-12.9, 1.8, 18.4], 'firewood', WHITE, { kind: 'medium', uv: 2 });
  K.round(-14.2, 16.4, 0.38, 0.62);
  for (const x of [-15.95, -13.85]) K.box([x, 0, 15.3], [x + 0.1, 2.35, 15.42], 'logs', WHITE, { kind: 'tall', uv: 1.2 });
  K.solid([-15.95, 2.35, 15.3], [-13.75, 2.9, 15.42], 'medium');   // the sign board, on its posts
  if (!K.view) return;
  K.box([-17, 0, 18.4], [-12.4, 3.0, 19.6], 'wood', 0x8d6a4e, { solid: false });
  K.box([-17.3, 3.0, 15.2], [-12.1, 3.25, 19.7], 'wood', DARK, { solid: false });
  cap(K, [-17.3, 3.0, 15.2], [-12.1, 3.25, 19.7], 0.3, 0.02);
  cap(K, [-16.7, 0, 17.2], [-12.9, 1.8, 18.4], 0.06, 0);
  K.geo('logs', colored(at(cyl(0.38, 0.62, 16), -14.2, 0.31, 16.4), 0xd0b18a));
  K.geo('wood', colored(new THREE.BoxGeometry(0.06, 0.7, 0.06).rotateZ(0.5).translate(-14.05, 0.85, 16.4), 0x8a5a32));
  K.geo('metal', colored(new THREE.BoxGeometry(0.2, 0.12, 0.03).rotateZ(0.5).translate(-14.25, 0.65, 16.4), 0x7d8790));
  sign(K, SIGN.wood, -14.85, 2.62, 15.36, 2.2, 0.55, 0, -1);
  for (const [x, z] of [[-13.4, 16.1], [-13.1, 16.6], [-15.4, 15.9]]) K.geo('logs', colored(at(cyl(0.13, 0.45, 8).rotateZ(Math.PI / 2), x, 0.13, z), 0xd8c8b4));
}

function hut(K) {
  const W = (a, b) => K.box(a, b, 'logs', WHITE, { kind: 'tall', uv: 1.2 });
  const L = (a, b) => K.box(a, b, 'logs', WHITE, { kind: 'roof', uv: 1.2 });
  const S = (a, b) => K.box(a, b, 'logs', WHITE, { uv: 1.2 });
  W([-25, 0, 10.7], [-22.4, 3.2, 11]); S([-22.4, 0, 10.7], [-19.6, 1.0, 11]); L([-22.4, 2.9, 10.7], [-19.6, 3.2, 11]); W([-19.6, 0, 10.7], [-17, 3.2, 11]);
  W([-25, 0, 5], [-24.2, 3.2, 5.3]); S([-24.2, 0, 5], [-22.8, 1.0, 5.3]); L([-24.2, 2.9, 5], [-22.8, 3.2, 5.3]);
  W([-22.8, 0, 5], [-21.8, 3.2, 5.3]); L([-21.8, 2.9, 5], [-20.2, 3.2, 5.3]); W([-20.2, 0, 5], [-17, 3.2, 5.3]);
  W([-17.3, 0, 5.3], [-17, 3.2, 7.2]); L([-17.3, 2.9, 7.2], [-17, 3.2, 8.8]); W([-17.3, 0, 8.8], [-17, 3.2, 10.7]);
  W([-25, 0, 5.3], [-24.7, 3.2, 10.7]);
  K.solid([-25, 3.2, 5], [-17, 3.3, 11], 'roof');                 // ceiling, then the eaves
  K.solid([-25.5, 3.3, 4.5], [-16.5, 3.55, 11.5], 'roof');
  K.box([-24.7, 0, 6.0], [-24.15, 1.7, 10.0], 'wood', 0x6f5038, { kind: 'medium' });
  K.box([-23.4, 0, 9.4], [-20.8, 1.05, 10.1], 'wood', 0xb98a5e);
  K.round(-18.1, 9.9, 0.36, 1.3);
  K.solid([-18.18, 1.3, 9.82], [-18.02, 3.2, 9.98], 'can');    // stove pipe
  skis(K, [-19.755, -19.555, -19.305], 4.62, 0.2);              // skis by the door
  if (!K.view) return;
  for (const x of [-25.55, -16.55]) K.geo('wood', colored(worldUV(boxAt([x, 3.3, 4.5], [x + 0.1, 3.56, 11.5]), 1.6), DARK));
  const tc = TEAM[K.team];
  K.box([-25, 3.2, 5], [-17, 3.3, 11], 'wood', DARK, { solid: false });
  gable(K, -25.7, -16.3, 4.3, 11.7, 3.3, 5.5, 'x', 0.34);
  for (const x of [-25, -17]) K.geo('logs', colored(worldUV(tri([x, 3.3, 5], [x, 3.3, 11], [x, 5.4, 8], [x < -20 ? -1 : 1, 0, 0]), 1.2), WHITE));
  // corner log ends
  for (const [x, z] of [[-25, 5], [-17, 5], [-25, 11], [-17, 11]]) for (let y = 0.15; y < 3.2; y += 0.3) {
    K.geo('logs', colored(at(cyl(0.15, 0.6, 8).rotateZ(Math.PI / 2), x + (x < -20 ? 0.12 : -0.12), y, z), 0xd8c8b4));
    K.geo('logs', colored(at(cyl(0.15, 0.6, 8).rotateX(Math.PI / 2), x, y + 0.15, z + (z < 8 ? 0.12 : -0.12)), 0xd8c8b4));
  }
  // window and door frames, shutters
  const frame = (a, b, c, d, z, n) => { for (const [p, q] of [[[a - 0.1, c - 0.1], [b + 0.1, c]], [[a - 0.1, d], [b + 0.1, d + 0.1]], [[a - 0.1, c], [a, d]], [[b, c], [b + 0.1, d]]]) K.geo('paint', colored(boxAt([p[0], p[1], z + Math.min(0, n * 0.08)], [q[0], q[1], z + Math.max(0, n * 0.08)]), TRIM)); };
  frame(-22.4, -19.6, 1.0, 2.9, 11.0, 1); frame(-24.2, -22.8, 1.0, 2.9, 5.0, -1); frame(-21.8, -20.2, 0, 2.9, 5.0, -1);
  for (const z of [7.2, 8.8]) K.geo('paint', colored(boxAt([-17.0, 0, z - (z < 8 ? 0.1 : 0)], [-16.92, 2.9, z + (z < 8 ? 0 : 0.1)]), TRIM));
  K.geo('paint', colored(boxAt([-17.0, 2.9, 7.1], [-16.92, 3.0, 8.9]), TRIM));
  for (const [a, b] of [[-23.25, -22.5], [-19.5, -18.75]]) K.box([a, 1.0, 11.0], [b, 2.9, 11.08], 'paint', tc, { solid: false });
  sign(K, SIGN.rental, -16.92, 3.95, 8, 2.8, 0.7, 1, 0);
  // inside: skis in the rack, helmets on the counter, a stove, a bulb
  const cols = [tc, YEL, 0x2a2a2a, 0xe8e8e8, 0x45b36b, tc, 0xf06a2a, 0x2a2a2a];
  for (let i = 0; i < 12; i++) K.geo('paint', colored(boxAt([-24.6, 0.1, 6.2 + i * 0.3], [-24.2, 1.85, 6.28 + i * 0.3]), cols[i % cols.length]));
  for (const [x, col] of [[-22.9, tc], [-22.2, YEL], [-21.4, 0x2a2a2a]]) K.geo('paint', colored(at(new THREE.SphereGeometry(0.18, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), x, 1.05, 9.75), col));
  K.geo('metal', colored(at(cyl(0.36, 1.1, 14), -18.1, 0.55, 9.9), 0x2c2c2c));
  K.geo('metal', colored(at(cyl(0.08, 2.0, 8), -18.1, 2.1, 9.9), 0x2c2c2c));
  K.geo('glow', colored(at(new THREE.SphereGeometry(0.11, 10, 8), -21, 2.6, 8), 0xffd9a0));
  K.geo('metal', colored(at(cyl(0.01, 0.6, 4), -21, 2.95, 8), 0x222222));
  lamp(K, -21, 2.55, 8, 2.4, 7.5);
  // outside: skis leaning by the door, a snow pile on the sills
  [[-19.8, YEL], [-19.6, tc], [-19.35, 0x2a2a2a]].forEach(([x, col]) => K.geo('paint', colored(new THREE.BoxGeometry(0.09, 1.75, 0.035).translate(0, 0.875, 0).rotateX(0.2).translate(x + 0.045, 0, 4.62), col)));
  cap(K, [-22.4, 0, 10.7], [-19.6, 1.0, 11], 0.06, 0);
  cap(K, [-24.2, 0, 5], [-22.8, 1.0, 5.3], 0.06, 0);
}

function fort(K) {
  const walls = [[[-16, 0, 1.0], [-11, 1.15, 1.6], 'x'], [[-16, 0, 1.6], [-15.4, 1.15, 4.0], 'z'], [[-11.6, 0, 1.6], [-11, 1.15, 3.0], 'z']];
  for (const [a, b] of walls) K.solid(a, b, 'low');
  if (!K.view) return;
  const rnd = lcg(31);
  for (const [a, b, ax] of walls) {
    const L = ax === 'x' ? b[0] - a[0] : b[2] - a[2];
    for (const [y0, y1, off] of [[0, 0.58, 0], [0.58, 1.15, 0.4]]) {
      let s = -off;
      while (s < L - 0.05) {
        const len = 0.7 + rnd() * 0.25, s0 = Math.max(0, s), s1 = Math.min(L, s + len);
        const j = (rnd() - 0.5) * 0.04, w = (ax === 'x' ? b[2] - a[2] : b[0] - a[0]);
        const g = new RoundedBoxGeometry(ax === 'x' ? s1 - s0 - 0.04 : w + 0.06, y1 - y0 - 0.03, ax === 'x' ? w + 0.06 : s1 - s0 - 0.04, 1, 0.07);
        const cx = ax === 'x' ? a[0] + (s0 + s1) / 2 : (a[0] + b[0]) / 2 + j, cz = ax === 'x' ? (a[2] + b[2]) / 2 + j : a[2] + (s0 + s1) / 2;
        K.geo('snow', colored(worldUV(g.translate(cx, (y0 + y1) / 2, cz), 4), new THREE.Color(SNOW).offsetHSL(0, 0, -rnd() * 0.04).getHex()));
        s += len;
      }
    }
  }
  for (const [x, z] of [[-14.6, 2.4], [-14.3, 2.6], [-14.5, 2.8], [-14.35, 2.45]]) K.geo('snow', colored(at(new THREE.SphereGeometry(0.13, 10, 8), x, 0.13 + (x > -14.4 && z > 2.5 ? 0.2 : 0), z), SNOW));
}

function snowcat(K) {
  K.solid([11.3, 0, 6.2], [12.0, 1.1, 9.6], 'low');       // blade
  K.solid([12, 0, 6.5], [17.2, 1.0, 9.3], 'low');          // tracks + chassis
  K.solid([17.2, 0, 6.8], [17.8, 0.8, 9.0], 'low');        // tiller
  K.solid([12.5, 1.0, 6.8], [16.2, 1.7, 9.0]);             // body
  K.solid([13.4, 1.7, 6.9], [15.6, 2.95, 8.9]);            // cab
  K.solid([12.0, 1.0, 7.3], [12.5, 1.45, 8.5], 'low');      // engine nose
  if (!K.view) return;
  if (K.model('frost_snowcat', 0, 0, 0, SNOWCAT)) return;
  const BODY = 0xe2512a;
  for (const [z0, z1] of [[6.5, 7.3], [8.5, 9.3]]) {
    K.box([12.1, 0.05, z0], [17.1, 0.95, z1], 'paint', 0x262626, { solid: false });
    for (let x = 12.15; x < 17.1; x += 0.32) K.box([x, 0.95, z0 - 0.02], [x + 0.12, 1.02, z1 + 0.02], 'metal', 0x4a4f55, { solid: false, seg: 0 });
    for (const x of [12.9, 13.9, 14.9, 15.9]) K.geo('metal', colored(at(cyl(0.34, 0.06, 16).rotateX(Math.PI / 2), x, 0.45, z0 < 7 ? z0 - 0.03 : z1 + 0.03), 0x9aa1a8));
  }
  K.box([12.5, 0.6, 6.8], [16.2, 1.7, 9.0], 'paint', BODY, { solid: false });
  K.box([12.0, 1.0, 7.3], [12.5, 1.45, 8.5], 'paint', darken(BODY, 0.2), { solid: false });
  K.box([13.4, 1.7, 6.9], [15.6, 1.95, 8.9], 'paint', BODY, { solid: false });
  for (const [a, b] of [[13.4, 13.55], [15.45, 15.6]]) for (const [c, d] of [[6.9, 7.05], [8.75, 8.9]]) K.box([a, 1.95, c], [b, 2.8, d], 'paint', BODY, { solid: false });
  K.box([13.55, 1.95, 6.95], [15.45, 2.8, 8.85], 'paint', 0x1d2c3a, { solid: false });
  K.box([13.35, 2.8, 6.85], [15.65, 2.95, 8.95], 'paint', 0xf2f2f2, { solid: false });
  cap(K, [13.35, 2.8, 6.85], [15.65, 2.95, 8.95], 0.1, -0.05);
  K.box([13.9, 2.95, 7.4], [15.1, 3.07, 8.4], 'metal', 0x2a2a2a, { solid: false });
  for (const z of [7.55, 8.25]) K.geo('glow', colored(boxAt([14.25, 3.07, z - 0.1], [14.75, 3.2, z + 0.1]), 0xffb22e));
  K.box([11.3, 0.1, 6.2], [11.55, 1.1, 9.6], 'paint', YEL, { solid: false });
  K.box([11.55, 0.1, 6.2], [11.75, 0.3, 9.6], 'metal', 0x8f979f, { solid: false });
  for (const z of [7.0, 8.8]) K.geo('metal', colored(at(cyl(0.07, 0.9, 8).rotateZ(Math.PI / 2 - 0.35), 11.95, 0.85, z), 0xb4bcc4));
  K.box([17.2, 0.15, 6.8], [17.8, 0.8, 9.0], 'paint', darken(BODY, 0.15), { solid: false });
  cap(K, [12.5, 1.0, 6.8], [13.3, 1.7, 9.0], 0.07, 0);
  K.box([15.7, 1.7, 7.0], [15.9, 1.85, 7.25], 'metal', 0x2a2a2a, { solid: false });
}

function terrace(K) {
  K.box([16, 0, 11.5], [24, 1.2, 16.5], 'wood', 0xa9805c, { kind: 'medium', uv: 2 });
  K.box([14.8, 0, 12.2], [16, 0.6, 14.2], 'wood', 0xa9805c);
  const rails = [[[16, 1.2, 11.5], [24, 2.15, 11.68]], [[23.82, 1.2, 11.68], [24, 2.15, 14.8]], [[16, 1.2, 11.68], [16.18, 2.15, 12.2]], [[16, 1.2, 14.2], [16.18, 2.15, 16.5]]];
  for (const [a, b] of rails) K.solid(a, b);
  K.solid([19.2, 1.2, 14.8], [24, 4.0, 16.5]);
  for (const [x, z] of [[18, 13.4], [21, 13.2]]) {   // tables on the deck: pedestal, top, furled parasol
    K.solid([x - 0.06, 1.2, z - 0.06], [x + 0.06, 1.88, z + 0.06], 'can');
    K.disc(x, z, 0.6, 0.09, 'can', 1.88);
    K.solid([x - 0.11, 1.97, z - 0.11], [x + 0.11, 3.6, z + 0.11], 'can');
  }
  if (!K.view) return;
  const tc = TEAM[K.team];
  cap(K, [14.8, 0, 12.2], [16, 0.6, 14.2], 0.05, 0);
  for (const [a, b] of rails) {
    const alongX = b[0] - a[0] > b[2] - a[2];
    const L = alongX ? b[0] - a[0] : b[2] - a[2];
    for (let s = 0; s < L - 0.01; s += 0.155) {
      const p = alongX ? [a[0] + s, a[1], a[2]] : [a[0], a[1], a[2] + s];
      K.box(p, alongX ? [Math.min(b[0], p[0] + 0.15), 2.05, b[2]] : [b[0], 2.05, Math.min(b[2], p[2] + 0.15)], 'wood', 0xc99a66, { solid: false, seg: 0 });
    }
    K.box([a[0] - 0.02, 2.05, a[2] - 0.02], [b[0] + 0.02, 2.17, b[2] + 0.02], 'wood', DARK, { solid: false });
    cap(K, [a[0] - 0.02, 2.05, a[2] - 0.02], [b[0] + 0.02, 2.17, b[2] + 0.02], 0.07, 0);
  }
  // snack hut: logs, shed roof with snow, serving hatch with awning, signs
  K.box([19.2, 1.2, 14.8], [24, 4.0, 16.5], 'logs', WHITE, { solid: false, uv: 1.2 });
  const r0 = [19.0, 4.0, 14.3], r1 = [24.2, 4.6, 16.9];
  K.geo('wood', colored(worldUV(face([r0[0], r0[1], r0[2]], [r1[0], r0[1], r0[2]], [r1[0], r1[1], r1[2]], [r0[0], r1[1], r1[2]], [0, -1, 0]), 1.6), DARK));
  K.geo('snow', colored(worldUV(face([r0[0], r0[1] + 0.3, r0[2]], [r1[0], r0[1] + 0.3, r0[2]], [r1[0], r1[1] + 0.3, r1[2]], [r0[0], r1[1] + 0.3, r1[2]], [0, 1, -0.3]), 4), SNOW));
  K.geo('snow', colored(worldUV(face([r0[0], r0[1], r0[2]], [r1[0], r0[1], r0[2]], [r1[0], r0[1] + 0.3, r0[2]], [r0[0], r0[1] + 0.3, r0[2]], [0, 0, -1]), 4), SNOW));
  K.box([20, 2.15, 14.72], [22.8, 3.05, 14.8], 'paint', 0x2a1d14, { solid: false });
  K.geo('glow', colored(at(panel(2.6, 0.75).rotateY(Math.PI), 21.4, 2.6, 14.7), 0x9a6a3a));
  K.box([19.9, 2.1, 14.45], [22.9, 2.18, 14.82], 'wood', 0xc99a66, { solid: false });
  for (let i = 0; i < 7; i++) {
    const x0 = 19.8 + i * 0.47, g = face([x0, 3.15, 14.0], [x0 + 0.47, 3.15, 14.0], [x0 + 0.47, 3.45, 14.8], [x0, 3.45, 14.8], [0, 1, -1]);
    K.geo('paint', colored(g, i % 2 ? 0xf6f2ea : tc));
  }
  sign(K, SIGN.bar, 21.4, 3.62, 14.76, 2.6, 0.62, 0, -1);
  sign(K, SIGN.wine, 23.3, 2.55, 14.77, 1.1, 0.4, 0, -1);
  K.geo('glow', colored(at(cyl(0.05, 0.12, 8), 21.4, 2.24, 14.6), 0xffd28a));
  lamp(K, 21.4, 2.7, 14.3, 1.6, 6);
  // tables with furled parasols
  for (const [x, z] of [[18, 13.4], [21, 13.2]]) {
    K.geo('wood', colored(at(cyl(0.62, 0.06, 18), x, 1.94, z), 0xc99a66));
    K.geo('metal', colored(at(cyl(0.05, 0.72, 8), x, 1.57, z), 0x4b4f55));
    K.geo('metal', colored(at(cyl(0.3, 0.04, 12), x, 1.22, z), 0x4b4f55));
    K.geo('metal', colored(at(cyl(0.025, 1.9, 6), x, 2.9, z), 0xd8d8d8));
    K.geo('paint', colored(at(new THREE.CylinderGeometry(0.06, 0.16, 1.2, 10), x, 3.0, z), tc));
    cap(K, [x - 0.62, 1.88, z - 0.62], [x + 0.62, 1.97, z + 0.62], 0.04, -0.12);
  }
}

function fence(K) {
  for (let x = 1.6; x <= 7.5; x += 1.95) K.round(x, 8.72, 0.08, 1.12);   // posts and two rails: shots pass between
  for (const y of [0.45, 0.88]) K.solid([1.5, y - 0.055, 8.665], [7.5, y + 0.055, 8.775], 'low');
  if (!K.view) return;
  for (let x = 1.6; x <= 7.5; x += 1.95) { K.geo('wood', colored(at(cyl(0.08, 1.12, 8), x, 0.56, 8.72), 0x7a5a40)); cap(K, [x - 0.08, 1.0, 8.64], [x + 0.08, 1.12, 8.8], 0.06, 0.02); }
  for (const y of [0.45, 0.88]) {
    K.geo('wood', colored(at(cyl(0.055, 6.0, 6).rotateZ(Math.PI / 2), 4.5, y, 8.72), 0x9a7452));
    K.geo('snow', colored(at(new THREE.BoxGeometry(5.9, 0.04, 0.09), 4.5, y + 0.07, 8.72), SNOW));
  }
}

// skis leaning on a wall: each ski is solid, in four slices that follow the lean (toward +z, dz per metre)
function skis(K, xs, z0, dz) {
  for (const x of xs) for (let i = 0; i < 4; i++) {
    const y0 = i * 0.4375, y1 = y0 + 0.4375;
    K.solid([x - 0.05, y0, z0 + dz * y0 - 0.025], [x + 0.05, y1, z0 + dz * y1 + 0.025], 'low');
  }
}

function bench(K, x0, z0) {
  K.solid([x0, 0, z0], [x0 + 2.4, 0.5, z0 + 0.5]);
  K.solid([x0 + 0.1, 0.55, z0 + 0.46], [x0 + 2.3, 0.95, z0 + 0.565]);   // backrest
  if (!K.view) return;
  if (K.model('frost_bench', x0, 0, z0, BENCH)) return;
  K.box([x0, 0, z0], [x0 + 2.4, 0.5, z0 + 0.5], 'wood', 0xb98a5e, { solid: false });
  K.box([x0 + 0.1, 0.5, z0 + 0.42], [x0 + 2.3, 0.95, z0 + 0.5], 'wood', 0xb98a5e, { solid: false });
  cap(K, [x0, 0.42, z0], [x0 + 2.4, 0.5, z0 + 0.42], 0.06, -0.02);
}

// Blender models (tools/blender/frost.py -> assets/models/frost.glb): role -> [bucket, colour, uv tile]
const PINE = { bark: ['paint', 0x5b3d27], needles: ['pine', 0x29452f, 1.5], snow: ['snow', 0xeef3fa, 4] };
const SNOWCAT = { body: ['paint', 0xe2512a], white: ['paint', 0xf2f2f2], dark: ['paint', 0x262626], metal: ['metal', 0x4a4f55], steel: ['metal', 0x9aa1a8],
  glass: ['paint', 0x1d2c3a], yellow: ['paint', YEL], glow: ['glow', 0xffb22e], rubber: ['paint', 0x1a1a1a], snow: ['snow', SNOW, 4] };
const STREETLAMP = { iron: ['metal', IRON], snow: ['snow', SNOW, 4] };
const BENCH = { wood: ['wood', 0xb98a5e, 1], iron: ['metal', IRON], snow: ['snow', SNOW, 4] };

function snowman(K, x, z, hat = true) {
  K.disc(x, z, 0.6, 0.22);                    // three snowballs as stacked octagons, the hat on top
  K.disc(x, z, 0.7, 0.83, 'can', 0.22);
  K.disc(x, z, 0.47, 0.75, 'can', 1.05);
  K.disc(x, z, 0.33, 0.5, 'can', 1.8);
  if (hat) K.solid([x - 0.24, 2.3, z - 0.24], [x + 0.24, 2.69, z + 0.24], 'can');
  if (!K.view) return;
  const tc = TEAM[K.team];
  if (K.model(hat ? 'frost_snowman_hat' : 'frost_snowman', x, 0, z, { snow: ['snow', SNOW, 4], coal: ['paint', 0x151515], carrot: ['paint', 0xf07a1e],
    scarf: ['paint', tc], twig: ['wood', 0x4b3424, 1], hat: ['paint', 0x1d1d1d], band: ['paint', 0x8a1a1a] })) return;
  for (const [r, y] of [[0.72, 0.62], [0.52, 1.45], [0.36, 2.0]]) K.geo('snow', colored(at(new THREE.SphereGeometry(r, 22, 14), x, y, z), SNOW));
  K.geo('paint', colored(at(new THREE.ConeGeometry(0.06, 0.32, 8).rotateX(-Math.PI / 2), x, 2.0, z - 0.5), 0xf07a1e));
  for (const dx of [-0.13, 0.13]) K.geo('paint', colored(at(new THREE.SphereGeometry(0.045, 8, 6), x + dx, 2.1, z - 0.32), 0x151515));
  for (const y of [1.3, 1.5, 1.7]) K.geo('paint', colored(at(new THREE.SphereGeometry(0.05, 8, 6), x, y, z - Math.sqrt(0.27 - (y - 1.45) ** 2) - 0.01), 0x151515));
  K.geo('paint', colored(at(new THREE.TorusGeometry(0.36, 0.08, 8, 22).rotateX(Math.PI / 2), x, 1.8, z), tc));
  K.geo('paint', colored(boxAt([x + 0.12, 1.25, z - 0.4], [x + 0.3, 1.8, z - 0.3]), tc));
  if (hat) {
    K.geo('paint', colored(at(cyl(0.36, 0.04, 18), x, 2.3, z), 0x1d1d1d));
    K.geo('paint', colored(at(cyl(0.24, 0.38, 18), x, 2.5, z), 0x1d1d1d));
  }
  for (const d of [-1, 1]) K.geo('wood', colored(at(cyl(0.03, 0.95, 5).rotateZ(d * 1.05), x + d * 0.85, 1.7, z), 0x4b3424));
}

function firewood(K, min, max) {
  K.box(min, max, 'firewood', WHITE, { kind: 'medium', uv: 2 });
  for (const x of [min[0] - 0.12, max[0]]) K.box([x, 0, min[2] - 0.05], [x + 0.12, max[1] + 0.25, max[2] + 0.05], 'logs', WHITE, { kind: 'medium' });
  K.box([min[0] - 0.2, max[1] + 0.25, min[2] - 0.2], [max[0] + 0.2, max[1] + 0.33, max[2] + 0.2], 'wood', DARK, { kind: 'roof' });
  if (!K.view) return;
  cap(K, [min[0] - 0.2, max[1] + 0.25, min[2] - 0.2], [max[0] + 0.2, max[1] + 0.33, max[2] + 0.2], 0.16, 0);
}

function signpost(K, x, z) {
  K.round(x, z, 0.09, 2.7);
  for (const [y, dir] of [[1.98, -1], [1.58, 1]]) K.solid([x + dir * 0.82 - 0.75, y - 0.19, z - 0.11], [x + dir * 0.82 + 0.75, y + 0.19, z + 0.11], 'low');
  K.solid([x - 0.11, 1.0, z - 1.57], [x + 0.11, 1.37, z - 0.07], 'low');
  if (!K.view) return;
  K.geo('wood', colored(at(cyl(0.09, 2.7, 8), x, 1.35, z), 0x6e4a30));
  for (const [y, dir] of [[1.98, -1], [1.58, 1]]) for (const e of [0.07, 1.57]) K.geo('wood', colored(boxAt([x + dir * e - 0.01, y - 0.19, z - 0.11], [x + dir * e + 0.01, y + 0.19, z + 0.11]), 0x6e4a30));
  K.geo('wood', colored(boxAt([x - 0.11, 1.0, z - 1.58], [x + 0.11, 1.37, z - 1.56]), 0x6e4a30));
  cap(K, [x - 0.1, 2.6, z - 0.1], [x + 0.1, 2.7, z + 0.1], 0.06, 0.02);
  // arrows: to the lift (west), to the rink (south), to the piste (east)
  // (cells point right; the *L cells point left: a sign seen from behind shows the other cell)
  for (const [R, Lf, y, dir] of [[SIGN.lift, SIGN.liftL, 1.98, -1], [SIGN.piste, SIGN.pisteL, 1.58, 1], [SIGN.rink, SIGN.rinkL, 1.18, 0]]) {
    if (dir) {
      K.geo('sign', at(panel(1.5, 0.38, signUV(dir > 0 ? Lf : R)).rotateY(Math.PI), x + dir * 0.82, y, z - 0.11));
      K.geo('sign', at(panel(1.5, 0.38, signUV(dir > 0 ? R : Lf)), x + dir * 0.82, y, z + 0.11));
    } else {
      K.geo('sign', at(panel(1.5, 0.38, signUV(Lf)).rotateY(-Math.PI / 2), x - 0.11, y, z - 0.82));
      K.geo('sign', at(panel(1.5, 0.38, signUV(R)).rotateY(Math.PI / 2), x + 0.11, y, z - 0.82));
    }
  }
}

function streetLamp(K, x, z) {
  K.disc(x, z, 0.16, 0.4);
  K.round(x, z, 0.085, 3.4);
  if (!K.view) return;
  if (K.model('frost_streetlamp', x, 0, z, STREETLAMP)) {
    lantern(K, x, 3.45, z, false);
    cap(K, [x - 0.2, 3.72, z - 0.2], [x + 0.2, 3.76, z + 0.2], 0.06, 0);
    return;
  }
  K.geo('metal', colored(at(cyl(0.08, 3.2, 8), x, 1.6, z), IRON));
  K.geo('metal', colored(at(cyl(0.16, 0.4, 10), x, 0.2, z), IRON));
  lantern(K, x, 3.45, z, false);
  cap(K, [x - 0.2, 3.72, z - 0.2], [x + 0.2, 3.76, z + 0.2], 0.06, 0);
}

function tree(K, x, z, h, r, seed) {
  // hitbox: the trunk, then slices whose width follows the stacked cones (see pine())
  const rad = (y) => {
    let m = 0;
    for (let i = 0; i < 4; i++) {
      const k = i / 4, tr = r * (1 - k * 0.72), th = h * (0.36 - k * 0.04), b = h * (0.14 + k * 0.62);
      if (y >= b && y <= b + th) m = Math.max(m, tr * (1 - (y - b) / th));
    }
    return m;
  };
  const top = h * 0.88;
  K.round(x, z, r * 0.1, h * 0.14);
  for (let y = h * 0.14; y < top - 0.05;) {
    const y1 = Math.min(top, y + 0.75), rr = rad(y + (y1 - y) * 0.6) * 0.97;
    if (rr > 0.3) K.disc(x, z, rr, y1 - y, 'can', y);
    else K.solid([x - Math.max(rr, 0.1), y, z - Math.max(rr, 0.1)], [x + Math.max(rr, 0.1), y1, z + Math.max(rr, 0.1)], 'can');
    y = y1;
  }
  if (!K.view) return;
  if (K.model(seed % 2 ? 'frost_pine_a' : 'frost_pine_b', x, 0, z, PINE, seed * 1.3, [r / 1.25, h / 6, r / 1.25])) return;
  for (const g of pine(x, 0, z, h, r, seed)) K.geo('pine', g);
}

function pylonBase(K) {
  K.round(20.5, 0, 0.36, 14);
  K.box([19.85, 0, -0.65], [21.15, 0.9, 0.65], 'stone', 0xc9c4ba);
  if (K.view) cap(K, [19.85, 0, -0.65], [21.15, 0.9, 0.65], 0.1, 0);
}

function perimeter(K) {
  for (const [a, b] of [[[-31, 0, 19.6], [-10.2, WALL_H, 21]], [[10.2, 0, 19.6], [31, WALL_H, 21]], [[-31, 0, 0], [-29.6, WALL_H, 19.6]], [[29.6, 0, 0], [31, WALL_H, 19.6]]]) K.solid(a, b, 'tall');
  if (!K.view) return;
  const rnd = lcg(K.team ? 77 : 41);
  const logs = (x0, z0, x1, z1) => {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 0.3);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, h = 3.22 + rnd() * 0.2, r = 0.14 + rnd() * 0.03;
      K.geo('logs', colored(at(new THREE.CylinderGeometry(r, r, h, 7, 1, true), x, h / 2, z), new THREE.Color(0xd8cbbd).offsetHSL(0, 0, (rnd() - 0.5) * 0.08).getHex()));
      K.geo('logs', colored(at(new THREE.ConeGeometry(r, 0.3, 7, 1, true), x, h + 0.15, z), 0xbfae9c));
      K.geo('snow', colored(at(new THREE.SphereGeometry(r * 1.05, 6, 2, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.7, 1), x, h + 0.12, z), SNOW));
    }
    const inx = x0 === x1 ? -Math.sign(x0) * 0.2 : 0, inz = z0 === z1 ? -Math.sign(z0) * 0.2 : 0;
    for (const y of [0.9, 2.3]) {
      const g = new THREE.BoxGeometry(L, 0.16, 0.1).rotateY(-Math.atan2(z1 - z0, x1 - x0)).translate((x0 + x1) / 2 + inx, y, (z0 + z1) / 2 + inz);
      K.geo('wood', colored(worldUV(g, 1.6), 0x8a6a4e));
    }
  };
  logs(-30, 19.75, -10.3, 19.75); logs(10.3, 19.75, 30, 19.75);
  // a snowy walkway behind the palisade, flush with the top of its hitbox
  for (const [a, b] of [[[-31, 3.08, 19.85], [-10.2, 3.22, 21]], [[10.2, 3.08, 19.85], [31, 3.22, 21]], [[-31, 3.08, 0], [-29.85, 3.22, 19.85]], [[29.85, 3.08, 0], [31, 3.22, 19.85]]]) {
    K.box(a, b, 'wood', 0x8a6a4e, { solid: false, uv: 1.6 });
    cap(K, a, b, 0.05, 0);
  }
  logs(-29.75, 0, -29.75, 19.6); logs(29.75, 0, 29.75, 19.6);
  sign(K, SIGN.avalanche, -29.5, 1.8, 3.2, 2.0, 0.5, 1, 0, false);
}

function layout(K) {
  for (const s of [1, -1]) {
    K.s = s;
    lodge(K); woodshed(K); hut(K); fort(K); snowcat(K); terrace(K); fence(K); perimeter(K); pylonBase(K);
    bench(K, -5.2, 7.4);
    snowman(K, -9.6, 12.2); snowman(K, 9.7, 11.4, false);
    firewood(K, [-6, 0, 9.6], [-3, 1.4, 10.6]);
    firewood(K, [22, 0, 3.4], [26, 1.5, 4.4]);
    signpost(K, -1.4, 11.6);
    streetLamp(K, -1.6, 7.6); streetLamp(K, 12.6, 3.2);
    tree(K, -27, 14.6, 6.4, 1.3, s > 0 ? 3 : 4); tree(K, 27, 8.2, 5.8, 1.2, s > 0 ? 5 : 6);
  }
  K.s = 1;
  gazebo(K);
}

function gazebo(K) {
  K.box([-3, 0, -3], [3, 0.6, 3], 'stone', 0xd6d0c4, { kind: 'low', uv: 2.4 });
  const posts = [];
  for (const a of [-2.85, 2.85]) for (const b of [-2.85, -1, 1, 2.85]) { posts.push([a, b]); if (Math.abs(b) < 2) posts.push([b, a]); }
  for (const [x, z] of posts) K.box([x - 0.13, 0.6, z - 0.13], [x + 0.13, 3.4, z + 0.13], 'paint', TRIM, { kind: 'tall', seg: 0 });
  const rails = [];
  for (const a of [-2.85, 2.85]) for (const [b0, b1] of [[-2.72, -1.13], [1.13, 2.72]]) { rails.push([[b0, 0.6, a - 0.05], [b1, 1.5, a + 0.05]]); rails.push([[a - 0.05, 0.6, b0], [a + 0.05, 1.5, b1]]); }
  for (const [a, b] of rails) K.solid(a, b);
  K.solid([-3.4, 3.4, -3.4], [3.4, 3.75, 3.4], 'roof');
  K.solid([-0.15, 2.88, -0.15], [0.15, 3.4, 0.15], 'can');      // lantern under the roof
  if (!K.view) return;
  K.box([-3.05, 0.55, -3.05], [3.05, 0.66, 3.05], 'wood', 0xb98a5e, { solid: false });
  for (const [a, b] of rails) {
    const alongX = b[0] - a[0] > b[2] - a[2], L = alongX ? b[0] - a[0] : b[2] - a[2];
    for (let s = 0.08; s < L - 0.04; s += 0.14) {
      const p = alongX ? [a[0] + s, 0.66, a[2] + 0.02] : [a[0] + 0.02, 0.66, a[2] + s];
      K.geo('paint', colored(at(cyl(0.035, 0.78, 6), p[0] + (alongX ? 0 : 0.03), 1.05, p[2] + (alongX ? 0.03 : 0)), TRIM));
    }
    K.box([a[0] - 0.02, 1.42, a[2] - 0.02], [b[0] + 0.02, 1.52, b[2] + 0.02], 'paint', TRIM, { solid: false });
    K.box([a[0] + 0.01, 0.6, a[2] + 0.01], [b[0] - 0.01, 1.42, b[2] - 0.01], 'paint', darken(TRIM, 0.12), { solid: false });
    cap(K, [a[0] - 0.02, 1.42, a[2] - 0.02], [b[0] + 0.02, 1.52, b[2] + 0.02], 0.05, 0);
  }
  K.box([-3.4, 3.4, -3.4], [3.4, 3.6, 3.4], 'wood', DARK, { solid: false });
  pyramid(K, 3.65, 3.6, 5.6, 0.28);
  K.geo('metal', colored(at(cyl(0.04, 1.1, 6), 0, 6.3, 0), IRON));
  K.geo('metal', colored(at(new THREE.BoxGeometry(0.9, 0.22, 0.02), 0.2, 6.65, 0), IRON));
  K.geo('metal', colored(at(new THREE.ConeGeometry(0.1, 0.3, 4).rotateZ(Math.PI / 2), -0.35, 6.65, 0), IRON));
  K.geo('metal', colored(at(cyl(0.012, 0.55, 4), 0, 3.12, 0), IRON));
  lantern(K, 0, 3.12, 0);
  for (const [x, z] of [[-1.2, -1.6], [1.4, 0.8]]) K.geo('snow', colored(at(new THREE.SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.18, 1), x, 0.66, z), SNOW));
}

// ------------------------------------------------------------------ arena
export function createFrostpass() {
  const occ = new Occluders();
  occ.bounds = { minX: -HX, maxX: HX, minZ: -HZ, maxZ: HZ };
  layout(new Kit(occ, false));
  const spawns = [];
  const V = (x, z) => new THREE.Vector3(x, 0, z);
  for (const [x, z] of [[0, 16.4], [-2.4, 16.4], [2.4, 16.4], [-4.8, 16.4], [4.8, 16.4], [-7.2, 16.2], [7.2, 16.2], [-3.6, 12.8], [3.6, 12.8]]) {
    spawns.push({ team: 0, pos: V(x, z), yaw: 0 });
    spawns.push({ team: 1, pos: V(-x, -z), yaw: Math.PI });
  }
  spawns.forEach((s, i) => { s.index = i; });
  return { occluders: occ, shapes: [], spawns, field: { halfX: HX, halfZ: HZ, wallH: WALL_H } };
}

// ------------------------------------------------------------------ view
const MATS = new WeakMap();
function frostMaterials() {
  if (MATS.has(frostMaterials)) return MATS.get(frostMaterials);
  const T = textures();
  const std = (o) => bakedMaterial(new THREE.MeshStandardMaterial(o));
  const m = {
    snow: std({ map: T.snow, vertexColors: true, roughness: 0.8 }),
    ice: std({ map: T.ice, vertexColors: true, roughness: 0.12 }),
    logs: std({ map: T.logs, vertexColors: true, roughness: 0.86 }),
    wood: std({ map: T.planks, vertexColors: true, roughness: 0.8 }),
    stone: std({ map: T.stone, vertexColors: true, roughness: 0.93 }),
    firewood: std({ map: T.firewood, vertexColors: true, roughness: 0.9 }),
    paint: std({ vertexColors: true, roughness: 0.45 }),
    metal: std({ vertexColors: true, roughness: 0.4, metalness: 0.5 }),
    pine: std({ map: T.needles, vertexColors: true, roughness: 0.92 }),
    sign: std({ map: T.signs, roughness: 0.75, alphaTest: 0.5 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    sky: new THREE.MeshBasicMaterial({ map: T.sky, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false }),
    pano: new THREE.MeshBasicMaterial({ map: T.pano, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, toneMapped: false }),
    flakes: new THREE.PointsMaterial({ color: 0xffffff, map: T.dot, size: 0.08, transparent: true, opacity: 0.9, depthWrite: false }),
    chairFrame: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.49, metalness: 0.22 }),
    chairSeat: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 }),
  };
  MATS.set(frostMaterials, m);
  return m;
}

export function buildFrostpassView(arena) {
  const M = frostMaterials();
  const group = new THREE.Group();
  group.name = 'arena';
  const scratch = new Occluders();
  const K = new Kit(scratch, true);
  K.lamps = [];
  layout(K);
  const B = K.b;
  ground(B);
  pond(B);
  terrain(B);
  forest(B);
  const lift = chairlift(B, M);
  buildBuckets(group, B, M, { lamps: K.lamps, boxes: scratch.boxes, ao: boxAO(scratch.boxes) }, {
    cast: { ice: false, sign: false, glow: false }, unlit: ['glow'],
  });
  group.add(lift.root);
  const sky = skyDome(M.sky);
  const pano = new THREE.Mesh(new THREE.CylinderGeometry(170, 170, 96, 64, 1, true).translate(0, 34, 0), M.pano);
  pano.renderOrder = -1;
  pano.frustumCulled = false;
  sky.add(pano);
  group.add(sky);
  const snow = weather({ count: 2200, box: [-36, 36, -1, 19, -26, 26], speed: 0.9, drift: 1.4, seed: 5, material: M.flakes });
  group.add(snow.root);
  const update = (dt, t) => { snow.update(t); lift.update(t); };
  const env = {
    background: 0xcfe2f6, fog: { color: 0xdbe8f5, near: 18, far: 162 }, exposure: 0.91,
    hemi: { sky: 0xb9d3ff, ground: 0xeef2f8, intensity: 1.15 },
    sun: { color: 0xfff3e0, intensity: 3.1, dir: SUN_DIR, dist: 80, box: [-30, 30, 30, -19], near: 35, far: 140, bias: -0.0005, normalBias: 0.04, needsShadow: true, key: true },
    fill: { color: 0xc4d6ff, intensity: 0.25, pos: [-40, 20, -10] },
    lamps: [],
    decalAmbient: 1,
  };
  group.userData = { lampSpots: [], sky, field: arena.field, sunDir: SUN_DIR, env, paintable: [M.snow, M.ice, M.wood], update };
  return group;
}

// trampled paths between the doors, the hut, the terrace and the pond
const PATHS = [[[0, 17], [0, 7.4]], [[0, 13.2], [-9, 11.8], [-17.2, 8]], [[0, 13.2], [8, 13.8], [14.8, 13.2]], [[-14.6, 15.4], [-7, 14]], [[-21, 5], [-19.5, 1.5], [-12, -0.5]], [[13, 9.8], [12.5, 4], [10.5, 0.5]]];
function segDist(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}
function pathDist(x, z) {
  let d = Infinity;
  for (const p of PATHS) for (let i = 0; i < p.length - 1; i++) d = Math.min(d, segDist(x, z, p[i], p[i + 1]), segDist(-x, -z, p[i], p[i + 1]));
  const e = Math.hypot(x / (POND.rx + 1.3), z / (POND.rz + 1.3));
  return Math.min(d, Math.abs(e - 1) * 7);
}
function ground(B) {
  const g = new THREE.PlaneGeometry(HX * 2, HZ * 2, HX * 4, HZ * 4).rotateX(-Math.PI / 2);
  worldUV(g, 4);
  const trod = new THREE.Color(0xc3d3e2), snow = new THREE.Color(SNOW);
  setColor(g, (c, x, y, z) => {
    const k = 1 - ss(0.4, 1.5, pathDist(x, z) + 0.35 * Math.sin(x * 2.1) * Math.sin(z * 1.7));
    c.copy(snow).lerp(trod, k * 0.9).multiplyScalar(0.985 + 0.015 * Math.sin(x * 0.9 + z * 0.4));
  });
  B.push('snow', g);
}
function pond(B) {
  const shape = (x, z) => { const a = Math.atan2(z, x); return 1 + 0.035 * Math.sin(a * 5) + 0.02 * Math.sin(a * 11); };
  const g = new THREE.CircleGeometry(1, 96).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), k = shape(x, z); p.setXYZ(i, x * POND.rx * k, 0.012, z * POND.rz * k); }
  worldUV(g, 9);
  setColor(g, (c, x, y, z) => c.set(WHITE).lerp(new THREE.Color(0xe6f0f6), ss(0.7, 1, Math.hypot(x / POND.rx, z / POND.rz))));
  B.push('ice', g);
  const r = new THREE.RingGeometry(0.975, 1.07, 120, 2).rotateX(-Math.PI / 2);
  const q = r.attributes.position;
  for (let i = 0; i < q.count; i++) {
    const x = q.getX(i), z = q.getZ(i), k = shape(x, z), rr = Math.hypot(x, z), a = Math.atan2(z, x);
    const lump = rr > 0.99 && rr < 1.06 ? 0.07 + 0.05 * Math.sin(a * 37) * Math.sin(a * 13) : 0.012;
    q.setXYZ(i, x * POND.rx * k, lump, z * POND.rz * k);
  }
  r.computeVertexNormals();
  worldUV(r, 4);
  B.push('snow', colored(r, SNOW));
}
// the snow banks outside the palisade, with a lane cut for the chairlift
function groundH(x, z) {
  const dx = Math.max(Math.abs(x) - HX, 0), dz = Math.max(Math.abs(z) - HZ, 0), d = Math.hypot(dx, dz);
  if (d <= 0) return 0;
  let h = Math.min(d, 1.5) * 0.8 + Math.max(0, d - 1.5) * 0.3 + (Math.sin(x * 0.21) * Math.cos(z * 0.17) + Math.sin(x * 0.07 + z * 0.05)) * Math.min(1, d / 6) * 1.2;
  if (Math.abs(x) > HX) { const lane = x < 0 ? (-x - HX) * 0.16 : -0.4; h = lane + (h - lane) * ss(3.5, 9, Math.abs(z)); }
  return h;
}
function terrain(B) {
  const S = 2, X = 92, Z = 82, nx = X / S, nz = Z / S, pos = [], idx = [];
  for (let j = 0; j <= nz * 2; j++) for (let i = 0; i <= nx * 2; i++) { const x = -X + i * S, z = -Z + j * S; pos.push(x, groundH(x, z), z); }
  const W = nx * 2 + 1, inside = (x, z) => Math.abs(x) <= HX && Math.abs(z) <= HZ;
  for (let j = 0; j < nz * 2; j++) for (let i = 0; i < nx * 2; i++) {
    const x0 = -X + i * S, z0 = -Z + j * S;
    if (inside(x0, z0) && inside(x0 + S, z0) && inside(x0, z0 + S) && inside(x0 + S, z0 + S)) continue;
    const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  worldUV(g, 4);
  B.push('snow', colored(g, (c, x, y, z) => c.set(SNOW).multiplyScalar(0.97 + 0.03 * Math.sin(x * 0.3) * Math.cos(z * 0.23))));
}
function forest(B) {
  const rnd = lcg(19);
  for (let n = 0, tries = 0; n < 150 && tries < 3000; tries++) {
    const x = (rnd() - 0.5) * 176, z = (rnd() - 0.5) * 156;
    const dx = Math.max(Math.abs(x) - HX, 0), dz = Math.max(Math.abs(z) - HZ, 0), d = Math.hypot(dx, dz);
    if (d < 8 || d > 54 || rnd() > 1.2 - d / 54) continue;
    if (Math.abs(x) > HX - 2 && Math.abs(z) < 7.5) continue;                      // lift lane
    if (Math.abs(x) < 13 && Math.abs(z) > 17 && Math.abs(z) < 28) continue;      // lodges
    const h = 6.5 + rnd() * 5.5;
    for (const g of pine(x, groundH(x, z) - 0.3, z, h, h * 0.2, n + 50)) B.push('pine', g);
    n++;
  }
}

// chairlift across the valley (east-west, rising to the west): pylons, cables, moving chairs
const PYLONS = [-66, -46, -20.5, 20.5, 46, 66];
const cableTop = (x) => 9.6 - 0.07 * x;
function cableY(x) {
  for (let i = 0; i < PYLONS.length - 1; i++) {
    const a = PYLONS[i], b = PYLONS[i + 1];
    if (x >= a && x <= b) { const t = (x - a) / (b - a); return cableTop(a) + (cableTop(b) - cableTop(a)) * t - 0.6 * 4 * t * (1 - t) * (b - a) / 40; }
  }
  return cableTop(x);
}
function chairGeometry() {
  const model = modelParts('frost_lift');
  if (model) {
    // All fixed colours share one mesh. Only the painted shell varies per chair.
    const palette = { rubber: 0x233145, steel: 0x98a6b5, snow: 0xf6fcff, amber: 0xffae24 };
    const pieces = model.filter(([role]) => role !== 'shell')
      .map(([role, geo]) => setColor(geo.clone(), palette[role]));
    const shell = model.find(([role]) => role === 'shell')[1].clone();
    shell.userData = {};
    return { frame: mergeGeometries(pieces), seat: shell };
  }
  const parts = (list) => mergeBoxes(list.map(([a, b]) => boxAt(a, b)));
  const frame = parts([[[-0.04, -2.3, 0.18], [0.04, 0, 0.26]], [[-0.7, -2.45, -0.04], [-0.64, -1.9, 0.26]], [[0.64, -2.45, -0.04], [0.7, -1.9, 0.26]], [[-0.7, -1.98, -0.5], [0.7, -1.92, -0.44]], [[-0.55, -2.86, -0.6], [0.55, -2.8, -0.5]], [[-0.04, -2.3, 0.18], [0.04, -2.26, 0.26]]]);
  const seat = parts([[[-0.64, -2.45, -0.26], [0.64, -2.36, 0.24]], [[-0.64, -2.36, 0.16], [0.64, -1.86, 0.24]]]);
  return { frame: setColor(frame, 0x3b4048), seat };
}
function chairlift(B, M) {
  const LZ = 1.3, STEEL = 0x8a929b;
  for (const px of PYLONS) {
    const base = Math.abs(px) > HX ? groundH(px, 0) - 0.3 : 0.9, top = cableTop(px) + 0.55;
    B.push('metal', colored(at(new THREE.CylinderGeometry(0.26, 0.36, top - base, 10), px, (base + top) / 2, 0), STEEL));
    B.push('metal', colored(boxAt([px - 0.18, top - 0.1, -2.0], [px + 0.18, top + 0.22, 2.0]), STEEL));
    B.push('paint', colored(boxAt([px - 0.02, top - 2.2, -0.3], [px + 0.02, top - 1.7, 0.3]), YEL));
    for (const z of [-LZ, LZ]) {
      B.push('metal', colored(boxAt([px - 1.2, top - 0.31, z - 0.07], [px + 1.2, top - 0.095, z + 0.07]), 0x4b5158));
      // Wheel rims meet the top of the cable. The hubs face the valley.
      const side = Math.sign(z);
      for (const dx of [-0.8, -0.27, 0.27, 0.8]) {
        const y = cableY(px + dx) + 0.183;
        B.push('metal', colored(at(cyl(0.15, 0.125, 12).rotateX(Math.PI / 2), px + dx, y, z), 0x252c39));
        B.push('metal', colored(at(cyl(0.096, 0.153, 10).rotateX(Math.PI / 2), px + dx, y, z), STEEL));
        B.push('paint', colored(at(cyl(0.048, 0.04, 8).rotateX(Math.PI / 2), px + dx, y, z + side * 0.087), YEL));
      }
      const brace = boxAt([-0.055, -0.82, -0.062], [0.055, 0.82, 0.062]);
      B.push('metal', colored(at(brace.rotateX(side * 0.86), px, top - 0.63, side * 0.77), STEEL));
      B.push('paint', colored(at(boxAt([-0.18,-0.13,-0.13], [0.18,0.13,0.13]), px, top + 0.04, side * 1.94), YEL));
    }
    if (Math.abs(px) > HX) B.push('stone', colored(boxAt([px - 0.7, base - 1, -0.7], [px + 0.7, base + 0.45, 0.7]), 0xc9c4ba));
  }
  for (const z of [-LZ, LZ]) {
    const pts = [];
    for (let x = -72; x <= 72; x += 2) pts.push(new THREE.Vector3(x, cableY(x), z));
    B.push('metal', colored(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, 0.035, 5), 0x2a2d31));
  }
  const { frame, seat } = chairGeometry();
  const N = 12, LEN = PYLONS[PYLONS.length - 1] - PYLONS[0], spacing = LEN / N, speed = 2.2;
  const frames = new THREE.InstancedMesh(frame, M.chairFrame, N * 2), seats = new THREE.InstancedMesh(seat, M.chairSeat, N * 2);
  const cols = [TEAM[0], TEAM[1], YEL];
  for (let i = 0; i < N * 2; i++) seats.setColorAt(i, new THREE.Color(cols[i % 3]));
  const root = new THREE.Group();
  root.name = 'chairlift';
  for (const m of [frames, seats]) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; root.add(m); }
  const pos = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), one = new THREE.Vector3(1, 1, 1), mat = new THREE.Matrix4();
  const update = (t) => {
    for (let i = 0; i < N * 2; i++) {
      const up = i < N, k = i % N, s = (k * spacing + t * speed) % LEN;
      const x = up ? PYLONS[PYLONS.length - 1] - s : PYLONS[0] + s;
      pos.set(x, cableY(x), up ? -LZ : LZ);
      e.set(0.028 * Math.sin(t * 1.3 + i * 1.7), up ? Math.PI / 2 : -Math.PI / 2, 0.013 * Math.sin(t * 0.87 + i));
      q.setFromEuler(e);
      mat.compose(pos, q, one);
      frames.setMatrixAt(i, mat);
      seats.setMatrixAt(i, mat);
    }
    frames.instanceMatrix.needsUpdate = true;
    seats.instanceMatrix.needsUpdate = true;
  };
  update(0);
  return { root, update };
}
function mergeBoxes(gs) {
  const pos = [], nor = [];
  for (const g of gs) { const n = g.toNonIndexed(); pos.push(...n.attributes.position.array); nor.push(...n.attributes.normal.array); }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return out;
}

// ------------------------------------------------------------------ textures
function textures() {
  const T = {};
  const wrapped = (w, h, x, y, r, fn) => { for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) if (x + dx > -r && x + dx < w + r && y + dy > -r && y + dy < h + r) fn(x + dx, y + dy); };
  const blob = (g, x, y, r, col) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
  T.snow = canvasTexture(512, 512, (g, w, h) => {
    const rnd = lcg(21);
    g.fillStyle = '#f1f4f9'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 220; i++) { const x = rnd() * w, y = rnd() * h, r = 14 + rnd() * 60, col = rnd() > 0.5 ? `rgba(196,210,232,${0.16 + rnd() * 0.18})` : `rgba(255,255,255,${0.3 + rnd() * 0.3})`; wrapped(w, h, x, y, r, (X, Y) => blob(g, X, Y, r, col)); }
    for (let i = 0; i < 40; i++) { const y = rnd() * h; g.strokeStyle = `rgba(185,200,225,${0.08 + rnd() * 0.08})`; g.lineWidth = 2 + rnd() * 3; g.beginPath(); for (let x = -10; x <= w + 10; x += 16) g.lineTo(x, y + Math.sin(x * 0.03 + i) * 6); g.stroke(); }
    for (let i = 0; i < 3000; i++) { g.fillStyle = rnd() > 0.75 ? 'rgba(150,172,205,0.28)' : 'rgba(255,255,255,0.95)'; g.fillRect(rnd() * w, rnd() * h, 1.3, 1.3); }
  });
  T.ice = canvasTexture(1024, 1024, (g, w, h) => {
    const rnd = lcg(5);
    g.fillStyle = '#9fc8de'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) { const x = rnd() * w, y = rnd() * h, r = 40 + rnd() * 150, col = rnd() > 0.45 ? `rgba(70,128,165,${0.1 + rnd() * 0.18})` : `rgba(225,242,250,${0.2 + rnd() * 0.25})`; wrapped(w, h, x, y, r, (X, Y) => blob(g, X, Y, r, col)); }
    for (let i = 0; i < 70; i++) {   // cracks
      let x = rnd() * w, y = rnd() * h, a = rnd() * 6.3;
      g.strokeStyle = `rgba(240,250,255,${0.25 + rnd() * 0.35})`; g.lineWidth = 0.8 + rnd() * 1.4;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 14; k++) { a += (rnd() - 0.5) * 1.1; x += Math.cos(a) * 18; y += Math.sin(a) * 18; g.lineTo(x, y); }
      g.stroke();
    }
    for (let i = 0; i < 90; i++) {   // skate marks
      const cx = rnd() * w, cy = rnd() * h, r = 120 + rnd() * 420, a0 = rnd() * 6.3;
      g.strokeStyle = `rgba(255,255,255,${0.12 + rnd() * 0.18})`; g.lineWidth = 0.7 + rnd();
      g.beginPath(); g.arc(cx, cy, r, a0, a0 + 0.3 + rnd() * 0.6); g.stroke();
    }
    for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(255,255,255,${0.2 + rnd() * 0.5})`; g.fillRect(rnd() * w, rnd() * h, 1.5, 1.5); }
  });
  T.logs = canvasTexture(512, 512, (g, w, h) => {
    const rnd = lcg(8), n = 4, lh = h / n;
    for (let i = 0; i < n; i++) {
      const y = i * lh, gr = g.createLinearGradient(0, y, 0, y + lh);
      gr.addColorStop(0, '#3d2617'); gr.addColorStop(0.1, '#8d6440'); gr.addColorStop(0.45, '#b38452'); gr.addColorStop(0.8, '#8a5f3a'); gr.addColorStop(0.95, '#4a2f1c'); gr.addColorStop(1, '#e8e2d6');
      g.fillStyle = gr; g.fillRect(0, y, w, lh);
      for (let k = 0; k < 16; k++) { const yy = y + lh * (0.15 + rnd() * 0.7); g.strokeStyle = `rgba(60,36,18,${0.1 + rnd() * 0.15})`; g.lineWidth = 1 + rnd() * 1.5; g.beginPath(); for (let x = 0; x <= w; x += 32) g.lineTo(x, yy + Math.sin(x * 0.02 + k) * 2); g.stroke(); }
      for (let k = 0; k < 3; k++) { const x = rnd() * w, yy = y + lh * (0.3 + rnd() * 0.4); g.fillStyle = 'rgba(55,32,16,0.55)'; g.beginPath(); g.ellipse(x, yy, 7 + rnd() * 6, 4, 0, 0, 7); g.fill(); }
      g.fillStyle = 'rgba(230,224,212,0.9)'; g.fillRect(0, y + lh - 5, w, 5);
    }
  });
  T.planks = canvasTexture(512, 512, (g, w, h) => {
    const rnd = lcg(9), n = 10, bh = h / n;
    for (let i = 0; i < n; i++) {
      g.fillStyle = `hsl(${26 + rnd() * 6}, ${38 + rnd() * 10}%, ${50 + rnd() * 10}%)`; g.fillRect(0, i * bh, w, bh);
      for (let k = 0; k < 7; k++) { const y = i * bh + rnd() * bh; g.strokeStyle = `rgba(70,42,20,${0.08 + rnd() * 0.12})`; g.lineWidth = 1; g.beginPath(); for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x * 0.03 + k + i) * 1.6); g.stroke(); }
      g.fillStyle = 'rgba(40,24,12,0.65)'; g.fillRect(0, i * bh, w, 2);
      for (const x of [rnd() * 60, 250 + rnd() * 60]) { g.fillStyle = 'rgba(40,40,40,0.7)'; g.fillRect(x, i * bh + 6, 3, 3); g.fillRect(x, i * bh + bh - 9, 3, 3); }
    }
  });
  T.stone = canvasTexture(512, 512, (g, w, h) => {
    const rnd = lcg(12);
    g.fillStyle = '#e9e4da'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1600; i++) { g.fillStyle = `rgba(${rnd() > 0.5 ? '120,110,95' : '255,255,255'},${rnd() * 0.12})`; g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 4, 2 + rnd() * 4); }
    for (let i = 0; i < 16; i++) {
      const x = rnd() * w, y = rnd() * h, rx = 16 + rnd() * 26, ry = 10 + rnd() * 14;
      wrapped(w, h, x, y, rx + 4, (X, Y) => {
        g.fillStyle = 'rgba(110,100,88,0.55)'; g.beginPath(); g.ellipse(X, Y, rx + 3, ry + 3, 0, 0, 7); g.fill();
        g.fillStyle = `hsl(${30 + rnd() * 20}, 8%, ${55 + rnd() * 15}%)`; g.beginPath(); g.ellipse(X, Y, rx, ry, 0, 0, 7); g.fill();
      });
    }
  });
  T.firewood = canvasTexture(512, 512, (g, w, h) => {
    const rnd = lcg(14);
    g.fillStyle = '#24170d'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 240; i++) {
      const x = rnd() * w, y = rnd() * h, r = 16 + rnd() * 18;
      wrapped(w, h, x, y, r, (X, Y) => {
        g.fillStyle = '#4a3020'; g.beginPath(); g.arc(X, Y, r, 0, 7); g.fill();
        g.fillStyle = `hsl(${32 + rnd() * 8}, 45%, ${62 + rnd() * 10}%)`; g.beginPath(); g.arc(X, Y, r * 0.84, 0, 7); g.fill();
        g.strokeStyle = 'rgba(130,85,45,0.45)'; g.lineWidth = 1;
        for (let k = 0.25; k < 0.84; k += 0.17) { g.beginPath(); g.arc(X + 1, Y, r * k, 0, 7); g.stroke(); }
        g.strokeStyle = 'rgba(60,35,18,0.5)'; g.beginPath(); g.moveTo(X, Y); g.lineTo(X + r * 0.8 * Math.cos(i), Y + r * 0.8 * Math.sin(i)); g.stroke();
      });
    }
  });
  T.needles = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(15);
    g.fillStyle = '#d0d0d0'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) { const x = rnd() * w, y = rnd() * h, a = rnd() * 3.14; g.strokeStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.35)' : 'rgba(40,40,40,0.25)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 7, y + Math.sin(a) * 7); g.stroke(); }
  });
  T.signs = canvasTexture(1024, 1024, (g) => {
    g.clearRect(0, 0, 1024, 1024);
    const cell = (k) => [(k % 2) * 512, Math.floor(k / 2) * 128];
    const board = (x, y, col = '#7b5233') => {
      g.fillStyle = col; g.fillRect(x + 4, y + 4, 504, 120);
      const rnd = lcg(x + y);
      for (let i = 0; i < 26; i++) { const yy = y + 8 + rnd() * 112; g.strokeStyle = `rgba(40,22,10,${0.15 + rnd() * 0.15})`; g.lineWidth = 1 + rnd() * 2; g.beginPath(); for (let xx = x + 4; xx <= x + 508; xx += 24) g.lineTo(xx, yy + Math.sin(xx * 0.05 + i) * 1.5); g.stroke(); }
      g.strokeStyle = 'rgba(30,16,8,0.8)'; g.lineWidth = 6; g.strokeRect(x + 7, y + 7, 498, 114);
    };
    const text = (k, s, col = '#f3e6c8', font = 'bold 64px Georgia, "Times New Roman", serif', bg = '#7b5233') => {
      const [x, y] = cell(k);
      if (bg) board(x, y, bg);
      g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
      let size = parseInt(font.match(/(\d+)px/)[1], 10);
      while (g.measureText(s).width > 460 && size > 20) { size -= 2; g.font = font.replace(/\d+px/, `${size}px`); }
      g.fillStyle = 'rgba(20,10,4,0.75)'; g.fillText(s, x + 258, y + 68);
      g.fillStyle = col; g.fillText(s, x + 256, y + 66);
    };
    text(SIGN.alpha, '✦  ALPHA  ✦', '#4f9cf0', 'bold 80px Georgia, serif');
    text(SIGN.bravo, '✦  BRAVO  ✦', '#f0534d', 'bold 80px Georgia, serif');
    text(SIGN.rental, 'SKIVERLEIH');
    text(SIGN.bar, 'SCHNEEBAR');
    text(SIGN.village, 'FROSTPASS · 1870 m', '#f3e6c8', 'bold 52px Georgia, serif');
    const arrow = (k, s, left) => {
      const [x, y] = cell(k), X = (u) => (left ? x + 512 - u : x + u);
      g.fillStyle = '#e9e2d0'; g.beginPath(); g.moveTo(X(8), y + 18); g.lineTo(X(420), y + 18); g.lineTo(X(500), y + 64); g.lineTo(X(420), y + 110); g.lineTo(X(8), y + 110); g.closePath(); g.fill();
      g.strokeStyle = '#7b2b1f'; g.lineWidth = 8; g.stroke();
      g.font = 'bold 50px "Arial Narrow", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#7b2b1f'; g.fillText(s, X(230), y + 66);
    };
    for (const [R, L, s] of [[SIGN.lift, SIGN.liftL, 'GIPFELBAHN'], [SIGN.piste, SIGN.pisteL, 'PISTE 3'], [SIGN.rink, SIGN.rinkL, 'EISBAHN']]) { arrow(R, s, false); arrow(L, s, true); }
    text(SIGN.wood, 'BRENNHOLZ', '#f3e6c8', 'bold 58px Georgia, serif');
    { const [x, y] = cell(SIGN.avalanche); g.fillStyle = '#f2c230'; g.fillRect(x + 4, y + 4, 504, 120); g.strokeStyle = '#151515'; g.lineWidth = 8; g.strokeRect(x + 10, y + 10, 492, 108);
      g.font = 'bold 48px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#151515'; g.fillText('⚠ LAWINENGEFAHR', x + 256, y + 66); }
    { const [x, y] = cell(SIGN.wine); g.fillStyle = '#1f2a24'; g.fillRect(x + 4, y + 4, 504, 120); g.strokeStyle = '#7b5233'; g.lineWidth = 10; g.strokeRect(x + 9, y + 9, 494, 110);
      g.font = '42px "Comic Sans MS", "Segoe Print", cursive'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#f2f2ea'; g.fillText('Glühwein 3,50', x + 256, y + 46); g.fillStyle = '#f2c230'; g.fillText('Kakao 2,80', x + 256, y + 92); }
  }, { repeat: false });
  T.sky = canvasTexture(1024, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#2a63c0'); gr.addColorStop(0.3, '#4f8cd8'); gr.addColorStop(0.47, '#b7d4f2'); gr.addColorStop(0.52, '#e4eef9'); gr.addColorStop(1, '#eef4fb');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    cloudSky(g, w, h, SUN_DIR, { seed: 3, shade: [179, 201, 230], light: [255, 255, 255], stretch: 3.8, cover: 0.55 });
  }, { repeat: false });
  T.pano = canvasTexture(4096, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const hz = h * (1 - 14 / 96);                  // eye level on the cylinder (it spans -14..82 m at 170 m)
    const rnd = lcg(33);
    const wave = (n, amp, sharp) => { const f = []; for (let k = 0; k < n; k++) f.push([2 + Math.floor(rnd() * 22), rnd() * 6.3, amp * (0.4 + rnd() * 0.6)]); return (x) => { let s = 0; for (const [fr, ph, a] of f) s += a * Math.pow(1 - Math.abs(Math.sin(Math.PI * fr * x / w + ph)), sharp); return s; }; };
    const peak = (x) => 0.3 * h * Math.exp(-(((x / w - 0.75 + 1.5) % 1 - 0.5) ** 2) / 0.0012);
    const layers = [
      { f: wave(7, 0.13 * h, 2), base: hz - 0.32 * h, rock: [170, 190, 215], snow: [226, 236, 248], line: 0.55 },
      { f: wave(9, 0.17 * h, 2.6), base: hz - 0.17 * h, rock: [112, 128, 152], snow: [244, 248, 255], line: 0.42, big: true },
      { f: wave(14, 0.05 * h, 1.4), base: hz - 0.04 * h, rock: [52, 78, 78], snow: [200, 214, 222], line: 1.6, trees: true },
    ];
    for (const L of layers) {
      const top = new Float32Array(w);
      for (let x = 0; x < w; x++) top[x] = L.base - L.f(x) - (L.big ? peak(x) : 0) + (L.trees ? Math.abs(Math.sin(x * 0.9)) * 6 + rnd() * 3 : 0);
      for (let x = 0; x < w; x++) {
        const t = top[x], slope = (top[(x + 3) % w] - top[(x - 3 + w) % w]);
        const lit = L.trees ? 1 : 0.94 + Math.tanh(slope * 0.28) * 0.16;
        const sl = L.base - (L.base - t) * (1 - L.line);           // snow line
        const [r, gg, b] = L.rock.map((c) => Math.min(255, c * lit));
        g.fillStyle = `rgb(${r | 0},${gg | 0},${b | 0})`; g.fillRect(x, t, 1, h - t);
        if (!L.trees && t < sl) {
          const [sr, sg, sb] = L.snow.map((c) => Math.min(255, c * (0.50 + lit * 0.5)));
          // Deep snow in gullies, more exposed granite on steep faces.
          const depth = (sl - t) * (1.25 - 0.58 * Math.tanh(Math.abs(slope) * 0.13));
          const jag = Math.sin(x * 0.13) * 7 + Math.sin(x * 0.041) * 9 + Math.cos(x * 0.54) * 3;
          g.fillStyle = `rgb(${sr | 0},${sg | 0},${sb | 0})`; g.fillRect(x, t, 1, Math.max(0, depth + jag));
        }
      }
      if (!L.trees) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(220,232,246,0.22)'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over'; }
    }
  }, { repeat: false });
  if (T.pano) T.pano.wrapS = THREE.RepeatWrapping;
  T.dot = canvasTexture(32, 32, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, { repeat: false });
  return T;
}

