import { test, expect } from '@playwright/test';
import { openGame, state, api, wait } from './helpers.mjs';

test.describe('desktop controls (keyboard + mouse)', () => {
  test.beforeEach(async ({ page }) => {
    const errors = await openGame(page);
    test.info().annotations.push({ type: 'errors', description: errors.join(' | ') });
    await page.evaluate(() => { window.__game.game.input.noPointerLock = true; });
    await api(page, 'setAI', [false]);
    await api(page, 'teleport', [0, 26, 10, 0]); // open lane, looking toward -Z
    await page.mouse.move(640, 360);
    await page.click('canvas', { position: { x: 640, y: 360 }, button: 'middle' });
    await wait(200);
  });

  test('WASD moves the player relative to the view direction', async ({ page }) => {
    const s0 = await state(page);
    await page.keyboard.down('KeyW'); await wait(600); await page.keyboard.up('KeyW');
    const s1 = await state(page);
    expect(s1.player.pos[2]).toBeLessThan(s0.player.pos[2] - 1.5);          // forward = -Z at yaw 0
    expect(Math.abs(s1.player.pos[0] - s0.player.pos[0])).toBeLessThan(0.2);
    await page.keyboard.down('KeyA'); await wait(400); await page.keyboard.up('KeyA');
    const s2 = await state(page);
    expect(s2.player.pos[0]).toBeLessThan(s1.player.pos[0] - 0.8);           // left = -X
  });

  test('mouse look turns the camera, crouch and jump work', async ({ page }) => {
    const s0 = await state(page);
    await page.mouse.move(540, 360, { steps: 5 });
    await wait(100);
    const s1 = await state(page);
    expect(s1.player.yaw).toBeGreaterThan(s0.player.yaw + 0.05);            // moving mouse left turns left
    await page.keyboard.down('KeyC'); await wait(400);
    expect((await state(page)).player.crouch).toBeGreaterThan(0.9);
    await page.keyboard.up('KeyC'); await wait(400);
    await page.keyboard.press('Space'); await wait(120);
    expect((await state(page)).player.pos[1]).toBeGreaterThan(0.05);
  });

  test('a single absurd mouse jump does not spin the view', async ({ page }) => {
    const s0 = await state(page);
    // 20 small moves to the left, one jump of 1400 px to the right, 20 small moves to the left
    await page.evaluate(async () => {
      const move = (x) => window.dispatchEvent(new MouseEvent('mousemove', { movementX: x, movementY: 0 }));
      const frame = () => new Promise((r) => requestAnimationFrame(r));
      for (let k = 0; k < 20; k++) { move(-10); await frame(); }
      move(1400); await frame();
      for (let k = 0; k < 20; k++) { move(-10); await frame(); }
    });
    await wait(150);
    const s1 = await state(page);
    const turned = s1.player.yaw - s0.player.yaw, sens = s1.settings.mouse ?? 0.0022;
    expect(s1.lookSpikes).toBe(1);
    expect(Math.abs(turned - 400 * sens)).toBeLessThan(0.1 * 400 * sens);      // only the small moves, to the left
  });

  test('fire, magazine count, reload and weapon switching', async ({ page }) => {
    await page.keyboard.press('Digit3');
    await wait(600);
    const s0 = await state(page);
    expect(s0.player.weapon).toBe('auto');
    await page.mouse.down({ button: 'left' }); await wait(500); await page.mouse.up({ button: 'left' });
    const s1 = await state(page);
    expect(s1.player.shots).toBeGreaterThan(3);
    expect(s1.player.mag).toBe(s0.player.mag - (s1.player.shots - s0.player.shots));
    await page.keyboard.press('KeyR'); await wait(100);
    expect((await state(page)).player.reloading).toBe(true);
    await page.keyboard.press('Digit1'); await wait(100);
    expect((await state(page)).player.weapon).toBe('spring');
    await page.keyboard.press('Digit2'); await wait(100);
    expect((await state(page)).player.weapon).toBe('pump');
    await page.keyboard.press('KeyX'); await wait(100);
    expect((await state(page)).player.weapon).toBe('auto');
  });

  test('right mouse button aims down sights', async ({ page }) => {
    await page.mouse.down({ button: 'right' }); await wait(500);
    const s = await state(page);
    expect(s.player.ads).toBeGreaterThan(0.95);
    expect(s.fov).toBeLessThan(75);
    await page.mouse.up({ button: 'right' }); await wait(400);
    expect((await state(page)).player.ads).toBeLessThan(0.05);
  });
});
