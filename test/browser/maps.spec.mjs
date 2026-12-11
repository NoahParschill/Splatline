import { test, expect } from '@playwright/test';
import { openGame, state, api, wait } from './helpers.mjs';
import { MAP_IDS } from '../../src/world/Arena.js';

// Every map: it builds, renders within the draw-call budget, takes floor paint, and switching
// between them frees the previous map. The first visit uploads what stays cached on purpose (map
// textures, the wand / blaster / pulse first-person models), so a second round over all maps
// must not allocate anything new.
test('every map renders, takes floor paint, and switching back frees the old map', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = await openGame(page);
  await wait(800);
  const home = (await state(page)).map;
  // a free spot with floor in front: the first spawn of team 0, or a fixed spot
  const spots = { drain: [0, 12, 0], playroom: [-14, 0, 0], yard: [0, 16, 0] };
  for (const id of [...MAP_IDS.filter((m) => m !== home), home]) {
    expect(await api(page, 'setMap', [id])).toBe(id);
    await api(page, 'setAI', [false]);
    const [x, z, yaw] = spots[id] || await page.evaluate(() => { const s = window.__game.game.sim.arena.spawns.find((p) => p.team === 0); return [s.pos.x, s.pos.z, s.yaw]; });
    await api(page, 'teleport', [0, x, z, yaw]);
    await api(page, 'setLook', [yaw, -0.65]);
    await wait(700);
    const s0 = await state(page);
    expect(s0.map).toBe(id);
    const calls = await page.evaluate(() => window.__game.game.renderer.info.render.calls);
    expect(calls, `${id}: draw calls`).toBeGreaterThan(10);
    expect(calls, `${id}: draw calls`).toBeLessThan(200);
    await page.evaluate(() => { window.__game.game.input.noPointerLock = true; });
    await api(page, 'press', ['fire']);
    await wait(900);
    await api(page, 'release', ['fire']);
    await wait(500);
    const s1 = await state(page);
    expect(s1.player.shots, `${id}: shots fired`).toBeGreaterThan(3);
    expect(s1.floorPaint, `${id}: paint on the floor`).toBeGreaterThan(0);
  }
  const mem = () => page.evaluate(() => { const m = window.__game.game.renderer.info.memory; return { geometries: m.geometries, textures: m.textures }; });
  const m1 = await mem();
  for (const id of [...MAP_IDS.filter((m) => m !== home), home, home]) { await api(page, 'setMap', [id]); await wait(400); }
  const m2 = await mem();
  expect(m2.geometries, `geometries after a second round: ${JSON.stringify([m1, m2])}`).toBeLessThanOrEqual(m1.geometries + 10);
  expect(m2.textures, `textures after a second round: ${JSON.stringify([m1, m2])}`).toBeLessThanOrEqual(m1.textures);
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
