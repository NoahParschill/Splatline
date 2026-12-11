// Renderer-free collision / line-of-sight world made of axis-aligned boxes.
import * as THREE from 'three';
import { segmentAABB } from '../core/math.js';

export class Occluders {
  constructor() {
    this.boxes = []; // { min: Vector3, max: Vector3, kind, id }
    this.bounds = { minX: -30, maxX: 30, minZ: -20, maxZ: 20 };
  }

  add(min, max, kind = 'bunker') {
    const b = { min: min.clone(), max: max.clone(), kind, id: this.boxes.length };
    this.boxes.push(b);
    return b;
  }

  addCentered(x, z, sx, sy, sz, kind) {
    return this.add(new THREE.Vector3(x - sx / 2, 0, z - sz / 2), new THREE.Vector3(x + sx / 2, sy, z + sz / 2), kind);
  }

  // Nearest hit along segment. Returns { t, box, point, normal } or null.
  raycast(p0, p1, out = {}) {
    let best = 2, bestBox = null;
    for (const b of this.boxes) {
      const t = segmentAABB(p0, p1, b.min, b.max);
      if (t >= 0 && t < best) { best = t; bestBox = b; }
    }
    if (!bestBox) {
      // ground plane y = 0
      if (p1.y < 0 && p0.y >= 0) {
        const t = p0.y / (p0.y - p1.y);
        out.t = t; out.box = null;
        out.point = new THREE.Vector3().lerpVectors(p0, p1, t);
        out.normal = new THREE.Vector3(0, 1, 0);
        return out;
      }
      return null;
    }
    if (p1.y < 0 && p0.y >= 0) {
      const tg = p0.y / (p0.y - p1.y);
      if (tg < best) {
        out.t = tg; out.box = null;
        out.point = new THREE.Vector3().lerpVectors(p0, p1, tg);
        out.normal = new THREE.Vector3(0, 1, 0);
        return out;
      }
    }
    out.t = best; out.box = bestBox;
    out.point = new THREE.Vector3().lerpVectors(p0, p1, best);
    out.normal = boxNormal(bestBox, out.point);
    return out;
  }

  // True if nothing blocks the straight line a -> b.
  lineOfSight(a, b) {
    for (const box of this.boxes) {
      const t = segmentAABB(a, b, box.min, box.max);
      if (t >= 0 && t < 0.999) return false;
    }
    return true;
  }

  // Resolve a vertical cylinder (feet at pos.y, given radius/height) against boxes. Mutates pos.
  collideCylinder(pos, radius, height) {
    let hit = false;
    for (const b of this.boxes) {
      if (pos.y >= b.max.y - 0.05 || pos.y + height <= b.min.y) continue;
      const cx = Math.max(b.min.x, Math.min(pos.x, b.max.x));
      const cz = Math.max(b.min.z, Math.min(pos.z, b.max.z));
      let dx = pos.x - cx, dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= radius * radius) continue;
      hit = true;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        pos.x = cx + (dx / d) * radius;
        pos.z = cz + (dz / d) * radius;
      } else {
        // centre inside box: push out along the shallowest axis
        const pen = [pos.x - b.min.x, b.max.x - pos.x, pos.z - b.min.z, b.max.z - pos.z];
        const i = pen.indexOf(Math.min(...pen));
        if (i === 0) pos.x = b.min.x - radius; else if (i === 1) pos.x = b.max.x + radius;
        else if (i === 2) pos.z = b.min.z - radius; else pos.z = b.max.z + radius;
      }
    }
    const bd = this.bounds;
    pos.x = Math.max(bd.minX + radius, Math.min(bd.maxX - radius, pos.x));
    pos.z = Math.max(bd.minZ + radius, Math.min(bd.maxZ - radius, pos.z));
    return hit;
  }

  // Highest box top under a disc of radius r at (x,z) that is not above `maxY` (+ step tolerance).
  // Lets actors stand on cover they climbed. Ground = 0.
  supportHeight(x, z, r, maxY) {
    let h = 0;
    for (const b of this.boxes) {
      if (b.max.y > maxY + 0.06 || b.max.y <= h) continue;
      if (x > b.min.x - r && x < b.max.x + r && z > b.min.z - r && z < b.max.z + r) h = b.max.y;
    }
    return h;
  }

  // Is there room for a standing cylinder at (x, y, z)? (no box overlaps it above y)
  clearAt(x, y, z, r, height) {
    for (const b of this.boxes) {
      if (b.max.y <= y + 0.05 || b.min.y >= y + height) continue;
      if (x > b.min.x - r && x < b.max.x + r && z > b.min.z - r && z < b.max.z + r) return false;
    }
    const bd = this.bounds;
    return x > bd.minX + r && x < bd.maxX - r && z > bd.minZ + r && z < bd.maxZ - r;
  }

  // Is the point (x,z) inside a box inflated by r?
  blocked(x, z, r = 0, maxY = Infinity) {
    for (const b of this.boxes) {
      if (b.min.y > maxY) continue;
      if (x > b.min.x - r && x < b.max.x + r && z > b.min.z - r && z < b.max.z + r) return true;
    }
    return false;
  }
}

function boxNormal(b, p) {
  const e = 1e-3;
  if (Math.abs(p.x - b.min.x) < e) return new THREE.Vector3(-1, 0, 0);
  if (Math.abs(p.x - b.max.x) < e) return new THREE.Vector3(1, 0, 0);
  if (Math.abs(p.z - b.min.z) < e) return new THREE.Vector3(0, 0, -1);
  if (Math.abs(p.z - b.max.z) < e) return new THREE.Vector3(0, 0, 1);
  if (Math.abs(p.y - b.max.y) < e) return new THREE.Vector3(0, 1, 0);
  return new THREE.Vector3(0, -1, 0);
}
