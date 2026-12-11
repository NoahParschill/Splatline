// Fixed-timestep simulation with interpolated rendering ("fix your timestep").
export const TICK_RATE = 60;
export const TICK_DT = 1 / TICK_RATE;

export class Loop {
  constructor({ step, render, clock, maxSteps = 8 }) {
    this.step = step;       // (dt) => void, called with TICK_DT
    this.render = render;   // (alpha, frameDt) => void
    this.clock = clock;
    this.maxSteps = maxSteps;
    this.acc = 0;
    this.running = false;
    this.ticks = 0;
    this._raf = 0;
    this.fpsLimit = 0;      // render at most this many frames per second (0 = every display frame)
    this._lastFrame = 0;
    this._frame = this._frame.bind(this);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.clock.delta();
    this._raf = requestAnimationFrame(this._frame);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this._raf);
  }

  _frame() {
    if (!this.running) return;
    this._raf = requestAnimationFrame(this._frame);
    if (this.fpsLimit > 0) {
      // skip display frames until the next one is due (a little early is fine: rAF is quantised)
      const now = performance.now(), due = 1000 / this.fpsLimit;
      if (now - this._lastFrame < due - 1.5) return;
      this._lastFrame = now - Math.min(due, Math.max(0, now - this._lastFrame - due));
    }
    const dt = this.clock.delta();
    this.acc += dt;
    let n = 0;
    while (this.acc >= TICK_DT && n < this.maxSteps) {
      this.step(TICK_DT);
      this.acc -= TICK_DT;
      this.ticks++;
      n++;
    }
    if (n === this.maxSteps) this.acc = 0; // drop backlog instead of spiralling
    this.render(this.acc / TICK_DT, dt);
  }
}
