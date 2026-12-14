// SKYHOOP STADIUM: an old wizard-sports stadium in the highlands at golden hour. Played with wands
// (userData.weapons = 'wand'). The pitch is ringed by a wooden barrier; behind it the oval of
// spectator towers draped in team colours and full stands rises up. ALPHA spawns under its three ring
// goals at the north end, BRAVO at the south end. On the pitch: a giant broken chess set, bubbling
// cauldrons, a ruined rune arch, a climbable tower of giant books with a quill, school trunks, broom
// racks, training hoops and the ball chest at the centre; candles float above the pitch.
// Point-symmetric like the other maps: pieces are written in north-half coordinates (MapKit.Kit).
import * as THREE from 'three';
import { Occluders } from './Occluders.js';
import { boxAt, worldUV, canvasTexture, lcg } from './ViewKit.js';
import { bakedMaterial } from './BakedLight.js';
import { cloudSky } from './OutdoorSky.js';
import { Kit, darken, lighten, at, cyl, colored, panel, face, turn, boxAO, buildBuckets, skyDome } from './MapKit.js';

const HX = 30, HZ = 20, WALL_H = 2.4;
const TEAM = [0x2f6fd0, 0xc8322e];                 // ALPHA blue, BRAVO red (banners, stands)
const TEAM_DARK = [0x1a3a78, 0x6e1a1a];
const SUN_DIR = new THREE.Vector3(-0.78, 0.34, 0.52).normalize();
const EA = 45, EB = 31;                            // inner ellipse of the stands
const GOLD = 0xd8a43a, MARBLE = [0xe9e4da, 0x2c2a30];
const CREST = { alpha: 0, bravo: 1, pennant: 2, rune: 3 };
const crestUV = (k) => [(k % 2) / 2, 1 - (Math.floor(k / 2) + 1) / 2, (k % 2) / 2 + 0.5, 1 - Math.floor(k / 2) / 2];

function lamp(K, x, y, z, color, power, range, los = false) {
  if (K.view) K.lamps.push({ pos: new THREE.Vector3(x * K.s, y, z * K.s), color, power, range, wrap: 0.4, los: los ? undefined : false });
}
const lathe = (pts, seg = 20) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

// ------------------------------------------------------------------ pitch pieces (north half)
// Blender models (tools/blender/stadium.py -> assets/models/stadium.glb): role -> [bucket, colour, uv tile]
const CAULDRON = { iron: ['iron', 0x4a4a52], dark: ['iron', 0x2a2a2e], stone: ['stone', 0x8a8478, 1], potion: ['potion', 0x4fd060], glow: ['glow', 0xff8a30], wood: ['wood', 0x3a2416, 1] };
const HOOP = { gold: ['gold', GOLD], stone: ['stone', 0x9a9288, 1], wood: ['wood', 0x6a4428, 1] };
const CRATE = { wood: ['wood', 0x6a4226, 1], darkwood: ['wood', 0x4a2e18, 1], iron: ['iron', 0x3a3a3e], gold: ['gold', 0xa88238], leather: ['leather', 0x9a2a22, 1], strap: ['leather', 0x3a2414, 1] };
const chessRoles = (col) => ({ marble: ['marble', col, 1.5], trim: ['gold', GOLD], eye: ['iron', 0x151515] });

// a ring in the x-y plane (centre cx, cy; radius R, tube r) as a chain of boxes, each resting on the
// one below (no box hangs in the air: see the maps test); the lowest rests on y0
function ringSolids(K, cx, cy, cz, R, r, y0, n = 24) {
  for (let i = 0; i < n; i++) {
    const a0 = -Math.PI / 2 + 2 * Math.PI * i / n, a1 = a0 + 2 * Math.PI / n;
    const x0 = cx + R * Math.cos(a0), x1 = cx + R * Math.cos(a1), y_0 = cy + R * Math.sin(a0), y_1 = cy + R * Math.sin(a1);
    let lo = Math.min(y_0, y_1), hi = Math.max(y_0, y_1);
    if (i === 0 || i === n - 1) lo = y0;                    // the bottom ones sit on the post
    if (hi - lo < 0.02) hi = lo + r;                          // flat at the very top
    K.solid([Math.min(x0, x1) - r, lo, cz - r], [Math.max(x0, x1) + r, hi, cz + r], 'can');
  }
}

function goals(K) {
  for (const [x, h] of [[-5, 9.5], [0, 12.5], [5, 9.5]]) {
    const z = 18.6;
    K.disc(x, z, 0.76, 0.2);
    K.disc(x, z, 0.64, 0.72, 'can', 0.2);
    K.solid([x - 0.13, 0.9, z - 0.13], [x + 0.13, h - 1.4, z + 0.13], 'can');
    if (!K.view) continue;
    K.geo('stone', colored(at(lathe([[0, 0], [0.82, 0], [0.82, 0.18], [0.7, 0.26], [0.66, 0.72], [0.74, 0.8], [0.74, 0.92], [0, 0.92]], 18), x, 0, z), 0xb8b0a2));
    const pole = new THREE.CylinderGeometry(0.13, 0.2, h - 2.25, 12).translate(x, 0.9 + (h - 2.25) / 2, z);
    K.geo('wood', colored(pole, 0x9a6a3a));
    for (let y = 1.6; y < h - 1.6; y += 1.2) K.geo('gold', colored(at(new THREE.TorusGeometry(0.17 - y * 0.004, 0.035, 6, 16).rotateX(Math.PI / 2), x, y, z), GOLD));
    // the ring goal: gold hoop with a rune band, a little crown where it meets the pole
    K.geo('gold', colored(at(new THREE.TorusGeometry(1.35, 0.11, 10, 44), x, h, z), GOLD));
    K.geo('rune', colored(at(new THREE.TorusGeometry(1.35, 0.125, 4, 44, Math.PI * 2).scale(1, 1, 0.35), x, h, z), TEAM[K.team]));
    K.geo('gold', colored(at(new THREE.ConeGeometry(0.16, 0.5, 8).rotateX(Math.PI), x, h - 1.6, z), GOLD));
    for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) K.geo('gold', colored(at(new THREE.SphereGeometry(0.11, 10, 8), x + Math.cos(a) * 1.35, h + Math.sin(a) * 1.35, z), lighten(GOLD, 0.2)));
    K.sparks.push([x * K.s, h, z * K.s]);
  }
}

function spawnArea(K) {
  // team bench with backrest (west) and a broom rack (east)
  K.solid([-10, 0.42, 13.3], [-6.8, 0.52, 13.85], 'low');                 // seat (shots pass under it)
  K.solid([-10, 0.62, 13.8], [-6.8, 0.98, 13.93], 'low');                 // backrest
  for (const x of [-9.8, -8.4, -7.0]) K.solid([x - 0.06, 0, 13.35], [x + 0.06, 0.42, 13.85], 'low');
  for (const x of [7.0, 9.8]) K.solid([x - 0.08, 0, 13.42], [x + 0.08, 1.25, 13.58], 'medium');   // the broom rack: posts, rail
  K.solid([6.9, 1.08, 13.42], [9.9, 1.2, 13.58], 'medium');
  for (let i = 0; i < 6; i++) {   // brooms leaning on the rail: straw at the bottom, the stick in slices up to the rail
    const x = 7.3 + i * 0.47;
    K.solid([x - 0.09, 0, 12.88], [x + 0.09, 0.5, 13.06], 'low');
    for (let k = 0; k < 3; k++) { const y0 = 0.5 + k * 0.4, y1 = y0 + 0.4; K.solid([x - 0.035, y0, 13.0 + (y0 - 0.5) * 0.3], [x + 0.035, y1, 13.07 + (y1 - 0.5) * 0.3], 'low'); }
  }
  if (!K.view) return;
  const tc = TEAM[K.team];
  K.box([-10, 0.42, 13.3], [-6.8, 0.52, 13.85], 'wood', 0x8a5a32, { solid: false });
  K.box([-10, 0.62, 13.8], [-6.8, 0.98, 13.92], 'wood', 0x7a4a2a, { solid: false });
  for (const x of [-9.8, -8.4, -7.0]) K.box([x - 0.06, 0, 13.35], [x + 0.06, 0.42, 13.85], 'wood', 0x5a3a22, { solid: false });
  K.box([-10.02, 0.78, 13.93], [-6.78, 0.9, 13.96], 'fabric', tc, { solid: false });
  for (const x of [7.0, 9.8]) K.box([x - 0.08, 0, 13.42], [x + 0.08, 1.25, 13.58], 'wood', 0x5a3a22, { solid: false });
  K.box([6.9, 1.08, 13.42], [9.9, 1.2, 13.58], 'wood', 0x6a4428, { solid: false });
  for (let i = 0; i < 6; i++) {   // brooms leaning on the rail
    const x = 7.3 + i * 0.47, lean = Math.atan(0.3);           // dz/dy = 0.3: the top rests on the rail
    const stick = new THREE.CylinderGeometry(0.025, 0.03, 1.25, 6).rotateX(lean).translate(x, 1.12, 13.035 + 0.62 * 0.3);
    K.geo('wood', colored(stick, 0x7a5232));
    K.geo('straw', colored(new THREE.CylinderGeometry(0.09, 0.13, 0.5, 12).translate(x, 0.25, 12.97), 0xc89a52));
    K.geo('wood', colored(new THREE.CylinderGeometry(0.035, 0.035, 0.08, 6).rotateX(lean).translate(x, 0.52, 13.04), 0x3a2a1a));
  }
  // rune circle on the ground at the spawn, in the team colour
  K.geo('rune', colored(at(new THREE.CircleGeometry(3.6, 48).rotateX(-Math.PI / 2), 0, 0.012, 15.6), tc));
  lamp(K, 0, 0.8, 15.6, tc, 1.4, 6);
}

function chess(K) {
  const col = MARBLE[K.team], dark = darken(col, 0.12);
  // rook
  K.disc(-7, 3.5, 0.94, 0.42);
  K.disc(-7, 3.5, 0.68, 1.98, 'can', 0.42);
  K.disc(-7, 3.5, 0.86, 0.7, 'can', 2.4);
  // knight: plinth, then the head in three slices that follow its outline
  K.disc(8.5, 5.5, 0.88, 0.6);
  K.solid([8.06, 0.6, 4.95], [8.94, 1.65, 6.05], 'tall');
  K.solid([8.06, 1.65, 4.95], [8.94, 2.15, 6.4], 'tall');
  K.solid([8.06, 2.15, 5.1], [8.94, 2.7, 5.95], 'tall');
  // pawns
  for (const [x, z] of [[-2.8, 8.6], [3.6, 9.4]]) {
    K.disc(x, z, 0.6, 0.42);
    K.disc(x, z, 0.32, 0.73, 'can', 0.42);
    K.disc(x, z, 0.3, 0.6, 'can', 1.15);
  }
  // fallen king lying along x: an octagon of boxes round the body, a wider one at the foot
  for (const [x0, x1, r] of [[-15.4, -15.16, 0.5], [-15.16, -12.85, 0.36]]) for (const [a, b] of [[0.92, 0.38], [0.38, 0.92], [0.7, 0.7]]) {
    K.solid([x0, Math.max(0, 0.5 - a * r), 2.15 - b * r], [x1, 0.5 + a * r, 2.15 + b * r], 'low');
  }
  K.solid([-12.7, 0.35, 2.0], [-12.2, 0.65, 2.3], 'low');          // the broken-off cross: stub and arm
  K.solid([-11.9, 0, 2.6], [-11.4, 0.28, 3.1], 'low');
  if (!K.view) return;
  const R = chessRoles(col);
  if (K.model('stadium_rook', -7, 0, 3.5, R)) {
    K.model('stadium_knight', 8.5, 0, 5.5, R);
    for (const [x, z] of [[-2.8, 8.6], [3.6, 9.4]]) K.model('stadium_pawn', x, 0, z, R);
    K.model('stadium_king', -15.4, 0, 2.15, R);
    K.model('stadium_cross', 0, 0, 0, R);
    for (const [x, z, r] of [[-13.2, 3.4, 0.16], [-11.0, 1.4, 0.12], [-6.0, 4.7, 0.14]]) K.geo('marble', colored(at(new THREE.DodecahedronGeometry(r), x, r * 0.6, z), col));
    return;
  }
  const base = (x, z, r, y0 = 0) => [[0, y0], [r, y0], [r, y0 + 0.16], [r * 0.9, y0 + 0.24], [r * 0.92, y0 + 0.36], [r * 0.78, y0 + 0.42]];
  K.geo('marble', colored(at(lathe([...base(0, 0, 0.98), [0.72, 0.6], [0.66, 2.4], [0.86, 2.55], [0.9, 3.1], [0, 3.1]], 24), -7, 0, 3.5), col));
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    K.geo('marble', colored(new THREE.BoxGeometry(0.34, 0.38, 0.3).rotateY(-a).translate(-7 + Math.cos(a) * 0.72, 3.28, 3.5 + Math.sin(a) * 0.72), col));
  }
  K.geo('marble', colored(at(new THREE.TorusGeometry(0.8, 0.06, 6, 24).rotateX(Math.PI / 2), -7, 2.5, 3.5), dark));
  // knight: plinth, neck and head with a mane
  K.geo('marble', colored(at(lathe([...base(0, 0, 0.92), [0.7, 0.6], [0, 0.6]], 24), 8.5, 0, 5.5), col));
  const head = new THREE.Shape();
  head.moveTo(-0.55, 0); head.lineTo(0.55, 0); head.lineTo(0.5, 0.9); head.quadraticCurveTo(0.8, 1.5, 0.35, 2.0); head.lineTo(-0.1, 2.25);
  head.quadraticCurveTo(-0.45, 2.15, -0.9, 1.55); head.lineTo(-1.05, 1.2); head.quadraticCurveTo(-0.9, 1.0, -0.5, 1.15); head.quadraticCurveTo(-0.6, 0.6, -0.55, 0);
  const hg = new THREE.ExtrudeGeometry(head, { depth: 0.8, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2, curveSegments: 8 }).translate(0, 0, -0.4);
  K.geo('marble', colored(hg.rotateY(Math.PI / 2).translate(8.5, 0.6, 5.5), col));
  for (const s of [-1, 1]) K.geo('marble', colored(at(new THREE.SphereGeometry(0.07, 8, 6), 8.5 + s * 0.42, 2.15, 5.0), 0x151515));
  // pawns
  for (const [x, z] of [[-2.8, 8.6], [3.6, 9.4]]) K.geo('marble', colored(at(lathe([...base(0, 0, 0.64), [0.4, 0.5], [0.28, 1.15], [0.42, 1.22], [0.24, 1.3], [0.3, 1.46], [0.32, 1.6], [0.2, 1.74], [0, 1.78]], 20), x, 0, z), col));
  // fallen king: body along x, broken cross
  const king = lathe([[0, 0], [0.55, 0], [0.55, 0.14], [0.46, 0.24], [0.36, 1.6], [0.5, 1.72], [0.34, 1.84], [0.4, 2.4], [0.3, 2.6], [0, 2.62]], 20);
  K.geo('marble', colored(king.rotateZ(-Math.PI / 2).translate(-15.4, 0.5, 2.15), col));
  K.geo('marble', colored(boxAt([-12.7, 0.35, 2.0], [-12.2, 0.65, 2.3]), col));
  K.geo('marble', colored(boxAt([-11.9, 0, 2.6], [-11.4, 0.28, 3.1]), col));
  for (const [x, z, r] of [[-13.2, 3.4, 0.16], [-11.0, 1.4, 0.12], [-6.0, 4.7, 0.14]]) K.geo('marble', colored(at(new THREE.DodecahedronGeometry(r), x, r * 0.6, z), col));
}

function cauldron(K, x, z) {
  K.disc(x, z, 0.62, 0.45);
  K.disc(x, z, 0.95, 0.83, 'can', 0.45);
  if (!K.view) return;
  lamp(K, x, 1.6, z, 0x6aff8a, 2.0, 6.5);
  lamp(K, x, 0.4, z, 0xff8a30, 1.2, 3.5);
  K.bubbles.push([x * K.s, 1.15, z * K.s]);
  if (K.model('stadium_cauldron', x, 0, z, CAULDRON, x)) return;
  K.geo('iron', colored(at(lathe([[0, 0.25], [0.55, 0.28], [0.9, 0.5], [1.02, 0.8], [0.96, 1.08], [0.86, 1.18], [0.95, 1.22], [0.95, 1.28], [0.8, 1.26], [0.78, 1.12]], 24), x, 0, z), 0x4a4a52));
  for (let i = 0; i < 3; i++) {
    const a = i * 2.094 + 0.3;
    K.geo('iron', colored(new THREE.CylinderGeometry(0.06, 0.04, 0.55, 6).rotateZ(Math.cos(a) * 0.35).rotateX(-Math.sin(a) * 0.35).translate(x + Math.cos(a) * 0.62, 0.26, z + Math.sin(a) * 0.62), 0x2a2a2e));
  }
  K.geo('glow', colored(at(new THREE.CircleGeometry(0.8, 24).rotateX(-Math.PI / 2), x, 1.13, z), (c, px, py, pz) => c.setHex(Math.hypot(px - x, pz - z) < 0.45 ? 0x7aff8a : 0x2fae4a)));
  // embers and small flames under the pot
  for (let i = 0; i < 5; i++) {
    const a = i * 1.257;
    K.geo('wood', colored(new THREE.CylinderGeometry(0.06, 0.07, 0.8, 6).rotateZ(Math.PI / 2).rotateY(a).translate(x, 0.07, z), 0x3a2416));
  }
  for (let i = 0; i < 4; i++) K.geo('glow', colored(at(new THREE.ConeGeometry(0.12, 0.32, 6), x + Math.cos(i * 1.6) * 0.25, 0.22, z + Math.sin(i * 1.6) * 0.25), i % 2 ? 0xffa030 : 0xff6a1a));
}

function ruins(K) {
  for (const x of [-22.5, -17.5]) K.box([x - 0.55, 0, 7.4], [x + 0.55, 3.7, 8.6], 'stone', 0xb8aea0, { kind: 'tall', uv: 1.5 });
  K.box([-23.1, 3.7, 7.35], [-16.9, 4.3, 8.65], 'stone', 0xb0a698, { kind: 'roof', uv: 1.5 });
  K.box([-19.6, 0, 10.2], [-18.2, 0.72, 11.2], 'stone', 0xa89e90, { kind: 'low', uv: 1.5 });
  K.box([-24.6, 0, 4.4], [-23.2, 1.05, 5.7], 'stone', 0xb0a698, { kind: 'low', uv: 1.5 });
  K.box([-21.6, 0, 3.6], [-20.6, 0.5, 4.4], 'stone', 0xa49a8c, { kind: 'low', uv: 1.5 });
  if (!K.view) return;
  // the round arch over the lintel and glowing runes on the pillars
  for (let i = 0; i < 9; i++) {
    const a0 = Math.PI * i / 9, a1 = Math.PI * (i + 1) / 9, am = (a0 + a1) / 2, r = 2.55;
    const g = new THREE.BoxGeometry(0.98, 0.55, 1.1).rotateZ(am - Math.PI / 2).translate(-20 + Math.cos(am) * r, 4.3 + Math.sin(am) * r * 0.75, 8);
    K.geo('stone', colored(worldUV(g, 1.5), i % 2 ? 0xb8aea0 : 0xa8a090));
  }
  K.geo('stone', colored(worldUV(boxAt([-20.4, 6.0, 7.5], [-19.6, 6.65, 8.5]), 1.5), 0xc8beb0));
  for (const x of [-22.5, -17.5]) for (const s of [-1, 1]) {
    const g = panel(0.7, 2.4, [0, 0, 0.25, 1]).translate(0, 0, 0);
    K.geo('runes', colored(turn(g, 0, s).translate(x, 1.9, 8 + s * 0.61), 0x9ff0ff));
  }
  lamp(K, -20, 1.8, 8, 0x8ff0ff, 1.3, 5);
  // moss on the stones
  for (const [a, b] of [[[-23.05, 0, 7.35], [-21.95, 0.35, 8.65]], [[-18.05, 0, 7.35], [-16.95, 0.25, 8.65]]]) K.geo('grassy', colored(worldUV(boxAt(a, b), 1), 0x6a8a3a));
}

function books(K) {
  const B = [[[17, 0, 6], [21, 0.9, 9.2], 0x6a1e22], [[17.4, 0.9, 6.3], [20.6, 1.7, 8.8], 0x1e3a5a], [[17.9, 1.7, 6.6], [20.3, 2.4, 8.5], 0x2a4a22]];
  for (const [a, b] of B) K.solid(a, b, 'low');
  if (!K.view) return;
  B.forEach(([a, b, col], i) => {
    const w = b[0] - a[0], d = b[2] - a[2];
    const bound = K.model('detail_book', a[0] + w / 2, a[1], a[2] + d / 2, {
      cover: ['leather', col, 1], foil: ['gold', GOLD], pages: ['pages', 0xf0e6cc, 0.6],
    }, 0, [w, b[1] - a[1], d]);
    if (!bound) {
      const t = 0.07;
      K.box([a[0] - 0.05, a[1], a[2] - 0.05], [b[0] + 0.05, a[1] + t, b[2] + 0.05], 'leather', col, { solid: false, uv: 1 });
      K.box([a[0] - 0.05, b[1] - t, a[2] - 0.05], [b[0] + 0.05, b[1], b[2] + 0.05], 'leather', col, { solid: false, uv: 1 });
      K.box([a[0] - 0.05, a[1], a[2] - 0.05], [a[0] + 0.12, b[1], b[2] + 0.05], 'leather', col, { solid: false, uv: 1 });   // spine (west)
      const pages = boxAt([a[0] + 0.1, a[1] + t, a[2] + 0.02], [b[0] - 0.02, b[1] - t, b[2] - 0.02]);
      K.geo('pages', colored(worldUV(pages, 0.6, 0.6), 0xf0e6cc));
      for (const z of [a[2] + 0.5, b[2] - 0.5]) K.box([a[0] - 0.07, a[1] + 0.12, z - 0.08], [a[0] + 0.02, b[1] - 0.12, z + 0.08], 'gold', GOLD, { solid: false });
    }
    K.geo('runes', colored(turn(panel(0.5, (b[1] - a[1]) * 0.6, [0.25 + (i % 3) * 0.25, 0, 0.5 + (i % 3) * 0.25, 1]), -1, 0).translate(a[0] - 0.08, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), 0xffd890));
  });
  // a giant quill in an ink pot on the top book
  K.geo('iron', colored(at(lathe([[0, 0], [0.34, 0], [0.38, 0.2], [0.3, 0.42], [0.16, 0.5], [0.18, 0.58], [0, 0.58]], 16), 19.4, 2.4, 7.4), 0x1a1a24));
  const q0 = new THREE.Vector3(19.4, 2.85, 7.4), dir = new THREE.Vector3(-0.45, 1, 0.25).normalize();
  K.geo('wood', colored(new THREE.CylinderGeometry(0.03, 0.012, 2.8, 6).translate(0, 1.4, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)).translate(q0.x, q0.y, q0.z), 0xe8e0d0));
  const side = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 0, 1)).normalize();
  for (const s of [-1, 1]) {
    const p = (t, w) => q0.clone().addScaledVector(dir, t).addScaledVector(side, s * w).toArray();
    K.geo('feather', colored(face(p(0.7, 0.02), p(2.9, 0.02), p(2.5, 0.42), p(1.0, 0.28), [side.x * s + 0.01, side.y * s + 0.3, side.z * s + 0.5]), 0xf4f0e8));
    K.geo('feather', colored(face(p(0.7, 0.02), p(1.0, 0.28), p(2.5, 0.42), p(2.9, 0.02), [-(side.x * s) + 0.01, -(side.y * s) - 0.3, -(side.z * s) - 0.5]), 0xe8e2d8));
  }
}

function trunks(K) {
  for (const [x0, z0, rot] of [[-21.2, 14.6, 0], [0.6, 11.4, 1], [22.6, 13.2, 0]]) {
    const w = rot ? 0.95 : 1.7, d = rot ? 1.7 : 0.95;
    const lc = [0x5a3020, 0x2a3a4a, 0x4a2a3a][Math.abs(Math.round(x0)) % 3];
    K.solid([x0, 0, z0], [x0 + w, 0.88, z0 + d], 'low');
    if (!K.view) continue;
    if (K.model('stadium_trunk', rot ? x0 + w : x0, 0, z0, { leather: ['leather', lc, 1], strap: ['leather', 0x2a1a12, 1], gold: ['gold', 0xb08a3a] }, rot ? -Math.PI / 2 : 0)) continue;
    K.box([x0, 0, z0], [x0 + w, 0.88, z0 + d], 'leather', lc, { solid: false, uv: 1 });
    K.box([x0 - 0.02, 0.62, z0 - 0.02], [x0 + w + 0.02, 0.7, z0 + d + 0.02], 'gold', 0xb08a3a, { solid: false });
    for (const k of [0.25, 0.75]) {
      if (rot) K.box([x0 - 0.015, 0, z0 + d * k - 0.05], [x0 + w + 0.015, 0.89, z0 + d * k + 0.05], 'leather', 0x2a1a12, { solid: false });
      else K.box([x0 + w * k - 0.05, 0, z0 - 0.015], [x0 + w * k + 0.05, 0.89, z0 + d + 0.015], 'leather', 0x2a1a12, { solid: false });
    }
    for (const [cx, cz] of [[x0, z0], [x0 + w, z0], [x0, z0 + d], [x0 + w, z0 + d]]) K.box([cx - 0.05, 0.75, cz - 0.05], [cx + 0.05, 0.9, cz + 0.05], 'gold', 0xb08a3a, { solid: false });
  }
}

function hoops(K) {
  for (const [x, z] of [[-10.5, 9.8], [13.2, 2.2]]) {
    K.round(x, z, 0.16, 0.95);
    ringSolids(K, x, 2.0, z, 1.0, 0.085, 0.95);
    if (!K.view) continue;
    if (K.model('stadium_hoop', x, 0, z, HOOP)) continue;
    K.geo('wood', colored(at(new THREE.CylinderGeometry(0.08, 0.12, 0.95, 8), x, 0.47, z), 0x6a4428));
    K.geo('stone', colored(at(new THREE.CylinderGeometry(0.4, 0.46, 0.14, 14), x, 0.07, z), 0x9a9288));
    K.geo('gold', colored(at(new THREE.TorusGeometry(1.0, 0.06, 8, 36), x, 2.0, z), GOLD));
    K.geo('gold', colored(at(new THREE.CylinderGeometry(0.05, 0.05, 0.12, 6), x, 0.98, z), GOLD));
  }
}

function centre(K) {
  K.solid([-1.45, 0, -0.85], [1.45, 1.05, 0.85], 'low');
  K.disc(-0.6, 0, 0.3, 0.58, 'can', 1.05);                         // the balls strapped on top
  for (const x of [0.35, 0.95]) K.disc(x, 0, 0.22, 0.44, 'can', 1.05);
  if (!K.view) return;
  if (K.model('stadium_crate', 0, 0, 0, CRATE)) return;
  K.box([-1.45, 0, -0.85], [1.45, 0.85, 0.85], 'wood', 0x6a4226, { solid: false, uv: 1 });
  K.box([-1.5, 0.85, -0.9], [1.5, 1.05, 0.9], 'wood', 0x5a3a20, { solid: false, uv: 1 });
  for (const x of [-1.0, 0, 1.0]) K.box([x - 0.07, -0.01, -0.87], [x + 0.07, 1.07, 0.87], 'iron', 0x3a3a3e, { solid: false });
  for (const [cx, cz] of [[-1.45, -0.85], [1.45, -0.85], [-1.45, 0.85], [1.45, 0.85]]) K.box([cx - 0.08, 0, cz - 0.08], [cx + 0.08, 1.08, cz + 0.08], 'gold', 0xa88238, { solid: false });
  // the balls strapped on top: a red leather one and two iron ones
  K.geo('leather', colored(at(new THREE.SphereGeometry(0.3, 18, 12), -0.6, 1.33, 0), 0x9a2a22));
  for (const x of [0.35, 0.95]) K.geo('iron', colored(at(new THREE.SphereGeometry(0.22, 16, 10), x, 1.27, 0), 0x2a2a30));
  for (const x of [-0.6, 0.35, 0.95]) K.geo('leather', colored(at(new THREE.TorusGeometry(0.24, 0.025, 6, 18).rotateY(Math.PI / 2), x, 1.27, 0), 0x3a2414));
  K.geo('gold', colored(at(new THREE.TorusGeometry(0.12, 0.02, 6, 16), 0, 0.55, 0.88), GOLD));
}

function barrier(K) {
  const H = WALL_H;
  K.solid([-31, 0, 19.6], [31, H, 21], 'tall');
  K.solid([29.6, 0, 0], [31, H, 19.6], 'tall');
  K.solid([-31, 0, 0], [-29.6, H, 19.6], 'tall');
  if (!K.view) return;
  const tc = TEAM[K.team];
  // inner faces: boards with posts, padded top rail, banners
  const wall = (x0, x1, z0, z1, n) => {
    K.box([x0, 0, z0], [x1, H - 0.18, z1], 'boards', 0x9a7048, { solid: false, uv: 2 });
    K.box([Math.min(x0, x1) - 0.05, H - 0.18, z0 - 0.06], [x1 + 0.05, H, z1 + 0.06], 'fabric', TEAM_DARK[K.team], { solid: false });
  };
  wall(-30, 30, 19.6, 19.85);
  K.box([29.6, 0, 0], [29.85, H - 0.18, 19.6], 'boards', 0x9a7048, { solid: false, uv: 2 });
  K.box([29.54, H - 0.18, 0], [29.9, H, 19.85], 'fabric', TEAM_DARK[K.team], { solid: false });
  K.box([-29.85, 0, 0], [-29.6, H - 0.18, 19.6], 'boards', 0x9a7048, { solid: false, uv: 2 });
  K.box([-29.9, H - 0.18, 0], [-29.54, H, 19.85], 'fabric', TEAM_DARK[K.team], { solid: false });
  for (let x = -27; x <= 27; x += 6) K.box([x - 0.12, 0, 19.45], [x + 0.12, H + 0.25, 19.6], 'wood', 0x5a3a22, { solid: false });
  for (let z = 3; z <= 18; z += 5) for (const s of [-1, 1]) K.box([s > 0 ? 29.45 : -29.6, 0, z - 0.12], [s > 0 ? 29.6 : -29.45, H + 0.25, z + 0.12], 'wood', 0x5a3a22, { solid: false });
  // banners: crest of the team between pennant strips
  for (const x of [-21, -12, 12, 21]) {
    K.geo('banner', colored(at(panel(2.2, 1.9, crestUV(K.team ? CREST.bravo : CREST.alpha)).rotateY(Math.PI), x, 1.2, 19.42), 0xffffff));
    K.geo('banner', colored(at(panel(1.4, 1.9, crestUV(CREST.pennant)).rotateY(Math.PI), x + 2.6, 1.2, 19.42), tc));
    K.geo('banner', colored(at(panel(1.4, 1.9, crestUV(CREST.pennant)).rotateY(Math.PI), x - 2.6, 1.2, 19.42), tc));
  }
  for (const z of [6, 14]) for (const s of [-1, 1]) K.geo('banner', colored(at(panel(2.2, 1.9, crestUV(K.team ? CREST.bravo : CREST.alpha)).rotateY(-s * Math.PI / 2), s * 29.42, 1.2, z), 0xffffff));
}

// The stands around the pitch: towers draped in the team colours and stepped stands full of people.
function stands(K) {
  if (!K.view) return;
  const tc = TEAM[K.team], td = TEAM_DARK[K.team];
  const N = 7, rnd = lcg(91 + K.team);
  const E = (t, k = 1) => [Math.cos(t) * EA * k, Math.sin(t) * EB * k];
  for (let i = 0; i < N; i++) {
    const t = i * Math.PI / N;
    const [x, z] = E(t, 1.07), nx = -x / EA / EA, nz = -z / EB / EB, nl = Math.hypot(nx, nz);
    const fx = nx / nl, fz = nz / nl;                               // facing the pitch
    const H = (Math.abs(Math.sin(t)) > 0.9 ? 19 : 14) + rnd() * 3, w = 4.6, top = H - 4.2;
    const T = (g) => { turn(g, fx, fz).translate(x, 0, z); return g; };
    // scaffold: four posts and cross braces
    for (const [px, pz] of [[-w / 2, -w / 2], [w / 2, -w / 2], [-w / 2, w / 2], [w / 2, w / 2]]) K.geo('wood', colored(T(boxAt([px - 0.16, 0, pz - 0.16], [px + 0.16, H - 2.2, pz + 0.16])), 0x6a4a2e));
    for (let y = 1.5; y < top - 1; y += 3) for (const s of [-1, 1]) {
      const g = new THREE.BoxGeometry(0.1, 0.1, Math.hypot(w, 3)).rotateX(Math.atan2(3, w) * s).translate(s * w / 2, y + 1.5, 0);
      K.geo('wood', colored(T(g), 0x5a3a22));
    }
    // draped fabric on the lower part (striped), the viewing box and a pointed roof with a flag
    for (const side of [0, 1, 2, 3]) {
      const g = panel(w, top - 1.2, [0, 0, w / 1.2, (top - 1.2) / 3]).translate(0, (top - 1.2) / 2 + 1.2, w / 2 + 0.02);
      g.rotateY(side * Math.PI / 2);
      K.geo('stripes', colored(T(g), side % 2 ? tc : lighten(tc, 0.1)));
    }
    K.geo('wood', colored(T(boxAt([-w / 2 - 0.3, top - 0.2, -w / 2 - 0.3], [w / 2 + 0.3, top, w / 2 + 0.3])), 0x5a3a22));
    for (const side of [0, 1, 2, 3]) {
      const g = boxAt([-w / 2 - 0.3, top, w / 2 + 0.22], [w / 2 + 0.3, top + 1.1, w / 2 + 0.3]).rotateY(side * Math.PI / 2);
      K.geo('fabric', colored(T(g), td));
      const crowd = panel(w + 0.4, 0.9, [rnd() * 0.5, 0, rnd() * 0.5 + 0.6, 0.45]).translate(0, top + 1.45, w / 2 - 0.1).rotateY(side * Math.PI / 2);
      if (side === 0) K.geo('crowd', colored(T(crowd), lighten(tc, 0.55)));
    }
    for (const [px, pz] of [[-w / 2, -w / 2], [w / 2, -w / 2], [-w / 2, w / 2], [w / 2, w / 2]]) K.geo('wood', colored(T(boxAt([px - 0.1, top, pz - 0.1], [px + 0.1, H - 1.6, pz + 0.1])), 0x5a3a22));
    const roof = new THREE.ConeGeometry(w * 0.85, 3.4, 4, 1, true).rotateY(Math.PI / 4).translate(0, H - 0.2, 0);
    K.geo('stripes', colored(T(roof), td));
    for (const y of [2.4, top - 0.4, H - 1.94]) {
      const span = y > top ? 5.57 : 4.78;
      K.geo('gold', colored(T(new THREE.BoxGeometry(span, 0.13, span).translate(0, y, 0)), GOLD));
    }
    K.geo('wood', colored(T(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6).translate(0, H + 2.4, 0)), 0x3a2a1a));
    K.flags.push({ pos: new THREE.Vector3(x * K.s, H + 3.2, z * K.s), color: tc, phase: rnd() * 6 });
    K.geo('banner', colored(T(panel(1.8, 2.6, crestUV(K.team ? CREST.bravo : CREST.alpha)).translate(0, top - 2.2, w / 2 + 0.06)), 0xffffff));
  }
  // stepped stands between the towers
  for (let i = 0; i < N; i++) {
    const t0 = i * Math.PI / N + 0.1, t1 = (i + 1) * Math.PI / N - 0.1, S = 8;
    // Swags follow the grandstand curve. All pennants share the existing fabric bucket.
    const rope = [];
    for (let j = 0; j <= 16; j++) {
      const a = i * Math.PI / N + j * Math.PI / (16 * N), [x, z] = E(a, 1.07);
      rope.push(new THREE.Vector3(x, 12.2 - 2.45 * Math.sin(j * Math.PI / 16), z));
    }
    K.geo('gold', colored(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rope), 20, 0.048, 4), GOLD));
    for (let j = 2; j < 14; j++) {
      const a = rope[j], b = rope[j + 1], tip = a.clone().lerp(b, 0.5);
      tip.y -= j % 3 === 0 ? 1.35 : 1.05;
      const flag = new THREE.BufferGeometry().setFromPoints([a, b, tip]);
      flag.computeVertexNormals();
      K.geo('stripes', colored(flag, [0xffd06a, tc, 0xfff0ce][j % 3]));
    }
    for (let j = 0; j < S; j++) {
      const a = t0 + (t1 - t0) * j / S, b = t0 + (t1 - t0) * (j + 1) / S;
      for (let r = 0; r < 6; r++) {
        const k0 = 1 + r * 0.03, k1 = 1 + (r + 1) * 0.03, y0 = 2.6 + r * 1.0, y1 = y0 + 1.0;
        const [ax0, az0] = E(a, k0), [bx0, bz0] = E(b, k0), [ax1, az1] = E(a, k1), [bx1, bz1] = E(b, k1);
        const u0 = (j * 0.25 + r * 0.37) % 1;
        const riser = face([ax0, y0, az0], [bx0, y0, bz0], [bx0, y1, bz0], [ax0, y1, az0], [-(ax0 + bx0) / 2, 0, -(az0 + bz0) / 2]);
        riser.attributes.uv.array.set([u0, 0.5, u0 + 0.25, 0.5, u0 + 0.25, 1, u0, 0.5, u0 + 0.25, 1, u0, 1]);
        K.geo('crowd', colored(riser, lighten(tc, 0.62 + 0.1 * Math.sin(j + r))));
        K.geo('wood', colored(face([ax0, y1, az0], [bx0, y1, bz0], [bx1, y1, bz1], [ax1, y1, az1], [0, 1, 0]), 0x7a5a3a));
      }
      // front wall under the stands and back wall
      const [ax, az] = E(a), [bx, bz] = E(b), [cx, cz] = E(a, 1.18), [dx, dz] = E(b, 1.18);
      K.geo('stripes', colored(face([ax, 0, az], [bx, 0, bz], [bx, 2.6, bz], [ax, 2.6, az], [-(ax + bx), 0, -(az + bz)]), j % 2 ? tc : td));
      K.geo('wood', colored(face([cx, 2.6, cz], [dx, 2.6, dz], [dx, 9.2, dz], [cx, 9.2, cz], [cx + dx, 0, cz + dz]), 0x5a3a22));
    }
  }
}

function floor(K) {
  // the sand track between barrier and stands is part of the ground colours (see ground())
  if (!K.view) return;
  // chalk lines: half-way line, centre circle, scoring arcs in front of the goals
  const line = (pts, w = 0.12) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz), nx = -dz / l * w / 2, nz = dx / l * w / 2;
      K.geo('chalk', colored(face([x0 + nx, 0.008, z0 + nz], [x1 + nx, 0.008, z1 + nz], [x1 - nx, 0.008, z1 - nz], [x0 - nx, 0.008, z0 - nz], [0, 1, 0]), 0xf4f4ea));
    }
  };
  if (K.s > 0) { line([[-29.5, 0], [29.5, 0]]); const c = []; for (let i = 0; i <= 48; i++) c.push([Math.cos(i / 48 * Math.PI * 2) * 4.2, Math.sin(i / 48 * Math.PI * 2) * 4.2]); line(c); }
  const arc = []; for (let i = 0; i <= 32; i++) { const a = Math.PI + i / 32 * Math.PI; arc.push([Math.cos(a) * 9, 19.4 + Math.sin(a) * 7.5]); } line(arc);
  line([[-29.5, 19.4], [29.5, 19.4]]);
}

function layout(K) {
  for (const s of [1, -1]) {
    K.s = s;
    goals(K); spawnArea(K); chess(K); ruins(K); books(K); trunks(K); hoops(K); barrier(K); stands(K); floor(K);
    cauldron(K, -12.5, 12.2); cauldron(K, 15.5, 14.6);
  }
  K.s = 1;
  centre(K);
}

// ------------------------------------------------------------------ arena
export function createStadium() {
  const occ = new Occluders();
  occ.bounds = { minX: -HX, maxX: HX, minZ: -HZ, maxZ: HZ };
  const K = new Kit(occ, false);
  K.sparks = []; K.bubbles = []; K.flags = []; K.runeUV = [];
  layout(K);
  const spawns = [];
  const V = (x, z) => new THREE.Vector3(x, 0, z);
  for (const [x, z] of [[0, 16.2], [-2.4, 16.2], [2.4, 16.2], [-4.8, 15.8], [4.8, 15.8], [-7.2, 16.0], [7.2, 16.0], [-3.6, 12.6], [3.6, 12.6]]) {
    spawns.push({ team: 0, pos: V(x, z), yaw: 0 });
    spawns.push({ team: 1, pos: V(-x, -z), yaw: Math.PI });
  }
  spawns.forEach((s, i) => { s.index = i; });
  return { occluders: occ, shapes: [], spawns, field: { halfX: HX, halfZ: HZ, wallH: WALL_H } };
}

// ------------------------------------------------------------------ view
const MATS = new WeakMap();
function stadiumMaterials() {
  if (MATS.has(stadiumMaterials)) return MATS.get(stadiumMaterials);
  const T = textures();
  const std = (o) => bakedMaterial(new THREE.MeshStandardMaterial(o));
  const add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false };
  const m = {
    grass: std({ map: T.grass, bumpMap: T.grass, bumpScale: 0.5, vertexColors: true, roughness: 0.95 }),
    chalk: std({ vertexColors: true, roughness: 0.9 }),
    grassy: std({ map: T.grass, vertexColors: true, roughness: 0.95 }),
    stone: std({ map: T.stone, vertexColors: true, roughness: 0.9 }),
    marble: std({ map: T.marble, vertexColors: true, roughness: 0.35, metalness: 0.05 }),
    wood: std({ map: T.wood, vertexColors: true, roughness: 0.75 }),
    boards: std({ map: T.boards, vertexColors: true, roughness: 0.8 }),
    leather: std({ map: T.leather, vertexColors: true, roughness: 0.6 }),
    pages: std({ map: T.pages, vertexColors: true, roughness: 0.9 }),
    iron: std({ vertexColors: true, roughness: 0.5, metalness: 0.25 }),
    gold: std({ vertexColors: true, roughness: 0.3, metalness: 0.75, emissive: 0x2a1c06 }),
    fabric: std({ map: T.cloth, vertexColors: true, roughness: 0.85 }),
    stripes: std({ map: T.stripes, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }),
    crowd: std({ map: T.crowd, vertexColors: true, roughness: 0.9 }),
    straw: std({ map: T.straw, vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }),
    feather: std({ map: T.feather, vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, alphaTest: 0.4 }),
    banner: std({ map: T.banners, vertexColors: true, roughness: 0.85, alphaTest: 0.5, side: THREE.DoubleSide }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    potion: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),   // a liquid you can paint (not a light)
    rune: new THREE.MeshBasicMaterial({ map: T.runeCircle, vertexColors: true, ...add }),
    runes: new THREE.MeshBasicMaterial({ map: T.runes, vertexColors: true, ...add }),
    sky: new THREE.MeshBasicMaterial({ map: T.sky, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false }),
    pano: new THREE.MeshBasicMaterial({ map: T.pano, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, toneMapped: false }),
    spark: new THREE.PointsMaterial({ map: T.dot, color: 0xffe6a0, size: 0.22, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    bubble: new THREE.PointsMaterial({ map: T.dot, color: 0x8aff9a, size: 0.3, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    wax: new THREE.MeshStandardMaterial({ color: 0xf2ead8, roughness: 0.6, emissive: 0x3a2a10 }),
    flame: new THREE.MeshBasicMaterial({ map: T.dot, color: 0xffc860, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    flag: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }),
  };
  MATS.set(stadiumMaterials, m);
  return m;
}

export function buildStadiumView(arena) {
  const M = stadiumMaterials();
  const group = new THREE.Group();
  group.name = 'arena';
  const scratch = new Occluders();
  const K = new Kit(scratch, true);
  K.lamps = []; K.sparks = []; K.bubbles = []; K.flags = []; K.runeUV = [];
  layout(K);
  ground(K.b);
  const ao = boxAO(scratch.boxes, { floorK: 0.45, roofK: 0.6 });
  buildBuckets(group, K.b, M, { lamps: K.lamps, boxes: scratch.boxes, ao }, {
    cast: { grass: false, chalk: false, crowd: false, banner: false, feather: false }, unlit: ['glow', 'rune', 'runes'], order: { rune: 2, runes: 2 },
  });
  const sky = skyDome(M.sky);
  const pano = new THREE.Mesh(new THREE.CylinderGeometry(170, 170, 96, 64, 1, true).translate(0, 34, 0), M.pano);
  pano.renderOrder = -1; pano.frustumCulled = false;
  sky.add(pano);
  group.add(sky);

  // floating candles over the pitch
  const rnd = lcg(12);
  const candles = [];
  for (let i = 0; i < 90; i++) {
    const x = (rnd() - 0.5) * 56, z = (rnd() - 0.5) * 38;
    candles.push({ x, z, y: 5.2 + rnd() * 3.6, h: 0.22 + rnd() * 0.2, ph: rnd() * 6.3 });
  }
  const candle = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.05, 1, 8).translate(0, 0.5, 0), M.wax, candles.length);
  const flame = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.22, 0.34), M.flame, candles.length);
  candle.frustumCulled = flame.frustumCulled = false;
  group.add(candle, flame);
  // sparkles around the ring goals, bubbles over the cauldrons
  const pts = (list, n, mat) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(list.length * n * 3), 3));
    const o = new THREE.Points(g, mat); o.frustumCulled = false; group.add(o); return g;
  };
  const sparkG = pts(K.sparks, 22, M.spark), bubbleG = pts(K.bubbles, 14, M.bubble);
  const seeds = Array.from({ length: Math.max(K.sparks.length * 22, K.bubbles.length * 14) }, () => [rnd(), rnd(), rnd()]);
  // flags on the towers: a strip of quads waved in update()
  const flagGeo = new THREE.PlaneGeometry(2.2, 1.2, 10, 1).translate(1.1, 0, 0);
  const flags = K.flags.map((f) => {
    const g = flagGeo.clone();
    colored(g, f.color);
    const mesh = new THREE.Mesh(g, M.flag);
    mesh.position.copy(f.pos);
    mesh.rotation.y = 0.6;   // all flags blow the same way
    mesh.castShadow = false;
    group.add(mesh);
    return { mesh, base: g.attributes.position.array.slice(), phase: f.phase };
  });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const update = (dt, t, camera) => {
    candles.forEach((c, i) => {
      const y = c.y + Math.sin(t * 0.8 + c.ph) * 0.18;
      candle.setMatrixAt(i, m4.compose(p3.set(c.x, y, c.z), q.identity(), s3.set(1, c.h, 1)));
      const fl = 0.9 + 0.15 * Math.sin(t * 13 + c.ph * 3);
      q.setFromAxisAngle(up, Math.atan2((camera?.position.x ?? 0) - c.x, (camera?.position.z ?? 0) - c.z));
      flame.setMatrixAt(i, m4.compose(p3.set(c.x, y + c.h + 0.14, c.z), q, s3.set(fl, fl, fl)));
    });
    candle.instanceMatrix.needsUpdate = true; flame.instanceMatrix.needsUpdate = true;
    const sp = sparkG.attributes.position;
    K.sparks.forEach(([x, y, z], k) => {
      for (let i = 0; i < 22; i++) {
        const [a, b, c] = seeds[k * 22 + i], an = a * 6.283 + t * (0.3 + b * 0.5), r = 1.35 + Math.sin(t * 1.3 + c * 6) * 0.25;
        sp.setXYZ(k * 22 + i, x + Math.cos(an) * r, y + Math.sin(an) * r, z + (b - 0.5) * 0.5);
      }
    });
    sp.needsUpdate = true;
    const bp = bubbleG.attributes.position;
    K.bubbles.forEach(([x, y, z], k) => {
      for (let i = 0; i < 14; i++) {
        const [a, b, c] = seeds[k * 14 + i], life = (t * (0.35 + b * 0.3) + c) % 1;
        bp.setXYZ(k * 14 + i, x + Math.cos(a * 6.28) * 0.55 * (1 - life * 0.5), y + life * 1.6, z + Math.sin(a * 6.28) * 0.55 * (1 - life * 0.5));
      }
    });
    bp.needsUpdate = true;
    for (const f of flags) {
      const p = f.mesh.geometry.attributes.position, b = f.base;
      for (let i = 0; i < p.count; i++) { const x = b[i * 3]; p.setZ(i, Math.sin(x * 2.2 - t * 4 + f.phase) * 0.18 * (x / 2.2)); }
      p.needsUpdate = true;
    }
  };
  const env = {
    background: 0xe8b27a, fog: { color: 0xe6b88e, near: 22, far: 145 }, exposure: 1.08,
    hemi: { sky: 0xb4cdfc, ground: 0xb19a68, intensity: 1.23 },
    sun: { color: 0xffc88a, intensity: 3.4, dir: SUN_DIR, dist: 90, box: [-40, 40, 34, -34], near: 30, far: 180, bias: -0.0006, normalBias: 0.04, needsShadow: true, key: true },
    fill: { color: 0x9ab4ff, intensity: 0.35, pos: [30, 25, -20] },
    lamps: [],
    decalAmbient: 1,
  };
  group.userData = { lampSpots: [], sky, field: arena.field, sunDir: SUN_DIR, env, paintable: [M.grass, M.chalk], update, weapons: 'wand' };
  return group;
}

// Grass with mowing stripes on the pitch, a sand track around it.
function ground(B) {
  const W = 120, D = 90;
  const g = new THREE.PlaneGeometry(W, D, 120, 90).rotateX(-Math.PI / 2);
  worldUV(g, 4);
  B.push('grass', colored(g, (c, x, y, z) => {
    const e = (x / (EA - 1.5)) ** 2 + (z / (EB - 1.5)) ** 2;
    const pitch = Math.abs(x) < HX + 0.5 && Math.abs(z) < HZ + 0.5;
    if (pitch) { const stripe = Math.floor((x + 100) / 4) % 2; c.setHex(stripe ? 0x7aa04a : 0x6a9440); }
    else if (e < 1) c.setHex(0xc8a878);        // sand track
    else c.setHex(0x6a7a48);
    c.multiplyScalar(0.94 + 0.06 * Math.sin(x * 0.7) * Math.cos(z * 0.53));
  }));
}

// ------------------------------------------------------------------ textures
function textures() {
  const T = {};
  const blob = (g, x, y, r, col) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
  T.grass = canvasTexture(512, 512, (g, w, h) => {
    const rnd = lcg(4);
    g.fillStyle = '#d1e6b6'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { const v = 150 + rnd() * 90; g.strokeStyle = `rgba(${v * 0.85 | 0},${v | 0},${v * 0.7 | 0},0.5)`; g.lineWidth = 1; const x = rnd() * w, y = rnd() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 3, y - 3 - rnd() * 5); g.stroke(); }
    for (let i = 0; i < 40; i++) blob(g, rnd() * w, rnd() * h, 20 + rnd() * 50, `rgba(${rnd() > 0.5 ? '255,255,220' : '60,70,30'},0.1)`);
  });
  T.stone = canvasTexture(512, 512, (g, w, h) => {
    const rnd = lcg(6);
    g.fillStyle = '#6a645c'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
      const x = c * 171 + (r % 2) * 85, y = r * 128, v = 190 + rnd() * 40;
      g.fillStyle = `rgb(${v},${v - 6},${v - 16})`; g.fillRect(x + 3, y + 3, 165, 122);
      g.fillRect(x + 3 - 512, y + 3, 165, 122);
      for (let k = 0; k < 140; k++) { g.fillStyle = `rgba(0,0,0,${rnd() * 0.12})`; g.fillRect(x + rnd() * 165, y + rnd() * 122, 3, 3); }
      blob(g, x + rnd() * 160, y + rnd() * 120, 40, 'rgba(70,90,40,0.15)');
    }
  });
  T.marble = canvasTexture(512, 512, (g, w, h) => {
    const rnd = lcg(8);
    g.fillStyle = '#f0ece4'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      let x = rnd() * w, y = rnd() * h, a = rnd() * 6.3;
      g.strokeStyle = `rgba(110,110,120,${0.1 + rnd() * 0.25})`; g.lineWidth = 0.5 + rnd() * 2;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 30; k++) { a += (rnd() - 0.5) * 0.6; x += Math.cos(a) * 12; y += Math.sin(a) * 12; g.lineTo(x, y); }
      g.stroke();
    }
  });
  T.wood = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(9);
    g.fillStyle = '#c8a070'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 40; k++) { const x = rnd() * w; g.strokeStyle = `rgba(90,55,25,${0.1 + rnd() * 0.2})`; g.lineWidth = 1 + rnd() * 2; g.beginPath(); g.moveTo(x, 0); for (let y = 0; y <= h; y += 16) g.lineTo(x + Math.sin(y * 0.05 + k) * 2, y); g.stroke(); }
  });
  T.boards = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(10);
    for (let x = 0; x < w; x += 32) { const v = 170 + rnd() * 50; g.fillStyle = `rgb(${v},${v * 0.72 | 0},${v * 0.48 | 0})`; g.fillRect(x, 0, 32, h); g.fillStyle = 'rgba(40,25,10,0.6)'; g.fillRect(x, 0, 2, h);
      for (let k = 0; k < 5; k++) { g.strokeStyle = `rgba(90,55,25,${0.1 + rnd() * 0.2})`; g.beginPath(); const xx = x + 4 + rnd() * 24; g.moveTo(xx, 0); g.lineTo(xx + (rnd() - 0.5) * 4, h); g.stroke(); }
      g.fillStyle = 'rgba(30,20,10,0.8)'; for (const y of [30, 220]) { g.beginPath(); g.arc(x + 16, y, 2.5, 0, 7); g.fill(); } }
  });
  T.leather = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(11);
    g.fillStyle = '#d0d0d0'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},${rnd() * 0.08})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
    for (let i = 0; i < 30; i++) { g.strokeStyle = 'rgba(0,0,0,0.06)'; g.beginPath(); const x = rnd() * w, y = rnd() * h; g.moveTo(x, y); g.lineTo(x + rnd() * 40 - 20, y + rnd() * 40 - 20); g.stroke(); }
  });
  T.pages = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#fbf6e8'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 3) { g.fillStyle = `rgba(150,130,100,${0.15 + 0.1 * Math.sin(y)})`; g.fillRect(0, y, w, 1); }
  });
  T.cloth = canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#e0e0e0'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < w; i += 2) { g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(i, 0, 1, h); g.fillRect(0, i, w, 1); }
  });
  T.stripes = canvasTexture(256, 256, (g, w, h) => {
    for (let x = 0; x < w; x += 64) {
      const gr = g.createLinearGradient(x, 0, x + 64, 0); gr.addColorStop(0, '#9a9a9a'); gr.addColorStop(0.5, '#ffffff'); gr.addColorStop(1, '#a0a0a0');
      g.fillStyle = gr; g.fillRect(x, 0, 32, h);
      g.fillStyle = '#d8c080'; g.fillRect(x + 32, 0, 32, h);
      g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x + 32, 0, 2, h);
    }
    g.fillStyle = '#c8a050'; g.fillRect(0, 0, w, 10);
    for (let x = 0; x < w; x += 16) { g.fillStyle = '#b08a3a'; g.beginPath(); g.moveTo(x, 10); g.lineTo(x + 16, 10); g.lineTo(x + 8, 22); g.fill(); }
  });
  T.crowd = canvasTexture(1024, 512, (g, w, h) => {
    const rnd = lcg(13);
    g.fillStyle = '#4a3a2e'; g.fillRect(0, 0, w, h);
    const rows = 4, rh = h / rows;
    for (let r = 0; r < rows; r++) for (let x = 6; x < w; x += 15 + rnd() * 8) {
      const y = r * rh + rh * 0.95, hue = rnd(), col = hue < 0.45 ? `hsl(${210 + rnd() * 20},55%,${35 + rnd() * 25}%)` : hue < 0.55 ? `hsl(${45 + rnd() * 10},70%,55%)` : `hsl(${rnd() * 360},${20 + rnd() * 40}%,${25 + rnd() * 45}%)`;
      g.fillStyle = col; g.beginPath(); g.ellipse(x, y - rh * 0.22, 9, rh * 0.32, 0, 0, Math.PI * 2); g.fill();
      const skin = ['#f0c8a0', '#d8a878', '#a87850', '#6a4a30', '#f4d8b8'][Math.floor(rnd() * 5)];
      g.fillStyle = skin; g.beginPath(); g.arc(x, y - rh * 0.62, 6.5, 0, 7); g.fill();
      if (rnd() < 0.35) { g.fillStyle = rnd() < 0.5 ? '#222' : col; g.beginPath(); g.moveTo(x - 8, y - rh * 0.66); g.lineTo(x, y - rh * 0.66 - 18); g.lineTo(x + 8, y - rh * 0.66); g.fill(); }
      if (rnd() < 0.12) { g.fillStyle = hue < 0.5 ? '#3a6ad8' : '#d83a3a'; g.fillRect(x + 4, y - rh * 0.9, 2, 22); g.fillRect(x + 6, y - rh * 0.9, 16, 10); }
    }
    g.fillStyle = 'rgba(0,0,0,0.25)'; for (let r = 0; r < rows; r++) g.fillRect(0, r * rh + rh - 6, w, 6);
  });
  T.straw = canvasTexture(128, 128, (g, w, h) => {
    const rnd = lcg(14);
    g.fillStyle = '#c8a058'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 300; i++) { g.strokeStyle = `rgba(${90 + rnd() * 80 | 0},${60 + rnd() * 50 | 0},20,0.5)`; const x = rnd() * w; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (rnd() - 0.5) * 6, h); g.stroke(); }
  });
  T.feather = canvasTexture(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) { const t = i / 90; g.strokeStyle = `rgba(255,255,255,${0.7 + 0.3 * Math.sin(i)})`; g.lineWidth = 2; g.beginPath(); g.moveTo(t * w, 0); g.quadraticCurveTo(t * w + 20, h * 0.5, t * w + 30, h); g.stroke(); }
  }, { repeat: false });
  T.banners = canvasTexture(1024, 1024, (g) => {
    const crest = (cx, cy, fill, rim, emblem, name) => {
      g.save(); g.translate(cx, cy);
      g.fillStyle = fill; g.strokeStyle = rim; g.lineWidth = 16;
      g.beginPath(); g.moveTo(-210, -230); g.lineTo(210, -230); g.lineTo(210, 20); g.quadraticCurveTo(200, 170, 0, 240); g.quadraticCurveTo(-200, 170, -210, 20); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(-210, -230, 210, 470);
      emblem(); g.restore();
      g.font = 'bold 54px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#e8d090'; g.fillRect(cx - 200, cy + 150, 400, 70); g.strokeStyle = '#8a6a2a'; g.lineWidth = 4; g.strokeRect(cx - 200, cy + 150, 400, 70);
      g.fillStyle = '#3a2a10'; g.fillText(name, cx, cy + 188);
    };
    crest(256, 240, '#2a5ab8', '#d8b860', () => {   // ALPHA: a silver star over three waves
      g.fillStyle = '#e8eef8'; g.beginPath();
      for (let i = 0; i < 10; i++) { const r = i % 2 ? 50 : 120, a = -Math.PI / 2 + i * Math.PI / 5; g.lineTo(Math.cos(a) * r, Math.sin(a) * r - 40); }
      g.fill();
      g.strokeStyle = '#e8eef8'; g.lineWidth = 10; for (let k = 0; k < 3; k++) { g.beginPath(); for (let x = -130; x <= 130; x += 10) g.lineTo(x, 90 + k * 24 + Math.sin(x * 0.06) * 8); g.stroke(); }
    }, 'ALPHA');
    crest(768, 240, '#b02a2a', '#d8b860', () => {   // BRAVO: a golden crescent with a flame
      g.fillStyle = '#f0c850'; g.beginPath(); g.arc(0, -20, 120, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#b02a2a'; g.beginPath(); g.arc(45, -45, 105, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#f8e090'; g.beginPath(); g.moveTo(-10, 110); g.quadraticCurveTo(-50, 60, -12, 10); g.quadraticCurveTo(0, 50, 20, 40); g.quadraticCurveTo(40, 80, -10, 110); g.fill();
    }, 'BRAVO');
    // pennant strips (tinted by vertex colour)
    for (let i = 0; i < 2; i++) {
      const x = i * 256;
      g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(x + 20, 512); g.lineTo(x + 236, 512); g.lineTo(x + 236, 900); g.lineTo(x + 128, 1010); g.lineTo(x + 20, 900); g.fill();
      g.fillStyle = '#d8c070'; g.fillRect(x + 20, 512, 216, 26);
      g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 6; g.beginPath(); g.moveTo(x + 128, 600); g.lineTo(x + 128, 880); g.stroke();
      g.fillStyle = 'rgba(0,0,0,0.18)'; g.beginPath(); g.arc(x + 128, 740, 48, 0, 7); g.fill();
    }
  }, { repeat: false });
  T.runeCircle = canvasTexture(512, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.translate(256, 256);
    g.strokeStyle = 'rgba(255,255,255,0.9)'; g.shadowColor = '#fff'; g.shadowBlur = 10;
    for (const [r, lw] of [[240, 6], [222, 2], [150, 4], [138, 2]]) { g.lineWidth = lw; g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); }
    g.font = 'bold 26px Georgia, serif'; g.fillStyle = 'rgba(255,255,255,0.9)'; g.textAlign = 'center';
    const glyphs = 'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ';
    for (let i = 0; i < 24; i++) { g.save(); g.rotate(i * Math.PI / 12); g.fillText(glyphs[i], 0, -178); g.restore(); }
    g.lineWidth = 3; g.beginPath();
    for (let i = 0; i <= 5; i++) { const a = -Math.PI / 2 + i * 4 * Math.PI / 5; g.lineTo(Math.cos(a) * 138, Math.sin(a) * 138); }
    g.stroke();
  }, { repeat: false });
  T.runes = canvasTexture(512, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const glyphs = 'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊ';
    g.font = 'bold 44px Georgia, serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,0.95)'; g.shadowColor = '#fff'; g.shadowBlur = 12;
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) g.fillText(glyphs[(c * 5 + r * 3) % glyphs.length], c * 128 + 64, 50 + r * 56);
  }, { repeat: false });
  T.sky = canvasTexture(1024, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#2e4f8c'); gr.addColorStop(0.28, '#6a86b8'); gr.addColorStop(0.42, '#e0a878'); gr.addColorStop(0.5, '#ffcf8a'); gr.addColorStop(0.53, '#f8d8a8'); gr.addColorStop(1, '#c8a88a');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    cloudSky(g, w, h, SUN_DIR, { seed: 21, shade: [145, 114, 150], light: [255, 227, 181], stretch: 2.5 });
  }, { repeat: false });
  T.pano = canvasTexture(4096, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const hz = h * (1 - 14 / 96), rnd = lcg(31);
    const ridge = (base, amp, n, col, rough) => {
      const f = []; for (let k = 0; k < n; k++) f.push([1 + Math.floor(rnd() * 9), rnd() * 6.3, amp * (0.3 + rnd() * 0.7)]);
      g.fillStyle = col; g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w; x += 4) { let y = base; for (const [fr, ph, a] of f) y -= a * (0.5 + 0.5 * Math.sin(Math.PI * 2 * fr * x / w + ph)); g.lineTo(x, y + (rnd() - 0.5) * rough); }
      g.lineTo(w, h); g.fill();
    };
    ridge(hz - 0.075 * h, 0.061 * h, 6, '#a18d9f', 3);
    ridge(hz - 0.045 * h, 0.041 * h, 7, '#717889', 3);
    // a lake catching the sunset, forest on the near hills
    g.fillStyle = '#e8b888'; g.fillRect(0, hz - 0.03 * h, w, 0.05 * h);
    ridge(hz + 0.01 * h, 0.019 * h, 9, '#465744', 9);
    // a far-off castle on a hill
    const cx = w * 0.62, cy = hz - 0.06 * h;
    g.fillStyle = '#4a4a5a';
    g.beginPath(); g.ellipse(cx, cy + 30, 160, 40, 0, Math.PI, 0); g.fill();
    for (const [dx, tw, th] of [[-90, 18, 80], [-55, 30, 50], [-20, 22, 110], [10, 40, 60], [45, 16, 95], [75, 26, 55], [105, 14, 70]]) {
      g.fillRect(cx + dx, cy - th + 10, tw, th);
      g.beginPath(); g.moveTo(cx + dx - 3, cy - th + 10); g.lineTo(cx + dx + tw / 2, cy - th - 22); g.lineTo(cx + dx + tw + 3, cy - th + 10); g.fill();
    }
    g.fillStyle = 'rgba(255,200,120,0.8)';
    for (let i = 0; i < 18; i++) g.fillRect(cx - 90 + rnd() * 200, cy - 60 + rnd() * 60, 2, 3);
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(240,190,140,0.18)'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over';
  }, { repeat: false });
  if (T.pano) T.pano.wrapS = THREE.RepeatWrapping;
  T.dot = canvasTexture(32, 32, (g, w, h) => { blob(g, w / 2, h / 2, w / 2, 'rgba(255,255,255,1)'); }, { repeat: false });
  return T;
}
