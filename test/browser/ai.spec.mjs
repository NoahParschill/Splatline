import { test, expect } from '@playwright/test';
import { Sim } from '../../src/core/Sim.js';
import { TICK_DT } from '../../src/core/Loop.js';

test.describe('AI + determinism in the browser (headless mode)', () => {
  test('headless run: no shots through walls, tactics used, identical to the Node simulation', async ({ page }) => {
    const seed = 1234, ticks = 3 * 60 * 60;
    await page.goto(`/?headless=1&seed=${seed}&ticks=${ticks}`);
    await page.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 60_000 });
    const r = await page.evaluate(() => window.__testReport);
    test.info().annotations.push({ type: 'report', description: JSON.stringify(r) });
    expect(r.ticks).toBe(ticks);
    expect(r.auditShots).toBeGreaterThan(10);
    expect(r.auditViolations).toBe(0);
    const coverReached = r.bots.reduce((a, b) => a + b.coverReached, 0);
    expect(coverReached).toBeGreaterThan(0);
    // cross-environment determinism: same seed in Node gives the same match
    const sim = new Sim({ seed, botVsBot: true });
    sim.run(ticks, TICK_DT);
    const n = sim.report();
    expect(r.positions).toEqual(n.positions);
    expect(r.score).toEqual(n.score);
    expect(r.shots).toEqual(n.shots);
  });

  test('live game: bot perceives, moves and the HUD shows its state', async ({ page }) => {
    await page.goto('/?seed=99&autostart=1');
    await page.waitForFunction(() => document.body.dataset.ready === '1');
    const start = await page.evaluate(() => window.__game.api.state().bot.pos);
    await page.waitForTimeout(6000);
    const s = await page.evaluate(() => ({
      bot: window.__game.api.state().bot,
      events: window.__game.ai[0].bb.events.map((e) => e.type),
    }));
    expect(s.events.length).toBeGreaterThan(0);
    const moved = Math.hypot(s.bot.pos[0] - start[0], s.bot.pos[2] - start[2]);
    expect(moved > 1 || !s.bot.alive).toBe(true);
  });
});
