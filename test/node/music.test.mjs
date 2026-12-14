// Dynamic music director (core/DynamicMusic.js): the intensity follows what happens to the player.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MusicDirector, LEVELS, MUSIC_EVENTS, BOOST } from '../../src/core/DynamicMusic.js';

const DT = 1 / 60;
const run = (d, seconds, s = {}, each = null) => {
  for (let t = 0; t < seconds; t += DT) { each?.(t); d.update(DT, { alive: true, ...s }); }
  return d;
};
const level = (d) => LEVELS[d.level];

test('music: a quiet walk stays calm, enemies near and in view build tension', () => {
  const d = run(new MusicDirector(), 10);
  assert.equal(level(d), 'calm');
  assert.ok(d.intensity < 0.2, `calm intensity ${d.intensity}`);
  run(d, 3, { threat: 0.9 });
  assert.ok(d.level >= 1, `enemies close: ${level(d)}`);
  run(d, 3, { threat: 0.9, aimed: 0.8 });
  assert.ok(d.intensity > 0.45, `aimed at: ${d.intensity}`);
});

test('music: being shot at turns it up within a second, a fight peaks, then it settles slowly', () => {
  const d = run(new MusicDirector(), 5);
  // three balls fly past the head in half a second
  let k = 0;
  run(d, 0.8, {}, (t) => { if (t > k * 0.2 && k < 3) { d.event('nearMiss'); k++; } });
  assert.ok(d.level >= 2, `shot at: ${level(d)} (${d.intensity.toFixed(2)})`);
  assert.ok(d.danger > 0.5, `danger ${d.danger}`);
  // a firefight: own fire, misses, a hit taken
  let n = 0;
  run(d, 4, { threat: 0.7 }, (t) => { if (t > n * 0.15) { d.event('myShot'); if (n % 6 === 0) d.event('nearMiss', 0.8); n++; } if (Math.abs(t - 2) < DT / 2) d.event('hurt'); });
  assert.equal(level(d), 'peak');
  assert.ok(d.stingers.some((s) => s.name === 'hurt'));
  // the fight is over: two seconds later it still carries on, half a minute later it is calm
  run(d, 2);
  assert.ok(d.level >= 2, `just after: ${level(d)}`);
  run(d, 30);
  assert.equal(level(d), 'calm');
});

test('music: own fire alone does not reach combat; low health, the last one standing and the clock add to it', () => {
  const d = run(new MusicDirector(), 3);
  let n = 0;
  run(d, 6, {}, (t) => { if (t > n * 0.1) { d.event('myShot'); n++; } });
  assert.ok(d.level <= 1, `shooting at nothing: ${level(d)}`);
  const base = run(new MusicDirector(), 6, { threat: 0.3 }).intensity;
  assert.ok(run(new MusicDirector(), 6, { threat: 0.3, hpFrac: 0.2 }).intensity > base + 0.15, 'low health');
  assert.ok(run(new MusicDirector(), 6, { threat: 0.3, clutch: true }).intensity > base + 0.1, 'clutch');
  assert.ok(run(new MusicDirector(), 6, { threat: 0.3, roundLeft: 5 }).intensity > base + 0.08, 'clock');
  assert.ok(run(new MusicDirector(), 6, { threat: 0.3, hpFrac: 1 }).lowHp === 0);
});

test('music: moods (menu, downed, out, paused) and the round end', () => {
  const d = run(new MusicDirector(), 2, { menu: true });
  assert.equal(d.mood, 'menu'); assert.equal(level(d), 'calm');
  run(d, 1);
  d.event('hurt'); d.event('hurt');
  run(d, 1, { threat: 1 });
  d.event('down');
  run(d, 1, { alive: false, downed: true });
  assert.equal(d.mood, 'downed');
  d.event('revived');
  assert.equal(d.danger, 0);
  run(d, 0.5);
  assert.equal(d.mood, 'play');
  // paused: held where it is
  const i0 = d.intensity;
  run(d, 5, { paused: true });
  assert.equal(d.intensity, i0);
  assert.ok(d.paused);
  // a won round: two seconds of boost from where the music was, then it calms down fast
  d.event('roundWon');
  run(d, 1, { threat: 0.8 });
  assert.ok(d.tint > 0.9 && d.intensity > 0.5, `boost ${d.tint} ${d.intensity}`);
  run(d, 3, { threat: 0.8 });
  assert.equal(d.tint, 0);
  assert.equal(level(d), 'calm');
  const names = d.stingers.map((s) => s.name);
  for (const s of ['hurt', 'down', 'revived']) assert.ok(names.includes(s), `stinger ${s} in ${names}`);
  assert.ok(!names.some((s) => /won|lost|draw|match/i.test(s)), `no fixed round-end sound: ${names}`);
  d.event('roundStart');
  assert.ok(d.heat > 0.3 && d.outro === 0);
  for (const name of Object.keys(MUSIC_EVENTS)) d.event(name);   // all known, none throws
  d.event('nonsense');
  assert.equal(d.counts.nonsense, undefined);
});

test('music: a kill streak lifts the key until you go down; the clock ticks through the last ten seconds', () => {
  const d = run(new MusicDirector(), 1);
  d.event('kill');
  assert.equal(d.lift, 0);
  run(d, 3); d.event('kill');
  assert.equal(d.lift, 2);
  run(d, 3); d.event('kill');
  assert.equal(d.lift, 3);
  assert.equal(d.stingers.filter((s) => s.name === 'streak').length, 2);
  run(d, 20); d.event('kill');            // too late for the streak: the key stays up
  assert.equal(d.streak, 1); assert.equal(d.lift, 3);
  d.event('down');
  assert.equal(d.lift, 0);
  // the round clock runs out: one tick a second from 10, the last three louder
  const ticks = [];
  for (let left = 14; left > 0; left -= DT) {
    d.update(DT, { alive: true, roundLeft: left });
    ticks.push(...d.stingers.splice(0).filter((s) => s.name === 'tick'));
  }
  assert.equal(ticks.length, 10);
  assert.deepEqual(ticks.map((s) => s.k === 1), [false, false, false, false, false, false, false, true, true, true]);
});

test('music: the round end boosts the running music for two seconds, up after a win, down after a loss', () => {
  const fight = () => { const d = run(new MusicDirector(), 3); run(d, 3, { threat: 0.9 }, () => d.event('nearMiss', 0.05)); return d; };
  const won = fight(), lost = fight(), draw = fight();
  const i0 = won.intensity;
  won.event('roundWon'); lost.event('roundLost'); draw.event('draw');
  run(won, 0.06); run(lost, 0.06); run(draw, 0.06);
  assert.ok(won.tint > 0 && won.tint < 1, 'eases in');
  run(won, 0.6); run(lost, 0.6); run(draw, 0.6);
  assert.equal(won.tint, 1); assert.equal(lost.tint, -1); assert.equal(draw.tint, 0);
  assert.ok(won.intensity > i0, `a win lifts it: ${i0} -> ${won.intensity}`);
  assert.ok(lost.intensity < i0 - 0.2, `a loss lets it sink: ${i0} -> ${lost.intensity}`);
  run(won, BOOST - 0.75);
  assert.ok(won.tint > 0 && won.tint < 1, 'eases out');
  run(won, 0.2); run(lost, BOOST);
  assert.equal(won.tint, 0); assert.equal(lost.tint, 0);
  assert.ok(won.outro > 0, 'then the round settles');
  // the next round start clears a boost at once
  lost.event('matchLost'); lost.event('roundStart');
  assert.equal(lost.tint, 0);
});
