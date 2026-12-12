// Scenery outside a map's field (looks only: no hitboxes, no paint): ground that runs on to the
// horizon and rises into hills, plus one instanced mesh of trees (or any other shape) on it, so a
// large map sits in a landscape instead of floating as a square over the sky.
import * as THREE from 'three';

const lcg = (seed) => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };

// opts:
//   hx, hz       half size of the field (the backdrop starts a few metres outside it)
//   ground       colour next to the field, far: colour of the far hills
//   hill         height of the far hills (m), seed
//   tree         BufferGeometry with position / normal / color, standing on y = 0
//   trees        how many, treeTint(r, color) sets each tree's tint (r: random 0..1 source)
//   skip(x, z)   true where no tree may stand (lakes, roads)
//   y            ground height at the field edge (default -0.05: just under the field floor)
export function backdrop({ hx, hz, ground = 0x2f4a2a, far = 0x4d6a7a, hill = 40, seed = 7, tree = null, trees = 1800,
  treeTint = null, skip = () => false, y = -0.05, emissive = 0x000000, emissiveIntensity = 0 } = {}) {
  const root = new THREE.Group();
  root.name = 'backdrop';
  const r = lcg(seed);
  const edge = (x, z) => Math.hypot(Math.max(0, Math.abs(x) - hx), Math.max(0, Math.abs(z) - hz));
  const heightAt = (x, z) => {
    const d = edge(x, z);
    if (d < 4) return y;
    const n = Math.sin(x * 0.021 + seed) * Math.cos(z * 0.017 - 0.4) + 0.5 * Math.sin(x * 0.047 + z * 0.039);
    const k = Math.max(0, (d - 4) / 260);
    return y + Math.min(1, (d - 4) / 30) * 1.2 * (1 + n) + k * k * hill * (1 + 0.5 * n);
  };
  // one big plane under everything: the field covers its middle, outside it bends into hills
  const g = new THREE.PlaneGeometry(1000, 1000, 120, 120);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position, cols = [], c0 = new THREE.Color(ground), c1 = new THREE.Color(far), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    // vertices inside the field drop well below the floor: never seen, never z-fight with it
    pos.setY(i, edge(x, z) < 2 ? y - 3 : heightAt(x, z));
    c.copy(c0).lerp(c1, Math.min(1, Math.max(0, (edge(x, z) - 60) / 220)));
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, emissive, emissiveIntensity });
  const land = new THREE.Mesh(g, mat);
  land.name = 'backdrop_ground';
  root.add(land);

  if (tree) {
    const spots = [];
    for (let guard = 0; spots.length < trees && guard < trees * 20; guard++) {
      const a = r() * Math.PI * 2, d = 8 + Math.pow(r(), 0.75) * 190;
      // spread around the rectangle: start from the field's edge in direction a
      const ex = Math.cos(a), ez = Math.sin(a);
      const t = Math.min(hx / Math.max(1e-6, Math.abs(ex)), hz / Math.max(1e-6, Math.abs(ez)));
      const x = ex * (t + d), z = ez * (t + d);
      if (edge(x, z) < 6 || skip(x, z) || r() < 0.1) continue;
      spots.push([x, z]);
    }
    const mesh = new THREE.InstancedMesh(tree, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, emissive, emissiveIntensity }), spots.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    spots.forEach(([x, z], i) => {
      const k = 0.8 + r() * 0.9;
      q.setFromAxisAngle(up, r() * 6.28);
      s.set(k * (0.85 + r() * 0.3), k, k * (0.85 + r() * 0.3));
      m.compose(p.set(x, heightAt(x, z) - 0.3, z), q, s);
      mesh.setMatrixAt(i, m);
      if (treeTint) treeTint(r, col); else { const v = 0.72 + r() * 0.5; col.setRGB(v, v, v); }
      mesh.setColorAt(i, col);
    });
    mesh.frustumCulled = false;
    mesh.name = 'backdrop_trees';
    root.add(mesh);
  }
  root.traverse((o) => { o.castShadow = false; o.receiveShadow = false; o.userData.backdrop = true; });
  return root;
}

// A plain tree shape for backdrop(): trunk plus stacked cones (conifer) or blobs (broadleaf).
export function treeShape(kind = 'conifer', { trunk = 0x4a3a2a, leaf = 0x2f4c2c } = {}) {
  const parts = [];
  const tg = new THREE.CylinderGeometry(0.22, 0.32, 4, 6);
  tg.translate(0, 2, 0);
  parts.push([tg, trunk]);
  if (kind === 'conifer') {
    for (let i = 0; i < 4; i++) {
      const f = 1 - i / 4, cone = new THREE.ConeGeometry(2.6 * f + 0.6, 4.2, 8, 1);
      cone.translate(0, 3.2 + i * 2.3, 0);
      parts.push([cone, leaf]);
    }
  } else {
    for (const [x, yy, z, rr] of [[0, 5.6, 0, 2.6], [1.2, 4.8, 0.6, 1.8], [-1.1, 5.0, -0.5, 1.9], [0.2, 6.8, -0.3, 1.7]]) {
      const b = new THREE.IcosahedronGeometry(rr, 1);
      b.translate(x, yy, z);
      parts.push([b, leaf]);
    }
  }
  return mergeColored(parts);
}

// [geometry, hex] pairs -> one non-indexed geometry with position / normal / color
export function mergeColored(parts) {
  const ps = [], ns = [], cs = [], c = new THREE.Color();
  for (const [g0, hex] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    if (!g.attributes.normal) g.computeVertexNormals();
    c.set(hex);
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      ps.push(p.getX(i), p.getY(i), p.getZ(i));
      ns.push(n.getX(i), n.getY(i), n.getZ(i));
      const shade = 0.75 + 0.25 * Math.min(1, Math.max(0, p.getY(i) / 10));
      cs.push(c.r * shade, c.g * shade, c.b * shade);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(ns, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3));
  return out;
}
