// Close contact is smaller than the spacing of most floor vertices. Rasterize the static
// footprints once, in the same XZ space as paint, so decals and tiles share the same shade.
import * as THREE from 'three';

export function groundShade(rect, boxes) {
  const { minX, maxX, minZ, maxZ } = rect;
  const density = Math.min(12, 1024 / Math.max(maxX - minX, maxZ - minZ));
  const w = Math.ceil((maxX - minX) * density), h = Math.ceil((maxZ - minZ) * density);
  const sx = w / (maxX - minX), sz = h / (maxZ - minZ);
  const pixels = new Uint8Array(w * h).fill(255);
  for (const { min, max, kind, off } of boxes) {
    if (off !== undefined || kind === 'net' || min.y > 0.08 || max.y < 0.12) continue;
    const radius = 0.23 + 0.32 * Math.min(2.4, max.y);
    const x0 = Math.max(0, Math.floor((min.x - radius - minX) * sx));
    const x1 = Math.min(w, Math.ceil((max.x + radius - minX) * sx));
    const z0 = Math.max(0, Math.floor((min.z - radius - minZ) * sz));
    const z1 = Math.min(h, Math.ceil((max.z + radius - minZ) * sz));
    for (let j = z0; j < z1; j++) {
      const z = minZ + (j + 0.5) / sz, dz = Math.max(0, min.z - z, z - max.z);
      for (let i = x0; i < x1; i++) {
        const x = minX + (i + 0.5) / sx, dx = Math.max(0, min.x - x, x - max.x);
        const k = Math.max(0, 1 - Math.sqrt(dx * dx + dz * dz) / radius);
        // Take the darkest sample, never stack shadows where several boxes describe one prop.
        const index = j * w + i;
        pixels[index] = Math.min(pixels[index], 255 - 152 * k * k);
      }
    }
  }
  const map = new THREE.DataTexture(pixels, w, h, THREE.RedFormat);
  map.name = 'ground-contact';
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}
