// Utility scoring layer: each tactical option gets a score from considerations; the best one wins,
// with a commitment bonus for the current intent to avoid dithering.
import { clamp } from '../core/math.js';

const curve = {
  linear: (x) => clamp(x, 0, 1),
  inv: (x) => 1 - clamp(x, 0, 1),
  smoothstep: (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); },
  bell: (x, c, w) => Math.exp(-((x - c) * (x - c)) / (2 * w * w)),
};

export const OPTIONS = {
  engage(c) {
    if (!c.bb.targetVisible) return 0;
    const ammo = c.self.ammo.mag > 0 ? 1 : 0.1;
    const conf = c.bb.targetConfirmed ? 1 : 0.7;
    const exposedPenalty = c.bb.pressure > 0.7 && !c.inCover ? 0.6 : 1;
    return 0.85 * ammo * conf * exposedPenalty;
  },
  takeCover(c) {
    if (c.inCover && c.bb.pressure < 0.5) return 0;
    const reloading = c.self.ammo.isReloading ? 0.5 : 0;
    const lowAmmo = c.self.ammo.mag <= Math.ceil(c.self.gun.magSize * 0.15) ? 0.3 : 0;
    const press = curve.smoothstep(c.bb.pressure / 0.6);
    const exposed = c.bb.targetVisible && !c.inCover ? 0.25 : 0;
    return clamp(press * 0.7 + reloading + lowAmmo + exposed, 0, 1) * (c.threatPos ? 1 : 0);
  },
  retreat(c) {
    if (!c.threatPos) return 0;
    const close = curve.inv((c.threatDist - 4) / 10);
    return c.bb.pressure > 0.75 ? 0.5 + 0.4 * close : 0.15 * close * c.bb.pressure;
  },
  holdAngle(c) {
    if (c.bb.targetVisible || !c.bb.lastKnownPos) return 0;
    const age = c.bb.time - c.bb.lastSeenTime;
    if (age > 12) return 0.1;
    const fresh = curve.inv(age / 12);
    const boredom = curve.inv(c.bb.stalemate / 7);
    return (c.inCover ? 0.7 : 0.45) * fresh * boredom;
  },
  flank(c) {
    if (c.bb.targetVisible || !c.threatPos) return 0;
    const age = c.bb.knowledgeAge();
    if (age > 18) return 0;
    const patience = curve.smoothstep((c.bb.stalemate - 2.5) / 5);
    const healthy = c.self.ammo.mag > c.self.gun.magSize * 0.3 ? 1 : 0.4;
    return 0.8 * patience * healthy * (c.bb.pressure > 0.5 ? 0.4 : 1);
  },
  reposition(c) {
    if (c.bb.targetVisible || !c.threatPos) return 0;
    const age = c.bb.knowledgeAge();
    const lost = curve.smoothstep((c.bb.time - c.bb.lostSightAt - 1) / 4);
    return 0.5 * lost * curve.inv(age / 20) * (c.bb.stalemate > 9 ? 1.3 : 1);
  },
  reload(c) {
    const a = c.self.ammo;
    if (a.isReloading) return c.bb.targetVisible ? 0.3 : 0.75;
    if (a.mag >= a.gun.magSize || a.reserve <= 0) return 0;
    const missing = 1 - a.mag / a.gun.magSize;
    return c.bb.targetVisible ? 0 : 0.2 + 0.6 * missing * (c.inCover ? 1 : 0.6);
  },
  search(c) {
    return c.threatPos ? 0.08 : 0.4;
  },
};

export class UtilityAI {
  constructor(opts = {}) {
    this.commitBonus = opts.commitBonus ?? 0.12;
    this.minCommit = opts.minCommit ?? 0.6;
    this.lastScores = {};
  }

  score(c) {
    const s = {};
    for (const [k, fn] of Object.entries(OPTIONS)) s[k] = fn(c);
    return s;
  }

  choose(c) {
    const s = this.score(c);
    const cur = c.bb.intent;
    if (s[cur] !== undefined) s[cur] += this.commitBonus;
    this.lastScores = s;
    let best = cur, bv = -1;
    for (const [k, v] of Object.entries(s)) if (v > bv) { bv = v; best = k; }
    // short minimum commitment unless something urgent (engage / takeCover) jumps in
    if (best !== cur && c.bb.time - c.bb.intentSince < this.minCommit && best !== 'engage' && best !== 'takeCover' && s[cur] > 0.05) return cur;
    return best;
  }
}
