// Grenades (sim-side, deterministic): a thrown canister with gravity and bounces and a short fuse.
// Four kinds, each player carries two of every kind:
//  splat  - area paint burst. Inside the core radius (with line of sight to the body) = eliminated;
//           in the outer ring there is a falloff chance. Paints the surfaces around it.
//  smoke  - a cloud that grows for a moment and hangs there for ~11 s. Blocks sight (bots cannot
//           see through it; for players the view fills with smoke inside it).
//  flash  - blinds enemies that have line of sight to it; facing it makes it longer and whiter.
//  freeze - enemies close by (line of sight) are frozen: slow, no sprint, slide or full jump.
// Throws affect opponents and the thrower, but spare teammates.
import * as THREE from 'three';
import { GRAVITY } from './Guns.js';

export const NADES = ['splat', 'smoke', 'flash', 'freeze'];
export const NADE = {
  splat: { fuse: 1.65, color: null, coreRadius: 3.3, outerRadius: 5.2, outerChance: .85 },
  smoke: { fuse: 1.25, radius: 4.3, time: 11, grow: 1.8, fade: 2.5, color: 0x9aa2aa },
  flash: { fuse: 1.15, range: 17, time: 3.4, color: 0xe8e8e8 },
  freeze: { fuse: 1.45, radius: 4.8, time: 3.2, color: 0x7fdcff },
};
const smooth = (t) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };

// Density (0..1) and radius of a smoke cloud at its age.
export function cloudState(c) {
  const S = NADE.smoke;
  const grow = smooth(c.t / S.grow), fade = 1 - smooth((c.t - (S.time - S.fade)) / S.fade);
  return { r: S.radius * (0.35 + 0.65 * grow), k: Math.min(grow * 1.4, 1) * fade };
}

// Applies the effects of a burst (flash, freeze) to the actors it reached.
export function applyNadeEffects(ev, time) {
  for (const { actor, k, dur } of ev.blinded || []) {
    if (actor.shielded(time)) continue;
    if (time + dur > actor.blindUntil) { actor.blindUntil = time + dur; actor.blindDur = dur; actor.blindK = k; }
  }
  for (const { actor, dur } of ev.frozen || []) if (!actor.shielded(time)) actor.slowUntil = Math.max(actor.slowUntil, time + dur);
}

export const GRENADE = {
  fuse: 1.65,
  restitution: 0.38,
  friction: 0.72,
  coreRadius: 2.6,
  outerRadius: 4.6,
  outerChance: 0.55,
  splatRays: 22,
  loudness: 60,
};

export class Grenades {
  constructor(occ, events, rng) {
    this.occ = occ;
    this.events = events;
    this.rng = rng;
    this.list = [];
    this.clouds = [];
    this.nextId = 1;
    this._p1 = new THREE.Vector3();
  }

  spawn(owner, origin, vel, type = 'splat') {
    if (!NADE[type]) type = 'splat';
    const g = { id: this.nextId++, owner, type, color: owner.color, pos: origin.clone(), prev: origin.clone(), vel: vel.clone(), fuse: NADE[type].fuse, bounces: 0, resting: false, alive: true };
    g.thrown = true;
    this.list.push(g);
    this.events.emit('grenadeThrow', { grenade: g, owner });
    return g;
  }

  step(dt, actors, onBurst) {
    for (const c of this.clouds) c.t += dt;
    if (this.clouds.length && this.clouds[0].t > NADE.smoke.time) this.clouds = this.clouds.filter((c) => c.t <= NADE.smoke.time);
    for (const g of this.list) {
      if (!g.alive) continue;
      g.prev.copy(g.pos);
      g.fuse -= dt;
      if (!g.resting) {
        g.vel.y -= GRAVITY * dt;
        const p1 = this._p1.copy(g.pos).addScaledVector(g.vel, dt);
        const hit = this.occ.raycast(g.pos, p1);
        if (hit) {
          const n = hit.normal;
          const vn = g.vel.dot(n);
          // reflect the normal part, damp the tangential part
          g.vel.addScaledVector(n, -vn).multiplyScalar(GRENADE.friction).addScaledVector(n, -vn * GRENADE.restitution);
          g.pos.copy(hit.point).addScaledVector(n, 0.05);
          g.bounces++;
          if (Math.abs(vn) > 1.5) this.events.emit('grenadeBounce', { grenade: g, point: g.pos.clone() });
          if (n.y > 0.7 && g.vel.lengthSq() < 0.6) { g.resting = true; g.vel.set(0, 0, 0); }
        } else g.pos.copy(p1);
        const height = g.pos.y < .2 && g.bounces > 0
          ? g.pos.y - this.occ.supportHeight(g.pos.x,g.pos.z,.02,g.pos.y) : Infinity;
        if (height < 0.2) {
          // rolling on the ground: strong drag so the canister stops within a few metres
          const k = Math.max(0, 1 - 4.5 * dt);
          g.vel.x *= k; g.vel.z *= k;
          if (Math.hypot(g.vel.x, g.vel.z) < 0.25 && Math.abs(g.vel.y) < 0.8 && height < 0.12) { g.resting = true; g.vel.set(0, 0, 0); }
        }
      }
      if (g.fuse <= 0) { g.alive = false; this.burst(g, actors, onBurst); }
    }
    if (this.list.length > 16) this.list = this.list.filter((g) => g.alive);
  }

  // Is the segment a-b inside a smoke cloud (deep enough to hide what is behind it)?
  smokeBlocks(a, b) {
    for (const c of this.clouds) {
      const { r, k } = cloudState(c);
      if (k < 0.45) continue;
      const R = r * 0.8, cx = c.pos.x, cy = c.pos.y + 1.2, cz = c.pos.z;
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L2 = dx * dx + dy * dy + dz * dz || 1e-6;
      const t = Math.max(0, Math.min(1, ((cx - a.x) * dx + (cy - a.y) * dy + (cz - a.z) * dz) / L2));
      const px = a.x + dx * t - cx, py = (a.y + dy * t - cy) * 1.6, pz = a.z + dz * t - cz;   // flattened: the cloud hugs the ground
      if (px * px + py * py + pz * pz < R * R) return true;
    }
    return false;
  }

  // Where an actor's body can be seen from P (three probe heights), or null.
  seenFrom(P, a) {
    const h = a.bodyHeight;
    for (const y of [h * 0.62, h - 0.14, h * 0.3]) {
      const p = new THREE.Vector3(a.pos.x, a.pos.y + y, a.pos.z);
      if (this.occ.lineOfSight(P, p)) return p;
    }
    return null;
  }

  burst(g, actors, onBurst) {
    const P = g.pos.clone();
    // Use the local floor, including Manor cellars and upper galleries.
    const floor = this.occ.supportHeight(P.x,P.z,.01,P.y);
    P.y = Math.max(P.y,floor+.15);
    const targets = actors.filter(a => a.alive && (a.team !== g.owner.team || (g.thrown && a === g.owner)));
    const base = { grenade: g, type: g.type, pos: P, floor, color: g.color, owner: g.owner, affected: [], splats: [] };
    if (g.type === 'smoke') {
      const cloud = { id: g.id, pos: new THREE.Vector3(P.x, Math.max(floor, P.y - 0.3), P.z), t: 0, color: g.color };
      this.clouds.push(cloud);
      return this.emitBurst({ ...base, cloud }, onBurst);
    }
    if (g.type === 'flash') {
      const blinded = [];
      for (const a of targets) {
        const eye = a.eye(new THREE.Vector3());
        const d = eye.distanceTo(P);
        if (d > NADE.flash.range || !this.occ.lineOfSight(P, eye) || this.smokeBlocks(P, eye)) continue;
        const facing = a.forward(new THREE.Vector3()).dot(P.clone().sub(eye).normalize());
        const look = facing > 0.55 ? 1 : facing > 0 ? 0.55 + 0.45 * facing / 0.55 : 0.3 + 0.25 * (1 + facing);
        const near = d < 5 ? 1 : 1 - 0.55 * (d - 5) / (NADE.flash.range - 5);
        const k = look * near;
        blinded.push({ actor: a, k, dur: NADE.flash.time * (0.35 + 0.65 * k) });
      }
      return this.emitBurst({ ...base, blinded }, onBurst);
    }
    if (g.type === 'freeze') {
      const frozen = [];
      for (const a of targets) {
        const seen = this.seenFrom(P, a);
        if (seen && seen.distanceTo(P) <= NADE.freeze.radius) frozen.push({ actor: a, dur: NADE.freeze.time });
      }
      return this.emitBurst({ ...base, frozen }, onBurst);
    }
    // Traps and streaks share the paint effect but keep their original balance.
    const { coreRadius, outerRadius, outerChance } = g.thrown ? NADE.splat : GRENADE;
    const affected = [];
    for (const a of targets) {
      const h = a.bodyHeight;
      let seen = null;
      for (const y of [h * 0.62, h - 0.14, h * 0.3]) {
        const p = new THREE.Vector3(a.pos.x, a.pos.y + y, a.pos.z);
        if (this.occ.lineOfSight(P, p)) { seen = p; break; }
      }
      if (!seen) continue;
      const d = seen.distanceTo(P) / (g.scale || 1);
      if (d > outerRadius) continue;
      const k = d <= coreRadius ? 1 : outerChance * (outerRadius - d) / (outerRadius - coreRadius);
      if (k >= 1 || this.rng.chance(k)) affected.push({ actor: a, point: seen, dist: d });
    }
    // paint the surroundings: rays on a jittered sphere
    const splats = [];
    const n = GRENADE.splatRays, off = this.rng.next() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const y = 0.35 - (i + 0.5) / n * 1.3;            // mostly sideways and down
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const a = i * 2.39996 + off;                     // golden angle
      const dir = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r).normalize();
      const end = P.clone().addScaledVector(dir, outerRadius * (0.7 + this.rng.next() * 0.3));
      const hit = this.occ.raycast(P, end);
      if (hit) splats.push({ point: hit.point.clone(), normal: hit.normal.clone(), box: hit.box });
    }
    return this.emitBurst({ ...base, affected, splats }, onBurst);
  }

  emitBurst(ev, onBurst) {
    this.events.emit('grenadeBurst', ev);
    onBurst?.(ev);
    return ev;
  }

  clear() { this.list.length = 0; this.clouds.length = 0; }
}
