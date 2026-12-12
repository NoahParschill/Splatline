// WOLFSDORF (voxel village): the block grid, written once as code, and everything derived from it
// that the simulation needs (collision boxes, spawns). Renderer-free.
//
// The map is point-symmetric like the other big maps: everything is described for the north half
// (z >= 0, ALPHA / blue side) and mirrored through the centre (x, z) -> (-x - 1, -z - 1) onto the
// south half (BRAVO / red side; wool changes colour). Small decor (the wolf, a scarecrow face)
// may differ between the halves.
import {
  B, INFO, Grid, HX, HZ, PAD, COLLIDE_PAD, GX, GZ, NY, Y0, isSolid, isOpaque, mirrorType, mirrorX, mirrorZ,
} from './VoxelBlocks.js';

function lcg(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
const hash2 = (x, z, s = 0) => { let h = Math.imul(x + 1013, 374761393) ^ Math.imul(z + 7919, 668265263) ^ Math.imul(s + 17, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// ------------------------------------------------------------------ the secrets (plain data)
// Wiring (by the secrets system, not built here): a paint hit on a switch box fires its passages
// and traps. Passages are drawn as closed walls today: their blocks form the meshes `secret_<id>`
// (src/world/Voxel.js) and the boxes with `box.secret === id` in the collision world; opening one
// = hide the mesh, drop the boxes (slide / swing / sink is the animation of the mesh).
// Coordinates are world metres [x, y, z]. Every entry is listed for the north half; `mirrorSecrets`
// derives the south copy (ids end in `_n` / `_s`).
const SECRETS_NORTH = {
  switches: [
    // The boxes stick a few centimetres out of the thing they belong to: a paint hit must reach the
    // switch before the wall / keg / scarecrow body behind it (see Secrets.onSplat).
    { id: 'bellLever', box: [[30.15, 10.0, 9.88], [30.85, 10.9, 10.36]], look: 'lever', triggers: ['churchDoor', 'greenDoor'] },   // church tower, inner face of the north wall
    { id: 'barnLantern', box: [[-37.9, 2.1, 25.6], [-37.1, 2.9, 26.2]], look: 'lantern', triggers: ['barnPit'] },             // hanging under the barn loft
    { id: 'wellKeg', box: [[2.0, 0.0, 1.0], [3.0, 1.0, 2.0]], look: 'keg', triggers: ['wellBurst'] },                               // the powder keg at the well
    { id: 'scarecrow', box: [[45.15, 3.1, 35.85], [45.85, 3.9, 36.35]], look: 'pumpkin', triggers: ['fieldSpores'] },               // jack-o-lantern head, south face
    { id: 'logLatch', box: [[-44.15, 1.2, 5.2], [-43.55, 1.9, 5.8]], look: 'latch', triggers: ['logFall'] },                        // iron latch on the east end of the stacked logs
  ],
  passages: [
    // church tower <-> covered way under the village green's north-east edge
    { id: 'churchDoor', door: [[27, 0, 7], [28, 3, 10]], motion: 'swing', hinge: [27, 7], openFor: 14, by: 'bellLever' },
    { id: 'greenDoor', door: [[9, 0, 7], [10, 3, 10]], motion: 'sink', openFor: 14, by: 'bellLever' },
    // a hay wall in the barn hides a store room
  ],
  traps: [
    { id: 'barnPit', area: [[-39, 0, 27], [-35, 1, 31]], kind: 'pit', warn: 0.8, cooldown: 40, by: 'barnLantern' },    // the planks floor in the barn opens
    { id: 'wellBurst', area: [[-1, 0, -1], [6, 3, 5]], kind: 'burst', warn: 0.8, cooldown: 35, by: 'wellKeg', pos: [2.5, 0.6, 1.5] },     // powder keg at the well
    { id: 'fieldSpores', area: [[41, 0, 33], [50, 3, 40]], kind: 'cloud', warn: 0.8, cooldown: 40, by: 'scarecrow', pos: [45.4, 1.0, 36.4] }, // pumpkin field
    { id: 'logFall', area: [[-52, 0, 3], [-46, 4, 9]], kind: 'fall', warn: 0.9, cooldown: 45, by: 'logLatch', pos: [-48, 1, 6] },       // stacked logs roll down the slope
  ],
};
const mb = (p) => [-p[0], p[1], -p[2]];
const mbox = ([a, b]) => { const p = mb(a), q = mb(b); return [[Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.min(p[2], q[2])], [Math.max(p[0], q[0]), Math.max(p[1], q[1]), Math.max(p[2], q[2])]]; };
export function mirrorSecrets(n) {
  const sid = (id) => id + '_s', nid = (id) => id + '_n';
  const out = { switches: [], passages: [], traps: [] };
  for (const s of n.switches) {
    const triggers = s.triggers || [];
    out.switches.push(
      { ...s, id: nid(s.id), triggers: triggers.map(nid) },
      { ...s, id: sid(s.id), box: mbox(s.box), triggers: triggers.map(sid) },
    );
  }
  for (const p of n.passages) {
    out.passages.push(
      { ...p, id: nid(p.id), by: nid(p.by) },
      { ...p, id: sid(p.id), door: mbox(p.door), by: sid(p.by), hinge: p.hinge ? [-p.hinge[0], -p.hinge[1]] : undefined },
    );
  }
  for (const t of n.traps) {
    out.traps.push(
      { ...t, id: nid(t.id), by: nid(t.by) },
      { ...t, id: sid(t.id), area: mbox(t.area), by: sid(t.by), pos: t.pos ? mb(t.pos) : undefined },
    );
  }
  return out;
}
export const SECRETS = mirrorSecrets(SECRETS_NORTH);

// ------------------------------------------------------------------ the builder
const ci = (x, z) => (z + HZ + PAD) * GX + (x + HX + PAD);

class Builder {
  constructor() {
    this.g = new Grid();
    this.hm = new Int8Array(GX * GZ);              // ground height in blocks above y = 0 (0 = flat)
    this.surf = new Uint8Array(GX * GZ).fill(B.GRASS);
    this.water = new Uint8Array(GX * GZ);
    this.sym = true;
    this.grpName = null;
    this.goals = [];                               // [name, x, y, z]: places the tests must be able to reach
    this.reserved = [];                            // rectangles kept free of random cover
    this.rnd = lcg(0xBEEF01);
  }
  // ---- single blocks
  set(x, y, z, t) {
    this._set(x, y, z, t, this.grpName ? this.grpName + '_n' : null);
    if (this.sym) this._set(mirrorX(x), y, mirrorZ(z), mirrorType(t), this.grpName ? this.grpName + '_s' : null);
  }
  _set(x, y, z, t, grp) {
    const g = this.g;
    if (!g.inside(x, y, z)) return;
    const i = g.idx(x, y, z);
    g.t[i] = t; g.terr[i] = 0;
    g.grp[i] = grp ? g.groupId(grp) : 0;
  }
  fill(x0, y0, z0, x1, y1, z1, t) { for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) this.set(x, y, z, t); }
  at(x, y, z) { return this.g.get(x, y, z); }
  free(x0, z0, x1, z1, y = 0) {   // is everything in [x0, x1) x [z0, z1) air at layer y and the ground flat and dry?
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
      if (this.at(x, y, z) !== B.AIR || this.hm[ci(x, z)] !== 0 || this.water[ci(x, z)] || this.at(x, y - 1, z) === B.WATER) return false;
    }
    return true;
  }
  hold(x0, z0, x1, z1) { this.reserved.push([x0, z0, x1, z1]); this.reserved.push([-x1, -z1, -x0, -z0]); }
  held(x0, z0, x1, z1) { return this.reserved.some(([a, b, c, d]) => x0 < c && x1 > a && z0 < d && z1 > b); }

  // ---- terrain: hills of 1 m terraces (a step of one block is climbable with the ledge climb)
  hill(cx, cz, rx, rz, h, n = 2.7, seed = 1) {
    const apply = (cx, cz) => {
      for (let z = Math.floor(cz - rz) - 1; z <= cz + rz + 1; z++) for (let x = Math.floor(cx - rx) - 1; x <= cx + rx + 1; x++) {
        const u = (x + 0.5 - cx) / rx, v = (z + 0.5 - cz) / rz;
        const d = (Math.abs(u) ** n + Math.abs(v) ** n) ** (1 / n) + (hash2(x, z, seed) - 0.5) * 0.05;
        const t = 1 - d;
        if (t <= 0) continue;
        const level = Math.min(h, 1 + Math.floor(t * h));
        const i = ci(x, z);
        if (level > this.hm[i]) this.hm[i] = level;
      }
    };
    apply(cx, cz);
    if (this.sym) apply(-cx, -cz);
  }
  // lower any terrace that would otherwise present a wall taller than one block:
  // the result is a staircase of 1 m ledges all the way up every hill
  terrace() {
    for (let pass = 0; pass < 24; pass++) {
      let changed = false;
      for (let z = -HZ - PAD; z < HZ + PAD; z++) for (let x = -HX - PAD; x < HX + PAD; x++) {
        const i = ci(x, z);
        let m = this.hm[i];
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, nz = z + dz;
          if (nx < -HX - PAD || nx >= HX + PAD || nz < -HZ - PAD || nz >= HZ + PAD) continue;
          const v = this.hm[ci(nx, nz)];
          if (v < m - 1) m = v;
        }
        if (m < this.hm[i]) { this.hm[i] = m; changed = true; }
      }
      if (!changed) break;
    }
  }
  paint(x0, z0, x1, z1, t, only = null) {
    const ap = (x0, z0, x1, z1) => { for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) { const i = ci(x, z); if (!only || only.includes(this.surf[i])) this.surf[i] = t; } };
    ap(x0, z0, x1, z1);
    if (this.sym) ap(-x1, -z1, -x0, -z0);
  }
  disc(cx, cz, r, t, only = null) {
    const ap = (cx, cz) => { for (let z = Math.floor(cz - r); z <= cz + r; z++) for (let x = Math.floor(cx - r); x <= cx + r; x++) if (Math.hypot(x + 0.5 - cx, z + 0.5 - cz) <= r) { const i = ci(x, z); if (!only || only.includes(this.surf[i])) this.surf[i] = t; } };
    ap(cx, cz);
    if (this.sym && (cx || cz)) ap(-cx, -cz);
  }
  road(pts, w, t = B.PATH) {
    const ap = (pts) => {
      for (let k = 0; k + 1 < pts.length; k++) {
        const [ax, az] = pts[k], [bx, bz] = pts[k + 1];
        const len = Math.hypot(bx - ax, bz - az), n = Math.ceil(len * 2);
        for (let s = 0; s <= n; s++) this.disc2(ax + (bx - ax) * s / n, az + (bz - az) * s / n, w / 2, t);
      }
    };
    ap(pts);
    if (this.sym) ap(pts.map(([x, z]) => [-x, -z]));
  }
  disc2(cx, cz, r, t) { for (let z = Math.floor(cz - r); z <= cz + r; z++) for (let x = Math.floor(cx - r); x <= cx + r; x++) if (Math.hypot(x + 0.5 - cx, z + 0.5 - cz) <= r && this.surf[ci(x, z)] === B.GRASS) this.surf[ci(x, z)] = t; }
  brook(pts, w) {
    const ap = (pts) => {
      for (let k = 0; k + 1 < pts.length; k++) {
        const [ax, az] = pts[k], [bx, bz] = pts[k + 1];
        const len = Math.hypot(bx - ax, bz - az), n = Math.ceil(len * 2);
        for (let s = 0; s <= n; s++) {
          const cx = ax + (bx - ax) * s / n, cz = az + (bz - az) * s / n;
          for (let z = Math.floor(cz - w); z <= cz + w; z++) for (let x = Math.floor(cx - w); x <= cx + w; x++) if (Math.hypot(x + 0.5 - cx, z + 0.5 - cz) <= w / 2 + 0.3) this.water[ci(x, z)] = 1;
        }
      }
    };
    ap(pts);
    if (this.sym) ap(pts.map(([x, z]) => [-x, -z]));
  }
  // A pale sand beach on the flat banks of the brook and pond: only the grass cap changes, so the
  // 1 m walking surface and every collider stay exactly where they were.
  sandBanks(width = 2) {
    const g = this.g;
    const wet = (x, z) => x >= -HX - PAD && x < HX + PAD && z >= -HZ - PAD && z < HZ + PAD && this.water[ci(x, z)] === 1;
    for (let z = -HZ - PAD; z < HZ + PAD; z++) for (let x = -HX - PAD; x < HX + PAD; x++) {
      const i = ci(x, z);
      if (this.water[i] || this.hm[i] !== 0 || this.surf[i] !== B.GRASS || g.get(x, -1, z) !== B.GRASS) continue;
      let near = false;
      for (let dz = -width; dz <= width && !near; dz++) for (let dx = -width; dx <= width; dx++) if (wet(x + dx, z + dz)) { near = true; break; }
      if (!near) continue;
      this.surf[i] = B.SAND;
      g.put(x, -1, z, B.SAND);
    }
  }

  materialize() {
    const g = this.g;
    for (let z = -HZ - PAD; z < HZ + PAD; z++) for (let x = -HX - PAD; x < HX + PAD; x++) {
      const i = ci(x, z), h = this.hm[i];
      if (this.water[i] && h === 0) { g.put(x, -1, z, B.WATER); continue; }
      for (let y = -1; y < h; y++) {
        const top = y === h - 1;
        const t = top ? this.surf[i] : y >= h - 4 ? B.DIRT : B.STONE;
        const k = g.idx(x, y, z);
        g.t[k] = t;
        if (y >= 0) g.terr[k] = 1;
      }
    }
  }

  // ---- bigger pieces
  frame(x0, z0, x1, z1, y0, y1, t) {   // hollow rectangle (walls only), [x0,x1) x [z0,z1)
    for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) if (x === x0 || x === x1 - 1 || z === z0 || z === z1 - 1) this.set(x, y, z, t);
  }
  post(x, z, h = 2, torch = true) {
    this.fill(x, 0, z, x + 1, h, z + 1, B.LOGY);
    if (torch) this.set(x, h, z, B.TORCH);
  }
  // a gable roof; ridge along the longer side. steps of one block
  roof(x0, z0, x1, z1, y, t, over = 0) {
    x0 -= over; z0 -= over; x1 += over; z1 += over;
    const w = x1 - x0, d = z1 - z0, alongX = w >= d, span = alongX ? d : w;
    for (let k = 0; k * 2 < span; k++) {
      const a = k, b = span - k;
      if (b <= a) break;
      if (alongX) this.fill(x0, y + k, z0 + a, x1, y + k + 1, z0 + b, t);
      else this.fill(x0 + a, y + k, z0, x0 + b, y + k + 1, z1, t);
    }
  }
  pyramid(x0, z0, x1, z1, y, t) {
    for (let k = 0; x0 + k < x1 - k && z0 + k < z1 - k; k++) this.fill(x0 + k, y + k, z0 + k, x1 - k, y + k + 1, z1 - k, t);
  }
  // A half-timbered building. doors/windows: { side: 'n'|'s'|'e'|'w', at, w, kind } (at = blocks from the corner along that side)
  building(x0, z0, w, d, o = {}) {
    const { h = 4, wall = B.PLASTER, base = B.COBBLE, roof = B.SHINGLE, floor = B.DARK, beam = B.LOGY, doors = [], windows = [], roofOn = true } = o;
    const x1 = x0 + w, z1 = z0 + d;
    if (floor !== null) this.fill(x0 + 1, -1, z0 + 1, x1 - 1, 0, z1 - 1, floor);
    for (let y = 0; y < h; y++) for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
      if (!(x === x0 || x === x1 - 1 || z === z0 || z === z1 - 1)) continue;
      const corner = (x === x0 || x === x1 - 1) && (z === z0 || z === z1 - 1);
      let t = wall;
      if (y === 0) t = base;
      else if (y === h - 1) t = corner ? B.LOGY : (x === x0 || x === x1 - 1) ? B.LOGZ : B.LOGX;
      else if (corner || ((x === x0 || x === x1 - 1 ? z - z0 : x - x0) % 4 === 0)) t = beam;
      this.set(x, y, z, t);
    }
    const cut = (side, at, ww, y0, y1, t) => {
      for (let k = 0; k < ww; k++) for (let y = y0; y < y1; y++) {
        const [x, z] = side === 's' ? [x0 + at + k, z0] : side === 'n' ? [x0 + at + k, z1 - 1] : side === 'w' ? [x0, z0 + at + k] : [x1 - 1, z0 + at + k];
        this.set(x, y, z, t);
      }
    };
    for (const wd of windows) cut(wd.side, wd.at, wd.w ?? 2, 1, 3, wd.kind === 'glass' ? B.GLASS : wd.kind === 'lit' ? B.LIT : B.AIR);
    for (const dr of doors) cut(dr.side, dr.at, dr.w ?? 2, 0, 3, B.AIR);
    if (roofOn) this.roof(x0, z0, x1, z1, h, roof);
    return { x0, z0, x1, z1 };
  }
  tree(x, z, h = 6, big = true) {
    this.fill(x, 0, z, x + 1, h, z + 1, B.LOGY);
    const r = big ? 2 : 1;
    this.fill(x - r, h - 3, z - r, x + r + 1, h - 1, z + r + 1, B.LEAVES);
    this.fill(x - 1, h - 1, z - 1, x + 2, h, z + 2, B.LEAVES);
    this.set(x, h, z, B.LEAVES);
    this.set(x, h - 1, z, B.LOGY);
    this.set(x, h - 2, z, B.LOGY);
  }
  // A blocky Minecraft spruce: dark trunk and four narrowing square tiers of needles. Still only
  // 1 m cubes; the mirror writes the matching tree across the point symmetry.
  spruce(x, z, h = 8) {
    this.fill(x, 0, z, x + 1, h, z + 1, B.SPRUCE_LOG);
    this.fill(x - 2, h - 6, z - 2, x + 3, h - 4, z + 3, B.SPRUCE_LEAVES);   // wide skirt
    this.fill(x - 1, h - 5, z - 1, x + 2, h - 3, z + 2, B.SPRUCE_LEAVES);
    this.fill(x - 1, h - 3, z - 1, x + 2, h - 1, z + 2, B.SPRUCE_LEAVES);
    this.fill(x, h - 1, z, x + 1, h + 1, z + 1, B.SPRUCE_LEAVES);
    this.set(x, h - 1, z, B.SPRUCE_LOG);
    this.set(x, h - 2, z, B.SPRUCE_LOG);
  }
  tent(x, z, w, d, t) {   // a pitched wool tent, ridge along z
    for (let k = 0; k * 2 < w; k++) this.fill(x + k, k, z, x + w - k, k + 1, z + d, t);
  }
  stairsOf(x, z, dx, dz, n, t = B.CRATE, wide = 2) {   // n steps rising along (dx, dz), `wide` blocks wide
    for (let k = 0; k < n; k++) for (let s = 0; s < wide; s++) {
      const px = x + dx * k + (dz ? s : 0), pz = z + dz * k + (dx ? s : 0);
      this.fill(px, 0, pz, px + 1, n - k, pz + 1, t);
    }
  }
}

// ------------------------------------------------------------------ the layout
export const SPAWN_ROWS = [
  [39.5, [-13.5, -9.5, -5.5, -1.5, 2.5, 6.5, 10.5, 13.5]],
  [36.5, [-11.5, -3.5, 4.5, 12.5]],
];
export const WOLF_HILL = { cx: -44, cz: 19 };

function layout(b) {
  const R = b.rnd;
  // ---------------- terrain
  b.sym = true;
  b.hill(WOLF_HILL.cx, WOLF_HILL.cz, 9, 8, 4, 2.6, 3);        // wolf hill (west)
  b.hill(42, 7, 8, 7, 3, 2.6, 4);                              // east knoll
  b.hill(-12, 30, 4, 3, 2, 2.6, 5);                            // small mound west of the gates
  b.hill(21, 31, 3.5, 3, 1, 2.6, 6);                           // step mound east of the compound
  b.terrace();                                                 // every hill is climbable in 1-block steps
  // roads, plaza, gravel
  b.disc(0, 0, 8.2, B.COBBLE);
  b.disc(0, 0, 9.8, B.GRAVEL, [B.GRASS]);
  b.road([[0, 9], [0, 31]], 3);                                // main street to the compound's middle gate
  b.road([[-10.5, 31], [-10.5, 26], [-22, 22], [-24, 14], [-13, 6]], 2.4);   // west road
  b.road([[10.5, 31], [10.5, 26], [24, 24], [22, 16]], 2.4);   // east road
  b.road([[-52, 28], [-20, 28.5], [20, 28.5], [52, 28]], 2.2);   // cross road in front of the compound
  b.road([[-30, 12], [-18, 8]], 2);
  b.road([[18, 8], [30, 22], [31, 30]], 2);                    // to the church
  b.paint(-17, 32, 17, 33, B.PATH);                            // compound threshold
  b.disc(-34, -2, 2.2, B.GRAVEL, [B.GRASS]);
  // fields (east)
  b.paint(36, 30, 52, 42, B.FARM, [B.GRASS]);
  b.paint(-52, 36, -45, 42, B.FARM, [B.GRASS]);
  // the brook: out of the west hills, round the mill, into a pond near the plaza; mirrored
  b.brook([[-56, 6.5], [-48, 5], [-42, 5.5], [-38, 8], [-33, 11.5], [-28, 14], [-26.5, 20], [-27, 25]], 3);
  b.materialize();
  b.sandBanks(2);

  // ---------------- perimeter wall (outside the field) and scenery ring
  b.sym = true;
  for (let z = -HZ - PAD; z < HZ + PAD; z++) for (let x = -HX - PAD; x < HX + PAD; x++) {
    const ox = Math.max(0, Math.abs(x + 0.5) - HX), oz = Math.max(0, Math.abs(z + 0.5) - HZ), o = Math.max(ox, oz);
    if (o <= 0) continue;
    const i = ci(x, z);
    if (o <= COLLIDE_PAD) {
      const hgt = 5;
      for (let y = 0; y < hgt; y++) b._set(x, y, z, y === hgt - 1 ? B.COBBLE : (hash2(x, z, y) < 0.3 ? B.MOSSY : B.STONEBRICK), null);
      continue;
    }
    // rising woods and rocks behind the wall
    const k = Math.floor((o - COLLIDE_PAD) * 0.62 + hash2(x >> 1, z >> 1, 9) * 2.4 + 2);
    const hgt = Math.min(NY - 3, Math.min(11, k));
    for (let y = -1; y < hgt; y++) b._set(x, y, z, y === hgt - 1 ? (hgt > 8 ? B.STONE : B.GRASS) : y >= hgt - 3 ? B.DIRT : B.STONE, null);
    b.hm[i] = Math.max(0, hgt);
    if (hash2(x, z, 77) < 0.045 && hgt < 9 && o > 4) {   // conifer-ish trees on the slopes
      const th = 5 + Math.floor(hash2(x, z, 78) * 3);
      for (let y = hgt; y < hgt + th; y++) b._set(x, y, z, B.SPRUCE_LOG, null);
      for (let l = 0; l < 4; l++) { const r = 2 - (l >> 1); for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (Math.abs(dx) + Math.abs(dz) < r * 2 + (r === 2 ? 0 : 1)) b._set(x + dx, hgt + th - 3 + l, z + dz, B.SPRUCE_LEAVES, null); }
    }
  }

  // ---------------- spawn compound (palisade camp), north end
  b.hold(-18, 32, 18, 44);
  const palisade = (x0, z0, x1, z1, hgt = 5) => { b.fill(x0, 0, z0, x1, hgt, z1, B.LOGY); };
  // south face z = 32 with three gates
  for (const [a, c] of [[-17, -12], [-9, -2], [1, 9], [12, 17]]) palisade(a, 32, c, 33);
  // gate lintels (beams) and torches
  for (const [a, c] of [[-12, -9], [-2, 1], [9, 12]]) { b.fill(a, 3, 32, c, 4, 33, B.LOGX); b.fill(a, 4, 32, c, 5, 33, B.LOGX); }
  for (const x of [-12, -9, -2, 0, 9, 11]) b.set(x - (x === -9 || x === 0 || x === 11 ? 0 : 0), 5, 32, B.TORCH);
  palisade(-17, 33, -16, 44); palisade(16, 33, 17, 44);       // side walls (gaps below)
  b.fill(-17, 0, 37, -16, 3, 40, B.AIR); b.fill(16, 0, 37, 17, 3, 40, B.AIR);   // side gates
  b.fill(-17, 3, 37, -16, 5, 40, B.LOGZ); b.fill(16, 3, 37, 17, 5, 40, B.LOGZ);
  // shields behind each gate (head high): crates and hay
  for (const [a, c] of [[-13, -8], [-3, 2], [8, 13]]) { b.fill(a, 0, 35, c, 2, 36, B.CRATE); b.fill(a + 1, 0, 36, a + 2, 1, 37, B.HAY); }
  // camp: fire pit, tents, banner poles, hay
  b.fill(-1, 0, 41, 2, 1, 44, B.COBBLE); b.fill(0, 0, 42, 1, 1, 43, B.AIR); b.set(0, 0, 42, B.FIRE);
  b.tent(-16, 41, 4, 3, B.BLUE); b.tent(12, 41, 4, 3, B.BLUE);
  b.fill(-14, 0, 34, -13, 1, 35, B.HAY); b.fill(12, 0, 34, 14, 1, 35, B.HAY);
  b.fill(5, 0, 41, 8, 1, 43, B.HAY); b.fill(-8, 0, 41, -5, 1, 43, B.HAY); b.fill(6, 1, 41, 8, 2, 42, B.HAY);
  for (const x of [-11, 10]) { b.fill(x, 0, 42, x + 1, 6, 43, B.LOGY); b.fill(x + 1, 3, 42, x + 3, 6, 43, B.BLUE); b.set(x, 6, 42, B.TORCH); }
  b.fill(-4, 0, 43, -2, 2, 44, B.KEG); b.fill(3, 0, 43, 5, 2, 44, B.CRATE);
  b.fill(-15, 0, 38, -14, 1, 40, B.CRATE); b.fill(14, 0, 38, 15, 1, 40, B.CRATE);
  for (const [x, z] of [[-6, 38], [6, 38]]) b.set(x, 0, z, B.TORCH);
  // ---------------- the village green (centre): cobble disc, well, seats, torches
  b.sym = false;
  b.hold(-6, -6, 6, 6);
  b.fill(-1, 0, -1, 2, 1, 2, B.COBBLE); b.set(0, 0, 0, B.AIR); b.set(0, -1, 0, B.WATER);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.fill(x, 1, z, x + 1, 4, z + 1, B.LOGY);
  b.fill(-1, 4, -1, 2, 5, 2, B.DARK); b.fill(0, 5, 0, 1, 6, 1, B.SHINGLE);
  for (const [x, z] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) b.set(x, 0, z, B.TORCH);
  for (let a = 0; a < 12; a++) {   // log seats, point-symmetric: 6 + their mirrors
    if (a % 3 === 2) continue;
    const ang = (a / 12) * Math.PI * 2, x = Math.floor(Math.cos(ang) * 5.6), z = Math.floor(Math.sin(ang) * 5.6);
    b.fill(x, 0, z, x + 1, 1, z + 1, B.LOGY);
  }
  b.sym = true;
  // glowstone lamp under the well canopy: the village square gets a warm block light, not only torches
  b.set(0, 4, 0, B.GLOWSTONE);
  // powder keg at the well: its own group so the keg can shake before it bursts, and so the
  // one-block switch volume behind it is the only hitbox a paint ball can reach there.
  b.grpName = 'wellKeg';
  b.set(2, 0, 1, B.KEG);
  b.grpName = null;

  // ---------------- buildings
  b.hold(-8, 20, 8, 29);
  // tavern: a hall you can run through (doors at both ends), open windows in the long walls
  b.building(-6, 21, 12, 6, {
    doors: [{ side: 's', at: 5, w: 2 }, { side: 'n', at: 5, w: 2 }, { side: 'w', at: 2, w: 2 }],
    windows: [{ side: 's', at: 1, w: 2, kind: 'lit' }, { side: 's', at: 8, w: 2, kind: 'glass' }, { side: 'n', at: 1, w: 2, kind: 'glass' }, { side: 'n', at: 8, w: 2, kind: 'lit' }, { side: 'e', at: 2, w: 2, kind: 'open' }],
  });
  b.fill(-4, 0, 22, 0, 1, 23, B.PLANKS); b.fill(2, 0, 25, 5, 1, 26, B.PLANKS); b.fill(3, 0, 22, 4, 2, 23, B.KEG); b.fill(-5, 0, 24, -4, 1, 25, B.KEG);
  b.post(-2, 20, 2); b.post(2, 20, 2); b.post(-2, 27, 2); b.post(2, 27, 2);
  // houses
  b.building(-24, 9, 9, 7, {
    doors: [{ side: 'e', at: 1, w: 2 }, { side: 's', at: 5, w: 2 }],
    windows: [{ side: 'n', at: 2, w: 2, kind: 'lit' }, { side: 'n', at: 5, w: 2, kind: 'open' }, { side: 'w', at: 2, w: 2, kind: 'glass' }, { side: 's', at: 1, w: 2, kind: 'lit' }],
  });
  b.fill(-22, 0, 10, -20, 1, 11, B.PLANKS); b.fill(-22, 0, 13, -21, 2, 14, B.CRATE); b.post(-14, 11, 2); b.post(-26, 10, 2, true);
  b.building(13, 12, 9, 7, {
    wall: B.SANDSTONE, beam: B.SPRUCE_LOG,
    roof: B.BRICK,
    doors: [{ side: 'w', at: 3, w: 2 }, { side: 'n', at: 5, w: 2 }],
    windows: [{ side: 's', at: 2, w: 2, kind: 'lit' }, { side: 's', at: 5, w: 2, kind: 'open' }, { side: 'e', at: 2, w: 2, kind: 'glass' }, { side: 'n', at: 1, w: 2, kind: 'lit' }],
  });
  b.fill(15, 0, 13, 17, 1, 14, B.PLANKS); b.fill(19, 0, 16, 20, 2, 17, B.CRATE); b.post(12, 14, 2); b.post(23, 17, 2);
  // stacked crates up to the roof of the east house (a way onto the roofs)
  b.stairsOf(23, 14, 0, 1, 1, B.CRATE, 1);
  // small cottages near the cross road
  b.building(-30, 20, 7, 6, { roof: B.BRICK, doors: [{ side: 's', at: 2, w: 2 }, { side: 'e', at: 2, w: 2 }], windows: [{ side: 'n', at: 2, w: 2, kind: 'lit' }, { side: 'w', at: 2, w: 2, kind: 'open' }] });
  b.building(18, 22, 7, 6, { doors: [{ side: 'w', at: 2, w: 2 }, { side: 's', at: 3, w: 2 }], windows: [{ side: 'n', at: 2, w: 2, kind: 'glass' }, { side: 'e', at: 2, w: 2, kind: 'lit' }] });

  // barn (west): two doors, loft with hay steps, hay stacks, a store room behind hay
  b.hold(-46, 22, -26, 35);
  b.building(-44, 24, 14, 9, {
    h: 6, wall: B.DARK, base: B.COBBLE, roof: B.HAY, floor: B.PLANKS,
    doors: [{ side: 'n', at: 5, w: 3 }, { side: 's', at: 5, w: 3 }],
    windows: [{ side: 'e', at: 3, w: 2, kind: 'open' }],
  });
  b.fill(-43, 3, 25, -31, 4, 28, B.DARK);                      // loft floor over the south third (z 25..27)
  b.stairsOf(-36, 28, 0, 1, 4, B.HAY, 2);                       // hay bales rising southwards: level 4 at z28 beside the loft
  // the trap door: four by four ground planks, their own group so they can sink
  b.grpName = 'barnPit';
  b.fill(-39, -1, 27, -35, 0, 31, B.PLANKS);
  b.grpName = null;
  b.fill(-42, 0, 29, -40, 2, 31, B.HAY); b.fill(-42, 4, 25, -40, 5, 26, B.HAY); b.fill(-35, 0, 25, -33, 1, 26, B.CRATE);
  b.fill(-44, 0, 27, -43, 3, 29, B.HAY);                        // hay wall = the secret store room door (group)
  b.fill(-38, 0, 31, -37, 1, 32, B.KEG);
  b.goals.push(['barnLoft', -37, 4, 26]);
  b.post(-45, 23, 2); b.post(-30, 23, 2); b.post(-45, 33, 2); b.post(-30, 33, 2);

  // ---------------- church with a tower (east), covered way to the green
  b.hold(24, 4, 38, 30);
  // nave
  b.building(27, 12, 7, 14, { h: 6, wall: B.STONEBRICK, base: B.SANDSTONE, beam: B.STONEBRICK, roof: B.SHINGLE, floor: B.PLANKS,
    doors: [{ side: 'n', at: 2, w: 3 }],
    windows: [{ side: 'w', at: 3, w: 2, kind: 'lit' }, { side: 'w', at: 8, w: 2, kind: 'lit' }, { side: 'e', at: 3, w: 2, kind: 'glass' }, { side: 'e', at: 8, w: 2, kind: 'lit' }] });
  for (let z = 14; z < 24; z += 3) { b.fill(28, 0, z, 30, 1, z + 1, B.DARK); b.fill(31, 0, z, 33, 1, z + 1, B.DARK); }
  b.fill(29, 0, 24, 32, 1, 25, B.COBBLE); b.fill(30, 1, 24, 31, 2, 25, B.WHITE);
  // two glowstone lamps under the nave roof, above the altar (the mirror lights the west chapel)
  b.set(30, 5, 18, B.GLOWSTONE); b.set(31, 5, 18, B.GLOWSTONE);
  // tower 7 x 7, z 5..11 (south of the nave); ring stair around a pillar
  const tx = 27, tz = 5;
  b.fill(tx, 0, tz, tx + 7, 1, tz + 7, B.COBBLE);
  b.frame(tx, tz, tx + 7, tz + 7, 0, 13, B.STONEBRICK);
  for (const [cx, cz] of [[tx, tz], [tx + 6, tz], [tx, tz + 6], [tx + 6, tz + 6]]) b.fill(cx, 0, cz, cx + 1, 13, cz + 1, B.COBBLE);
  b.fill(tx + 1, -1, tz + 1, tx + 6, 0, tz + 6, B.PLANKS);
  // pillar (3 x 3) up to standing level 9, ring stair: counter-clockwise from the east column
  b.fill(tx + 2, 0, tz + 2, tx + 5, 9, tz + 5, B.COBBLE);
  const ring = [[5, 1], [5, 2], [5, 3], [5, 4], [5, 5], [4, 5], [3, 5], [2, 5], [1, 5]];   // (ix, iz) inside the tower, heights 1..9
  ring.forEach(([ix, iz], k) => b.fill(tx + ix, 0, tz + iz, tx + ix + 1, k + 1, tz + iz + 1, B.PLANKS));
  b.goals.push(['towerTop', tx + 3, 9, tz + 3]);
  // doors: south (z = tz) and west (secret corridor door), arch openings in the belfry (y 9..11)
  b.fill(tx + 3, 0, tz, tx + 5, 3, tz + 1, B.AIR);                 // south door into the lobby cells
  b.fill(tx + 3, 3, tz, tx + 5, 4, tz + 1, B.LOGX);
  b.fill(tx, 0, tz + 2, tx + 1, 3, tz + 5, B.AIR);                 // west opening: will be filled by the secret door
  for (const s of [0, 6]) { b.fill(tx + 2, 9, tz + s, tx + 5, 12, tz + s + 1, B.AIR); b.fill(tx + s, 9, tz + 2, tx + s + 1, 12, tz + 5, B.AIR); }
  b.pyramid(tx - 1, tz - 1, tx + 8, tz + 8, 13, B.SHINGLE);
  b.set(tx + 3, 11, tz + 3, B.BELL);
  b.fill(tx + 3, 12, tz + 3, tx + 4, 13, tz + 4, B.LOGY);
  // windows high up in the tower
  b.fill(tx + 3, 5, tz + 6, tx + 4, 7, tz + 7, B.LIT);
  b.fill(tx + 6, 5, tz + 3, tx + 7, 7, tz + 4, B.GLASS);
  b.post(tx + 5, tz - 1, 2); b.post(tx + 2, tz - 1, 2);
  // the covered way: x 9..27, z 6..10, top at level 4, interior z 7..9
  b.fill(9, 0, 6, 27, 4, 11, B.COBBLE);
  b.fill(10, 0, 7, 27, 3, 10, B.AIR);
  b.fill(9, 4, 6, 27, 5, 11, B.GRASS);
  for (let x = 10; x < 27; x += 4) b.set(x, 5, 6 + (x % 8 ? 0 : 4), B.TORCH);
  b.stairsOf(23, 11, 0, 1, 5, B.COBBLE, 3);                         // steps up from the north: 1..5, top level 5 reaches the rampart
  // the old stair position ran through the east house; clear it and rebuild that wall/roof
  b.fill(16, 0, 12, 19, 4, 16, B.AIR);
  b.building(13, 12, 9, 7, {
    wall: B.SANDSTONE, beam: B.SPRUCE_LOG,
    roof: B.BRICK,
    doors: [{ side: 'w', at: 3, w: 2 }, { side: 'n', at: 5, w: 2 }],
    windows: [{ side: 's', at: 2, w: 2, kind: 'lit' }, { side: 's', at: 5, w: 2, kind: 'open' }, { side: 'e', at: 2, w: 2, kind: 'glass' }, { side: 'n', at: 1, w: 2, kind: 'lit' }],
  });
  b.fill(15, 0, 13, 17, 1, 14, B.PLANKS);
  b.fill(9, 0, 6, 10, 3, 7, B.MOSSY);
  b.goals.push(['rampart', 18, 5, 8]);
  // ---- the two secret doors as their own groups (blocks sit in the walls, solid for now)
  b.sym = true;
  b.grpName = 'churchDoor';
  b.fill(tx, 0, tz + 2, tx + 1, 3, tz + 5, B.COBBLE);
  b.grpName = 'greenDoor';
  b.fill(9, 0, 7, 10, 3, 10, B.COBBLE);
  // the covered way behind the sinking stone: a real walk-through under the square's north-east row
  b.fill(11, 0, 8, 21, 3, 10, B.AIR);
  b.fill(14, 0, 6, 16, 3, 8, B.AIR);
  b.grpName = null;
  b.set(tx + 4, 10, tz + 5, B.TORCH);

  // ---------------- windmill (west) on a gravel pad, brook beside it
  b.hold(-38, 0, -24, 14);
  const mx = -33, mz = 2;
  b.fill(mx, -1, mz, mx + 7, 0, mz + 7, B.STONEBRICK);
  b.frame(mx, mz, mx + 7, mz + 7, 0, 3, B.STONEBRICK);
  b.frame(mx, mz, mx + 7, mz + 7, 3, 7, B.PLASTER);
  for (const [cx, cz] of [[mx, mz], [mx + 6, mz], [mx, mz + 6], [mx + 6, mz + 6]]) b.fill(cx, 3, cz, cx + 1, 7, cz + 1, B.DARK);
  b.fill(mx + 2, -1, mz + 1, mx + 6, 0, mz + 6, B.PLANKS);
  b.fill(mx + 3, 0, mz + 6, mx + 5, 3, mz + 7, B.AIR);            // door facing the village (north)
  b.fill(mx + 3, 3, mz + 6, mx + 5, 4, mz + 7, B.LOGX);
  b.fill(mx + 6, 0, mz + 2, mx + 7, 2, mz + 4, B.AIR);            // an open window / second way in (east)
  b.pyramid(mx - 1, mz - 1, mx + 8, mz + 8, 7, B.SHINGLE);
  // loft over the south two rows, stairs of crates along the west wall
  b.fill(mx + 1, 3, mz + 1, mx + 6, 4, mz + 3, B.DARK);
  // crate steps along the west wall, highest beside the loft's south edge (z 4);
  // the south wall above the lowest step is opened so the stair is walkable from the door
  b.fill(mx + 1, 1, mz + 6, mx + 3, 4, mz + 7, B.AIR);
  b.stairsOf(mx + 1, 5, 0, 1, 4, B.CRATE, 2);
  b.fill(mx + 3, 0, mz + 1, mx + 5, 1, mz + 2, B.CRATE);          // millstone corner
  // hub and sails on the west face (x = mx - 1): an X of planks and wool, arms reach 4 away
  const hy = 8, hz = mz + 3;
  b.set(mx - 1, hy, hz, B.LOGX); b.set(mx, hy, hz, B.LOGX);
  for (const [sy, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) for (let i = 1; i <= 4; i++) {
    b.set(mx - 1, hy + sy * i, hz + sz * i, B.PLANKS);
    if (i > 1) b.set(mx - 1, hy + sy * i, hz + sz * i - sz * 0 + (i % 2 ? 0 : 0), B.PLANKS);
    if (i > 1 && i < 4) b.set(mx - 1, hy + sy * i, hz + sz * (i - 1), B.WHITE);
  }
  b.goals.push(['millLoft', mx + 3, 4, mz + 1]);
  b.post(mx + 2, mz + 8, 2); b.post(mx + 5, mz + 8, 2);

  // ---------------- fields, scarecrow, pumpkins
  b.hold(35, 29, 53, 43);
  b.sym = true;
  for (const z of [31, 34, 37, 40]) for (let x = 37; x < 51; x++) if (hash2(x, z, 5) < 0.22) b.set(x, 0, z, B.PUMPKIN);
  for (const [x0, z0, x1, z1] of [[35, 29, 53, 30], [35, 42, 53, 43], [35, 29, 36, 43]]) for (let x = x0; x < x1; x++) for (let z = z0; z < z1; z++) if (!(x % 5 === 2 && x1 - x0 > 10 && z === z0)) b.fill(x, 0, z, x + 1, 1, z + 1, B.DARK);   // fence rows (gaps every 5)
  b.fill(45, 0, 36, 46, 3, 37, B.LOGY); b.fill(44, 2, 36, 47, 3, 37, B.LOGX); b.set(45, 3, 36, B.JACK); b.set(45, 4, 36, B.DARK); b.fill(44, 1, 36, 45, 2, 37, B.HAY); b.fill(46, 1, 36, 47, 2, 37, B.HAY);
  // hay stacks and a stone wall along the field edge
  b.fill(52, 0, 30, 53, 2, 36, B.STONEBRICK); b.fill(38, 0, 43, 52, 1, 44, B.MOSSY);
  b.fill(40, 0, 43, 43, 2, 44, B.HAY);

  // ---------------- the west forest and woodpile
  b.fill(-50, 0, 3, -45, 2, 9, B.LOGX);                           // stacked logs (the log-fall trap)
  b.fill(-49, 2, 3, -46, 3, 9, B.LOGX);
  b.fill(-50, 3, 3, -45, 4, 9, B.AIR);

  // ---------------- trees: groves and the forest edges
  const grove = (x0, z0, x1, z1, n, tries = 400) => {
    let placed = 0;
    for (let k = 0; k < tries && placed < n; k++) {
      const x = x0 + Math.floor(R() * (x1 - x0)), z = z0 + Math.floor(R() * (z1 - z0));
      if (!b.free(x - 2, z - 2, x + 3, z + 3) || b.held(x - 2, z - 2, x + 3, z + 3)) continue;
      const h = 6 + Math.floor(R() * 3), big = R() < 0.8;
      if (hash2(x, z, 91) < 0.45) b.spruce(x, z, h + 1);
      else b.tree(x, z, h, big);
      placed++;
    }
  };
  grove(-54, 0, -46, 44, 9); grove(46, 0, 54, 28, 8); grove(-54, 30, -46, 44, 5);
  grove(-26, 30, -18, 42, 3); grove(22, 32, 36, 42, 4);
  grove(-26, 3, -16, 8, 2); grove(33, 14, 44, 28, 5); grove(-36, 10, -30, 20, 2);
  // a few hand-placed spruces at the forest edge guarantee the dark conifers read from the lanes
  for (const [x, z, h] of [[-51, 26, 9], [-49, 35, 8], [47, 23, 9], [50, 33, 8]]) {
    if (b.free(x - 2, z - 2, x + 3, z + 3) && !b.held(x - 2, z - 2, x + 3, z + 3)) b.spruce(x, z, h);
  }

  // ---------------- cover on the lanes: hay, walls, logs, crates, hedges (head and hip high)
  const pieces = [
    (x, z, f) => { if (f) { b.fill(x, 0, z, x + 3, 1, z + 1, B.HAY); } else b.fill(x, 0, z, x + 1, 1, z + 3, B.HAY); },
    (x, z, f) => { if (f) b.fill(x, 0, z, x + 3, 2, z + 1, B.MOSSY); else b.fill(x, 0, z, x + 1, 2, z + 3, B.MOSSY); },
    (x, z, f) => { b.fill(x, 0, z, x + 2, 2, z + 2, B.CRATE); b.fill(x + 2, 0, z, x + 3, 1, z + 1, B.CRATE); },
    (x, z, f) => { if (f) { b.fill(x, 0, z, x + 3, 1, z + 1, B.LOGX); b.fill(x + 1, 1, z, x + 2, 2, z + 1, B.LOGX); } else { b.fill(x, 0, z, x + 1, 1, z + 3, B.LOGZ); b.fill(x, 1, z + 1, x + 1, 2, z + 2, B.LOGZ); } },
    (x, z, f) => { if (f) b.fill(x, 0, z, x + 4, 2, z + 1, B.LEAVES); else b.fill(x, 0, z, x + 1, 2, z + 4, B.LEAVES); },
    (x, z, f) => { b.fill(x, 0, z, x + 2, 1, z + 2, B.STONE); b.fill(x, 1, z, x + 1, 2, z + 1, B.STONE); },
    (x, z, f) => { b.fill(x, 0, z, x + 2, 2, z + 2, B.HAY); b.fill(x, 2, z, x + 1, 3, z + 1, B.HAY); },
    (x, z, f) => { b.fill(x, 0, z, x + 1, 1, z + 1, B.KEG); b.fill(x + 1, 0, z, x + 2, 1, z + 1, B.KEG); b.fill(x, 1, z, x + 1, 2, z + 1, B.KEG); },
  ];
  const lanes = [   // [x0, z0, x1, z1]: where cover may go (north half)
    [-34, 3, -14, 20], [-20, 5, -8, 33], [8, 3, 24, 10], [-9, 9, 9, 20], [10, 20, 26, 33], [-26, 22, -13, 34], [-12, 28, 12, 31],
    [-54, 12, -46, 30], [36, 4, 53, 28], [20, 8, 34, 12], [-8, 12, 8, 20], [-50, 30, -36, 36], [12, 0, 30, 5], [-14, 0, 6, 8],
  ];
  for (let k = 0; k < 240; k++) {
    const [x0, z0, x1, z1] = lanes[k % lanes.length];
    const x = x0 + Math.floor(R() * (x1 - x0)), z = z0 + Math.floor(R() * (z1 - z0)), f = R() < 0.5, p = pieces[Math.floor(R() * pieces.length)];
    if (!b.free(x - 1, z - 1, x + 5, z + 5) || b.held(x - 1, z - 1, x + 5, z + 5)) continue;
    if (Math.hypot(x - 0, z - 0) < 11) continue;
    p(x, z, f);
  }

  // torches on the roads, a lantern post every ~12 m
  for (const [x, z] of [[-4, 31], [4, 31], [-16, 26], [16, 26], [-8, 9], [8, 9], [-25, 18], [24, 20], [-38, 29], [36, 28], [-20, 5], [20, 4]]) if (b.free(x, z, x + 1, z + 1)) b.post(x, z, 2);
  // flowers and tall grass on open grass
  b.sym = false;
  for (let z = -HZ; z < HZ; z++) for (let x = -HX; x < HX; x++) {
    const i = ci(x, z), h = b.hm[i];
    if (b.water[i] || b.surf[i] !== B.GRASS) continue;
    if (b.at(x, h, z) !== B.AIR || b.at(x, h - 1, z) !== B.GRASS) continue;
    const r = hash2(x, z, 31);
    if (r < 0.09) b.g.put(x, h, z, B.TALL);
    else if (r < 0.105) b.g.put(x, h, z, B.FLOWER_R);
    else if (r < 0.12) b.g.put(x, h, z, B.FLOWER_Y);
  }
  // ---------------- Easter egg: a wolf on the west hill, howling at the moon (moon is to the north-west, low)
  const wx = WOLF_HILL.cx, wz = WOLF_HILL.cz, wy = b.hm[ci(wx, wz)];
  const W = (u, y, v = 0) => b.g.put(wx - u, wy + y, wz + v, B.FUR);
  for (let u = 0; u <= 2; u++) W(u, 0);
  W(-1, 1); W(2, 1); W(3, 2); W(4, 2); W(3, 3); W(2, 0, 1); W(2, 0, -1);
  W(3, 1); W(3, 0);
  b.g.put(wx - 4, wy + 3, wz, B.FUR);
  b.goals.push(['wolfHill', wx + 2, b.hm[ci(wx + 2, wz + 2)], wz + 2]);

  // spawn pads: clear any fence post, bush or lantern that grew into a spawn cell (point mirror too)
  b.sym = false;
  for (const [z, xs] of SPAWN_ROWS) for (const x of xs) for (const [sx, sz] of [[x, z], [-x, -z]]) {
    const cx = Math.floor(sx), cz = Math.floor(sz);
    for (let dz = -1; dz <= 0; dz++) for (let dx = -1; dx <= 0; dx++) {
      const bx = cx + dx, bz = cz + dz, h = b.hm[ci(bx, bz)];
      b.fill(bx, h, bz, bx + 1, h + 3, bz + 1, B.AIR);
      b.g.put(bx, h - 1, bz, B.PATH);
    }
  }

  // grass cannot sit under something: dirt there
  const g = b.g;
  for (let z = -HZ - PAD; z < HZ + PAD; z++) for (let y = 0; y < NY - 2; y++) for (let x = -HX - PAD; x < HX + PAD; x++) {
    if (g.get(x, y, z) === B.GRASS && isOpaque(g.get(x, y + 1, z))) g.put(x, y, z, B.DIRT);
  }
  for (let z = -HZ - PAD; z < HZ + PAD; z++) for (let x = -HX - PAD; x < HX + PAD; x++) if (g.get(x, -1, z) === B.GRASS && isOpaque(g.get(x, 0, z))) g.put(x, -1, z, B.DIRT);
}

// ------------------------------------------------------------------ the world object
let WORLD = null;
export function buildWorld() {
  if (WORLD) return WORLD;
  const b = new Builder();
  layout(b);
  const g = b.g;

  // torches
  const torches = [];
  const glows = [];
  for (let z = -HZ - 1; z < HZ + 1; z++) for (let y = 0; y < NY - 2; y++) for (let x = -HX - 1; x < HX + 1; x++) {
    const t = g.get(x, y, z);
    if (t === B.TORCH) torches.push([x, y, z]);
    else if (t === B.GLOWSTONE) glows.push([x, y, z]);
  }

  // collision boxes: greedy merge of the solid blocks of the field and its wall ring
  const X0 = -HX - COLLIDE_PAD, X1 = HX + COLLIDE_PAD, Z0 = -HZ - COLLIDE_PAD, Z1 = HZ + COLLIDE_PAD, Y1 = NY - 2;
  const nx = X1 - X0, nz = Z1 - Z0, ny = Y1;
  const seen = new Uint8Array(nx * nz * ny);
  const at = (x, y, z) => ((y * nz) + (z - Z0)) * nx + (x - X0);
  const solidAt = (x, y, z) => isSolid(g.get(x, y, z));
  const boxes = [];
  for (let y = 0; y < ny; y++) for (let z = Z0; z < Z1; z++) for (let x = X0; x < X1; x++) {
    if (seen[at(x, y, z)] || !solidAt(x, y, z)) continue;
    const grp = g.group(x, y, z), same = (xx, yy, zz) => !seen[at(xx, yy, zz)] && solidAt(xx, yy, zz) && g.group(xx, yy, zz) === grp;
    let w = 1; while (x + w < X1 && same(x + w, y, z)) w++;
    let d = 1;
    for (; z + d < Z1; d++) { let ok = true; for (let i = 0; i < w; i++) if (!same(x + i, y, z + d)) { ok = false; break; } if (!ok) break; }
    let h = 1;
    for (; y + h < ny; h++) { let ok = true; for (let k = 0; k < d && ok; k++) for (let i = 0; i < w; i++) if (!same(x + i, y + h, z + k)) { ok = false; break; } if (!ok) break; }
    for (let yy = 0; yy < h; yy++) for (let zz = 0; zz < d; zz++) for (let xx = 0; xx < w; xx++) seen[at(x + xx, y + yy, z + zz)] = 1;
    boxes.push({ min: [x, y, z], max: [x + w, y + h, z + d], group: grp ? g.groups[grp] : null });
  }

  // spawns: ALPHA (blue) in the north camp looking south, BRAVO the point mirror
  const spawns = [];
  for (const [z, xs] of SPAWN_ROWS) for (const x of xs) spawns.push({ team: 0, x, z, yaw: 0 }, { team: 1, x: -x, z: -z, yaw: Math.PI });
  // free-for-all spots: six open spots in the north half and their point mirrors (12 total)
  const ffaN = [[0, 20], [-18, 18], [8, 16], [-26, 18], [38, 22], [12, 30]];
  const ffa = [];
  for (const [x, z] of ffaN) ffa.push({ x, z, yaw: Math.atan2(x, z) }, { x: -x, z: -z, yaw: Math.atan2(-x, -z) });

  WORLD = { grid: g, hm: b.hm, surf: b.surf, water: b.water, boxes, spawns, ffa, torches, glows, goals: b.goals, groups: g.groups, X0, X1, Z0, Z1 };
  return WORLD;
}

// ------------------------------------------------------------------ walking model for the tests
// A block cell (x, z) can be stood on at level y when the block below is solid (or y = 0: the ground
// plane) and two blocks of air (or non-solid decor) are above. From a level you reach the next cell at
// the same level, one level up (ledge climb: rise 1) or any lower level (jump down).
export function standable(g, x, y, z, open = null) {
  const solid = (xx, yy, zz) => isSolid(g.get(xx, yy, zz)) && !(open && open(g.group(xx, yy, zz)));
  if (y < 0) return false;
  if (y > 0 && !solid(x, y - 1, z)) return false;
  return !solid(x, y, z) && !solid(x, y + 1, z);
}
export function reachable(world, from, { open = null, maxDrop = 8 } = {}) {
  const g = world.grid, X0 = -HX + 1, X1 = HX - 1, Z0 = -HZ + 1, Z1 = HZ - 1;
  const key = (x, y, z) => ((y * GZ) + (z + HZ + PAD)) * GX + (x + HX + PAD);
  const seen = new Set([key(...from)]), q = [from];
  const solid = (x, y, z) => isSolid(g.get(x, y, z)) && !(open && open(g.group(x, y, z)));
  while (q.length) {
    const [x, y, z] = q.pop();
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz;
      if (nx < X0 || nx >= X1 || nz < Z0 || nz >= Z1) continue;
      // same level
      const tryAt = (ny) => { if (ny >= 0 && ny < NY - 3 && standable(g, nx, ny, nz, open)) { const k = key(nx, ny, nz); if (!seen.has(k)) { seen.add(k); q.push([nx, ny, nz]); } return true; } return false; };
      if (tryAt(y)) continue;
      // up one (ledge climb): the cell above the current one must leave room to rise, the target must be standable
      if (!solid(nx, y, nz) || true) { if (solid(nx, y, nz) && !solid(x, y + 2, z)) tryAt(y + 1); }
      // down: walk off the edge
      if (!solid(nx, y, nz) && !solid(nx, y + 1, nz)) for (let k = 1; k <= maxDrop && y - k >= 0; k++) { if (solid(nx, y - k, nz)) break; if (tryAt(y - k)) break; }
    }
  }
  return { has: (x, y, z) => seen.has(key(x, y, z)), count: seen.size, seen, key };
}
