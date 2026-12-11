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
    expect(info.btns.map((b) => b.a).sort()).toEqual(['aim', 'climb', 'crouch', 'fire', 'grenade', 'jump', 'nextWeapon', 'reload', 'slide']);
    expect(info.touchAction).toBe('none');
    expect(info.viewport).toContain('user-scalable=no');
    expect(info.preset).toBe('high');   // phones start on High as well (Mobile preset selectable in options)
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

  test('sprint -> swipe the stick down -> slide while holding FIRE, then keep running', async ({ page }) => {
    await openGame(page);
    await api(page, 'setAI', [false]);
    await api(page, 'teleport', [0, 26, 18, 0]);     // long open lane towards -Z
    const cdp = await page.context().newCDPSession(page);
    const fire = await page.locator('.tc-fire').boundingBox();
    const F = { id: 1, x: fire.x + fire.width / 2, y: fire.y + fire.height / 2 };
    // left thumb: full forward push -> sprint
    await touch(cdp, 'touchStart', [{ id: 0, x: 150, y: 300 }]);
    for (let i = 1; i <= 5; i++) { await touch(cdp, 'touchMove', [{ id: 0, x: 150, y: 300 - 16 * i }]); await wait(16); }
    await wait(700);
    const s0 = await state(page);
    expect(s0.player.sprinting).toBe(true);
    const stickBefore = await page.locator('.tc-stick').boundingBox();
    // right thumb holds FIRE, left thumb swipes down quickly
    await touch(cdp, 'touchStart', [{ id: 0, x: 150, y: 220 }, F]);
    for (const y of [250, 290, 330]) { await touch(cdp, 'touchMove', [{ id: 0, x: 150, y }, F]); await wait(16); }
    await wait(120);
    const s1 = await state(page);
    expect(s1.player.sliding).toBe(true);
    await wait(500);
    const s2 = await state(page);
    expect(s2.player.shots).toBeGreaterThan(s1.player.shots);          // firing during the slide
    // the stick itself does not move (it used to walk down the screen with every slide)
    const stickAfter = await page.locator('.tc-stick').boundingBox();
    expect(Math.abs(stickAfter.y - stickBefore.y)).toBeLessThan(1);
    expect(Math.abs(stickAfter.x - stickBefore.x)).toBeLessThan(1);
    // left thumb stays where the swipe ended: the run continues forward out of the slide
    await touch(cdp, 'touchMove', [{ id: 0, x: 150, y: 331 }, F]);
    await wait(900);
    const s3 = await state(page);
    expect(s3.player.sliding).toBe(false);
    expect(s3.player.pos[2]).toBeLessThan(s2.player.pos[2] - 2);
    expect(s3.player.alive).toBe(true);
    // thumb back up: normal control again, and a second slide works the same way
    for (const y of [300, 260, 240]) { await touch(cdp, 'touchMove', [{ id: 0, x: 150, y }, F]); await wait(16); }
    await wait(300);
    for (const y of [270, 310, 340]) { await touch(cdp, 'touchMove', [{ id: 0, x: 150, y }, F]); await wait(16); }
    await wait(100);
    expect(await page.evaluate(() => window.__game.game.touchUI.slides)).toBe(2);
    const stickEnd = await page.locator('.tc-stick').boundingBox();
    expect(Math.abs(stickEnd.y - stickBefore.y)).toBeLessThan(1);
    await touch(cdp, 'touchEnd', []);
  });
});
