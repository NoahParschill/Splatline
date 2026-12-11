// Frame timing statistics + renderer counters (draw calls, triangles).
export class Perf {
  constructor(size = 240) {
    this.size = size;
    this.frames = new Float32Array(size); // frame time ms (rAF to rAF)
    this.cpu = new Float32Array(size);    // main-thread work per frame ms
    this.i = 0;
    this.n = 0;
    this.drawCalls = 0;
    this.triangles = 0;
    this.lastFrameStart = 0;
  }

  begin(now) { this.workStart = now; }

  end(now, info) {
    const frame = this.lastFrameStart ? now - this.lastFrameStart : 0;
    this.lastFrameStart = now;
    if (frame > 0) {
      this.frames[this.i] = frame;
      this.cpu[this.i] = now - this.workStart;
      this.i = (this.i + 1) % this.size;
      this.n = Math.min(this.n + 1, this.size);
    }
    if (info) { this.drawCalls = info.render.calls; this.triangles = info.render.triangles; }
  }

  samples(arr = this.frames) {
    const out = [];
    for (let k = 0; k < this.n; k++) out.push(arr[(this.i - this.n + k + this.size) % this.size]);
    return out;
  }

  stats() {
    const f = this.samples().sort((a, b) => a - b);
    const c = this.samples(this.cpu).sort((a, b) => a - b);
    if (!f.length) return { fps: 0, avgMs: 0, p50: 0, p95: 0, p99: 0, cpuAvg: 0, cpuP95: 0, drawCalls: this.drawCalls, triangles: this.triangles, n: 0 };
    const avg = f.reduce((a, b) => a + b, 0) / f.length;
    const q = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
    return {
      fps: 1000 / avg, avgMs: avg, p50: q(f, 0.5), p95: q(f, 0.95), p99: q(f, 0.99),
      cpuAvg: c.reduce((a, b) => a + b, 0) / c.length, cpuP95: q(c, 0.95),
      drawCalls: this.drawCalls, triangles: this.triangles, n: f.length,
    };
  }
}
