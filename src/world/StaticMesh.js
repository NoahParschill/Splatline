import * as THREE from 'three';

// Index only the final static batches. Hard normals, projected UVs, baked light
// and vertex colours must all match before two triangle corners can share data.
export function indexBatch(geo) {
  const pos = geo.attributes.position, count = pos.count;
  if (geo.index || count < 384 || geo.groups.length || Object.keys(geo.morphAttributes).length) return geo;
  const attrs = Object.values(geo.attributes);
  if (attrs.some(a => a.isInterleavedBufferAttribute || a.count !== count || !(a.array instanceof Float32Array))) return geo;
  const words = new Uint32Array(pos.array.buffer, pos.array.byteOffset, count * 3);
  const mask = 2 ** Math.ceil(Math.log2(count)) - 1;
  const heads = new Uint32Array(mask + 1), links = new Uint32Array(count);
  const indices = new Uint32Array(count);
  let size = 0;
  outer: for (let i = 0; i < count; ++i) {
    const j = i * 3;
    let hash = Math.imul(words[j], 73856093) ^ Math.imul(words[j+1], 19349663) ^ Math.imul(words[j+2], 83492791);
    hash = (hash ^ (hash >>> 16)) & mask;
    candidate: for (let h = heads[hash]; h; h = links[h-1]) {
      const k = h - 1;
      for (const a of attrs) {
        const n = a.itemSize, data = a.array;
        for (let c = 0; c < n; c++) if (data[k*n+c] !== data[i*n+c]) continue candidate;
      }
      indices[i] = indices[k];
      continue outer;
    }
    links[i] = heads[hash];
    heads[hash] = i + 1;
    indices[i] = size++;
  }
  if (size > count * .86) return geo;
  for (const [key, a] of Object.entries(geo.attributes)) {
    const n = a.itemSize, out = new Float32Array(size*n);
    let next = 0;
    for (let i = 0; i < count; i++) {
      if (indices[i] !== next) continue;
      for (let c = 0; c < n; c++) out[next*n+c] = a.array[i*n+c];
      next++;
    }
    geo.setAttribute(key, new THREE.BufferAttribute(out, n, a.normalized));
  }
  return geo.setIndex(new THREE.BufferAttribute(size < 65535 ? new Uint16Array(indices) : indices, 1));
}
