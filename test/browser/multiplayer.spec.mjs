// Two real browsers through the lobby: one hosts (gets a 4-digit code), the other joins with it.
// Both talk to the test server's WebSocket on the same port that serves the page.
import { test, expect } from '@playwright/test';
import { wait } from './helpers.mjs';

async function lobby(browser) {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/?seed=5');
  await page.waitForFunction(() => document.body.dataset.ready === '1' && window.__game?.api);
  return { ctx, page, errors };
}
const st = (page) => page.evaluate(() => window.__game.api.state());

for (const mode of ['coop', 'ffa']) {
  test(`${mode}: host gets a code, a friend joins with it and both see each other`, async ({ browser }) => {
    const A = await lobby(browser), B = await lobby(browser);
    await A.page.click(`[data-mode="${mode}"]`);
    await A.page.fill('[data-start="name"]', 'Alice');
    await A.page.click('[data-start="host"]');
    await A.page.waitForFunction(() => window.__game.api.state().net?.code);
    const code = (await st(A.page)).net.code;
    expect(code).toMatch(/^\d{4}$/);
    await expect(A.page.locator('[data-hud="room"]')).toContainText(code);

    await B.page.fill('[data-start="name"]', 'Bob');
    await B.page.fill('[data-start="code"]', code);
    await B.page.click('[data-start="join"]');
    await B.page.waitForFunction(() => window.__game.api.state().net?.code);
    const b = await st(B.page);
    expect(b.mode).toBe(mode);
    expect(b.net.host).toBe(false);

    // both rosters list both humans
    await A.page.waitForFunction(() => window.__game.api.state().players.filter((p) => p.human).length === 2);
    const a = await st(A.page);
    expect(a.players.filter((p) => p.human).map((p) => p.name).sort()).toEqual(['Alice', 'Bob']);
    if (mode === 'ffa') expect(a.players.filter((p) => !p.left).length).toBe(4);
    else expect(a.bots.length).toBeGreaterThan(0);

    // Alice walks; Bob sees her arrive where her own (predicted) view puts her
    const before = (await st(B.page)).players.find((p) => p.id === a.meId).pos;
    await A.page.evaluate(() => window.__game.api.press('forward'));
    await wait(900);
    await A.page.evaluate(() => window.__game.api.release('forward'));
    await wait(500);
    const local = (await st(A.page)).player.pos;
    const seen = (await st(B.page)).players.find((p) => p.id === a.meId).pos;
    const dist = (p, q) => Math.hypot(p[0] - q[0], p[2] - q[2]);
    expect(dist(local, before)).toBeGreaterThan(2);
    expect(dist(local, seen)).toBeLessThan(0.3);

    // wrong code is reported in the lobby
    const C = await lobby(browser);
    await C.page.fill('[data-start="code"]', code === '0000' ? '0001' : '0000');
    await C.page.click('[data-start="join"]');
    await expect(C.page.locator('[data-start="status"]')).toContainText('NO GAME WITH THAT CODE');

    // Bob leaves; Alice's game goes on with a bot in FFA
    await B.ctx.close();
    await A.page.waitForFunction(() => window.__game.api.state().players.filter((p) => p.human && !p.left).length === 1);
    expect([...A.errors, ...B.errors, ...C.errors]).toEqual([]);
    await A.ctx.close(); await C.ctx.close();
  });
}
