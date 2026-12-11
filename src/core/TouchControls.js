// Touch UI for phones: floating move joystick (left half), drag-to-look (right half) and buttons.
// The fire button doubles as a look stick: while held, dragging the same finger turns the camera
// and firing continues for the whole drag, even outside the button bounds.
// Move stick: full push forward sprints; a quick swipe down out of a forward push slides. The stick
// stays where it is; after the slide the run continues forward while the thumb rests low (the
// knob shows "forward"), until the thumb goes back up (normal control, ready for the next
// slide), moves far sideways, or lifts. That leaves the right thumb free to hold FIRE through the
// whole sprint -> slide -> shoot sequence.

const FLICK_MS = 240;      // leaving forward -> down within this time counts as a slide swipe
const FLICK_DOWN = -0.35;  // stick y that completes the swipe

export function isTouchDevice() {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  return coarse || 'ontouchstart' in window || navigator.maxTouchPoints > 0;
}

// FIRE + AIM are the primary right-thumb pair; utility buttons wrap around them.
const BUTTONS = [
  { id: 'fire', label: 'FIRE', cls: 'tc-fire', hold: true },
  { id: 'aim', label: 'AIM', cls: 'tc-aim', toggle: true },
  { id: 'reload', label: '↻', cls: 'tc-reload' },
  { id: 'grenade', label: 'NADE', cls: 'tc-grenade' },
  { id: 'jump', label: 'JUMP', cls: 'tc-jump', hold: true },    // held: jetpack / broom thrust
  { id: 'slide', label: 'SLIDE', cls: 'tc-slide' },
  { id: 'climb', label: 'CLIMB', cls: 'tc-climb', act: 'jump' },
  { id: 'crouch', label: '▼', cls: 'tc-crouch', toggle: true },
  { id: 'nextWeapon', label: '⇄', cls: 'tc-weapon' },
  { id: 'leanL', label: '◤', cls: 'tc-leanl', hold: true },     // lean out of cover while held
  { id: 'leanR', label: '◥', cls: 'tc-leanr', hold: true },
  { id: 'flash', label: '☀', cls: 'tc-flash' },                  // weapon light on / off
];
export const TOUCH_BUTTONS = BUTTONS.map((b) => b.id);

export class TouchControls {
  constructor(input, root) {
    this.input = input;
    this.root = root;
    this.layoutScale = 1;
    this.aimToggled = false;
    this.crouchToggled = false;
    this.move = null;   // { id, ox, oy }
    this.looks = new Map(); // touch id -> { x, y, fire }
    this.radius = 60;
    this.el = document.createElement('div');
    this.el.className = 'touch-ui';
    this.el.innerHTML = `
      <div class="tc-zone tc-left"></div>
      <div class="tc-zone tc-right"></div>
      <div class="tc-stick"><div class="tc-knob"></div></div>
      ${BUTTONS.map((b) => `<button class="tc-btn ${b.cls}" data-act="${b.id}" aria-label="${b.id}">${b.label}</button>`).join('')}
    `;
    root.appendChild(this.el);
    this.stick = this.el.querySelector('.tc-stick');
    this.knob = this.el.querySelector('.tc-knob');
    this._bind();
  }

  setVisible(v) { this.el.style.display = v ? '' : 'none'; }
  // highlight CLIMB when a ledge is in reach
  setClimbReady(on) { if (on !== this._climb) { this._climb = on; this.el.querySelector('.tc-climb').classList.toggle('ready', on); } }
  setScale(s) { this.layoutScale = s; this.el.style.setProperty('--tc-scale', s); }

  _bind() {
    const opt = { passive: false };
    const left = this.el.querySelector('.tc-left');
    const right = this.el.querySelector('.tc-right');

    left.addEventListener('touchstart', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (this.move) continue;
        this.move = { id: t.identifier, ox: t.clientX, oy: t.clientY };
        this.stick.style.display = 'block';
        this.stick.style.left = `${t.clientX}px`;
        this.stick.style.top = `${t.clientY}px`;
        this.knob.style.transform = 'translate(-50%,-50%)';
      }
    }, opt);

    right.addEventListener('touchstart', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) this.looks.set(t.identifier, { x: t.clientX, y: t.clientY, fire: false });
    }, opt);

    for (const btn of this.el.querySelectorAll('.tc-btn')) {
      const act = btn.dataset.act;
      const def = BUTTONS.find((b) => b.id === act);
      btn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const t = e.changedTouches[0];
        if (act === 'fire') {
          this.looks.set(t.identifier, { x: t.clientX, y: t.clientY, fire: true });
          this.input.setTouchHeld('fire', true);
          btn.classList.add('active');
        } else if (def.hold) {
          this.input.setTouchHeld(act, true);
          btn.classList.add('active');
        } else if (def.toggle) {
          const key = act === 'aim' ? 'aimToggled' : 'crouchToggled';
          this[key] = !this[key];
          this.input.setTouchHeld(act, this[key]);
          btn.classList.toggle('active', this[key]);
        } else if (act === 'grenade') {
          // tap: throw; hold: next grenade kind
          btn.classList.add('active');
          clearTimeout(this.nadeHold);
          this.nadeHeld = false;
          this.nadeHold = setTimeout(() => { this.nadeHeld = true; this.input.tap('nadeCycle'); }, 380);
        } else {
          this.input.tap(def.act || act);
          btn.classList.add('active');
          setTimeout(() => btn.classList.remove('active'), 120);
        }
      }, opt);
      if (def.hold && act !== 'fire') {
        const up = (e) => { e.preventDefault(); this.input.setTouchHeld(act, false); btn.classList.remove('active'); };
        btn.addEventListener('touchend', up, opt);
        btn.addEventListener('touchcancel', up, opt);
      }
      if (act === 'grenade') {
        const up = (e) => {
          e.preventDefault();
          clearTimeout(this.nadeHold);
          if (!this.nadeHeld) this.input.tap('grenade');
          this.nadeHeld = true;
          btn.classList.remove('active');
        };
        btn.addEventListener('touchend', up, opt);
        btn.addEventListener('touchcancel', up, opt);
      }
    }

    const onMove = (e) => {
      let handled = false;
      for (const t of e.changedTouches) {
        if (this.move && t.identifier === this.move.id) {
          let dx = t.clientX - this.move.ox, dy = t.clientY - this.move.oy;
          const r = this.radius * this.layoutScale;
          const len = Math.hypot(dx, dy);
          if (len > r) { dx *= r / len; dy *= r / len; }
          const dead = 0.12;
          let x = dx / r, y = -dy / r;
          const m = Math.hypot(x, y);
          if (m < dead) { x = 0; y = 0; } else { const k = (m - dead) / (1 - dead) / m; x *= k; y *= k; }
          const now = e.timeStamp || performance.now();
          const mv = this.move;
          // after a slide: keep running forward until the thumb comes back up or goes sideways
          if (mv.latch && (y > 0.6 || Math.abs(x) > 0.8)) mv.latch = false;
          if (mv.latch) {
            this.knob.style.transform = `translate(-50%, calc(-50% - ${r}px))`;
            this.input.touchSprint = true;    // the Actor drops the sprint by itself while firing
            this.input.setTouchMove(0, 1);
            this.stick.classList.add('sprint');
            handled = true;
            continue;
          }
          this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
          // the swipe window starts when the thumb leaves the forward zone (a thumb held still
          // sends no events, so the time of the last forward event says nothing)
          if (y > 0.6) { mv.inFwd = true; mv.fwd = { x, y, sprint: m > 0.95 && y > 0.7 }; }
          else if (mv.inFwd) { mv.inFwd = false; mv.leftAt = now; }
          if (mv.fwd && !mv.inFwd && now - mv.leftAt < FLICK_MS) {
            if (y < FLICK_DOWN) {
              // swipe down out of a forward push: slide, then keep running forward
              this.input.tap('slide');
              this.slides = (this.slides || 0) + 1;
              this.knob.style.transform = `translate(-50%, calc(-50% - ${r}px))`;
              this.stick.classList.add('slide');
              setTimeout(() => this.stick.classList.remove('slide'), 350);
              mv.fwd = null;
              mv.latch = true;
              this.input.touchSprint = true;   // the slide starts out of the sprint
              this.input.setTouchMove(0, 1);
              handled = true;
              continue;
            }
            // while a swipe may be in progress the last forward input is held, so the downward
            // motion of the thumb does not brake the run before the slide starts
            x = mv.fwd.x; y = mv.fwd.y;
            this.input.touchSprint = mv.fwd.sprint;
          } else {
            this.input.touchSprint = m > 0.95 && y > 0.7;   // pushed fully forward -> auto-sprint
          }
          this.input.setTouchMove(x, y);
          this.stick.classList.toggle('sprint', this.input.touchSprint);
          handled = true;
        }
        const l = this.looks.get(t.identifier);
        if (l) {
          const s = this.input.touchSensitivity;
          this.input.addLook((t.clientX - l.x) * s, (t.clientY - l.y) * s);
          l.x = t.clientX; l.y = t.clientY;
          handled = true;
        }
      }
      if (handled) e.preventDefault();
    };

    const onEnd = (e) => {
      for (const t of e.changedTouches) {
        if (this.move && t.identifier === this.move.id) {
          this.move = null;
          this.stick.style.display = 'none';
          this.input.setTouchMove(0, 0);
          this.input.touchSprint = false;
        }
        const l = this.looks.get(t.identifier);
        if (l) {
          this.looks.delete(t.identifier);
          if (l.fire) {
            this.input.setTouchHeld('fire', false);
            this.el.querySelector('.tc-fire').classList.remove('active');
          }
        }
      }
    };

    // Listen on the whole document so a finger that leaves its control keeps working.
    document.addEventListener('touchmove', onMove, opt);
    document.addEventListener('touchend', onEnd, opt);
    document.addEventListener('touchcancel', onEnd, opt);
  }
}
