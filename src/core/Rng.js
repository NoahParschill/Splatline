// Seeded PRNG (mulberry32). All gameplay randomness must come from here (no unseeded browser RNG).
export class Rng {
  constructor(seed = 1) { this.seed(seed); }

  seed(s) {
    this._s = (s >>> 0) || 0x9e3779b9;
    this.initialSeed = s >>> 0;
    return this;
  }

  next() {
    let t = (this._s = (this._s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  chance(p) { return this.next() < p; }

  // Approximately normal (Irwin-Hall, 4 samples), mean 0, sd ~1.
  gauss() {
    return (this.next() + this.next() + this.next() + this.next() - 2) * 1.7320508;
  }

  // Derive an independent stream (e.g. per actor) deterministically.
  fork(tag = 0) { return new Rng((Math.imul(this.initialSeed ^ 0x5bd1e995, 31) + tag * 0x27d4eb2d) >>> 0); }
}
