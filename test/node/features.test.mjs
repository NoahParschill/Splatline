// Movement (sprint, slide, coyote time, jump buffer, mantle), grenades, spawn shield, spawns,
// multi-bot rounds and paint colours.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { packCmd, applyCmd } from '../../src/net/Protocol.js';
import { Sim } from '../../src/core/Sim.js';
import { TICK_DT } from '../../src/core/Loop.js';
import { ACTOR } from '../../src/actor/Actor.js';
import { GUNS, GRAVITY } from '../../src/weapon/Guns.js';

const run = (sim, n) => { for (let i = 0; i < n; i++) sim.step(TICK_DT); };
const place = (a, x, z, y = 0) => { a.pos.set(x, y, z); a.prevPos.copy(a.pos); a.vel.set(0, 0, 0); };
function frozenSim(opts = {}) {
  const sim = new Sim({ seed: 5, ...opts });
  for (const c of sim.ai) c.frozen = true;
  for (const p of sim.players) p.shieldUntil = -1;
  sim.bounceChance = 0;
  return sim;
}
const speed = (a) => Math.hypot(a.vel.x, a.vel.z);

test('every player has its own paint colour (1-3 bots)', () => {
  for (const bots of [1, 2, 3]) {
    const sim = new Sim({ seed: 1, bots });
    assert.equal(sim.players.length, bots + 1);
    const colors = new Set(sim.players.map((p) => p.color));
    assert.equal(colors.size, sim.players.length, `colours must differ with ${bots} bots`);
    assert.deepEqual(sim.players.slice(1).map((p) => p.team), Array(bots).fill(1));
  }
});

test('sprint is faster than running, slide is faster still and lowers the eye', () => {
  const sim = frozenSim();
  const me = sim.players[0];
  const cmd = sim.humanCmd;
  place(me, 26, 15); cmd.yaw = 0; cmd.moveY = 1;
  run(sim, 60);
  const runSpeed = speed(me);
  cmd.sprint = true;
  run(sim, 60);
  assert.ok(me.sprinting);
  const sprintSpeed = speed(me);
  assert.ok(sprintSpeed > runSpeed + 1, `sprint ${sprintSpeed} vs run ${runSpeed}`);
  cmd.crouch = true;
  run(sim, 1);
  assert.ok(me.slide, 'crouch while sprinting starts a slide');
  assert.ok(speed(me) > sprintSpeed, 'slide boost');
  run(sim, 20);
  assert.ok(me.eyeHeight < 1.0, `slide eye ${me.eyeHeight}`);
  run(sim, 60);
  assert.equal(me.slide, null, 'slide ends on its own');
  assert.ok(speed(me) < sprintSpeed, 'slide decelerates into a crouch');
});

test('touch: walking into a ledge climbs automatically, including after network transfer', () => {
  const sim = frozenSim();
  const me = sim.players[0];
  place(me, 4.8, 6.4);
  const cmd = sim.humanCmd;
  applyCmd(cmd, packCmd({ moveY: 1, autoClimb: true, aim: true }));
  run(sim, 20);
  assert.ok(me.mantleProbe && !me.mantle);
  applyCmd(cmd, packCmd({ moveY: 1, autoClimb: true }));
  run(sim, 1);
  assert.ok(me.mantle);
  applyCmd(cmd, packCmd({}));
  assert.equal(cmd.autoClimb, false);
  run(sim, 50);
  assert.ok(Math.abs(me.pos.y - 1.2) < .05);
});

test('mantle: crate, then the fort roof; refuses a tall wall', () => {
  const sim = frozenSim();
  const me = sim.players[0];
  const cmd = sim.humanCmd;
  // climbing crate against the fort's container row: 1.2 x 1.2 x 1.2 at x 4.2..5.4, z 4.6..5.8
  place(me, 4.8, 6.4); cmd.yaw = 0; cmd.moveY = 1;
  run(sim, 20);
  assert.ok(me.mantleProbe, 'probe finds the ledge');
  cmd.jump = true; run(sim, 1);
  assert.ok(me.mantle, 'jump at a ledge starts a mantle');
  cmd.jump = false; cmd.moveY = 0;
  run(sim, 50);
  assert.equal(me.mantle, null);
  assert.ok(Math.abs(me.pos.y - 1.2) < 0.05, `standing on the crate: y=${me.pos.y}`);
  assert.ok(me.onGround);
  assert.equal(me.stats.mantles, 1);
  // from the crate onto the container roof (2.8 m): the way up to the fort's high ground
  cmd.moveY = 1; run(sim, 20);
  assert.ok(me.mantleProbe, 'probe finds the roof edge');
  cmd.jump = true; run(sim, 1); cmd.jump = false; cmd.moveY = 0;
  run(sim, 60);
  assert.ok(Math.abs(me.pos.y - 2.8) < 0.05 && me.onGround, `standing on the roof: y=${me.pos.y}`);
  assert.equal(me.stats.mantles, 2);
  // tall container wall
  place(me, -6, 13.0); cmd.yaw = 0; cmd.moveY = 1;
  run(sim, 20);
  assert.equal(me.mantleProbe, null, 'tall walls cannot be climbed');
});

test('coyote time allows a jump just after walking off a ledge, but not later', () => {
  for (const [delay, expectJump] of [[3, true], [16, false]]) {
    const sim = frozenSim();
    const me = sim.players[0];
    const cmd = sim.humanCmd;
    place(me, 4, 4, 1.0); cmd.yaw = 0; cmd.moveY = 1;    // on top of the low block, walk north off it
    let n = 0;
    while (me.onGround && n++ < 120) sim.step(TICK_DT);
    assert.ok(!me.onGround, 'walked off the block');
    cmd.moveY = 0;
    run(sim, delay);
    const jumps = me.lastJumpTime;
    cmd.jump = true; run(sim, 1);
    assert.equal(me.lastJumpTime !== jumps && me.vel.y > 0, expectJump, `jump ${delay} ticks after leaving the ledge`);
  }
});

test('jump buffer: jump pressed shortly before landing fires on touchdown', () => {
  const sim = frozenSim();
  const me = sim.players[0];
  const cmd = sim.humanCmd;
  place(me, 26, 15);
  cmd.jump = true; run(sim, 1);
  const first = me.lastJumpTime;
  assert.ok(me.vel.y > 0);
  let n = 0;
  while (!(me.vel.y < 0 && me.pos.y < 0.25) && n++ < 120) sim.step(TICK_DT);
  assert.ok(!me.onGround);
  cmd.jump = true; run(sim, 1);
  run(sim, 12);
  assert.ok(me.lastJumpTime > first, 'buffered jump fired after landing');
});

test('bot climbs over a low wall when that is far shorter than walking around', () => {
  const sim = new Sim({ seed: 5 });
  const [me, bot] = sim.players;
  const ctrl = sim.ai[0];
  place(me, 26, 18);
  place(bot, -25.6, 8); bot.yaw = -Math.PI / 2;
  ctrl.bb.intent = 'search';
  ctrl.bb.heardPos = new THREE.Vector3(-22.3, 0, 8); ctrl.bb.heardTime = 0;
  ctrl.pathTo(ctrl.bb.heardPos);
  let maxY = 0;
  for (let i = 0; i < 240; i++) { sim.step(TICK_DT); maxY = Math.max(maxY, bot.pos.y); }
  const evs = ctrl.bb.events.map((e) => e.type);
  assert.ok(evs.includes('mantleRoute'), `events: ${evs.join(',')}`);
  assert.ok(bot.stats.mantles >= 1, 'bot mantled');
  assert.ok(maxY > 0.5, 'bot went over the wall');
});

test('paint grenade: arcs, bounces, bursts, eliminates in the core and paints the yard', () => {
  const sim = frozenSim();
  const [me, bot] = sim.players;
  place(me, 26, 14); place(bot, 26, 1.2);   // the throw lands about 13.5 m out, around z = 0.5
  let burst = null, splats = 0, elim = null;
  sim.events.on('grenadeBurst', (e) => { burst = e; });
  sim.events.on('splat', (e) => { if (e.grenade) splats++; });
  sim.events.on('elimination', (e) => { elim = e; });
  sim.humanCmd.yaw = 0; sim.humanCmd.pitch = -0.05; sim.humanCmd.grenade = true;
  run(sim, 150);
  assert.equal(me.grenades, ACTOR.grenades - 1);
  assert.ok(burst, 'grenade burst');
  assert.ok(splats >= 8, `splats ${splats}`);
  assert.ok(elim && elim.zone === 'grenade' && elim.target === bot);
  assert.equal(me.stats.grenades, 1);
});

test('grenade does not paint through cover', () => {
  const sim = frozenSim();
  const [me, bot] = sim.players;
  // bot hides inside the fort's container tunnel (wall at z 4.48..4.6); grenade bursts 0.7 m outside it,
  // 1.9 m from the bot (inside the core radius)
  place(me, 0, 12); place(bot, 0, 3.4); // keep the thrower outside the burst
  let elim = null;
  sim.events.on('elimination', (e) => { elim = e; });
  sim.grenades.spawn(me, new THREE.Vector3(0, 0.3, 5.3), new THREE.Vector3(0, 0, 0));
  run(sim, 150);
  assert.equal(elim, null);
  assert.ok(bot.alive);
});

test('spawn shield blocks paint for 5 s and drops early when the shielded player fires', () => {
  const sim = new Sim({ seed: 5 });
  sim.ai[0].frozen = true; sim.bounceChance = 0;
  const [me, bot] = sim.players;
  assert.ok(bot.shielded(sim.time) && me.shielded(sim.time));
  place(me, 26, 10); place(bot, 26, -5);
  let blocked = 0, hit = null;
  sim.events.on('shieldBlock', () => blocked++);
  sim.events.on('elimination', (e) => { hit = e; });
  const shoot = () => {
    const eye = me.eye();
    const target = new THREE.Vector3(26, 1.1, -5);
    const dist = eye.distanceTo(target), v = GUNS.pump.muzzleVel, t = dist / v;
    const dir = target.clone().sub(eye).normalize();
    dir.y += (0.5 * GRAVITY * t * t) / dist; dir.normalize();
    sim.ballistics.spawn(me, eye, dir, v, me.color);
    run(sim, 40);
  };
  shoot();
  assert.equal(blocked, 1);
  assert.ok(bot.alive);
  run(sim, Math.ceil((ACTOR.shieldTime - sim.time) / TICK_DT) + 1);
  assert.ok(!bot.shielded(sim.time));
  shoot();
  assert.ok(hit && hit.target === bot && !bot.alive);
  // firing ends your own shield
  sim.startRound();
  assert.ok(me.shielded(sim.time));
  sim.humanCmd.fire = true; run(sim, 3); sim.humanCmd.fire = false;
  assert.ok(!me.shielded(sim.time));
});

test('safe random spawns: own side, never twice in a row, never shared, out of enemy sight when possible', () => {
  const eye = (p) => new THREE.Vector3(p.pos.x, ACTOR.eyeStand, p.pos.z);
  for (const bots of [1, 3]) {
    const sim = new Sim({ seed: 9, bots });
    let prev = sim.players.map((p) => p.lastSpawn);
    let losPairs = 0;
    const rounds = 25;
    for (let r = 0; r < rounds; r++) {
      sim.startRound();
      const now = sim.players.map((p) => p.lastSpawn);
      assert.equal(new Set(now).size, now.length, 'no shared spawn');
      for (let i = 0; i < now.length; i++) assert.notEqual(now[i], prev[i], 'spawn repeated');
      for (const p of sim.players) assert.ok(p.team === 0 ? p.pos.z > 10 : p.pos.z < -10, 'own side');
      for (const b of sim.players.slice(1)) if (sim.occ.lineOfSight(eye(sim.players[0]), eye(b))) losPairs++;
      prev = now;
    }
    // 1 bot always has a hidden spawn left; with 3 bots on 5 spawns (minus last + taken) it is sometimes impossible
    const limit = bots === 1 ? 0 : Math.ceil(rounds * bots * 0.35);
    assert.ok(losPairs <= limit, `${bots} bots: spawn pairs in sight ${losPairs}/${rounds * bots}`);
  }
});

test('respawn keeps the marker you were using and refills it', () => {
  const sim = frozenSim();
  const [me, bot] = sim.players;
  sim.humanCmd.weaponSlot = 0; run(sim, 60);
  assert.equal(me.weaponId, 'spring');
  me.ammo.mag = 0;
  sim.eliminate(me, bot, 'body', me.eye(), new THREE.Vector3(0, 0, 1));
  let started = false;
  sim.events.on('roundStart', () => { started = true; });
  run(sim, 60 * 4);
  assert.ok(started && me.alive);
  assert.equal(me.weaponId, 'spring');
  assert.equal(me.ammo.mag, GUNS.spring.magSize);
  assert.equal(me.grenades, ACTOR.grenades);
});

test('round with 3 bots ends only when the whole team is out; a same-tick trade is a draw', () => {
  const sim = frozenSim({ bots: 3 });
  const [me, b1, b2, b3] = sim.players;
  let end = null;
  sim.events.on('roundEnd', (e) => { end = e; });
  const hitPt = new THREE.Vector3(), dir = new THREE.Vector3(0, 0, 1);
  sim.eliminate(b1, me, 'body', hitPt, dir); sim.eliminate(b2, me, 'body', hitPt, dir);
  run(sim, 1);
  assert.equal(end, null, 'one bot left');
  sim.eliminate(b3, me, 'body', hitPt, dir);
  run(sim, 1);
  assert.equal(end?.winner, 0);
  assert.deepEqual(sim.points.rounds, [1, 0]);

  const s2 = frozenSim();
  const [p, q] = s2.players;
  let end2 = null;
  s2.events.on('roundEnd', (e) => { end2 = e; });
  s2.eliminate(q, p, 'body', hitPt, dir);
  s2.eliminate(p, q, 'body', hitPt, dir);   // same tick
  run(s2, 1);
  assert.equal(end2?.winner, -1);
  assert.deepEqual(s2.points.rounds, [0, 0]);
});

test('slide request is buffered (pressed just before landing) and works from a normal run', () => {
  const sim = frozenSim();
  const me = sim.players[0];
  const cmd = sim.humanCmd;
  place(me, 26, 15); cmd.yaw = 0; cmd.moveY = 1;
  run(sim, 40);                                      // running, not sprinting
  assert.ok(!me.sprinting);
  cmd.jump = true; run(sim, 1);
  let n = 0;
  while (!(me.vel.y < 0 && me.pos.y < 0.3) && n++ < 120) sim.step(TICK_DT);
  assert.ok(!me.onGround);
  cmd.slide = true; run(sim, 1);                     // pressed while still in the air
  run(sim, 10);
  assert.ok(me.slide, 'buffered slide starts on touchdown');
});

test('shooting from a slide is steadier than running and gunning', () => {
  const sim = frozenSim();
  const me = sim.players[0];
  const cmd = sim.humanCmd;
  place(me, 26, 15); cmd.yaw = 0; cmd.moveY = 1; cmd.sprint = true;
  run(sim, 60);
  const runSpread = me.spreadRad();
  cmd.slide = true; run(sim, 1); run(sim, 8);
  assert.ok(me.slide);
  assert.ok(me.spreadRad() < runSpread * 0.6, `slide ${me.spreadRad()} vs run ${runSpread}`);
});
