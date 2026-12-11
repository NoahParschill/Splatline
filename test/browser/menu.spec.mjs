// The options menu during a match: switching mode, going back to the start screen to pick another
// map or game, and the online rules (only the host changes the match; a guest can leave and host).
import { test, expect } from '@playwright/test';
import { openGame, wait } from './helpers.mjs';

const st = (page) => page.evaluate(() => window.__game.api.state());

test('options: mode switch, main menu back to the start screen, another map, play again', async ({ page }) => {
  const errors = await openGame(page);
  await page.evaluate(() => { window.__game.game.input.noPointerLock = true; });
  await page.keyboard.press('Escape');
  await expect(page.locator('.options')).toBeVisible();
  await expect(page.locator('[data-opt="guest"]')).toBeHidden();
  await page.selectOption('[data-opt="mode"]', 'ffa');
  await page.waitForFunction(() => window.__game.api.state().mode === 'ffa');
  expect(await page.isDisabled('[data-opt="bots"]')).toBe(true);     // free for all always has four players
  await page.selectOption('[data-opt="mode"]', 'coop');
  await page.waitForFunction(() => window.__game.api.state().mode === 'coop');
  expect(await page.isDisabled('[data-opt="bots"]')).toBe(false);
  await page.selectOption('[data-opt="map"]', 'cove');
  await page.waitForFunction(() => window.__game.api.state().map === 'cove');

  await page.click('[data-opt="menu"]');
  await expect(page.locator('.start')).toBeVisible();
  await expect(page.locator('.options')).toBeHidden();
  expect(await page.evaluate(() => window.__game.game.paused)).toBe(true);
  expect(await page.evaluate(() => document.querySelector('.start [data-map="cove"]').classList.contains('on'))).toBe(true);
  expect(await page.evaluate(() => document.querySelector('.start [data-mode="coop"]').classList.contains('on'))).toBe(true);
  // every map card has its picture
  await page.waitForFunction(() => [...document.querySelectorAll('.start .maps img')].every((i) => i.complete && i.naturalWidth > 0));
  expect(await page.locator('.start .maps button').count()).toBeGreaterThanOrEqual(12);

  await page.click('[data-map="museum"]');
  await page.waitForFunction(() => window.__game.api.state().map === 'museum');
  await page.click('[data-start="go"]');
  await expect(page.locator('.start')).toHaveCount(0);
  expect(await page.evaluate(() => window.__game.game.paused)).toBe(false);
  // the menu comes back with Escape and the choice is remembered after a reload
  await page.reload();
  await page.waitForFunction(() => document.body.dataset.ready === '1' && window.__game?.api);
  expect((await st(page)).map).toBe('museum');
  expect(errors).toEqual([]);
});

async function lobby(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/?seed=5&map=yard');
  await page.waitForFunction(() => document.body.dataset.ready === '1' && window.__game?.api);
  await page.evaluate(() => { window.__game.game.input.noPointerLock = true; });
  return { ctx, page, errors };
}

test('online: only the host changes the match; a guest leaves through the main menu and hosts a new game', async ({ browser }) => {
  test.setTimeout(180_000);
  const A = await lobby(browser), B = await lobby(browser);
  await A.page.click('[data-start="host"]');
  await A.page.waitForFunction(() => window.__game.api.state().net?.code);
  const code = (await st(A.page)).net.code;
  await B.page.fill('[data-start="code"]', code);
  await B.page.click('[data-start="join"]');
  await B.page.waitForFunction(() => window.__game.api.state().net?.code);
  await A.page.waitForFunction(() => window.__game.api.state().players.filter((p) => p.human).length === 2);

  // the guest sees the match settings locked
  await B.page.evaluate(() => window.__game.game.openOptions());
  for (const k of ['mode', 'map', 'bots', 'difficulty']) expect(await B.page.isDisabled(`[data-opt="${k}"]`), k).toBe(true);
  await expect(B.page.locator('[data-opt="guest"]')).toBeVisible();
  await expect(B.page.locator('.net-box')).toContainText(code);

  // the host picks another map: the match restarts there for both
  await A.page.evaluate(() => window.__game.game.openOptions());
  expect(await A.page.isDisabled('[data-opt="map"]')).toBe(false);
  await A.page.selectOption('[data-opt="map"]', 'shrine');
  await A.page.waitForFunction(() => window.__game.api.state().map === 'shrine');
  await B.page.waitForFunction(() => window.__game.api.state().map === 'shrine');
  await B.page.waitForFunction(() => window.__game.api.state().net?.code);

  // the guest goes back to the main menu: out of the online game, the host plays on alone
  await B.page.click('[data-opt="menu"]');
  await expect(B.page.locator('.start')).toBeVisible();
  expect((await st(B.page)).net).toBeNull();
  await A.page.waitForFunction(() => window.__game.api.state().players.filter((p) => p.human).length === 1);

  // ... and hosts a game of its own from there
  await B.page.click('[data-start="host"]');
  await B.page.waitForFunction((c) => { const n = window.__game.api.state().net; return !!n?.code && n.code !== c; }, code);
  expect((await st(B.page)).net.host).toBe(true);
  await wait(300);
  expect(A.errors).toEqual([]);
  expect(B.errors).toEqual([]);
  await A.ctx.close(); await B.ctx.close();
});
