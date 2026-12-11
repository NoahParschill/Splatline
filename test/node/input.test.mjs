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
