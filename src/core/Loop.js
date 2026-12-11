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
