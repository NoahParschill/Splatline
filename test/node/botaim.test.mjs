// Bots aim like people, not like an aimbot: a dodging player is hit clearly less often per shot
// than with the old aimbot-style aim, dodging pays off, and bots still fight (they do hit a
// standing player regularly). 10 runs x 60 s per case, so a few hundred shots are counted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { botAim } from '../bench/botaim.mjs';

const SECONDS = 60, SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const sum = (strafe) => {
  let shots = 0, hits = 0;
  for (const seed of SEEDS) {
    const r = botAim({ difficulty: 'normal', seconds: SECONDS, seed, strafe });
    shots += r.shots; hits += r.hits;
  }
  return { perShot: hits / Math.max(1, shots), perMin: hits / (SEEDS.length * SECONDS / 60), shots };
};

test('normal bots: dodging beats them, standing still does not', () => {
  const stand = sum(false), dodge = sum(true);
  // measured on this map: old aimbot-style aim 39 % per shot on a dodging player, human-like aim ~29 %
  assert.ok(dodge.shots > 150, `enough shots to judge (${dodge.shots})`);
  assert.ok(dodge.perShot < 0.34, `dodging player hit by ${(dodge.perShot * 100).toFixed(0)} % of shots`);
  assert.ok(stand.perMin > 10, `bots still hit a standing player (${stand.perMin.toFixed(1)}/min)`);
  assert.ok(dodge.perMin < stand.perMin * 0.75, `dodging helps: ${dodge.perMin.toFixed(1)} vs ${stand.perMin.toFixed(1)} hits/min`);
});
