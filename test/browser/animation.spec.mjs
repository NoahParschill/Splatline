import { test, expect } from '@playwright/test';
import { openGame, api, wait } from './helpers.mjs';

const NAMES = ['idle', 'run', 'strafe', 'aimUp', 'aimDown', 'shoot', 'reload', 'hit', 'death'];

test('all named animations exist with bone motion, and the bot skeleton animates at runtime', async ({ page }) => {
  const errors = await openGame(page, '?seed=4');
  const rep = await api(page, 'animationReport');
  for (const n of NAMES) {
    expect(rep[n].exists, n).toBe(true);
    expect(rep[n].tracks, n).toBeGreaterThan(0);
    // static aim poses have no motion over time by design; they are checked against the rest pose in Node tests
    if (!['aimUp', 'aimDown'].includes(n)) expect(rep[n].motion, n).toBeGreaterThan(0.01);
  }
  // runtime: sample the bot's thigh/chest while it moves around
  const samples = [];
  for (let i = 0; i < 12; i++) {
    samples.push(await page.evaluate(() => {
      const b = window.__game.game.views[1].character.bones;
      return { thigh: b['thigh.L'].quaternion.toArray(), chest: b.chest.quaternion.toArray(), w: { ...window.__game.game.views[1].anim.w } };
    }));
    await wait(120);
  }
  const changed = samples.some((s, i) => i > 0 && s.thigh.some((v, k) => Math.abs(v - samples[i - 1].thigh[k]) > 1e-3));
  expect(changed).toBe(true);
  expect(errors).toEqual([]);
});
