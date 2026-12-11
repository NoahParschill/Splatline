import test from 'node:test';
import assert from 'node:assert/strict';
import { Input, KEY_BINDINGS, MOUSE_BINDINGS } from '../../src/core/Input.js';

test('keyboard/mouse bindings cover every gameplay action', () => {
  const actions = new Set([...Object.values(KEY_BINDINGS), ...Object.values(MOUSE_BINDINGS)]);
  for (const a of ['forward', 'back', 'left', 'right', 'jump', 'crouch', 'reload', 'nextWeapon', 'slot0', 'slot1', 'slot2', 'fire', 'aim']) {
    assert.ok(actions.has(a), `missing binding for ${a}`);
  }
  assert.equal(KEY_BINDINGS.KeyW, 'forward');
  assert.equal(MOUSE_BINDINGS[0], 'fire');
  assert.equal(MOUSE_BINDINGS[2], 'aim');
});

test('held actions map to movement axes and buttons', () => {
  const i = new Input();
  i.press('forward'); i.press('right'); i.press('fire'); i.press('aim');
  const s = i.sample();
  assert.ok(Math.abs(s.moveY - Math.SQRT1_2) < 1e-6 && Math.abs(s.moveX - Math.SQRT1_2) < 1e-6, 'diagonal is normalised');
  assert.equal(s.fire, true);
  assert.equal(s.aim, true);
  i.release('forward'); i.release('right'); i.release('fire');
  const s2 = i.sample();
  assert.equal(s2.moveX, 0); assert.equal(s2.moveY, 0); assert.equal(s2.fire, false);
});

test('edge actions fire exactly once per press', () => {
  const i = new Input();
  i.press('reload'); i.press('slot1');
  const s = i.sample();
  assert.equal(s.reload, true);
  assert.equal(s.weaponSlot, 1);
  const s2 = i.sample();
  assert.equal(s2.reload, false);
  assert.equal(s2.weaponSlot, -1);
});

test('touch joystick, look and fire map to the same actions as desktop', () => {
  const i = new Input();
  i.setTouchMove(0, 1);
  i.setTouchHeld('fire', true);
  i.addLook(0.1, -0.05);
  const s = i.sample();
  assert.equal(s.moveY, 1);
  assert.equal(s.fire, true);
  assert.ok(Math.abs(s.lookDX - 0.1) < 1e-9 && Math.abs(s.lookDY + 0.05) < 1e-9);
  // look accumulators reset per frame, held fire persists
  const s2 = i.sample();
  assert.equal(s2.lookDX, 0);
  assert.equal(s2.fire, true);
});

// mouse jumps: one absurd movement report must not spin the view; real fast flicks still count
const feed = (i, moves, t0 = 1000, dt = 7) => { let t = t0; for (const [dx, dy] of moves) { i.mouseMove(dx, dy, t); t += dt; } return t; };
const yawOf = (i, now) => i.sample(now).lookDX / i.mouseSensitivity;   // px taken

test('mouse: ordinary movement passes through unchanged', () => {
  const i = new Input();
  const moves = Array.from({ length: 80 }, (_, k) => [10 + (k % 7) * 5, (k % 3) - 1]);
  const t = feed(i, moves);
  assert.ok(Math.abs(yawOf(i, t) - moves.reduce((s, m) => s + m[0], 0)) < 1e-6);
  assert.equal(i.lookSpikes, 0);
});

test('mouse: a single jump in the middle of steady movement is dropped', () => {
  const i = new Input();
  for (const spike of [[900, 0], [-1400, 30], [0, 700]]) {
    const t = feed(i, [...Array(20).fill([20, 0]), spike, ...Array(20).fill([20, 0])]);
    assert.ok(Math.abs(yawOf(i, t) - 800) < 1e-6, `only the 40 normal moves count (spike ${spike})`);
  }
  assert.equal(i.lookSpikes, 3);
});

test('mouse: a lone jump while the mouse rests is dropped once nothing follows', () => {
  const i = new Input();
  i.mouseMove(1200, 0, 5000);
  assert.equal(yawOf(i, 5010), 0);       // still waiting for the next event
  assert.equal(yawOf(i, 5100), 0);       // nothing came: dropped
  assert.equal(i.lookSpikes, 1);
});

test('mouse: a fast flick from rest arrives in full', () => {
  const i = new Input();
  const flick = [[40, 0], [320, 10], [560, 15], [610, 5], [430, -5], [210, 0], [70, 0], [15, 0]];
  const t = feed(i, flick, 9000, 16);
  assert.ok(Math.abs(yawOf(i, t + 200) - flick.reduce((s, m) => s + m[0], 0)) < 1e-6);
  assert.equal(i.lookSpikes, 0);
});
