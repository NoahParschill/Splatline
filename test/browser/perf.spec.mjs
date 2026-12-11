import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { openGame, api, wait } from './helpers.mjs';

// Measures the real frame times of this machine and reports the 144 Hz budget analysis.
// The test asserts that the analysis is computed from measured numbers and is internally consistent —
// it does NOT pretend 144 FPS is reached if it is not.
test('144 Hz frame budget analysis (measured)', async ({ page, browserName }, info) => {
  test.skip(info.project.name !== 'perf-uncapped', 'perf runs only in the uncapped project');
  await openGame(page, '?seed=21');
  // bot keeps running (animation, AI, paint) but must not eliminate the camera player mid-measurement
  await page.evaluate(() => { const g = window.__game; g.sim.events.on('roundStart', () => {}); g.sim.ai[0].perception.cfg.range = 0; });
  const gpu = await page.evaluate(() => {
    const gl = window.__game.game.renderer.getContext();
    const e = gl.getExtension('WEBGL_debug_renderer_info');
    return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown';
  });
  const results = { machine: { gpu, viewport: '1920x1080', browser: browserName, note: 'headless Chromium, vsync and frame-rate limit disabled' }, presets: {} };
  for (const preset of ['ultra', 'high', 'low']) {
    await api(page, 'setQuality', [preset]);
    await api(page, 'teleport', [0, 0, 16, 0]);
    await wait(1500);
    const b = await page.evaluate(() => window.__game.api.budget(4));
    results.presets[preset] = b;
    expect(b.budgetMs).toBeCloseTo(6.944, 2);
    expect(b.meets).toBe(b.p95 <= b.budgetMs * 1.05);
    expect(b.drawCalls).toBeGreaterThan(0);
    expect(b.drawCalls).toBeLessThan(200);
  }
  // ADS with the 4x scope renders the scene twice: measure that too
  await api(page, 'setQuality', ['high']);
  await page.evaluate(() => { window.__game.game.input.noPointerLock = true; });
  await page.evaluate(() => window.__game.api.tap('slot0'));
  await page.waitForFunction(() => window.__game.api.state().player.weapon === 'spring');
  await wait(600);
  await page.evaluate(() => window.__game.api.press('aim'));
  await page.waitForFunction(() => window.__game.api.state().player.ads > 0.99, null, { timeout: 10_000 });
  results.presets['high+4xScope'] = await page.evaluate(() => window.__game.api.budget(3));
  // the scope renders the scene a second time -> clearly more draw calls than without it
  expect(results.presets['high+4xScope'].drawCalls).toBeGreaterThan(results.presets.high.drawCalls + 10);
  await page.evaluate(() => window.__game.api.release('aim'));

  fs.mkdirSync('test-results', { recursive: true });
  fs.writeFileSync('test-results/perf-report.json', JSON.stringify(results, null, 2));
  console.log('\n=== 144 Hz budget (measured on this machine) ===');
  console.log(`GPU: ${gpu}`);
  for (const [k, v] of Object.entries(results.presets)) {
    console.log(`${k.padEnd(14)} fps ${String(v.fps).padStart(6)} | avg ${v.avgMs} ms | p95 ${v.p95} ms | cpu p95 ${v.cpuP95} ms | draws ${v.drawCalls} | tris ${v.triangles} | ${v.verdict}`);
  }
  info.attachments.push({ name: 'perf-report.json', contentType: 'application/json', body: Buffer.from(JSON.stringify(results, null, 2)) });
});
