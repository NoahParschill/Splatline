// Weapon light / head lamp / laser: commands carry them, the server's snapshot carries them,
// bots switch their lamps on on dark maps and never use a laser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim, emptyCmd } from '../../src/core/Sim.js';
import { TICK_DT } from '../../src/core/Loop.js';
import { packCmd, applyCmd, snapshotOf, P } from '../../src/net/Protocol.js';
import { isDarkMap } from '../../src/world/Arena.js';

test('lamps and laser travel in commands and snapshots', () => {
  const c = { ...emptyCmd(), flash: true, laser: true };
  const t = emptyCmd(); applyCmd(t, packCmd(c));
  assert.ok(t.flash && t.laser && !t.head);
  const sim = new Sim({ seed: 1, bots: 1 });
  for (const a of sim.ai) a.frozen = true;
  Object.assign(sim.humanCmd, { flash: true, head: true, laser: true });
  for (let i = 0; i < 5; i++) sim.step(TICK_DT);
  const me = sim.players[0];
  assert.ok(me.flashOn && me.headOn && me.laserOn);
  const row = snapshotOf(sim).p.find((r) => r[P.id] === 0);
  assert.equal(row[P.flags] & (64 | 128 | 256), 64 | 128 | 256);
});

test('bots use lamps on dark maps, never the laser', () => {
  for (const map of ['forest', 'frost']) {
    const sim = new Sim({ seed: 2, bots: 4, map });
    for (let i = 0; i < 120; i++) sim.step(TICK_DT);
    const bots = sim.players.filter((p) => !p.human);
    assert.equal(bots.some((b) => b.flashOn), isDarkMap(map), map);
    assert.ok(bots.every((b) => !b.laserOn));
  }
});
