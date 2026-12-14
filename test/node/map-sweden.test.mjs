// MIDSOMMARSJÖN (world/Sweden.js): a 128 x 96 m Swedish midsummer lake map. The canal must slow a
// wader and splash paint away, all three crossings (bridge, ford, jetty) must connect both banks for a
// grounded actor, every spawn must be free with no spawn-to-spawn sightline, the point-mirrored farms
// must hide working root-cellar tunnels and a warning log-pile trap, and the view must stay under the
// draw-call budget. Run: node test/node/map-sweden.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MAPS, registerMap } from '../../src/world/Arena.js';
import { createSweden, buildSwedenView } from '../../src/world/Sweden.js';
import { Sim } from '../../src/core/Sim.js';
import { TICK_DT } from '../../src/core/Loop.js';
import { ACTOR } from '../../src/actor/Actor.js';

// The integration owns the real registration in Arena.js; this makes the test runnable on its own.
if (!MAPS.sweden) {
  registerMap({ id: 'sweden', name: 'MIDSOMMARSJÖN', tag: 'Swedish midsummer lake farms', large: true }, createSweden, buildSwedenView);
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const run = (sim, secs) => { for (let i = 0; i < Math.round(secs / TICK_DT); i++) sim.step(TICK_DT); };
const put = (sim, p, x, z, yaw = 0, y = 0) => {
  p.pos.set(x, y, z); p.prevPos.copy(p.pos); p.vel.set(0, 0, 0); p.yaw = yaw;
  if (p.human) sim.cmds.get(p.id).yaw = yaw;
  p.health = 100; p.alive = true; p.shieldUntil = 0;
};
const freeze = (sim) => { for (const c of sim.ai) c.frozen = true; for (const p of sim.players) p.shieldUntil = 0; return sim; };

test('both barn stairs stay grounded walking and sprinting up and down', () => {
  for (const s of [1, -1]) for (const sprint of [false, true]) {
    const sim = fresh(), p = sim.players[0], cmd = sim.cmds.get(p.id);
    for (const up of [true, false]) {
      put(sim, p, -16.9 * s, (up ? 37.85 : 44.2) * s, (up ? s : -s) > 0 ? Math.PI : 0, up ? 0 : 2.56);
      cmd.moveX = 0;
      cmd.moveY = 1;
      cmd.sprint = sprint;
      for (let i = 0; i < 110; i++) {
        sim.step(TICK_DT);
        assert.ok(p.onGround, `airborne at ${p.pos.toArray()}`);
        if (up ? s * p.pos.z >= 44.15 : s * p.pos.z <= 38) break;
      }
      assert.equal(p.pos.y, up ? 2.56 : 0, `stuck at ${p.pos.toArray()}`);
      if (up) {
        cmd.moveY = 0;
        cmd.moveX = -1;
        run(sim, 0.5);
        assert.ok(s * p.pos.x > -15.5 && p.pos.y === 2.56, 'step onto the loft');
      }
    }
  }
});

function fresh() {
  const sim = new Sim({ map: 'sweden', seed: 5, bots: 1 });
  return freeze(sim);
}

// Walk a human straight down the field from z=9.5 until they are on the far bank.
function cross(x, secs) {
  const sim = fresh();
  const p = sim.players[0];
  put(sim, p, x, 9.5, 0);
  const cmd = sim.cmds.get(p.id);
  cmd.moveX = 0; cmd.moveY = 1; cmd.yaw = 0; cmd.sprint = false; cmd.jump = false;
  run(sim, secs);
  return { p, sim };
}

test('createSweden: 128 x 96 m field, 16 point-mirrored spawns and lake-farm secret data', () => {
  const arena = createSweden();
  assert.deepEqual(arena.field, { halfX: 64, halfZ: 48, wallH: 2.4 });
  assert.equal(arena.id, 'sweden');
  assert.equal(typeof arena.waterAt, 'function');
  assert.ok(arena.waterAt(10, 0) > 0.25, 'the canal is real water');
  assert.equal(arena.waterAt(10, 20), 0, 'the farm meadow is dry');
  assert.ok(arena.occluders.boxes.length > 700, `cover boxes ${arena.occluders.boxes.length}`);

  assert.equal(arena.spawns.length, 16);
  assert.equal(arena.spawns.filter((s) => s.team === 0).length, 8);
  assert.equal(arena.spawns.filter((s) => s.team === 1).length, 8);
  for (let i = 0; i < arena.spawns.length; i += 2) {
    const a = arena.spawns[i], b = arena.spawns[i + 1];
    assert.deepEqual([a.team, b.team], [0, 1]);
    assert.ok(Math.abs(a.pos.x + b.pos.x) < 1e-9 && Math.abs(a.pos.z + b.pos.z) < 1e-9, 'opposite corners of the field');
    assert.ok(Math.abs(Math.abs(a.yaw - b.yaw) - Math.PI) < 1e-6);
    for (const s of [a, b]) {
      assert.ok(Math.abs(s.pos.x) < arena.field.halfX && Math.abs(s.pos.z) < arena.field.halfZ, 'inside the field');
    }
  }

  // the barn ramp is a real staircase: no step is higher than the engine's 0.06 m support tolerance
  let ramp = 0;
  for (let z = 38.6; z <= 44.5; z += 0.1) {
    const h = arena.occluders.supportHeight(-16.9, z, 0.3, ramp);
    assert.ok(h <= ramp + 0.061, `barn ramp step at z=${z.toFixed(1)} is too high`);
    ramp = h;
  }
  assert.ok(ramp > 2.4, 'the ramp reaches the loft');
  assert.ok(arena.occluders.supportHeight(-12, 44, 0.3, ramp) > 2.4, 'the loft is walkable');

  const S = arena.secrets;
  assert.equal(S.switches.length, 4);
  assert.equal(S.passages.length, 2);
  assert.equal(S.traps.length, 2);
  assert.deepEqual(S.switches.map((s) => s.id).sort(), ['cellarLantern', 'cellarLantern-s', 'logPin', 'logPin-s']);
  assert.deepEqual(S.passages.map((p) => p.id).sort(), ['cellarDoor', 'cellarDoor-s']);
  assert.deepEqual(S.traps.map((t) => t.id).sort(), ['logRoll', 'logRoll-s']);
});

test('all 16 spawns are free, 12 FFA slots, no spawn sees another and the lanes have cover', () => {
  const sim = new Sim({ map: 'sweden', seed: 3, teamSize: 6 });
  const { spawns, occluders: occ } = sim.arena;
  assert.ok(sim.players.length >= 8 && sim.players.length <= 12, `players ${sim.players.length}`);
  assert.equal(sim.slots, 12, '12 FFA slots');
  assert.ok(sim.arena.large);

  for (const s of spawns) {
    assert.ok(!occ.blocked(s.pos.x, s.pos.z, 0.4), `spawn ${s.index} is blocked`);
    assert.ok(Math.abs(s.pos.z) > 36, `spawn ${s.index} stays behind its farm`);
  }
  assert.ok(sim.ffaSpots().length >= 24, `FFA spots ${sim.ffaSpots().length}`);

  const team0 = spawns.filter((s) => s.team === 0), team1 = spawns.filter((s) => s.team === 1);
  const eye = (s) => V(s.pos.x, ACTOR.eyeStand, s.pos.z);
  for (const a of team0) {
    for (const b of team1) {
      assert.ok(!occ.lineOfSight(eye(a), eye(b)), `spawn ${a.index} sees enemy spawn ${b.index}`);
      assert.ok(sim.nav.findPath(a.pos, b.pos), `no bot path from spawn ${a.index} to ${b.index}`);
    }
  }

  // Lane cover: no 2 m sample on the bridge, forest, ford or jetty lanes is more than 9 m from a
  // waist-to-head-height solid. (Deep water and solid walls are skipped.)
  const cover = occ.boxes.filter((b) => b.min.y < 0.5 && b.max.y >= 1.0 && b.max.y <= 6.0);
  assert.ok(cover.length > 120, `cover boxes ${cover.length}`);
  for (const [x, name] of [[0, 'bridge'], [-35, 'forest'], [35, 'ford'], [52, 'jetty']]) {
    let samples = 0, worst = 0;
    for (let z = -44; z <= 44; z += 2) {
      if (sim.arena.waterAt(x, z) > 0 || occ.blocked(x, z, 0.5)) continue;
      samples++;
      let nearest = Infinity;
      for (const b of cover) {
        const dx = Math.max(b.min.x - x, 0, x - b.max.x), dz = Math.max(b.min.z - z, 0, z - b.max.z);
        const d = Math.hypot(dx, dz);
        if (d < nearest) nearest = d;
      }
      worst = Math.max(worst, nearest);
    }
    assert.ok(samples > 20, `${name} lane samples ${samples}`);
    assert.ok(worst <= 9, `${name} lane has a ${worst.toFixed(1)} m cover gap`);
  }
});

test('deep water slows a wader and the canal surface is not a paint surface', () => {
  const sim = fresh();
  const me = sim.players[0];
  const go = (z) => {
    put(sim, me, 10, z, 0);
    const cmd = sim.cmds.get(me.id);
    cmd.moveX = 1; cmd.moveY = 0; cmd.yaw = 0; cmd.sprint = false; cmd.jump = false;
    run(sim, 0.2);
    const from = me.pos.clone();
    run(sim, 0.6);
    return Math.hypot(me.pos.x - from.x, me.pos.z - from.z);
  };
  const wet = go(1.5), dry = go(25);
  assert.ok(dry > 2, `dry distance ${dry.toFixed(2)}`);
  assert.ok(wet < dry * 0.85, `water slowed ${wet.toFixed(2)} vs ${dry.toFixed(2)}`);
  assert.ok(wet > 0.5, 'still wades forward');

  const view = buildSwedenView(sim.arena);
  const water = view.getObjectByName('canal');
  assert.ok(water, 'the canal has a water surface');
  assert.ok(!view.userData.paintable.includes(water.material), 'paint splashes away from water');
});

test('bridge, shallow ford and jetty all put a grounded actor on the far bank', () => {
  // wooden bridge, middle: the deck and its ramps reach both banks
  let { p, sim } = cross(0, 3.6);
  assert.ok(p.pos.z < -7.5, `bridge crossing stuck at z ${p.pos.z.toFixed(2)}`);
  assert.ok(p.alive && p.pos.y < 0.05, 'bridge ends grounded');
  assert.equal(sim.arena.waterAt(p.pos.x, p.pos.z), 0, 'far bank is dry');

  // shallow ford, west/east flank: wade across (water 0.16 m)
  ({ p, sim } = cross(35, 8));
  assert.ok(p.pos.z < -7.5, `ford crossing stuck at z ${p.pos.z.toFixed(2)}`);
  assert.ok(p.alive && p.pos.y < 0.05, 'ford ends grounded');
  assert.equal(sim.arena.waterAt(p.pos.x, p.pos.z), 0, 'ford exit is dry');

  // jetty causeway with rowboats, other flank
  ({ p, sim } = cross(52, 4.5));
  assert.ok(p.pos.z < -7.5, `jetty crossing stuck at z ${p.pos.z.toFixed(2)}`);
  assert.ok(p.alive && p.pos.y < 0.05, 'jetty ends grounded');
  assert.equal(sim.arena.waterAt(p.pos.x, p.pos.z), 0, 'jetty exit is dry');
  assert.equal(sim.arena.waterAt(52, 0), 0, 'the jetty deck spans the water');
});

test('the root cellar lantern opens a real tunnel: sight, paint, nav; it closes again', () => {
  const sim = fresh();
  const S = sim.secrets, me = sim.players[0];
  S._link();
  const door = S.get('cellarDoor');
  const a = V(-19.5, 1.5, 27), b = V(-19.5, 1.5, 18);
  const pa = V(-19.5, 0, 27), pb = V(-19.5, 0, 18);
  assert.ok(!door.open || true);
  assert.ok(!S.get('cellarDoor').open, 'starts closed');
  assert.ok(!sim.occ.lineOfSight(a, b), 'closed: the cellar wall hides the tunnel');
  assert.ok(sim.occ.raycast(a, b)?.box === door.box, 'closed: paint stops on the door');
  assert.equal(sim.nav.findPath(pa, pb), null, 'closed: no bot path');

  assert.equal(S.trigger(S.get('cellarLantern'), me, sim), true);
  assert.ok(door.open && door.box.off, 'the door swings aside');
  assert.ok(sim.occ.lineOfSight(a, b), 'open: you can see through the tunnel');
  assert.equal(sim.occ.raycast(a, b), null, 'open: paint flies through');
  assert.ok(sim.nav.findPath(pa, pb), 'open: the bots have a path');
  assert.ok(!S.ready(S.get('cellarLantern'), sim.time), 'the lantern cannot repeat while the door is open');

  run(sim, door.openFor + 0.4);
  assert.ok(!door.open && !door.box.off, 'closes when the passage timer runs out');
  assert.ok(!sim.occ.lineOfSight(a, b));
  assert.equal(sim.nav.findPath(pa, pb), null);
});

test('the log pile warns before it rolls and kills an enemy in its path, then cools down', () => {
  const sim = fresh();
  const S = sim.secrets, me = sim.players[0];
  const foe = sim.players.find((p) => p.team !== me.team);
  assert.ok(foe);
  const trap = S.get('logRoll'), pin = S.get('logPin');
  foe.pos.set(21, 0, 12.4); foe.prevPos.copy(foe.pos); foe.vel.set(0, 0, 0);
  foe.alive = true; foe.health = 100; foe.shieldUntil = 0; foe.respawnAt = 0; foe.joining = false;

  assert.ok(S.ready(pin, sim.time), 'the pin is ready');
  assert.equal(S.trigger(pin, me, sim), true);
  assert.ok(trap.warnUntil > sim.time, 'the pile warns before it fires');
  assert.ok(!S.ready(pin, sim.time), 'the pin is busy while the trap warns');
  assert.ok(foe.alive, 'warning does not kill yet');
  run(sim, 1.1);
  assert.ok(foe.alive, 'still alive just before the logs land');
  run(sim, 0.4);
  assert.equal(foe.alive, false, 'the rolling logs kill an enemy in the lane');
  assert.ok(trap.cdUntil > sim.time, 'the trap is cooling down');
  assert.ok(!S.ready(pin, sim.time));
  run(sim, trap.cooldown);
  assert.ok(S.ready(pin, sim.time), 'ready again after the cooldown');
});

test('the view is handcrafted, under 200 draw calls, and its secret meshes follow the sim', () => {
  const sim = fresh();
  const me = sim.players[0], S = sim.secrets;
  S.trigger(S.get('cellarLantern'), me, sim);
  const view = buildSwedenView(sim.arena);
  assert.ok(view.isGroup);
  let draws = 0;
  view.traverse((o) => { if (o.isMesh || o.isPoints || o.isLine || o.isInstancedMesh) draws++; });
  assert.ok(draws > 18, `geometry ${draws}`);
  assert.ok(draws < 200, `draw calls ${draws}`);

  const u = view.userData;
  assert.ok(u.field && u.field.halfX === 64);
  assert.ok(u.sunDir.isVector3 && u.sunDir.length() > 0.9);
  assert.ok(u.sky && u.sky.isMesh && u.sky.material.side === THREE.BackSide, 'sky dome');
  assert.ok(u.env.sun && u.env.sun.dist >= 150 && u.env.sun.far >= 200 && u.env.sun.needsShadow, 'large-map sun');
  assert.ok(u.env.far >= 240 && u.env.fog && u.env.fog.far >= 100, 'far plane and fog for 128 x 96');
  assert.equal(u.env.fill.pos.length, 3);
  assert.ok(u.env.lamps.length >= 2, 'crayfish lanterns light the farms');
  assert.ok(u.paintable.length >= 2);

  const sv = u.secretsView;
  assert.ok(sv);
  assert.equal(sv.passages.size, 2);
  assert.equal(sv.glows.size, 2);
  assert.equal(sv.traps.size, 2);
  for (const t of S.traps) {
    const g = view.getObjectByName(`trap_${t.id}`);
    assert.ok(g, `${t.id} has a visible log pile`);
    const c = new THREE.Box3().setFromObject(g).getCenter(new THREE.Vector3());
    assert.ok(Math.hypot(c.x - t.pos.x, c.z - t.pos.z) < 0.8, `${t.id} visual is over its damage lane`);
  }

  const door = view.getObjectByName('secret_cellarDoor');
  assert.ok(door);
  const x0 = door.position.x, z0 = door.position.z;
  sv.update(S, sim.time + 0.5);
  assert.ok(Math.hypot(door.position.x - x0, door.position.z - z0) > 0.2, 'the cellar door swings');

  S.trigger(S.get('logPin'), me, sim);
  const pile = view.getObjectByName('trap_logRoll');
  const px = pile.position.x, pz = pile.position.z;
  sv.update(S, sim.time + 0.4);
  assert.notEqual(pile.position.x, px, 'the pile shakes while it warns');
  sv.update(S, sim.time + 1.5);
  assert.notEqual(pile.position.z, pz, 'the pile rolls into the lane');

  const water = view.getObjectByName('canal');
  assert.ok(water, 'canal surface exists');
  u.update(1 / 60, 10, null, sim);
  if (water.material.map) assert.ok(water.material.map.offset.x > 0, 'the canal surface drifts');
  assert.ok(!u.paintable.includes(water.material));
});

test('Sim bot smoke test on MIDSOMMARSJÖN', () => {
  const sim = new Sim({ map: 'sweden', seed: 4, bots: 3, botVsBot: true });
  const start = sim.players.map((p) => p.pos.clone());
  run(sim, 12);
  assert.ok(sim.time >= 11.9);
  assert.ok(sim.players.every((p) => Number.isFinite(p.pos.x) && Number.isFinite(p.pos.z)));
  assert.ok(sim.players.some((p, i) => p.pos.distanceTo(start[i]) > 2), 'bots actually move');
  assert.ok(sim.players.every((p) => p.pos.y > -1), 'nobody falls through the map');
});
