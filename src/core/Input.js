// Device-independent input actions. Keyboard/mouse and touch both write into the same action state.
//
// Continuous: moveX (right +), moveY (forward +), lookDX/lookDY (radians, accumulated per frame)
// Held:       fire, aim, crouch
// Edge:       reload, jump, nextWeapon, weaponSlot (0..2, -1 = none)

export const KEY_BINDINGS = {
  KeyW: 'forward', ArrowUp: 'forward',
  KeyS: 'back', ArrowDown: 'back',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  Space: 'jump',
  KeyC: 'crouch', ControlLeft: 'crouch',
  KeyR: 'reload',
  KeyQ: 'nextWeapon',
  Digit1: 'slot0', Digit2: 'slot1', Digit3: 'slot2',
  KeyF: 'fire', // keyboard fire for accessibility / tests
  KeyE: 'aim',
};

export const MOUSE_BINDINGS = { 0: 'fire', 2: 'aim' };

export class Input {
  constructor() {
    this.held = new Set();
    this.edges = new Set();
    this.lookDX = 0;
    this.lookDY = 0;
    this.touchMove = { x: 0, y: 0 };
    this.touchHeld = new Set();
    this.mouseSensitivity = 0.0022; // rad per px
    this.touchSensitivity = 0.0055; // rad per px
    this.invertY = false;
    this.enabled = true;
    this._listeners = [];
  }

  // ---- generic action API (used by devices and by tests) ----
  press(action) { if (!this.held.has(action)) this.edges.add(action); this.held.add(action); }
  release(action) { this.held.delete(action); }
  tap(action) { this.edges.add(action); }
  addLook(dx, dy) { this.lookDX += dx; this.lookDY += this.invertY ? -dy : dy; }
  setTouchMove(x, y) { this.touchMove.x = x; this.touchMove.y = y; }
  setTouchHeld(action, on) { if (on) { if (!this.touchHeld.has(action)) this.edges.add(action); this.touchHeld.add(action); } else this.touchHeld.delete(action); }

  isHeld(a) { return this.held.has(a) || this.touchHeld.has(a); }

  // Snapshot actions for this frame and clear edges/accumulators.
  sample() {
    const kx = (this.isHeld('right') ? 1 : 0) - (this.isHeld('left') ? 1 : 0);
    const ky = (this.isHeld('forward') ? 1 : 0) - (this.isHeld('back') ? 1 : 0);
    let mx = kx + this.touchMove.x, my = ky + this.touchMove.y;
    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }
    let slot = -1;
    for (let i = 0; i < 3; i++) if (this.edges.has('slot' + i)) slot = i;
    const s = {
      moveX: mx, moveY: my,
      lookDX: this.lookDX, lookDY: this.lookDY,
      fire: this.isHeld('fire') || this.edges.has('fire'), // a quick tap/click inside one frame still fires
      aim: this.isHeld('aim'),
      crouch: this.isHeld('crouch'),
      reload: this.edges.has('reload'),
      jump: this.edges.has('jump'),
      nextWeapon: this.edges.has('nextWeapon'),
      weaponSlot: slot,
    };
    this.edges.clear();
    this.lookDX = 0; this.lookDY = 0;
    return s;
  }

  // ---- desktop devices ----
  attachDesktop(target, canvas) {
    const on = (el, type, fn, opt) => { el.addEventListener(type, fn, opt); this._listeners.push(() => el.removeEventListener(type, fn, opt)); };
    on(target, 'keydown', (e) => {
      const a = KEY_BINDINGS[e.code];
      if (!a || !this.enabled) return;
      if (e.repeat) { e.preventDefault(); return; }
      this.press(a);
      e.preventDefault();
    });
    on(target, 'keyup', (e) => { const a = KEY_BINDINGS[e.code]; if (a) this.release(a); });
    on(canvas, 'mousedown', (e) => {
      if (!this.enabled) return;
      const a = MOUSE_BINDINGS[e.button];
      if (a) this.press(a);
      if (document.pointerLockElement !== canvas && canvas.requestPointerLock && !this.noPointerLock) {
        try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* ignore */ }
      }
    });
    on(target, 'mouseup', (e) => { const a = MOUSE_BINDINGS[e.button]; if (a) this.release(a); });
    on(target, 'mousemove', (e) => {
      if (!this.enabled) return;
      if (document.pointerLockElement === canvas || this.noPointerLock) this.addLook(e.movementX * this.mouseSensitivity, e.movementY * this.mouseSensitivity);
    });
    on(target, 'wheel', (e) => { if (this.enabled && Math.abs(e.deltaY) > 0) this.tap('nextWeapon'); }, { passive: true });
    on(canvas, 'contextmenu', (e) => e.preventDefault());
    on(target, 'blur', () => { this.held.clear(); });
  }

  detach() { for (const f of this._listeners) f(); this._listeners = []; }
}
