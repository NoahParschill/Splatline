import { test, expect } from '@playwright/test';
import { openGame, state, api, wait } from './helpers.mjs';

// Multi-touch through the Chrome DevTools protocol (real touch events, several fingers at once).
async function touch(cdp, type, points) {
  await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p) => ({ x: p.x, y: p.y, id: p.id, radiusX: 4, radiusY: 4, force: 1 })) });
}

test.describe('mobile touch controls', () => {
  test('touch UI is shown with large buttons, page does not scroll or zoom', async ({ page }) => {
    await openGame(page);
    const info = await page.evaluate(() => {
      const ui = document.querySelector('.touch-ui');
      const btns = [...document.querySelectorAll('.tc-btn')].map((b) => { const r = b.getBoundingClientRect(); return { a: b.dataset.act, w: r.width, h: r.height }; });
      return {
        visible: getComputedStyle(ui).display !== 'none', btns,
        touchAction: getComputedStyle(document.body).touchAction,
        viewport: document.querySelector('meta[name=viewport]').content,
        preset: window.__game.game.quality.preset,
      };
    });
    expect(info.visible).toBe(true);
    for (const b of info.btns) { expect(b.w).toBeGreaterThanOrEqual(48); expect(b.h).toBeGreaterThanOrEqual(48); }
    expect(info.btns.map((b) => b.a).sort()).toEqual(['aim', 'crouch', 'fire', 'jump', 'nextWeapon', 'reload']);
    expect(info.touchAction).toBe('none');
    expect(info.viewport).toContain('user-scalable=no');
    expect(info.preset).toBe('mobile');
  });

  test('joystick move + fire-button look-drag + firing work simultaneously', async ({ page }) => {
    await openGame(page);
    await api(page, 'setAI', [false]);
    await api(page, 'teleport', [0, 26, 10, 0]);
    await page.evaluate(() => window.__game.api.release('fire'));
    const cdp = await page.context().newCDPSession(page);
    const fire = await page.locator('.tc-fire').boundingBox();
    const fx = fire.x + fire.width / 2, fy = fire.y + fire.height / 2;
    const s0 = await state(page);

    // finger 0: joystick on the left; finger 1: press the fire button
    await touch(cdp, 'touchStart', [{ id: 0, x: 150, y: 300 }]);
    await touch(cdp, 'touchStart', [{ id: 0, x: 150, y: 300 }, { id: 1, x: fx, y: fy }]);
    // push stick forward and drag the fire finger to the left, outside the button
    for (let i = 1; i <= 10; i++) {
      await touch(cdp, 'touchMove', [{ id: 0, x: 150, y: 300 - 6 * i }, { id: 1, x: fx - 14 * i, y: fy - 2 * i }]);
      await wait(50);
    }
    await wait(300);
    const s1 = await state(page);
    const stillFiring = await page.evaluate(() => window.__game.game.input.isHeld('fire'));
    // lift both fingers
    await touch(cdp, 'touchEnd', []);
    await wait(300);
    const s2 = await state(page);
    await wait(300);
    const s3 = await state(page);

    expect(s1.player.pos[2]).toBeLessThan(s0.player.pos[2] - 1.0);       // moved forward with the stick
    expect(s1.player.yaw).toBeGreaterThan(s0.player.yaw + 0.3);            // fire finger dragged left = look left
    expect(s1.player.shots).toBeGreaterThan(s0.player.shots + 2);          // auto marker kept firing during the drag
    expect(stillFiring).toBe(true);                                        // finger left the button bounds, still firing
    expect(s3.player.shots).toBe(s2.player.shots);                         // releasing the finger stops firing
  });

  test('right-half drag looks around, aim and reload buttons work', async ({ page }) => {
    await openGame(page);
    await api(page, 'setAI', [false]);
    await api(page, 'teleport', [0, 26, 10, 0]);
    const cdp = await page.context().newCDPSession(page);
    const s0 = await state(page);
    await touch(cdp, 'touchStart', [{ id: 3, x: 560, y: 120 }]);
    for (let i = 1; i <= 6; i++) { await touch(cdp, 'touchMove', [{ id: 3, x: 560 + 15 * i, y: 120 + 5 * i }]); await wait(30); }
    await touch(cdp, 'touchEnd', []);
    await wait(100);
    const s1 = await state(page);
    expect(s1.player.yaw).toBeLessThan(s0.player.yaw - 0.2);               // drag right = look right
    expect(s1.player.pitch).toBeLessThan(s0.player.pitch - 0.05);          // drag down = look down
    await page.locator('.tc-aim').tap();
    await wait(500);
    expect((await state(page)).player.ads).toBeGreaterThan(0.95);
    await page.locator('.tc-aim').tap();
    await page.locator('.tc-fire').tap();
    await wait(200);
    await page.locator('.tc-reload').tap();
    await wait(100);
    expect((await state(page)).player.reloading).toBe(true);
  });
});
