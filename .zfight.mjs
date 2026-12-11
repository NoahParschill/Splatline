// Z-fighting audit: visible faces that lie in the same plane and overlap (they flicker).
// usage: node .zfight.mjs <map> [minArea m²]
import * as THREE from 'three';
const ROOT = 'file:///home/user/splatline/src/';
const { createArena, buildArenaView } = await import(ROOT + 'world/Arena.js');
const { createMaterials } = await import(ROOT + 'world/Materials.js');
const map = process.argv[2];
{ // Blender models, as the browser loads them
  const fs = await import('node:fs');
  const { parseModelLib } = await import(ROOT + 'world/ModelLib.js');
  for (const f of fs.readdirSync('/home/user/splatline/assets/models')) if (f.endsWith('.glb') && !(process.env.NOGLB || '').includes(f)) {
    const b = fs.readFileSync('/home/user/splatline/assets/models/' + f);
    await parseModelLib(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  }
}
const SKIP = new Set(['leaf', 'leaves', 'frond', 'foliage', 'needles', 'fire', 'flame', 'sky', 'water', 'fall', 'sea', 'foam', 'skyglass', 'laser', 'glow', 'beam', 'beams', 'fog', 'decal', 'paint-layer', 'grass', 'mist', 'shadow', 'smoke', 'spark', 'stars', 'crystal', 'robot', 'holo']);
const arena = createArena(map);
const origWarn = console.warn; console.warn = () => {};
let mats = {}; try { mats = createMaterials(); } catch (e) { mats = {}; }
const view = buildArenaView(arena, mats);
console.warn = origWarn;
view.updateMatrixWorld(true);
// collect triangles in world space
const tris = [];   // [ax,ay,az,bx,by,bz,cx,cy,cz,keyIndex]
const keys = []; let objN = 0;
view.traverse((o) => {
  if (!o.isMesh || !o.visible) return;
  if (o.material?.transparent) return;
  const key = o.name || o.material?.name || 'mesh';
  if (SKIP.has(key)) return;
  const g = o.geometry, p = g.attributes.position;
  if (!p) return;
  const ki = keys.push(key + ':' + (o.material?.name || o.material?.uuid?.slice(0, 4))) - 1; const oid = ++objN;
  const idx = g.index ? g.index.array : null;
  const n = idx ? idx.length : p.count;
  const v = new THREE.Vector3();
  const mats = [];
  if (o.isInstancedMesh) { const im = new THREE.Matrix4(); for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, im); mats.push(o.matrixWorld.clone().multiply(im)); } }
  else mats.push(o.matrixWorld);
  for (const M of mats) {
    const get = (i) => { v.fromBufferAttribute(p, i).applyMatrix4(M); return [v.x, v.y, v.z]; };
    for (let i = 0; i < n; i += 3) {
      const a = get(idx ? idx[i] : i), b = get(idx ? idx[i + 1] : i + 1), c = get(idx ? idx[i + 2] : i + 2);
      tris.push([...a, ...b, ...c, ki, oid * 100000 + mats.indexOf(M)]);
    }
  }
});
const minArea = Number(process.argv[3] || 0.003);
const GAP = Number(process.env.GAP || 0.001), SAME = !!process.env.SAME;   // faces closer than 1 mm flicker at 20 m
// bucket triangles by plane (normal + distance), z-fighting needs (nearly) the same plane
const planes = new Map();
const nrm = (t) => {
  const ux = t[3] - t[0], uy = t[4] - t[1], uz = t[5] - t[2], vx = t[6] - t[0], vy = t[7] - t[1], vz = t[8] - t[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
  return l < 1e-9 ? null : [nx / l, ny / l, nz / l, l / 2];
};
const D = 0.006;
tris.forEach((t, i) => {
  const n = nrm(t); if (!n || n[3] < 1e-5) return;
  t.n = n; t.d = n[0] * t[0] + n[1] * t[1] + n[2] * t[2];
  const k = `${Math.round(n[0] * 50)},${Math.round(n[1] * 50)},${Math.round(n[2] * 50)}`;
  const kd = Math.floor(t.d / D);
  for (const dd of [kd - 1, kd, kd + 1]) { const key = `${k}|${dd}`; let l = planes.get(key); if (!l) planes.set(key, (l = [])); l.push(i); }
});
// 2D overlap area of two triangles in a plane (Sutherland-Hodgman clipping)
function proj(t, ax) { const [a, b] = ax; return [[t[a], t[b]], [t[3 + a], t[3 + b]], [t[6 + a], t[6 + b]]]; }
function area(P) { let s = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; s += p[0] * q[1] - q[0] * p[1]; } return s / 2; }
function clip(subject, clipPoly) {
  let out = subject;
  const ccw = area(clipPoly) > 0;
  for (let i = 0; i < clipPoly.length && out.length; i++) {
    const A = clipPoly[i], B = clipPoly[(i + 1) % clipPoly.length];
    const side = (p) => { const s = (B[0] - A[0]) * (p[1] - A[1]) - (B[1] - A[1]) * (p[0] - A[0]); return ccw ? s : -s; };
    const inp = out; out = [];
    for (let j = 0; j < inp.length; j++) {
      const P = inp[j], Q = inp[(j + 1) % inp.length], sp = side(P), sq = side(Q);
      if (sp >= 0) out.push(P);
      if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); out.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]); }
    }
  }
  return out;
}
// spatial hash of all triangles (0.5 m cells) for the "is this spot covered by something?" test
const HC = 0.5, hash = new Map();
tris.forEach((t, i) => {
  const lo = [0, 1, 2].map((k) => Math.floor(Math.min(t[k], t[3 + k], t[6 + k]) / HC)), hi = [0, 1, 2].map((k) => Math.floor(Math.max(t[k], t[3 + k], t[6 + k]) / HC));
  if ((hi[0] - lo[0] + 1) * (hi[1] - lo[1] + 1) * (hi[2] - lo[2] + 1) > 4000) return;
  for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const k = `${x},${y},${z}`; let l = hash.get(k); if (!l) hash.set(k, (l = [])); l.push(i); }
});
// a short ray off the surface: does it hit anything within 3 cm? (then the spot is hidden)
function covered(o, d) {
  const k = `${Math.floor(o[0] / HC)},${Math.floor(o[1] / HC)},${Math.floor(o[2] / HC)}`;
  for (const i of hash.get(k) || []) {
    const T = tris[i];
    const e1 = [T[3] - T[0], T[4] - T[1], T[5] - T[2]], e2 = [T[6] - T[0], T[7] - T[1], T[8] - T[2]];
    const pv = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
    const det = e1[0] * pv[0] + e1[1] * pv[1] + e1[2] * pv[2];
    if (Math.abs(det) < 1e-12) continue;
    const inv = 1 / det, tv = [o[0] - T[0], o[1] - T[1], o[2] - T[2]];
    const u = (tv[0] * pv[0] + tv[1] * pv[1] + tv[2] * pv[2]) * inv; if (u < -1e-6 || u > 1 + 1e-6) continue;
    const q = [tv[1] * e1[2] - tv[2] * e1[1], tv[2] * e1[0] - tv[0] * e1[2], tv[0] * e1[1] - tv[1] * e1[0]];
    const w = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) * inv; if (w < -1e-6 || u + w > 1 + 1e-6) continue;
    const tt = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) * inv;
    if (tt > 0 && tt < 0.03) return true;
  }
  return false;
}
const found = new Map(), done = new Set();
for (const list of planes.values()) {
  if (list.length < 2) continue;
  const bb = list.map((i) => { const t = tris[i]; return [Math.min(t[0], t[3], t[6]), Math.max(t[0], t[3], t[6]), Math.min(t[1], t[4], t[7]), Math.max(t[1], t[4], t[7]), Math.min(t[2], t[5], t[8]), Math.max(t[2], t[5], t[8])]; });
  const order = list.map((_, j) => j).sort((a, b) => bb[a][0] - bb[b][0]);
  for (let x = 0; x < order.length; x++) {
    const ja = order[x], A = tris[list[ja]], ba = bb[ja];
    for (let y = x + 1; y < order.length; y++) {
      const jb = order[y], bbb = bb[jb];
      if (bbb[0] > ba[1] + D) break;
      if (bbb[2] > ba[3] + D || bbb[3] < ba[2] - D || bbb[4] > ba[5] + D || bbb[5] < ba[4] - D) continue;
      const ia = list[ja], ib = list[jb];
      const pk = ia < ib ? ia * 1e7 + ib : ib * 1e7 + ia;
      if (done.has(pk)) continue; done.add(pk);
      const B = tris[ib];
      // (same object too: merged kit geometry; a closed mesh never overlaps itself in one plane)
      if (A.n[0] * B.n[0] + A.n[1] * B.n[1] + A.n[2] * B.n[2] < 0.999) continue;
      if (Math.abs(A.d - B.d) > GAP) continue;
      if (!SAME && keys[A[9]] === keys[B[9]]) continue;
      if (A.n[1] < -0.9 && Math.abs(A.d) < 0.02) continue;   // undersides on the ground   // same material, world uv: looks the same either way
      const n = A.n, m = Math.abs(n[0]) > Math.abs(n[1]) ? (Math.abs(n[0]) > Math.abs(n[2]) ? 0 : 2) : (Math.abs(n[1]) > Math.abs(n[2]) ? 1 : 2);
      const ax = [[1, 2], [0, 2], [0, 1]][m];
      const poly = clip(proj(A, ax), proj(B, ax));
      const ov = Math.abs(area(poly));
      if (ov < 1e-4) continue;
      // sample points of the overlap (centre and towards the corners): any not covered?
      const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length, cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
      let vis = false;
      for (const p of [[cx, cy], ...poly.map((q) => [cx + (q[0] - cx) * 0.8, cy + (q[1] - cy) * 0.8])]) {
        const P = [0, 0, 0]; P[ax[0]] = p[0]; P[ax[1]] = p[1];
        P[m] = (A.d - n[ax[0]] * p[0] - n[ax[1]] * p[1]) / n[m];
        if (!covered([P[0] + n[0] * 0.008, P[1] + n[1] * 0.008, P[2] + n[2] * 0.008], n)) { vis = true; var vp = P; break; }
      }
      if (!vis) continue;
      const key = [keys[A[9]], keys[B[9]]].sort().join('  ×  ') + `  @ ${vp.map((v) => Math.round(v / 3) * 3).join(',')} n ${n.map((v) => Math.round(v)).join(',')}`;
      let f = found.get(key); if (!f) found.set(key, (f = { area: 0, at: null, gap: 0, n: 0 }));
      f.area += ov; f.n++; if (!f.at || ov > f.big) { f.big = ov; f.at = vp.map((v) => v.toFixed(2)).join(' '); f.gap = Math.abs(A.d - B.d); f.normal = n.map((v) => v.toFixed(2)).join(' '); }
    }
  }
}
const rows = [...found.entries()].filter(([, f]) => f.area >= minArea).sort((a, b) => b[1].area - a[1].area);
console.log(`${map}: ${tris.length} tris, ${rows.length} overlapping pairs`);
for (const [k, f] of rows.slice(0, Number(process.env.TOP || 40))) console.log(`  ${f.area.toFixed(3)} m²  ${k}   at ${f.at}  n ${f.normal}  gap ${(f.gap * 1000).toFixed(1)} mm`);
