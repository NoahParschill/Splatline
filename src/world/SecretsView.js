// The look of a map's secrets (world/Secrets.js). The map's view builds one mesh per piece (in world
// coordinates, at its closed / resting place) and registers it here; update() moves them with the
// state of the Secrets of the running sim, so it works the same in solo play and online:
//
//   const sv = new SecretsView();
//   sv.passage('shelf', shelfMesh);          // slides / swings / sinks by the passage's motion
//   sv.glow('book', haloMesh);               // shown (and pulsing) while the switch is ready
//   sv.trap('lamp', chandelierMesh, { drop: 2.8 });   // shakes while warning, falls, rises again
//   sv.trap('trapdoor', lidMesh);            // pit: the lid sinks to the bottom of the pit
//   group.userData.secretsView = sv;         // the Game calls sv.update(sim.secrets, sim.time)
//
// Give every glow its own material (it fades in and out); swung meshes need to be at the world origin
// (merged geometry in world coordinates is).
import { openness, pitOpenness } from './Secrets.js';

const smooth = (t) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };

export class SecretsView {
  constructor() {
    this.passages = new Map();
    this.glows = new Map();
    this.traps = new Map();
  }

  passage(id, obj) { this.passages.set(id, { obj, base: obj.position.clone() }); return this; }
  glow(id, obj) { this.glows.set(id, obj); return this; }
  trap(id, obj, { drop = 3 } = {}) { this.traps.set(id, { obj, base: obj.position.clone(), drop }); return this; }

  update(secrets, time) {
    if (!secrets) return;
    for (const [id, { obj, base }] of this.passages) {
      const p = secrets.get(id);
      if (!p) continue;
      const k = openness(p, time);
      if (p.motion === 'swing') {
        const a = p.angle * k, c = Math.cos(a), s = Math.sin(a), h = p.hinge;
        obj.rotation.y = a;
        obj.position.set(h.x - (h.x * c + h.z * s), 0, h.z - (-h.x * s + h.z * c));
      } else obj.position.copy(base).addScaledVector(p.travel, k);
    }
    for (const [id, obj] of this.glows) {
      const sw = secrets.get(id);
      if (!sw) continue;
      obj.visible = secrets.ready(sw, time);
      if (obj.visible && obj.material) obj.material.opacity = 0.45 + 0.2 * Math.sin(time * 4);
    }
    for (const [id, { obj, base, drop }] of this.traps) {
      const t = secrets.get(id);
      if (!t) continue;
      obj.position.copy(base);
      if (t.warnUntil > 0) { obj.position.x += Math.sin(time * 71) * 0.025; obj.position.z += Math.cos(time * 83) * 0.025; }
      else if (t.kind === 'pit') obj.position.y -= t.depth * pitOpenness(t, time);
      else if (t.kind === 'fall' && time < t.cdUntil) {
        // falls in a third of a second, stays down, rises back during the last two seconds of the cooldown
        const since = time - (t.cdUntil - t.cooldown);
        const down = Math.min(1, since / 0.35) ** 2, up = smooth((time - (t.cdUntil - 2)) / 2);
        obj.position.y -= drop * down * (1 - up);
      }
    }
  }
}
