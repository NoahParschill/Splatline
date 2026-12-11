// Navigation grid, A* with danger costs, cover analysis and low-level bot skills (move, aim, fire).
import * as THREE from 'three';
import { ACTOR } from '../actor/Actor.js';
import { GRAVITY } from '../weapon/Guns.js';
import { approachAngle, clamp, DEG, wrapAngle, yawTo } from '../core/math.js';

export class NavGrid {
  constructor(occ, cell = 0.5, clearance = ACTOR.radius + 0.08) {
    this.occ = occ;
    this.cell = cell;
    const b = occ.bounds;
    this.x0 = b.minX; this.z0 = b.minZ;
    this.w = Math.round((b.maxX - b.minX) / cell);
    this.h = Math.round((b.maxZ - b.minZ) / cell);
    this.blocked = new Uint8Array(this.w * this.h);
    for (let j = 0; j < this.h; j++) {
      for (let i = 0; i < this.w; i++) {
        const { x, z } = this.center(i, j);
        this.blocked[j * this.w + i] = occ.blocked(x, z, clearance, 1.95, true) || x < b.minX + clearance || x > b.maxX - clearance || z < b.minZ + clearance || z > b.maxZ - clearance ? 1 : 0;
      }
    }
    // Secret passages (world/Secrets.js): the grid above ignores them, their cells close and open with them.
    this.gates = occ.gates.map((box) => {
      const cells = [];
      for (let j = 0; j < this.h; j++) {
        for (let i = 0; i < this.w; i++) {
          if (this.blocked[j * this.w + i]) continue;
          const { x, z } = this.center(i, j);
          if (x > box.min.x - clearance && x < box.max.x + clearance && z > box.min.z - clearance && z < box.max.z + clearance) cells.push(j * this.w + i);
        }
      }
      return { box, cells };
    });
    for (const g of this.gates) this.setGate(g.box, !g.box.off);
    this.covers = this._findCovers();
  }

  // A passage closed (cells blocked) or opened (free again).
  setGate(box, closed) {
    const g = this.gates.find((x) => x.box === box);
    if (g) for (const c of g.cells) this.blocked[c] = closed ? 1 : 0;
  }

  center(i, j) { return { x: this.x0 + (i + 0.5) * this.cell, z: this.z0 + (j + 0.5) * this.cell }; }
  cellOf(x, z) { return [clamp(Math.floor((x - this.x0) / this.cell), 0, this.w - 1), clamp(Math.floor((z - this.z0) / this.cell), 0, this.h - 1)]; }
  isFree(i, j) { return i >= 0 && j >= 0 && i < this.w && j < this.h && !this.blocked[j * this.w + i]; }

  // Nearest free cell that is on the same side of any wall as (x, z): with thin container walls the
  // closest free cell can be behind the wall, which would send a bot into it.
  nearestFree(x, z) {
    let [ci, cj] = this.cellOf(x, z);
    if (this.isFree(ci, cj)) return [ci, cj];
    const a = this._na ??= new THREE.Vector3(), b = this._nb ??= new THREE.Vector3();
    a.set(x, 0.9, z);
    let fallback = null;
    for (let r = 1; r < 12; r++) {
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        if (!this.isFree(ci + di, cj + dj)) continue;
        const c = this.center(ci + di, cj + dj);
        if (this.occ.lineOfSight(a, b.set(c.x, 0.9, c.z))) return [ci + di, cj + dj];
        fallback ??= [ci + di, cj + dj];
      }
    }
    if (fallback) return fallback;
    return [ci, cj];
  }

  // Free cells hugging a bunker = potential cover spots.
  _findCovers() {
    const out = [];
    const step = 2; // sample every 2nd cell to keep the list compact
    for (let j = 0; j < this.h; j += step) for (let i = 0; i < this.w; i += step) {
      if (!this.isFree(i, j)) continue;
      const { x, z } = this.center(i, j);
      for (const b of this.occ.boxes) {
        if (b.off || b.gate || b.kind === 'net' || b.min.y > 1) continue;   // nets, overhead parts and moving walls are no cover
        const dx = Math.max(b.min.x - x, 0, x - b.max.x);
        const dz = Math.max(b.min.z - z, 0, z - b.max.z);
        const d = Math.hypot(dx, dz);
        if (d < ACTOR.radius + 0.45) { out.push({ x, z, box: b, height: b.max.y }); break; }
      }
    }
    return out;
  }

  // A* (8-neighbour, octile). costFn(x, z) adds danger cost per cell.
  findPath(from, to, costFn = null, maxIter = Math.max(12000, this.w * this.h * 3)) {
    const [si, sj] = this.nearestFree(from.x, from.z);
    const [ti, tj] = this.nearestFree(to.x, to.z);
    const W = this.w, N = W * this.h;
    const g = new Float32Array(N).fill(Infinity);
    const parent = new Int32Array(N).fill(-1);
    const closed = new Uint8Array(N);
    const heap = new MinHeap();
    const s = sj * W + si, t = tj * W + ti;
    g[s] = 0;
    const H = (i, j) => { const dx = Math.abs(i - ti), dy = Math.abs(j - tj); return (dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy)) * this.cell; };
    heap.push(s, H(si, sj));
    let iter = 0;
    while (heap.size && iter++ < maxIter) {
      const cur = heap.pop();
      if (cur === t) break;
      if (closed[cur]) continue;
      closed[cur] = 1;
      const ci = cur % W, cj = (cur - ci) / W;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = ci + di, nj = cj + dj;
        if (!this.isFree(ni, nj)) continue;
        if (di && dj && (!this.isFree(ci + di, cj) || !this.isFree(ci, cj + dj))) continue; // no corner cutting
        const n = nj * W + ni;
        if (closed[n]) continue;
        let c = (di && dj ? Math.SQRT2 : 1) * this.cell;
        if (costFn) { const p = this.center(ni, nj); c += costFn(p.x, p.z) * this.cell; }
        const ng = g[cur] + c;
        if (ng < g[n]) { g[n] = ng; parent[n] = cur; heap.push(n, ng + H(ni, nj)); }
      }
    }
    if (parent[t] === -1 && s !== t) return null;
    const cells = [];
    for (let c = t; c !== -1; c = parent[c]) { cells.push(c); if (c === s) break; }
    cells.reverse();
    const pts = cells.map((c) => { const i = c % W; return this.center(i, (c - i) / W); });
    // end exactly at the goal only if it can be stood on; otherwise at the free cell next to it
    const [gi, gj] = this.cellOf(to.x, to.z);
    if (this.isFree(gi, gj)) pts.push({ x: to.x, z: to.z });
    return { points: this.smooth(pts), cost: g[t] };
  }

  // String pulling: drop waypoints that have a clear straight walk.
  smooth(pts) {
    if (pts.length <= 2) return pts.map((p) => new THREE.Vector3(p.x, 0, p.z));
    const out = [pts[0]];
    let a = 0;
    while (a < pts.length - 1) {
      let b = pts.length - 1;
      while (b > a + 1 && !this.walkable(pts[a], pts[b])) b--;
      out.push(pts[b]);
      a = b;
    }
    return out.map((p) => new THREE.Vector3(p.x, 0, p.z));
  }

  walkable(a, b) {
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.ceil(d / (this.cell * 0.5));
    for (let k = 1; k < n; k++) {
      const x = a.x + (b.x - a.x) * (k / n), z = a.z + (b.z - a.z) * (k / n);
      const [i, j] = this.cellOf(x, z);
      if (!this.isFree(i, j)) return false;
    }
    return true;
  }
}

class MinHeap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const k = this.k, v = this.v;
    let i = k.length; k.push(key); v.push(val);
    while (i > 0) { const p = (i - 1) >> 1; if (v[p] <= val) break; k[i] = k[p]; v[i] = v[p]; i = p; }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v;
    const top = k[0];
    const lk = k.pop(), lv = v.pop();
    if (k.length) {
      let i = 0;
      const n = k.length;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && v[c + 1] < v[c]) c++;
        if (v[c] >= lv) break;
        k[i] = k[c]; v[i] = v[c]; i = c;
      }
      k[i] = lk; v[i] = lv;
    }
    return top;
  }
}

// ---------- cover evaluation ----------

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();

// Is a spot protected from an observer eye? Checks body points at crouch (low cover) or standing height.
export function isProtected(occ, spot, threatEye, crouched) {
  const ys = crouched ? [0.35, 0.6, 0.72] : [0.6, 1.2, 1.55];   // crouched: down to ACTOR.crouchMin behind low cover
  for (const y of ys) {
    tmpA.set(spot.x, y, spot.z);
    if (occ.lineOfSight(threatEye, tmpA)) return false;
  }
  return true;
}

// Can I shoot at `target` from `spot` (standing, or by stepping out a little)?
export function peekOptions(occ, spot, target, nav) {
  tmpB.set(target.x, 1.2, target.z);
  const res = [];
  const dir = new THREE.Vector3(target.x - spot.x, 0, target.z - spot.z).normalize();
  const side = new THREE.Vector3(-dir.z, 0, dir.x);
  const candidates = [
    { dx: 0, dz: 0, stand: true },
    { dx: side.x * 0.9, dz: side.z * 0.9, stand: false },
    { dx: -side.x * 0.9, dz: -side.z * 0.9, stand: false },
  ];
  for (const c of candidates) {
    const x = spot.x + c.dx, z = spot.z + c.dz;
    if (nav) { const [i, j] = nav.cellOf(x, z); if (!nav.isFree(i, j)) continue; }
    tmpA.set(x, ACTOR.eyeStand, z);
    if (occ.lineOfSight(tmpA, tmpB)) res.push({ x, z, stand: c.stand });
  }
  return res;
}

// Choose a cover spot against `threat` (Vector3 position, feet). opts: { from, avoidNear, minDist, maxDist, bearingFrom, minBearing }
export function chooseCover(nav, occ, threat, self, opts = {}) {
  const threatEye = new THREE.Vector3(threat.x, ACTOR.eyeStand, threat.z);
  let best = null, bestScore = -Infinity;
  const maxTravel = opts.maxTravel ?? 22;
  for (const c of nav.covers) {
    const dSelf = Math.hypot(c.x - self.x, c.z - self.z);
    if (dSelf > maxTravel) continue;
    const dThreat = Math.hypot(c.x - threat.x, c.z - threat.z);
    if (dThreat < (opts.minDist ?? 7) || dThreat > (opts.maxDist ?? 45)) continue;
    const crouched = c.height < 1.35;
    if (!isProtected(occ, c, threatEye, crouched)) continue;
    let score = 10 - dSelf * 0.35;
    score += c.height > 2 ? 1.5 : c.height > 1.35 ? 1 : 0.3;
    if (opts.preferRange) score -= Math.abs(dThreat - opts.preferRange) * 0.12;
    if (opts.bearingFrom) {
      // flank: prefer spots whose bearing to threat differs from bearingFrom
      const a1 = Math.atan2(opts.bearingFrom.x - threat.x, opts.bearingFrom.z - threat.z);
      const a2 = Math.atan2(c.x - threat.x, c.z - threat.z);
      const da = Math.abs(wrapAngle(a1 - a2));
      if (da < (opts.minBearing ?? 0)) continue;
      score += da * 3;
    }
    if (opts.retreat) score += (dThreat - Math.hypot(self.x - threat.x, self.z - threat.z)) * 0.4;
    if (opts.needPeek) {
      const peeks = peekOptions(occ, c, threat, nav);
      if (!peeks.length) continue;
      score += 1.5;
    }
    if (opts.exclude && Math.hypot(c.x - opts.exclude.x, c.z - opts.exclude.z) < 2) continue;
    if (score > bestScore) { bestScore = score; best = c; }
  }
  return best;
}

// ---------- aiming ----------

// Solve launch direction to hit `target` (world point) from `origin` with muzzle speed v under gravity.
// Returns { yaw, pitch, time } (low arc) or null if out of range.
export function ballisticAim(origin, target, v) {
  const dx = target.x - origin.x, dz = target.z - origin.z;
  const x = Math.hypot(dx, dz);
  const y = target.y - origin.y;
  const g = GRAVITY;
  const v2 = v * v;
  const disc = v2 * v2 - g * (g * x * x + 2 * y * v2);
  if (disc < 0) return null;
  const pitch = Math.atan2(v2 - Math.sqrt(disc), g * x);
  const yaw = Math.atan2(-dx, -dz);
  const time = x / (v * Math.cos(pitch));
  return { yaw, pitch, time };
}

// Lead a moving target: iterate flight time with the observed velocity.
export function leadAim(origin, targetPos, targetVel, v) {
  let p = targetPos.clone();
  let sol = null;
  for (let i = 0; i < 3; i++) {
    sol = ballisticAim(origin, p, v);
    if (!sol) return null;
    p = targetPos.clone().addScaledVector(targetVel, sol.time);
  }
  return sol;
}

// Human-like aim controller. What makes it human rather than an aimbot:
//  - a reaction offset on a new target that shrinks while tracking (flick, then settle),
//  - tracking works from sightings `trackDelay` old (AIController.delayedView), so a target that
//    changes direction is led the wrong way for a moment,
//  - the lead is judged, not computed: off by a per-engagement factor, usually too little,
//  - a slow, wandering hand drift (not white noise that averages out) that grows while moving and
//    under fire, and that the bot only partly notices — so it sometimes fires while off target.
export class AimSkill {
  constructor(rng, skill = 0.7) {
    this.rng = rng;
    this.errYaw = 0; this.errPitch = 0;
    this.driftYaw = 0; this.driftPitch = 0;
    this.leadScale = 0.85;
    this.setSkill(skill);
  }

  setSkill(skill) {
    this.skill = skill;
    this.turnRate = (240 + 160 * skill) * DEG;       // rad/s
    this.trackDelay = 0.3 - 0.25 * skill;            // s: easy ~0.2, normal 0.15, hard 0.1
    this.drift = (0.3 + 1.0 * (1 - skill)) * DEG;    // typical hand drift standing still
  }

  // Called when acquiring a new target: start with an offset that shrinks over time, and judge
  // this engagement's lead (people tend to lead too little, the less skilled the more so).
  // turn: how far the view has to swing to the target (rad, signed); a big flick overshoots it
  // a little and settles back, as hands do.
  acquire(distance, turn = 0) {
    const base = (2.5 + distance * 0.06) * (1.3 - this.skill) * DEG * 3.5;
    const over = Math.abs(turn) > 0.25 ? turn * (0.05 + 0.12 * (1 - this.skill)) * (0.6 + 0.8 * this.rng.next()) : 0;
    this.errYaw = this.rng.gauss() * base + over;
    this.errPitch = this.rng.gauss() * base * 0.6;
    this.leadScale = clamp(0.95 - 0.25 * (1 - this.skill) + this.rng.gauss() * 0.25 * (1.2 - this.skill), 0.35, 1.4);
  }

  update(self, desired, dt, moving, { pressure = 0, ads = 0 } = {}) {
    const decay = Math.exp(-dt * (1.4 + 2.2 * this.skill));
    this.errYaw *= decay; this.errPitch *= decay;
    // hand drift: mean-reverting random walk (time constant 0.35 s)
    const tau = 0.35;
    const sigma = this.drift * (moving ? 1.9 : 1) * (1 + 1.5 * pressure) * (1 - 0.35 * ads);
    const kick = sigma * Math.sqrt((2 * dt) / tau);
    this.driftYaw += -this.driftYaw * (dt / tau) + this.rng.gauss() * kick;
    this.driftPitch += -this.driftPitch * (dt / tau) + this.rng.gauss() * kick * 0.6;
    const ty = desired.yaw + this.errYaw + this.driftYaw, tp = desired.pitch + this.errPitch + this.driftPitch;
    const step = this.turnRate * dt;
    const yaw = approachAngle(self.yaw, ty, step);
    const pitch = self.pitch + clamp(tp - self.pitch, -step, step);
    // error as the bot itself judges it: against what it believes is the target, and noticing
    // only part of its own drift (that is why it sometimes pulls the trigger slightly off)
    const ey = wrapAngle(desired.yaw - (yaw - 0.6 * this.driftYaw));
    const ep = desired.pitch - (pitch - 0.6 * this.driftPitch);
    return { yaw, pitch, error: Math.hypot(ey, ep) };
  }
}

// Steering: returns local move axes (moveX right+, moveY forward+) toward a world point.
export function steerTo(self, point, arriveDist = 0.35) {
  const dx = point.x - self.pos.x, dz = point.z - self.pos.z;
  const d = Math.hypot(dx, dz);
  if (d < arriveDist) return { moveX: 0, moveY: 0, arrived: true, dist: d };
  const desired = yawTo(self.pos, point);
  const rel = wrapAngle(desired - self.yaw);
  // local: forward = cos(rel), right = -sin(rel)  (yaw grows counter-clockwise)
  const k = Math.min(1, d / 1.2);
  return { moveX: -Math.sin(rel) * k, moveY: Math.cos(rel) * k, arrived: false, dist: d };
}
