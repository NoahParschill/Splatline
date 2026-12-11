// Opens the game past the start screen. By default the 5 s spawn shields are dropped so tests can
// hit and be hit immediately (pass { shields: true } to keep them).
export async function openGame(page, query = '?seed=7', { shields = false } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`/${query}`);
  await page.waitForFunction(() => document.body.dataset.ready === '1' && window.__game?.api);
  await page.evaluate((keep) => {
    window.__game.api.enter();
    if (!keep) for (let i = 0; i < window.__game.players.length; i++) window.__game.api.setShield(i, 0);
  }, shields);
  return errors;
}

export const state = (page) => page.evaluate(() => window.__game.api.state());
export const api = (page, fn, arg) => page.evaluate(([f, a]) => window.__game.api[f](...(a ?? [])), [fn, arg]);
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
