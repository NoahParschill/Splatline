// Renderer-free collision / line-of-sight world made of axis-aligned boxes.
import * as THREE from 'three';
import { segmentAABB } from '../core/math.js';

export class Occluders {
  constructor() {
    this.boxes = []; // { min: Vector3, max: Vector3, kind, id }
    this.bounds = { minX: -30, maxX: 30, minZ: -20, maxZ: 20 };
    // Sliding doors (STARSHIP): not in `boxes`, so nobody walks into one and the nav grid runs
    // through; a closed door stops shots and sight. updateDoors opens each one while a player is near.
    this.doors = [];
    // Secret passages and pit walls (world/Secrets.js) are boxes that switch themselves off: `off`
    // boxes are skipped by every query below. `gates` lists the passages (the nav grid opens and
    // closes cells with them); `pits` the floor patches that can open into a pit.
    this.gates = [];
    this.pits = [];
  }

  // A floor patch that can open: standing inside it, the ground is `depth` lower (see Secrets traps).
  addPit(min, max, depth) {
    const p = { x0: min.x, x1: max.x, z0: min.z, z1: max.z, depth, open: false };
    this.pits.push(p);
    return p;
  }

  addDoor(min, max) {
    const d = { min: min.clone(), max: max.clone(), kind: 'door', door: true, open: false, id: -1 - this.doors.length,
      cx: (min.x + max.x) / 2, cz: (min.z + max.z) / 2 };
    this.doors.push(d);
    return d;
  }

  updateDoors(players, range = 3.2) {
    for (const d of this.doors) {
      let open = false;
      for (const p of players) {
        if (!p.alive) continue;
        const dx = p.pos.x - d.cx, dz = p.pos.z - d.cz;
        if (dx * dx + dz * dz < range * range) { open = true; break; }
      }
      d.open = open;
    }
  }

  add(min, max, kind = 'bunker') {
    const b = { min: min.clone(), max: max.clone(), kind, id: this.boxes.length };
    this.boxes.push(b);
    return b;
  }

  addCentered(x, z, sx, sy, sz, kind) {
    return this.add(new THREE.Vector3(x - sx / 2, 0, z - sz / 2), new THREE.Vector3(x + sx / 2, sy, z + sz / 2), kind);
  }

  // Broad phase for segment queries: a 2 m grid over x/z, each cell lists the boxes over it
  // (rebuilt when boxes were added). Queries walk only the cells under the segment; the
  // answers are the same as testing every box.
  _index() {
    if (this._gn === this.boxes.length) return this._g;
    const C = 2, E = 0.02;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const b of this.boxes) {
      x0 = Math.min(x0, b.min.x); z0 = Math.min(z0, b.min.z); x1 = Math.max(x1, b.max.x); z1 = Math.max(z1, b.max.z);
    }
    if (!this.boxes.length) { x0 = z0 = 0; x1 = z1 = 1; }
    x0 -= 1; z0 -= 1;
    const nx = Math.max(1, Math.ceil((x1 + 1 - x0) / C)), nz = Math.max(1, Math.ceil((z1 + 1 - z0) / C));
    const cells = Array.from({ length: nx * nz }, () => []);
    const ci = (v, o, n) => Math.min(n - 1, Math.max(0, Math.floor((v - o) / C)));
    for (const b of this.boxes) {
      const i0 = ci(b.min.x - E, x0, nx), i1 = ci(b.max.x + E, x0, nx), j0 = ci(b.min.z - E, z0, nz), j1 = ci(b.max.z + E, z0, nz);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cells[j * nx + i].push(b);
    }
    this._g = { x0, z0, C, nx, nz, cells };
    this._gn = this.boxes.length;
    this._stamp = this._stamp || 0;
    return this._g;
  }

  // Calls visit(box, tEnter) once for every box listed in a cell the segment p0 -> p1 crosses
  // (x/z only), in the order of the cells along the segment. tEnter is where the segment enters
  // that cell (0..1). Stops when visit returns true.
  _walk(p0, p1, visit) {
    const g = this._index(), C = g.C;
    const ax = (p0.x - g.x0) / C, az = (p0.z - g.z0) / C, dx = (p1.x - p0.x) / C, dz = (p1.z - p0.z) / C;
    // clip the segment to the grid (Liang-Barsky)
    let t0 = 0, t1 = 1;
    for (const [p, q] of [[-dx, ax], [dx, g.nx - ax], [-dz, az], [dz, g.nz - az]]) {
      if (Math.abs(p) < 1e-12) { if (q < 0) return; continue; }
      const r = q / p;
      if (p < 0) { if (r > t1) return; if (r > t0) t0 = r; } else { if (r < t0) return; if (r < t1) t1 = r; }
    }
    const clampI = (v, n) => Math.min(n - 1, Math.max(0, Math.floor(v)));
    let i = clampI(ax + dx * t0, g.nx), j = clampI(az + dz * t0, g.nz);
    const ei = clampI(ax + dx * t1, g.nx), ej = clampI(az + dz * t1, g.nz);
    const si = dx > 0 ? 1 : dx < 0 ? -1 : 0, sj = dz > 0 ? 1 : dz < 0 ? -1 : 0;
    let tx = si ? ((si > 0 ? i + 1 : i) - ax) / dx : Infinity, tz = sj ? ((sj > 0 ? j + 1 : j) - az) / dz : Infinity;
    const ddx = si ? si / dx : Infinity, ddz = sj ? sj / dz : Infinity;
    const stamp = ++this._stamp;
    let tEnter = t0;
    for (let guard = g.nx + g.nz + 2; guard >= 0; guard--) {
      for (const b of g.cells[j * g.nx + i]) {
        if (b._q === stamp) continue;
        b._q = stamp;
        if (visit(b, tEnter)) return;
      }
      if (i === ei && j === ej) return;
      if (tx < tz) { i += si; tEnter = tx; tx += ddx; } else { j += sj; tEnter = tz; tz += ddz; }
      if (i < 0 || j < 0 || i >= g.nx || j >= g.nz) return;
    }
  }

  // Nearest hit along segment. Returns { t, box, point, normal } or null.
  raycast(p0, p1, out = {}) {
    let best = 2, bestBox = null;
    this._walk(p0, p1, (b, tEnter) => {
      if (tEnter > best + 1e-9) return true;   // every box left starts further along than the hit
      if (b.off) return false;
      const t = segmentAABB(p0, p1, b.min, b.max);
      if (t >= 0 && (t < best || (t === best && b.id < bestBox.id))) { best = t; bestBox = b; }
      return false;
    });
    for (const b of this.doors) {
      if (b.open) continue;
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
    let seen = true;
    this._walk(a, b, (box) => {
      if (box.off) return false;
      const t = segmentAABB(a, b, box.min, box.max);
      if (t >= 0 && t < 0.999) { seen = false; return true; }
      return false;
    });
    if (!seen) return false;
    for (const box of this.doors) {
      if (box.open) continue;
      const t = segmentAABB(a, b, box.min, box.max);
      if (t >= 0 && t < 0.999) return false;
    }
    return true;
  }

  // Resolve a vertical cylinder (feet at pos.y, given radius/height) against boxes. Mutates pos.
  collideCylinder(pos, radius, height) {
    let hit = false;
    for (const b of this.boxes) {
      if (b.off || pos.y >= b.max.y - 0.05 || pos.y + height <= b.min.y) continue;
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
    for (const p of this.pits) if (p.open && x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1) h = -p.depth;
    for (const b of this.boxes) {
      if (b.off || b.max.y > maxY + 0.06 || b.max.y <= h) continue;
      if (x > b.min.x - r && x < b.max.x + r && z > b.min.z - r && z < b.max.z + r) h = b.max.y;
    }
    return h;
  }

  // Lowest underside of a box over the disc (x, z, r) that starts above `y` (Infinity if none).
  ceilingAbove(x, z, r, y) {
    let c = Infinity;
    for (const b of this.boxes) {
      if (b.off || b.min.y < y || b.min.y >= c) continue;
      if (x > b.min.x - r && x < b.max.x + r && z > b.min.z - r && z < b.max.z + r) c = b.min.y;
    }
    return c;
  }

  // Is there room for a standing cylinder at (x, y, z)? (no box overlaps it above y)
  clearAt(x, y, z, r, height) {
    for (const b of this.boxes) {
      if (b.off || b.max.y <= y + 0.05 || b.min.y >= y + height) continue;
      if (x > b.min.x - r && x < b.max.x + r && z > b.min.z - r && z < b.max.z + r) return false;
    }
    const bd = this.bounds;
    return x > bd.minX + r && x < bd.maxX - r && z > bd.minZ + r && z < bd.maxZ - r;
  }

  // Is the point (x,z) inside a box inflated by r? Boxes starting above maxY (roofs, archways,
  // upper containers) leave room to stand underneath and do not count. noGates: the nav grid ignores
  // passages and pit walls (it closes and opens the passage cells itself).
  blocked(x, z, r = 0, maxY = 1.95, noGates = false) {
    for (const b of this.boxes) {
      if (b.off || b.min.y > maxY || (noGates && b.gate)) continue;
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
