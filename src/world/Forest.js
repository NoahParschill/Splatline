// HOLLOW PINES: a campground in a dark pine forest on a foggy night. The map lives from its lights:
// two crackling campfires at the team camps, a pickup truck whose headlights cut through the fog,
// an old camper with a flickering TV in the window, lanterns on shepherd hooks, string lights under
// the picnic pavilion in the middle, a dropped flashlight, moonlight falling between the pines,
// fireflies, and mist creeping over the ground. Out in the trees something watches.
// ALPHA camps at the north end (spawns z > 0), BRAVO at the south end.
// Point-symmetric like the other maps: pieces are written in north-half coordinates (MapKit.Kit).
import * as THREE from 'three';
import { Occluders } from './Occluders.js';
import { boxAt, worldUV, canvasTexture, lcg } from './ViewKit.js';
import { bakedMaterial } from './BakedLight.js';
import { Kit, darken, at, cyl, colored, panel, face, tri, turn, boxAO, buildBuckets, skyDome, mergeGeos as merge, beamMesh } from './MapKit.js';

const HX = 30, HZ = 20;
const MOON_DIR = new THREE.Vector3(0.5, 0.58, -0.64).normalize();
const FIRE = 0xff8a3a, WARM = 0xffc27a, BULB = 0xffd59a;
const BOARD = { sign: 0, map: 1, missing: 2, bears: 3 };
const boardUV = (k) => [(k % 2) / 2, 1 - (Math.floor(k / 2) + 1) / 2, (k % 2) / 2 + 0.5, 1 - Math.floor(k / 2) / 2];

// ------------------------------------------------------------------ helpers
// o: { los, dir: [x,y,z] (spot), cone: [outerDeg, innerDeg], wrap, k }
function lamp(K, x, y, z, color, power, range, o = {}) {
  if (!K.view) return;
  const l = { pos: new THREE.Vector3(x * K.s, y, z * K.s), color, power, range, wrap: o.wrap ?? 0.4, los: o.los ? undefined : false, k: o.k };
  if (o.dir) {
    l.dir = new THREE.Vector3(o.dir[0] * K.s, o.dir[1], o.dir[2] * K.s).normalize();
    l.cone = [Math.cos(o.cone[0] * Math.PI / 180), Math.cos(o.cone[1] * Math.PI / 180)];
  }
  K.lamps.push(l);
}
// Blender models (assets/models/forest.glb): role -> [bucket, colour, uv tile]
const PINE = { bark: ['bark', 0x97795d, 1.6], needles: ['pine', 0x527964, 2] };
const TABLE = { wood: ['wood', 0x9a7a50, 1], dark: ['wood', 0x6a4a30, 1], metal: ['metal', 0x8a8a8a] };
const LOGBENCH = { bark: ['bark', 0x6a5440, 1], end: ['wood', 0xb08a5a, 0.6], moss: ['dirt', 0x4a6a2a, 1] };
const CAMPFIRE = { stone: ['rock', 0x8a8478, 1], log: ['bark', 0x4a3a2a, 1], char: ['bark', 0x1a1410, 1], ember: ['glow', 0xc8401a], ash: ['dirt', 0x3a3632, 1] };
const FALLEN = { bark: ['bark', 0x6a5440, 1.2], end: ['wood', 0xb08a5a, 0.6], dirt: ['dirt', 0x4a3a2a, 1.5], moss: ['dirt', 0x4e6a34, 1] };
const OUTHOUSE = { wall: ['wood', 0x8a6a4a, 1.2], trim: ['wood', 0x6a4a30, 1.2], roof: ['wood', 0x5a4a3a, 1.2], metal: ['metal', 0x2a2a2a] };
const NOTICE = { wood: ['wood', 0x7a5a3a, 1.2], dark: ['wood', 0x4a3a2a, 1.2], cork: ['dirt', 0xa8804a, 1], metal: ['metal', 0xc83a2a], paper: ['paint', 0xe8e0c8] };
const chairRoles = (K) => ({ fabric: ['tent', K.team ? 0x3a5a3a : 0x2a4a6a, 1], frame: ['metal', 0x9a9a9a], cup: ['paint', 0xc83a2a] });
const canoeRoles = (K) => ({ hull: ['paint', K.team ? 0x2a6a3a : 0xb83a2a], cover: ['tent', 0x4a5440, 1], trim: ['wood', 0xa07a4a, 1], wood: ['wood', 0x9a7a50, 1], stripe: ['paint', 0xe8e0c8], paddle: ['wood', 0xa07a4a, 1] });
const truckRoles = (K) => { const b = K.team ? 0x2a3a5a : 0x7a2a22; return { body: ['paint', b], dark: ['metal', 0x1e1e20], chrome: ['metal', 0xb8b8b8], glass: ['glass', 0x0c1018], rubber: ['paint', 0x151515], headlight: ['glow', 0xfff6e0], taillight: ['glow', 0xc81a10] }; };
const camperRoles = (K) => ({ shell: ['paint', 0xeee8d8], lower: ['paint', 0xd8d0b8], band: ['paint', K.team ? 0xc84a3a : 0x3aa8a0], alu: ['metal', 0xc8c8c8], dark: ['metal', 0x2a2a2a],
  rubber: ['paint', 0x151515], awning: ['stripes', 0xffffff, 0.75], tank: ['metal', 0xe8e8e8] });

const P = (K, x, y, z) => new THREE.Vector3(x * K.s, y, z * K.s);   // a point in world coordinates
function halo(K, x, y, z, col, big = false) { if (K.view) (big ? K.halosBig : K.halos).push([P(K, x, y, z), col]); }
// a light beam (volumetric look): from p along dir, length L, end radius R
function beam(K, p, dir, L, R, col, k, r0 = 0.07) {
  if (!K.view) return;
  const d = new THREE.Vector3(dir[0] * K.s, dir[1], dir[2] * K.s).normalize();
  K.beams.push({ p: P(K, ...p), d, L, R, r0, col: new THREE.Color(col).multiplyScalar(k) });
}
// moonlight falling between the trees onto (x, z) (same world direction on both halves)
function moonShaft(K, x, z) {
  if (!K.view) return;
  const L = 30, p = P(K, x, 0, z).addScaledVector(MOON_DIR, L);
  K.beams.push({ p, d: MOON_DIR.clone().negate(), L, R: 2.0, r0: 1.5, col: new THREE.Color(0x9ab4ff).multiplyScalar(0.1) });
}
// pine tree (visual): trunk + jittered cone layers; `low` = lowest branches
function pine(K, x, z, h, r, seed, low = 2.6, detail = false) {
  if (!K.view) return;
  if (detail && K.model(seed % 2 ? 'forest_pine_a' : 'forest_pine_b', x, 0, z, PINE, seed * 1.7, [r / 3, h / 15, r / 3])) return;
  const rnd = lcg(seed), tr = 0.14 + h * 0.018;
  const trunk = new THREE.CylinderGeometry(tr * 0.45, tr, h * 0.9, 7, 1, true).translate(x, h * 0.45, z);
  K.geo('bark', colored(worldUV(trunk, 1.2, 2.4), darken(0x6a5a4a, rnd() * 0.2)));
  const y0 = Math.max(low, h * 0.22), n = 4 + Math.floor(h / 4.5), tint = 0.85 + rnd() * 0.3;
  for (let i = 0; i < n; i++) {
    const t = i / n, rr = r * (1 - t * 0.78) * (0.9 + rnd() * 0.2), hh = (h - y0) / n * 2.1, yc = y0 + (h - y0) * t + hh * 0.42;
    const g = new THREE.ConeGeometry(rr, hh, 9, 2, true);
    const p = g.attributes.position, s1 = rnd() * 6.3, s2 = rnd() * 6.3;
    for (let k = 0; k < p.count; k++) {   // ragged outline and drooping tips, continuous across the uv seam
      const px = p.getX(k), py = p.getY(k), pz = p.getZ(k), an = Math.atan2(pz, px);
      const j = 1 + 0.16 * Math.sin(an * 3 + s1) + 0.09 * Math.sin(an * 7 + s2);
      p.setXYZ(k, px * j, py - (py < -hh * 0.4 ? (0.12 + 0.1 * Math.sin(an * 5 + s2)) * rr : 0), pz * j);
    }
    g.computeVertexNormals();
    g.rotateY(rnd() * 6.28).translate(x, yc, z);
    K.geo('pine', colored(g, (c, px, py, pz) => { const k = (py - yc + hh / 2) / hh; c.setRGB(0.16 * tint, (0.24 + 0.1 * k) * tint, 0.17 * tint); c.multiplyScalar(0.65 + 0.35 * (i / n) + 0.25 * k); }));
  }
}
function log(K, x0, x1, y, z, r, col = 0x6a5440) {
  if (!K.view) return;
  const g = new THREE.CylinderGeometry(r, r * 1.05, x1 - x0, 10, 1, true).rotateZ(Math.PI / 2).translate((x0 + x1) / 2, y, z);
  K.geo('bark', colored(worldUV(g, 1, 1), (c, px, py, pz, ny) => c.setHex(ny > 0.75 ? 0x4a6a2a : col)));
  for (const x of [x0, x1]) K.geo('wood', colored(new THREE.CircleGeometry(r * 0.98, 10).rotateY(x === x0 ? -Math.PI / 2 : Math.PI / 2).translate(x, y, z), 0xb08a5a));
}
function stringLights(K, a, b, n, sag, col = BULB, lampEvery = 3) {
  if (!K.view) return;
  const pts = [];
  for (let i = 0; i <= 16; i++) { const t = i / 16; pts.push(new THREE.Vector3(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t)); }
  K.geo('metal', colored(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.012, 3), 0x151515));
  for (let i = 1; i <= n; i++) {
    const t = i / (n + 1), x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t) - 0.06, z = a[2] + (b[2] - a[2]) * t;
    K.geo('glow', colored(at(new THREE.SphereGeometry(0.045, 6, 4).scale(1, 1.3, 1), x, y, z), col));
    halo(K, x, y, z, col);
    if (i % lampEvery === 1) lamp(K, x, y, z, col, 0.5, 4.5);
  }
}
function lantern(K, x, y, z, power = 1.6, range = 7) {
  if (!K.view) return;
  K.geo('metal', colored(at(new THREE.CylinderGeometry(0.11, 0.13, 0.05, 8), x, y - 0.17, z), 0x2a2a2a));
  K.geo('metal', colored(at(new THREE.ConeGeometry(0.13, 0.1, 8), x, y + 0.17, z), 0x2a2a2a));
  K.geo('metal', colored(at(new THREE.TorusGeometry(0.06, 0.01, 4, 10), x, y + 0.26, z), 0x2a2a2a));
  K.geo('glow', colored(at(new THREE.CylinderGeometry(0.085, 0.1, 0.3, 8), x, y, z), WARM));
  halo(K, x, y, z, WARM, true);
  lamp(K, x, y, z, WARM, power, range);
}

// ------------------------------------------------------------------ pieces (north half)
function campfire(K, x, z) {
  K.disc(x, z, 0.84, 0.2);          // the stone ring, the teepee of logs in the middle
  K.round(x, z, 0.22, 0.65);
  if (!K.view) return;
  lamp(K, x, 0.9, z, FIRE, 3.2, 12, { los: true, wrap: 0.3 });
  K.fires.push(P(K, x, 0, z));
  if (K.model('forest_campfire', x, 0, z, CAMPFIRE)) return;
  const rnd = lcg(5);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2, r = 0.17 + rnd() * 0.08;
    K.geo('rock', colored(at(new THREE.DodecahedronGeometry(r, 0).scale(1, 0.7, 1), x + Math.cos(a) * 0.66, r * 0.55, z + Math.sin(a) * 0.66), darken(0x8a8478, rnd() * 0.3)));
  }
  for (let i = 0; i < 5; i++) {   // teepee of half-burnt logs
    const a = i / 5 * Math.PI * 2 + 0.3, g = new THREE.CylinderGeometry(0.05, 0.07, 0.95, 6).translate(0, 0.47, 0);
    g.rotateZ(0.55).rotateY(-a).translate(x + Math.cos(a) * 0.42, 0, z + Math.sin(a) * 0.42);
    K.geo('bark', colored(g, (c, px, py) => c.setHex(py < 0.35 ? 0x1a1410 : 0x4a3a2a)));
  }
  K.geo('glow', colored(at(new THREE.CircleGeometry(0.5, 14).rotateX(-Math.PI / 2), x, 0.04, z), (c, px, py, pz) => c.setHex(Math.hypot(px - x, pz - z) < 0.25 ? 0xffb050 : 0xc8401a)));
}

function teamCamp(K) {
  campfire(K, 0, 11.5);
  // log benches round the fire, a cooler, camp chairs
  K.solid([-2.95, 0, 10.5], [-2.25, 0.48, 12.6], 'low');
  K.solid([2.25, 0, 10.4], [2.95, 0.48, 12.4], 'low');
  K.solid([3.4, 0, 9.4], [4.15, 0.46, 9.95], 'low');
  const CHAIRS = [[-1.4, 13.3], [1.6, 13.4]];
  for (const [x, z] of CHAIRS) {
    K.solid([x - 0.25, 0.4, z - 0.22], [x + 0.25, 0.46, z + 0.22], 'low');
    K.solid([x - 0.25, 0.46, z + 0.17], [x + 0.25, 0.92, z + 0.25], 'low');
  }
  if (K.view) {
    const lg = (x, z0, z1) => { if (K.model('forest_logbench', x, 0, (z0 + z1) / 2, LOGBENCH, 0, [1, 1, (z1 - z0) / 2])) return; const g = new THREE.CylinderGeometry(0.3, 0.32, z1 - z0, 10, 1, true).rotateX(Math.PI / 2).translate(x, 0.27, (z0 + z1) / 2); K.geo('bark', colored(worldUV(g, 1, 1), 0x6a5440)); for (const zz of [z0, z1]) K.geo('wood', colored(new THREE.CircleGeometry(0.3, 10).rotateY(zz === z0 ? Math.PI : 0).translate(x, 0.27, zz), 0xb08a5a)); };
    lg(-2.6, 10.5, 12.6); lg(2.6, 10.4, 12.4);
    K.box([3.4, 0, 9.4], [4.15, 0.42, 9.95], 'paint', K.team ? 0x2a6ad0 : 0xd03a2a, { solid: false });
    K.box([3.38, 0.42, 9.38], [4.17, 0.47, 9.97], 'paint', 0xe8e8e8, { solid: false });
    // marshmallow stick leaning on the bench (a little treat for those who look)
    K.geo('wood', colored(new THREE.CylinderGeometry(0.008, 0.012, 1.3, 4).rotateX(0.9).translate(-1.8, 0.62, 11.6), 0x8a6a4a));
    K.geo('glow', colored(at(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 6).rotateX(0.9), -1.36, 0.95, 11.05), 0xfff0d8));
    // folding chairs
    for (const [x, z] of CHAIRS) {
      if (K.model('forest_chair', x, 0, z, chairRoles(K))) continue;
      const a = 0, parts = [boxAt([-0.25, 0.42, -0.22], [0.25, 0.46, 0.22]), boxAt([-0.25, 0.46, 0.2], [0.25, 0.92, 0.24])];
      for (const p of parts) K.geo('tent', colored(p.rotateY(a).translate(x, 0, z), K.team ? 0x3a5a3a : 0x2a4a6a));
      for (const [dx, dz] of [[-0.24, -0.2], [0.24, -0.2], [-0.24, 0.2], [0.24, 0.2]]) K.geo('metal', colored(new THREE.CylinderGeometry(0.012, 0.012, 0.44, 4).translate(dx, 0.22, dz).rotateY(a).translate(x, 0, z), 0x9a9a9a));
    }
  }
  // dome tent (lit from inside by a flashlight), A-frame tent with a lantern in it
  // dome: stacked octagons inside the half sphere; A-frame: slices that narrow toward the ridge
  for (const [y0, y1, r] of [[0, 0.6, 1.24], [0.6, 1.0, 1.0], [1.0, 1.28, 0.66]]) K.disc(-6.5, 13.5, r, y1 - y0, 'net', y0);
  for (const [y0, y1, w] of [[0, 0.5, 0.99], [0.5, 1.0, 0.64], [1.0, 1.4, 0.33], [1.4, 1.65, 0.1]]) K.solid([7.4 - w, y0, 11.8], [7.4 + w, y1, 14.4], 'net');
  if (!K.view) return;
  const dome = (p0, pl, t0, tl) => new THREE.SphereGeometry(1.3, 16, 7, p0, pl, t0, tl).scale(1, 1.04, 1).translate(-6.5, 0, 13.5);
  const D0 = Math.PI * 1.5 - 0.45, DW = 0.9, DT = Math.PI / 2 - 0.85;   // the door faces the field (-z)
  const tc = K.team ? 0x2a8a8a : 0xd8762a;
  K.geo('tent', colored(dome(D0 + DW, Math.PI * 2 - DW, 0, Math.PI / 2), tc));
  K.geo('tent', colored(dome(D0, DW, 0, DT), tc));
  K.geo('tentlit', colored(dome(D0, DW, DT, 0.85), (c, px, py) => c.setRGB(1, 0.75, 0.48).multiplyScalar(0.5 + 0.5 * (1 - py / 1.3))));
  for (const a of [Math.PI / 4, -Math.PI / 4]) K.geo('metal', colored(new THREE.TorusGeometry(1.31, 0.018, 4, 20, Math.PI).rotateY(a).translate(-6.5, 0, 13.5), 0x2a2a2a));
  lamp(K, -6.5, 0.6, 13.5, WARM, 1.3, 4.5, { wrap: 0.55 });
  // A-frame
  const s = new THREE.Shape(); s.moveTo(-1.2, 0); s.lineTo(1.2, 0); s.lineTo(0, 1.7); s.closePath();
  const af = new THREE.ExtrudeGeometry(s, { depth: 2.6, bevelEnabled: false }).translate(7.4, 0, 11.8);
  K.geo('tentlit', colored(af, (c, px, py) => c.setRGB(1.0, 0.72, 0.42).multiplyScalar(0.45 + 0.55 * (1 - py / 1.7))));
  K.geo('metal', colored(at(new THREE.CylinderGeometry(0.02, 0.02, 3.0, 4).rotateX(Math.PI / 2), 7.4, 1.72, 13.1), 0x3a3a3a));
  for (const [px, pz] of [[5.6, 11.4], [9.2, 11.4], [5.6, 14.8], [9.2, 14.8]]) {   // guy ropes and stakes
    const top = new THREE.Vector3(7.4, 1.6, pz < 13 ? 11.8 : 14.4), bot = new THREE.Vector3(px, 0.02, pz);
    const d = top.clone().sub(bot);
    K.geo('metal', colored(new THREE.CylinderGeometry(0.006, 0.006, d.length(), 3).translate(0, d.length() / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(bot.x, bot.y, bot.z), 0xd8d0b8));
  }
  lamp(K, 7.4, 0.5, 13.1, WARM, 2.2, 6, { wrap: 0.7 });
  halo(K, 7.4, 0.6, 11.7, WARM, true);
}

function truck(K) {
  // pickup parked at the west edge of the camp, nose to the field, headlights on
  const X0 = -18.1, X1 = -15.9;
  K.solid([X0, 0, 9.9], [X1, 1.1, 11.9], 'low');
  K.solid([X0, 0, 11.9], [X1, 1.95, 13.7], 'tall');
  K.solid([X0, 0, 13.7], [X1, 1.05, 15.8], 'low');
  if (!K.view) return;
  const body = K.team ? 0x2a3a5a : 0x7a2a22, xm = (X0 + X1) / 2;
  const modelled = K.model('forest_truck_w', 0, 0, 0, truckRoles(K));
  if (!modelled) truckFallback(K, X0, X1, body);
  for (const x of [X0 + 0.3, X1 - 0.3]) {
    if (!modelled) {
      K.geo('glow', colored(turn(new THREE.CircleGeometry(0.12, 12), 0, -1).translate(x, 0.82, 9.85), 0xfff6e0));
      K.geo('glow', colored(turn(panel(0.25, 0.14), 0, 1).translate(x, 0.82, 15.82), 0xc81a10));
    }
    halo(K, x, 0.82, 9.7, 0xfff0d0, true);
    lamp(K, x, 0.85, 9.6, 0xfff0d8, 9, 24, { dir: [0, -0.1, -1], cone: [21, 8], los: true, wrap: 0, k: 0.12 });
    beam(K, [x, 0.82, 9.75], [0, -0.06, -1], 16, 2.6, 0xfff0d0, 0.55);
  }
  lamp(K, xm, 1.6, 12.8, 0x6a8aff, 0.4, 2.2);      // dash glow
}

function truckFallback(K, X0, X1, body) {
  K.box([X0, 0.45, 9.9], [X1, 1.08, 11.95], 'paint', body, { solid: false });          // hood
  K.box([X0 + 0.05, 0.45, 11.9], [X1 - 0.05, 1.18, 13.7], 'paint', body, { solid: false });
  K.box([X0 + 0.12, 1.18, 12.05], [X1 - 0.12, 1.92, 13.55], 'glass', 0x0c1018, { solid: false });   // cab windows
  K.box([X0 + 0.1, 1.85, 12.15], [X1 - 0.1, 1.95, 13.5], 'paint', body, { solid: false });
  for (const z of [12.05, 13.5]) K.box([X0 + 0.1, 1.18, z - 0.06], [X1 - 0.1, 1.9, z + 0.06], 'paint', body, { solid: false });
  K.box([X0, 0.45, 13.7], [X1, 1.05, 15.8], 'paint', darken(body, 0.1), { solid: false });          // bed
  K.box([X0 + 0.1, 0.9, 13.8], [X1 - 0.1, 1.06, 15.7], 'glass', 0x0a0a0a, { solid: false });
  K.box([X0 - 0.03, 0.3, 9.82], [X1 + 0.03, 0.5, 9.95], 'metal', 0xb8b8b8, { solid: false });     // bumper
  K.box([X0 + 0.35, 0.55, 9.86], [X1 - 0.35, 0.95, 9.92], 'metal', 0x8a8a8a, { solid: false });   // grille
  for (const z of [10.8, 14.9]) for (const x of [X0 - 0.02, X1 + 0.02]) {
    K.geo('paint', colored(at(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 14).rotateZ(Math.PI / 2), x, 0.42, z), 0x151515));
    K.geo('metal', colored(at(new THREE.CylinderGeometry(0.2, 0.2, 0.31, 10).rotateZ(Math.PI / 2), x, 0.42, z), 0x9a9a9a));
  }
}

function camper(K) {
  // vintage camper trailer, door side to the field, awning with string lights, TV on inside
  K.solid([17.6, 0, 8.7], [23.2, 2.65, 11.0], 'tall');
  K.round(19.6, 12.0, 0.03, 0.62);             // barbecue: the leg, the kettle
  K.disc(19.6, 12.0, 0.27, 0.46, 'can', 0.62);
  // awning poles, the awning on them (overhead, resting on the poles), the hitch tongue and the propane tank on it
  for (const x of [18.25, 22.75]) K.solid([x - 0.03, 0, 6.99], [x + 0.03, 2.38, 7.05], 'low');
  K.solid([18.2, 2.38, 7.0], [22.8, 2.44, 8.62], 'roof');     // the canvas slopes up to the wall: two steps
  K.solid([18.2, 2.44, 7.8], [22.8, 2.5, 8.62], 'roof');
  K.solid([16.4, 0.3, 9.75], [17.6, 0.38, 10.05], 'low');
  K.disc(16.9, 9.9, 0.16, 0.62, 'can', 0.38);
  if (!K.view) return;
  const modelled = K.model('forest_camper_w', 0, 0, 0, camperRoles(K));
  const s = new THREE.Shape();
  s.moveTo(0, 0.3); s.lineTo(5.4, 0.3); s.quadraticCurveTo(5.6, 0.3, 5.6, 0.6); s.lineTo(5.6, 2.0); s.quadraticCurveTo(5.6, 2.62, 4.8, 2.62);
  s.lineTo(0.9, 2.62); s.quadraticCurveTo(0, 2.62, 0, 1.8); s.closePath();
  if (!modelled) {
    const g = new THREE.ExtrudeGeometry(s, { depth: 2.3, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 8 }).translate(17.6, 0, 8.7);
    K.geo('paint', colored(g, (c, px, py) => c.setHex(py > 1.18 && py < 1.42 ? (K.team ? 0xc84a3a : 0x3aa8a0) : py < 1.18 ? 0xd8d0b8 : 0xeee8d8)));
    for (const x of [18.4, 21.9]) K.geo('paint', colored(at(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 12).rotateX(Math.PI / 2), x, 0.34, 8.7), 0x151515));
    K.box([17.62, 0.25, 8.6], [23.18, 0.36, 8.66], 'metal', 0xc8c8c8, { solid: false });            // trim
    K.box([20.1, 0.35, 8.6], [20.9, 2.25, 8.66], 'paint', 0xc8c0a8, { solid: false });             // door
  }
  // windows: warm one with curtains, the TV one flickers blue
  K.geo('win', colored(turn(panel(1.1, 0.7, [0, 0, 0.5, 1]), 0, -1).translate(18.6, 1.75, 8.62), 0xffffff));
  K.geo('tv', colored(turn(panel(1.1, 0.7, [0.5, 0, 1, 1]), 0, -1).translate(22.2, 1.75, 8.62), 0xffffff));
  K.geo('win', colored(turn(panel(0.4, 0.35, [0, 0.4, 0.5, 0.8]), 0, -1).translate(20.5, 1.85, 8.58), 0xffffff));
  lamp(K, 18.6, 1.75, 8.2, WARM, 1.4, 5);
  lamp(K, 22.2, 1.75, 8.2, 0x7aa0ff, 0.9, 4.5);
  if (!modelled) {   // awning and its poles
    K.geo('stripes', colored(face([18.2, 2.5, 8.62], [22.8, 2.5, 8.62], [22.8, 2.38, 7.0], [18.2, 2.38, 7.0], [0, -1, 0]), 0xffffff));
    K.geo('stripes', colored(face([18.2, 2.5, 8.62], [22.8, 2.5, 8.62], [22.8, 2.38, 7.0], [18.2, 2.38, 7.0], [0, 1, 0]), 0xffffff));
    for (const x of [18.25, 22.75]) K.geo('metal', colored(at(new THREE.CylinderGeometry(0.02, 0.02, 2.38, 4), x, 1.19, 7.02), 0xa0a0a0));
  }
  stringLights(K, [18.25, 2.36, 7.0], [22.75, 2.36, 7.0], 9, 0.12, BULB, 3);
  // barbecue, propane tank at the hitch, two chairs and a little table
  K.geo('metal', colored(at(new THREE.SphereGeometry(0.3, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 19.6, 0.9, 12.0), 0x1a1a1a));
  K.geo('metal', colored(at(new THREE.SphereGeometry(0.3, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.6, 1), 19.6, 0.92, 12.0), 0x1a1a1a));
  K.geo('metal', colored(at(cyl(0.025, 0.65, 5), 19.6, 0.32, 12.0), 0x3a3a3a));
  K.geo('glow', colored(at(new THREE.CircleGeometry(0.22, 10).rotateX(-Math.PI / 2), 19.6, 0.91, 12.0), 0xc8401a));
  if (modelled) return;
  K.geo('metal', colored(at(new THREE.CylinderGeometry(0.16, 0.16, 0.6, 10), 16.9, 0.62, 9.9), 0xe8e8e8));
  K.geo('metal', colored(at(new THREE.SphereGeometry(0.16, 10, 6), 16.9, 0.92, 9.9), 0xe8e8e8));
  K.box([16.4, 0.3, 9.75], [17.6, 0.38, 10.05], 'metal', 0x3a3a3a, { solid: false });
}

function outhouse(K) {
  K.solid([12.9, 0, 16.7], [14.3, 2.35, 18.1], 'tall');
  if (!K.view) return;
  const modelled = K.model('forest_outhouse_w', 0, 0, 0, OUTHOUSE);
  if (!modelled) K.box([12.9, 0, 16.7], [14.3, 2.25, 18.1], 'wood', 0x8a6a4a, { solid: false, uv: 1.2 });
  const roof = new THREE.BoxGeometry(1.7, 0.08, 1.7).rotateX(-0.18).translate(13.6, 2.38, 17.4);
  if (!modelled) K.geo('wood', colored(worldUV(roof, 1.2), 0x5a4a3a));
  // the door faces the field: a crescent moon cut into it, light inside
  const c = new THREE.Shape(); c.absarc(0, 0, 0.13, 0.5, Math.PI * 2 - 0.5, false);
  const hole = new THREE.Path(); hole.absarc(0.07, 0, 0.11, 0, Math.PI * 2, true); c.holes.push(hole);
  K.geo('glow', colored(new THREE.ShapeGeometry(c, 10).rotateY(Math.PI).translate(13.6, 1.85, modelled ? 16.66 : 16.68), 0xffd890));
  if (!modelled) {
    K.box([13.15, 0.05, 16.66], [14.05, 2.1, 16.7], 'wood', 0x7a5a3a, { solid: false, uv: 1.2 });
    K.box([13.92, 1.0, 16.62], [13.98, 1.12, 16.66], 'metal', 0x2a2a2a, { solid: false });
  }
  K.geo('glow', colored(at(new THREE.SphereGeometry(0.06, 8, 6), 13.6, 2.45, 16.55), BULB));
  halo(K, 13.6, 2.45, 16.5, BULB);
  lamp(K, 13.6, 2.4, 16.3, BULB, 1.4, 5.5);
}

function woodpile(K) {
  for (const [x0, x1, y0, y1] of [[-12.75, -10.21, 0, 0.3], [-12.59, -10.37, 0.3, 0.57], [-12.43, -10.53, 0.57, 0.84], [-12.27, -10.69, 0.84, 1.08]]) K.solid([x0, y0, 16.42], [x1, y1, 17.38], 'low');   // the log pyramid in steps
  K.round(-9.3, 15.6, 0.38, 0.55);
  if (!K.view) return;
  for (let r = 0; r < 4; r++) for (let i = 0; i < 8 - r; i++) {
    const x = -12.6 + i * 0.32 + r * 0.16, y = 0.15 + r * 0.27;
    K.geo('bark', colored(new THREE.CylinderGeometry(0.14, 0.15, 0.98, 7).rotateX(Math.PI / 2).translate(x, y, 16.9), 0x5a4432));
    K.geo('wood', colored(new THREE.CircleGeometry(0.135, 7).rotateY(Math.PI).translate(x, y, 16.4), 0xc09a6a));
  }
  K.geo('bark', colored(at(new THREE.CylinderGeometry(0.38, 0.42, 0.55, 12), -9.3, 0.27, 15.6), 0x5a4432));
  K.geo('wood', colored(at(new THREE.CircleGeometry(0.37, 12).rotateX(-Math.PI / 2), -9.3, 0.552, 15.6), 0xb89060));
  // the axe stuck in the block
  K.geo('wood', colored(new THREE.CylinderGeometry(0.02, 0.025, 0.8, 5).translate(0, 0.4, 0).rotateZ(0.6).translate(-9.25, 0.62, 15.6), 0x8a6a40));
  K.geo('metal', colored(boxAt([-0.12, -0.05, -0.015], [0.08, 0.06, 0.015]).rotateZ(0.6).translate(-9.3, 0.6, 15.6), 0x6a6a70));
}

function noticeBoard(K) {
  for (const x of [9.65, 11.55]) K.solid([x - 0.06, 0, 12.92], [x + 0.06, 2.4, 13.08], 'tall');   // posts, then the board
  K.solid([9.71, 0.9, 12.95], [11.49, 2.15, 13.12], 'tall');
  K.solid([9.4, 2.4, 12.72], [11.8, 2.55, 13.38], 'roof');
  if (!K.view) return;
  if (K.model('forest_notice_w', 0, 0, 0, NOTICE)) return noticeBits(K);
  for (const x of [9.65, 11.55]) K.box([x - 0.06, 0, 12.92], [x + 0.06, 2.4, 13.08], 'wood', 0x5a4432, { solid: false });
  K.box([9.6, 0.9, 12.95], [11.6, 2.15, 13.12], 'wood', 0x7a5a3a, { solid: false });
  const roof = new THREE.BoxGeometry(2.4, 0.06, 0.7).rotateX(0.35).translate(10.6, 2.45, 13.05);
  K.geo('wood', colored(worldUV(roof, 1.2), 0x4a3a2a));
  noticeBits(K);
}
function noticeBits(K) {   // posters and the lantern
  K.geo('board', colored(turn(panel(0.95, 0.55, boardUV(BOARD.map)), 0, -1).translate(10.1, 1.6, 12.93), 0xffffff));
  K.geo('board', colored(turn(panel(0.5, 0.55, [0, 0, 0.25, 0.5]), 0, -1).translate(11.1, 1.6, 12.93), 0xffffff));   // missing poster
  K.geo('board', colored(turn(panel(0.95, 0.4, boardUV(BOARD.bears)), 0, -1).translate(10.6, 1.12, 12.93), 0xffffff));
  lantern(K, 11.85, 1.9, 12.8, 1.4, 6);
}

function lanternPost(K, x, z) {
  K.round(x, z, 0.035, 2.2);
  if (!K.view) return;
  K.geo('metal', colored(at(new THREE.CylinderGeometry(0.03, 0.035, 2.2, 6), x, 1.1, z), 0x1a1a1a));
  K.geo('metal', colored(new THREE.TorusGeometry(0.2, 0.02, 4, 10, Math.PI).translate(x + 0.2, 2.2, z), 0x1a1a1a));
  lantern(K, x + 0.4, 1.92, z, 1.7, 7.5);
}

function fallenTree(K) {
  K.solid([-13.6, 0, 5.0], [-6.2, 1.0, 6.1], 'low');
  for (const [a, b] of [[0.92, 0.38], [0.38, 0.92], [0.7, 0.7]]) K.solid([-14.6, Math.max(0, 1.25 - a * 1.32), 5.55 - b * 1.32], [-13.7, 1.25 + a * 1.32, 5.55 + b * 1.32], 'tall');   // root plate (a disc on its side)
  if (!K.view) return;
  if (K.model('forest_fallen_w', 0, 0, 0, FALLEN)) return;
  log(K, -13.7, -6.2, 0.5, 5.55, 0.52);
  const plate = new THREE.CylinderGeometry(1.45, 1.35, 1.0, 12, 1).rotateZ(Math.PI / 2).translate(-14.15, 1.25, 5.55);
  K.geo('dirt', colored(plate, 0x4a3a2a));
  const rnd = lcg(17);
  for (let i = 0; i < 9; i++) {
    const a = rnd() * Math.PI * 2, g = new THREE.ConeGeometry(0.07, 1.1 + rnd() * 0.6, 5).rotateZ(Math.PI / 2);
    g.rotateX(a).translate(-14.9, 1.25 + Math.sin(a) * 0.9, 5.55 + Math.cos(a) * 0.9);
    K.geo('bark', colored(g, 0x3a2e22));
  }
  for (const [x, a] of [[-11.5, 0.7], [-8.8, -0.5], [-7.2, 0.9]]) K.geo('bark', colored(new THREE.CylinderGeometry(0.04, 0.08, 0.9, 5).translate(0, 0.45, 0).rotateZ(a).translate(x, 0.9, 5.55), 0x4a3a2a));
}

function boulder(K, x0, z0, x1, z1, h, seed, kind) {
  // the rock is a jittered ellipsoid (centre 0.38h, half height 0.62h): stacked elliptic octagons inside it
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, ax = (x1 - x0) / 2 * 1.08 * 0.86, az = (z1 - z0) / 2 * 1.08 * 0.86;
  for (const [f0, f1] of [[0, 0.3], [0.3, 0.62], [0.62, 0.84], [0.84, 0.96]]) {
    const ym = h * (f0 + f1) / 2, e = Math.sqrt(Math.max(0, 1 - ((ym - 0.38 * h) / (0.62 * h)) ** 2));
    for (const [a, b] of [[0.92, 0.38], [0.38, 0.92], [0.7, 0.7]]) K.solid([cx - a * ax * e, f0 * h, cz - b * az * e], [cx + a * ax * e, f1 * h, cz + b * az * e], kind);
  }
  if (!K.view) return;
  const rnd = lcg(seed);
  if (K.model('detail_slab' + seed % 3, cx, 0, cz, {
    stone: ['rock', (c, x, y, z, ny) => c.setHex(ny > 0.56 && y > h * 0.54 ? 0x58713a : 0x8a8478)
      .multiplyScalar(0.68 + 0.38 * y / h), 1.4],
  }, 0, [(x1 - x0) / 2, h, (z1 - z0) / 2])) return;
  const g = new THREE.DodecahedronGeometry(1, 1);   // already non-indexed: flat faces
  const p = g.attributes.position, key = (v) => `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`, off = new Map(), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = key(v); if (!off.has(k)) off.set(k, 0.82 + rnd() * 0.3); const s = off.get(k); p.setXYZ(i, v.x * s, v.y * s, v.z * s); }
  g.scale((x1 - x0) / 2 * 1.08, h * 0.62, (z1 - z0) / 2 * 1.08).translate((x0 + x1) / 2, h * 0.38, (z0 + z1) / 2);
  g.computeVertexNormals();
  K.geo('rock', colored(g, (c, px, py, pz, ny) => c.setHex(ny > 0.55 && py > h * 0.5 ? 0x4e6a34 : 0x8a8478)));
}

// the canoe hull (forest.py): half length A, half beam b(u), depth d(u) above the rim at Y0, elliptic sections
const CANOE = { x: -20.6, z: 0.85, A: 2.05, B: 0.44, D: 0.36, Y0: 0.7 };
const hullB = (u) => CANOE.B * Math.max(0, 1 - u * u) ** 0.4, hullD = (u) => CANOE.D * Math.max(0, 1 - u ** 8) ** 0.5;
function canoe(K) {
  // upside down (a canvas cover over the open side) on two sawhorses: the hull as boxes inside the
  // ellipsoid, stepping in toward the ends and the keel; each splayed leg in two slices
  const { x: cx, z: cz, A, Y0 } = CANOE, U = [0.35, 0.65, 0.85, 0.97];
  const segs = [[-U[0], U[0]]];
  for (let i = 0; i < 3; i++) segs.push([U[i], U[i + 1]], [-U[i + 1], -U[i]]);
  for (const [u0, u1] of segs) {
    const um = Math.max(Math.abs(u0), Math.abs(u1)), b = hullB(um), d = hullD(um);
    for (const [f0, f1] of [[0, 0.55], [0.55, 0.85], [0.85, 0.97]]) {
      const w = b * Math.sqrt(1 - f1 * f1);
      K.solid([cx + u0 * A, Y0 + f0 * d, cz - w], [cx + u1 * A, Y0 + f1 * d, cz + w], 'low');
    }
  }
  for (const x of [cx - 1.2, cx + 1.2]) {
    K.solid([x - 0.05, 0.62, cz - 0.5], [x + 0.05, 0.7, cz + 0.5], 'low');
    for (const s of [-1, 1]) {
      K.solid([x - 0.03, 0, cz + s * 0.475 - 0.075], [x + 0.03, 0.31, cz + s * 0.475 + 0.075], 'low');
      K.solid([x - 0.03, 0.31, cz + s * 0.385 - 0.075], [x + 0.03, 0.62, cz + s * 0.385 + 0.075], 'low');
    }
  }
  if (!K.view) return;
  if (K.model('forest_canoe', cx, 0, cz, canoeRoles(K))) return;
  const hull = new THREE.SphereGeometry(1, 18, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(2.05, 0.36, 0.44).translate(-20.6, Y0, 0.85);
  K.geo('paint', colored(hull, K.team ? 0x2a6a3a : 0xb83a2a));
  for (const x of [-21.8, -19.4]) {
    K.box([x - 0.05, 0.62, 0.35], [x + 0.05, 0.7, 1.35], 'wood', 0x9a7a50, { solid: false });
    for (const s of [-1, 1]) K.geo('wood', colored(new THREE.BoxGeometry(0.06, 0.66, 0.06).rotateX(-s * 0.28).translate(x, 0.31, cz + s * 0.43), 0x9a7a50));
  }
  K.geo('wood', colored(new THREE.BoxGeometry(1.5, 0.03, 0.14).rotateY(0.3).translate(-20.0, 0.03, 1.9), 0xa07a4a));   // paddle
  K.geo('wood', colored(new THREE.BoxGeometry(0.4, 0.02, 0.2).rotateY(0.3).translate(-19.15, 0.03, 2.15), 0xa07a4a));
}

function flashlight(K) {
  // dropped on the ground, still on, shining at the big boulder
  if (!K.view) return;
  const p = new THREE.Vector3(6.4, 0.07, 3.6), to = new THREE.Vector3(9.4, 0.9, 7.3), d = to.clone().sub(p).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
  K.geo('metal', colored(new THREE.CylinderGeometry(0.035, 0.03, 0.26, 8).translate(0, -0.13, 0).applyQuaternion(q).translate(p.x, p.y, p.z), 0x2a2a2a));
  K.geo('glow', colored(new THREE.CircleGeometry(0.034, 8).rotateX(-Math.PI / 2).applyQuaternion(q).translate(p.x + d.x * 0.002, p.y + d.y * 0.002, p.z + d.z * 0.002), 0xfffbe8));
  lamp(K, p.x, p.y + 0.05, p.z, 0xfff6e0, 5, 9, { dir: d.toArray(), cone: [14, 6], wrap: 0, k: 0.2 });
  beam(K, p.toArray(), d.toArray(), 5.2, 0.9, 0xfff6e0, 0.45);
  halo(K, p.x, p.y + 0.03, p.z, 0xfff6e0);
}

// a pine trunk tapers from tr at the ground to 0.45 tr at 0.9 h (see pine()): two octagons inside it
function trunk(K, x, z, h) {
  const tr = 0.14 + h * 0.018, r = (y) => tr * (1 - 0.55 * y / (0.9 * h));
  K.disc(x, z, r(1.2), 2, 'can');
  K.disc(x, z, r(3.2), 2, 'can', 2);
}

function fieldTrees(K) {
  const T = [[-22.5, 3.2, 0.42, 15], [-9.8, 2.2, 0.36, 12], [14.6, 3.8, 0.45, 16], [24.8, 6.6, 0.42, 14], [4.8, 8.8, 0.34, 11], [-26, 12.5, 0.48, 17], [26.5, 15.5, 0.46, 15], [-4.5, 18.6, 0.36, 12]];
  T.forEach(([x, z, r, h], i) => {
    trunk(K, x, z, h);
    pine(K, x, z, h, 2.2 + h * 0.08, 40 + i + K.team * 20, 3.1, true);
    if (!K.view) return;
    // Paired trail blazes wrap the irregular trunks in team colours.
    for (const [y, color] of [[1.38, 0xffe6bc], [1.23, K.team ? 0x5ba8df : 0xe75d39]]) {
      const radius = 0.15 * (2.2 + h * 0.08);
      K.geo('paint', colored(new THREE.CylinderGeometry(radius, radius, 0.10, 12).translate(x, y, z), color));
    }
  });
  // A low amber catenary between two of the trunks over the campfire trail.
  stringLights(K, [-4.5, 3.25, 18.6], [4.8, 3.12, 8.8], 13, 0.56, 0xffbe70, 4);
}

function trees(K) {
  // the forest around the clearing (outside the field); the nearest trunks catch paint
  const rnd = lcg(73 + K.team);
  let solids = 0;
  for (let i = 0; i < 420; i++) {
    const x = (rnd() - 0.5) * 150, z = rnd() * 64;
    const out = Math.max(Math.abs(x) - HX, z - HZ);
    if (out < 1.6 || (out > 14 && rnd() < 0.55)) continue;
    if (Math.abs(x) < HX + 1.6 && z < HZ + 1.6) continue;
    const h = 11 + rnd() * 10;
    const near = out < 6 && solids < 16;
    if (near) { trunk(K, x, z, h); solids++; }
    pine(K, x, z, h, 2.4 + rnd() * 1.4, 1000 + i, 1.6 + rnd() * 1.5, near);
  }
  if (!K.view) return;
  // split-rail fence along the edge of the clearing
  const fence = (a, b) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(len / 3);
    for (let i = 0; i <= n; i++) {
      const x = a[0] + (b[0] - a[0]) * i / n, z = a[1] + (b[1] - a[1]) * i / n;
      K.geo('wood', colored(at(new THREE.CylinderGeometry(0.07, 0.08, 1.2, 6), x, 0.6, z), 0x6a5440));
      if (i < n) for (const y of [0.45, 0.95]) {
        const x2 = a[0] + (b[0] - a[0]) * (i + 1) / n, z2 = a[1] + (b[1] - a[1]) * (i + 1) / n;
        const g = new THREE.CylinderGeometry(0.05, 0.05, Math.hypot(x2 - x, z2 - z), 5).rotateZ(Math.PI / 2).rotateY(-Math.atan2(z2 - z, x2 - x)).translate((x + x2) / 2, y + (i % 2) * 0.04, (z + z2) / 2);
        K.geo('wood', colored(g, 0x7a6448));
      }
    }
  };
  fence([-30.4, 20.4], [-3, 20.4]); fence([3, 20.4], [30.4, 20.4]);
  fence([30.4, 20.4], [30.4, 0]); fence([-30.4, 20.4], [-30.4, 0]);
  // campground sign over the trail out of the camp
  for (const x of [-2.7, 2.7]) K.geo('bark', colored(at(new THREE.CylinderGeometry(0.16, 0.18, 4.2, 8), x, 2.1, 21.4), 0x5a4432));
  K.geo('wood', colored(boxAt([-2.9, 3.2, 21.3], [2.9, 3.4, 21.5]), 0x5a4432));
  K.geo('board', colored(turn(panel(4.6, 1.15, boardUV(BOARD.sign)), 0, -1).translate(0, 2.55, 21.28), 0xffffff));
  lamp(K, 0, 2.1, 20.6, WARM, 1.2, 5);
  // ferns along the fence
  for (let i = 0; i < 46; i++) {
    const t = rnd(), side = rnd();
    const x = side < 0.6 ? (t - 0.5) * 58 : (side < 0.8 ? -1 : 1) * (28.6 + rnd() * 1.2), z = side < 0.6 ? 18.6 + rnd() * 1.6 : 1 + t * 17;
    if (Math.abs(x) < 9 && z > 14) continue;
    for (let k = 0; k < 5; k++) {
      const a = k / 5 * Math.PI * 2 + rnd(), L = 0.5 + rnd() * 0.4;
      const g = face([0, 0, -0.06], [0, 0, 0.06], [L, 0.4, 0.12], [L, 0.4, -0.12], [0, 1, 0]);
      g.rotateZ(-0.2 - rnd() * 0.4).rotateY(a).translate(x, 0.02, z);
      K.geo('fern', colored(g, darken(0x3a5a2a, rnd() * 0.3)));
    }
  }
}

function pavilion(K) {
  // centre piece, drawn once (it is point-symmetric by itself)
  for (const [x, z] of [[3.9, 2.3], [-3.9, 2.3], [3.9, -2.3], [-3.9, -2.3]]) K.round(x, z, 0.15, 2.95);
  K.solid([-4.4, 2.95, -2.8], [4.4, 3.25, 2.8], 'roof');
  for (const [cx, cz] of [[-1.8, 0.9], [1.8, -0.9]]) {   // picnic tables: top, benches, A-frame legs
    K.solid([cx - 1.2, 0.72, cz - 0.4], [cx + 1.2, 0.78, cz + 0.4], 'low');
    for (const dz of [-0.7, 0.7]) K.solid([cx - 1.2, 0.42, cz + dz - 0.13], [cx + 1.2, 0.46, cz + dz + 0.13], 'low');
    for (const dx of [-0.9, 0.9]) {
      // A-frame legs (forest.py leg_line: foot 0.55 out, 0.12 at the top), each in three slices
      for (const [y0, y1] of [[0, 0.24], [0.24, 0.48], [0.48, 0.72]]) {
        const z0 = 0.55 - 0.43 * y1 / 0.72 - 0.06, z1 = 0.55 - 0.43 * y0 / 0.72 + 0.06;
        for (const s of [-1, 1]) K.solid([cx + dx - 0.045, y0, cz + Math.min(s * z0, s * z1)], [cx + dx + 0.045, y1, cz + Math.max(s * z0, s * z1)], 'low');
      }
      K.solid([cx + dx - 0.045, 0.375, cz - 0.84], [cx + dx + 0.045, 0.42, cz + 0.84], 'low');   // the bench support
    }
  }
  if (!K.view) return;
  for (const [x, z] of [[3.9, 2.3], [-3.9, 2.3], [3.9, -2.3], [-3.9, -2.3]]) K.geo('wood', colored(at(boxAt([-0.13, 0, -0.13], [0.13, 2.95, 0.13]), x, 0, z), 0x6a5440));
  K.box([-4.4, 2.95, -2.8], [4.4, 3.25, 2.8], 'wood', 0x5a4432, { solid: false, uv: 1.5 });
  for (const s of [-1, 1]) {
    K.geo('shingle', colored(face([-4.7, 3.2, s * 3.1], [4.7, 3.2, s * 3.1], [4.7, 4.35, 0], [-4.7, 4.35, 0], [0, 1, s * 0.9]), 0x4a3e36));
    K.geo('wood', colored(face([-4.7, 3.2, s * 3.1], [4.7, 3.2, s * 3.1], [4.7, 4.35, 0], [-4.7, 4.35, 0], [0, -1, -s * 0.9]), 0x5a4a3a));
    K.geo('wood', colored(tri([s * 4.4, 3.25, -2.8], [s * 4.4, 3.25, 2.8], [s * 4.4, 4.3, 0], [s, 0, 0]), 0x6a5440));
  }
  const table = (cx, cz) => {
    if (K.model('forest_table', cx, 0, cz, TABLE)) return;
    K.box([cx - 1.2, 0.72, cz - 0.4], [cx + 1.2, 0.78, cz + 0.4], 'wood', 0x9a7a50, { solid: false, uv: 1 });
    for (const dz of [-0.7, 0.7]) K.box([cx - 1.2, 0.42, cz + dz - 0.13], [cx + 1.2, 0.46, cz + dz + 0.13], 'wood', 0x9a7a50, { solid: false, uv: 1 });
    for (const dx of [-0.9, 0.9]) for (const s of [-1, 1]) K.geo('wood', colored(new THREE.BoxGeometry(0.07, 0.95, 0.07).rotateX(s * 0.6).translate(cx + dx, 0.38, cz + s * 0.3), 0x7a5a3a));
  };
  table(-1.8, 0.9); table(1.8, -0.9);
  // a little transistor radio on the table, its dial lit
  K.box([-2.5, 0.78, 0.8], [-2.15, 0.98, 0.92], 'paint', 0x8a2a22, { solid: false });
  K.geo('glow', colored(turn(panel(0.14, 0.05), 0, -1).translate(-2.33, 0.92, 0.79), 0xffc060));
  lantern(K, 0, 2.7, 0, 2.2, 9);
  for (const [a, b] of [[[-3.9, 2.85, 2.3], [3.9, 2.85, 2.3]], [[-3.9, 2.85, -2.3], [3.9, 2.85, -2.3]]]) stringLights(K, a, b, 10, 0.25, BULB, 3);
  stringLights(K, [3.9, 2.85, 2.3], [14.6, 3.6, 3.8], 9, 0.6, 0xffe2b0, 3);
  stringLights(K, [-3.9, 2.85, -2.3], [-14.6, 3.6, -3.8], 9, 0.6, 0xffe2b0, 3);
}

function layout(K) {
  for (const s of [1, -1]) {
    K.s = s;
    teamCamp(K); truck(K); camper(K); outhouse(K); woodpile(K); noticeBoard(K);
    lanternPost(K, -9.2, 9.6); lanternPost(K, 11.8, 10.4);
    fallenTree(K); canoe(K); flashlight(K); fieldTrees(K); trees(K);
    boulder(K, 8.3, 6.2, 10.8, 8.5, 1.9, 9, 'tall');
    boulder(K, -3.9, 6.5, -2.3, 7.7, 0.95, 10, 'low');
    boulder(K, 17.2, 1.2, 18.6, 2.4, 1.2, 11, 'medium');
    // moonlight falling between the pines
    for (const [x, z] of [[-17, 4], [21, 13.5], [-27, 9], [6, 18.5]]) moonShaft(K, x, z);
  }
  K.s = 1;
  pavilion(K);
}

// ------------------------------------------------------------------ arena
export function createForest() {
  const occ = new Occluders();
  occ.bounds = { minX: -HX, maxX: HX, minZ: -HZ, maxZ: HZ };
  const K = new Kit(occ, false);
  K.fires = [];
  layout(K);
  const spawns = [];
  const V = (x, z) => new THREE.Vector3(x, 0, z);
  for (const [x, z] of [[0, 16.6], [-2.6, 16.6], [2.6, 16.6], [-5.2, 16.8], [5.2, 16.6], [-8.4, 17.4], [8.4, 16.8], [-4.0, 13.4], [4.4, 13.6]]) {
    spawns.push({ team: 0, pos: V(x, z), yaw: 0 });
    spawns.push({ team: 1, pos: V(-x, -z), yaw: Math.PI });
  }
  spawns.forEach((s, i) => { s.index = i; });
  return { occluders: occ, shapes: [], spawns, field: { halfX: HX, halfZ: HZ, wallH: 2.4 } };
}

// ------------------------------------------------------------------ view
const MATS = new WeakMap();
function forestMaterials() {
  if (MATS.has(forestMaterials)) return MATS.get(forestMaterials);
  const T = textures();
  const std = (o) => bakedMaterial(new THREE.MeshStandardMaterial(o));
  const add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false };
  const mist = (k) => { const t = T.mist ? T.mist.clone() : null; if (t) { t.needsUpdate = true; t.repeat.set(3 + k, 3 + k); } return new THREE.MeshBasicMaterial({ map: t, color: 0x9aa8c2, transparent: true, opacity: [0.32, 0.22, 0.13][k], depthWrite: false }); };
  const m = {
    ground: std({ map: T.floor, vertexColors: true, roughness: 1 }),
    dirt: std({ map: T.floor, vertexColors: true, roughness: 1 }),
    bark: std({ map: T.bark, vertexColors: true, roughness: 0.95 }),
    pine: std({ map: T.needles, vertexColors: true, roughness: 0.78, side: THREE.DoubleSide }),
    fern: std({ map: T.fern, vertexColors: true, roughness: 0.9, alphaTest: 0.45, side: THREE.DoubleSide }),
    rock: std({ map: T.rock, vertexColors: true, roughness: 0.9, flatShading: true }),
    wood: std({ map: T.planks, vertexColors: true, roughness: 0.85 }),
    shingle: std({ map: T.shingles, vertexColors: true, roughness: 0.9 }),
    tent: std({ map: T.fabric, vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }),
    stripes: std({ map: T.stripes, vertexColors: true, roughness: 0.85 }),
    paint: std({ vertexColors: true, roughness: 0.5, metalness: 0.1 }),
    metal: std({ vertexColors: true, roughness: 0.45, metalness: 0.4 }),
    glass: std({ vertexColors: true, roughness: 0.15, metalness: 0.3 }),
    board: std({ map: T.board, vertexColors: true, roughness: 0.9 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    tentlit: new THREE.MeshBasicMaterial({ map: T.fabric, vertexColors: true, toneMapped: false, side: THREE.DoubleSide }),
    win: new THREE.MeshBasicMaterial({ map: T.win, vertexColors: true, toneMapped: false }),
    tv: new THREE.MeshBasicMaterial({ map: T.win, vertexColors: true, toneMapped: false }),
    sky: new THREE.MeshBasicMaterial({ map: T.sky, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false }),
    mist0: mist(0), mist1: mist(1), mist2: mist(2),
    flame: new THREE.MeshBasicMaterial({ map: T.flame, alphaMap: T.flameLick, ...add, side: THREE.DoubleSide, fog: false }),
    glowDecal: new THREE.MeshBasicMaterial({ map: T.dot, color: 0xff7a2a, ...add, fog: false }),
    halo: new THREE.PointsMaterial({ map: T.dot, size: 0.55, vertexColors: true, ...add, fog: false }),
    haloBig: new THREE.PointsMaterial({ map: T.dot, size: 1.5, vertexColors: true, ...add, fog: false }),
    ember: new THREE.PointsMaterial({ map: T.dot, size: 0.07, color: 0xffa040, ...add }),
    smoke: new THREE.PointsMaterial({ map: T.puff, size: 2.2, color: 0x4a4e56, transparent: true, opacity: 0.32, depthWrite: false }),
    fly: new THREE.PointsMaterial({ map: T.dot, size: 0.14, vertexColors: true, ...add, fog: false }),
    eyes: new THREE.PointsMaterial({ map: T.dot, size: 0.16, vertexColors: true, ...add, fog: false }),
    figure: new THREE.MeshBasicMaterial({ color: 0x07090c }),
  };
  MATS.set(forestMaterials, m);
  return m;
}

export function buildForestView(arena) {
  const M = forestMaterials();
  const group = new THREE.Group();
  group.name = 'arena';
  const scratch = new Occluders();
  const K = new Kit(scratch, true);
  Object.assign(K, { lamps: [], fires: [], halos: [], halosBig: [], beams: [] });
  layout(K);
  ground(K.b);
  const ao = boxAO(scratch.boxes, { floorK: 0.5, roofK: 0.6 });
  buildBuckets(group, K.b, M, { lamps: K.lamps, boxes: scratch.boxes, ao }, {
    cast: { ground: false, fern: false, board: false, glass: false }, unlit: ['glow', 'tentlit', 'win', 'tv'],
  });
  const sky = skyDome(M.sky);
  group.add(sky);

  // light beams (headlights, flashlight, moon shafts)
  group.add(beamMesh(K.beams));
  // halos round every lamp
  const points = (list, mat) => {
    const g = new THREE.BufferGeometry(), c = new THREE.Color();
    g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(([p]) => [p.x, p.y, p.z]), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(list.flatMap(([, col]) => c.set(col).multiplyScalar(0.55).toArray()), 3));
    const o = new THREE.Points(g, mat); o.frustumCulled = false; o.renderOrder = 4; group.add(o); return o;
  };
  points(K.halos, M.halo); points(K.halosBig, M.haloBig);

  // fires: flame cards, ground glow, embers, smoke
  const flameGeo = (() => {
    const gs = []; for (let i = 0; i < 3; i++) gs.push(new THREE.PlaneGeometry(0.95, 1.35).translate(0, 0.62, 0).rotateY(i * Math.PI / 3).toNonIndexed());
    return merge(gs.map((g) => colored(g, 0xffffff)));
  })();
  const fires = K.fires.map((p, i) => {
    const outer = new THREE.Mesh(flameGeo, M.flame), inner = new THREE.Mesh(flameGeo, M.flame);
    outer.position.copy(p); inner.position.copy(p); inner.scale.set(0.55, 0.62, 0.55);
    const decal = new THREE.Mesh(new THREE.CircleGeometry(3.2, 20).rotateX(-Math.PI / 2), M.glowDecal.clone());
    decal.position.set(p.x, 0.03, p.z);
    for (const o of [outer, inner, decal]) { o.renderOrder = 3; group.add(o); }
    return { p, outer, inner, decal, seed: i * 7.3 };
  });
  const NE = 50, emberG = new THREE.BufferGeometry(), smokeG = new THREE.BufferGeometry(), NS = 14;
  emberG.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(fires.length * NE * 3), 3));
  smokeG.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(fires.length * NS * 3), 3));
  const embers = new THREE.Points(emberG, M.ember), smoke = new THREE.Points(smokeG, M.smoke);
  embers.frustumCulled = smoke.frustumCulled = false;
  group.add(embers, smoke);

  // ground mist: three slow layers
  const mists = [0.25, 0.7, 1.35].map((y, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(150, 130).rotateX(-Math.PI / 2), M['mist' + k]);
    m.position.y = y; m.renderOrder = 2; group.add(m); return m;
  });

  // fireflies and moths, eyes in the dark, something tall between the trees
  const rnd = lcg(808);
  const flies = Array.from({ length: 70 }, (_, i) => {
    const edge = rnd() < 0.7;
    const x = edge ? (rnd() < 0.5 ? -1 : 1) * (24 + rnd() * 12) : (rnd() - 0.5) * 50, z = edge ? (rnd() - 0.5) * 44 : (rnd() < 0.5 ? -1 : 1) * (14 + rnd() * 10);
    return { x, z, y: 0.4 + rnd() * 2.2, ph: rnd() * 60, sp: 0.2 + rnd() * 0.4, r: 0.6 + rnd() * 1.4 };
  });
  const flyG = new THREE.BufferGeometry();
  flyG.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(flies.length * 3), 3));
  flyG.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(flies.length * 3), 3));
  const flyPts = new THREE.Points(flyG, M.fly); flyPts.frustumCulled = false; group.add(flyPts);
  const eyeSpots = [];
  for (let i = 0; i < 14; i++) {
    const a = rnd() * Math.PI * 2, x = Math.cos(a) * (HX + 9 + rnd() * 14), z = Math.sin(a) * (HZ + 8 + rnd() * 12);
    eyeSpots.push({ x, z, y: 0.5 + rnd() * 1.2, ph: rnd() * 40, col: rnd() < 0.7 ? [1, 0.35, 0.1] : rnd() < 0.5 ? [0.9, 0.85, 0.2] : [0.4, 1, 0.5], face: Math.atan2(-x, -z) });
  }
  const eyeG = new THREE.BufferGeometry();
  eyeG.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(eyeSpots.length * 6), 3));
  eyeG.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(eyeSpots.length * 6), 3));
  const eyePts = new THREE.Points(eyeG, M.eyes); eyePts.frustumCulled = false; group.add(eyePts);
  const figure = buildFigure(M);
  group.add(figure);
  const figSpots = [[37, 14], [-39, -9], [12, 31], [-22, -30], [-36, 17], [30, -24]];
  figure.position.set(figSpots[0][0], 0, figSpots[0][1]);
  figure.visible = false;
  let figAt = 0, figT = 0;

  const tmp = new THREE.Vector3();
  const update = (dt, t, camera) => {
    const live = env.live || [];
    fires.forEach((f, i) => {
      const n = 0.75 + 0.14 * Math.sin(t * 9.1 + f.seed) + 0.08 * Math.sin(t * 23.7 + f.seed * 2) + 0.06 * Math.sin(t * 4.3 + f.seed);
      f.outer.scale.set(0.9 + 0.1 * Math.sin(t * 7 + f.seed), n * 1.15, 0.9 + 0.1 * Math.cos(t * 6 + f.seed));
      f.outer.rotation.y = t * 0.6 + f.seed;
      f.inner.scale.set(0.55, 0.62 * (0.9 + 0.2 * Math.sin(t * 13 + f.seed)), 0.55);
      f.inner.rotation.y = -t * 0.9;
      f.decal.material.opacity = 0.42 * n;
      if (live[i]) live[i].intensity = env.lamps[i].intensity * (0.65 + 0.45 * n);
    });
    if (M.flame.alphaMap) M.flame.alphaMap.offset.y = -((t * 0.9) % 1);   // the tongues rise, the flame stays on the fire
    const ep = emberG.attributes.position, sp = smokeG.attributes.position;
    fires.forEach((f, fi) => {
      for (let i = 0; i < NE; i++) {
        const s = i * 0.6180339 + fi * 0.3, life = (t * (0.35 + (i % 7) * 0.05) + s) % 1;
        ep.setXYZ(fi * NE + i, f.p.x + Math.sin(s * 40 + t * 2) * 0.3 * (0.3 + life), 0.3 + life * 3.6, f.p.z + Math.cos(s * 33 + t * 1.7) * 0.3 * (0.3 + life));
      }
      for (let i = 0; i < NS; i++) {
        const s = i / NS, life = (t * 0.09 + s) % 1;
        sp.setXYZ(fi * NS + i, f.p.x + Math.sin(s * 9 + t * 0.4) * 0.4 + life * 1.5, 1.4 + life * 6, f.p.z + life * 0.8);
      }
    });
    ep.needsUpdate = true; sp.needsUpdate = true;
    mists.forEach((m, k) => { const map = m.material.map; if (map) { map.offset.x = t * (0.004 + k * 0.003); map.offset.y = t * (0.002 - k * 0.0015); } });
    M.tv.color.setRGB(0.55 + 0.45 * Math.abs(Math.sin(t * 3.1) * Math.sin(t * 7.7)), 0.7 + 0.3 * Math.sin(t * 2.3), 1);
    const fp = flyG.attributes.position, fc = flyG.attributes.color;
    flies.forEach((f, i) => {
      const a = t * f.sp + f.ph;
      fp.setXYZ(i, f.x + Math.sin(a) * f.r, f.y + Math.sin(a * 1.7) * 0.3, f.z + Math.cos(a * 0.8) * f.r);
      const blink = Math.max(0, Math.sin(t * 1.3 + f.ph * 3)) ** 6;
      fc.setXYZ(i, 0.7 * blink, 1.0 * blink, 0.25 * blink);
    });
    fp.needsUpdate = true; fc.needsUpdate = true;
    const qp = eyeG.attributes.position, qc = eyeG.attributes.color;
    eyeSpots.forEach((e, i) => {
      const cyc = (t + e.ph) % 17, open = cyc > 9 && cyc < 15.5 && !(cyc > 12 && cyc < 12.15) ? 1 : 0;
      const dx = Math.cos(e.face) * 0.07, dz = -Math.sin(e.face) * 0.07;
      qp.setXYZ(i * 2, e.x - dx, e.y, e.z - dz); qp.setXYZ(i * 2 + 1, e.x + dx, e.y, e.z + dz);
      for (const k of [0, 1]) qc.setXYZ(i * 2 + k, e.col[0] * open, e.col[1] * open, e.col[2] * open);
    });
    qp.needsUpdate = true; qc.needsUpdate = true;
    // the watcher: stands at the edge of the fog, gone when you come close or after a while
    figT += dt;
    const [fx, fz] = figSpots[figAt];
    const cam = camera ? camera.position : tmp.set(0, 0, 0);
    const dist = Math.hypot(cam.x - fx, cam.z - fz);
    if (dist < 27 || figT > 50) { figAt = (figAt + 1 + Math.floor((t * 7) % 3)) % figSpots.length; figT = 0; }
    figure.position.set(figSpots[figAt][0], 0, figSpots[figAt][1]);
    figure.rotation.y = Math.atan2(cam.x - figure.position.x, cam.z - figure.position.z);
    figure.visible = figT > 1.5;
  };
  const env = {
    background: 0x151d2b, fog: { color: 0x30445e, near: 3, far: 61 }, exposure: 1.55,
    hemi: { sky: 0x718bc3, ground: 0x4a4741, intensity: 1.28 },
    sun: { color: 0xa8bcf2, intensity: 1.35, dir: MOON_DIR, dist: 70, box: [-46, 46, 40, -40], near: 10, far: 160, bias: -0.0006, normalBias: 0.05, needsShadow: true },
    fill: { color: 0xff8a40, intensity: 0, pos: [0, 10, 0] },
    lamps: [
      ...K.fires.map((p) => ({ pos: new THREE.Vector3(p.x, 1.0, p.z), color: 0xff8a3a, intensity: 24, dist: 13 })),
      { pos: new THREE.Vector3(0, 2.5, 0), color: 0xffc27a, intensity: 10, dist: 10 },
    ],
    decalAmbient: 0.5,
  };
  group.userData = { lampSpots: [], sky, field: arena.field, sunDir: MOON_DIR, env, paintable: [M.ground], update };
  return group;
}

// A tall, hunched shape with glowing eyes. Built once, moved around by update().
function buildFigure(M) {
  const g = new THREE.Group();
  const s = new THREE.Shape();
  s.moveTo(-0.32, 0); s.lineTo(-0.2, 0.95); s.lineTo(-0.5, 1.15); s.quadraticCurveTo(-0.75, 1.0, -0.82, 0.55); s.lineTo(-0.7, 0.5);
  s.quadraticCurveTo(-0.62, 1.4, -0.5, 1.85); s.quadraticCurveTo(-0.4, 2.25, -0.18, 2.32); s.quadraticCurveTo(-0.05, 2.62, 0.12, 2.55);
  s.quadraticCurveTo(0.26, 2.45, 0.22, 2.28); s.quadraticCurveTo(0.45, 2.2, 0.52, 1.85); s.quadraticCurveTo(0.66, 1.35, 0.74, 0.55);
  s.lineTo(0.84, 0.6); s.quadraticCurveTo(0.76, 1.05, 0.52, 1.15); s.lineTo(0.22, 0.95); s.lineTo(0.34, 0); s.lineTo(0.06, 0); s.lineTo(0, 0.7); s.lineTo(-0.06, 0); s.closePath();
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.4, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 1, curveSegments: 6 }).translate(0, 0, -0.2).scale(1.15, 1.15, 1), M.figure);
  g.add(body);
  const eye = new THREE.MeshBasicMaterial({ color: 0xff5a2a, fog: false, toneMapped: false });
  for (const x of [-0.07, 0.11]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 4), eye); e.position.set(x, 2.72, 0.28); g.add(e); }
  g.visible = false;
  return g;
}

// Forest floor: needles and dirt, a trail through the clearing, the land rising a little outside.
function ground(B) {
  const W = 150, D = 130;
  const g = new THREE.PlaneGeometry(W, D, 120, 104).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), out = Math.max(Math.abs(x) - HX - 2, Math.abs(z) - HZ - 2, 0);
    p.setY(i, out > 0 ? out * 0.12 + Math.sin(x * 0.21) * Math.cos(z * 0.17) * Math.min(1, out / 6) * 0.8 : 0);
  }
  g.computeVertexNormals();
  worldUV(g, 3);
  const trail = (z) => 7 * Math.sin(z * 0.11);
  B.push('ground', colored(g, (c, x, y, z) => {
    const d = Math.abs(x - trail(z)), tr = Math.max(0, 1 - d / 1.4);
    const n = Math.sin(x * 0.37 + z * 0.11) * Math.cos(z * 0.29 - x * 0.07);
    c.setRGB(0.42 + 0.08 * n, 0.36 + 0.06 * n, 0.27);
    if (n > 0.45) c.lerp(new THREE.Color(0.28, 0.36, 0.2), (n - 0.45) * 1.6);
    c.lerp(new THREE.Color(0.62, 0.54, 0.42), tr * 0.8);
    const camp = Math.max(0, 1 - Math.hypot(x, Math.abs(z) - 11.5) / 4.5);
    c.lerp(new THREE.Color(0.35, 0.3, 0.26), camp * 0.7);
  }));
}

// ------------------------------------------------------------------ textures
function textures() {
  const T = {};
  const blob = (g, x, y, r, col) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
  T.floor = canvasTexture(512, 512, (g, w, h) => {
    const rnd = lcg(3);
    g.fillStyle = '#8a7a64'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) blob(g, rnd() * w, rnd() * h, 20 + rnd() * 60, `rgba(${rnd() < 0.5 ? '60,50,38' : '150,135,110'},0.25)`);
    for (let i = 0; i < 2600; i++) {   // pine needles
      const x = rnd() * w, y = rnd() * h, a = rnd() * Math.PI, l = 6 + rnd() * 10, v = rnd();
      g.strokeStyle = v < 0.6 ? `rgba(${150 + rnd() * 60 | 0},${100 + rnd() * 40 | 0},60,0.7)` : `rgba(70,55,40,0.6)`;
      g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    for (let i = 0; i < 120; i++) { g.fillStyle = `rgba(${120 + rnd() * 60 | 0},${110 + rnd() * 50 | 0},${100 + rnd() * 40 | 0},0.9)`; g.beginPath(); g.arc(rnd() * w, rnd() * h, 1.5 + rnd() * 3, 0, 7); g.fill(); }
    for (let i = 0; i < 30; i++) { g.strokeStyle = 'rgba(60,45,30,0.8)'; g.lineWidth = 2 + rnd() * 2; const x = rnd() * w, y = rnd() * h, a = rnd() * 6.3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 40, y + Math.sin(a) * 40); g.stroke(); }
  });
  T.bark = canvasTexture(256, 512, (g, w, h) => {
    const rnd = lcg(5);
    g.fillStyle = '#9a8a78'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const x = rnd() * w; g.strokeStyle = `rgba(40,30,22,${0.3 + rnd() * 0.4})`; g.lineWidth = 2 + rnd() * 5;
      g.beginPath(); g.moveTo(x, 0); for (let y = 0; y <= h; y += 24) g.lineTo(x + Math.sin(y * 0.03 + i) * 6 + (rnd() - 0.5) * 4, y); g.stroke();
    }
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(200,185,165,${rnd() * 0.25})`; g.fillRect(rnd() * w, rnd() * h, 10 + rnd() * 20, 4 + rnd() * 10); }
  });
  T.needles = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(7);
    g.fillStyle = '#6a7a62'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1800; i++) {
      const x = rnd() * w, y = rnd() * h, l = 8 + rnd() * 14;
      g.strokeStyle = `rgba(${rnd() < 0.5 ? '30,50,30' : '150,175,140'},${0.25 + rnd() * 0.35})`; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 6, y + l); g.stroke();
    }
  });
  T.fern = canvasTexture(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#e8ffe0'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
    g.fillStyle = '#e0f8d8';
    for (let x = 6; x < w - 6; x += 9) { const l = (1 - x / w) * 50 + 8; g.beginPath(); g.ellipse(x, h / 2 - l / 2, 3.5, l / 2, 0.25, 0, 7); g.fill(); g.beginPath(); g.ellipse(x, h / 2 + l / 2, 3.5, l / 2, -0.25, 0, 7); g.fill(); }
  });
  T.rock = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(9);
    g.fillStyle = '#b8b4aa'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1600; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '0,0,0'},${rnd() * 0.12})`; g.fillRect(rnd() * w, rnd() * h, 3, 3); }
    for (let i = 0; i < 14; i++) { g.strokeStyle = 'rgba(40,40,40,0.4)'; g.lineWidth = 1; g.beginPath(); let x = rnd() * w, y = rnd() * h; g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (rnd() - 0.5) * 40; y += rnd() * 30; g.lineTo(x, y); } g.stroke(); }
    for (let i = 0; i < 12; i++) blob(g, rnd() * w, rnd() * h, 30, 'rgba(90,120,60,0.18)');
  });
  T.planks = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(10);
    for (let x = 0; x < w; x += 32) {
      const v = 160 + rnd() * 50; g.fillStyle = `rgb(${v},${v * 0.78 | 0},${v * 0.56 | 0})`; g.fillRect(x, 0, 32, h);
      g.fillStyle = 'rgba(30,20,10,0.7)'; g.fillRect(x, 0, 2, h);
      for (let k = 0; k < 6; k++) { g.strokeStyle = `rgba(80,55,30,${0.15 + rnd() * 0.25})`; g.beginPath(); const xx = x + 4 + rnd() * 24; g.moveTo(xx, 0); g.lineTo(xx + (rnd() - 0.5) * 5, h); g.stroke(); }
    }
  });
  T.shingles = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(12);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 9; c++) {
      const v = 120 + rnd() * 60; g.fillStyle = `rgb(${v},${v * 0.9 | 0},${v * 0.8 | 0})`;
      g.fillRect(c * 30 - (r % 2) * 15, r * 32, 29, 31);
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(c * 30 - (r % 2) * 15, r * 32 + 27, 29, 4);
    }
  });
  T.fabric = canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#e8e8e8'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 1;
    for (let i = 0; i <= w; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
  });
  T.stripes = canvasTexture(256, 64, (g, w, h) => {
    for (let x = 0; x < w; x += 32) { g.fillStyle = (x / 32) % 2 ? '#e8e0d0' : '#2a8a7a'; g.fillRect(x, 0, 32, h); }
    g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(0, h - 6, w, 6);
  });
  T.board = canvasTexture(1024, 512, (g, w, h) => {
    // 0: campground sign
    g.fillStyle = '#5a3e26'; g.fillRect(0, 0, 512, 256);
    for (let y = 0; y < 256; y += 32) { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, y, 512, 3); }
    g.strokeStyle = '#2a1a0e'; g.lineWidth = 10; g.strokeRect(8, 8, 496, 240);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#f0d890';
    g.font = 'bold 64px Georgia, serif'; g.fillText('HOLLOW PINES', 256, 100);
    g.font = 'bold 30px Georgia, serif'; g.fillText('CAMPGROUND · EST. 1961', 256, 170);
    g.font = '22px Georgia, serif'; g.fillStyle = '#d8c080'; g.fillText('PLEASE STAY ON THE TRAILS', 256, 215);
    // 1: trail map
    g.fillStyle = '#e8dcc0'; g.fillRect(512, 0, 512, 256);
    g.strokeStyle = '#3a6a3a'; g.lineWidth = 3;
    for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(700 + i * 30, 130, 160 - i * 20, 90 - i * 12, 0.2, 0, 7); g.stroke(); }
    g.strokeStyle = '#b8402a'; g.lineWidth = 5; g.setLineDash([12, 8]); g.beginPath(); g.moveTo(540, 220); g.bezierCurveTo(640, 120, 760, 230, 990, 40); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#b8402a'; g.beginPath(); g.arc(700, 160, 10, 0, 7); g.fill();
    g.fillStyle = '#2a2a2a'; g.font = 'bold 22px Arial'; g.textAlign = 'left'; g.fillText('YOU ARE HERE', 716, 160);
    g.font = 'bold 26px Arial'; g.fillText('TRAIL MAP', 530, 30);
    g.font = '18px Arial'; g.fillText('Lookout 3.2 mi', 860, 70); g.fillText('Lake 1.1 mi', 560, 200);
    // 2: missing poster (left half of the cell) and a lost-dog note (right half)
    g.fillStyle = '#f4f0e4'; g.fillRect(0, 256, 256, 256);
    g.fillStyle = '#1a1a1a'; g.textAlign = 'center'; g.font = 'bold 34px Arial'; g.fillText('HAVE YOU', 128, 290); g.fillText('SEEN HIM?', 128, 326);
    g.fillStyle = '#6a6a6a'; g.fillRect(48, 344, 160, 120);
    g.fillStyle = '#2a2a2a'; g.beginPath(); g.ellipse(128, 384, 22, 26, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(128, 450, 46, 50, 0, Math.PI, 0); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.25)'; { const r = lcg(23); for (let i = 0; i < 40; i++) g.fillRect(48 + r() * 160, 344 + r() * 120, 2, 2); }
    g.fillStyle = '#1a1a1a'; g.font = '16px Arial'; g.fillText('LAST SEEN NEAR THE LAKE', 128, 485);
    g.fillStyle = '#fff8d8'; g.fillRect(268, 268, 232, 232);
    g.fillStyle = '#2a2a2a'; g.font = 'bold 28px Arial'; g.fillText('LOST CAT', 384, 300);
    g.font = '18px Arial'; g.fillText('answers to "Biscuit"', 384, 340); g.fillText('orange, very fluffy', 384, 366); g.fillText('REWARD', 384, 420);
    // 3: bears warning
    g.fillStyle = '#e8c040'; g.fillRect(512, 256, 512, 256);
    g.strokeStyle = '#1a1a1a'; g.lineWidth = 10; g.strokeRect(522, 266, 492, 236);
    g.fillStyle = '#1a1a1a'; g.textAlign = 'center'; g.font = 'bold 52px Arial'; g.fillText('BEAR COUNTRY', 768, 330);
    g.font = 'bold 26px Arial'; g.fillText('DO NOT FEED THE WILDLIFE', 768, 390); g.fillText('QUIET HOURS 10 PM - 6 AM', 768, 440);
  }, { repeat: false });
  T.win = canvasTexture(512, 256, (g, w, h) => {
    // left: warm window with curtains; right: a room lit by the TV
    const gr = g.createRadialGradient(128, 150, 10, 128, 140, 180); gr.addColorStop(0, '#fff0c8'); gr.addColorStop(1, '#c8782a');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#a83a2a'; g.fillRect(0, 0, 60, 256); g.fillRect(196, 0, 60, 256);
    g.fillStyle = 'rgba(0,0,0,0.25)'; for (let x = 0; x < 60; x += 12) { g.fillRect(x, 0, 4, 256); g.fillRect(196 + x, 0, 4, 256); }
    g.fillStyle = '#3a2a1a'; g.fillRect(0, 0, 256, 10); g.fillRect(0, 246, 256, 10); g.fillRect(124, 0, 8, 256);
    const gr2 = g.createRadialGradient(384, 160, 10, 384, 160, 160); gr2.addColorStop(0, '#d8e8ff'); gr2.addColorStop(1, '#1a2a5a');
    g.fillStyle = gr2; g.fillRect(256, 0, 256, 256);
    g.fillStyle = '#0a0e18'; g.beginPath(); g.ellipse(430, 230, 40, 60, 0, Math.PI, 0); g.fill(); g.beginPath(); g.arc(430, 160, 26, 0, 7); g.fill();   // someone watching
    g.fillStyle = '#3a2a1a'; g.fillRect(256, 0, 256, 10); g.fillRect(256, 246, 256, 10); g.fillRect(380, 0, 8, 256);
  }, { repeat: false });
  T.sky = canvasTexture(1024, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#05070e'); gr.addColorStop(0.32, '#0e1626'); gr.addColorStop(0.47, '#1d2738'); gr.addColorStop(1, '#1d2738');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const rnd = lcg(19);
    for (let i = 0; i < 500; i++) { const y = rnd() * h * 0.42; g.fillStyle = `rgba(220,230,255,${(0.2 + rnd() * 0.6) * (1 - y / (h * 0.42))})`; g.fillRect(rnd() * w, y, rnd() < 0.1 ? 2 : 1, 1); }
    const u = ((Math.atan2(MOON_DIR.z, -MOON_DIR.x) / (2 * Math.PI)) + 1) % 1, v = Math.acos(MOON_DIR.y) / Math.PI;
    blob(g, u * w, v * h, 140, 'rgba(150,175,230,0.3)');
    blob(g, u * w, v * h, 40, 'rgba(210,225,255,0.6)');
    g.fillStyle = '#eef2ff'; g.beginPath(); g.arc(u * w, v * h, 10, 0, 7); g.fill();
    g.fillStyle = 'rgba(150,160,190,0.45)'; g.beginPath(); g.arc(u * w - 3, v * h - 2, 3, 0, 7); g.fill(); g.beginPath(); g.arc(u * w + 4, v * h + 3, 2, 0, 7); g.fill();
    // Long wisps illuminated from behind the canopy.
    for (let i = 0; i < 125; i++) {
      const x = rnd() * w, y = h * (0.12 + rnd() * 0.32), rx = 35 + rnd() * 105, ry = 4 + rnd() * 13;
      const rim = i % 3 === 0 ? 'rgba(107,145,192,0.19)' : 'rgba(6,14,30,0.46)';
      for (const px of [x, x < w / 2 ? x + w : x - w]) {
        g.save(); g.translate(px, y); g.scale(1, ry / rx); blob(g, 0, 0, rx, rim); g.restore();
      }
    }
  }, { repeat: false });
  T.mist = canvasTexture(256, 256, (g, w, h) => {
    const rnd = lcg(23);
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const x = rnd() * w, y = rnd() * h, r = 20 + rnd() * 50, a = 0.15 + rnd() * 0.25;
      for (const [dx, dy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) blob(g, x + dx, y + dy, r, `rgba(255,255,255,${a})`);
    }
  });
  // flame: one shape standing on the logs (it never moves on its card); flameLick: tongues of
  // light that rise through it (the alpha map scrolls upwards, it tiles vertically)
  T.flame = canvasTexture(128, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const gr = g.createRadialGradient(w / 2, h * 0.84, 4, w / 2, h * 0.6, h * 0.6);
    gr.addColorStop(0, 'rgba(255,240,180,1)'); gr.addColorStop(0.35, 'rgba(255,150,40,0.85)'); gr.addColorStop(0.7, 'rgba(200,50,10,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.beginPath(); g.moveTo(20, h);
    g.bezierCurveTo(8, 220, 37, 178, 14, 109);
    g.quadraticCurveTo(46, 144, 43, 175);
    g.bezierCurveTo(74, 112, 26, 115, 77, 12);
    g.bezierCurveTo(53, 91, 103, 95, 84, 162);
    g.quadraticCurveTo(110, 142, 106, 85);
    g.bezierCurveTo(132, 160, 94, 210, 110, h);
    g.fill();
  }, { repeat: false });
  T.flameLick = canvasTexture(64, 256, (g, w, h) => {
    const rnd = lcg(4242);
    g.fillStyle = 'rgb(120,120,120)'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      const x = rnd() * w, y = rnd() * h, rx = 5 + rnd() * 9, ry = 18 + rnd() * 34, a = 0.35 + rnd() * 0.5;
      for (const dy of [-h, 0, h]) for (const dx of [-w, 0, w]) {   // drawn across the edges: it tiles
        g.fillStyle = `rgba(255,255,255,${a})`;
        g.beginPath(); g.ellipse(x + dx, y + dy, rx, ry, 0, 0, Math.PI * 2); g.fill();
      }
    }
  }, { srgb: false });
  T.dot = canvasTexture(64, 64, (g, w, h) => { blob(g, w / 2, h / 2, w / 2, 'rgba(255,255,255,1)'); }, { repeat: false });
  T.puff = canvasTexture(64, 64, (g, w, h) => { blob(g, w / 2, h / 2, w / 2, 'rgba(255,255,255,0.8)'); }, { repeat: false });
  return T;
}
