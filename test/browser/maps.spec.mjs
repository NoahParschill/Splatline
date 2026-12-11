import { test, expect } from '@playwright/test';
import { openGame, state, api, wait } from './helpers.mjs';

// The three maps: each one builds, renders within the draw-call budget, takes floor paint, and
// switching between them frees the previous map (no geometry left behind).
test('every map renders, takes floor paint, and switching back frees the old map', async ({ page }) => {
  const errors = await openGame(page);
  await wait(800);
  const mem0 = await page.evaluate(() => window.__game.game.renderer.info.memory.geometries);
  const spots = { drain: [0, 12, 0], playroom: [-14, 0, 0], yard: [0, 16, 0] };
  for (const id of ['drain', 'playroom', 'yard']) {
    expect(await api(page, 'setMap', [id])).toBe(id);
    await api(page, 'setAI', [false]);
    const [x, z, yaw] = spots[id];
    await api(page, 'teleport', [0, x, z, yaw]);
    await api(page, 'setLook', [yaw, -0.65]);
    await wait(700);
    const s0 = await state(page);
    expect(s0.map).toBe(id);
    const calls = await page.evaluate(() => window.__game.game.renderer.info.render.calls);
    expect(calls).toBeGreaterThan(10);
    expect(calls).toBeLessThan(200);
    await page.evaluate(() => { window.__game.game.input.noPointerLock = true; });
    await api(page, 'press', ['fire']);
    await wait(900);
    await api(page, 'release', ['fire']);
    await wait(500);
    const s1 = await state(page);
    expect(s1.player.shots, `${id}: shots fired`).toBeGreaterThan(3);
    expect(s1.floorPaint, `${id}: paint on the floor`).toBeGreaterThan(0);
  }
  const mem1 = await page.evaluate(() => window.__game.game.renderer.info.memory.geometries);
  expect(mem1).toBeLessThanOrEqual(mem0 + 10);
  expect(errors).toEqual([]);
});

test('the start screen picks the map, remembers it, and ?map= overrides it', async ({ page }) => {
  await page.goto('/?seed=7');
  await page.waitForFunction(() => document.body.dataset.ready === '1' && window.__game?.api);
  await page.click('[data-map="drain"]');
  await page.waitForFunction(() => window.__game.api.state().map === 'drain');
  expect(await page.evaluate(() => document.querySelector('[data-map="drain"]').classList.contains('on'))).toBe(true);
  await page.reload();
  await page.waitForFunction(() => document.body.dataset.ready === '1' && window.__game?.api);
  expect((await state(page)).map).toBe('drain');
  await page.goto('/?seed=7&map=playroom');
  await page.waitForFunction(() => document.body.dataset.ready === '1' && window.__game?.api);
  expect((await state(page)).map).toBe('playroom');
  await page.click('[data-map="yard"]');
  await page.waitForFunction(() => window.__game.api.state().map === 'yard');
});
