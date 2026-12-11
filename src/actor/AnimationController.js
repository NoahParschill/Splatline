// Drives a character's AnimationMixer from simulation state:
//  - locomotion blend (idle / run / strafe) weighted by local velocity, playback rate by speed
//  - upper-body 1D aim blend (aimDown <- rest -> aimUp) from pitch
//  - shoulder-pivot yaw: body yaw lags the aim yaw; the difference is applied at spine/chest
//  - additive one-shots: shoot recoil, hit reaction; override: reload; terminal: death
import * as THREE from 'three';
import { STATE } from './States.js';
import { ACTOR } from './Actor.js';
import { clamp, wrapAngle } from '../core/math.js';

export const ANIMATION_NAMES = ['idle', 'run', 'strafe', 'aimUp', 'aimDown', 'shoot', 'reload', 'hit', 'death'];

export class AnimationController {
  constructor(character) {
    this.char = character;
    this.mixer = new THREE.AnimationMixer(character.mesh);
    this.actions = {};
    const c = character.clips;
    for (const name of ANIMATION_NAMES) {
      let clip = c[name];
      if (name === 'shoot' || name === 'hit') {
        clip = THREE.AnimationUtils.makeClipAdditive(clip.clone());
      }
      const a = this.mixer.clipAction(clip);
      if (name === 'shoot' || name === 'hit') a.blendMode = THREE.AdditiveAnimationBlendMode;
      if (['shoot', 'hit', 'death'].includes(name)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = name === 'death'; }
      a.enabled = true;
      a.setEffectiveWeight(0);
      a.play();
      this.actions[name] = a;
    }
    this.actions.shoot.stop();
    this.actions.hit.stop();
    this.actions.death.stop();
    this.bodyYaw = 0;
    this.aimYawOffset = 0;
    this.lastShot = -1;
    this.dead = false;
    this.w = { idle: 1, run: 0, strafe: 0, reload: 0 };
    // The mixer only writes a bone when its blended value changed since the last frame, so a pose
    // added on top (aim twist here, crouch / lean / broom in CharacterView) would pile up frame after
    // frame on a bone whose animation stands still. Each frame starts from the mixer's last output.
    this.bones = Object.values(character.bones);
    this.clean = this.bones.map((b) => [b.quaternion.clone(), b.position.clone()]);
  }

  restore() { this.bones.forEach((b, i) => { b.quaternion.copy(this.clean[i][0]); b.position.copy(this.clean[i][1]); }); }
  mix(dt) {
    this.mixer.update(dt);
    this.bones.forEach((b, i) => { this.clean[i][0].copy(b.quaternion); this.clean[i][1].copy(b.position); });
  }

  // Called each render frame with interpolated actor data.
  update(actor, dt, time, yaw) {
    const A = this.actions;
    const st = actor.states.state;
    this.restore();

    if (!actor.alive) {
      if (!this.dead) {
        this.dead = true;
        A.hit.reset().setEffectiveWeight(1).play();
        A.death.reset().setEffectiveWeight(1).play();
        for (const n of ['idle', 'run', 'strafe', 'aimUp', 'aimDown', 'reload']) A[n].setEffectiveWeight(0);
      }
      this.mix(dt);
      return;
    }
    if (this.dead) { this.dead = false; A.death.stop(); A.hit.stop(); this.bodyYaw = yaw; }

    // --- locomotion weights
    const lv = actor.localVel || { x: 0, z: 0 };
    const speed = Math.hypot(lv.x, lv.z);
    const s = clamp(speed / ACTOR.runSpeed, 0, 1);
    const strafeAmt = speed > 0.1 ? clamp(Math.abs(lv.x) / speed, 0, 1) : 0;
    const target = { idle: 1 - s, run: s * (1 - strafeAmt), strafe: s * strafeAmt };
    const k = 1 - Math.exp(-dt * 10);
    for (const n of ['idle', 'run', 'strafe']) {
      this.w[n] += (target[n] - this.w[n]) * k;
      A[n].setEffectiveWeight(this.w[n]);
    }
    const rate = clamp(speed / ACTOR.runSpeed, 0.4, 1.4);
    A.run.timeScale = (lv.z >= -0.1 ? 1 : -1) * rate;   // backwards run = reversed cycle
    A.strafe.timeScale = (lv.x >= 0 ? 1 : -1) * rate;

    // --- reload override
    const reloading = st === STATE.RELOAD || actor.ammo.isReloading;
    this.w.reload += ((reloading ? 1 : 0) - this.w.reload) * (1 - Math.exp(-dt * 12));
    A.reload.setEffectiveWeight(this.w.reload);
    if (reloading) A.reload.time = actor.ammo.reloadProgress * A.reload.getClip().duration;
    A.reload.timeScale = 0;

    // --- 1D aim blend from pitch
    const p = clamp(actor.pitch / 1.2, -1, 1) * (1 - this.w.reload);
    A.aimUp.setEffectiveWeight(Math.max(0, p));
    A.aimDown.setEffectiveWeight(Math.max(0, -p));

    // --- one-shots
    if (actor.lastShotTime !== this.lastShot && actor.lastShotTime > time - 0.2) {
      this.lastShot = actor.lastShotTime;
      A.shoot.reset().setEffectiveWeight(1).play();
    }

    this.mix(dt);

    // --- shoulder-pivot yaw: body follows aim with lag, upper body covers the rest
    if (speed > 0.6) this.bodyYaw = approach(this.bodyYaw, yaw, dt * 6);
    let diff = wrapAngle(yaw - this.bodyYaw);
    const maxTwist = 1.0;
    if (Math.abs(diff) > maxTwist) { this.bodyYaw = wrapAngle(yaw - Math.sign(diff) * maxTwist); diff = Math.sign(diff) * maxTwist; }
    this.aimYawOffset = diff;
    const B = this.char.bones;
    // yaw about the parent's vertical axis (hips stay aligned with the movement direction)
    B.spine.quaternion.premultiply(QY.setFromAxisAngle(UP, diff * 0.4));
    B.chest.quaternion.premultiply(QY.setFromAxisAngle(UP, diff * 0.6));
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const QY = new THREE.Quaternion();
function approach(a, b, rate) { const d = wrapAngle(b - a); return a + d * Math.min(1, rate); }
