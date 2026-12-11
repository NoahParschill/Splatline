// Actor animation/action state machine (renderer-free). The AnimationController reads `state`.
export const STATE = {
  IDLE: 'idle', RUN: 'run', STRAFE: 'strafe', RELOAD: 'reload', HIT: 'hit', DEAD: 'dead',
};

export class ActorStates {
  constructor() {
    this.state = STATE.IDLE;
    this.time = 0;
    this.locomotion = STATE.IDLE;
  }

  set(s) {
    if (this.state === STATE.DEAD && s !== STATE.IDLE) return;
    if (this.state !== s) { this.state = s; this.time = 0; }
  }

  // Locomotion is derived from local velocity: forward/back -> run, sideways -> strafe.
  updateLocomotion(localX, localZ, dt) {
    this.time += dt;
    const speed = Math.hypot(localX, localZ);
    if (speed < 0.4) this.locomotion = STATE.IDLE;
    else if (Math.abs(localX) > Math.abs(localZ) * 1.2) this.locomotion = STATE.STRAFE;
    else this.locomotion = STATE.RUN;
    if (this.state === STATE.IDLE || this.state === STATE.RUN || this.state === STATE.STRAFE) this.state = this.locomotion;
    if (this.state === STATE.HIT && this.time > 0.35) this.state = this.locomotion;
  }
}
