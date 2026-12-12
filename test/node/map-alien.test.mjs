// VERDANT RIFT (world/Alien.js): a large 110 x 88 m alien-jungle map over a glowing ravine. The
// spawns must be playable on both sides, the middle ruins must not let one spawn watch another, the
// stream must slow a wader, the crystal secret must open a real tunnel (sight, paint and bots), the
// geyser and spore traps must warn before they fire and then cool down, and the view must animate
// its creature/critters under the draw budget. Run: node test/node/map-alien.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MAPS, registerMap } from '../../src/world/Arena.js';
import { createAlien, buildAlienView, SECRETS } from '../../src/world/Alien.js';
import { Sim } from '../../src/core/Sim.js';
import { TICK_DT } from '../../src/core/Loop.js';
import { ACTOR } from '../../src/actor/Actor.js';

// The integration owns the real registration in Arena.js; this makes the test runnable on its own.
if (!MAPS.alien) {
  registerMap({ id: 'alien', name: 'VERDANT RIFT', tag: 'Alien jungle over a crystal ravine', dark: true, large: true }, createAlien, buildAlienView);
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const run = (sim, secs) => { for (let i = 0; i < Math.round(secs / TICK_DT); i++) sim.step(TICK_DT); };
const put = (sim, p, x, z, yaw = 0, y = 0) => {
  p.pos.set(x, y, z); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0); p.yaw = yaw;
  if (p.human) sim.cmds.get(p.id).yaw = yaw;
};
// A paint ball from `from` towards the switch's box (the secret lab helper assumes a north shot).
function shootFrom(sim, id, from, dir, by = sim.players[0]) {
  sim.ballistics.spawn(by, from, dir, 80, by.color);
  run(sim, 0.2);
}
function freeze(sim) { for (const c of sim.ai) c.frozen = true; for (const p of sim.players) p.shieldUntil = 0; return sim; }
const record = (sim, ...types) => { const log = []; for (const t of types) sim.events.on(t, (e) => log.push({ type: t, ...e })); return log; };

test('createAlien: 110 x 88 m field, 22 point-mirrored spawns, dense cover and secret data', () => {
  const arena = createAlien();
  assert.deepEqual(arena.field, { halfX: 55, halfZ: 44, wallH: 0 });
  assert.equal(arena.ceiling, 40);
  assert.ok(arena.occluders.boxes.length > 900, `cover boxes ${arena.occluders.boxes.length}`);
  assert.equal(typeof arena.waterAt, 'function');
  assert.ok(arena.waterAt(0, 0) > 0.3, 'the ravine stream is real water');
  assert.equal(arena.waterAt(0, -40), 0, 'the land away from the stream is dry');

  assert.equal(arena.spawns.length, 22);
  assert.equal(arena.spawns.filter((s) => s.team === 0).length, 11);
  assert.equal(arena.spawns.filter((s) => s.team === 1).length, 11);
  for (let i = 0; i < arena.spawns.length; i += 2) {
    const a = arena.spawns[i], b = arena.spawns[i + 1];
    assert.deepEqual([a.team, b.team], [0, 1]);
    assert.ok(Math.abs(a.pos.x + b.pos.x) < 1e-9 && Math.abs(a.pos.z + b.pos.z) < 1e-9, 'opposite corners of the field');
    assert.ok(Math.abs(Math.abs(a.yaw - b.yaw) - Math.PI) < 1e-6);
    for (const s of [a, b]) {
      assert.ok(Math.abs(s.pos.x) < arena.field.halfX && Math.abs(s.pos.z) < arena.field.halfZ, 'inside the field');
    }
  }

  const s = arena.secrets;
  assert.equal(s.switches.length, 10);
  assert.equal(s.passages.length, 4);
  assert.equal(s.traps.length, 6);
  assert.equal(SECRETS.switches.length, 10);
  assert.equal(SECRETS.traps.filter((t) => t.kind === 'burst').length, 2);
  assert.equal(SECRETS.traps.filter((t) => t.kind === 'cloud').length, 4);
});

test('spawns are free, all 121 enemy pairs can path, no spawn sees another and none is a perch', () => {
  const sim = new Sim({ map: 'alien', seed: 3, teamSize: 6 });
  const { spawns, occluders: occ } = sim.arena;
  assert.equal(sim.players.length, 12, '8-12 player map');
  assert.equal(sim.slots, 12, '12 FFA slots');
  assert.ok(sim.arena.large);

  for (const s of spawns) assert.ok(!occ.blocked(s.pos.x, s.pos.z, 0.4), `spawn ${s.index} is blocked`);
  assert.ok(sim.ffaSpots().length >= 24, `FFA spots ${sim.ffaSpots().length}`);

  const team0 = spawns.filter((s) => s.team === 0), team1 = spawns.filter((s) => s.team === 1);
  let pairs = 0;
  for (const a of team0) {
    for (const b of team1) {
      const path = sim.nav.findPath(a.pos, b.pos);
      assert.ok(path, `no path from spawn ${a.index} to ${b.index}`);
      pairs++;
    }
  }
  assert.equal(pairs, 121);

  const eye = (s) => V(s.pos.x, ACTOR.eyeStand, s.pos.z);
  for (const a of team0) {
    for (const b of team1) assert.ok(!occ.lineOfSight(eye(a), eye(b)), `spawn ${a.index} sees enemy spawn ${b.index}`);
  }

  // A perch would drop you from above the jump apex; stacked boxes are not a perch.
  const apex = (ACTOR.jumpVel * ACTOR.jumpVel) / (2 * ACTOR.gravity) + ACTOR.height;
  let low = 0;
  for (const b of occ.boxes) {
    if (b.min.y <= ACTOR.height) continue;
    const stacked = occ.boxes.some((o) => o !== b && Math.abs(o.max.y - b.min.y) <= 0.05
      && o.min.x < b.max.x && o.max.x > b.min.x && o.min.z < b.max.z && o.max.z > b.min.z);
    if (stacked) continue;
    low++;
    assert.ok(b.min.y >= apex + 0.3, `perch at ${b.min.x.toFixed(1)},${b.min.y.toFixed(1)},${b.min.z.toFixed(1)}`);
  }
  assert.ok(low > 0, 'the map has real standable geometry');

  // Cover spacing: every 2 m over the walkable floor is within 8 m of a waist-to-head-height solid.
  const cover = occ.boxes.filter((b) => b.min.y < 0.5 && b.max.y >= 1.0 && b.max.y <= 6.0);
  let samples = 0;
  for (let x = -53; x <= 53; x += 2) {
    for (let z = -42; z <= 42; z += 2) {
      if (occ.blocked(x, z, 0.5) || sim.arena.waterAt(x, z) > 0) continue;
      samples++;
      let nearest = Infinity;
      for (const b of cover) {
        const dx = Math.max(b.min.x - x, 0, x - b.max.x), dz = Math.max(b.min.z - z, 0, z - b.max.z);
        nearest = Math.min(nearest, Math.hypot(dx, dz));
      }
      assert.ok(nearest <= 8, `no cover within 8 m at ${x},${z} (${nearest.toFixed(1)} m)`);
    }
  }
  assert.ok(samples > 500, `cover samples ${samples}`);
});

test('the stream slows a wading player', () => {
  const sim = new Sim({ map: 'alien', seed: 7, bots: 1 });
  freeze(sim);
  const me = sim.players[0];
  assert.ok(sim.arena.waterAt(-45, 0) > 0.25);
  assert.equal(sim.arena.waterAt(-45, -4), 0);

  const go = (z) => {
    put(sim, me, -45, z, 0);
    const cmd = sim.cmds.get(me.id);
    cmd.moveX = 1; cmd.moveY = 0; cmd.yaw = 0; cmd.sprint = false; cmd.jump = false;
    run(sim, 0.2);
    const from = me.pos.clone();
    run(sim, 0.6);
    return Math.hypot(me.pos.x - from.x, me.pos.z - from.z);
  };
  const wet = go(0), dry = go(-4);
  assert.ok(dry > 2, `dry distance ${dry.toFixed(2)}`);
  assert.ok(wet < dry * 0.85, `water slowed ${wet.toFixed(2)} vs ${dry.toFixed(2)}`);
  assert.ok(wet > 0.5, 'still wades forward');
});

test('the ravine crystal secret opens a tunnel and closes it again; geyser and spore traps warn, fire, cool down', () => {
  const sim = new Sim({ map: 'alien', seed: 9, bots: 1 });
  freeze(sim);
  const S = sim.secrets, me = sim.players[0];
  assert.equal(S.switches.length, 10);
  assert.equal(S.passages.length, 4);
  assert.equal(S.traps.length, 6);
  S._link();   // throws if a switch names an id that does not exist
  for (const sw of S.switches) {
    assert.ok(S.ready(sw, sim.time), `${sw.id} is ready at the start`);
    assert.ok(sw.targets.length > 0);
  }
  for (const t of S.traps) assert.ok(S.switches.some((sw) => sw.targets.includes(t)), `${t.id} is wired to a switch`);

  const north = S.get('tunnel_w_n'), south = S.get('tunnel_w_s');
  assert.ok(!north.open && !north.box.off);
  const a = V(-22, 1.5, 20), b = V(-22, 1.5, 14);
  assert.ok(!sim.occ.lineOfSight(a, b), 'closed: the ravine wall hides the tunnel');
  assert.equal(sim.occ.raycast(a, b)?.box, north.box, 'closed: paint stops on the rock face');
  assert.equal(sim.nav.findPath(V(-22, 0, 20), V(-22, 0, 14)), null, 'closed: no bot path');

  const log = record(sim, 'secretOpen', 'trapWarn', 'trapFire');
  shootFrom(sim, 'crystal_w_n', V(-24.6, 1.4, 20), V(0, 0, -1));
  assert.ok(north.open && south.open, 'both ends of the tunnel slide aside');
  assert.ok(north.box.off && south.box.off);
  assert.ok(sim.occ.lineOfSight(a, b), 'open: you can see through the tunnel');
  assert.equal(sim.occ.raycast(a, b), null, 'open: paint flies through');
  assert.ok(sim.nav.findPath(V(-22, 0, 20), V(-22, 0, 14)), 'open: the bots have a path');
  assert.equal(log.filter((e) => e.type === 'secretOpen').length, 2);

  run(sim, north.openFor + 0.5);
  assert.ok(!north.open && !north.box.off, 'closes when the passage timer runs out');
  assert.ok(!sim.occ.lineOfSight(a, b));
  assert.equal(sim.nav.findPath(V(-22, 0, 20), V(-22, 0, 14)), null);
  assert.ok(S.ready(S.get('crystal_w_n'), sim.time), 'the crystal glows again');

  // geyser: warning first, then a burst credited to the shooter, then a 35 s cooldown
  const geyser = S.get('geyser_a'), valve = S.get('valve_a');
  shootFrom(sim, 'valve_a', V(28.7, 1.1, 3.0), V(0, 0, 1));
  assert.ok(geyser.warnUntil > sim.time, 'geyser warns before it fires');
  assert.equal(log.filter((e) => e.type === 'trapWarn' && e.trap === geyser).length, 1);
  assert.ok(!S.ready(valve, sim.time), 'the valve is busy while the trap warns');
  run(sim, 1.0);
  assert.equal(log.filter((e) => e.type === 'trapFire' && e.trap === geyser).length, 1);
  assert.equal(geyser.warnUntil, 0);
  assert.ok(geyser.cdUntil > sim.time);
  assert.ok(!S.ready(valve, sim.time), 'still cooling down');
  run(sim, geyser.cooldown);
  assert.ok(S.ready(valve, sim.time), 'the valve is ready after the cooldown');

  // spore: a cloud around the bloom
  const spore = S.get('spore_a');
  const clouds = sim.grenades.clouds.length;
  shootFrom(sim, 'bloom_a', V(-30.5, 1.5, 14.5), V(0, 0, 1));
  assert.ok(spore.warnUntil > sim.time);
  run(sim, 1.0);
  assert.equal(log.filter((e) => e.type === 'trapFire' && e.trap === spore).length, 1);
  assert.ok(sim.grenades.clouds.length > clouds, 'the spore burst leaves a cloud');
  assert.ok(!S.ready(S.get('bloom_a'), sim.time));
});

test('the view is handcrafted, animated and under 200 draw calls; its secret meshes follow the sim', () => {
  const sim = new Sim({ map: 'alien', seed: 11, bots: 1 });
  freeze(sim);
  sim.secrets.trigger(sim.secrets.get('crystal_w_n'), sim.players[0], sim);
  const view = buildAlienView(sim.arena);
  assert.ok(view.isGroup);
  let draws = 0;
  view.traverse((o) => { if (o.isMesh || o.isPoints || o.isLine || o.isInstancedMesh) draws++; });
  assert.ok(draws > 10, `geometry ${draws}`);
  assert.ok(draws < 200, `draw calls ${draws}`);

  const u = view.userData;
  assert.ok(u.field && u.field.halfX === 55);
  assert.ok(u.sunDir.isVector3 && u.sunDir.length() > 0.9);
  assert.ok(u.sky, 'the alien sky dome is in the view');
  assert.equal(u.sky.material.side, THREE.BackSide);
  assert.ok(u.env.sun && u.env.sun.needsShadow && u.env.sun.far >= 150, 'large-map shadow camera');
  assert.ok(u.env.far >= 200 && u.env.fog && u.env.fog.far >= 100, 'far plane and fog for the large map');
  assert.ok(u.env.lamps.length >= 2, 'bioluminescent lamps');
  assert.ok(u.paintable.length >= 1);
  const water = view.getObjectByName('water');
  assert.ok(water && !u.paintable.includes(water.material), 'water is not painted (splashes paint away)');

  const sv = u.secretsView;
  assert.ok(sv);
  assert.equal(sv.passages.size, 4);
  assert.equal(sv.glows.size, 10);
  assert.equal(sv.traps.size, 6);
  // every trap's visible end sits where its damage area is (both halves, not only the north one)
  for (const t of sim.secrets.traps) {
    const g = view.getObjectByName(`trap_${t.id}`);
    assert.ok(g, `${t.id} has a visible trap end`);
    const c = new THREE.Box3().setFromObject(g).getCenter(new THREE.Vector3());
    assert.ok(Math.hypot(c.x - t.pos.x, c.z - t.pos.z) < 0.6, `${t.id} visual at ${c.x.toFixed(1)},${c.z.toFixed(1)} vs ${t.pos.x.toFixed(1)},${t.pos.z.toFixed(1)}`);
  }
  const face = view.getObjectByName('secret_tunnel_w_n');
  assert.ok(face);
  const x0 = face.position.x;
  sv.update(sim.secrets, sim.time + 1);
  assert.ok(face.position.x < x0 - 0.5, 'the rock face slid aside');

  sim.secrets.trigger(sim.secrets.get('valve_a'), sim.players[0], sim);
  const vent = view.getObjectByName('trap_geyser_a');
  const vx = vent.position.x;
  sv.update(sim.secrets, sim.time + 0.4);
  assert.notEqual(vent.position.x, vx, 'the vent shakes while the trap warns');

  const critters = view.getObjectByName('critters');
  const beast = view.getObjectByName('beast');
  assert.ok(critters && critters.isInstancedMesh);
  assert.ok(beast);
  const before = critters.instanceMatrix.array.slice(0, 16);
  u.update(1 / 60, 10, null);
  const after = critters.instanceMatrix.array.slice(0, 16);
  assert.notDeepEqual(after, before, 'the critters hop');
  assert.ok(beast.visible, 'the creature crosses at t = 10 s');
  const bx = beast.position.x;
  u.update(1 / 60, 10.5, null);
  assert.notEqual(beast.position.x, bx, 'the creature moves');
  u.update(1 / 60, 100, null);
  assert.ok(!beast.visible, 'and is gone again');
  assert.doesNotThrow(() => u.update(1 / 60, 42.25, null));
});

test('Sim bot smoke test on VERDANT RIFT', () => {
  const sim = new Sim({ map: 'alien', seed: 4, bots: 3, botVsBot: true });
  const start = sim.players.map((p) => p.pos.clone());
  run(sim, 15);
  assert.ok(sim.time >= 14.9);
  assert.ok(sim.players.every((p) => Number.isFinite(p.pos.x) && Number.isFinite(p.pos.z)));
  assert.ok(sim.players.some((p, i) => p.pos.distanceTo(start[i]) > 2), 'bots actually move');
  assert.ok(sim.players.every((p) => p.pos.y > -1), 'nobody falls through the map');
});
