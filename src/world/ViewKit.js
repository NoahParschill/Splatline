// Small geometry helpers shared by the map views: vertex colours, world-scaled UVs, boxes, and
// buckets that merge everything drawn with one material into a single mesh (one draw call).
import * as THREE from 'three';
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
    const m = new THREE.Mesh(mergeGeometries(list), mat);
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
