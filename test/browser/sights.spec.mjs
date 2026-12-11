import { test, expect } from '@playwright/test';
import { openGame, api, wait } from './helpers.mjs';

const CASES = [
  { key: 'Digit1', weapon: 'spring', sight: 'acog', zoom: 1.25, magnification: 4 },
  { key: 'Digit2', weapon: 'pump', sight: 'iron', zoom: 1.1 },
  { key: 'Digit3', weapon: 'auto', sight: 'holo', zoom: 1.15 },
];

test.describe('weapon sights (aim down sights)', () => {
  for (const c of CASES) {
    test(`${c.weapon}: ${c.sight} reticle sits on the aim point`, async ({ page }) => {
      await openGame(page);
      await page.evaluate(() => { window.__game.game.input.noPointerLock = true; });
      await api(page, 'setAI', [false]);
      await api(page, 'teleport', [0, 0, 9, 0]);
      await api(page, 'setLook', [0, 0.02]);
      await page.click('canvas', { position: { x: 640, y: 360 }, button: 'middle' });
      await page.keyboard.press(c.key);
      await wait(700);
      await page.mouse.down({ button: 'right' });
      await page.waitForFunction(() => window.__game.api.state().player.ads > 0.999, null, { timeout: 10_000 });
      await wait(150);
      const a = await api(page, 'sightAlignment');
      await page.screenshot({ path: test.info().outputPath(`ads-${c.weapon}.png`) });
      await page.mouse.up({ button: 'right' });
      expect(a.sight).toBe(c.sight);
      expect(a.ads).toBeGreaterThan(0.99);
      // reticle centre within 1% of the screen centre
      expect(Math.abs(a.ndc[0])).toBeLessThan(0.01);
      expect(Math.abs(a.ndc[1])).toBeLessThan(0.01);
      // projectiles leave along the camera axis -> reticle centre == launch direction
      expect(Math.abs(a.launchVsCameraDeg)).toBeLessThan(0.05);
      expect(a.fov).toBeCloseTo(75 / c.zoom, 1);
      if (c.magnification) expect(a.scopeMagnification).toBe(c.magnification);
    });
  }
});
