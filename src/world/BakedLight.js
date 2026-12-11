// Baked per-vertex light for static map geometry (computed once when a map view is built).
// aLight.rgb = irradiance from fixed lamps (added to the indirect light, like a light map),
// aLight.a   = ambient occlusion (scales hemisphere / ambient light).
// Real-time lights (sun through grates, the few point lights) still light these surfaces normally.
import * as THREE from 'three';
import { segmentAABB } from '../core/math.js';

// lamps: [{ pos: Vector3, color: hex, power, range }], boxes: occluder boxes (light is blocked by them)
// ao(x, y, z, nx, ny, nz) -> 0..1, extra(x, y, z, nx, ny, nz, out Color) adds light (e.g. wet sheen)
export function bakeLight(geo, { lamps = [], boxes = [], ao = () => 1, extra = null } = {}) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const n = pos.count;
  const out = new Float32Array(n * 4);
  const L = lamps.map((l) => {
    const c = new THREE.Color(l.color);
    const r = l.range;
    const near = boxes.filter((b) => b.max.x > l.pos.x - r && b.min.x < l.pos.x + r && b.max.z > l.pos.z - r && b.min.z < l.pos.z + r && b.max.y > l.pos.y - r && b.min.y < l.pos.y + r);
    return { p: l.pos, c, power: l.power, r, near, wrap: l.wrap ?? 0.3 };
  });
  const a = new THREE.Vector3(), cache = new Map(), col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
    const key = `${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)},${nx.toFixed(1)},${ny.toFixed(1)},${nz.toFixed(1)}`;
    let v = cache.get(key);
    if (!v) {
      col.setRGB(0, 0, 0);
      a.set(x + nx * 0.06, y + ny * 0.06, z + nz * 0.06);
      for (const l of L) {
        const dx = l.p.x - a.x, dy = l.p.y - a.y, dz = l.p.z - a.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > l.r * l.r) continue;
        const d = Math.sqrt(d2);
        const lam = (dx * nx + dy * ny + dz * nz) / d;
        const face = l.wrap + (1 - l.wrap) * Math.max(0, lam);
        if (face <= 0) continue;
        const q = d / l.r, win = Math.max(0, 1 - q * q * q * q);
        const att = (win * win) / (1 + d2 * 0.6);
        if (att * face * l.power < 0.004) continue;
        let seen = true;
        for (const b of l.near) { const t = segmentAABB(a, l.p, b.min, b.max); if (t >= 0 && t < 0.999) { seen = false; break; } }
        if (!seen) continue;
        col.r += l.c.r * l.power * att * face; col.g += l.c.g * l.power * att * face; col.b += l.c.b * l.power * att * face;
      }
      if (extra) extra(x, y, z, nx, ny, nz, col);
      v = [col.r, col.g, col.b, ao(x, y, z, nx, ny, nz)];
      cache.set(key, v);
    }
    out.set(v, i * 4);
  }
  geo.setAttribute('aLight', new THREE.BufferAttribute(out, 4));
  return geo;
}

// Lets a MeshStandardMaterial read aLight. Chains with other onBeforeCompile patches (floor paint).
export function bakedMaterial(material, gain = 1) {
  if (material.userData.baked) return material;
  material.userData.baked = true;
  const prev = material.onBeforeCompile, prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = (sh, r) => {
    prev.call(material, sh, r);
    sh.uniforms.bakeGain = { value: gain };
    sh.vertexShader = 'attribute vec4 aLight;\nvarying vec4 vLight;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLight = aLight;');
    sh.fragmentShader = 'uniform float bakeGain;\nvarying vec4 vLight;\n' + sh.fragmentShader.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
  irradiance = irradiance * vLight.a + vLight.rgb * bakeGain;`);
  };
  material.customProgramCacheKey = () => `baked1|${prevKey.call(material)}`;
  material.needsUpdate = true;
  return material;
}
