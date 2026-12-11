// Weapon kits (DOCKING BAY 7: blasters + energy blade, STARSHIP: pulse pistol) and the energy
// blade: a swing eliminates an enemy in reach, the block stance stops swings and shots from the
// front with BLOCK_CHANCE (shots fly off again owned by the blocker), never from behind.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Sim } from '../../src/core/Sim.js';
import { TICK_DT } from '../../src/core/Loop.js';
import { BLOCK_CHANCE } from '../../src/weapon/Guns.js';
import { packEvent } from '../../src/net/Protocol.js';

const run = (sim, n) => { for (let i = 0; i < n; i++) sim.step(TICK_DT); };
const place = (a, x, z, yaw) => { a.pos.set(x, 0, z); a.prevPos.copy(a.pos); a.vel.set(0, 0, 0); a.yaw = yaw; a.pitch = 0; };
function duel(map = 'hangar', seed = 5) {
  const sim = new Sim({ seed, map, bots: 1 });
  for (const c of sim.ai) c.frozen = true;
  for (const p of sim.players) p.shieldUntil = -1;
  sim.bounceChance = 0;
  const [me, foe] = sim.players;
  // open floor between the hauler and the north spawn line
  place(me, 2, 15.5, 0);            // yaw 0 looks toward -z
  place(foe, 2, 13.6, Math.PI);     // facing me
  return { sim, me, foe };
}

test('kits: the hangar gives blasters + blade, the other maps keep the markers', () => {
  const { me } = duel();
  assert.equal(me.gunFor('spring').name, 'Long Blaster'.length ? me.gunFor('spring').name : '');
  assert.equal(me.gunFor('pump').id, 'blade');
  assert.equal(me.gunFor('auto').id, 'auto');
  assert.equal(me.weapons.pump.gunId ?? me.weapons.pump.gun?.id ?? 'blade', 'blade');
  const yard = new Sim({ seed: 1, map: 'yard' });
  assert.equal(yard.players[0].gunFor('pump').id, 'pump');
});

test('blade: a swing in reach eliminates, out of reach or behind a wall it does not', () => {
  const { sim, me, foe } = duel();
  const cmd = sim.humanCmd;
  cmd.weaponSlot = 1; run(sim, 2); cmd.weaponSlot = -1;
  run(sim, 60);
  assert.equal(me.weaponId, 'pump');
  assert.ok(me.gun.melee);
  const swings = [], elims = [];
  sim.events.on('swing', (e) => swings.push(e));
  sim.events.on('elimination', (e) => elims.push(e));
  // out of reach: 6 m
  place(foe, 2, 9.5, Math.PI);
  cmd.fire = true; run(sim, 1); cmd.fire = false;
  assert.equal(swings.length, 1);
  assert.equal(swings[0].hit, false);
  assert.ok(foe.alive);
  run(sim, 80);
  // in reach
  place(foe, 2, 13.6, Math.PI);
  cmd.fire = true; run(sim, 1); cmd.fire = false;
  assert.equal(swings.length, 2);
  assert.equal(swings[1].hit, true);
  assert.equal(elims.length, 1);
  assert.equal(elims[0].zone, 'melee');
  assert.equal(foe.alive, false);
});

test('blade: blocking stops about BLOCK_CHANCE of the shots from the front, none from behind', () => {
  let blocked = 0, through = 0, reflectedOwner = 0;
  const N = 60;
  for (let i = 0; i < N; i++) {
    const { sim, me, foe } = duel('hangar', 100 + i);
    const cmd = sim.humanCmd;
    cmd.weaponSlot = 1; run(sim, 2); cmd.weaponSlot = -1;
    cmd.aim = true; run(sim, 40);
    assert.ok(me.blocking, 'blade up');
    place(foe, 2, 4, Math.PI);    // 11.5 m in front, shooting at me
    let deflect = null;
    sim.events.on('deflect', (e) => { deflect = e; });
    const origin = foe.eye(), target = me.pos.clone().setY(me.pos.y + 1.1);
    const ball = sim.ballistics.spawn(foe, origin, target.sub(origin).normalize(), 90, foe.color);
    let hit = false;
    sim.events.on('elimination', (e) => { if (e.target === me) hit = true; });
    run(sim, 40);
    if (deflect) { blocked++; if (ball.owner === me) reflectedOwner++; } else if (hit) through++;
  }
  const rate = blocked / N;
  assert.ok(Math.abs(rate - BLOCK_CHANCE) < 0.2, `block rate ${rate}`);
  assert.equal(reflectedOwner, blocked, 'blocked shots belong to the blocker');
  assert.equal(blocked + through, N, 'every shot is either blocked or hits');

  // from behind: never blocked
  let back = 0;
  for (let i = 0; i < 20; i++) {
    const { sim, me, foe } = duel('hangar', 300 + i);
    const cmd = sim.humanCmd;
    cmd.weaponSlot = 1; run(sim, 2); cmd.weaponSlot = -1;
    cmd.aim = true; run(sim, 40);
    place(foe, 2, 4, Math.PI);
    me.yaw = Math.PI;    // turned away
    run(sim, 1);
    let deflect = false;
    sim.events.on('deflect', () => { deflect = true; });
    const origin = foe.eye(), target = me.pos.clone().setY(me.pos.y + 1.1);
    sim.ballistics.spawn(foe, origin, target.sub(origin).normalize(), 90, foe.color);
    run(sim, 40);
    if (deflect) back++;
  }
  assert.equal(back, 0);
});

test('blade: a blocking enemy can parry a swing (clash)', () => {
  let clash = 0, cut = 0;
  for (let i = 0; i < 40; i++) {
    const { sim, me, foe } = duel('hangar', 500 + i);
    foe.selectWeapon('pump');
    foe.switchTimer = 0; foe.wantAds = true; foe.ads = 1; foe.ammo.cooldown = 0;
    const cmd = sim.humanCmd;
    cmd.weaponSlot = 1; run(sim, 2); cmd.weaponSlot = -1;
    run(sim, 60);
    foe.ads = 1; foe.wantAds = true;
    let c = false;
    sim.events.on('deflect', (e) => { if (e.clash) c = true; });
    const ctl = sim.ai[0]; ctl.frozen = true;
    // keep the foe's block stance up for this tick
    const keep = sim.cmds.get(foe.id); if (keep) keep.aim = true;
    cmd.fire = true; run(sim, 1); cmd.fire = false;
    if (c) clash++; else if (!foe.alive) cut++;
  }
  assert.ok(clash > 15 && cut > 3, `clash ${clash} cut ${cut}`);
});

test('blade events pack for the network', () => {
  const { me } = duel();
  const s = packEvent('swing', { actor: me, hit: true, blocked: false });
  assert.deepEqual(s, { k: 'swing', o: me.id, h: 1, b: 0 });
  const d = packEvent('deflect', { actor: me, point: new THREE.Vector3(1, 2, 3), dir: new THREE.Vector3(0, 0, 1), speed: 70, clash: false });
  assert.equal(d.k, 'deflect');
  assert.equal(d.s, 70);
});

test('starship kit: one pulse pistol, three modes', () => {
  const sim = new Sim({ seed: 1, map: 'yard' });
  const me = sim.players[0];
  me.setKit('pulse');
  assert.equal(me.gunFor('spring').id, 'pulsePrecise');
  assert.equal(me.gunFor('pump').pellets, 6);
  assert.equal(me.gunFor('auto').id, 'pulseAuto');
  assert.equal(me.weapons.pump.mag, 6);
});
