// Paint grenade (sim-side, deterministic): thrown canister with gravity and bounces, short fuse,
// area paint burst. Inside the core radius (with line of sight to the body) = eliminated;
// in the outer ring there is a falloff chance. The burst paints surfaces around it (persistent splats).
import * as THREE from 'three';
import { GRAVITY } from './Guns.js';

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
    this.nextId = 1;
    this._p1 = new THREE.Vector3();
  }

  spawn(owner, origin, vel) {
    const g = { id: this.nextId++, owner, color: owner.color, pos: origin.clone(), prev: origin.clone(), vel: vel.clone(), fuse: GRENADE.fuse, bounces: 0, resting: false, alive: true };
    this.list.push(g);
    this.events.emit('grenadeThrow', { grenade: g, owner });
    return g;
  }

  step(dt, actors, onBurst) {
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
        if (g.bounces > 0 && g.pos.y < 0.2) {
          // rolling on the ground: strong drag so the canister stops within a few metres
          const k = Math.max(0, 1 - 4.5 * dt);
          g.vel.x *= k; g.vel.z *= k;
          if (Math.hypot(g.vel.x, g.vel.z) < 0.25 && Math.abs(g.vel.y) < 0.8 && g.pos.y < 0.12) { g.resting = true; g.vel.set(0, 0, 0); }
        }
      }
      if (g.fuse <= 0) { g.alive = false; this.burst(g, actors, onBurst); }
    }
    if (this.list.length > 16) this.list = this.list.filter((g) => g.alive);
  }

  burst(g, actors, onBurst) {
    const P = g.pos.clone();
    if (P.y < 0.15) P.y = 0.15;
    const affected = [];
    for (const a of actors) {
      if (!a.alive || a.team === g.owner.team) continue; // no friendly fire
      const h = a.bodyHeight;
      let seen = null;
      for (const y of [h * 0.62, h - 0.14, h * 0.3]) {
        const p = new THREE.Vector3(a.pos.x, a.pos.y + y, a.pos.z);
        if (this.occ.lineOfSight(P, p)) { seen = p; break; }
      }
      if (!seen) continue;
      const d = seen.distanceTo(P);
      if (d > GRENADE.outerRadius) continue;
      const k = d <= GRENADE.coreRadius ? 1 : GRENADE.outerChance * (1 - (d - GRENADE.coreRadius) / (GRENADE.outerRadius - GRENADE.coreRadius));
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
      const end = P.clone().addScaledVector(dir, GRENADE.outerRadius * (0.7 + this.rng.next() * 0.3));
      const hit = this.occ.raycast(P, end);
      if (hit) splats.push({ point: hit.point.clone(), normal: hit.normal.clone(), box: hit.box });
    }
    const ev = { grenade: g, pos: P, color: g.color, owner: g.owner, affected, splats };
    this.events.emit('grenadeBurst', ev);
    onBurst?.(ev);
  }

  clear() { this.list.length = 0; }
}
