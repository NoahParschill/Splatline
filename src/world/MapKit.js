// Shared building blocks of the point-symmetric maps (Playroom, Frostpass, Night Market).
// Each piece is described once in north-half coordinates (z > 0, ALPHA's side); the same call
// yields its collision box (sim) and its look (view). For the south half (s = -1) boxes are
// mirrored through the centre and geometry is turned 180 degrees about y (text stays readable).
import * as THREE from 'three';
import { Buckets, boxAt, setColor, worldUV, lcg } from './ViewKit.js';
import { bakeLight } from './BakedLight.js';
import { materialOf } from '../core/Surfaces.js';
import { modelParts } from './ModelLib.js';

export const kindOf = (min, max) => { const h = max[1] - min[1]; return min[1] > 0.05 ? 'roof' : h <= 1.1 ? 'low' : h < 2 ? 'medium' : 'tall'; };
export const lighten = (hex, k) => new THREE.Color(hex).lerp(new THREE.Color(0xffffff), k).getHex();
export const darken = (hex, k) => new THREE.Color(hex).multiplyScalar(1 - k).getHex();
export const at = (g, x, y, z) => g.translate(x, y, z);
export const cyl = (r, h, seg = 20) => new THREE.CylinderGeometry(r, r, h, seg);
export const colored = (g, col) => setColor(g, col);

export class Kit {
  constructor(occ, view) { this.occ = occ; this.view = view; this.s = 1; this.b = view ? new Buckets() : null; }
  get team() { return this.s > 0 ? 0 : 1; }
  mir(min, max) { return this.s > 0 ? [min, max] : [[-max[0], min[1], -max[2]], [-min[0], max[1], -min[2]]]; }
  solid(min, max, kind = kindOf(min, max)) { const [a, b] = this.mir(min, max); return this.occ.add(new THREE.Vector3(...a), new THREE.Vector3(...b), kind); }
  round(x, z, r, h) { this.occ.addCentered(x * this.s, z * this.s, r * 2, h, r * 2, 'can'); }
  // A wide cylinder as three overlapping boxes (an octagon inside the circle) so that paint lands
  // on its surface and not in the air off the corners of one square box.
  disc(x, z, r, h, kind = 'can', y0 = 0) {
    for (const [a, b] of [[0.92, 0.38], [0.38, 0.92], [0.7, 0.7]]) this.solid([x - a * r, y0, z - b * r], [x + a * r, y0 + h, z + b * r], kind);
  }
  // Secrets (world/Secrets.js) in north-half coordinates; set K.secrets to the map's Secrets first.
  // For the south half (s = -1) the point-mirrored copy is added, its ids ending in "-s" (also the
  // ids in `triggers`), so every piece is written once: K.addSwitch({ id: 'book', ..., triggers: 'shelf' }).
  _secret(add, def) {
    const s = this.s, id = (x) => (s > 0 ? x : `${x}-s`);
    const d = { ...def, id: id(def.id) };
    for (const k of ['box', 'door', 'area']) if (def[k]) d[k] = this.mir(...def[k]);
    if (def.hinge) d.hinge = [def.hinge[0] * s, def.hinge[1] * s];
    if (def.travel) d.travel = [def.travel[0] * s, def.travel[1], def.travel[2] * s];
    if (def.pos) d.pos = [def.pos[0] * s, def.pos[1], def.pos[2] * s];
    if (def.triggers) d.triggers = [].concat(def.triggers).map(id);
    return this.secrets[add](d);
  }
  addSwitch(def) { return this._secret('addSwitch', def); }
  addPassage(def) { return this._secret('addPassage', def); }
  addTrap(def) { return this._secret('addTrap', def); }
  geo(key, g) { if (!this.view) return g; if (this.s < 0) g.rotateY(Math.PI); this.b.push(key, g); return g; }
  // A Blender model (ModelLib) placed at (x, y, z) in north-half coordinates, turned ry about y.
  // roles: model role -> [bucket key, colour, uv tile metres]. Its geometry joins the buckets like
  // any other piece (no extra draw calls) and gets baked light. False when the model is not loaded
  // (Node, failed download): the caller draws its procedural look then.
  // scale: [sx, sy, sz] applied first (in the model's own frame)
  model(name, x, y, z, roles, ry = 0, scale = null) {
    if (!this.view) return true;
    const parts = modelParts(name);
    if (!parts) return false;
    for (const [role, geo] of parts) {
      const r = roles[role];
      if (!r) continue;
      const g = geo.toNonIndexed();
      g.userData = {};
      if (scale) g.scale(...scale);
      if (ry) g.rotateY(ry);
      g.translate(x, y, z);
      worldUV(g, r[2] ?? 2);
      setColor(g, r[1]);
      this.geo(r[0], g);
    }
    return true;
  }
  // a box drawn with material `key`; solid unless o.solid === false
  box(min, max, key, col, o = {}) {
    if (o.solid !== false) this.solid(min, max, o.kind).finish = key;
    else if (!this.view && max[1]-min[1]<=.18 && max[0]-min[0]>.4 && max[2]-min[2]>.4) {
      const type=materialOf(key);
      if(type){
        const [a,b]=this.mir(min,max);
        (this.occ.floorFinishes??=[]).push({a,b,type});
      }
    }
    if (!this.view) return null;
    const g = boxAt(min, max, o.seg ?? 1);
    worldUV(g, o.uv ?? 2);
    setColor(g, col);
    return this.geo(key, g);
  }
}

// A flat quad from four corners (counter-clockwise seen from the front), with uv 0..1.
export function quad(a, b, c, d, uv = [0, 0, 1, 1]) {
  const [u0, v0, u1, v1] = uv;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1], 2));
  g.computeVertexNormals();
  return g;
}

const V3 = (a) => new THREE.Vector3(...a);
const facing = (a, b, c, want) => V3(b).sub(V3(a)).cross(V3(c).sub(V3(a))).dot(V3(want)) >= 0;
// The same quad, wound so that its normal points to the side of `want` (corners in either order).
export function face(a, b, c, d, want) { return facing(a, b, c, want) ? quad(a, b, c, d) : quad(a, d, c, b, [1, 0, 0, 1]); }
export function tri(a, b, c, want) {
  const [p, q, r] = facing(a, b, c, want) ? [a, b, c] : [a, c, b];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...p, ...q, ...r], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
  g.computeVertexNormals();
  return g;
}
// Turns a +z-facing geometry so that it faces (nx, 0, nz).
export const turn = (g, nx, nz) => g.rotateY(Math.atan2(nx, nz));

// Soft contact shadows and shade under roofs, from the collision boxes (for outdoor maps).
export function boxAO(boxes, { floorK = 0.4, roofK = 0.62 } = {}) {
  // Index footprints once, including the complete falloff of each shadow.
  const cells = new Map();
  const cell = v => Math.floor(v / 5);
  const key = (i, j) => i * 65536 + j;
  for (const b of boxes) {
    if (b.min.y >= 9) continue;
    const floor = b.min.y < 0.05, margin = floor ? 2.6 : 2;
    for (let i = cell(b.min.x - margin); i <= cell(b.max.x + margin); i++) {
      for (let j = cell(b.min.z - margin); j <= cell(b.max.z + margin); j++) {
        const id = key(i, j);
        if (!cells.has(id)) cells.set(id, { floor: [], raised: [] });
        const bin = cells.get(id);
        (floor ? bin.floor : bin.raised).push(b);
      }
    }
  }
  const ss = (a, b, t) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
  return (x, y, z, nx, ny) => {
    const bin = cells.get(key(cell(x), cell(z)));
    if (!bin) return ny < -0.5 ? 0.8 : 1;
    let f = 1;
    for (const b of bin.floor) {
      if (b.max.y <= y + 0.02 || y > b.max.y + 0.3) continue;
      const dx = Math.max(b.min.x - x, 0, x - b.max.x), dz = Math.max(b.min.z - z, 0, z - b.max.z);
      if (dx > 2.6 || dz > 2.6) continue;
      const d = Math.hypot(dx, dz), h = Math.min(3, b.max.y - Math.max(0, y));
      if (ny > 0.5) f *= 1 - floorK + floorK * ss(0, 0.35 + 0.3 * h, d);
      else if (d > 0.05) f *= 0.84 + 0.16 * ss(0, 0.4 + 0.3 * h, d + Math.max(0, y) * 0.5);
    }
    for (const b of bin.raised) {
      if (y >= b.min.y - 0.01) continue;
      const k = Math.min(x - b.min.x, b.max.x - x, z - b.min.z, b.max.z - z);
      if (k < -2) continue;
      f *= 1 - roofK * ss(-2, 2.5, k) * (1 - 0.4 * Math.max(0, y) / b.min.y);
    }
    if (ny < -0.5) f *= 0.8;
    return Math.max(0.1, f);
  };
}

// An upright quad of width w and height h centred on (x, y, z), facing +z (turn it afterwards).
export function panel(w, h, uv) {
  return quad([-w / 2, -h / 2, 0], [w / 2, -h / 2, 0], [w / 2, h / 2, 0], [-w / 2, h / 2, 0], uv);
}

// Bakes every lit bucket and builds one mesh per material. `unlit` keys are built without baking.
export function buildBuckets(group, B, M, bk, { cast = {}, unlit = [], order = {} } = {}) {
  for (const [key, list] of B.groups) {
    if (!M[key]) continue;
    if (unlit.includes(key)) {
      const m = B.build(group, key, M[key], { receive: false, cast: !!cast[key], renderOrder: order[key] });
      if (m && !cast[key]) m.castShadow = false;
      continue;
    }
    for (const g of list) bakeLight(g, bk);
    B.build(group, key, M[key], { cast: cast[key] ?? true, keep: ['aLight'], renderOrder: order[key] });
  }
}

// Sky dome that follows the camera (Game.render moves userData.sky).
export function skyDome(mat, r = 180) {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 16), mat);
  sky.name = 'sky';
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  return sky;
}

// Weather: points (snow) or short streaks (rain) filling a box; update(t) lets them fall and loop.
export function weather({ count, box: [x0, x1, y0, y1, z0, z1], speed, drift = 0, streak = 0, seed = 7, material }) {
  const rnd = lcg(seed), H = y1 - y0, pos = [];
  for (let i = 0; i < count; i++) {
    const x = x0 + rnd() * (x1 - x0), y = y0 + rnd() * H, z = z0 + rnd() * (z1 - z0);
    if (streak) pos.push(x, y, z, x + drift * 0.02, y - streak, z);
    else pos.push(x, y, z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const make = () => { const o = streak ? new THREE.LineSegments(g, material) : new THREE.Points(g, material); o.frustumCulled = false; return o; };
  const root = new THREE.Group();
  root.name = 'weather';
  const a = make(), b = make();
  root.add(a, b);
  const update = (t) => {
    const fall = (t * speed) % H;
    a.position.set(Math.sin(t * 0.3) * drift, -fall, Math.cos(t * 0.23) * drift * 0.5);
    b.position.set(a.position.x, H - fall, a.position.z);
  };
  update(0);
  return { root, update };
}

// Merges non-indexed geometries with position / normal / uv / color into one.
export function mergeGeos(geos) {
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const out = new THREE.BufferGeometry(), A = { position: 3, normal: 3, uv: 2, color: 3 };
  for (const [k, w] of Object.entries(A)) {
    const arr = new Float32Array(n * w); let o = 0;
    for (const g of geos) { arr.set(g.attributes[k].array, o); o += g.attributes[k].array.length; }
    out.setAttribute(k, new THREE.BufferAttribute(arr, w));
  }
  return out;
}

// Light beams (headlights, spotlights, sunbeams): open cones with soft edges, additive, one draw
// call. beams: [{ p: Vector3 (lamp), d: unit Vector3, L: length, r0: radius at the lamp, R: far radius, col: Color }]
export function beamMesh(beams) {
  const geos = beams.map(({ p, d, L, R, r0 = 0.07, col }) => {
    const g = new THREE.CylinderGeometry(r0, R, L, 18, 1, true).translate(0, -L / 2, 0);   // uv.y = 1 at the lamp
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), d)).translate(p.x, p.y, p.z);
    return setColor(g.toNonIndexed(), col.getHex());
  });
  const mat = new THREE.ShaderMaterial({
    vertexShader: 'varying float vT; varying vec3 vN; varying vec3 vV; varying vec3 vC;\nvoid main() { vT = uv.y; vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying float vT; varying vec3 vN; varying vec3 vV; varying vec3 vC;\nvoid main() { float e = abs(dot(vN, vV)); float a = pow(vT, 1.6) * pow(e, 2.2); gl_FragColor = vec4(vC * a, 1.0); }',
    vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(geos.length ? mergeGeos(geos) : new THREE.BufferGeometry(), mat);
  m.renderOrder = 3; m.frustumCulled = false; m.name = 'beams';
  return m;
}
