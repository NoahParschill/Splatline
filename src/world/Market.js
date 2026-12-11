// NIGHT MARKET: a neon-lit street market late at night, just after the rain. ALPHA spawns in the
// colonnade of the tea house on the north side, BRAVO in the one on the south side. In the middle a
// covered market hall with rows of food counters; around it the market streets with food stalls, a
// noodle cart, plastic tables, a 24-hour mart, vending machines, a karaoke stage with speakers and a
// big screen, and a golden waving cat. Shop houses with lit windows and neon signs close the block;
// strings of paper lanterns hang across the streets, the wet asphalt mirrors the neon, rain falls.
// Point-symmetric like the other maps: pieces are written in north-half coordinates (MapKit.Kit).
import * as THREE from 'three';
import { Occluders } from './Occluders.js';
import { boxAt, worldUV, canvasTexture, lcg } from './ViewKit.js';
import { bakedMaterial } from './BakedLight.js';
import { hasModel } from './ModelLib.js';
import { Kit, darken, at, cyl, colored, panel, face, tri, turn, boxAO, buildBuckets, skyDome, weather } from './MapKit.js';

const HX = 30, HZ = 20;
const TEAM = [0x19d3ff, 0xff2e88];                       // ALPHA cyan, BRAVO magenta
const MOON_DIR = new THREE.Vector3(-0.35, 0.8, -0.45).normalize();
const H = { alpha: 0, bravo: 1, market: 2, noodles: 3, dumplings: 4, karaoke: 5, mart: 6, tea: 7, bar: 8, open: 9, games: 10, hotel: 11, juice: 12, grill: 13, lucky: 14, bubble: 15 };
const VWORDS = ['HOTEL', 'RAMEN', 'BAR', 'CAFE', 'GAMES', 'TEA', 'DINER', '24H', 'NOODLE', 'KTV', 'PHO', 'BBQ', 'ALPHA', 'BRAVO', 'SALON', 'OPEN'];
const NEON = [0xff3b6b, 0x3bf0ff, 0xffd23b, 0xa66bff, 0x47ff8a, 0xff8a2b, 0xff5ad8];
const WALLS = [0x6e6a72, 0x8a7a6a, 0x5d6b78, 0x7a5d5a, 0x9a9488, 0x5a6a5e, 0x84776e];
const RED = 0xb8322a, DARKP = 0x17171d, WARM = 0xffb36b, COOL = 0xcfe4ff;
const hUV = (k) => { const c = k % 4, r = Math.floor(k / 4); return [c / 4, 1 - (r + 1) / 8, c / 4 + 0.25, 1 - r / 8]; };
const vUV = (k) => [k / 16, 0, (k + 1) / 16, 0.5];
// window atlas: 8 home windows (256 px) on top, 4 shop interiors (512 x 256) below
const winUV = (k) => { const c = k % 4, r = Math.floor(k / 4); return [c / 4, 1 - (r + 1) / 4, c / 4 + 0.25, 1 - r / 4]; };
const shopUV = (k) => { const c = k % 2, r = 2 + Math.floor(k / 2); return [c / 2, 1 - (r + 1) / 4, c / 2 + 0.5, 1 - r / 4]; };

// ------------------------------------------------------------------ small pieces
function lamp(K, x, y, z, color, power, range, los = false) {
  if (K.view) K.lamps.push({ pos: new THREE.Vector3(x * K.s, y, z * K.s), color, power, range, wrap: 0.45, los: los ? undefined : false });
}
// a streak of colour on the wet ground in front of a light, fading away from it
function reflection(K, x, z, w, nx, nz, col, len, k = 1) {
  if (!K.view) return;
  const tx = -nz, tz = nx, x0 = x - tx * w / 2, z0 = z - tz * w / 2;
  const g = face([x0, 0.014, z0], [x0 + tx * w, 0.014, z0 + tz * w], [x0 + tx * w + nx * len, 0.014, z0 + tz * w + nz * len], [x0 + nx * len, 0.014, z0 + nz * len], [0, 1, 0]);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, ((p.getX(i) - x0) * tx + (p.getZ(i) - z0) * tz) / w, ((p.getX(i) - x0) * nx + (p.getZ(i) - z0) * nz) / len);
  K.geo('refl', colored(g, new THREE.Color(col).multiplyScalar(0.5 * k).getHex()));
}
function neon(K, uv, x, y, z, w, h, nx, nz, col, { board = true, refl = 4, light = 1.5, range = 7 } = {}) {
  if (!K.view) return;
  K.geo('neon', colored(turn(panel(w, h, uv), nx, nz).translate(x + nx * 0.05, y, z + nz * 0.05), col));
  if (board) K.geo('paint', colored(turn(new THREE.BoxGeometry(w + 0.2, h + 0.16, 0.08), nx, nz).translate(x, y, z), DARKP));
  if (refl) reflection(K, x + nx * 0.25, z + nz * 0.25, w * 0.85, nx, nz, col, refl, Math.min(1, 5 / y));
  if (light) lamp(K, x + nx * 0.9, y, z + nz * 0.9, col, light, range);
}
function paperLantern(K, x, y, z, col = 0xff5a36) {
  if (!K.view) return;
  K.geo('glow', colored(at(new THREE.SphereGeometry(0.24, 12, 8).scale(1, 1.25, 1), x, y, z), col));
  for (const d of [-1, 1]) K.geo('paint', colored(at(cyl(0.12, 0.06, 10), x, y + d * 0.31, z), 0x151515));
  K.geo('paint', colored(at(cyl(0.008, 0.3, 4), x, y + 0.48, z), 0x151515));
}
// a sagging string of lanterns from a to b
function lanternString(K, a, b, n, sag = 0.7, cols = [0xff5a36, 0xff7a3a, 0xffc04a]) {
  if (!K.view) return;
  const pts = [];
  for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push(new THREE.Vector3(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t)); }
  K.geo('paint', colored(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.015, 4), 0x151515));
  for (let i = 1; i <= n; i++) {
    const t = i / (n + 1), p = new THREE.Vector3(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t) - 0.55, a[2] + (b[2] - a[2]) * t);
    paperLantern(K, p.x, p.y, p.z, cols[i % cols.length]);
    if (i % 2 === 1) { lamp(K, p.x, p.y, p.z, 0xff8a50, 1.5, 6.5); reflection(K, p.x, p.z, 0.9, 0, -1, 0xff6a3a, 0.9, 0.45); }
  }
}
function cable(K, a, b, sag) {
  if (!K.view) return;
  const pts = [];
  for (let i = 0; i <= 16; i++) { const t = i / 16; pts.push(new THREE.Vector3(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t)); }
  K.geo('paint', colored(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.025, 4), 0x0e0e10));
}
// Blender models (tools/blender/market.py -> assets/models/market.glb): role -> [bucket, colour, uv tile]
const CAT = { gold: ['gold', 0xf2c14e], red: ['paint', RED], black: ['paint', 0x151515], pink: ['paint', 0xe84a6a], cream: ['paint', 0xf8e8a8], trim: ['gold', 0xd8a840] };
const CART = { wood: ['wood', 0xc8935a, 1], red: ['paint', 0xc23b2a], dark: ['paint', 0x1a1a1a], metal: ['metal', 0xb8bcc2], cloth: ['paint', 0xe84030],
  cloth2: ['paint', 0x1a3a6a], bowl: ['paint', 0xf2f2f2] };
const SCOOTER = { body: ['paint', 0x2a8ad8], dark: ['paint', 0x1a1a1a], tire: ['paint', 0x151515], metal: ['metal', 0x8a8e94], box: ['paint', 0xd83a2a], glow: ['glow', 0xffe0a0] };

function stool(K, x, z, col) {
  K.solid([x - 0.2, 0.4, z - 0.2], [x + 0.2, 0.48, z + 0.2], 'low');          // the seat (shots pass between the legs)
  if (!K.view) return;
  if (K.model('market_stool', x, 0, z, { plastic: ['paint', col] }, x * 3 + z)) return;
  K.geo('paint', colored(at(new THREE.CylinderGeometry(0.2, 0.24, 0.05, 12), x, 0.45, z), col));
  for (const [dx, dz] of [[-0.15, -0.15], [0.15, -0.15], [-0.15, 0.15], [0.15, 0.15]]) K.geo('paint', colored(at(cyl(0.025, 0.45, 5), x + dx, 0.22, z + dz), col));
}
function table(K, x, z) {
  K.disc(x, z, 0.48, 0.05, 'low', 0.715);                                     // round table top on a thin stand
  K.round(x, z, 0.05, 0.7);
  if (!K.view) {
    [[-0.68, 0], [0.68, 0], [0, -0.68], [0, 0.68]].forEach(([dx, dz]) => stool(K, x + dx, z + dz, 0));
    return;
  }
  const top = [0xe8e2d0, 0xd84b3a, 0x3a7fd8][Math.abs(Math.round(x * 7 + z * 3)) % 3];
  if (!K.model('market_table', x, 0, z, { top: ['paint', top], metal: ['metal', 0x8a8a8a] })) {
    K.geo('paint', colored(at(cyl(0.48, 0.04, 18), x, 0.74, z), top));
    K.geo('paint', colored(at(cyl(0.04, 0.72, 6), x, 0.36, z), 0x8a8a8a));
    K.geo('paint', colored(at(cyl(0.25, 0.03, 12), x, 0.015, z), 0x8a8a8a));
  }
  [[-0.68, 0], [0.68, 0], [0, -0.68], [0, 0.68]].forEach(([dx, dz], i) => stool(K, x + dx, z + dz, [0xd84b3a, 0x3a7fd8, 0xf2c230, 0x3ab06a][i]));
  for (const [dx, dz, c] of [[-0.15, 0.1, 0xf2f2f2], [0.18, -0.1, 0xe8a030]]) K.geo('paint', colored(at(new THREE.CylinderGeometry(0.1, 0.07, 0.08, 12), x + dx, 0.8, z + dz), c));
}

// ------------------------------------------------------------------ pieces (north half)
// one row of shop houses along a perimeter wall: o = start of the face, a = along it, n = toward the street
function facadeRow(K, o, a, n, L, seed) {
  if (!K.view) return;
  const rnd = lcg(seed + (K.team ? 700 : 0));
  const P = (u, v, w) => [o[0] + a[0] * u + n[0] * w, v, o[2] + a[2] * u + n[2] * w];
  const B = (u0, v0, w0, u1, v1, w1, key, col, opt = {}) => {
    const p = P(u0, v0, w0), q = P(u1, v1, w1);
    return K.box([Math.min(p[0], q[0]), v0, Math.min(p[2], q[2])], [Math.max(p[0], q[0]), v1, Math.max(p[2], q[2])], key, col, { solid: false, ...opt });
  };
  const Q = (key, g, u, v, w, col) => { const p = P(u, v, w); K.geo(key, colored(turn(g, n[0], n[2]).translate(p[0], p[1], p[2]), col)); };
  let u = 0, k = 0;
  while (u < L - 0.5) {
    const bw = Math.min(L - u, 4.6 + rnd() * 3.2), Ht = 9.5 + Math.floor(rnd() * 3) * 2.8 + rnd() * 1.2;
    const tint = WALLS[Math.floor(rnd() * WALLS.length)];
    B(u, 0, -1.3, u + bw, Ht, 0, 'wall', tint, { uv: 3 });
    B(u - 0.02, Ht, -1.3, u + bw + 0.02, Ht + 0.35, 0.25, 'paint', darken(tint, 0.35));
    B(u + 0.02, 3.35, 0, u + bw - 0.02, 3.55, 0.18, 'paint', darken(tint, 0.3));
    // ground floor: a lit shop with a neon sign and an awning, or a closed rolling shutter
    const shop = rnd() < 0.62, nc = NEON[Math.floor(rnd() * NEON.length)];
    if (shop) {
      const inside = rnd() < 0.5 ? WARM : COOL;
      Q('win', panel(bw - 1.2, 2.3, shopUV(Math.floor(rnd() * 4))), u + bw / 2, 1.45, 0.02, inside);
      for (const [du, w2] of [[0.6, 0.08], [bw - 0.68, 0.08], [bw / 2 - 0.04, 0.08]]) B(u + du, 0.3, 0, u + du + w2, 2.6, 0.08, 'paint', 0x2a2a30);
      B(u + 0.6, 0.0, 0, u + bw - 0.6, 0.3, 0.12, 'paint', 0x2a2a30);
      B(u + 0.6, 2.6, 0, u + bw - 0.6, 2.72, 0.1, 'paint', 0x2a2a30);
      neon(K, hUV(3 + Math.floor(rnd() * 13)), ...P(u + bw / 2, 3.95, 0.04), Math.min(3.6, bw - 0.9), 0.82, n[0], n[2], nc, { refl: 3.2, light: 1.3 });
      const wl = P(u + bw / 2, 1.4, 1.3), fl = P(u + bw / 2, 0, 0.1);
      lamp(K, wl[0], 1.4, wl[2], inside, 1.2, 5.5);
      reflection(K, fl[0], fl[2], bw - 1.4, n[0], n[2], inside, 2.4, 0.6);
      if (rnd() < 0.6) {   // striped awning
        const c1 = [0xc23b2a, 0x2a6bc2, 0x2a8a4a, 0xd8a020][Math.floor(rnd() * 4)];
        for (let i = 0; i < Math.floor((bw - 0.4) / 0.45); i++) {
          const a0 = P(u + 0.2 + i * 0.45, 3.3, 0.05), a1 = P(u + 0.65 + i * 0.45, 3.3, 0.05), b1 = P(u + 0.65 + i * 0.45, 2.95, 1.25), b0 = P(u + 0.2 + i * 0.45, 2.95, 1.25);
          K.geo('paint', colored(face(a0, a1, b1, b0, [n[0], 1, n[2]]), i % 2 ? 0xf0ece4 : c1));
        }
      }
    } else {
      B(u + 0.4, 0, 0, u + bw - 0.4, 3.1, 0.05, 'shutter', 0xc8ccd2);
      B(u + 0.35, 3.0, 0, u + bw - 0.35, 3.3, 0.3, 'paint', 0x55585e);
    }
    // upper floors: windows (some lit), air conditioners, the odd balcony
    const cols = Math.max(1, Math.floor((bw - 0.6) / 1.75)), step = (bw - 0.4) / cols;
    for (let f = 0, y = 4.6; y + 1.5 < Ht - 0.5; f++, y += 2.8) {
      const balcony = rnd() < 0.22;
      for (let c = 0; c < cols; c++) {
        const cu = u + 0.2 + step * (c + 0.5), lit = rnd(), col = lit < 0.42 ? 0xffffff : lit < 0.74 ? darken(WARM, 0.2) : lit < 0.92 ? darken(COOL, 0.25) : 0x7a8cff;
        Q('win', panel(1.0, 1.35, winUV(lit < 0.42 ? 5 : [0, 1, 2, 3, 4, 6, 7][Math.floor(rnd() * 7)])), cu, y + 0.7, 0.02, col);
        B(cu - 0.56, y - 0.06, 0, cu + 0.56, y + 0.02, 0.14, 'paint', darken(tint, 0.25));
        B(cu - 0.56, y + 1.38, 0, cu + 0.56, y + 1.45, 0.08, 'paint', darken(tint, 0.25));
        if (!balcony && rnd() < 0.3) { B(cu - 0.4, y - 0.62, 0, cu + 0.4, y - 0.08, 0.42, 'paint', 0xd8d8d2); Q('paint', new THREE.CircleGeometry(0.2, 12), cu, y - 0.35, 0.43, 0x3a3a3a); }
      }
      if (balcony) {
        B(u + 0.25, y - 0.15, 0, u + bw - 0.25, y - 0.02, 1.0, 'paint', 0x4a4a50);
        for (let s = 0.3; s < bw - 0.3; s += 0.14) B(u + s, y - 0.02, 0.95, u + s + 0.03, y + 0.95, 0.98, 'paint', 0x26262a, { seg: 0 });
        B(u + 0.25, y + 0.95, 0.92, u + bw - 0.25, y + 1.0, 1.0, 'paint', 0x26262a);
        if (rnd() < 0.5) for (let i = 0; i < 4; i++) B(u + 0.6 + i * 0.5, y + 0.3, 0.6, u + 0.9 + i * 0.5, y + 0.9, 0.62, 'paint', NEON[(i + k) % NEON.length] & 0x7f7f7f | 0x404040);
      }
    }
    // a vertical blade sign on every other house
    if (rnd() < 0.55 && Ht > 10) {
      const vc = NEON[Math.floor(rnd() * NEON.length)], wi = Math.floor(rnd() * 12), su = u + (rnd() < 0.5 ? 0.7 : bw - 0.7);
      const c = P(su, 7.4, 0.9);
      K.geo('paint', colored(turn(new THREE.BoxGeometry(0.16, 4.2, 1.2), n[0], n[2]).translate(c[0], 7.4, c[2]), DARKP));
      for (const d of [1, -1]) K.geo('neon', colored(turn(panel(1.0, 3.9, vUV(wi)), a[0] * d, a[2] * d).translate(c[0] + a[0] * d * 0.09, 7.4, c[2] + a[2] * d * 0.09), vc));
      lamp(K, c[0], 6.5, c[2], vc, 1.4, 8);
      const g = P(su, 0, 1.4);
      reflection(K, g[0] - a[0] * 0.5, g[2] - a[2] * 0.5, 1.0, n[0], n[2], vc, 2.5, 0.7);
    }
    u += bw; k++;
  }
}

function teahouse(K) {
  const tc = TEAM[K.team];
  K.solid([-10.5, 0, 18.4], [10.5, 12, 21], 'tall');
  K.solid([-10.2, 3.0, 15.0], [10.2, 3.4, 18.4], 'roof');
  for (const x of [-8.4, -3.6, 3.6, 8.4]) K.box([x - 0.22, 0, 15.0], [x + 0.22, 3.0, 15.44], 'paint', RED, { kind: 'tall', seg: 0 });
  for (const x of [-9.5, 9.5]) K.solid([x - 0.5, 0, 17.6], [x + 0.5, 0.9, 18.4], 'low');
  for (const x of [-10.2, 10.2]) K.solid([x - 0.3, 0, 14.95], [x + 0.3, 0.25, 15.5], 'low');   // end plinths
  if (!K.view) return;
  K.box([-10.5, 0, 18.4], [10.5, 13.6, 21], 'wall', 0x5a4038, { solid: false, uv: 3 });
  K.box([-10.4, 3.0, 14.9], [10.4, 3.4, 18.4], 'paint', 0x2a1a18, { solid: false });
  K.box([-10.5, 3.4, 14.85], [10.5, 3.55, 15.1], 'paint', RED, { solid: false });
  for (const x of [-10.2, -8.4, -3.6, 3.6, 8.4, 10.2]) K.box([x - 0.3, 0, 14.95], [x + 0.3, 0.25, 15.5], 'paint', 0x2a2a2a, { solid: false });
  // the team's sign standing on the colonnade roof, team banners on the wall above
  neon(K, hUV(K.team ? H.bravo : H.alpha), 0, 4.35, 15.25, 7.2, 1.7, 0, -1, tc, { refl: 3.2, light: 3.2, range: 11 });
  for (const x of [-7.5, 7.5]) {
    K.box([x - 0.75, 5.0, 18.28], [x + 0.75, 11.0, 18.38], 'paint', darken(tc, 0.55), { solid: false });
    K.geo('neon', colored(at(panel(1.1, 5.4, vUV(K.team ? 13 : 12)).rotateY(Math.PI), x, 8.0, 18.25), tc));
    lamp(K, x, 7.5, 17.2, tc, 1.4, 7);
  }
  // shop front of the tea house: lattice doors with warm light, a door curtain in the team colour
  K.geo('glow', colored(at(panel(14, 2.6).rotateY(Math.PI), 0, 1.5, 18.37), 0xb8743a));
  for (let x = -7; x <= 7.01; x += 0.5) K.box([x - 0.03, 0.2, 18.28], [x + 0.03, 2.8, 18.36], 'paint', 0x3a2016, { solid: false, seg: 0 });
  for (const y of [0.9, 1.7, 2.5]) K.box([-7.05, y - 0.03, 18.28], [7.05, y + 0.03, 18.36], 'paint', 0x3a2016, { solid: false });
  for (let i = 0; i < 6; i++) K.box([-1.5 + i * 0.5 + 0.02, 1.9, 18.22], [-1.5 + i * 0.5 + 0.48, 2.85, 18.27], 'paint', tc, { solid: false });
  for (const x of [-6, -1.2, 1.2, 6]) { paperLantern(K, x, 2.45, 16.6, 0xff4a30); lamp(K, x, 2.4, 16.6, 0xff7040, 1.5, 6.5, true); }
  for (const x of [-9.5, 9.5]) K.box([x - 0.5, 0, 17.6], [x + 0.5, 0.9, 18.4], 'wood', 0x7a5236, { solid: false });   // (solid: see above)
  // windows above
  for (const y of [5.2, 8.0, 10.8]) for (const x of [-4.5, -1.5, 1.5, 4.5]) {
    K.geo('win', colored(at(panel(1.6, 1.5, winUV(y > 9 ? 5 : [1, 3, 2, 6][Math.round(x + y) & 3])).rotateY(Math.PI), x, y + 0.75, 18.37), y > 9 ? 0xffffff : darken(WARM, 0.2)));
    K.box([x - 0.85, y - 0.08, 18.25], [x + 0.85, y, 18.4], 'paint', RED, { solid: false });
  }
  K.box([-10.6, 13.6, 18.2], [10.6, 14.0, 21], 'paint', 0x2a1a18, { solid: false });
  // floor tiles of the colonnade
  K.geo('paving', colored(worldUV(new THREE.PlaneGeometry(20.4, 3.4).rotateX(-Math.PI / 2).translate(0, 0.004, 16.7), 2), 0xb8a898));
}

function hall(K) {
  // the butterfly roof: a thin slab, then steps that stay under the slopes toward the eaves
  K.solid([-9.5, 3.6, -5.0], [9.5, 3.75, 5.0], 'roof');
  for (const s of [-1, 1]) {
    K.solid([-9.5, 3.75, s > 0 ? 1.7 : -3.4], [9.5, 3.86, s > 0 ? 3.4 : -1.7], 'roof');
    K.solid([-9.5, 3.75, s > 0 ? 3.4 : -5.0], [9.5, 4.0, s > 0 ? 5.0 : -3.4], 'roof');
  }
  for (const x of [-9, -4.5, 0, 4.5, 9]) for (const z of [-4.5, 4.5]) K.box([x - 0.2, 0, z - 0.2], [x + 0.2, 3.6, z + 0.2], 'paint', RED, { kind: 'tall', seg: 0 });
  const counters = [];
  for (const [z0, z1] of [[1.1, 1.9], [-1.9, -1.1]]) for (const [x0, x1] of [[-6.8, -1.3], [1.3, 6.8]]) counters.push([x0, z0, x1, z1]);
  for (const [x0, z0, x1, z1] of counters) K.box([x0, 0, z0], [x1, 1.05, z1], 'wood', 0x8a5a3a);
  const items = counters.map(([x0, z0, x1, z1]) => {     // what stands on each counter (the big things are solid)
    const rnd = lcg(Math.round(x0 * 10 + z0 * 100)), out = [];
    for (let x = x0 + 0.4; x < x1 - 0.3; x += 0.55) {
      const kind = Math.floor(rnd() * 4), z = (z0 + z1) / 2 + (rnd() - 0.5) * 0.3;
      out.push([kind, x, z]);
      if (kind === 0) K.disc(x, z, 0.22, 0.43, 'low', 1.05);
      else if (kind === 1) K.disc(x, z, 0.2, 0.37, 'low', 1.05);
    }
    return out;
  });
  if (!K.view) return;
  K.box([-9.5, 3.6, -5.0], [9.5, 3.72, 5.0], 'metal', 0x8a8e94, { solid: false, uv: 2 });
  for (const z of [-5.0, -3.5, -1.8, 1.7, 3.4, 4.9]) K.box([-9.5, 3.72, z], [9.5, z > -2 && z < 2 ? 3.87 : 4.0, z + 0.1], 'metal', 0x3a3a40, { solid: false });   // girders
  for (const s of [-1, 1]) {
    K.geo('metal', colored(worldUV(face([-9.6, 3.72, 0], [9.6, 3.72, 0], [9.6, 4.15, 5.1 * s], [-9.6, 4.15, 5.1 * s], [0, 1, 0]), 2), 0x9a9ea4));
    K.box([-9.6, 4.15, 5.05 * s - 0.08], [9.6, 4.25, 5.05 * s + 0.08], 'paint', RED, { solid: false });
    for (const x of [-9.6, 9.6]) K.geo('metal', colored(tri([x, 3.72, 0], [x, 4.15, 5.1 * s], [x, 3.72, 5.1 * s], [Math.sign(x), 0, 0]), 0x7a7e84));   // gable ends
    neon(K, hUV(H.market), 0, 4.95, 4.75 * s, 8.4, 1.25, 0, s, 0xffd23b, { refl: 0, light: 2.4, range: 10 });
    K.box([-4.4, 4.2, 4.7 * s - 0.05], [4.4, 4.35, 4.7 * s + 0.05], 'metal', 0x3a3a40, { solid: false });
  }
  for (const z of [-2.8, 0, 2.8]) {
    K.geo('glow', colored(boxAt([-7.2, 3.42, z - 0.06], [7.2, 3.5, z + 0.06]), 0xeaf4ff));
    for (const x of [-5, 0, 5]) lamp(K, x, 3.2, z, 0xdfeaff, 1.5, 7, true);
  }
  counters.forEach(([x0, z0, x1, z1], ci) => {
    K.box([x0 - 0.05, 1.05, z0 - 0.05], [x1 + 0.05, 1.12, z1 + 0.05], 'metal', 0xc8ccd2, { solid: false });
    for (const [kind, x, z] of items[ci]) {
      if (kind === 0) for (let i = 0; i < 3; i++) K.geo('wood', colored(at(cyl(0.22, 0.12, 14), x, 1.18 + i * 0.12, z), 0xd8b87a));
      else if (kind === 1) K.geo('metal', colored(at(new THREE.CylinderGeometry(0.2, 0.17, 0.3, 14), x, 1.27, z), 0xb8bcc2));
      else if (kind === 2) for (let i = 0; i < 3; i++) K.geo('paint', colored(at(cyl(0.035, 0.24, 6), x - 0.1 + i * 0.1, 1.24, z), [0x3ab06a, 0xd84b3a, 0xf2c230][i]));
      else K.geo('paint', colored(at(new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), x, 1.12, z), 0xf0ece4));
    }
    for (const x of [x0 + 1.2, x1 - 1.2]) {
      K.geo('glow', colored(at(new THREE.SphereGeometry(0.09, 10, 8), x, 2.6, (z0 + z1) / 2), 0xffd9a0));
      K.geo('paint', colored(at(cyl(0.006, 0.9, 4), x, 3.1, (z0 + z1) / 2), 0x151515));
      lamp(K, x, 2.5, (z0 + z1) / 2, 0xffc080, 1.0, 4.5, true);
    }
    const menu = z0 > 0 ? -1 : 1;
    neon(K, hUV([H.noodles, H.dumplings, H.grill, H.bubble][Math.abs(Math.round(x0 + z0 * 3)) % 4]), (x0 + x1) / 2, 2.85, (menu > 0 ? z1 : z0) + 0.6 * menu, 2.4, 0.56, 0, menu, NEON[Math.abs(Math.round(x0 * 3 + z0)) % NEON.length], { refl: 0, light: 0.8, range: 5 });
  });
  K.geo('paving', colored(worldUV(new THREE.PlaneGeometry(19, 10).rotateX(-Math.PI / 2).translate(0, 0.004, 0), 2), 0x9a948a));
}

function stall(K, x0, x1, z0, sign, col) {
  K.box([x0, 0, z0], [x1, 1.05, z0 + 1.2], 'wood', 0x7a4a2a);
  K.box([x0, 0, z0 + 2.2], [x1, 2.3, z0 + 2.5], 'paint', 0x2b2b33, { kind: 'tall' });
  for (const x of [x0 + 0.05, x1 - 0.17]) K.box([x, 0, z0 - 0.12], [x + 0.12, 2.75, z0], 'metal', 0x6a6e74, { kind: 'tall', seg: 0 });
  K.round(x0 + 0.7, z0 + 0.6, 0.24, 1.52);                                   // the two big pots on the counter
  K.round(x1 - 0.8, z0 + 0.6, 0.2, 1.42);
  if (!K.view) return;
  const tc = TEAM[K.team];
  K.box([x0 - 0.05, 1.05, z0 - 0.05], [x1 + 0.05, 1.12, z0 + 1.25], 'metal', 0xc8ccd2, { solid: false });
  for (let i = 0; i < Math.floor((x1 - x0) / 0.5); i++) {
    const a = x0 + i * 0.5;
    K.geo('paint', colored(face([a, 3.15, z0 + 2.5], [a + 0.5, 3.15, z0 + 2.5], [a + 0.5, 2.8, z0 - 0.3], [a, 2.8, z0 - 0.3], [0, 1, -1]), i % 2 ? 0xf0ece4 : col));
  }
  for (const x of [x0 + 0.05, x1 - 0.17]) K.box([x, 0, z0 + 2.25], [x + 0.12, 3.15, z0 + 2.45], 'metal', 0x6a6e74, { solid: false, seg: 0 });
  neon(K, hUV(sign), (x0 + x1) / 2, 3.0, z0 - 0.36, Math.min(3, x1 - x0 - 0.3), 0.62, 0, -1, NEON[(sign + K.team) % NEON.length], { board: true, refl: 3.5, light: 1.6 });
  for (let x = x0 + 0.4; x < x1 - 0.2; x += 0.6) K.geo('glow', colored(at(new THREE.SphereGeometry(0.06, 8, 6), x, 2.62, z0 + 0.2), 0xffe0a8));
  lamp(K, (x0 + x1) / 2, 2.4, z0 + 0.3, 0xffc888, 1.8, 6, true);
  reflection(K, (x0 + x1) / 2, z0 - 0.1, x1 - x0 - 0.4, 0, -1, 0xffb070, 2.2, 0.55);
  // steaming pots and bowls on the counter, a menu on the back panel
  K.geo('metal', colored(at(new THREE.CylinderGeometry(0.3, 0.26, 0.4, 16), x0 + 0.7, 1.32, z0 + 0.6), 0xaab0b6));
  K.geo('metal', colored(at(new THREE.CylinderGeometry(0.26, 0.22, 0.3, 16), x1 - 0.8, 1.27, z0 + 0.6), 0x5a5e64));
  for (let x = x0 + 1.4; x < x1 - 1.3; x += 0.32) K.geo('paint', colored(at(new THREE.SphereGeometry(0.12, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), x, 1.24, z0 + 0.35), 0xf0ece4));
  K.box([x0 + 0.4, 1.4, z0 + 2.18], [x1 - 0.4, 2.1, z0 + 2.2], 'paint', 0xf2e6c8, { solid: false });
  for (let i = 0; i < 4; i++) K.box([x0 + 0.6, 1.95 - i * 0.14, z0 + 2.16], [x0 + 0.6 + (x1 - x0 - 1.2) * (0.5 + 0.4 * ((i * 7) % 3) / 2), 1.99 - i * 0.14, z0 + 2.18], 'paint', 0x3a2a22, { solid: false });
  K.box([x0 + 0.1, 2.3, z0 + 2.2], [x1 - 0.1, 2.45, z0 + 2.5], 'paint', tc, { solid: false });
  K.steam.push([(x0 + 0.7) * K.s, 1.6, (z0 + 0.6) * K.s]);
  neon(K, hUV(H.open), (x0 + x1) / 2, 1.75, z0 + 2.56, 1.7, 0.42, 0, 1, NEON[(sign + 3) % NEON.length], { refl: 1.8, light: 1.3, range: 5 });
  for (let x = x0 + 0.3; x < x1; x += 0.5) K.geo('glow', colored(at(new THREE.SphereGeometry(0.05, 8, 6), x, 2.25, z0 + 2.56), 0xffe0a8));
}

function cart(K, x, z) {
  K.solid([x - 1.05, 0, z - 0.5], [x + 1.05, 1.15, z + 0.5]);
  if (K.view && !hasModel('market_cart')) K.box([x - 1.05, 0, z - 0.5], [x + 1.05, 1.15, z + 0.5], 'paint', 0xc23b2a, { solid: false });
  K.round(x - 0.5, z, 0.26, 1.67);                                            // the noodle pot
  if (!K.view) { stool(K, x - 0.6, z - 1.1, 0); stool(K, x + 0.3, z - 1.15, 0); return; }
  if (!K.model('market_cart', x, 0, z, CART)) {
    K.box([x - 1.1, 1.15, z - 0.55], [x + 1.1, 1.22, z + 0.55], 'wood', 0xc8935a, { solid: false });
    for (const dx of [-0.7, 0.7]) K.geo('paint', colored(at(cyl(0.32, 0.07, 18).rotateX(Math.PI / 2), x + dx, 0.32, z - 0.54), 0x1a1a1a));
    K.geo('metal', colored(at(cyl(0.035, 2.1, 6), x + 0.9, 2.2, z), 0x8a8e94));
    K.geo('paint', colored(at(new THREE.ConeGeometry(1.7, 0.6, 16, 1, true), x + 0.9, 3.3, z), 0xe84030));
    K.geo('paint', colored(at(new THREE.ConeGeometry(1.7, 0.6, 16, 1, true).rotateX(Math.PI), x + 0.9, 3.3, z), 0x8a2018));
    K.geo('metal', colored(at(new THREE.CylinderGeometry(0.34, 0.3, 0.45, 16), x - 0.5, 1.45, z), 0xb8bcc2));
  }
  paperLantern(K, x + 0.9, 2.65, z - 0.9, 0xffc04a);
  lamp(K, x, 2.4, z - 0.8, 0xffb060, 1.6, 6, true);
  neon(K, hUV(H.noodles), x, 0.75, z - 0.52, 1.7, 0.42, 0, -1, 0xff8a2b, { board: false, refl: 1.6, light: 0.6, range: 3.5 });
  K.steam.push([(x - 0.5) * K.s, 1.7, z * K.s]);
  stool(K, x - 0.6, z - 1.1, 0x3a7fd8); stool(K, x + 0.3, z - 1.15, 0xd84b3a);
}

function mart(K) {
  K.box([-24, 0, 1.5], [-18, 4.4, 6.0], 'wall', 0xdcdad4, { kind: 'tall', uv: 3 });
  if (!K.view) return;
  K.box([-24.1, 4.4, 1.4], [-17.9, 4.6, 6.1], 'paint', 0x2a2a30, { solid: false });
  for (const [z, k] of [[2.75, 0], [4.75, 0]]) K.geo('win', colored(at(panel(1.9, 2.4, shopUV(k)).rotateY(Math.PI / 2), -17.98, 1.5, z), 0xf4fbff));
  for (const z of [1.75, 3.75, 5.75]) K.box([-18.02, 0.2, z - 0.06], [-17.92, 2.75, z + 0.06], 'paint', 0x2a2a30, { solid: false });
  lamp(K, -16.8, 1.6, 3.75, 0xe0f0ff, 2.2, 7.5, true);
  reflection(K, -17.9, 3.75, 3.6, 1, 0, 0xcfe8ff, 3.4, 0.6);
  neon(K, hUV(H.mart), -17.92, 3.55, 3.75, 4.2, 0.95, 1, 0, 0x47ff8a, { refl: 0, light: 1.6 });
  K.box([-23.6, 0, 6.0], [-18.4, 3.2, 6.06], 'shutter', 0xc8ccd2, { solid: false });
  for (const [x, z] of [[-22.6, 3.0], [-20.4, 4.6]]) { K.box([x - 0.5, 4.6, z - 0.4], [x + 0.5, 5.3, z + 0.4], 'paint', 0xd8d8d2, { solid: false }); K.geo('paint', colored(at(new THREE.CircleGeometry(0.25, 12).rotateX(-Math.PI / 2), x, 5.31, z), 0x3a3a3a)); }
}

function vending(K) {
  for (let i = 0; i < 3; i++) {
    const z0 = 10.4 + i * 0.92;
    const col = [0xd8322a, 0xe8e8e8, 0x2a5ad8][i];
    K.solid([-29.6, 0, z0], [-28.85, 2.0, z0 + 0.88], 'tall');
    if (!K.view) continue;
    if (!K.model('market_vending', -29.6, 0, z0, { body: ['paint', col], dark: ['paint', 0x151515], glow: ['glow', 0xd8ecff], metal: ['metal', 0x9a9ea4] })) K.box([-29.6, 0, z0], [-28.85, 2.0, z0 + 0.88], 'paint', col, { solid: false, seg: 0 });
    K.geo('vend', at(panel(0.72, 1.3, [i / 3, 0, (i + 1) / 3, 1]).rotateY(Math.PI / 2), -28.83, 1.25, z0 + 0.44));
    K.box([-28.88, 0.2, z0 + 0.15], [-28.8, 0.45, z0 + 0.73], 'paint', 0x151515, { solid: false });
  }
  lamp(K, -28.2, 1.3, 11.8, 0xd8ecff, 1.8, 6);
  reflection(K, -28.8, 11.8, 2.5, 1, 0, 0xcfe4ff, 2.2, 0.7);
}

function alley(K) {
  K.box([-15.9, 0, 14.4], [-13.9, 1.3, 15.5], 'paint', 0x2f6b3a, { kind: 'medium' });                 // dumpster
  K.box([-24, 0, 13.0], [-22.8, 1.0, 14.2], 'wood', 0xa8784a);                                       // crates
  K.box([-23.9, 1.0, 13.1], [-22.9, 1.9, 14.1], 'wood', 0xa8784a);
  K.box([-22.6, 0, 13.2], [-21.6, 0.9, 14.2], 'wood', 0x9a6c42);
  K.solid([-13.7, 0, 14.6], [-13.0, 0.5, 15.2], 'low');                     // cardboard boxes
  K.solid([-13.6, 0.5, 14.7], [-13.1, 0.85, 15.1], 'low');
  K.solid([-16.6, 0, 14.6], [-16.1, 0.4, 15.0], 'low');
  if (!K.view) return;
  K.geo('paint', colored(worldUV(face([-15.95, 1.3, 15.5], [-13.85, 1.3, 15.5], [-13.85, 1.62, 14.35], [-15.95, 1.62, 14.35], [0, 1, -0.3]), 2), 0x24552e));
  for (const x of [-15.6, -14.2]) K.geo('paint', colored(at(cyl(0.1, 0.05, 10).rotateZ(Math.PI / 2), x, 0.1, 14.38), 0x151515));
  for (const [a, b, c] of [[[-13.7, 0, 14.6], [-13.0, 0.5, 15.2], 0xb08a5a], [[-13.6, 0.5, 14.7], [-13.1, 0.85, 15.1], 0xa07a4a], [[-16.6, 0, 14.6], [-16.1, 0.4, 15.0], 0xb08a5a]]) K.box(a, b, 'paint', c, { solid: false });
  for (const [x0, z0] of [[-24, 13.0], [-23.9, 13.1], [-22.6, 13.2]]) K.box([x0 + 0.08, 0.15, z0 - 0.02], [x0 + 0.92, 0.25, z0], 'paint', 0x2a2a2a, { solid: false });
  K.box([-21, 0, 15.6], [-19.8, 0.15, 16.8], 'wood', 0x8a6a4a, { solid: false });
  for (const [x, z, r] of [[-26.5, 6.5, 0.9], [-12.5, 13.5, 0.7]]) K.geo('glow', colored(at(new THREE.CircleGeometry(r, 16).rotateX(-Math.PI / 2), x, 0.006, z), 0x101216));
}

function stage(K) {
  K.box([20.5, 0, 2.5], [27.5, 1.2, 8.5], 'wood', 0x2a2a30, { kind: 'medium', uv: 2 });
  K.box([19.3, 0, 4.5], [20.5, 0.6, 6.5], 'wood', 0x2a2a30);
  K.box([27.5, 0, 2.5], [29.6, 4.6, 8.5], 'paint', 0x151518, { kind: 'tall' });
  for (const z of [2.6, 7.6]) K.box([20.6, 1.2, z], [21.4, 2.8, z + 0.8], 'paint', 0x151518);
  if (!K.view) return;
  K.box([20.45, 1.2, 2.45], [27.55, 1.26, 8.55], 'wood', 0x3a3a44, { solid: false });
  for (let z = 2.8; z < 8.4; z += 0.4) K.geo('glow', colored(at(new THREE.SphereGeometry(0.045, 6, 4), 20.46, 1.0, z), 0xffd88a));
  for (const z of [2.6, 7.6]) {
    for (const [y, r] of [[1.65, 0.22], [2.35, 0.14]]) K.geo('paint', colored(at(new THREE.CircleGeometry(r, 16).rotateY(-Math.PI / 2), 20.58, y, z + 0.4), 0x3a3a40));
  }
  K.geo('screen', at(panel(5.6, 3.2).rotateY(-Math.PI / 2), 27.46, 2.9, 5.5));
  K.box([27.4, 1.2, 2.5], [27.5, 4.6, 2.7], 'metal', 0x6a6e74, { solid: false }); K.box([27.4, 1.2, 8.3], [27.5, 4.6, 8.5], 'metal', 0x6a6e74, { solid: false });
  K.box([20.6, 4.75, 2.45], [27.6, 4.95, 2.65], 'metal', 0x6a6e74, { solid: false }); K.box([20.6, 4.75, 8.35], [27.6, 4.95, 8.55], 'metal', 0x6a6e74, { solid: false });
  K.box([20.6, 4.75, 2.45], [20.8, 4.95, 8.55], 'metal', 0x6a6e74, { solid: false });
  for (const z of [2.55, 8.45]) K.box([20.62, 1.2, z - 0.08], [20.78, 4.75, z + 0.08], 'metal', 0x6a6e74, { solid: false, seg: 0 });
  neon(K, hUV(H.karaoke), 24.1, 5.45, 5.5, 4.6, 1.0, -1, 0, 0xff5ad8, { board: true, refl: 0, light: 2.0, range: 9 });
  for (const [z, c] of [[3.6, 0xff3bd0], [5.5, 0x3bf0ff], [7.4, 0xffd23b]]) {
    K.geo('metal', colored(at(new THREE.CylinderGeometry(0.12, 0.16, 0.3, 10).rotateZ(-0.6), 20.9, 4.6, z), 0x222226));
    K.geo('glow', colored(at(new THREE.CircleGeometry(0.11, 10).rotateY(-Math.PI / 2).rotateZ(0.6), 20.75, 4.5, z), c));
    lamp(K, 23.5, 1.5, z, c, 1.6, 6.5);
  }
  K.geo('metal', colored(at(cyl(0.02, 1.4, 6), 23.6, 1.9, 5.5), 0x2a2a2a));
  K.geo('metal', colored(at(new THREE.SphereGeometry(0.05, 8, 6), 23.6, 2.62, 5.5), 0x4a4a4a));
  reflection(K, 20.2, 5.5, 6, -1, 0, 0xff5ad8, 3.2, 0.5);
}

function cat(K) {
  // stacked discs inside the round body and head on the red plinth
  K.solid([13.3, 0, 9.9], [15.5, 0.5, 12.1], 'low');
  for (const [r, y0, y1] of [[0.62, 0.5, 0.85], [0.86, 0.85, 2.1], [0.68, 2.1, 2.5], [0.7, 2.5, 3.1], [0.42, 3.1, 3.45]]) K.disc(14.4, 11, r, y1 - y0, 'can', y0);
  K.solid([13.8, 1.0, 9.89], [15.0, 1.7, 10.07], 'low');          // the gold coin it holds
  if (!K.view) return;
  const G = 0xf2c14e;
  if (!K.model('market_cat', 14.4, 0, 11, CAT)) catFallback(K, G);
  K.paws.push([14.4 + 0.75 * K.s, 2.45, 11 * K.s, K.s]);
  lamp(K, 14.4, 2.2, 9.0, 0xffd890, 2.2, 5.5);
  lamp(K, 14.4, 4.6, 11.4, 0xffe8b0, 1.2, 4);
}

function catFallback(K, G) {
  K.box([13.3, 0, 9.9], [15.5, 0.5, 12.1], 'paint', RED, { solid: false });
  K.geo('gold', colored(at(new THREE.SphereGeometry(1.0, 24, 16).scale(1, 1.15, 0.9), 14.4, 1.5, 11), G));
  K.geo('gold', colored(at(new THREE.SphereGeometry(0.82, 24, 16).scale(1.05, 0.92, 0.95), 14.4, 2.75, 11), G));
  for (const d of [-1, 1]) {
    K.geo('gold', colored(at(new THREE.ConeGeometry(0.28, 0.45, 4).rotateY(Math.PI / 4), 14.4 + d * 0.48, 3.5, 11), G));
    K.geo('paint', colored(at(new THREE.SphereGeometry(0.09, 10, 8).scale(1, 0.5, 0.4), 14.4 + d * 0.3, 2.85, 10.24), 0x151515));
    for (const k of [0, 1]) K.geo('paint', colored(at(new THREE.BoxGeometry(0.4, 0.02, 0.02).rotateZ(d * (0.1 + k * 0.2)), 14.4 + d * 0.62, 2.55 + k * 0.06, 10.28), 0x151515));
  }
  K.geo('paint', colored(at(new THREE.SphereGeometry(0.06, 8, 6), 14.4, 2.65, 10.2), 0xe84a6a));
  K.geo('paint', colored(at(new THREE.TorusGeometry(0.62, 0.07, 8, 24).rotateX(Math.PI / 2), 14.4, 2.12, 11), RED));
  K.geo('paint', colored(at(new THREE.SphereGeometry(0.12, 10, 8), 14.4, 2.0, 10.4), 0xf2d870));
  K.geo('paint', colored(boxAt([13.8, 1.0, 10.05], [15.0, 1.7, 10.25]), 0xf8e8a8));
  K.geo('gold', colored(at(new THREE.SphereGeometry(0.28, 14, 10), 13.7, 1.25, 10.25), G));
}

function scooter(K) {
  for (const x of [11.2, 12.4]) K.solid([x, 0, 14.5], [x + 0.5, 0.5, 14.7], 'low');   // wheels
  K.solid([11.45, 0.35, 14.42], [12.65, 0.7, 14.78], 'low');
  K.solid([11.8, 0.7, 14.42], [12.5, 0.9, 14.78], 'low');
  K.solid([11.0, 0.7, 14.35], [11.5, 1.05, 14.85], 'low');
  K.solid([12.6, 0.7, 14.5], [12.75, 1.1, 14.7], 'low');
  if (!K.view) return;
  if (K.model('market_scooter', 0, 0, 0, SCOOTER)) return;
  for (const x of [11.45, 12.65]) K.geo('paint', colored(at(cyl(0.25, 0.1, 14).rotateX(Math.PI / 2), x, 0.25, 14.6), 0x151515));
  K.box([11.5, 0.35, 14.4], [12.6, 0.7, 14.8], 'paint', 0x2a8ad8, { solid: false });
  K.box([11.8, 0.7, 14.42], [12.5, 0.9, 14.78], 'paint', 0x1a1a1a, { solid: false });
  K.box([12.6, 0.3, 14.5], [12.75, 1.05, 14.7], 'paint', 0x2a8ad8, { solid: false });
  K.box([12.6, 1.05, 14.3], [12.7, 1.1, 14.9], 'metal', 0x8a8e94, { solid: false });
  K.box([11.0, 0.7, 14.35], [11.5, 1.05, 14.85], 'paint', 0xd83a2a, { solid: false });
}

function perimeter(K) {
  for (const [a, b] of [[[-31, 0, 19.6], [-10.5, 12, 21]], [[10.5, 0, 19.6], [31, 12, 21]], [[-31, 0, 0], [-29.6, 12, 19.6]], [[29.6, 0, 0], [31, 12, 19.6]]]) K.solid(a, b, 'tall');
  facadeRow(K, [-30, 0, 19.6], [1, 0, 0], [0, 0, -1], 19.5, 11);
  facadeRow(K, [10.5, 0, 19.6], [1, 0, 0], [0, 0, -1], 19.5, 23);
  facadeRow(K, [-29.6, 0, 0], [0, 0, 1], [1, 0, 0], 19.6, 37);
  facadeRow(K, [29.6, 0, 19.6], [0, 0, -1], [-1, 0, 0], 19.6, 53);
}

function strings(K) {
  lanternString(K, [-22, 7.5, 19.5], [-9.3, 4.1, 4.95], 10);
  lanternString(K, [22, 7.5, 19.5], [9.3, 4.1, 4.95], 10);
  lanternString(K, [-6.5, 3.5, 15.0], [-4.5, 4.1, 4.95], 6, 0.5);
  lanternString(K, [6.5, 3.5, 15.0], [4.5, 4.1, 4.95], 6, 0.5);
  lanternString(K, [-29.5, 7.8, 9], [-18.5, 4.6, 4.5], 7, 0.6);
  cable(K, [-29.5, 9.5, 2], [-10, 11, 19.5], 0.8);
  cable(K, [29.5, 8.8, 15], [12, 10.5, 19.5], 0.5);
  cable(K, [-18, 10, 19.5], [-29.5, 9, 6], 0.7);
}

function layout(K) {
  for (const s of [1, -1]) {
    K.s = s;
    teahouse(K); perimeter(K); mart(K); vending(K); alley(K); stage(K); cat(K); scooter(K); strings(K);
    stall(K, -20, -16.5, 9.0, H.dumplings, 0xc23b2a);
    stall(K, 2.5, 6.0, 9.2, H.juice, 0x2a8a4a);
    cart(K, -6.4, 10.9);
    table(K, -12.2, 8.2); table(K, 11.8, 7.6); table(K, 16.5, 2.0);
  }
  K.s = 1;
  hall(K);
}

// ------------------------------------------------------------------ arena
export function createMarket() {
  const occ = new Occluders();
  occ.bounds = { minX: -HX, maxX: HX, minZ: -HZ, maxZ: HZ };
  const K = new Kit(occ, false);
  K.steam = []; K.paws = [];
  layout(K);
  const spawns = [];
  const V = (x, z) => new THREE.Vector3(x, 0, z);
  for (const [x, z] of [[0, 16.6], [-2.4, 16.6], [2.4, 16.6], [-4.8, 16.6], [4.8, 16.6], [-7.2, 16.4], [7.2, 16.4], [-3.6, 13.0], [3.6, 13.0]]) {
    spawns.push({ team: 0, pos: V(x, z), yaw: 0 });
    spawns.push({ team: 1, pos: V(-x, -z), yaw: Math.PI });
  }
  spawns.forEach((s, i) => { s.index = i; });
  return { occluders: occ, shapes: [], spawns, field: { halfX: HX, halfZ: HZ, wallH: 12 } };
}

// ------------------------------------------------------------------ view
const MATS = new WeakMap();
function marketMaterials() {
  if (MATS.has(marketMaterials)) return MATS.get(marketMaterials);
  const T = textures();
  const std = (o) => bakedMaterial(new THREE.MeshStandardMaterial(o));
  const add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false };
  const m = {
    asphalt: std({ map: T.asphalt, roughnessMap: T.wet, vertexColors: true, roughness: 1, metalness: 0.1 }),
    paving: std({ map: T.paving, roughnessMap: T.wet, vertexColors: true, roughness: 1 }),
    puddle: std({ vertexColors: true, roughness: 0.05, metalness: 0.35 }),
    wall: std({ map: T.wall, vertexColors: true, roughness: 0.85 }),
    shutter: std({ map: T.shutter, vertexColors: true, roughness: 0.55, metalness: 0.3 }),
    metal: std({ map: T.corrugated, vertexColors: true, roughness: 0.45, metalness: 0.4 }),
    wood: std({ map: T.wood, vertexColors: true, roughness: 0.75 }),
    paint: std({ vertexColors: true, roughness: 0.5 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    win: new THREE.MeshBasicMaterial({ map: T.win, vertexColors: true, toneMapped: false }),
    gold: std({ vertexColors: true, roughness: 0.3, metalness: 0.25, emissive: 0x5a3a08 }),
    neon: new THREE.MeshBasicMaterial({ map: T.neon, vertexColors: true, ...add }),
    refl: new THREE.MeshBasicMaterial({ map: T.refl, vertexColors: true, ...add, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    vend: new THREE.MeshBasicMaterial({ map: T.vend, toneMapped: false }),
    screen: new THREE.MeshBasicMaterial({ map: T.screen, toneMapped: false }),
    sky: new THREE.MeshBasicMaterial({ map: T.sky, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false }),
    rain: new THREE.LineBasicMaterial({ color: 0x9fb4d8, transparent: true, opacity: 0.28, depthWrite: false }),
    steam: new THREE.PointsMaterial({ map: T.puff, color: 0xd8dce8, size: 1.4, transparent: true, opacity: 0.1, depthWrite: false }),
    paw: new THREE.MeshStandardMaterial({ color: 0xf2c14e, roughness: 0.3, metalness: 0.25, emissive: 0x5a3a08 }),
  };
  MATS.set(marketMaterials, m);
  return m;
}

export function buildMarketView(arena) {
  const M = marketMaterials();
  const group = new THREE.Group();
  group.name = 'arena';
  const scratch = new Occluders();
  const K = new Kit(scratch, true);
  K.lamps = []; K.steam = []; K.paws = [];
  layout(K);
  const B = K.b;
  ground(B);
  const ao = boxAO(scratch.boxes, { floorK: 0.5, roofK: 0.55 });
  buildBuckets(group, B, M, { lamps: K.lamps, boxes: scratch.boxes, ao }, {
    cast: { asphalt: false, paving: false, puddle: false }, unlit: ['glow', 'win', 'neon', 'refl', 'vend', 'screen'], order: { refl: 2, neon: 3 },
  });
  const sky = skyDome(M.sky);
  group.add(sky);
  const rain = weather({ count: 1600, box: [-32, 32, -1, 16, -22, 22], speed: 13, drift: 0.6, streak: 0.55, seed: 9, material: M.rain });
  group.add(rain.root);
  // steam over the pots
  const steamPts = [], rnd = lcg(4);
  for (const [x, y, z] of K.steam) for (let i = 0; i < 9; i++) steamPts.push([x + (rnd() - 0.5) * 0.3, y, z + (rnd() - 0.5) * 0.3, rnd() * 2.4, rnd() * 6]);
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(steamPts.length * 3), 3));
  const steam = new THREE.Points(sg, M.steam);
  steam.frustumCulled = false;
  group.add(steam);
  // the waving paws of the two golden cats
  const paws = K.paws.map(([x, y, z, s]) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    if (s < 0) g.rotation.y = Math.PI;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.7, 12).translate(0, 0.35, 0), M.paw);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10).translate(0, 0.78, 0), M.paw);
    const pivot = new THREE.Group();
    pivot.add(arm, hand);
    g.add(pivot);
    arm.castShadow = hand.castShadow = true;
    group.add(g);
    return pivot;
  });
  const update = (dt, t) => {
    rain.update(t);
    const p = sg.attributes.position;
    steamPts.forEach(([x, y, z, ph, w], i) => { const k = (t * 0.5 + ph) % 2.4; p.setXYZ(i, x + Math.sin(t * 0.7 + w) * 0.15 * k, y + k, z + Math.cos(t * 0.6 + w) * 0.12 * k); });
    p.needsUpdate = true;
    for (const pv of paws) pv.rotation.x = -0.25 + Math.sin(t * 3.2) * 0.35;
    M.screen.color.setHSL((t * 0.04) % 1, 0.65, 0.62);
  };
  const env = {
    background: 0x0b0c18, fog: { color: 0x15122a, near: 24, far: 105 }, exposure: 1.3,
    hemi: { sky: 0x5a66a0, ground: 0x2e2030, intensity: 1.0 },
    sun: { color: 0x9fb2ff, intensity: 0.55, dir: MOON_DIR, dist: 60, box: [-36, 36, 30, -30], near: 10, far: 120, bias: -0.0006, normalBias: 0.04, needsShadow: false },
    fill: { color: 0xff6a9a, intensity: 0, pos: [0, 10, 0] },
    lamps: [
      { pos: new THREE.Vector3(0, 3.0, 0), color: 0xe8f0ff, intensity: 18, dist: 13 },
      { pos: new THREE.Vector3(23.5, 3.6, 5.5), color: 0xff6ad8, intensity: 16, dist: 11 },
      { pos: new THREE.Vector3(-23.5, 3.6, -5.5), color: 0x5ae8ff, intensity: 16, dist: 11 },
    ],
    decalAmbient: 0.5,
  };
  group.userData = { lampSpots: [], sky, field: arena.field, sunDir: MOON_DIR, env, paintable: [M.asphalt, M.paving, M.puddle], update };
  return group;
}

// wet asphalt with sidewalks along the houses and puddles
function ground(B) {
  const g = new THREE.PlaneGeometry(HX * 2, HZ * 2, HX * 2, HZ * 2).rotateX(-Math.PI / 2);
  worldUV(g, 6);
  B.push('asphalt', colored(g, (c, x, y, z) => c.setRGB(1, 1, 1).multiplyScalar(0.92 + 0.08 * Math.sin(x * 0.37 + z * 0.21) * Math.cos(z * 0.43))));
  for (const s of [1, -1]) {
    for (const [x0, z0, x1, z1] of [[-30, 17.4, -10.5, 19.6], [10.5, 17.4, 30, 19.6], [-30, 0, -27.6, 17.4], [27.6, 0, 30, 17.4]]) {
      const p = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2 * s, 0.003, (z0 + z1) / 2 * s);
      B.push('paving', colored(worldUV(p, 2), 0xa8a29a));
    }
  }
  const rnd = lcg(17);
  for (let i = 0; i < 26; i++) {
    const x = (rnd() - 0.5) * 54, z = (rnd() - 0.5) * 34, r = 0.6 + rnd() * 1.6;
    if (Math.abs(x) < 9.6 && Math.abs(z) < 5.2) continue;
    for (const s of [1, -1]) {
      const g2 = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), p = g2.attributes.position, ph = rnd() * 6;
      for (let k = 0; k < p.count; k++) { const px = p.getX(k), pz = p.getZ(k), a = Math.atan2(pz, px), rr = r * (1 + 0.25 * Math.sin(a * 3 + ph) + 0.12 * Math.sin(a * 7 + ph * 2)); p.setXYZ(k, x * s + px * rr * 1.6, 0.007, z * s + pz * rr); }
      B.push('puddle', colored(g2, 0x15161c));
    }
  }
}

// ------------------------------------------------------------------ textures
function textures() {
  const T = {};
  const wrapped = (w, h, x, y, r, fn) => { for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) if (x + dx > -r && x + dx < w + r && y + dy > -r && y + dy < h + r) fn(x + dx, y + dy); };
  const blob = (g, x, y, r, col) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
  T.asphalt = canvasTexture(1024, 1024, (g, w, h) => {
    const rnd = lcg(2);
    g.fillStyle = '#2b2d33'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26000; i++) { const v = 30 + rnd() * 60; g.fillStyle = `rgba(${v},${v},${v + 6},${0.35 + rnd() * 0.4})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2.5, 1 + rnd() * 2.5); }
    for (let i = 0; i < 40; i++) { const x = rnd() * w, y = rnd() * h, r = 30 + rnd() * 110; wrapped(w, h, x, y, r, (X, Y) => blob(g, X, Y, r, `rgba(${rnd() > 0.5 ? '12,12,16' : '70,72,80'},${0.15 + rnd() * 0.2})`)); }
    for (let i = 0; i < 24; i++) { let x = rnd() * w, y = rnd() * h, a = rnd() * 6.3; g.strokeStyle = 'rgba(10,10,12,0.7)'; g.lineWidth = 1 + rnd() * 1.5; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 12; k++) { a += (rnd() - 0.5) * 1.2; x += Math.cos(a) * 14; y += Math.sin(a) * 14; g.lineTo(x, y); } g.stroke(); }
    g.fillStyle = 'rgba(40,40,46,0.9)';
    for (let i = 0; i < 5; i++) { const x = rnd() * w, y = rnd() * h; g.fillRect(x, y, 80 + rnd() * 140, 60 + rnd() * 120); }
  });
  T.wet = canvasTexture(512, 512, (g, w, h) => {   // roughness: wet patches are glossy
    const rnd = lcg(6);
    g.fillStyle = 'rgb(150,150,150)'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) { const x = rnd() * w, y = rnd() * h, r = 20 + rnd() * 80; wrapped(w, h, x, y, r, (X, Y) => blob(g, X, Y, r, `rgba(30,30,30,${0.3 + rnd() * 0.5})`)); }
  }, { srgb: false });
  T.paving = canvasTexture(512, 512, (g, w, h) => {
    const rnd = lcg(8), n = 8, s = w / n;
    g.fillStyle = '#3a3a3e'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const v = 120 + rnd() * 40;
      g.fillStyle = `rgb(${v},${v - 4},${v - 10})`; g.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
      for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(0,0,0,${rnd() * 0.15})`; g.fillRect(i * s + 2 + rnd() * (s - 6), j * s + 2 + rnd() * (s - 6), 2, 2); }
    }
  });
  T.wall = canvasTexture(512, 512, (g, w, h) => {
    const rnd = lcg(10);
    g.fillStyle = '#d8d4cc'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) { g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, y, w, 2); for (let x = (y / 32) % 2 ? 0 : 32; x < w; x += 64) g.fillRect(x, y, 2, 32); }
    for (let i = 0; i < 70; i++) { const x = rnd() * w, len = 60 + rnd() * 300; const gr = g.createLinearGradient(0, 0, 0, len); gr.addColorStop(0, `rgba(40,36,30,${0.12 + rnd() * 0.15})`); gr.addColorStop(1, 'rgba(40,36,30,0)'); g.fillStyle = gr; g.fillRect(x, rnd() * h * 0.3, 4 + rnd() * 10, len); }
    for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},${rnd() * 0.08})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
  });
  T.shutter = canvasTexture(256, 256, (g, w, h) => {
    for (let y = 0; y < h; y += 16) { const gr = g.createLinearGradient(0, y, 0, y + 16); gr.addColorStop(0, '#9aa0a8'); gr.addColorStop(0.5, '#d8dce2'); gr.addColorStop(1, '#6a7078'); g.fillStyle = gr; g.fillRect(0, y, w, 16); }
    const rnd = lcg(3);
    for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(60,40,30,${rnd() * 0.25})`; g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 3, 20 + rnd() * 80); }
  });
  T.corrugated = canvasTexture(256, 256, (g, w, h) => {
    for (let x = 0; x < w; x += 16) { const gr = g.createLinearGradient(x, 0, x + 16, 0); gr.addColorStop(0, '#7a7e84'); gr.addColorStop(0.5, '#d0d4da'); gr.addColorStop(1, '#6a6e74'); g.fillStyle = gr; g.fillRect(x, 0, 16, h); }
    const rnd = lcg(5);
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(110,60,30,${rnd() * 0.3})`; g.fillRect(rnd() * w, rnd() * h, 3 + rnd() * 6, 3 + rnd() * 30); }
  });
  T.wood = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(7);
    g.fillStyle = '#c8a070'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) { g.fillStyle = 'rgba(60,35,15,0.55)'; g.fillRect(0, y, w, 2); for (let k = 0; k < 6; k++) { const yy = y + rnd() * 30; g.strokeStyle = `rgba(90,55,25,${0.1 + rnd() * 0.15})`; g.beginPath(); g.moveTo(0, yy); for (let x = 0; x <= w; x += 16) g.lineTo(x, yy + Math.sin(x * 0.05 + k) * 1.5); g.stroke(); } }
  });
  T.neon = canvasTexture(2048, 1024, (g) => {
    g.clearRect(0, 0, 2048, 1024);
    const glowText = (s, cx, cy, size, maxW, vertical = false) => {
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const draw = (blur, alpha, lw) => {
        g.shadowColor = `rgba(255,255,255,${alpha})`; g.shadowBlur = blur; g.strokeStyle = `rgba(255,255,255,${alpha})`; g.fillStyle = `rgba(255,255,255,${alpha})`; g.lineWidth = lw;
        if (vertical) { const chars = [...s], step = Math.min(size * 1.05, 470 / chars.length); g.font = `bold ${Math.min(size, step * 0.95)}px "Arial Rounded MT Bold", "Trebuchet MS", Arial, sans-serif`; chars.forEach((ch, i) => { const y = cy - (chars.length - 1) * step / 2 + i * step; g.strokeText(ch, cx, y); g.fillText(ch, cx, y); }); }
        else { let fs = size; g.font = `bold ${fs}px "Arial Rounded MT Bold", "Trebuchet MS", Arial, sans-serif`; while (g.measureText(s).width > maxW && fs > 20) { fs -= 2; g.font = `bold ${fs}px "Arial Rounded MT Bold", "Trebuchet MS", Arial, sans-serif`; } g.strokeText(s, cx, cy); g.fillText(s, cx, cy); }
      };
      draw(28, 0.55, 6); draw(10, 0.9, 3); draw(0, 1, 1);
      g.shadowBlur = 0;
    };
    const HW = ['ALPHA', 'BRAVO', 'NIGHT MARKET', 'NOODLES', 'DUMPLINGS', 'KARAOKE', '24H MART', 'TEA HOUSE', 'BAR ★', 'OPEN', 'GAMES', 'HOTEL', 'FRESH JUICE', 'GRILL', '♥ LUCKY ♥', 'BUBBLE TEA'];
    HW.forEach((s, k) => {
      const x = (k % 4) * 512, y = Math.floor(k / 4) * 128;
      g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 3; g.shadowColor = '#fff'; g.shadowBlur = 12;
      if (k > 1) { g.beginPath(); g.roundRect(x + 14, y + 12, 484, 104, 22); g.stroke(); }
      g.shadowBlur = 0;
      glowText(s, x + 256, y + 66, k < 2 ? 96 : 74, 440);
    });
    VWORDS.forEach((s, k) => {
      const x = k * 128, y = 512;
      g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 3; g.shadowColor = '#fff'; g.shadowBlur = 10;
      g.beginPath(); g.roundRect(x + 10, y + 10, 108, 492, 18); g.stroke(); g.shadowBlur = 0;
      glowText(s, x + 64, y + 256, 84, 100, true);
    });
  }, { repeat: false });
  T.refl = canvasTexture(128, 256, (g, w, h) => {
    const rnd = lcg(11);
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) {
      const x = rnd() * w, len = h * (0.3 + rnd() * 0.7), a = 0.12 + rnd() * 0.3;
      const gr = g.createLinearGradient(0, h, 0, h - len); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(x, h - len, 1 + rnd() * 3, len);
    }
    g.globalCompositeOperation = 'destination-in';
    const sx = g.createLinearGradient(0, 0, w, 0); sx.addColorStop(0, 'rgba(0,0,0,0)'); sx.addColorStop(0.25, 'rgba(0,0,0,1)'); sx.addColorStop(0.75, 'rgba(0,0,0,1)'); sx.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sx; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'source-over';
  }, { repeat: false });
  T.vend = canvasTexture(768, 512, (g, w, h) => {
    const rnd = lcg(13);
    for (let m = 0; m < 3; m++) {
      const x0 = m * 256;
      g.fillStyle = ['#ffd8d0', '#f4f8ff', '#d8e4ff'][m]; g.fillRect(x0, 0, 256, h);
      for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) {
        const x = x0 + 18 + c * 38, y = 30 + r * 112, col = `hsl(${Math.floor(rnd() * 360)}, 70%, ${45 + rnd() * 20}%)`;
        g.fillStyle = col; g.fillRect(x, y, 26, 64);
        g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(x + 4, y + 4, 5, 56);
        g.fillStyle = '#222'; g.fillRect(x - 2, y + 72, 30, 14);
        g.fillStyle = rnd() > 0.2 ? '#3f6' : '#f33'; g.fillRect(x + 8, y + 76, 10, 6);
      }
    }
  }, { repeat: false });
  T.screen = canvasTexture(512, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#8a8a8a');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,0.25)'; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
    g.font = 'bold 54px "Trebuchet MS", Arial, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#111';
    g.fillText('♪ SING ALONG ♪', w / 2, h * 0.45);
    g.font = '28px "Trebuchet MS", Arial, sans-serif'; g.fillText('tonight · open stage', w / 2, h * 0.7);
  }, { repeat: false });
  T.sky = canvasTexture(1024, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#05060e'); gr.addColorStop(0.35, '#0c0e22'); gr.addColorStop(0.48, '#2a1a3a'); gr.addColorStop(0.52, '#3a2440'); gr.addColorStop(1, '#0a0a12');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const rnd = lcg(19);
    for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(255,255,255,${rnd() * 0.6})`; g.fillRect(rnd() * w, rnd() * h * 0.42, 1.2, 1.2); }
    const u = ((Math.atan2(MOON_DIR.z, -MOON_DIR.x) / (2 * Math.PI)) + 1) % 1, v = Math.acos(MOON_DIR.y) / Math.PI;
    blob(g, u * w, v * h, 90, 'rgba(160,180,255,0.35)');
    g.fillStyle = '#e8ecff'; g.beginPath(); g.arc(u * w, v * h, 12, 0, 7); g.fill();
    for (let i = 0; i < 12; i++) { const x = rnd() * w, y = h * (0.3 + rnd() * 0.15); g.strokeStyle = `rgba(80,60,110,${0.15 + rnd() * 0.2})`; g.lineWidth = 8 + rnd() * 14; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 100, y - 8, x + 220 + rnd() * 160, y + 6); g.stroke(); }
  }, { repeat: false });
  T.win = canvasTexture(1024, 1024, (g) => {
    const rnd = lcg(29);
    const cell = (k, fn) => { const x = (k % 4) * 256, y = Math.floor(k / 4) * 256; g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, 256, 256); g.clip(); fn(256, 256); g.restore(); };
    const room = (w, h, top = '#ffffff', bot = '#b8b8b8') => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, top); gr.addColorStop(1, bot); g.fillStyle = gr; g.fillRect(0, 0, w, h); };
    const lampGlow = (x, y, r) => blob(g, x, y, r, 'rgba(255,255,255,0.9)');
    const dark = (a = 0.85) => `rgba(28,28,32,${a})`;
    cell(0, (w, h) => { room(w, h); for (let y = 6; y < h; y += 13) { g.fillStyle = 'rgba(120,120,120,0.55)'; g.fillRect(0, y, w, 3); g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(0, y + 3, w, 2); } g.fillStyle = dark(0.5); g.fillRect(w * 0.82, 0, 3, h * 0.8); });
    cell(1, (w, h) => { room(w, h, '#ffffff', '#d8d8d8'); lampGlow(w / 2, h * 0.3, 90); for (const s of [0, 1]) { for (let i = 0; i < 9; i++) { const x = s ? w - (i + 1) * 9 : i * 9; g.fillStyle = `rgba(${i % 2 ? 150 : 120},${i % 2 ? 150 : 120},${i % 2 ? 150 : 120},0.95)`; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 9, 0); g.lineTo(x + 9 + (s ? 14 : -14) * (i / 9), h); g.lineTo(x + (s ? 14 : -14) * (i / 9), h); g.fill(); } } });
    cell(2, (w, h) => { room(w, h, '#f4f4f4', '#9a9a9a'); lampGlow(w * 0.55, 18, 70); g.fillStyle = dark(); g.fillRect(w * 0.53, 0, 4, 22); g.fillRect(w * 0.15, h * 0.28, 70, 52); g.fillStyle = 'rgba(200,200,200,0.9)'; g.fillRect(w * 0.15 + 6, h * 0.28 + 6, 58, 40); g.fillStyle = dark(); g.fillRect(0, h * 0.74, w * 0.7, h * 0.26); g.beginPath(); g.arc(w * 0.82, h * 0.7, 30, 0, 7); g.fill(); g.fillRect(w * 0.8, h * 0.7, 6, h * 0.3); });
    cell(3, (w, h) => { room(w, h); lampGlow(w * 0.3, h * 0.35, 80); g.fillStyle = dark(); g.beginPath(); g.arc(w * 0.45, h * 0.52, 26, 0, 7); g.fill(); g.beginPath(); g.ellipse(w * 0.45, h * 0.98, 62, 80, 0, Math.PI, 0); g.fill(); });
    cell(4, (w, h) => { g.fillStyle = '#26262c'; g.fillRect(0, 0, w, h); blob(g, w * 0.5, h * 0.55, 130, 'rgba(150,170,255,0.55)'); g.fillStyle = 'rgba(230,240,255,0.95)'; g.fillRect(w * 0.25, h * 0.4, w * 0.5, h * 0.3); g.fillStyle = dark(1); g.fillRect(w * 0.1, h * 0.78, w * 0.8, h * 0.22); });
    cell(5, (w, h) => { g.fillStyle = '#14171f'; g.fillRect(0, 0, w, h); for (let i = 0; i < 3; i++) { g.fillStyle = `rgba(120,140,190,${0.08 + i * 0.03})`; g.beginPath(); const x = 40 + i * 70; g.moveTo(x, 0); g.lineTo(x + 30, 0); g.lineTo(x - 70, h); g.lineTo(x - 100, h); g.fill(); } blob(g, w * 0.8, h * 0.2, 60, 'rgba(255,120,180,0.12)'); });
    cell(6, (w, h) => { room(w, h, '#ffffff', '#cfcfcf'); lampGlow(w * 0.7, h * 0.3, 90); g.fillStyle = dark(); for (let i = 0; i < 4; i++) { const x = 30 + i * 60; g.fillRect(x - 14, h * 0.82, 28, h * 0.18); for (let k = 0; k < 6; k++) { g.beginPath(); g.ellipse(x + Math.cos(k) * 16, h * 0.74 - k * 6, 14, 6, k, 0, 7); g.fill(); } } });
    cell(7, (w, h) => { room(w, h, '#ffffff', '#e0e0e0'); g.fillStyle = 'rgba(80,80,80,0.6)'; g.fillRect(w / 2 - 3, 0, 6, h); g.fillRect(0, h / 2 - 3, w, 6); lampGlow(w * 0.25, h * 0.25, 60); g.fillStyle = 'rgba(40,40,44,0.8)'; g.beginPath(); g.arc(w * 0.72, h * 0.66, 20, 0, 7); g.fill(); g.fillRect(w * 0.62, h * 0.74, 44, h * 0.3); });
    const shop = (k, fn) => { const x = (k % 2) * 512, y = (2 + Math.floor(k / 2)) * 256; g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, 512, 256); g.clip(); fn(512, 256); g.restore(); };
    const shelves = (w, h, n, x0, x1) => { for (let r = 0; r < n; r++) { const y = 40 + r * ((h - 70) / n); g.fillStyle = 'rgba(90,90,96,0.9)'; g.fillRect(x0, y + 36, x1 - x0, 5); for (let x = x0 + 4; x < x1 - 10; x += 9 + rnd() * 5) { g.fillStyle = `hsl(${Math.floor(rnd() * 360)},${50 + rnd() * 40}%,${45 + rnd() * 25}%)`; const hh = 16 + rnd() * 18; g.fillRect(x, y + 36 - hh, 7 + rnd() * 4, hh); } } };
    shop(0, (w, h) => { room(w, h, '#ffffff', '#e8e8e8'); for (let x = 40; x < w; x += 110) lampGlow(x, 4, 50); shelves(w, h, 4, 10, w * 0.62); g.fillStyle = 'rgba(200,200,205,1)'; g.fillRect(w * 0.7, h * 0.62, w * 0.3, h * 0.38); g.fillStyle = dark(0.9); g.beginPath(); g.arc(w * 0.82, h * 0.46, 18, 0, 7); g.fill(); g.fillRect(w * 0.77, h * 0.52, 50, 50); });
    shop(1, (w, h) => { room(w, h, '#f8f0e8', '#a89a8a'); for (const x of [90, 250, 410]) { g.fillStyle = dark(); g.fillRect(x - 1, 0, 2, 50); g.beginPath(); g.arc(x, 56, 16, Math.PI, 0); g.fill(); lampGlow(x, 66, 46); } for (const x of [40, 300]) { g.fillStyle = dark(0.9); g.fillRect(x, 90, 150, 60); g.fillStyle = 'rgba(255,255,255,0.7)'; for (let i = 0; i < 4; i++) g.fillRect(x + 12, 102 + i * 12, 80 + rnd() * 50, 4); } g.fillStyle = dark(); g.fillRect(0, h * 0.72, w, h * 0.28); for (const x of [120, 200, 380]) { g.beginPath(); g.arc(x, h * 0.62, 17, 0, 7); g.fill(); g.fillRect(x - 22, h * 0.66, 44, 30); } });
    shop(2, (w, h) => { room(w, h, '#ffffff', '#d0d0d0'); for (let x = 30; x < w; x += 120) lampGlow(x + 40, 10, 60); g.fillStyle = 'rgba(90,90,96,0.9)'; g.fillRect(20, 70, w - 40, 4); for (let x = 30; x < w - 30; x += 16 + rnd() * 6) { g.fillStyle = `hsl(${Math.floor(rnd() * 360)},${40 + rnd() * 40}%,${40 + rnd() * 30}%)`; g.fillRect(x, 74, 13, 70 + rnd() * 50); } g.fillStyle = 'rgba(160,160,165,1)'; g.fillRect(0, h * 0.86, w, h * 0.14); });
    shop(3, (w, h) => { room(w, h, '#3a3236', '#1e1a1c'); blob(g, w / 2, h * 0.35, 260, 'rgba(255,230,200,0.55)'); shelves(w, h, 3, 30, w - 30); g.fillStyle = dark(1); g.fillRect(0, h * 0.7, w, h * 0.3); g.fillStyle = 'rgba(255,220,180,0.6)'; g.fillRect(0, h * 0.7, w, 4); for (const x of [100, 170, 330]) { g.beginPath(); g.arc(x, h * 0.6, 16, 0, 7); g.fill(); } });
  }, { repeat: false });
  T.puff = canvasTexture(64, 64, (g, w, h) => blob(g, w / 2, h / 2, w / 2, 'rgba(255,255,255,1)'), { repeat: false });
  return T;
}

