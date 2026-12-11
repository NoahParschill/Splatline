import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeBudget, budgetMs } from '../../src/perf/FrameBudget.js';
import { Sim } from '../../src/core/Sim.js';
import { TICK_DT } from '../../src/core/Loop.js';

test('144 Hz budget is 6.94 ms and the verdict follows the measured numbers', () => {
  assert.ok(Math.abs(budgetMs(144) - 6.944) < 0.001);
  const ok = analyzeBudget({ fps: 150, avgMs: 6.6, p50: 6.5, p95: 6.9, p99: 7.2, cpuAvg: 2, cpuP95: 3, drawCalls: 40, triangles: 9000, n: 300 });
  assert.equal(ok.meets, true);
  const bad = analyzeBudget({ fps: 90, avgMs: 11, p50: 11, p95: 13, p99: 16, cpuAvg: 5, cpuP95: 8, drawCalls: 40, triangles: 9000, n: 300 });
  assert.equal(bad.meets, false);
  assert.match(bad.verdict, /misses 144 Hz/);
  const capped = analyzeBudget({ fps: 60, avgMs: 16.7, p50: 16.7, p95: 16.9, p99: 17, cpuAvg: 2, cpuP95: 3, drawCalls: 40, triangles: 9000, n: 300 }, { displayHz: 60 });
  assert.equal(capped.meets, false);
  assert.match(capped.verdict, /vsync-capped/);
});

test('simulation cost per tick leaves room inside the 144 Hz frame budget', () => {
  const sim = new Sim({ seed: 3, botVsBot: true });
  sim.run(600, TICK_DT); // warm-up
  const t0 = performance.now();
  sim.run(3600, TICK_DT);
  const msPerTick = (performance.now() - t0) / 3600;
  // at 144 FPS with 60 Hz ticks there are at most 1-2 ticks per frame
  console.log(`sim cost: ${msPerTick.toFixed(4)} ms/tick (budget 6.94 ms/frame)`);
  assert.ok(msPerTick < 1.0, `sim too slow: ${msPerTick} ms/tick`);
});
