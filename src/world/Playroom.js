// PLAYROOM: two siblings' bedroom seen from the floor: you are toy-sized (about 1:12).
// ALPHA starts under the blue bed by the north wall, BRAVO under the pink bed by the south wall.
// Between the beds: a block castle on a round rug inside a wooden train track. Along the sides:
// each kid's toy chest with a staircase of books up to its lid, dominoes, alphabet blocks, a
// ball, a stacking-ring tower, a dump truck and a crayon box. The sun comes in through the window.
//
// Like the yard, the room is point-symmetric: every piece of one half is the other half's piece
// turned 180 degrees about the centre (text stays readable). Each piece is described once (in
// north-half coordinates) and the same call yields its collision box and its look (Kit below).
import * as THREE from 'three';
import { Occluders } from './Occluders.js';
import { boxAt, setColor, worldUV, canvasTexture, lcg } from './ViewKit.js';
import { Kit, lighten, at, cyl, colored } from './MapKit.js';
import { bakeLight, bakedMaterial } from './BakedLight.js';

const HX = 30, HZ = 20, ROOM_H = 30;
const TEAM = [0x2f9be0, 0xf0559a];                 // ALPHA blue, BRAVO pink
const SUN_DIR = new THREE.Vector3(0.8, 0.58, 0.05).normalize();
const WIN = { z0: -7, z1: 7, y0: 10.8, y1: 25.2 }; // the window in the east wall
const WHITE = 0xf5f0e6, WOOD = 0xe8c995, RED = 0xd8453a, BLUE = 0x3d7fd6, YEL = 0xf2c230, GRN = 0x4caf63, ORA = 0xf08a2c, PUR = 0x8a5bd0;

// ------------------------------------------------------------------ pieces (see MapKit: Kit)
// Blender models (assets/models/playroom.glb): role -> [bucket, colour, uv tile]
const trainRoles = (K) => ({ red: ['wood', RED], team: ['wood', TEAM[K.team]], yellow: ['wood', YEL], green: ['wood', GRN], black: ['wood', 0x2b2b2b],
  glass: ['plastic', 0x1d2a38], metal: ['paint', 0xb8b8b8], tire: ['plastic', 0x2b2b2b], hub: ['plastic', RED] });
const TRUCK = { yellow: ['plastic', YEL], red: ['plastic', RED], grey: ['plastic', 0x5a5f66], glass: ['plastic', 0x22384e], light: ['glow', 0xfff4d0], tire: ['plastic', 0x262626], hub: ['plastic', YEL] };
const plushRoles = (K) => { const bear = K.team === 0; return { fur: ['fabric', bear ? 0xa8743f : 0xf1e4d6], inner: ['fabric', bear ? 0xd9b48a : 0xf6c4d2], eye: ['plastic', 0x161616],
  ribbon: ['fabric', TEAM[K.team]], stitch: ['fabric', 0x4a2a1a] }; };
const CRAYONS = { box: ['paint', 0x3f9a4c], band: ['paint', YEL], ...Object.fromEntries([RED, BLUE, YEL, GRN, PUR, ORA].flatMap((c, i) => [[`wax${i}`, ['plastic', c]], [`paper${i}`, ['paint', lighten(c, 0.25)]]])) };
// a ball of radius R resting on the floor at (x, z), as octagon slices hugging its surface
function ballDiscs(K, x, z, R, edges, kind = 'can') {
  for (let i = 0; i < edges.length - 1; i++) {
    const y0 = edges[i], y1 = edges[i + 1], ym = (y0 + y1) / 2;
    K.disc(x, z, Math.sqrt(Math.max(0, R * R - (ym - R) ** 2)) * 1.02, y1 - y0, kind, y0);
  }
}

function bed(K) {
  const tc = TEAM[K.team];
  for (const [x0, z0] of [[-10, 9.5], [8.8, 9.5], [-10, 18.8], [8.8, 18.8]]) K.box([x0, 0, z0], [x0 + 1.2, 3.0, z0 + 1.2], 'paint', WHITE, { kind: 'tall', seg: 0.6 });
  K.solid([-10, 3.0, 9.5], [10, 6.0, 20], 'roof');                 // frame, slats and mattress
  K.solid([-10.5, 3.0, 9.5], [-10, 11, 20], 'roof');                // headboard
  K.solid([10, 3.0, 9.5], [10.4, 7.0, 20], 'roof');                 // footboard
  K.solid([-8.8, 1.1, 9.15], [-2.6, 4.2, 9.39], 'tall');            // bed curtain: feet show below it
  K.solid([2.6, 1.1, 9.15], [8.8, 4.2, 9.39], 'tall');
  K.solid([-8.2, 0, 18.0], [-5.0, 0.55, 19.6]);                     // a lost sock
  K.solid([6.4, 0, 17.8], [7.6, 1.2, 19.0]);                        // a lost block
  const rnd = lcg(7 + K.team), dust = [];
  for (let i = 0; i < 9; i++) {   // dust bunnies under the bed (flattened balls)
    const r = 0.18 + rnd() * 0.3, x = -9 + rnd() * 18, z = 17.2 + rnd() * 2.2;   // behind the spawns
    dust.push([x, z, r]);
    K.disc(x, z, r * 0.92, r * 0.5, 'low', 0.0);
    if (r > 0.3) K.disc(x, z, r * 0.6, r * 0.32, 'low', r * 0.5);
  }
  if (!K.view) return;
  K.geo('letters', letterBox([6.4, 0, 17.8], [7.6, 1.2, 19.0], [25, 24, 23]));
  K.box([-10, 3.0, 9.5], [10, 4.2, 9.9], 'paint', WHITE, { solid: false });                // side rail
  for (let x = -9.5; x < 9.4; x += 1.45) K.box([x, 3.0, 9.9], [x + 0.95, 3.3, 19.8], 'wood', 0xd9b27a, { solid: false, seg: 2.5 });
  K.box([-9.8, 3.3, 9.9], [9.8, 3.45, 19.8], 'fabric', 0xc9d0d8, { solid: false, seg: 2.5 });
  K.box([-9.8, 3.45, 9.95], [9.8, 5.3, 19.85], 'fabric', 0xf3f0ea, { solid: false, seg: 1.5 });
  K.box([-9.85, 5.3, 9.75], [4.8, 5.85, 19.9], 'fabric', lighten(tc, 0.35), { solid: false, seg: 1.5 });
  K.geo('fabric', colored(at(cyl(0.6, 10.2, 18).rotateX(Math.PI / 2), 5.4, 5.85, 14.85), tc));
  K.geo('fabric', colored(at(new THREE.SphereGeometry(1, 24, 12).scale(1.8, 0.55, 3.4), -7.4, 5.85, 14.8), 0xfbfaf6));
  plush(K, -3.4, 5.85, 15.2);
  // headboard with a round top and the team letter; footboard with a rail
  K.box([-10.5, 3.0, 9.5], [-10, 11, 20], 'paint', WHITE, { solid: false });
  K.geo('paint', colored(at(new THREE.CylinderGeometry(5.25, 5.25, 0.5, 40, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), -10.25, 11, 14.75), WHITE));
  K.geo('letters', letterQuad(K.team, [-10.52, 9.2, 14.75], [-1, 0, 0], 4.2));
  K.geo('paint', colored(at(new THREE.SphereGeometry(1.4, 20, 10).scale(0.3, 1, 1), -10.25, 13.2, 14.75), tc));
  K.box([10, 3.0, 9.5], [10.4, 7.0, 20], 'paint', WHITE, { solid: false });
  K.geo('paint', colored(at(cyl(0.32, 10.6, 14).rotateX(Math.PI / 2), 10.2, 7.0, 14.75), tc));
  // Pleated curtains with a stitched hem and star appliqués on the inside.
  const curtainCol = (c, x, y) => {
    const stripe = Math.cos((x + 20) * Math.PI / 0.62);
    c.set(y < 1.45 ? WHITE : tc).lerp(new THREE.Color(WHITE), (1 + stripe) * 0.22);
    c.multiplyScalar(0.9 + 0.1 * Math.sin(x * 2.4));
  };
  K.geo('fabric', drape(-8.8, -2.6, 9.27, 1.1, 4.2, 0.12, curtainCol));
  K.geo('fabric', drape(2.6, 8.8, 9.27, 1.1, 4.2, 0.12, curtainCol));
  for (const sign of [-1, 1]) for (let i = 0; i < 5; i++) {
    const x = sign * (3.17 + i * 1.27), z = 9.4 + 0.09 * Math.sin(x * 2.4);
    K.geo('fabric', colored(starShape(0.26, 0.135).rotateZ(x).translate(x, 2.13, z), i % 2 ? WHITE : 0xffdb74));
  }
  // A string of tiny warm bulbs along the inside of the rail, above eye level.
  const lights = [];
  for (let i = 0; i <= 36; i++) {
    const x = (i - 18) * 0.51, y = 3.08 - 0.32 * Math.sin(i * Math.PI / 12) ** 2;
    lights.push(new THREE.Vector3(x, y, 10.02));
    if (i % 2 === 1) K.geo('glow', colored(at(new THREE.SphereGeometry(0.075, 8, 6), x, y - 0.07, 10.02), i % 4 === 1 ? 0xffd883 : 0xfff6d8));
  }
  K.geo('wood', colored(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lights), 48, 0.013, 4), 0x794c2f));
  // night light on the wall under the bed
  K.box([-0.7, 1.6, 19.94], [0.7, 3.0, 20], 'paint', WHITE, { solid: false });
  K.geo('glow', colored(at(starShape(0.55, 0.25).rotateY(Math.PI), 0, 2.3, 19.92), lighten(tc, 0.2)));
  // sock and dust under the bed
  K.geo('fabric', colored(boxAt([-8.2, 0, 18.0], [-5.0, 0.55, 19.6], 0.2), (c, x) => c.set(Math.floor((x + 8.2) / 0.4) % 2 ? tc : WHITE)));
  for (const [x, z, r] of dust) K.geo('fabric', colored(at(new THREE.IcosahedronGeometry(r, 1).scale(1, 0.6, 1), x, r * 0.5, z), 0xb9b4ac));
  // a child's drawing taped to the wall above the bed
  K.geo('art', artQuad(K.team, -1, 12.5, 19.96, 8, 6));
  for (const [x, y] of [[-5, 15.5], [3, 15.5], [-5, 9.5], [3, 9.5]]) K.box([x - 0.45, y - 0.15, 19.9], [x + 0.45, y + 0.15, 19.95], 'paint', 0xefe6c4, { solid: false });
  // power outlet
  K.box([15.5, 3.0, 19.95], [16.5, 4.3, 20], 'paint', WHITE, { solid: false });
  for (const dx of [-0.2, 0.2]) K.box([16 + dx - 0.05, 3.45, 19.93], [16 + dx + 0.05, 3.85, 19.95], 'plastic', 0x2a2a2a, { solid: false });
}

// a soft toy sitting on the bed: a bear for ALPHA, a bunny for BRAVO
function plush(K, x, y, z) {
  if (K.model(K.team === 0 ? 'play_bear' : 'play_bunny', x, y, z, plushRoles(K))) return;
  const bear = K.team === 0;
  const fur = bear ? 0xa8743f : 0xf1e4d6, inner = bear ? 0xd9b48a : 0xf6c4d2;
  const sph = (r, sx, sy, sz, px, py, pz, col) => K.geo('fabric', colored(at(new THREE.SphereGeometry(r, 18, 12).scale(sx, sy, sz), x + px, y + py, z + pz), col));
  sph(1.1, 1, 1.1, 0.9, 0, 1.1, 0, fur);
  sph(0.55, 1, 1, 0.6, 0, 1.0, -0.75, inner);
  sph(0.85, 1, 1, 1, 0, 2.55, 0, fur);
  sph(0.34, 1, 0.8, 0.8, 0, 2.38, -0.75, inner);
  for (const sx of [-1, 1]) {
    if (bear) sph(0.34, 1, 1, 0.6, sx * 0.62, 3.2, 0, fur);
    else sph(0.26, 1, 3.2, 0.55, sx * 0.34, 3.95, 0.1, fur);
    sph(0.36, 1, 1.5, 1, sx * 1.05, 1.25, -0.25, fur);
    sph(0.42, 1, 0.8, 1.4, sx * 0.55, 0.3, -0.6, fur);
    K.geo('plastic', colored(at(new THREE.SphereGeometry(0.11, 10, 8), x + sx * 0.3, y + 2.72, z - 0.76), 0x161616));
  }
  K.geo('plastic', colored(at(new THREE.SphereGeometry(0.12, 10, 8), x, y + 2.5, z - 1.08), 0x2b1a12));
}

function castle(K) {
  const tops = [RED, BLUE];
  for (const [cx, k] of [[5.8, 0], [-5.8, 1]]) {
    K.solid([cx - 1.1, 0, 2.2], [cx + 1.1, 4.4, 4.4], 'tall');
    if (!K.view) continue;
    K.box([cx - 1.1, 0, 2.2], [cx + 1.1, 2.2, 4.4], 'wood', WOOD, { solid: false });
    K.box([cx - 1.1, 2.2, 2.2], [cx + 1.1, 4.0, 4.4], 'wood', tops[k], { solid: false });
    K.geo('wood', colored(at(cyl(1.0, 0.4, 24), cx, 4.2, 3.3), YEL));
    K.geo('plastic', colored(at(new THREE.ConeGeometry(1.35, 2.3, 24), cx, 5.55, 3.3), tops[1 - k]));
  }
  // north wall with the gate (lintel above jump height), low east wall, a block inside
  const wall = [[-4.7, -1.9], [1.9, 4.7]];
  for (const [x0, x1] of wall) K.solid([x0, 0, 2.95], [x1, 2.2, 3.65], 'tall');
  K.solid([-1.9, 0, 2.95], [-1.4, 2.9, 3.65], 'tall');
  K.solid([1.4, 0, 2.95], [1.9, 2.9, 3.65], 'tall');
  K.solid([-1.9, 2.9, 2.95], [1.9, 3.5, 3.65], 'roof');
  for (const [x0, x1] of wall) for (let x = x0 + 0.2; x + 0.55 <= x1 + 0.01; x += 1.05) K.solid([x, 2.2, 3.0], [x + 0.55, 2.75, 3.6], 'tall');   // merlons on the wall
  K.solid([6.2, 0, -2.2], [6.9, 1.2, 2.2], 'medium');
  K.solid([-3.6, 0, 0.9], [-2.4, 1.2, 2.1], 'medium');
  if (!K.view) return;
  const cyc = [WOOD, YEL, WOOD, GRN, WOOD, RED];
  let n = K.team * 3;
  for (const [x0, x1] of wall) {
    const L = x1 - x0;
    for (const [y0, y1, cuts] of [[0, 1.1, [0, 0.5, 1]], [1.1, 2.2, [0, 0.25, 0.75, 1]]]) {
      for (let i = 0; i < cuts.length - 1; i++) K.box([x0 + cuts[i] * L, y0, 2.95], [x0 + cuts[i + 1] * L, y1, 3.65], 'wood', cyc[n++ % cyc.length], { solid: false });
    }
    for (let x = x0 + 0.2; x + 0.55 <= x1 + 0.01; x += 1.05) K.box([x, 2.2, 3.0], [x + 0.55, 2.75, 3.6], 'wood', WOOD, { solid: false });
  }
  K.box([-1.9, 0, 2.95], [-1.4, 2.9, 3.65], 'wood', BLUE, { solid: false });
  K.box([1.4, 0, 2.95], [1.9, 2.9, 3.65], 'wood', BLUE, { solid: false });
  K.box([-1.9, 2.9, 2.95], [1.9, 3.5, 3.65], 'wood', WOOD, { solid: false });
  K.geo('wood', colored(at(new THREE.CylinderGeometry(1, 1, 0.7, 3).rotateX(-Math.PI / 2).scale(3.8 / 1.732, 0.9 / 1.5, 1), 0, 3.8, 3.3), RED));
  for (const [z0, z1, col] of [[-2.2, -0.75, GRN], [-0.75, 0.75, WOOD], [0.75, 2.2, YEL]]) K.box([6.2, 0, z0], [6.9, 1.2, z1], 'wood', col, { solid: false });
  K.geo('letters', letterBox([-3.6, 0, 0.9], [-2.4, 1.2, 2.1], [K.team ? 30 : 26, K.team ? 31 : 27, 28]));
}

function keep(K) {
  K.disc(0, 0, 1.1, 3.2);                                                    // the tower, then its cone roof
  for (const [y0, y1, r] of [[3.2, 3.9, 1.15], [3.9, 4.6, 0.75], [4.6, 5.2, 0.36]]) K.disc(0, 0, r, y1 - y0, 'can', y0);
  if (!K.view) return;
  K.geo('wood', colored(at(cyl(1.1, 3.2, 28), 0, 1.6, 0), (c, x, y) => c.set(y < 1.1 ? WOOD : y < 2.2 ? YEL : WOOD)));
  K.geo('plastic', colored(at(new THREE.ConeGeometry(1.45, 2.2, 28), 0, 4.3, 0), GRN));
  K.geo('paint', colored(at(cyl(0.05, 2.2, 6), 0, 6.2, 0), 0x8a8a8a));
  K.geo('fabric', colored(at(new THREE.BoxGeometry(1.1, 0.6, 0.04), 0.55, 6.95, 0), RED));
}

// toy train on the north straight of the track: engine, open wagon with blocks, tank wagon
function train(K) {
  const tc = TEAM[K.team];
  // engine: chassis, boiler (an octagon along x), cab with its roof, chimney
  const tube = (x0, x1, y, z, r, kind) => { for (const [a, b] of [[0.92, 0.38], [0.38, 0.92], [0.7, 0.7]]) K.solid([x0, y - a * r, z - b * r], [x1, y + a * r, z + b * r], kind); };
  const wheels = (xs, r) => { for (const x of xs) for (const z of [5.95, 7.25]) K.solid([x - r * 0.8, 0, z - 0.1], [x + r * 0.8, r * 1.8, z + 0.1], 'low'); };
  K.solid([1.4, 0.3, 6.05], [4.6, 0.75, 7.15], 'low');
  wheels([1.9, 2.8, 4.0], 0.38);
  tube(1.4, 3.4, 1.3, 6.6, 0.55, 'medium');
  K.solid([3.4, 0.75, 6], [4.6, 2.15, 7.2], 'tall');
  K.solid([3.3, 2.15, 5.9], [4.7, 2.35, 7.3], 'tall');
  K.solid([1.62, 1.75, 6.38], [2.08, 2.52, 6.82], 'tall');
  // open wagon: chassis, tub, the two letter blocks in it
  K.solid([-1.7, 0.3, 6.05], [1.1, 0.75, 7.15], 'low');
  wheels([-1.2, 0.6], 0.33);
  K.solid([-1.6, 0.75, 6.05], [1.0, 1.35, 7.15], 'medium');
  K.solid([-1.3, 1.35, 6.3], [-0.7, 1.95, 6.9], 'medium');
  K.solid([0.0, 1.35, 6.25], [0.6, 1.95, 6.85], 'medium');
  // tank wagon: chassis, tank (an octagon along x), dome
  K.solid([-4.8, 0.3, 6.05], [-2.0, 0.75, 7.15], 'low');
  wheels([-4.3, -2.5], 0.33);
  tube(-4.7, -2.1, 1.35, 6.6, 0.58, 'medium');
  K.solid([-3.66, 1.8, 6.34], [-3.14, 2.17, 6.86], 'medium');
  if (!K.view) return;
  if (K.model('play_train_w', 0, 0, 0, trainRoles(K))) {
    K.geo('letters', letterBox([-1.3, 1.35, 6.3], [-0.7, 1.95, 6.9], [K.team ? 1 : 0, 2, 3]));
    K.geo('letters', letterBox([0.0, 1.35, 6.25], [0.6, 1.95, 6.85], [4, 5, 6]));
    return;
  }
  const wheel = (x, z, r = 0.38) => {
    K.geo('plastic', colored(at(cyl(r, 0.2, 18).rotateX(Math.PI / 2), x, r, z), 0x2b2b2b));
    K.geo('plastic', colored(at(cyl(r * 0.45, 0.22, 12).rotateX(Math.PI / 2), x, r, z), RED));
  };
  K.box([1.4, 0.3, 6.05], [4.6, 0.75, 7.15], 'wood', RED, { solid: false });
  K.geo('wood', colored(at(cyl(0.55, 2.1, 22).rotateZ(Math.PI / 2), 2.45, 1.3, 6.6), tc));
  K.box([3.4, 0.75, 6], [4.6, 2.15, 7.2], 'wood', tc, { solid: false });
  K.box([3.3, 2.15, 5.9], [4.7, 2.35, 7.3], 'wood', RED, { solid: false });
  K.box([3.55, 1.45, 5.98], [4.45, 1.95, 6.02], 'plastic', 0x1d2a38, { solid: false });
  K.box([3.55, 1.45, 7.18], [4.45, 1.95, 7.22], 'plastic', 0x1d2a38, { solid: false });
  K.geo('wood', colored(at(new THREE.CylinderGeometry(0.3, 0.2, 0.75, 14), 1.85, 2.15, 6.6), 0x2b2b2b));
  K.geo('wood', colored(at(cyl(0.3, 0.3, 14).rotateZ(Math.PI / 2), 1.25, 0.95, 6.6), YEL));
  for (const x of [1.9, 2.8, 4.0]) for (const z of [5.95, 7.25]) wheel(x, z);
  // open wagon with blocks
  K.box([-1.7, 0.3, 6.05], [1.1, 0.75, 7.15], 'wood', RED, { solid: false });
  K.box([-1.6, 0.75, 6.05], [1.0, 1.35, 7.15], 'wood', YEL, { solid: false });
  K.geo('letters', letterBox([-1.3, 1.35, 6.3], [-0.7, 1.95, 6.9], [K.team ? 1 : 0, 2, 3]));
  K.geo('letters', letterBox([0.0, 1.35, 6.25], [0.6, 1.95, 6.85], [4, 5, 6]));
  for (const x of [-1.2, 0.6]) for (const z of [5.95, 7.25]) wheel(x, z, 0.33);
  // tank wagon
  K.box([-4.8, 0.3, 6.05], [-2.0, 0.75, 7.15], 'wood', RED, { solid: false });
  K.geo('wood', colored(at(cyl(0.6, 2.6, 22).rotateZ(Math.PI / 2), -3.4, 1.35, 6.6), GRN));
  K.geo('wood', colored(at(cyl(0.28, 0.35, 14), -3.4, 2.0, 6.6), YEL));
  for (const x of [-4.3, -2.5]) for (const z of [5.95, 7.25]) wheel(x, z, 0.33);
  for (const x of [-2.0, 1.1]) K.box([x - 0.15, 0.45, 6.5], [x + 0.35, 0.6, 6.7], 'wood', 0x2b2b2b, { solid: false });
}

// toy chest against the north wall, with a staircase of books up to its lid
function chest(K) {
  const tc = TEAM[K.team];
  K.solid([18, 0, 15.2], [26, 4.4, 20], 'tall');
  const steps = [[7.4, 10.0, 1.1], [10.0, 12.6, 2.2], [12.6, 15.2, 3.3]];
  for (const [z0, z1, h] of steps) K.solid([20.4, 0, z0], [23.6, h, z1]);
  if (!K.view) return;
  K.box([18, 0.25, 15.2], [26, 3.9, 19.75], 'paint', tc, { solid: false, seg: 0.8 });
  K.box([17.85, 3.9, 15.05], [26.15, 4.4, 19.75], 'paint', WHITE, { solid: false, seg: 0.8 });
  for (const x of [18.4, 25.6]) K.box([x - 0.35, 0, 15.4], [x + 0.35, 0.25, 15.9], 'paint', WHITE, { solid: false });
  K.box([17.95, 1.7, 15.15], [26.05, 2.0, 19.75], 'paint', lighten(tc, 0.5), { solid: false });
  K.geo('letters', letterQuad(K.team, [19.3, 2.6, 15.18], [0, 0, -1], 1.7));
  for (const [x, y] of [[24.6, 1.0], [25.2, 3.1], [19.0, 0.9]]) K.geo('glow', colored(at(starShape(0.32, 0.14).rotateY(Math.PI), x, y, 15.17), YEL));
  // books: covers, spine and pages; each stack's top book lies flush with the step
  const rnd = lcg(40 + K.team);
  const covers = [0xb83a3a, 0x2f5fa8, 0x3d8f5a, 0xe0a030, 0x6b4aa0, 0x2a2a2a, 0xd8d0c0, 0x1f7f8f];
  for (const [z0, z1, h] of steps) {
    let y = 0;
    const n = Math.round(h / 0.37);
    for (let i = 0; i < n; i++) {
      const t = i === n - 1 ? h - y : 0.33 + rnd() * 0.08;
      const ox = i === n - 1 ? 0 : (rnd() - 0.5) * 0.3, oz = i === n - 1 ? 0 : (rnd() - 0.5) * 0.3;
      const x0 = 20.4 + ox + 0.05, x1 = 23.6 + ox - 0.05, a = z0 + oz + 0.05, b = z1 + oz - 0.05;
      const col = covers[Math.floor(rnd() * covers.length)], spineLeft = rnd() > 0.5;
      K.box([x0, y, a], [x1, y + 0.045, b], 'paint', col, { solid: false });
      K.box([x0, y + t - 0.045, a], [x1, y + t, b], 'paint', col, { solid: false });
      K.box(spineLeft ? [x0, y, a] : [x1 - 0.06, y, a], spineLeft ? [x0 + 0.06, y + t, b] : [x1, y + t, b], 'paint', col, { solid: false });
      K.box([spineLeft ? x0 + 0.06 : x0 + 0.08, y + 0.045, a + 0.08], [spineLeft ? x1 - 0.08 : x1 - 0.06, y + t - 0.045, b - 0.08], 'paint', 0xf1ead8, { solid: false });
      y += t;
    }
  }
}

function sideToys(K) {
  // stacking rings
  for (const [y0, y1, r] of [[0, 0.3, 1.38], [0.3, 1.06, 1.22], [1.06, 1.74, 1.06], [1.74, 2.34, 0.92], [2.34, 2.88, 0.78], [2.88, 3.36, 0.65], [3.36, 4.15, 0.36]]) K.disc(14.2, 13.4, r, y1 - y0, 'can', y0);
  // beach ball (radius 1.4): stacked octagons inside the sphere
  ballDiscs(K, 24.5, 1.8, 1.4, [0.02, 0.08, 0.17, 0.3, 0.5, 0.8, 1.15, 1.65, 2.0, 2.3, 2.5, 2.63, 2.72, 2.78]);
  // dominoes (one has fallen)
  const doms = [-1.6, -3.2, -4.8, -6.4, -8.0];
  for (const z of doms) K.solid([20.02, 0, z - 0.16], [20.98, 1.9, z + 0.16], 'medium');
  K.solid([20.02, 0, -11.6], [20.98, 0.32, -9.7], 'low');
  // alphabet blocks
  K.solid([14, 0, -12], [15.2, 2.4, -10.8], 'tall');
  K.solid([15.8, 0, -13.4], [17.0, 1.2, -12.2], 'medium');
  K.solid([12.4, 0, -14.8], [13.6, 1.2, -13.6], 'medium');
  // dump truck
  for (const x of [-26.7, -23.7]) for (const z of [11.05, 13.15]) K.solid([x - 0.45, 0, z - 0.16], [x + 0.45, 0.95, z + 0.16], 'low');   // wheels
  K.solid([-27.4, 0.45, 11.3], [-22.8, 0.85, 12.9], 'low');                 // chassis, cab, the open bed
  K.solid([-27.4, 0.85, 11.2], [-25.8, 2.1, 13.0], 'tall');
  K.solid([-25.8, 0.85, 11.2], [-22.8, 1.0, 13.0], 'medium');
  for (const [a, b] of [[[-25.8, 1.0, 11.2], [-22.8, 1.7, 11.32]], [[-25.8, 1.0, 12.88], [-22.8, 1.7, 13.0]], [[-22.92, 1.0, 11.32], [-22.8, 1.7, 12.88]], [[-25.8, 1.0, 11.32], [-25.68, 2.0, 12.88]]]) K.solid(a, b, 'medium');
  // crayon box and a crayon on the floor
  K.solid([27.6, 0, -9.2], [29.0, 1.5, -8.0], 'medium');
  for (let i = 0; i < 6; i++) {   // the crayons standing up out of it
    const x = 27.85 + (i % 3) * 0.45, z = -8.9 + Math.floor(i / 3) * 0.6, h = 1.9 + ((i * 7) % 5) * 0.12;
    K.solid([x - 0.13, 1.5, z - 0.13], [x + 0.13, h - 0.08, z + 0.13], 'medium');
  }
  K.solid([28.24, 0, -11.6], [28.56, 0.32, -10.0], 'low');
  if (!K.view) return;
  // rings
  K.geo('plastic', colored(at(cyl(1.4, 0.3, 32), 14.2, 0.15, 13.4), WHITE));
  K.geo('plastic', colored(at(cyl(0.22, 3.2, 12), 14.2, 1.9, 13.4), 0xf4efe8));
  let y = 0.3;
  for (const [R, tube, col] of [[0.95, 0.38, RED], [0.82, 0.34, ORA], [0.7, 0.3, YEL], [0.58, 0.27, GRN], [0.47, 0.24, BLUE]]) {
    y += tube;
    K.geo('plastic', colored(at(new THREE.TorusGeometry(R, tube, 14, 32).rotateX(Math.PI / 2), 14.2, y, 13.4), col));
    y += tube;
  }
  K.geo('plastic', colored(at(new THREE.SphereGeometry(0.42, 20, 14), 14.2, y + 0.4, 13.4), PUR));
  // ball: six coloured gores and white caps
  const gores = [RED, WHITE, BLUE, WHITE, YEL, WHITE];
  for (let i = 0; i < 6; i++) K.geo('plastic', colored(at(new THREE.SphereGeometry(1.4, 8, 18, i * Math.PI / 3, Math.PI / 3), 24.5, 1.4, 1.8), gores[i]));
  for (const t0 of [0, Math.PI - 0.38]) K.geo('plastic', colored(at(new THREE.SphereGeometry(1.41, 24, 3, 0, Math.PI * 2, t0, 0.38), 24.5, 1.4, 1.8), WHITE));
  // dominoes
  doms.forEach((z, i) => K.geo('domino', dominoBox([20.02, 0, z - 0.16], [20.98, 1.9, z + 0.16], (i + K.team * 2) % 6)));
  K.geo('domino', dominoBox([20.02, 0, -11.6], [20.98, 0.32, -9.7], 5 - K.team, true));
  // blocks
  const L0 = K.team ? 8 : 0;
  K.geo('letters', letterBox([14, 0, -12], [15.2, 1.2, -10.8], [L0, L0 + 1, L0 + 2]));
  K.geo('letters', letterBox([14, 1.2, -12], [15.2, 2.4, -10.8], [L0 + 1, L0 + 3, 26 + K.team]));
  K.geo('letters', letterBox([15.8, 0, -13.4], [17.0, 1.2, -12.2], [L0 + 2, L0 + 4, L0 + 5]));
  K.geo('letters', letterBox([12.4, 0, -14.8], [13.6, 1.2, -13.6], [L0 + 3, L0 + 6, L0 + 7]));
  const truckModel = K.model('play_truck_w', 0, 0, 0, TRUCK);
  if (!truckModel) truckFallback(K);
  const crayonModel = K.model('play_crayons_w', 0, 0, 0, CRAYONS);
  if (!crayonModel) crayonFallback(K);
}

function truckFallback(K) {
  K.box([-27.4, 0.45, 11.3], [-22.8, 0.85, 12.9], 'plastic', 0x5a5f66, { solid: false });
  K.box([-27.4, 0.85, 11.2], [-25.8, 2.1, 13.0], 'plastic', YEL, { solid: false });
  K.box([-27.45, 1.4, 11.35], [-27.38, 1.95, 12.85], 'plastic', 0x22384e, { solid: false });
  for (const z of [11.17, 12.97]) K.box([-27.2, 1.4, z], [-26.1, 1.95, z + 0.06], 'plastic', 0x22384e, { solid: false });
  K.box([-25.7, 0.85, 11.2], [-22.8, 1.0, 13.0], 'plastic', RED, { solid: false });
  K.box([-25.7, 1.0, 11.2], [-22.8, 1.7, 11.32], 'plastic', RED, { solid: false });
  K.box([-25.7, 1.0, 12.88], [-22.8, 1.7, 13.0], 'plastic', RED, { solid: false });
  K.box([-22.92, 1.0, 11.2], [-22.8, 1.7, 13.0], 'plastic', RED, { solid: false });
  K.box([-25.8, 1.0, 11.2], [-25.68, 2.0, 13.0], 'plastic', RED, { solid: false });
  for (const x of [-26.7, -23.7]) for (const z of [11.05, 13.15]) {
    K.geo('plastic', colored(at(cyl(0.5, 0.32, 20).rotateX(Math.PI / 2), x, 0.5, z), 0x262626));
    K.geo('plastic', colored(at(cyl(0.22, 0.34, 12).rotateX(Math.PI / 2), x, 0.5, z), YEL));
  }
}

function crayonFallback(K) {
  K.box([27.6, 0, -9.2], [29.0, 1.5, -8.0], 'paint', 0x3f9a4c, { solid: false });
  K.box([27.58, 0.9, -9.22], [29.02, 1.2, -7.98], 'paint', YEL, { solid: false });
  const crayons = [RED, BLUE, YEL, GRN, PUR, ORA];
  crayons.forEach((col, i) => {
    const x = 27.85 + (i % 3) * 0.45, z = -8.9 + Math.floor(i / 3) * 0.6, h = 1.9 + ((i * 7) % 5) * 0.12;
    K.geo('plastic', colored(at(cyl(0.16, h - 0.3, 12), x, (h - 0.3) / 2, z), col));
    K.geo('plastic', colored(at(new THREE.ConeGeometry(0.16, 0.3, 12), x, h - 0.15, z), col));
  });
  K.geo('plastic', colored(at(cyl(0.16, 1.3, 12).rotateX(Math.PI / 2), 28.4, 0.16, -10.65), BLUE));
  K.geo('plastic', colored(at(new THREE.ConeGeometry(0.16, 0.3, 12).rotateX(-Math.PI / 2), 28.4, 0.16, -11.45), BLUE));
}

// the easter egg: an open paint box with a wet brush, by the toy chest in the north-east corner
function paintSet(K) {
  K.solid([26.6, 0, 16.6], [29.6, 0.24, 17.8], 'low');
  K.solid([26.6, 0, 17.8], [29.6, 1.4, 17.95], 'medium');
  if (!K.view) return;
  K.box([26.6, 0, 16.6], [29.6, 0.24, 17.8], 'plastic', 0x2a2d33, { solid: false });
  K.box([26.6, 0.24, 17.8], [29.6, 1.4, 17.95], 'plastic', 0x2a2d33, { solid: false });
  K.box([26.7, 0.3, 17.78], [29.5, 1.32, 17.8], 'paint', WHITE, { solid: false });
  const pans = [0xd62828, 0xf77f00, 0xfcbf49, 0x2a9d8f, 0x1d4ed8, 0x7b2cbf, 0x6a994e, 0x8d5524, 0x111111, 0xf8f9fa, 0xe63995, 0x48cae4];
  pans.forEach((col, i) => {
    const x = 26.85 + (i % 6) * 0.47, z = 16.95 + Math.floor(i / 6) * 0.5;
    if (K.model('detail_pan', x + 0.19, 0.24, z, {
      rim: ['plastic', 0x858691], pigment: ['plastic', col],
    })) return;
    K.box([x, 0.24, z - 0.18], [x + 0.38, 0.27, z + 0.18], 'plastic', col, { solid: false });
  });
  // brush on the floor, its tip dipped in blue, and what dripped from it
  K.geo('wood', colored(at(cyl(0.07, 2.0, 10).rotateZ(Math.PI / 2).rotateY(0.5), 26.4, 0.07, 15.6), RED));
  K.geo('paint', colored(at(cyl(0.085, 0.35, 10).rotateZ(Math.PI / 2).rotateY(0.5), 25.4, 0.085, 16.15), 0xc0c4c8));
  K.geo('plastic', colored(at(new THREE.ConeGeometry(0.1, 0.4, 10).rotateZ(Math.PI / 2).rotateY(0.5), 25.05, 0.09, 16.35), 0x1d4ed8));
  K.geo('blob', blobQuad(24.4, 16.7, 1.3, 0x1d4ed8, 1));
  K.geo('blob', blobQuad(25.6, 15.1, 0.6, 0xe63995, 2));
  K.geo('blob', blobQuad(28.4, 15.6, 0.8, 0xfcbf49, 3));
}

// the room: floor, rug, track, walls with wainscot and rail, door, window, ceiling, lamp
function room(K) {
  // walls (just inside the field edge, with the skirting)
  const W = 0.1;   // the boxes' faces sit just behind the drawn walls; skirting, rail and door frame stand out
  K.solid([-31, 0, HZ - W], [31, ROOM_H, 21], 'tall');
  K.solid([-31, 0, -21], [31, ROOM_H, -HZ + W], 'tall');
  K.solid([HX - W, 0, -21], [31, ROOM_H, 21], 'tall');
  K.solid([-31, 0, -21], [-HX + W, ROOM_H, 21], 'tall');
  for (const s of [1, -1]) {
    K.solid([-HX, 0, s > 0 ? HZ - 0.25 : -HZ + W], [HX, 1.4, s > 0 ? HZ - W : -HZ + 0.25], 'low');
    K.solid([-HX, 9, s > 0 ? HZ - 0.3 : -HZ + W], [HX, 9.6, s > 0 ? HZ - W : -HZ + 0.3], 'roof');
  }
  K.solid([HX - 0.25, 0, -HZ], [HX - W, 1.4, HZ], 'low');
  K.solid([HX - 0.3, 9, -HZ], [HX - W, 9.6, HZ], 'roof');
  for (const [z0, z1] of [[-HZ, 2.4], [14.4, HZ]]) {
    K.solid([-HX + W, 0, z0], [-HX + 0.25, 1.4, z1], 'low');
    K.solid([-HX + W, 9, z0], [-HX + 0.3, 9.6, z1], 'roof');
  }
  for (const [z0, z1] of [[2.4, 3.0], [13.8, 14.4]]) K.solid([-HX + W, 0, z0], [-HX + 0.35, 24.6, z1], 'tall');   // door frame
  K.solid([-HX + W, 24.0, 3.0], [-HX + 0.35, 24.6, 13.8], 'roof');
}

// ------------------------------------------------------------------ geometry helpers
function drape(x0, x1, z, y0, y1, fold, colFn) {
  const w = x1 - x0, h = y1 - y0;
  const g = new THREE.BoxGeometry(w, h, 0.12, Math.max(8, Math.round(w * 6)), Math.ceil(h * 3), 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + (x0 + x1) / 2, y = p.getY(i) + (y0 + y1) / 2;
    const k = (y - y0) / h;
    const off = fold * Math.sin(x * 2.4) * (0.6 + 0.4 * (1 - k));
    const hem = k < 0.01 ? 0.12 * Math.abs(Math.sin(x * 2.4)) : 0;
    p.setXYZ(i, x, y + hem, z + p.getZ(i) + off);
  }
  g.computeVertexNormals();
  worldUV(g, 1.2);
  setColor(g, colFn);
  return g;
}

function starShape(R, r) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r : R;
    if (i === 0) s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  return new THREE.ShapeGeometry(s);
}

// atlas cells: letters 8 x 4 (A..Z, star, heart, moon, sun, 1, 2), dominoes 4 x 2
const letterUV = (k) => [(k % 8) / 8, 1 - (Math.floor(k / 8) + 1) / 4, (k % 8 + 1) / 8, 1 - Math.floor(k / 8) / 4];
function setFaceUV(g, face, [u0, v0, u1, v1]) {
  const uv = g.attributes.uv;
  for (let k = 0; k < 4; k++) {
    const i = face * 4 + k;
    uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  }
}
// a toy block: letter cells for [sides x, sides z, top]
function letterBox(min, max, [a, b, c]) {
  const g = new THREE.BoxGeometry(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  [a, a, c, c, b, b].forEach((k, f) => setFaceUV(g, f, letterUV(k % 32)));
  g.translate((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
  return colored(g, 0xffffff);
}
// a big letter plate (A for ALPHA, B for BRAVO) facing `n`
function letterQuad(k, [x, y, z], n, size) {
  const g = new THREE.PlaneGeometry(size, size);
  const [u0, v0, u1, v1] = letterUV(k);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  g.lookAt(new THREE.Vector3(...n));
  return colored(at(g, x, y, z), 0xffffff);
}
function dominoBox(min, max, k, flat = false) {
  const g = new THREE.BoxGeometry(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const cell = (c) => [(c % 4) / 4, 1 - (Math.floor(c / 4) + 1) / 2, (c % 4 + 1) / 4, 1 - Math.floor(c / 4) / 2];
  for (let f = 0; f < 6; f++) setFaceUV(g, f, cell((flat ? f === 2 : f >= 4) ? k : 7));
  g.translate((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
  return colored(g, 0xffffff);
}
function artQuad(team, x, y, z, w, h) {
  const g = new THREE.PlaneGeometry(w, h).rotateY(Math.PI);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, team * 0.5 + uv.getX(i) * 0.5);
  return colored(at(g, x, y, z), 0xffffff);
}
function blobQuad(x, z, r, col, seed) {
  const g = new THREE.CircleGeometry(r, 24).rotateX(-Math.PI / 2);
  const p = g.attributes.position, rnd = lcg(seed);
  const wob = [rnd() * 6, rnd() * 6, rnd() * 6];
  for (let i = 1; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.18 * Math.sin(a * 3 + wob[0]) + 0.1 * Math.sin(a * 5 + wob[1]) + 0.06 * Math.sin(a * 9 + wob[2]);
    p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
  }
  return colored(at(g, x, 0.012, z), col);
}

// ------------------------------------------------------------------ arena
function layout(K) {
  for (const s of [1, -1]) {
    K.s = s;
    bed(K); castle(K); train(K); chest(K); sideToys(K);
  }
  K.s = 1;
  keep(K); paintSet(K); room(K);
}

export function createPlayroom() {
  const occ = new Occluders();
  occ.bounds = { minX: -HX, maxX: HX, minZ: -HZ, maxZ: HZ };
  layout(new Kit(occ, false));
  const spawns = [];
  const V = (x, z) => new THREE.Vector3(x, 0, z);
  for (const [x, z] of [[0, 16], [-2.4, 16], [2.4, 16], [-4.8, 16], [4.8, 16], [-7.2, 15.6], [7.2, 15.6], [-3.6, 12.4], [3.6, 12.4]]) {
    spawns.push({ team: 0, pos: V(x, z), yaw: 0 });
    spawns.push({ team: 1, pos: V(-x, -z), yaw: Math.PI });
  }
  spawns.forEach((s, i) => { s.index = i; });
  return { occluders: occ, shapes: [], spawns, field: { halfX: HX, halfZ: HZ, wallH: ROOM_H } };
}

// ------------------------------------------------------------------ view
const MATS = new WeakMap();
function roomMaterials() {
  if (MATS.has(roomMaterials)) return MATS.get(roomMaterials);
  const T = textures();
  const std = (o) => bakedMaterial(new THREE.MeshStandardMaterial(o));
  const m = {
    floor: std({ map: T.parquet, bumpMap: T.parquet, bumpScale: 0.22, vertexColors: true, roughness: 0.45 }),
    rug: std({ map: T.rug, vertexColors: true, roughness: 0.97 }),
    track: std({ map: T.track, vertexColors: true, roughness: 0.6 }),
    wall: std({ map: T.wallpaper, vertexColors: true, roughness: 0.9 }),
    wainscot: std({ map: T.beadboard, vertexColors: true, roughness: 0.55 }),
    paint: std({ vertexColors: true, roughness: 0.5 }),
    wood: std({ map: T.wood, vertexColors: true, roughness: 0.55 }),
    fabric: std({ map: T.weave, vertexColors: true, roughness: 0.96 }),
    plastic: std({ vertexColors: true, roughness: 0.3 }),
    letters: std({ map: T.letters, vertexColors: true, roughness: 0.5 }),
    domino: std({ map: T.dominoes, vertexColors: true, roughness: 0.3 }),
    art: std({ map: T.drawings, vertexColors: true, roughness: 0.85 }),
    blob: std({ vertexColors: true, roughness: 0.15, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    sky: new THREE.MeshBasicMaterial({ map: T.sky, fog: false }),
    beam: new THREE.MeshBasicMaterial({ color: 0xfff1d2, alphaMap: T.ramp, transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }),
    motes: new THREE.PointsMaterial({ color: 0xfff4dc, map: T.dot, size: 0.045, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  };
  MATS.set(roomMaterials, m);
  return m;
}

export function buildPlayroomView(arena) {
  const M = roomMaterials();
  const group = new THREE.Group();
  group.name = 'arena';
  const scratch = new Occluders();
  const K = new Kit(scratch, true);
  layout(K);
  const B = K.b;

  // --- floor, rug, track, walls, door, window, ceiling (built here: they have no pieces)
  const floor = new THREE.PlaneGeometry(HX * 2, HZ * 2, HX * 2, HZ * 2).rotateX(-Math.PI / 2);
  worldUV(floor, 12);
  B.push('floor', colored(floor, 0xffffff));
  const rug = new THREE.RingGeometry(0, 1, 144, 16).rotateX(-Math.PI / 2);
  {
    const p = rug.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z), a = Math.atan2(z, x);
      const k = r > 0.99 ? 1 + 0.012 * Math.sin(a * 48) : 1;
      p.setXYZ(i, x * 19 * k, 0.015, z * 9.6 * k);
    }
  }
  B.push('rug', colored(rug, 0xffffff));
  B.push('track', colored(trackRibbon(), 0xffffff));
  walls(B);
  door(B);
  windowParts(B);
  const ceil = new THREE.PlaneGeometry(HX * 2, HZ * 2, 6, 4).rotateX(Math.PI / 2).translate(0, ROOM_H, 0);
  worldUV(ceil, 6);
  B.push('paint', colored(ceil, 0xf8f6f1));
  B.push('paint', colored(at(cyl(0.06, 4.6, 6), 0, ROOM_H - 2.3, 0), 0xdddddd));
  B.push('paint', colored(at(new THREE.SphereGeometry(2.1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.85, 1), 0, 24.9, 0), 0xf7d77a));
  B.push('glow', colored(at(new THREE.SphereGeometry(0.6, 16, 10), 0, 24.6, 0), 0xfff2c8));

  // --- baked light: soft daylight from the window, the bounce of the sun patch, the night
  // lights under the beds, the warm gap under the door; occlusion from the room's own boxes
  const boxes = scratch.boxes;
  const lamps = [
    { pos: new THREE.Vector3(27, 18, 0), color: 0xe2ecff, power: 1.9, range: 75, wrap: 0.7, k: 0.0035, los: false, aoScale: 1.1 },
    { pos: new THREE.Vector3(8, 2.6, 0.5), color: 0xffd2a0, power: 2.3, range: 24, wrap: 0.55, k: 0.02, aoScale: 1.4 },
    { pos: new THREE.Vector3(0, 2.3, 19.3), color: lighten(TEAM[0], 0.4), power: 2.6, range: 9 },
    { pos: new THREE.Vector3(0, 2.3, -19.3), color: lighten(TEAM[1], 0.4), power: 2.6, range: 9 },
    { pos: new THREE.Vector3(-29.2, 0.3, 8.4), color: 0xffd29a, power: 1.6, range: 6 },
  ];
  const floorBoxes = boxes.filter((b) => b.min.y < 0.05 && b.max.x - b.min.x < 40 && b.max.z - b.min.z < 40 && Math.abs(b.min.x) < 29.9 && Math.abs(b.max.x) < 29.9 && Math.abs(b.min.z) < 19.9 && Math.abs(b.max.z) < 19.9);
  const raised = boxes.filter((b) => b.min.y >= 0.05 && b.min.y < 6);
  const sstep = (a, b, t) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
  const ao = (x, y, z, nx, ny) => {
    let f = 1;
    for (const b of floorBoxes) {
      if (y > b.max.y + 0.3) continue;
      const dx = Math.max(b.min.x - x, 0, x - b.max.x), dz = Math.max(b.min.z - z, 0, z - b.max.z);
      const d = Math.hypot(dx, dz);
      if (d > 3) continue;
      const h = Math.min(3, b.max.y);
      if (ny > 0.5) f *= 0.55 + 0.45 * sstep(0, 0.5 + 0.35 * h, d);
      else if (d > 0.05) f *= 0.8 + 0.2 * sstep(0, 0.4 + 0.3 * h, d + y * 0.5);
    }
    for (const b of raised) {
      if (y >= b.min.y) continue;
      const k = Math.min(x - b.min.x, b.max.x - x, z - b.min.z, b.max.z - z);
      if (k < -2.5) continue;
      f *= 1 - 0.72 * sstep(-2.5, 3.0, k) * (1 - 0.35 * y / b.min.y);
    }
    const dw = Math.min(HX - Math.abs(x), HZ - Math.abs(z));
    if (ny > 0.5) f *= 0.72 + 0.28 * sstep(0, 2.5, dw);
    else f *= 0.7 + 0.3 * sstep(0, 1.6, y);
    if (ny < -0.5) f *= 0.85;
    return Math.max(0.08, f) * 0.95;
  };
  const bk = { lamps, boxes, ao };
  const opts = {
    floor: { cast: false }, rug: { cast: false }, track: { cast: false }, blob: { cast: false },
    wall: { cast: true }, wainscot: { cast: true }, art: { cast: false },
  };
  for (const [key, list] of B.groups) {
    if (!M[key] || key === 'glow' || key === 'sky' || key === 'beam') continue;
    for (const g of list) bakeLight(g, bk);
    B.build(group, key, M[key], { cast: opts[key]?.cast ?? true, keep: ['aLight'] });
  }
  B.build(group, 'glow', M.glow, { receive: false });
  B.build(group, 'sky', M.sky, { receive: false });
  const bm = B.build(group, 'beam', M.beam, { receive: false, renderOrder: 5 });
  if (bm) bm.castShadow = false;
  const motes = sunMotes();
  motes.material = M.motes;
  group.add(motes);

  const update = (dt, t) => {
    motes.position.set(Math.sin(t * 0.05) * 0.4, Math.sin(t * 0.08) * 0.3, Math.cos(t * 0.04) * 0.3);
    motes.rotation.y = Math.sin(t * 0.02) * 0.01;
  };
  const env = {
    background: 0xdfe9f2, fog: { color: 0xefe6d8, near: 70, far: 240 }, exposure: 0.94, reflections: 0.24,
    hemi: { sky: 0xfff6ea, ground: 0xe7baa0, intensity: 0.83 },
    sun: { color: 0xffe9c4, intensity: 6.8, dir: SUN_DIR, dist: 85, box: [-23, 23, 43, -20], near: 40, far: 135, bias: -0.0005, normalBias: 0.05, needsShadow: true },
    fill: { color: 0xcfe0ff, intensity: 0.3, pos: [40, 25, 0] },
    lamps: [],
    decalAmbient: 1,
  };
  group.userData = { lampSpots: [], sky: null, field: arena.field, sunDir: SUN_DIR, env, paintable: [M.floor, M.rug, M.track], update };
  return group;
}

// wooden track: two straights and two half circles round the castle, on the rug
function trackRibbon() {
  const pts = [];
  const R = 6.6, X = 9, step = 0.4;
  for (let x = -X; x < X; x += step) pts.push([x, R, 1, 0]);
  for (let a = Math.PI / 2; a > -Math.PI / 2; a -= step / R) pts.push([X + Math.cos(a) * R, Math.sin(a) * R, Math.sin(a), -Math.cos(a)]);
  for (let x = X; x > -X; x -= step) pts.push([x, -R, -1, 0]);
  for (let a = -Math.PI / 2; a > -Math.PI * 1.5; a -= step / R) pts.push([-X + Math.cos(a) * R, Math.sin(a) * R, Math.sin(a), -Math.cos(a)]);
  pts.push(pts[0]);
  const pos = [], uv = [], idx = [];
  let len = 0;
  pts.forEach(([x, z, tx, tz], i) => {
    if (i) len += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
    const nx = -tz * 0.5, nz = tx * 0.5;
    pos.push(x + nx, 0.03, z + nz, x - nx, 0.03, z - nz);
    uv.push(0, len / 2.4, 1, len / 2.4);
    if (i) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((v, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

// walls: beadboard up to the rail, wallpaper above, skirting; blue half and pink half
function walls(B) {
  const tint = (z) => (z > 0 ? 0xcfe3f2 : 0xf7d6e0);
  const tintLow = (z) => (z > 0 ? 0xe4eff8 : 0xfbe6ec);
  const RAIL = 9, PAPER = 9.6;
  // a wall piece in the plane x = c (nx = +-1) or z = c (nz = +-1), spanning u0..u1, y0..y1
  const piece = (key, axis, c, n, u0, u1, y0, y1, colFn, uvSize) => {
    const w = u1 - u0, h = y1 - y0;
    const g = new THREE.PlaneGeometry(w, h, Math.max(1, Math.round(w / 1.5)), Math.max(1, Math.round(h / 1.5)));
    const um = (u0 + u1) / 2, ym = (y0 + y1) / 2;
    if (axis === 'z') { g.rotateY(n > 0 ? 0 : Math.PI); g.translate(um, ym, c); } else { g.rotateY(n > 0 ? Math.PI / 2 : -Math.PI / 2); g.translate(c, ym, um); }
    worldUV(g, uvSize);
    setColor(g, colFn);
    B.push(key, g);
  };
  for (const [axis, c, n] of [['z', HZ, -1], ['z', -HZ, 1]]) {
    piece('wainscot', axis, c, n, -HX, HX, 0, RAIL, (col, x, y, z) => col.set(tintLow(z)), 2.4);
    piece('wall', axis, c, n, -HX, HX, PAPER, ROOM_H, (col, x, y, z) => col.set(tint(z)), 6);
  }
  // east wall with the window opening
  for (const [u0, u1] of [[-HZ, 0], [0, HZ]]) piece('wainscot', 'x', HX, -1, u0, u1, 0, RAIL, (col, x, y, z) => col.set(tintLow(z)), 2.4);
  for (const [u0, u1, y0, y1] of [[-HZ, WIN.z0, PAPER, ROOM_H], [WIN.z1, HZ, PAPER, ROOM_H], [WIN.z0, WIN.z1, PAPER, WIN.y0], [WIN.z0, WIN.z1, WIN.y1, ROOM_H]]) {
    const parts = u0 < 0 && u1 > 0 ? [[u0, 0], [0, u1]] : [[u0, u1]];
    for (const [a, b] of parts) piece('wall', 'x', HX, -1, a, b, y0, y1, (col, x, y, z) => col.set(tint(z)), 6);
  }
  // west wall (the door is drawn over it)
  for (const [u0, u1] of [[-HZ, 0], [0, HZ]]) {
    piece('wainscot', 'x', -HX, 1, u0, u1, 0, RAIL, (col, x, y, z) => col.set(tintLow(z)), 2.4);
    piece('wall', 'x', -HX, 1, u0, u1, PAPER, ROOM_H, (col, x, y, z) => col.set(tint(z)), 6);
  }
  // rail between beadboard and wallpaper, skirting along the floor (gaps for the door)
  const trim = (min, max, col = WHITE) => { const g = boxAt(min, max, 2); worldUV(g, 2); B.push('paint', colored(g, col)); };
  for (const s of [1, -1]) {
    trim([-HX, RAIL, s * HZ - (s > 0 ? 0.3 : 0)], [HX, PAPER, s * HZ + (s > 0 ? 0 : 0.3)]);
    trim([-HX, 0, s * HZ - (s > 0 ? 0.25 : 0)], [HX, 1.4, s * HZ + (s > 0 ? 0 : 0.25)]);
  }
  trim([HX - 0.3, RAIL, -HZ], [HX, PAPER, HZ]);
  trim([HX - 0.25, 0, -HZ], [HX, 1.4, HZ]);
  for (const [z0, z1] of [[-HZ, 2.4], [14.4, HZ]]) {
    trim([-HX, RAIL, z0], [-HX + 0.3, PAPER, z1]);
    trim([-HX, 0, z0], [-HX + 0.25, 1.4, z1]);
  }
  // a thin white strip where the two wallpapers meet
  for (const x of [HX - 0.02, -HX + 0.02]) trim([x - 0.03, 0, -0.15], [x + 0.03, ROOM_H, 0.15]);
}

function door(B) {
  const p = (min, max, col = WHITE, key = 'paint') => { const g = boxAt(min, max, 2); worldUV(g, 2); B.push(key, colored(g, col)); };
  p([-HX, 0, 2.4], [-HX + 0.35, 24.6, 3.0]);
  p([-HX, 0, 13.8], [-HX + 0.35, 24.6, 14.4]);
  p([-HX, 24.0, 2.4], [-HX + 0.35, 24.6, 14.4]);
  p([-HX, 0.14, 3.0], [-HX + 0.12, 24.0, 13.8], 0xf3efe7);
  for (const [y0, y1] of [[2, 11.5], [13, 22.5]]) for (const [z0, z1] of [[3.9, 8.1], [8.7, 12.9]]) p([-HX + 0.12, y0, z0], [-HX + 0.2, y1, z1], 0xf8f5ee);
  B.push('plastic', colored(at(cyl(0.7, 0.2, 20).rotateZ(Math.PI / 2), -HX + 0.3, 12, 12.6), 0xc9c9c9));
  B.push('plastic', colored(boxAt([-HX + 0.35, 11.75, 10.4], [-HX + 0.85, 12.25, 12.8]), 0xd6d6d6));
  B.push('plastic', colored(boxAt([-HX + 0.2, 10.2, 12.45], [-HX + 0.24, 10.8, 12.75]), 0x222222));
  const gap = new THREE.PlaneGeometry(10.8, 0.14).rotateY(Math.PI / 2).translate(-HX + 0.13, 0.07, 8.4);
  B.push('glow', colored(gap, 0xffd9a0));
  // light switch next to the door
  p([-HX, 12.0, 15.2], [-HX + 0.08, 13.6, 16.3]);
  p([-HX + 0.08, 12.5, 15.55], [-HX + 0.16, 13.1, 15.95], 0xeeeeee);
}

function windowParts(B) {
  const p = (min, max, col = WHITE, key = 'paint') => { const g = boxAt(min, max, 1.5); worldUV(g, 2); B.push(key, colored(g, col)); };
  const { z0, z1, y0, y1 } = WIN;
  // reveal (the wall's depth), frame and bars
  p([HX, y1, z0 - 0.6], [HX + 1.2, y1 + 0.6, z1 + 0.6]);
  p([HX, y0 - 0.6, z0 - 0.6], [HX + 1.2, y0, z1 + 0.6]);
  p([HX, y0, z0 - 0.6], [HX + 1.2, y1, z0]);
  p([HX, y0, z1], [HX + 1.2, y1, z1 + 0.6]);
  p([HX + 0.5, y0, -0.25], [HX + 0.8, y1, 0.25]);
  p([HX + 0.5, (y0 + y1) / 2 - 0.25, z0], [HX + 0.8, (y0 + y1) / 2 + 0.25, z1]);
  for (const [a, b, c, d] of [[y0, y0 + 0.35, z0, z1], [y1 - 0.35, y1, z0, z1]]) p([HX + 0.45, a, c], [HX + 0.85, b, d]);
  for (const [c, d] of [[z0, z0 + 0.35], [z1 - 0.35, z1]]) p([HX + 0.45, y0, c], [HX + 0.85, y1, d]);
  p([HX - 1.1, y0 - 0.4, z0 - 0.8], [HX, y0, z1 + 0.8]);              // sill
  // a cactus and a toy rocket on the sill
  B.push('plastic', colored(at(new THREE.CylinderGeometry(0.85, 0.65, 1.3, 20), HX - 0.6, y0 + 0.65, -4.5), 0xc8643c));
  B.push('plastic', colored(at(new THREE.CapsuleGeometry(0.42, 1.6, 6, 14), HX - 0.6, y0 + 2.3, -4.5), 0x4f9a52));
  B.push('plastic', colored(at(new THREE.CapsuleGeometry(0.22, 0.5, 4, 10).rotateZ(-0.9), HX - 0.6, y0 + 2.2, -4.0), 0x4f9a52));
  B.push('plastic', colored(at(cyl(0.45, 2.0, 18), HX - 0.6, y0 + 1.15, 4.2), 0xf4f1ea));
  B.push('plastic', colored(at(new THREE.ConeGeometry(0.45, 0.9, 18), HX - 0.6, y0 + 2.6, 4.2), RED));
  for (let k = 0; k < 3; k++) {
    const a = k * Math.PI * 2 / 3;
    B.push('plastic', colored(boxAt([-0.06, 0, -0.5], [0.06, 0.8, 0]).rotateY(a).translate(HX - 0.6, y0 + 0.15, 4.2 + 0), BLUE));
  }
  // curtains on a rod
  const yellow = (c, x, y) => c.set((Math.floor(y / 1.6) + Math.floor(x / 1.6)) & 1 ? 0xf2d36b : 0xf6dd86);
  for (const [a, b] of [[z0 - 4.6, z0 - 0.4], [z1 + 0.4, z1 + 4.6]]) B.push('fabric', drape(a, b, 0, 8.5, 27.5, 0.28, yellow).rotateY(-Math.PI / 2).translate(HX - 0.45, 0, 0));
  B.push('paint', colored(at(cyl(0.16, 26, 12).rotateX(Math.PI / 2), HX - 0.45, 27.8, 0), WHITE));
  // outside: the sky and the beam of sunlight with dust
  B.push('sky', colored(new THREE.PlaneGeometry(150, 80).rotateY(-Math.PI / 2).translate(HX + 18, 18, 0), 0xffffff));
  const d = SUN_DIR, fx = d.x / d.y, fz = d.z / d.y;
  const toFloor = (y, z) => [HX - y * fx, 0.02, z - y * fz];
  const corners = [[y0, z0], [y0, z1], [y1, z1], [y1, z0]].map(([y, z]) => [[HX + 0.6, y, z], toFloor(y, z)]);
  for (let i = 0; i < 4; i++) {
    const [a0, a1] = corners[i], [b0, b1] = corners[(i + 1) % 4];
    beamQuad(B, a0, b0, b1, a1);
  }
  for (const z of [-3.5, 0, 3.5]) beamQuad(B, [HX + 0.6, y0, z], [HX + 0.6, y1, z], toFloor(y1, z), toFloor(y0, z));
}

// a quad of the sun beam: window side bright (v = 1), floor side faint
function beamQuad(B, a, b, c, d) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0.5, 1, 0.5, 1, 0.5, 0.15, 0.5, 1, 0.5, 0.15, 0.5, 0.15], 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(18).fill(0).map((v, i) => (i % 3 === 1 ? 1 : 0)), 3));
  B.push('beam', g);
}

function sunMotes() {
  const rnd = lcg(12), pts = [];
  const d = SUN_DIR, fx = d.x / d.y, fz = d.z / d.y;
  for (let i = 0; i < 520; i++) {
    const y = WIN.y0 + rnd() * (WIN.y1 - WIN.y0), z = WIN.z0 + rnd() * (WIN.z1 - WIN.z0), t = 0.1 + rnd() * 0.85;
    const yy = y * (1 - t);
    pts.push(HX - (y - yy) * fx, yy, z - (y - yy) * fz);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const p = new THREE.Points(g);
  p.name = 'motes';
  p.frustumCulled = false;
  return p;
}

// ------------------------------------------------------------------ textures
function textures() {
  const T = {};
  T.parquet = canvasTexture(1024, 1024, (g, w, h) => {
    const rnd = lcg(3), rows = 10, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      let x = -rnd() * 400;
      while (x < w) {
        const len = 300 + rnd() * 420, hue = 30 + rnd() * 6, l = 52 + rnd() * 12;
        g.fillStyle = `hsl(${hue}, ${48 + rnd() * 10}%, ${l}%)`;
        g.fillRect(x, r * rh, len, rh);
        for (let k = 0; k < 26; k++) {
          const y = r * rh + rnd() * rh;
          g.strokeStyle = `rgba(${90 + rnd() * 40},${55 + rnd() * 20},${25},${0.08 + rnd() * 0.12})`;
          g.lineWidth = 0.8 + rnd() * 1.8;
          g.beginPath(); g.moveTo(x, y);
          for (let s = 0; s <= len; s += 40) g.lineTo(x + s, y + Math.sin(s * 0.02 + k) * 2.5);
          g.stroke();
        }
        if (rnd() > 0.7) { g.fillStyle = 'rgba(80,45,20,0.35)'; g.beginPath(); g.ellipse(x + rnd() * len, r * rh + rnd() * rh, 10, 5, 0, 0, 7); g.fill(); }
        g.fillStyle = 'rgba(40,24,10,0.55)'; g.fillRect(x, r * rh, 2, rh);
        x += len;
      }
      g.fillStyle = 'rgba(40,24,10,0.6)'; g.fillRect(0, r * rh, w, 2);
    }
  });
  T.wood = canvasTexture(512, 512, (g, w, h) => {
    const rnd = lcg(5);
    g.fillStyle = '#e9d2a8'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 90; k++) {
      const y = rnd() * h;
      g.strokeStyle = `rgba(150,110,60,${0.06 + rnd() * 0.1})`; g.lineWidth = 1 + rnd() * 2;
      g.beginPath(); g.moveTo(0, y);
      for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x * 0.015 + k) * 4);
      g.stroke();
    }
  });
  T.weave = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < w; i += 4) { g.fillStyle = 'rgba(0,0,0,0.05)'; g.fillRect(i, 0, 1, h); g.fillRect(0, i, w, 1); }
    const rnd = lcg(9);
    for (let i = 0; i < 1500; i++) { g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.05)'; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
  });
  T.wallpaper = canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#e2e2e2'; g.fillRect(0, 0, w, h);
    const star = (x, y, R, col) => { g.fillStyle = col; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? R * 0.45 : R; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.fill(); };
    const cloud = (x, y, s) => { g.fillStyle = '#f7f7f7'; for (const [dx, dy, r] of [[0, 0, 22], [24, -8, 26], [50, 0, 20], [25, 10, 22]]) { g.beginPath(); g.arc(x + dx * s, y + dy * s, r * s, 0, 7); g.fill(); } };
    cloud(60, 90, 1.1); cloud(320, 330, 1.3); cloud(380, 80, 0.8);
    for (const [x, y, r] of [[200, 160, 26], [440, 230, 18], [90, 300, 20], [250, 450, 28], [470, 470, 14], [150, 40, 12], [30, 470, 16]]) star(x, y, r, '#ffffff');
    for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.arc((i * 97) % w, (i * 173) % h, 3, 0, 7); g.fill(); }
  });
  T.beadboard = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 64) { g.fillStyle = '#c9c9c9'; g.fillRect(x, 0, 3, h); g.fillStyle = '#ffffff'; g.fillRect(x + 3, 0, 3, h); }
  });
  T.rug = canvasTexture(1024, 1024, (g, w, h) => {
    const cx = w / 2, cy = h / 2, R = w / 2;
    const rings = [[1.0, '#efe3cb'], [0.955, '#e98c78'], [0.86, '#f5e9cf'], [0.8, '#7fc8bb'], [0.66, '#f5e9cf'], [0.6, '#f2c25e'], [0.47, '#f5e9cf'], [0.41, '#8db9e8'], [0.28, '#f5e9cf'], [0.2, '#e98c78'], [0.1, '#f5e9cf']];
    for (const [r, c] of rings) { g.fillStyle = c; g.beginPath(); g.arc(cx, cy, r * R, 0, 7); g.fill(); }
    // Cream and indigo star embroidery follows the outer coral band.
    for (let i = 0; i < 48; i++) {
      g.save(); g.translate(cx, cy); g.rotate(i * Math.PI / 24); g.translate(R * 0.907, 0);
      g.fillStyle = i % 2 ? '#ffebbf' : '#985761';
      g.beginPath();
      for (let j = 0; j < 10; j++) {
        const a = j * Math.PI / 5, r = (j % 2 ? 0.45 : 1) * (i % 2 ? 18 : 10);
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.fill(); g.restore();
    }
    const rnd = lcg(2);
    for (let i = 0; i < 26000; i++) { const a = rnd() * 7, r = Math.sqrt(rnd()) * R; g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.06)'; g.fillRect(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 2, 2); }
    g.strokeStyle = 'rgba(120,80,50,0.35)'; g.lineWidth = 6; g.setLineDash([14, 10]);
    g.beginPath(); g.arc(cx, cy, R * 0.975, 0, 7); g.stroke();
    g.setLineDash([]);
  }, { repeat: false });
  T.track = canvasTexture(128, 512, (g, w, h) => {
    g.fillStyle = '#d9b47b'; g.fillRect(0, 0, w, h);
    const rnd = lcg(8);
    for (let k = 0; k < 30; k++) { const x = rnd() * w; g.fillStyle = `rgba(140,95,45,${0.06 + rnd() * 0.1})`; g.fillRect(x, 0, 1 + rnd() * 2, h); }
    for (const u of [0.27, 0.73]) { g.fillStyle = '#8b6a3e'; g.fillRect(u * w - 6, 0, 12, h); g.fillStyle = 'rgba(255,240,210,0.5)'; g.fillRect(u * w + 6, 0, 2, h); }
    g.fillStyle = 'rgba(70,45,20,0.7)'; g.fillRect(0, 0, w, 3);
    g.strokeStyle = 'rgba(70,45,20,0.6)'; g.lineWidth = 3; g.beginPath(); g.arc(w / 2, 0, 14, 0, Math.PI); g.stroke();
    for (const x of [0, w - 3]) { g.fillStyle = 'rgba(90,60,30,0.5)'; g.fillRect(x, 0, 3, h); }
  });
  T.letters = canvasTexture(1024, 512, (g) => {
    const pal = ['#e04f3f', '#3d7fd6', '#4caf63', '#f2b632', '#f08a2c', '#8a5bd0'];
    const sym = ['★', '♥', '☾', '☀', '1', '2'];
    for (let k = 0; k < 32; k++) {
      const x = (k % 8) * 128, y = Math.floor(k / 8) * 128;
      g.fillStyle = '#e6c38f'; g.fillRect(x, y, 128, 128);
      g.fillStyle = pal[k % pal.length]; g.fillRect(x + 12, y + 12, 104, 104);
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x + 12, y + 12, 104, 10);
      const txt = k < 26 ? String.fromCharCode(65 + k) : sym[k - 26];
      g.font = '900 82px "Arial Rounded MT Bold", "Arial Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,0.25)'; g.strokeText(txt, x + 64, y + 68);
      g.fillStyle = '#ffffff'; g.fillText(txt, x + 64, y + 68);
    }
  }, { repeat: false });
  T.dominoes = canvasTexture(512, 512, (g) => {
    const faces = [[6, 4], [3, 5], [2, 6], [5, 1], [4, 4], [1, 3]];
    const pip = { 1: [[0.5, 0.5]], 2: [[0.28, 0.28], [0.72, 0.72]], 3: [[0.25, 0.25], [0.5, 0.5], [0.75, 0.75]], 4: [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72]], 5: [[0.25, 0.25], [0.75, 0.25], [0.5, 0.5], [0.25, 0.75], [0.75, 0.75]], 6: [[0.28, 0.22], [0.72, 0.22], [0.28, 0.5], [0.72, 0.5], [0.28, 0.78], [0.72, 0.78]] };
    for (let k = 0; k < 8; k++) {
      const x = (k % 4) * 128, y = Math.floor(k / 4) * 256;
      g.fillStyle = '#f6f3ea'; g.fillRect(x, y, 128, 256);
      if (k >= 6) continue;
      g.fillStyle = '#1a1a1a'; g.fillRect(x + 14, y + 126, 100, 5);
      faces[k].forEach((n, half) => { for (const [px, py] of pip[n]) { g.beginPath(); g.arc(x + 14 + px * 100, y + 14 + half * 120 + py * 100, 10, 0, 7); g.fill(); } });
    }
  }, { repeat: false });
  T.drawings = canvasTexture(1024, 512, (g) => {
    const rnd = lcg(21);
    const wob = (pts, col, wdt) => { g.strokeStyle = col; g.lineWidth = wdt; g.lineCap = 'round'; g.beginPath(); pts.forEach(([x, y], i) => { const jx = x + (rnd() - 0.5) * 4, jy = y + (rnd() - 0.5) * 4; if (i) g.lineTo(jx, jy); else g.moveTo(jx, jy); }); g.stroke(); };
    for (const ox of [0, 512]) { g.fillStyle = '#fbf8f0'; g.fillRect(ox + 8, 8, 496, 496); }
    // left: house, sun, two kids holding hands
    wob([[60, 420], [470, 420]], '#3e9a46', 14);
    for (let x = 60; x < 470; x += 18) wob([[x, 420], [x + 4, 396]], '#58b05e', 5);
    wob([[90, 420], [90, 270], [230, 270], [230, 420], [90, 420]], '#d0453a', 8);
    wob([[75, 275], [160, 180], [245, 275]], '#8b4a2b', 9);
    wob([[140, 420], [140, 350], [180, 350], [180, 420]], '#6b3f22', 7);
    g.fillStyle = '#f4c430'; g.beginPath(); g.arc(420, 100, 40, 0, 7); g.fill();
    for (let a = 0; a < 6.28; a += 0.6) wob([[420 + Math.cos(a) * 52, 100 + Math.sin(a) * 52], [420 + Math.cos(a) * 80, 100 + Math.sin(a) * 80]], '#f4c430', 6);
    const kid = (x, col) => { g.strokeStyle = col; g.lineWidth = 6; g.beginPath(); g.arc(x, 300, 20, 0, 7); g.stroke(); wob([[x, 320], [x, 375]], col, 6); wob([[x - 22, 340], [x + 22, 340]], col, 6); wob([[x, 375], [x - 15, 410]], col, 6); wob([[x, 375], [x + 15, 410]], col, 6); };
    kid(320, '#2f6fd0'); kid(380, '#e0408a');
    wob([[342, 340], [358, 340]], '#333', 5);
    // right: a rocket among stars, a ringed planet
    const R = 512;
    wob([[R + 230, 360], [R + 230, 190], [R + 260, 130], [R + 290, 190], [R + 290, 360], [R + 230, 360]], '#d0453a', 8);
    g.strokeStyle = '#2f6fd0'; g.lineWidth = 7; g.beginPath(); g.arc(R + 260, 240, 18, 0, 7); g.stroke();
    wob([[R + 230, 320], [R + 200, 380], [R + 230, 360]], '#2f6fd0', 7); wob([[R + 290, 320], [R + 320, 380], [R + 290, 360]], '#2f6fd0', 7);
    wob([[R + 245, 365], [R + 260, 430], [R + 275, 365]], '#f28c28', 8);
    g.fillStyle = '#9b6bd6'; g.beginPath(); g.arc(R + 400, 130, 46, 0, 7); g.fill();
    g.strokeStyle = '#f2b632'; g.lineWidth = 7; g.beginPath(); g.ellipse(R + 400, 130, 80, 20, -0.3, 0, 7); g.stroke();
    for (let i = 0; i < 14; i++) { const x = R + 40 + rnd() * 430, y = 40 + rnd() * 420; if (Math.abs(x - R - 260) < 70 && y > 110) continue; g.fillStyle = '#f2b632'; g.font = '34px sans-serif'; g.fillText('★', x, y); }
  }, { repeat: false });
  T.sky = canvasTexture(1024, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#5ea5ea'); gr.addColorStop(0.65, '#bfe0fb'); gr.addColorStop(1, '#eef7ff');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const rnd = lcg(4);
    for (let c = 0; c < 7; c++) {
      const x = rnd() * w, y = 60 + rnd() * 220, s = 0.6 + rnd() * 0.9;
      g.fillStyle = 'rgba(255,255,255,0.85)';
      for (let k = 0; k < 7; k++) { g.beginPath(); g.arc(x + (rnd() - 0.5) * 120 * s, y + (rnd() - 0.5) * 30 * s, (24 + rnd() * 26) * s, 0, 7); g.fill(); }
    }
    g.fillStyle = '#9fb4c8';
    let x = 0;
    while (x < w) { const bw = 50 + rnd() * 90, bh = 40 + rnd() * 70; g.fillRect(x, h - bh, bw, bh); g.beginPath(); g.moveTo(x - 6, h - bh); g.lineTo(x + bw / 2, h - bh - 30); g.lineTo(x + bw + 6, h - bh); g.fill(); x += bw + 8; }
    g.fillStyle = '#3f7d43';
    for (let k = 0; k < 60; k++) { const a = rnd(), bx = a * 360, by = 20 + a * 120 + (rnd() - 0.5) * 80; g.beginPath(); g.ellipse(bx, by, 26, 14, rnd() * 3, 0, 7); g.fill(); }
    g.strokeStyle = '#5b4030'; g.lineWidth = 14; g.beginPath(); g.moveTo(0, 10); g.quadraticCurveTo(180, 70, 340, 140); g.stroke();
  }, { repeat: false });
  T.ramp = canvasTexture(4, 64, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.7, '#6a6a6a'); gr.addColorStop(1, '#000000');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, { repeat: false, srgb: false });
  T.dot = canvasTexture(32, 32, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, { repeat: false });
  return T;
}
