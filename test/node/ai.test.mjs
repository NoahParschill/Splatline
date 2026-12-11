import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Sim } from '../../src/core/Sim.js';
import { TICK_DT } from '../../src/core/Loop.js';
import { ballisticAim } from '../../src/ai/Skills.js';
import { GRAVITY } from '../../src/weapon/Guns.js';

const SEEDS = [11, 22, 33, 44, 55, 66];

test('perception: walls block sight, open lanes do not, FOV is respected', () => {
  const sim = new Sim({ seed: 1 });
  const [human, bot] = sim.players;
  const per = sim.ai[0].perception;
  // on opposite sides of the container fort in the middle (two container rows in between)
  bot.pos.set(0, 0, -6); bot.yaw = Math.PI; human.pos.set(0, 0, 6);
  assert.equal(!!per.canSee(human), false, 'the fort must block sight');
  // open lane on the right side
  bot.pos.set(26, 0, -5); bot.yaw = Math.PI; human.pos.set(26, 0, 9);
  assert.equal(!!per.canSee(human), true, 'clear lane in FOV must be visible');
  // same lane, bot looking away
  bot.yaw = 0;
  assert.equal(!!per.canSee(human), false, 'target behind the bot is outside its FOV');
});

test('AI never fires through walls (audit over 6 seeds x 3 min bot-vs-bot)', () => {
  let shots = 0, violations = 0, hits = 0;
  for (const seed of SEEDS) {
    const sim = new Sim({ seed, botVsBot: true });
    sim.run(180 * 60, TICK_DT);
    const r = sim.report();
    shots += r.auditShots; violations += r.auditViolations; hits += r.hits[0] + r.hits[1];
  }
  assert.ok(shots > 100, `bots should fight (shots=${shots})`);
  assert.equal(violations, 0, `${violations} of ${shots} bot shots had no line of sight`);
  assert.ok(hits > 0);
});

test('AI reaches cover, flanks, holds angles, repositions and switches weapons', () => {
  const agg = { flanks: 0, cover: 0, switches: 0, intents: new Set() };
  for (const seed of SEEDS) {
    const sim = new Sim({ seed, botVsBot: true });
    sim.run(180 * 60, TICK_DT);
    for (const b of sim.report().bots) {
      agg.flanks += b.flanks; agg.cover += b.coverReached; agg.switches += b.weaponSwitches;
      b.intents.forEach((i) => agg.intents.add(i));
    }
  }
  assert.ok(agg.cover > 0, 'bots must reach cover');
  assert.ok(agg.flanks > 0, 'bots must flank');
  assert.ok(agg.switches > 0, 'bots must switch weapon class tactically');
  for (const i of ['engage', 'takeCover', 'holdAngle', 'flank', 'reposition']) assert.ok(agg.intents.has(i), `intent ${i} never chosen`);
});

test('AI flanks a hidden enemy it cannot see and reaches the flank cover', () => {
  const sim = new Sim({ seed: 9 });
  const [human, bot] = sim.players;
  const ctrl = sim.ai[0];
  // human crouches behind the tall wall at (-6, 12) (wall spans z 11.6..12.4), never shoots
  human.pos.set(-6, 0, 13.2); human.prevPos.copy(human.pos);
  sim.humanCmd.crouch = true;
  // bot sits in front of the wall and has just lost sight of the human there
  bot.pos.set(-6, 0, 6.2); bot.prevPos.copy(bot.pos); bot.yaw = 0;
  ctrl.bb.lastKnownPos = human.pos.clone();
  ctrl.bb.lastSeenTime = 0; ctrl.bb.lostSightAt = 0; ctrl.bb.time = 0;
  let flankAt = -1, reached = false, sawAgain = false;
  for (let i = 0; i < 45 * 60; i++) {
    sim.step(TICK_DT);
    const evts = ctrl.bb.events;
    if (flankAt < 0 && evts.some((e) => e.type === 'flank')) flankAt = sim.time;
    if (flankAt >= 0 && evts.some((e) => e.type === 'coverReached' && e.intent === 'flank')) reached = true;
    if (ctrl.bb.targetVisible) sawAgain = true;
    if (reached && sawAgain) break;
  }
  assert.ok(flankAt > 0, 'bot should decide to flank after a stalemate');
  assert.ok(reached || sawAgain, 'flank should reach its cover or regain sight of the target');
});

test('ballistic aim compensates paintball drop', () => {
  const o = new THREE.Vector3(0, 1.6, 0), t = new THREE.Vector3(0, 1.2, -50);
  const sol = ballisticAim(o, t, 100);
  assert.ok(sol && sol.pitch > 0, 'must aim above the target at 50 m');
  // integrate the flight and check it lands within 5 cm
  const v = new THREE.Vector3(-Math.sin(sol.yaw) * Math.cos(sol.pitch), Math.sin(sol.pitch), -Math.cos(sol.yaw) * Math.cos(sol.pitch)).multiplyScalar(100);
  const p = o.clone().addScaledVector(v, sol.time); p.y -= 0.5 * GRAVITY * sol.time * sol.time;
  assert.ok(p.distanceTo(t) < 0.05, `miss ${p.distanceTo(t)}`);
});
