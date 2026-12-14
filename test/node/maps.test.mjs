// The three maps: every spawn is free and every team can reach the other, free-for-all has
// enough spots, nothing overhead can be bumped into by a jump, bots play a match without
// getting stuck, and the online host's map choice reaches everybody.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createArena, MAP_IDS, mapId } from '../../src/world/Arena.js';
import { DRAIN_SIGNS } from '../../src/world/Drain.js';
import { Sim } from '../../src/core/Sim.js';
import { Rooms } from '../../src/net/Rooms.js';
import { NetSim } from '../../src/net/NetSim.js';
import { TICK_DT } from '../../src/core/Loop.js';
import { ACTOR } from '../../src/actor/Actor.js';

test('map ids: unknown ids fall back to the yard', () => {
  assert.deepEqual(MAP_IDS.slice(0, 3), ['yard', 'drain', 'playroom']);
  assert.equal(mapId('drain'), 'drain');
  assert.equal(mapId('nope'), 'yard');
  assert.equal(mapId(undefined), 'yard');
});

for (const map of MAP_IDS) {
  test(`${map}: spawns are free, inside the field and connected`, () => {
    const sim = new Sim({ map, seed: 3 });
    assert.equal(sim.map, map);
    const { spawns, field } = sim.arena;
    for (const t of [0, 1]) assert.ok(spawns.filter((s) => s.team === t).length >= 7, `team ${t} has enough spawns`);
    for (const s of spawns) {
      assert.ok(Math.abs(s.pos.x) < field.halfX && Math.abs(s.pos.z) < field.halfZ, `spawn ${s.index} inside the field`);
      assert.ok(!sim.occ.blocked(s.pos.x, s.pos.z, 0.4), `spawn ${s.index} (${s.pos.x}, ${s.pos.z}) is free`);
    }
    const a = spawns.filter((s) => s.team === 0), b = spawns.filter((s) => s.team === 1);
    for (const p of a) for (const q of b) assert.ok(sim.nav.findPath(p.pos, q.pos), `path ${p.index} -> ${q.index}`);
    assert.ok(sim.ffaSpots().length >= 24, `free-for-all spots (${sim.ffaSpots().length})`);
  });

  test(`${map}: nothing overhead is low enough to bump a jumping player`, () => {
    const occ = createArena(map).occluders;
    const apex = ACTOR.jumpVel ** 2 / (2 * ACTOR.gravity) + ACTOR.height;
    const overlap = (a, b) => a.min.x < b.max.x && b.min.x < a.max.x && a.min.z < b.max.z && b.min.z < a.max.z;
    for (const b of occ.boxes) {
      for (const axis of ['x', 'y', 'z']) {
        assert.ok(b.min[axis] <= b.max[axis], `${map}: inverted ${axis} bounds at ${b.min.toArray()}`);
      }
      if (b.min.y <= ACTOR.height) continue;    // stands on the floor or hangs too low to get under: a wall
      if (occ.boxes.some((o) => o !== b && Math.abs(o.max.y - b.min.y) < 0.05 && overlap(o, b))) continue;   // stacked
      assert.ok(b.min.y >= apex + (map === 'yard' ? 0 : 0.3), `box at y ${b.min.y.toFixed(2)} over (${b.min.x}, ${b.min.z}) is above jump height ${apex.toFixed(2)}`);
    }
  });

  test(`${map}: bots fight a match without getting stuck`, () => {
    let stuck = 0, samples = 0, elims = 0;
    for (const [seed, mode] of [[11, 'coop'], [22, 'ffa']]) {
      const sim = new Sim({ seed, botVsBot: true, bots: 3, map, mode });
      sim.events.on('elimination', () => elims++);
      const hist = new Map();
      for (let i = 0; i < 90 / TICK_DT; i++) {
        sim.step(TICK_DT);
        if (i % 60) continue;
        for (const c of sim.ai) {
          const p = c.self;
          if (!p.alive) { hist.delete(p); continue; }
          const h = hist.get(p) || [];
          h.push({ x: p.pos.x, z: p.pos.z, moving: !!c.bb.path && c.bb.pathIndex < c.bb.path.length });
          if (h.length > 4) h.shift();
          hist.set(p, h);
          if (h.length === 4 && h.every((e) => e.moving) && Math.hypot(h[3].x - h[0].x, h[3].z - h[0].z) < 0.4) { stuck++; h.length = 0; }
          samples++;
        }
      }
    }
    assert.ok(elims >= 8, `bots find and hit each other (${elims} eliminations)`);
    assert.ok(stuck <= samples * 0.01, `stuck bots: ${stuck} of ${samples} bot-seconds`);
  });
}

test('drain: the wall signs hang on solid wall, in plain view', () => {
  const { layout: L } = createArena('drain');
  const cell = (x, z) => [Math.floor(x + 30), Math.floor(z + 20)];
  for (const [k, w, h, x, y, z, nx, nz] of DRAIN_SIGNS) {
    for (const [sx, sz, snx, snz] of [[x, z, nx, nz], [-x, -z, -nx, -nz]]) {
      const tx = snz, tz = -snx;
      for (const f of [-0.45, -0.2, 0, 0.2, 0.45]) {
        const px = sx + tx * w * f, pz = sz + tz * w * f;
        const [bi, bj] = cell(px - snx * 0.1, pz - snz * 0.1);
        const [fi, fj] = cell(px + snx * 0.1, pz + snz * 0.1);
        // behind: rock, or the wall above a lower opening (a lintel)
        const behind = L.solid(bi, bj) || L.top(bi, bj) < y - h / 2;
        assert.ok(behind, `${k} at (${sx}, ${sz}) has wall behind it at ${f}`);
        assert.ok(!L.solid(fi, fj) && L.top(fi, fj) > y + h / 2, `${k} at (${sx}, ${sz}) is in open space at ${f}`);
      }
    }
  }
});

test('online: the host picks the map, joiners get it, and a config change switches it', () => {
  const rooms = new Rooms({ random: () => 0.42 });
  const conn = () => { const c = { msgs: [], send(s) { c.msgs.push(JSON.parse(s)); } }; return c; };
  const host = conn(), guest = conn();
  rooms.handle(host, JSON.stringify({ t: 'create', name: 'A', mode: 'coop', map: 'drain' }));
  const w = host.msgs.find((m) => m.t === 'welcome');
  assert.equal(w.map, 'drain');
  assert.equal(new NetSim({ send() {}, on() {} }, w).arena.map, 'drain');
  rooms.handle(guest, JSON.stringify({ t: 'join', code: w.code, name: 'B' }));
  assert.equal(guest.msgs.find((m) => m.t === 'welcome').map, 'drain');
  rooms.handle(host, JSON.stringify({ t: 'cfg', map: 'playroom' }));
  const again = guest.msgs.filter((m) => m.t === 'welcome').at(-1);
  assert.equal(again.map, 'playroom');
  assert.equal(rooms.rooms.get(w.code).sim.map, 'playroom');
  rooms.handle(host, JSON.stringify({ t: 'cfg', map: 'yard' }));
  assert.equal(rooms.rooms.get(w.code).sim.map, 'playroom', 'config changes are rate limited');
  rooms.clock += 3.5;
  rooms.handle(host, JSON.stringify({ t: 'cfg', map: '../../etc' }));
  assert.equal(rooms.rooms.get(w.code).sim.map, 'yard');
});
