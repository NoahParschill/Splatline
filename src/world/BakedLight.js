// Baked per-vertex light for static map geometry (computed once when a map view is built).
// aLight.rgb = irradiance from fixed lamps (added to the indirect light, like a light map),
// aLight.a   = ambient occlusion (scales hemisphere / ambient light).
// Real-time lights (sun through grates, the few point lights) still light these surfaces normally.
import * as THREE from 'three';
import { segmentAABB } from '../core/math.js';

// lamps: [{ pos: Vector3, color: hex, power, range, wrap?, k? (falloff, default 0.6), los? (false: no shadow test),
//          aoScale? (light also darkened by the occlusion: x ao(...) * aoScale, at most 1),
//          dir?, cone? [cos outer, cos inner] (spot lamp: light only inside the cone around dir) }],
// boxes: occluder boxes (light is blocked by them)
// ao(x, y, z, nx, ny, nz) -> 0..1, extra(x, y, z, nx, ny, nz, out Color) adds light (e.g. wet sheen)
// Lamp and blocker arrays stay fixed during a static map bake. Keep the
// preparation local to that build so changing arenas releases the cache.
const prepared = new WeakMap();
function prepareLamps(context, lamps, boxes) {
  const cached = prepared.get(context);
  if (cached && cached.lamps === lamps && cached.boxes === boxes && cached.count === lamps.length) return cached.list;
  const list = lamps.map((l) => {
    const c = new THREE.Color(l.color);
    const r = l.range;
    const near = l.los === false ? [] : boxes.filter((b) => b.max.x > l.pos.x - r && b.min.x < l.pos.x + r && b.max.z > l.pos.z - r && b.min.z < l.pos.z + r && b.max.y > l.pos.y - r && b.min.y < l.pos.y + r);
    // spot lamps: dir (unit vector) and cone [cos outer, cos inner] fade the light outside the cone
    const cone = l.cone || [0, 1];
    return { p: l.pos, c, power: l.power, r, near, wrap: l.wrap ?? 0.3, k: l.k ?? 0.6, aoScale: l.aoScale ?? 0, dir: l.dir || null, co: cone[0], ci: cone[1] };
  });
  prepared.set(context, { lamps, boxes, count: lamps.length, list });
  return list;
}

export function bakeLight(geo, context = {}) {
  const { lamps = [], boxes = [], ao = () => 1, extra = null } = context;
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const n = pos.count;
  const out = new Float32Array(n * 4);
  const L = prepareLamps(context, lamps, boxes);
  const a = new THREE.Vector3(), s = new THREE.Vector3(), cache = new Map(), col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
    // shared corners are baked once: numeric key per position (cm), then per normal (0.1 steps)
    const pk = ((Math.round(x * 100) + 30000) * 60001 + Math.round(z * 100) + 30000) * 20000 + Math.round(y * 100) + 5000;
    const nk = (Math.round(nx * 10) + 10) * 441 + (Math.round(ny * 10) + 10) * 21 + Math.round(nz * 10) + 10;
    let slot = cache.get(pk), v = null;
    if (slot) for (let k = 0; k < slot.length; k += 2) if (slot[k] === nk) { v = slot[k + 1]; break; }
    if (!v) {
      col.setRGB(0, 0, 0);
      const occl = ao(x, y, z, nx, ny, nz);
      a.set(x + nx * 0.06, y + ny * 0.06, z + nz * 0.06);
      for (const l of L) {
        const dx = l.p.x - a.x, dy = l.p.y - a.y, dz = l.p.z - a.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > l.r * l.r) continue;
        const d = Math.sqrt(d2);
        const lam = (dx * nx + dy * ny + dz * nz) / d;
        const face = l.wrap + (1 - l.wrap) * Math.max(0, lam);
        if (face <= 0) continue;
        let spot = 1;
        if (l.dir) {
          const sd = -(dx * l.dir.x + dy * l.dir.y + dz * l.dir.z) / d;
          if (sd <= l.co) continue;
          spot = Math.min(1, (sd - l.co) / (l.ci - l.co)); spot *= spot;
        }
        const q = d / l.r, win = Math.max(0, 1 - q * q * q * q);
        const att = spot * (win * win) / (1 + d2 * l.k) * (l.aoScale ? Math.min(1, occl * l.aoScale) : 1);
        if (att * face * l.power < 0.004) continue;
        // start the shadow ray a little towards the lamp: vertices in a corner touch the next wall
        s.set(a.x + dx / d * 0.08, a.y + dy / d * 0.08, a.z + dz / d * 0.08);
        let seen = true;
        for (const b of l.near) { const t = segmentAABB(s, l.p, b.min, b.max); if (t >= 0 && t < 0.999) { seen = false; break; } }
        if (!seen) continue;
        col.r += l.c.r * l.power * att * face; col.g += l.c.g * l.power * att * face; col.b += l.c.b * l.power * att * face;
      }
      if (extra) extra(x, y, z, nx, ny, nz, col);
      v = [col.r, col.g, col.b, occl];
      if (slot) slot.push(nk, v); else cache.set(pk, [nk, v]);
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
  float cavity = clamp(vLight.a, 0.0, 1.0);
  irradiance = irradiance * cavity * mix(0.74, 1.0, cavity) + vLight.rgb * bakeGain;`);
  };
  material.customProgramCacheKey = () => `baked1|${prevKey.call(material)}`;
  material.needsUpdate = true;
  return material;
}
