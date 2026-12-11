export async function openGame(page, query = '?seed=7') {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`/${query}`);
  await page.waitForFunction(() => document.body.dataset.ready === '1' && window.__game?.api);
  return errors;
}

export const state = (page) => page.evaluate(() => window.__game.api.state());
export const api = (page, fn, arg) => page.evaluate(([f, a]) => window.__game.api[f](...(a ?? [])), [fn, arg]);
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
