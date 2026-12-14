// Device-independent input actions. Keyboard/mouse and touch both write into the same action state.
//
// Continuous: moveX (right +), moveY (forward +), lookDX/lookDY (radians, accumulated per frame)
// Held:       fire, aim, crouch, sprint
// Edge:       reload, jump (also vault/climb near a ledge), slide, grenade, nextWeapon, weaponSlot (0..2, -1 = none),
//             nadeType (0..3 = NADES index, -1 = none), nadeCycle (touch: next grenade kind)
//
// Grenade key: a short press throws the selected grenade. Held longer, the grenade wheel opens and the
// mouse no longer turns the view: a push up / right / down / left picks splat / flash / smoke / freeze,
// which is selected when the key is let go (nothing is thrown then).

// Actions that can be bound (PC), in the order the options menu lists them, with their default
// keys. Mouse buttons are 'Mouse0' (left), 'Mouse1' (middle), 'Mouse2' (right), 'Mouse3', 'Mouse4'.
export const ACTIONS = [
  ['forward', 'Move forward'], ['back', 'Move back'], ['left', 'Move left'], ['right', 'Move right'],
  ['jump', 'Jump · climb · jetpack'], ['crouch', 'Crouch · slide'], ['sprint', 'Sprint'],
  ['fire', 'Fire'], ['aim', 'Aim (sights)'], ['leanL', 'Lean left'], ['leanR', 'Lean right'], ['reload', 'Reload'], ['grenade', 'Grenade (hold: wheel)'],
  ['nextWeapon', 'Next weapon'], ['slot0', 'Weapon 1'], ['slot1', 'Weapon 2'], ['slot2', 'Weapon 3'],
  ['flash', 'Weapon light'], ['head', 'Head lamp'], ['laser', 'Laser'],
  ['scan','Radar'], ['drone','Paint drone'], ['rain','Paint rain'], ['intercept','UAV counter'],
  ['hand', 'Other hand (one-handed weapons)'], ['scores', 'Scoreboard'],
];
export const DEFAULT_KEYS = {
  forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  jump: ['Space', 'KeyV'], crouch: ['KeyC', 'ControlLeft'], sprint: ['ShiftLeft', 'ShiftRight'],
  fire: ['Mouse0'], aim: ['Mouse2'], leanL: ['KeyQ'], leanR: ['KeyE'], reload: ['KeyR'], grenade: ['KeyG'],
  nextWeapon: ['KeyX'], slot0: ['Digit1'], slot1: ['Digit2'], slot2: ['Digit3'],
  flash: ['KeyF'], head: ['KeyH'], laser: ['KeyL'],
  scan:['Digit4'], drone:['Digit5'], rain:['Digit6'], intercept:['Digit7'],
  hand: ['KeyJ'], scores: ['Tab'],
};

// code -> action for a set of bindings (defaults with the player's changes on top)
export function bindingMap(overrides = {}) {
  const map = {};
  for (const [a] of ACTIONS) for (const code of overrides[a] || DEFAULT_KEYS[a] || []) if (code) map[code] = a;
  return map;
}
const DEFAULT_MAP = bindingMap();
export const KEY_BINDINGS = Object.fromEntries(Object.entries(DEFAULT_MAP).filter(([c]) => !c.startsWith('Mouse')));
export const MOUSE_BINDINGS = Object.fromEntries(Object.entries(DEFAULT_MAP).filter(([c]) => c.startsWith('Mouse')).map(([c, a]) => [Number(c.slice(5)), a]));

// Readable name of a key code for the options menu.
export function keyLabel(code) {
  if (!code) return '—';
  if (code.startsWith('Mouse')) return ['LMB', 'MMB', 'RMB', 'MOUSE 4', 'MOUSE 5'][Number(code.slice(5))] || code.toUpperCase();
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Arrow')) return { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' }[code];
  if (code.startsWith('Numpad')) return 'NUM ' + code.slice(6);
  return code.replace(/Left$/, ' L').replace(/Right$/, ' R').toUpperCase();
}

// Mouse jumps (see Input.mouseMove)
const SPIKE_MIN = 200;     // px in one event: smaller moves are always taken
const SPIKE_RATIO = 6;     // ... and so are moves up to this many times the recent average
const SPIKE_HOLD = 60;     // ms a suspicious move waits for the next one

// Grenade wheel (see the header)
export const WHEEL_TAP = 230;     // ms: a shorter press throws
export const WHEEL_OPEN = 150;    // ms until the wheel shows
export const WHEEL_PICK = 34;     // px of mouse travel that pick a kind
export const WHEEL = [0, 2, 1, 3];  // up, right, down, left -> NADES index (splat, flash, smoke, freeze)

export class Input {
  constructor() {
    this.held = new Set();
    this.edges = new Set();
    this.lookDX = 0;
    this.lookDY = 0;
    this.touchMove = { x: 0, y: 0 };
    this.touchHeld = new Set();
    this.touchSprint = false;   // joystick pushed fully forward = auto-sprint
    this.mouseSensitivity = 0.0022; // rad per px
    this.touchSensitivity = 0.0055; // rad per px
    this.invertY = false;
    this.enabled = true;
    this._listeners = [];
    this._held = null;       // suspicious mouse move waiting for the next one
    this._avg = 0;           // recent average mouse move per event (px)
    this._lastT = 0;
    this.lookSpikes = 0;     // mouse jumps dropped
    this.weaponScroll = 0;
    this.wheel = null;       // grenade key held: { t0, x, y } (mouse travel in px)
    this._nadePick = -1;
    this.keyMap = DEFAULT_MAP;
    this.capture = null;     // options menu waiting for a key: fn(code) gets the next key / button
  }

  // The player's key bindings (action -> [code, code]) on top of the defaults.
  setBindings(overrides = {}) { this.keyMap = bindingMap(overrides); this.held.clear(); }

  // ---- grenade wheel ----
  wheelDown(t = performance.now()) { if (!this.wheel) this.wheel = { t0: t, x: 0, y: 0 }; }
  wheelUp(t = performance.now()) {
    const w = this.wheel;
    if (!w) return;
    this.wheel = null;
    const dir = this.wheelDir(w);
    if (dir >= 0) this._nadePick = WHEEL[dir];
    else if (t - w.t0 < WHEEL_TAP) this.edges.add('grenade');
  }
  wheelDir(w = this.wheel) {
    if (!w || Math.hypot(w.x, w.y) < WHEEL_PICK) return -1;
    return Math.abs(w.x) > Math.abs(w.y) ? (w.x > 0 ? 1 : 3) : (w.y < 0 ? 0 : 2);
  }
  // for the HUD: null, or { open, dir (0..3 = up, right, down, left; -1 none), x, y }
  wheelInfo(now = performance.now()) {
    const w = this.wheel;
    return w ? { open: now - w.t0 >= WHEEL_OPEN, dir: this.wheelDir(w), x: w.x, y: w.y } : null;
  }
  pickNade(i) { this._nadePick = i; }

  // ---- generic action API (used by devices and by tests) ----
  press(action) { if (!this.held.has(action)) this.edges.add(action); this.held.add(action); }
  release(action) { this.held.delete(action); }
  tap(action) { this.edges.add(action); }
  addLook(dx, dy) { this.lookDX += dx; this.lookDY += this.invertY ? -dy : dy; }
  setTouchMove(x, y) { this.touchMove.x = x; this.touchMove.y = y; }
  setTouchHeld(action, on) { if (on) { if (!this.touchHeld.has(action)) this.edges.add(action); this.touchHeld.add(action); } else this.touchHeld.delete(action); }

  isHeld(a) { return this.held.has(a) || this.touchHeld.has(a); }

  // Mouse movement in px (t = event time in ms). Browsers now and then report one absurd jump,
  // e.g. right after the pointer lock starts or when the hidden cursor is re-centred, which would
  // spin the view around in a single frame. Such a jump is one event that is huge next to its
  // neighbours; a real flick builds up and carries on in the same direction. So a suspicious move
  // waits for the next one: if that goes on the same way (at least a third as big) both count,
  // otherwise it is dropped (also when nothing follows within SPIKE_HOLD).
  mouseMove(dx, dy, t) {
    if (this.wheel) {   // the wheel is steered, the view stands still
      const w = this.wheel, m = Math.hypot(w.x + dx, w.y + dy), k = m > 90 ? 90 / m : 1;
      w.x = (w.x + dx) * k; w.y = (w.y + dy) * k;
      return;
    }
    this._avg *= Math.exp(-Math.max(0, t - this._lastT) / 120);   // the average fades while the mouse rests
    this._lastT = t;
    const m = Math.hypot(dx, dy);
    const h = this._held;
    if (h) {
      this._held = null;
      if (m >= h.m * 0.35 && dx * h.dx + dy * h.dy > 0) this._takeMouse(h.dx, h.dy, h.m);
      else this.lookSpikes++;
    }
    if (m > Math.max(SPIKE_MIN, SPIKE_RATIO * this._avg)) { this._held = { dx, dy, m, t }; return; }
    this._takeMouse(dx, dy, m);
  }

  _takeMouse(dx, dy, m) {
    this._avg += (m - this._avg) * 0.25;
    this.addLook(dx * this.mouseSensitivity, dy * this.mouseSensitivity);
  }

  resetMouse() { this._held = null; this._avg = 0; }

  // Snapshot actions for this frame and clear edges/accumulators.
  sample(now = performance.now()) {
    if (this._held && now - this._held.t > SPIKE_HOLD) { this._held = null; this.lookSpikes++; }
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
      sprint: this.isHeld('sprint') || this.touchSprint,
      reload: this.edges.has('reload'),
      jump: this.edges.has('jump'),
      jumpHeld: this.isHeld('jump'),          // jetpack thrust, spectator camera up
      hand: this.edges.has('hand'),
      allLights: this.edges.has('allLights'), flash: this.edges.has('flash'), head: this.edges.has('head'), laser: this.edges.has('laser'),
      leanL: this.isHeld('leanL'), leanR: this.isHeld('leanR'),
      scores: this.isHeld('scores'),
      slide: this.edges.has('slide'),
      scan:this.edges.has('scan'), drone:this.edges.has('drone'), rain:this.edges.has('rain'), intercept:this.edges.has('intercept'),
      grenade: this.edges.has('grenade'),
      nadeType: this._nadePick,
      nadeCycle: this.edges.has('nadeCycle'),
      nextWeapon: this.edges.has('nextWeapon'),
      weaponSlot: slot,
      weaponScroll: this.weaponScroll,
    };
    this._nadePick = -1;
    this.weaponScroll = 0;
    this.edges.clear();
    this.lookDX = 0; this.lookDY = 0;
    return s;
  }

  // ---- desktop devices ----
  attachDesktop(target, canvas) {
    const on = (el, type, fn, opt) => { el.addEventListener(type, fn, opt); this._listeners.push(() => el.removeEventListener(type, fn, opt)); };
    on(target, 'keydown', (e) => {
      if (this.capture) { e.preventDefault(); e.stopImmediatePropagation(); const f = this.capture; this.capture = null; f(e.code === 'Escape' ? null : e.code); return; }
      const a = this.keyMap[e.code];
      if (!a || !this.enabled) return;
      if (e.repeat) { e.preventDefault(); return; }
      if (a === 'grenade') this.wheelDown(); else this.press(a);
      e.preventDefault();
    });
    on(target, 'keyup', (e) => { const a = this.keyMap[e.code]; if (a === 'grenade') this.wheelUp(); else if (a) this.release(a); });
    on(target, 'mousedown', (e) => {
      if (!this.capture) return;
      e.preventDefault(); e.stopImmediatePropagation(); const f = this.capture; this.capture = null; f(`Mouse${e.button}`);
    }, true);
    on(canvas, 'mousedown', (e) => {
      if (!this.enabled) return;
      const a = this.keyMap[`Mouse${e.button}`];
      if (a === 'grenade') this.wheelDown(); else if (a) this.press(a);
      if (document.pointerLockElement !== canvas && canvas.requestPointerLock && !this.noPointerLock) {
        try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* ignore */ }
      }
    });
    on(target, 'mouseup', (e) => { const a = this.keyMap[`Mouse${e.button}`]; if (a === 'grenade') this.wheelUp(); else if (a) this.release(a); });
    on(target, 'mousemove', (e) => {
      if (!this.enabled) return;
      if (document.pointerLockElement === canvas || this.noPointerLock) this.mouseMove(e.movementX, e.movementY, e.timeStamp);
    });
    on(document, 'pointerlockchange', () => this.resetMouse());
    on(target, 'wheel', (e) => { if (this.enabled && !e.ctrlKey && e.deltaY) this.weaponScroll += Math.sign(e.deltaY); }, { passive: true });
    on(canvas, 'contextmenu', (e) => e.preventDefault());
    on(target, 'blur', () => { this.held.clear(); this.wheel = null; this.weaponScroll = 0; });
  }

  detach() { for (const f of this._listeners) f(); this._listeners = []; }
}
