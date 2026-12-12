import { test, expect } from '@playwright/test';
import { openGame, state, api, wait } from './helpers.mjs';
import { MAP_IDS } from '../../src/world/Arena.js';

// Every map: it builds, renders within the draw-call budget, takes floor paint, and switching
// between them frees the previous map. The first visit uploads what stays cached on purpose (map
// textures, the wand / blaster / pulse first-person models), so a second round over all maps
// must not allocate anything new.
test('every map renders, takes floor paint, and switching back frees the old map', async ({ page }) => {
  // cold map switches recompile shaders on this GPU; a full 16-map round plus the retention round
  // takes ~8-9 min here, so the nominal 5 min budget is raised to 15 min for this desktop profile
  test.setTimeout(900_000);
  const errors = await openGame(page);
  await wait(800);
  const home = (await state(page)).map;
  // a free spot with floor in front: the first spawn of team 0, or a fixed spot (alien's first spawn
  // faces the camp crates 0.6 m ahead, so paint would land on a crate top instead of the floor)
  const spots = { drain: [0, 12, 0], playroom: [-14, 0, 0], yard: [0, 16, 0], alien: [0, 10, 0] };
  for (const id of [...MAP_IDS.filter((m) => m !== home), home]) {
    const t0 = Date.now();
    expect(await api(page, 'setMap', [id])).toBe(id);
    await api(page, 'setAI', [false]);
    const [x, z, yaw] = spots[id] || await page.evaluate(() => { const s = window.__game.game.sim.arena.spawns.find((p) => p.team === 0); return [s.pos.x, s.pos.z, s.yaw]; });
    await api(page, 'teleport', [0, x, z, yaw]);
    await api(page, 'setLook', [yaw, -0.65]);
    await wait(700);
    const s0 = await state(page);
    expect(s0.map).toBe(id);
    // The environment probe renders one cube face every frame at ultra and re-filters the cube map
    // (PMREM) whenever it wraps, which adds passes that are not this map's draw calls. Sample a few
    // frames and take the cheapest so the budget measures the map itself, not the probe's phase.
    const calls = await page.evaluate(() => new Promise((res) => {
      const out = [];
      const tick = () => {
        out.push(window.__game.game.renderer.info.render.calls);
        if (out.length < 8) requestAnimationFrame(tick); else res(Math.min(...out));
      };
      requestAnimationFrame(tick);
    }));
    expect(calls, `${id}: draw calls`).toBeGreaterThan(10);
    expect(calls, `${id}: draw calls`).toBeLessThan(200);
    await page.evaluate(() => { window.__game.game.input.noPointerLock = true; });
    await api(page, 'press', ['fire']);
    // Hold fire until the shot counter advances: on this GPU a cold map switch can spend most of a
    // fixed 900 ms window inside one frame, which would read a single shot and look like a map bug.
    await expect.poll(async () => (await state(page)).player.shots, { timeout: 10_000, message: `${id}: shots fired` }).toBeGreaterThan(3);
    await api(page, 'release', ['fire']);
    await wait(500);
    const s1 = await state(page);
    expect(s1.player.shots, `${id}: shots fired`).toBeGreaterThan(3);
    expect(s1.floorPaint, `${id}: paint on the floor`).toBeGreaterThan(0);
    if (process.env.MAPS_TIMING) console.log(`${id} checked in ${Date.now() - t0} ms`);
  }
  // Count geometries still referenced by the scene, not renderer.info.memory.geometries: every map
  // rebuild allocates fresh geometry objects, so the renderer's upload bookkeeping drifts with
  // frustum culling even when the old view was freed. Retained scene geometry is the leak signal.
  const mem = () => page.evaluate(() => {
    const g = window.__game.game;
    const geos = new Set();
    g.scene.traverse((o) => { if (o.geometry) geos.add(o.geometry.uuid); });
    return { geometries: geos.size, textures: g.renderer.info.memory.textures };
  });
  const m1 = await mem();
  for (const id of [...MAP_IDS.filter((m) => m !== home), home, home]) { await api(page, 'setMap', [id]); await wait(400); }
  const m2 = await mem();
  expect(m2.geometries, `geometries after a second round: ${JSON.stringify([m1, m2])}`).toBeLessThanOrEqual(m1.geometries + 10);
  expect(m2.textures, `textures after a second round: ${JSON.stringify([m1, m2])}`).toBeLessThanOrEqual(m1.textures);
  expect(errors).toEqual([]);
});

test('the start screen picks the map, remembers it, and ?map= overrides it', async ({ page }) => {
  // cold shaders + two map boots take ~2.8 min on this desktop GPU
  test.setTimeout(300_000);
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
