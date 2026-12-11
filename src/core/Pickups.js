// Power-ups lying on the map (renderer-free, deterministic). Pickup spots come in mirrored pairs
// (the maps are point-symmetric, so neither side gets the better ones); a spot shows a power-up,
// whoever walks over it gets it, and the same kind appears there again POWER.respawn s later.
import * as THREE from 'three';

export const POWERUPS = ['jetpack', 'shield', 'rapid', 'armor', 'supply'];
export const POWER = {
  pairs: 3,            // mirrored pairs of spots per map
  respawn: 20,         // s until a taken spot has a new power-up
  firstAt: 6,          // s after the round start the spots fill
  radius: 1.0,         // pickup reach (horizontal)
  jetpack: 15, shield: 8, rapid: 10,   // durations (s)
  armor: 50,           // armour points (100 HP mode); one-hit mode: blocks one hit
  weights: { jetpack: 3, shield: 2, rapid: 2, armor: 2, supply: 1 },
};

// Spots for an arena: free ground away from the team spawns, spread over the field.
export function pickupSpots(arena, ffaSpots) {
  if (arena.pickupSpots) return arena.pickupSpots.map((p, i) => ({ id: i, x: p.x, z: p.z, y: p.y ?? 0 }));
  const spawns = arena.spawns.map((s) => s.pos);
  const { halfX, halfZ } = arena.field;
  const cand = ffaSpots.filter((s) => s.pos.z >= 0 && !(arena.waterAt?.(s.pos.x, s.pos.z) > 0) && Math.abs(s.pos.x) < halfX - 4 && s.pos.z < halfZ - 3 && spawns.every((p) => Math.hypot(p.x - s.pos.x, p.z - s.pos.z) > 7));
  // deterministic farthest-point choice, starting near the middle
  const out = [];
  let best = null, bd = Infinity;
  for (const c of cand) { const d = Math.hypot(c.pos.x, c.pos.z - halfZ * 0.35); if (d < bd) { bd = d; best = c; } }
  if (best) out.push(best.pos);
  while (best && out.length < POWER.pairs) {
    best = null; bd = -1;
    for (const c of cand) {
      let d = Infinity;
      for (const o of out) d = Math.min(d, Math.hypot(o.x - c.pos.x, o.z - c.pos.z), Math.hypot(-o.x - c.pos.x, -o.z - c.pos.z));
      if (d > bd) { bd = d; best = c; }
    }
    if (best) out.push(best.pos);
  }
  const spots = [];
  for (const p of out) { spots.push({ x: p.x, z: p.z, y: p.y || 0 }); spots.push({ x: -p.x, z: -p.z, y: p.y || 0 }); }
  return spots.map((p, i) => ({ id: i, ...p }));
}

export class Pickups {
  constructor(arena, ffaSpots, rng) {
    this.rng = rng;
    this.list = pickupSpots(arena, ffaSpots).map((s) => ({ ...s, pos: new THREE.Vector3(s.x, s.y, s.z), type: null, readyAt: 0 }));
    this.enabled = true;
  }

  pick() {
    const w = POWER.weights;
    let t = this.rng.next() * POWERUPS.reduce((a, k) => a + w[k], 0);
    for (const k of POWERUPS) { t -= w[k]; if (t < 0) return k; }
    return POWERUPS[0];
  }

  // New round: every mirrored pair gets its own kind for the whole round (the shield is always
  // one of them), all filling up POWER.firstAt s later. A taken one comes back as the same kind.
  reset(time) {
    const kinds = ['shield'];
    while (kinds.length < this.list.length / 2) {
      const k = this.pick();
      if (!kinds.includes(k) || kinds.length >= POWERUPS.length) kinds.push(k);
    }
    // shuffle so the shield is not always on the same spot
    for (let i = kinds.length - 1; i > 0; i--) { const j = Math.floor(this.rng.next() * (i + 1)); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
    for (let i = 0; i < this.list.length; i += 2) {
      for (const p of this.list.slice(i, i + 2)) { p.type = kinds[i / 2]; p.readyAt = time + POWER.firstAt; }
    }
  }

  ready(p, time) { return this.enabled && p.type && time >= p.readyAt; }

  // Players walking over a ready spot take it. give(actor, type) applies it.
  step(time, players, give) {
    if (!this.enabled) return;
    for (const p of this.list) {
      if (!this.ready(p, time)) continue;
      for (const a of players) {
        if (!a.alive || a.left) continue;
        if (Math.hypot(a.pos.x - p.pos.x, a.pos.z - p.pos.z) > POWER.radius || Math.abs(a.pos.y - p.pos.y) > 1.6) continue;
        give(a, p.type, p);
        p.readyAt = time + POWER.respawn;   // same kind again
        break;
      }
    }
  }
}
