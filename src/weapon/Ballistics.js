// Paintball projectiles: gravity, swept collision against occluders, ground and actor hit volumes.
import * as THREE from 'three';
import { GRAVITY } from './Guns.js';
import { segmentCapsuleY, segmentSphere } from '../core/math.js';

const MAX_LIFE = 2.5;

export class Ballistics {
  constructor(occluders, events) {
    this.occ = occluders;
    this.events = events;
    this.balls = [];
    this.nextId = 1;
    this._p1 = new THREE.Vector3();
    // Online lag compensation, set by the server's Sim: (actor, ticksBack) -> past hit volumes,
    // null = use the current ones, false = the actor was out then.
    this.volumesAt = null;
  }

  spawn(owner, origin, dir, speed, color) {
    const b = {
      id: this.nextId++, owner, color,
      pos: origin.clone(), prev: origin.clone(), origin: origin.clone(),
      vel: dir.clone().multiplyScalar(speed),
      life: 0, alive: true, weaponId: owner?.weaponId, gun: owner?.gun || null,   // the marker it came from (damage in the 100 HP mode)
    };
    this.balls.push(b);
    return b;
  }

  // Analytic position of a ball fired from `origin` along `dir` at time t (used by AI and tests).
  static predict(origin, dir, speed, t, out = new THREE.Vector3()) {
    return out.copy(origin).addScaledVector(dir, speed * t).add(new THREE.Vector3(0, -0.5 * GRAVITY * t * t, 0));
  }

  step(dt, actors) {
    const p1 = this._p1;
    for (const b of this.balls) {
      if (!b.alive) continue;
      b.prev.copy(b.pos);
      b.vel.y -= GRAVITY * dt;
      p1.copy(b.pos).addScaledVector(b.vel, dt);
      b.life += dt;

      // nearest actor hit
      let bestT = 2, bestActor = null, bestZone = null;
      for (const a of actors) {
        if (!a.alive || a.netHidden || a === b.owner) continue;
        let hv = null;
        const lag = b.rewind && this.volumesAt ? b.rewind.get(a.id) : 0;
        if (lag) {
          const past = this.volumesAt(a, lag);
          if (past === false) continue;
          hv = past;
        }
        hv ??= a.hitVolumes();
        const th = segmentSphere(b.pos, p1, hv.head.c, hv.head.r);
        if (th >= 0 && th < bestT) { bestT = th; bestActor = a; bestZone = 'head'; }
        const tb = segmentCapsuleY(b.pos, p1, hv.body.x, hv.body.z, hv.body.y0, hv.body.y1, hv.body.r);
        if (tb >= 0 && tb < bestT) { bestT = tb; bestActor = a; bestZone = 'body'; }
      }
      const wall = this.occ.raycast(b.pos, p1);
      if (this.onSceneryHit?.(b.pos,p1,Math.min(bestT,wall?.t ?? 2))) { b.alive = false; continue; }
      if (wall && wall.t < bestT) {
        b.alive = false;
        this.events.emit('splat', { ball: b, point: wall.point, normal: wall.normal, box: wall.box, color: b.color });
        continue;
      }
      if (bestActor) {
        const point = new THREE.Vector3().lerpVectors(b.pos, p1, bestT);
        if (this.deflect && this.deflect(b, bestActor, point)) continue;   // blocked by an energy blade
        b.alive = false;
        this.events.emit('hit', { ball: b, target: bestActor, shooter: b.owner, zone: bestZone, point, dir: b.vel.clone().normalize() });
        continue;
      }
      b.pos.copy(p1);
      if (b.life > MAX_LIFE) b.alive = false;
    }
    if (this.balls.length > 64) this.balls = this.balls.filter((b) => b.alive);
  }

  clear() { this.balls.length = 0; }
}
