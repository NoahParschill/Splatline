// Shared building blocks of the point-symmetric maps (Playroom, Frostpass, Night Market).
// Each piece is described once in north-half coordinates (z > 0, ALPHA's side); the same call
// yields its collision box (sim) and its look (view). For the south half (s = -1) boxes are
// mirrored through the centre and geometry is turned 180 degrees about y (text stays readable).
import * as THREE from 'three';
import { Buckets, boxAt, setColor, worldUV, lcg } from './ViewKit.js';
import { bakeLight } from './BakedLight.js';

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
  solid(min, max, kind = kindOf(min, max)) { const [a, b] = this.mir(min, max); this.occ.add(new THREE.Vector3(...a), new THREE.Vector3(...b), kind); }
  round(x, z, r, h) { this.occ.addCentered(x * this.s, z * this.s, r * 2, h, r * 2, 'can'); }
  geo(key, g) { if (!this.view) return g; if (this.s < 0) g.rotateY(Math.PI); this.b.push(key, g); return g; }
  // a box drawn with material `key`; solid unless o.solid === false
  box(min, max, key, col, o = {}) {
    if (o.solid !== false) this.solid(min, max, o.kind);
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
  const floor = boxes.filter((b) => b.min.y < 0.05);
  const raised = boxes.filter((b) => b.min.y >= 0.05 && b.min.y < 9);
  const ss = (a, b, t) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
  return (x, y, z, nx, ny) => {
    let f = 1;
    for (const b of floor) {
      if (b.max.y <= y + 0.02 || y > b.max.y + 0.3) continue;
      const dx = Math.max(b.min.x - x, 0, x - b.max.x), dz = Math.max(b.min.z - z, 0, z - b.max.z);
      if (dx > 2.6 || dz > 2.6) continue;
      const d = Math.hypot(dx, dz), h = Math.min(3, b.max.y - Math.max(0, y));
      if (ny > 0.5) f *= 1 - floorK + floorK * ss(0, 0.35 + 0.3 * h, d);
      else if (d > 0.05) f *= 0.84 + 0.16 * ss(0, 0.4 + 0.3 * h, d + Math.max(0, y) * 0.5);
    }
    for (const b of raised) {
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
