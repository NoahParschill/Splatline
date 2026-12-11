// Non-cheating perception: the bot only learns about the enemy through
//  - line-of-sight raycasts against occluders inside its field of view,
//  - sound events (shots) with distance-dependent position noise,
//  - incoming paint it can observe (near misses / splats next to it).
// Every successful sight check is recorded so tests can audit it.
import * as THREE from 'three';
import { DEG, wrapAngle, yawTo } from '../core/math.js';

export const PERCEPTION = {
  fov: 125 * DEG,
  range: 75,
  peripheralRange: 6,       // very close targets are noticed even outside FOV
  reactionTime: 0.26,
  memory: 25,
  hearing: 45,
};

export class Perception {
  constructor(self, bb, occ, rng, opts = {}) {
    this.self = self;
    this.bb = bb;
    this.occ = occ;
    this.rng = rng;
    this.cfg = { ...PERCEPTION, ...opts };
    this.audit = [];   // { t, visible, ray: [from, to] }
    this._e = new THREE.Vector3();
  }

  // Visibility test using only geometry: is any of the target's probe points visible?
  canSee(target) {
    if (!target.alive) return false;
    if (this.self.blindUntil > this.self.time && this.self.blindK > 0.35) return false;   // flashed
    const eye = this.self.eye(this._e.clone());
    const d = Math.hypot(target.pos.x - eye.x, target.pos.z - eye.z);
    if (d > this.cfg.range) return false;
    const ang = Math.abs(wrapAngle(yawTo(this.self.pos, target.pos) - this.self.yaw));
    if (ang > this.cfg.fov / 2 && d > this.cfg.peripheralRange) return false;
    const h = target.bodyHeight;
    const probes = [h - 0.14, h * 0.62, h * 0.3];
    const lean = [1, 0.45, 0];   // a leaning head is out beside the cover, the body half as far
    for (let i = 0; i < 3; i++) {
      const p = new THREE.Vector3(target.pos.x + (target.leanX || 0) * lean[i], target.pos.y + probes[i], target.pos.z + (target.leanZ || 0) * lean[i]);
      if (this.occ.lineOfSight(eye, p) && !this.smoke?.smokeBlocks(eye, p)) return { point: p };
    }
    return false;
  }

  update(target, dt, time) {
    const bb = this.bb;
    bb.time = time;
    const seen = this.canSee(target);
    if (seen) {
      if (!bb.targetVisible) {
        bb.visibleSince = time;
        // reaction time differs every time: slower for something at the edge of view, far away,
        // only a head showing, or right after the last sighting was lost a while ago; faster when
        // it was expected right there (seen moments ago)
        const eye = this.self.eye(this._e);
        const ang = Math.abs(wrapAngle(yawTo(this.self.pos, target.pos) - this.self.yaw));
        const d = Math.hypot(target.pos.x - eye.x, target.pos.z - eye.z);
        let rt = this.cfg.reactionTime * (0.75 + 0.5 * this.rng.next());
        rt += ang > 0.6 ? 0.06 + 0.1 * (ang - 0.6) : 0;
        rt += Math.max(0, d - 15) * 0.003;
        if (target.bodyHeight < 1.2 || seen.point.y - target.pos.y > target.bodyHeight - 0.3 && Math.abs(target.lean || 0) > 0.3) rt += 0.05;
        if (time - bb.lastSeenTime < 1.2 && bb.lastKnownPos && bb.lastKnownPos.distanceTo(target.pos) < 3) rt *= 0.6;
        bb.reactNeed = rt;
      }
      bb.targetVisible = true;
      bb.targetConfirmed = time - bb.visibleSince >= (bb.reactNeed ?? this.cfg.reactionTime);
      const newPos = target.pos.clone();
      if (bb.lastKnownPos && time - bb.lastSeenTime < 0.3) {
        // velocity estimated from successive observations, smoothed
        const v = newPos.clone().sub(bb.lastKnownPos).divideScalar(Math.max(1e-3, time - bb.lastSeenTime));
        bb.lastKnownVel.lerp(v, 0.35);
      } else bb.lastKnownVel.set(0, 0, 0);
      // sighting history: the aim reacts to these with a human delay (see AimSkill.trackDelay)
      if (time - bb.lastSeenTime > 0.3) bb.track.length = 0;
      bb.track.push({ t: time, x: newPos.x, y: newPos.y, z: newPos.z });
      while (bb.track.length > 2 && bb.track[0].t < time - 0.8) bb.track.shift();
      bb.lastKnownPos = newPos;
      bb.lastSeenEye = seen.point.clone();
      bb.lastSeenTime = time;
      bb.stalemate = 0;
    } else {
      if (bb.targetVisible) bb.lostSightAt = time;
      bb.targetVisible = false;
      bb.targetConfirmed = false;
    }
    if (time - Math.max(bb.lastSeenTime, bb.heardTime) > this.cfg.memory) { bb.lastKnownPos = null; bb.heardPos = null; }
    bb.pressure = Math.max(0, bb.pressure - dt * 0.18);
  }

  // Shot sound from an enemy at `pos` (the sound event carries only its origin).
  onSound(pos, loudness, time) {
    const d = pos.distanceTo(this.self.pos);
    if (d > Math.min(this.cfg.hearing, loudness)) return;
    const noise = 0.6 + d * 0.12;
    this.bb.heardPos = new THREE.Vector3(pos.x + this.rng.gauss() * noise, 0, pos.z + this.rng.gauss() * noise);
    this.bb.heardTime = time;
    this.bb.log('heard', { d: Number(d.toFixed(1)) });
  }

  // Incoming paint passed close by or splatted near me: raise pressure, remember direction.
  onIncoming(ballPos, ballVel, time) {
    const bb = this.bb;
    bb.pressure = Math.min(1, bb.pressure + 0.28);
    bb.lastNearMiss = time;
    bb.threatDir = ballVel.clone().setY(0).normalize().negate();
  }
}
