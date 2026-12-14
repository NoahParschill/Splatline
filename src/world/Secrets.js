// Secrets: hidden switches, passages and traps that any map can use. Renderer-free and deterministic
// (no randomness, everything runs on sim time): the server's Sim, headless bots and tests agree;
// online clients only show the state from the snapshot (pack / unpack) and the events.
//
//  switch   a small, hidden-looking object (book, candle holder, lever, crystal ...). A paint ball that
//           hits its box triggers it. One switch triggers one or more actions (passages / traps).
//           It is ready (glows faintly) while any of its actions is ready.
//  passage  a wall, shelf, fireplace or rock slab. Closed it blocks walking, paint and sight; open
//           for `openFor` seconds (default 12), then it closes again, but never while somebody
//           stands in it. Bots' navigation follows it. The view moves it with `motion`:
//           'slide' (along `travel`), 'swing' (about `hinge` by `angle`) or 'sink' (down into the floor).
//  trap     fall   after `warn` s (creaking, dust) everybody in `area` is out. It counts as an
//                  elimination ("TRAP") for whoever hit the switch; the shooter's teammates are spared.
//           pit    the floor of `area` opens into a pit `depth` deep for `lasts` s: whoever stands
//                  there drops in (not out, but trapped until they climb out over the wall).
//           burst  a paint burst like a splat grenade at `pos` (barrel, geyser).
//           cloud  a smoke cloud like a smoke grenade at `pos` (spores).
//           Cooldown `cooldown` s (30-45) after the trap fired; the switch shows when it is ready.
//
// A map builds one Secrets next to its Occluders in its create function and returns it as `secrets`:
//
//   const secrets = new Secrets(occ);
//   secrets.addSwitch({ id: 'book', box: [[4, 1.2, 9.7], [4.3, 1.5, 10]], look: 'book', triggers: ['shelf', 'lamp'] });
//   secrets.addPassage({ id: 'shelf', door: [[6, 0, 9.8], [9, 2.6, 10.1]], motion: 'slide', openFor: 12 });
//   secrets.addTrap({ id: 'lamp', area: [[-3, 0, 4], [3, 3, 9]], kind: 'fall', warn: 0.8, cooldown: 35 });
//   return { occluders: occ, spawns, field, secrets };
//
// Boxes are [min, max] with min / max as [x, y, z] (or Vector3). The switch box and the passage box
// become collision boxes of the map (a switch is solid: put it on a wall). Symmetric maps use
// Kit.addSwitch / addPassage / addTrap (MapKit.js), which mirror them to the south half.
// The map's view draws the look of each piece and registers its meshes with a SecretsView
// (SecretsView.js): the moving wall, the glow of the switch, the falling object, the pit lid.
import * as THREE from 'three';
import { ACTOR } from '../actor/Actor.js';

export const SECRET = {
  openFor: 12,         // s a passage stays open
  openAnim: 0.6,       // s it takes to open
  closeAnim: 0.8,      // s it takes to close (the last seconds of the open time)
  warn: { fall: 0.8, pit: 0.8, burst: 0.4, cloud: 0.4 },
  cooldown: 35,
  pitDepth: 1.4,       // within what a player can climb out (Actor.mantleMax is 1.7)
  pitFor: 10,
};
const smooth = (t) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
const r2 = (v) => Math.round(v * 100) / 100;
const V = (a) => (a.isVector3 ? a.clone() : new THREE.Vector3(a[0], a[1], a[2]));
const list = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

// How far a passage is open right now (0 closed .. 1 open), for the view.
export const openness = (p, time) => (p.open ? Math.min(smooth((time - p.openedAt) / SECRET.openAnim), smooth((p.until - time) / SECRET.closeAnim)) : 0);
// How far a pit lid is open (0..1): it drops over half a second.
export const pitOpenness = (t, time) => (t.pit?.open ? Math.min(smooth((time - (t.cdUntil - t.cooldown)) / 0.5), smooth((t.pitUntil - time) / 0.5)) : 0);

export class Secrets {
  constructor(occ) {
    this.occ = occ;
    this.switches = [];
    this.passages = [];
    this.traps = [];
    this.byId = new Map();
    this.byBox = new Map();      // collision box -> switch
    this.onGate = null;          // (passage, closed): the Sim keeps the bots' nav grid in step
    this._linked = false;
  }

  _add(list, o) {
    if (this.byId.has(o.id)) throw new Error(`secret id used twice: ${o.id}`);
    list.push(o);
    this.byId.set(o.id, o);
    this._linked = false;
    return o;
  }

  get(id) { return this.byId.get(id); }

  addSwitch({ id, box, look = 'lever', triggers }) {
    const b = this.occ.add(V(box[0]), V(box[1]), 'switch');
    const sw = { type: 'switch', id, box: b, look, triggers: list(triggers), targets: [] };
    this.byBox.set(b, sw);
    return this._add(this.switches, sw);
  }

  addPassage({ id, door, motion = 'slide', openFor = SECRET.openFor, travel, hinge, angle = -Math.PI / 2, kind = 'tall' }) {
    const min = V(door[0]), max = V(door[1]);
    const box = this.occ.add(min, max, kind);
    box.door = true;          // a moving wall keeps no paint (see the splat handler of the Game)
    box.gate = true;
    this.occ.gates.push(box);
    const size = max.clone().sub(min);
    const p = { type: 'passage', id, box, motion, openFor, open: false, openedAt: -1e9, until: 0 };
    if (motion === 'slide') p.travel = travel ? V(travel) : size.x >= size.z ? new THREE.Vector3(size.x, 0, 0) : new THREE.Vector3(0, 0, size.z);
    else if (motion === 'sink') p.travel = new THREE.Vector3(0, -(size.y + 0.05), 0);
    else { p.hinge = hinge ? { x: hinge[0], z: hinge[1] } : { x: min.x, z: min.z }; p.angle = angle; }
    return this._add(this.passages, p);
  }

  addTrap({ id, area, kind = 'fall', warn = SECRET.warn[kind], cooldown = SECRET.cooldown, pos, depth = SECRET.pitDepth, lasts = SECRET.pitFor }) {
    const min = V(area[0]), max = V(area[1]);
    const t = { type: 'trap', id, kind, min, max, warn, cooldown, cdUntil: 0, warnUntil: 0, by: null, sw: null, pit: null, pitUntil: 0, walls: [], depth, lasts };
    t.pos = pos ? V(pos) : new THREE.Vector3((min.x + max.x) / 2, min.y + 0.3, (min.z + max.z) / 2);
    if (kind === 'pit') {
      t.pit = this.occ.addPit(min, max, depth);
      // the pit's walls: thin boxes along the edge, solid only while it is open (see Occluders.off)
      const w = 0.12;
      for (const [a, b] of [[[min.x, min.z], [max.x, min.z + w]], [[min.x, max.z - w], [max.x, max.z]], [[min.x, min.z + w], [min.x + w, max.z - w]], [[max.x - w, min.z + w], [max.x, max.z - w]]]) {
        const box = this.occ.add(new THREE.Vector3(a[0], -depth, a[1]), new THREE.Vector3(b[0], 0, b[1]), 'low');
        box.gate = true; box.off = true;
        t.walls.push(box);
      }
    }
    return this._add(this.traps, t);
  }

  _link() {
    if (this._linked) return;
    for (const sw of this.switches) {
      sw.targets = sw.triggers.map((id) => {
        const a = this.byId.get(id);
        if (!a || a.type === 'switch') throw new Error(`switch ${sw.id} triggers unknown ${id}`);
        return a;
      });
    }
    this._linked = true;
  }

  ready(a, time) {
    if (a.type === 'passage') return !a.open;
    if (a.type === 'trap') return a.warnUntil === 0 && time >= a.cdUntil && !a.pit?.open;
    this._link();
    return a.targets.some((x) => this.ready(x, time));
  }

  // ---- triggering ---------------------------------------------------------------------------
  // A paint ball of `by` hit `box`. Returns true when it was a switch that was ready.
  onSplat(sim, e) {
    if (!e.ball || !e.box) return false;
    const sw = this.byBox.get(e.box);
    return sw ? this.trigger(sw, e.ball.owner, sim) : false;
  }

  trigger(sw, by, sim) {
    this._link();
    let any = false;
    for (const a of sw.targets) {
      if (!this.ready(a, sim.time)) continue;
      if (a.type === 'passage') this._open(a, sw, by, sim); else this._arm(a, sw, by, sim);
      any = true;
    }
    return any;
  }

  _open(p, sw, by, sim) {
    p.open = true; p.box.off = true;
    p.openedAt = sim.time; p.until = sim.time + p.openFor;
    this.onGate?.(p, false);
    sim.events.emit('secretOpen', { passage: p, switch: sw, by });
  }

  _close(p) {
    p.open = false; p.box.off = false;
    this.onGate?.(p, true);
  }

  _arm(t, sw, by, sim) {
    t.warnUntil = sim.time + t.warn; t.by = by; t.sw = sw;
    sim.events.emit('trapWarn', { trap: t, switch: sw, by });
  }

  _fire(t, sim) {
    const by = t.by;
    t.warnUntil = 0;
    t.cdUntil = sim.time + t.cooldown;
    const victims = [];
    if (t.kind === 'fall') {
      for (const p of sim.players) {
        if (p.alive && p.team !== by.team && this.inArea(t, p) && sim.trapKill(p, by, new THREE.Vector3(p.pos.x, p.pos.y + p.bodyHeight * 0.6, p.pos.z))) victims.push(p);
      }
    } else if (t.kind === 'pit') this._setPit(t, true, sim.time + t.lasts);
    else sim.trapBurst(t, by);
    sim.events.emit('trapFire', { trap: t, by, victims });
  }

  _setPit(t, open, until = 0) {
    t.pit.open = open; t.pitUntil = until;
    for (const w of t.walls) w.off = !open;
  }

  inArea(t, p) {
    const { x, y, z } = p.pos;
    return x >= t.min.x && x <= t.max.x && z >= t.min.z && z <= t.max.z && y + p.bodyHeight >= t.min.y && y <= t.max.y;
  }

  // Somebody (alive) overlaps the passage box.
  occupied(p, players) {
    const { min: b, max: c } = p.occupancy ?? p.box, r = ACTOR.radius + 0.28;
    for (const a of players) {
      if ((!a.alive && !a.downed) || a.left || a.pos.y >= c.y || a.pos.y + a.bodyHeight <= b.y) continue;
      const dx = Math.max(b.x - a.pos.x, 0, a.pos.x - c.x), dz = Math.max(b.z - a.pos.z, 0, a.pos.z - c.z);
      if (dx * dx + dz * dz < r * r) return true;
    }
    return false;
  }

  // Once per sim tick (server / local Sim only).
  step(sim) {
    const time = sim.time;
    for (const p of this.passages) {
      if (!p.open || time < p.until - SECRET.closeAnim - 0.1) continue;
      // nobody gets shut in: while somebody stands in the doorway the passage holds at "about to close"
      if (this.occupied(p, sim.players)) p.until = Math.max(p.until, time + SECRET.closeAnim + 0.1);
      else if (time >= p.until) this._close(p);
    }
    for (const t of this.traps) {
      if (t.warnUntil > 0 && time >= t.warnUntil) this._fire(t, sim);
      if (t.pit?.open && time >= t.pitUntil - 0.55) {
        if (sim.players.some((p) => p.alive && this.inArea(t, p))) t.pitUntil = time + 1;
        else if (time >= t.pitUntil) this._setPit(t, false);
      }
    }
  }

  // A new round: everything closed and ready again.
  reset() {
    for (const p of this.passages) if (p.open) this._close(p);
    for (const t of this.traps) { t.cdUntil = 0; t.warnUntil = 0; t.by = null; if (t.pit?.open) this._setPit(t, false); }
  }

  // ---- network ------------------------------------------------------------------------------
  // Snapshot part: per passage [seconds still open, seconds since it opened] or 0; per trap
  // [cooldown left, warning left, pit open left].
  pack(time) {
    return {
      p: this.passages.map((p) => (p.open ? [r2(Math.max(0, p.until - time)), r2(time - p.openedAt)] : 0)),
      t: this.traps.map((t) => [r2(Math.max(0, t.cdUntil - time)), t.warnUntil > 0 ? r2(Math.max(0.01, t.warnUntil - time)) : 0, t.pit?.open ? r2(Math.max(0.01, t.pitUntil - time)) : 0]),
    };
  }

  unpack(s, time) {
    s.p.forEach((row, i) => {
      const p = this.passages[i];
      if (!p) return;
      const open = !!row;
      if (open !== p.open) { p.open = open; p.box.off = open; this.onGate?.(p, !open); }
      if (open) { p.until = time + row[0]; p.openedAt = time - row[1]; }
    });
    s.t.forEach((row, i) => {
      const t = this.traps[i];
      if (!t) return;
      t.cdUntil = time + row[0];
      t.warnUntil = row[1] > 0 ? time + row[1] : 0;
      if (t.pit) { if ((row[2] > 0) !== t.pit.open) this._setPit(t, row[2] > 0); t.pitUntil = time + row[2]; }
    });
  }
}
