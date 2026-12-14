// Small geometry helpers shared by the map views: vertex colours, world-scaled UVs, boxes, and
// buckets that merge everything drawn with one material into a single mesh (one draw call).
import * as THREE from 'three';
import { indexBatch } from './StaticMesh.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function setColor(geo, hexOrFn) {
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  const c = new THREE.Color();
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  for (let i = 0; i < n; i++) {
    if (typeof hexOrFn === 'function') hexOrFn(c, pos.getX(i), pos.getY(i), pos.getZ(i), nor ? nor.getY(i) : 0, i);
    else c.set(hexOrFn);
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

// World-scaled box mapping (texture tiles keep their real size on every face).
export function worldUV(geo, sizeU, sizeV = sizeU, { vFromHeight = 0, topV = null } = {}) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i));
    let u, v;
    if (ny > 0.5) { u = x / sizeU; v = topV !== null ? topV : z / sizeV; }
    else {
      u = (nx > 0.5 ? z : x) / sizeU;
      v = vFromHeight ? y / vFromHeight : y / sizeV;
    }
    uv[i * 2] = u; uv[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

// Axis-aligned box from min/max corners (arrays), optionally subdivided about every `seg` metres
// (finer vertices for baked light).
export function boxAt(min, max, seg = 0) {
  const sx = max[0] - min[0], sy = max[1] - min[1], sz = max[2] - min[2];
  const n = (s) => (seg ? Math.max(1, Math.round(s / seg)) : 1);
  return new THREE.BoxGeometry(sx, sy, sz, n(sx), n(sy), n(sz)).translate((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
}

// Removes the faces of a box geometry whose normal matches one of `drop` ('px','nx','py','ny','pz','nz').
// Faces that can never be seen (against a wall, under a slab) cost nothing then.
export function dropFaces(geo, drop) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.attributes.position, nor = g.attributes.normal;
  const keep = [];
  const want = new Set(drop);
  const key = (x, y, z) => (x > 0.5 ? 'px' : x < -0.5 ? 'nx' : y > 0.5 ? 'py' : y < -0.5 ? 'ny' : z > 0.5 ? 'pz' : 'nz');
  for (let t = 0; t < pos.count; t += 3) if (!want.has(key(nor.getX(t), nor.getY(t), nor.getZ(t)))) keep.push(t);
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(g.attributes)) {
    const a = g.attributes[name], arr = new Float32Array(keep.length * 3 * a.itemSize);
    keep.forEach((t, k) => { for (let v = 0; v < 3 * a.itemSize; v++) arr[k * 3 * a.itemSize + v] = a.array[t * a.itemSize + v]; });
    out.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize));
  }
  return out;
}

// Geometry grouped by material key; build() merges each group into one mesh.
// Pieces are modelled flush (a door frame against the wall's end, slats against the bed frame):
// faces of two pieces in exactly the same plane flicker (z-fighting). Every piece grows a little
// about its centre, smaller pieces more (1 mm for a big wall, up to 8 mm for small details),
// so the detail always wins; flat pieces (posters, panels) move 4-10 mm along their normal.
const _bb = new THREE.Box3(), _c = new THREE.Vector3(), _sz = new THREE.Vector3();
export function unshare(g, bias = 0) {
  const p = g.attributes.position;
  if (!p || !p.count) return g;
  _bb.setFromBufferAttribute(p); _bb.getCenter(_c); _bb.getSize(_sz);
  const flat = Math.min(_sz.x, _sz.y, _sz.z) < 1e-4;
  if (flat) {
    const n = g.attributes.normal;
    if (!n) return g;
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < n.count; i++) { nx += n.getX(i); ny += n.getY(i); nz += n.getZ(i); }
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-6) return g;   // double-sided: leave it
    const area = Math.max(1e-6, _sz.x * _sz.y + _sz.y * _sz.z + _sz.x * _sz.z);
    const o = 0.004 + bias + 0.006 * Math.min(1, Math.max(0, (2 - Math.log10(area)) / 5));   // small panels further out
    g.translate((nx / l) * o, (ny / l) * o, (nz / l) * o);
    return g;
  }
  const vol = Math.max(1e-6, _sz.x * _sz.y * _sz.z);
  // 100 m³: 1 mm, 1 m³: 3.8 mm, 0.001 m³: 8 mm; never more than a fifth of the thinnest side
  const e = Math.min(0.001 + 0.007 * Math.min(1, Math.max(0, (2 - Math.log10(vol)) / 5)), 0.2 * Math.min(_sz.x, _sz.y, _sz.z)) + bias;
  const kx = (_sz.x + 2 * e) / Math.max(_sz.x, 1e-4), ky = (_sz.y + 2 * e) / Math.max(_sz.y, 1e-4), kz = (_sz.z + 2 * e) / Math.max(_sz.z, 1e-4);
  const a = p.array;
  for (let i = 0; i < a.length; i += 3) {
    a[i] = _c.x + (a[i] - _c.x) * kx; a[i + 1] = _c.y + (a[i + 1] - _c.y) * ky; a[i + 2] = _c.z + (a[i + 2] - _c.z) * kz;
  }
  p.needsUpdate = true;
  return g;
}

// a fixed small extra per material bucket: two equal pieces of different materials still differ
export function keyBias(key) { let h = 7; for (const c of String(key)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return (h % 5) * 0.0009; }

export class Buckets {
  constructor() { this.groups = new Map(); }
  push(key, geo) {
    if (!this.groups.has(key)) this.groups.set(key, []);
    this.groups.get(key).push(geo.index ? geo.toNonIndexed() : geo);
    return geo;
  }
  has(key) { return (this.groups.get(key) || []).length > 0; }
  // opts: { cast, receive, renderOrder, keep: extra attribute names to keep }
  build(group, key, mat, opts = {}) {
    const list = this.groups.get(key);
    if (!list || !list.length) return null;
    for (const g of list) {
      if (!g.attributes.color && mat.vertexColors) setColor(g, 0xffffff);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      if (!g.attributes.normal) g.computeVertexNormals();
    }
    const keep = ['position', 'normal', 'uv', ...(mat.vertexColors ? ['color'] : []), ...(opts.keep || [])];
    for (const g of list) for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k);
    if (!opts.exact) { const bias = keyBias(key); for (const g of list) unshare(g, bias); }
    const m = new THREE.Mesh(indexBatch(mergeGeometries(list)), mat);
    m.name = key;
    m.castShadow = !!opts.cast; m.receiveShadow = opts.receive !== false;
    if (opts.renderOrder !== undefined) m.renderOrder = opts.renderOrder;
    group.add(m);
    return m;
  }
}

// Frees the geometries of a built map view (materials are shared and kept).
export function disposeView(group) {
  group.traverse((o) => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); });   // Blender models stay loaded
}

// Canvas texture helper for the map modules (browser only; null in Node).
export function canvasTexture(w, h, draw, { srgb = true, repeat = true, aniso = 8 } = {}) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}

export function lcg(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
