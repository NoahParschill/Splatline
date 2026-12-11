import * as THREE from 'three';

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (cur, target, rate, dt) => lerp(cur, target, 1 - Math.exp(-rate * dt));
export const DEG = Math.PI / 180;

export function wrapAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

export function approachAngle(cur, target, maxStep) {
  const d = wrapAngle(target - cur);
  if (Math.abs(d) <= maxStep) return target;
  return cur + Math.sign(d) * maxStep;
}

// Direction from yaw/pitch (yaw 0 looks toward -Z, like a three.js camera).
export function dirFromYawPitch(yaw, pitch, out = new THREE.Vector3()) {
  const cp = Math.cos(pitch);
  return out.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
}

export function yawTo(from, to) {
  return Math.atan2(-(to.x - from.x), -(to.z - from.z));
}

// Segment p0->p1 vs AABB (slab test). Returns entry fraction t in [0,1] or -1.
export function segmentAABB(p0, p1, min, max) {
  // slab test, unrolled over x, y, z (hot path: every shot and every line of sight)
  let tmin = 0, tmax = 1, d, t1, t2, s;
  d = p1.x - p0.x;
  if (Math.abs(d) < 1e-9) { if (p0.x < min.x || p0.x > max.x) return -1; }
  else {
    t1 = (min.x - p0.x) / d; t2 = (max.x - p0.x) / d;
    if (t1 > t2) { s = t1; t1 = t2; t2 = s; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  d = p1.y - p0.y;
  if (Math.abs(d) < 1e-9) { if (p0.y < min.y || p0.y > max.y) return -1; }
  else {
    t1 = (min.y - p0.y) / d; t2 = (max.y - p0.y) / d;
    if (t1 > t2) { s = t1; t1 = t2; t2 = s; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  d = p1.z - p0.z;
  if (Math.abs(d) < 1e-9) { if (p0.z < min.z || p0.z > max.z) return -1; }
  else {
    t1 = (min.z - p0.z) / d; t2 = (max.z - p0.z) / d;
    if (t1 > t2) { s = t1; t1 = t2; t2 = s; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  return tmin;
}

// Segment p0->p1 vs sphere. Returns fraction or -1.
export function segmentSphere(p0, p1, c, r) {
  const dx = p1.x - p0.x, dy = p1.y - p0.y, dz = p1.z - p0.z;
  const fx = p0.x - c.x, fy = p0.y - c.y, fz = p0.z - c.z;
  const a = dx * dx + dy * dy + dz * dz;
  const b = 2 * (fx * dx + fy * dy + fz * dz);
  const cc = fx * fx + fy * fy + fz * fz - r * r;
  if (cc <= 0) return 0;
  const disc = b * b - 4 * a * cc;
  if (disc < 0 || a < 1e-12) return -1;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : -1;
}

// Segment vs vertical capsule (axis from (cx, y0, cz) to (cx, y1, cz), radius r). Returns fraction or -1.
export function segmentCapsuleY(p0, p1, cx, cz, y0, y1, r) {
  // Distance from a point on the segment to the capsule axis is convex in t, so:
  // 1) golden-section search for the closest t, 2) bisect [0, tClosest] for the entry point.
  const px = p0.x, py = p0.y, pz = p0.z;
  const dx = p1.x - px, dy = p1.y - py, dz = p1.z - pz;
  const r2 = r * r;
  const d2 = (t) => {
    const x = px + dx * t, y = py + dy * t, z = pz + dz * t;
    const cy = y < y0 ? y0 : y > y1 ? y1 : y;
    const ex = x - cx, ey = y - cy, ez = z - cz;
    return ex * ex + ey * ey + ez * ez;
  };
  if (d2(0) <= r2) return 0;
  let a = 0, b = 1;
  const g = 0.6180339887;
  let c = b - g * (b - a), d = a + g * (b - a);
  let fc = d2(c), fd = d2(d);
  for (let i = 0; i < 40; i++) {
    if (fc < fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = d2(c); }
    else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = d2(d); }
  }
  let tc = (a + b) / 2;
  if (d2(1) < d2(tc)) tc = 1;
  if (d2(tc) > r2) return -1;
  let lo = 0, hi = tc;
  for (let i = 0; i < 30; i++) {
    const m = (lo + hi) / 2;
    if (d2(m) <= r2) hi = m; else lo = m;
  }
  return hi;
}
