import { test, expect } from '@playwright/test';
import { openGame, state, api, wait } from './helpers.mjs';

test.describe('presentation and match flow', () => {
  test('start screen gates the match; options persist in localStorage across reloads', async ({ page }) => {
    await page.goto('/?seed=7');
    await page.waitForFunction(() => document.body.dataset.ready === '1');
    await expect(page.locator('.start')).toBeVisible();
    const t0 = await page.evaluate(() => window.__game.api.state().time);
    await wait(400);
    expect((await page.evaluate(() => window.__game.api.state().time))).toBe(t0);   // paused behind the start screen
    await page.selectOption('[data-start="bots"]', '3');
    await page.evaluate(() => { window.__game.game.input.noPointerLock = true; });
    await page.click('[data-start="go"]');
    await expect(page.locator('.start')).toHaveCount(0);
    expect((await state(page)).bots.length).toBe(3);

    await page.evaluate(() => window.__game.game.openOptions());
    await page.selectOption('[data-opt="difficulty"]', 'hard');
    await page.locator('[data-opt="volume"]').fill('0.3');
    await page.locator('[data-opt="mute"]').check();
    await page.reload();
    await page.waitForFunction(() => document.body.dataset.ready === '1');
    const s = (await state(page)).settings;
    expect(s.bots).toBe(3);
    expect(s.difficulty).toBe('hard');
    expect(s.volume).toBeCloseTo(0.3);
    expect(s.muted).toBe(true);
    expect((await state(page)).bots.length).toBe(3);
    expect(await page.locator('[data-start="bots"]').inputValue()).toBe('3');
  });

  test('shots make tracers, splat sounds and yard paint that survives the next round', async ({ page }) => {
    const errors = await openGame(page);
    await api(page, 'setAI', [false]);
    await api(page, 'teleport', [0, 26, 10, 0]);
    await api(page, 'teleport', [1, -26, -18, 0]);
    await api(page, 'press', ['fire']);
    await wait(1200);
    await api(page, 'release', ['fire']);
    await wait(800);
    const s = await state(page);
    expect(s.player.shots).toBeGreaterThan(5);
    expect(s.tracers.fadingCreated + s.tracers.coresDrawn).toBeGreaterThan(0);
    expect(s.audio.shot_auto).toBeGreaterThan(5);
    expect(s.audio.splat).toBeGreaterThan(0);
    expect(s.paintMarks).toBeGreaterThan(3);
    // end the round: the yard keeps its paint
    const marks = s.paintMarks;
    await page.evaluate(() => { const g = window.__game; g.sim.eliminate(g.players[1], g.players[0], 'body', g.players[1].eye(), g.players[1].pos.clone()); });
    await page.waitForFunction((r) => window.__game.api.state().time > r, s.time + 3.6);
    const s2 = await state(page);
    expect(s2.rounds[0]).toBe(1);
    expect(s2.paintMarks).toBeGreaterThanOrEqual(marks);
    expect(s2.audio.round).toBeGreaterThanOrEqual(1);
    expect(errors).toEqual([]);
  });

  test('spawn shield shows in the HUD; grenade key throws a paint grenade', async ({ page }) => {
    await openGame(page, '?seed=7', { shields: true });
    await api(page, 'setAI', [false]);
    expect((await state(page)).player.shielded).toBe(true);
    await expect(page.locator('[data-hud="shield"]')).toBeVisible();
    await api(page, 'teleport', [0, 26, 14, 0]);
    await api(page, 'tap', ['grenade']);
    await wait(2600);
    const s = await state(page);
    expect(s.player.grenades).toBe(1);
    expect(s.audio.grenadeThrow).toBe(1);
    expect(s.audio.grenadeBurst).toBe(1);
    expect(s.player.shielded).toBe(false);   // throwing ends the shield
    await expect(page.locator('[data-hud="nades"]')).toHaveText('1');
  });

  test('sprint + crouch slides; climb prompt appears at a low ledge', async ({ page }) => {
    await openGame(page);
    await api(page, 'setAI', [false]);
    await api(page, 'teleport', [0, 26, 15, 0]);
    await api(page, 'press', ['forward']);
    await api(page, 'press', ['sprint']);
    await wait(700);
    expect((await state(page)).player.sprinting).toBe(true);
    await api(page, 'press', ['crouch']);
    await wait(120);
    expect((await state(page)).player.sliding).toBe(true);
    for (const a of ['forward', 'sprint', 'crouch']) await api(page, 'release', [a]);
    await wait(900);
    await api(page, 'teleport', [0, 4.8, 7.4, 0]);   // in front of the fort's climbing crate (1.2 m)
    await api(page, 'press', ['forward']);
    await wait(400);
    await expect(page.locator('[data-hud="prompt"]')).toContainText(/CLIMB|VAULT/);
    await api(page, 'tap', ['jump']);
    await wait(60);
    await api(page, 'release', ['forward']);   // keep standing on the crate (it is only 1.2 m deep)
    await wait(900);
    const s = await state(page);
    expect(s.player.pos[1]).toBeGreaterThan(0.9);
  });
});

test('enemy paint flying past shows a direction arc pointing at the shooter', async ({ page }) => {
  await openGame(page);
  await api(page, 'setAI', [false]);
  await api(page, 'teleport', [0, 20, 10, 0]);       // looking down -Z
  await api(page, 'teleport', [1, 25, 10, 0]);       // bot 5 m to the right
  await wait(100);
  // the bot fires a ball that passes 0.8 m in front of the player's face
  await page.evaluate(() => {
    const g = window.__game, bot = g.players[1], me = g.players[0];
    const o = bot.eye(), t = me.eye().clone(); t.z -= 0.8;
    const dir = t.sub(o).normalize();
    g.sim.ballistics.spawn(bot, o, dir, 90, bot.color);
  });
  await wait(400);
  const s = await state(page);
  expect(s.dmgIndicators).toBeGreaterThan(0);
  expect(s.lastDir).toBeGreaterThan(1.2);              // about +90 degrees: to the right
  expect(s.lastDir).toBeLessThan(1.9);
  expect(s.player.alive).toBe(true);
});

test('dynamic music starts with the audio and tenses up with an enemy close by and paint flying past', async ({ page }) => {
  const errors = await openGame(page);
  await api(page, 'setAI', [false]);
  await api(page, 'teleport', [0, 20, 10, 0]);       // looking down -Z
  await api(page, 'teleport', [1, -26, -18, 0]);     // far away
  await page.evaluate(() => window.__game.game.audio.unlock());
  await page.waitForFunction(() => window.__game.api.state().music.steps > 8, null, { timeout: 15000 });
  const m0 = (await state(page)).music;
  expect(m0.on).toBe(true);
  expect(m0.notes).toBeGreaterThan(0);
  expect(m0.mood).toBe('play');
  // score and director share one master section with a room and the rendered drum kit
  expect(await page.evaluate(() => {
    const g = window.__game.game, m = g.audio.musicMaster;
    return !!m && g.music.master === m && g.audio.music.master === m && m.kit.kick.length > 0 && !!m.room;
  })).toBe(true);
  await api(page, 'teleport', [1, 25, 10, 0]);       // 5 m to the right, in plain view
  await page.waitForFunction(() => window.__game.api.state().music.threat > 0.3, null, { timeout: 5000 });
  await page.evaluate(() => {
    const g = window.__game, bot = g.players[1], me = g.players[0];
    const o = bot.eye(), t = me.eye().clone(); t.z -= 0.8;
    g.sim.ballistics.spawn(bot, o, t.sub(o).normalize(), 90, bot.color);
  });
  await wait(500);
  const m = (await state(page)).music;
  expect(m.events.contact).toBeGreaterThanOrEqual(1);   // first sight of the enemy
  expect(m.events.nearMiss).toBeGreaterThan(0);
  expect(m.danger).toBeGreaterThan(0.2);
  expect(m.level).toBeGreaterThanOrEqual(1);
  expect(m.intensity).toBeGreaterThan(m0.intensity + 0.15);
  expect(m.stingers.contact).toBeGreaterThanOrEqual(1);
  // a won round: no fanfare, the running music gets a two second boost instead
  const won = await page.evaluate(() => {
    const g = window.__game.game, a = g.audio, play = a.play, cues = [];
    a.play = (cue, ...rest) => { cues.push(cue); return play.call(a, cue, ...rest); };
    g.sim.events.emit('roundEnd', { winner: g.me.team });
    a.play = play;
    return { boost: g.music.director.boost, left: g.music.director.boostLeft, score: g.audio.music.boostSign, cues };
  });
  expect(won).toEqual({ boost: 1, left: 2, score: 1, cues: [] });
  // the music has its own volume in the options
  await page.evaluate(() => window.__game.game.openOptions());
  await page.locator('[data-opt="music"]').fill('0.2');
  expect((await state(page)).settings.music).toBeCloseTo(0.2);
  expect(errors).toEqual([]);
});
