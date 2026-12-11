// Wall-clock helper for the render loop. Simulation never reads this; it only receives fixed dt.
export class Clock {
  constructor(now = () => performance.now()) {
    this.now = now;
    this.last = now();
    this.elapsed = 0;
  }

  // Returns seconds since last call, clamped so a background tab cannot explode the sim.
  delta(max = 0.25) {
    const t = this.now();
    let dt = (t - this.last) / 1000;
    this.last = t;
    if (dt > max) dt = max;
    if (dt < 0) dt = 0;
    this.elapsed += dt;
    return dt;
  }
}
