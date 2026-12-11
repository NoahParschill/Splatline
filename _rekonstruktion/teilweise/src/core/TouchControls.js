/* >>> LUECKE: Zeilen 1-59 fehlen <<< */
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
        } else if (def.toggle) {
          const key = act === 'aim' ? 'aimToggled' : 'crouchToggled';
          this[key] = !this[key];
          this.input.setTouchHeld(act, this[key]);
          btn.classList.toggle('active', this[key]);
        } else {
          this.input.tap(def.act || act);
          btn.classList.add('active');
          setTimeout(() => btn.classList.remove('active'), 120);
        }
      }, opt);
    }

    const onMove = (e) => {
      let handled = false;
      for (const t of e.changedTouches) {
        if (this.move && t.identifier === this.move.id) {
          let dx = t.clientX - this.move.ox, dy = t.clientY - this.move.oy;
          const r = this.radius * this.layoutScale;
          const len = Math.hypot(dx, dy);
          if (len > r) { dx *= r / len; dy *= r / len; }
          this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
          const dead = 0.12;
          let x = dx / r, y = -dy / r;
          const m = Math.hypot(x, y);
          if (m < dead) { x = 0; y = 0; } else { const k = (m - dead) / (1 - dead) / m; x *= k; y *= k; }
          const now = e.timeStamp || performance.now();
          const mv = this.move;
          if (y > 0.6) { mv.fwdAt = now; mv.fwd = { x, y, sprint: m > 0.95 && y > 0.7 }; }
          if (mv.fwd && now - mv.fwdAt < FLICK_MS && y <= 0.6) {
            if (y < FLICK_DOWN) {
              // swipe down out of a forward push: slide, then keep running forward
              this.input.tap('slide');
              this.slides = (this.slides || 0) + 1;
              mv.ox = t.clientX; mv.oy = t.clientY + r;       // finger now sits at "full forward"
              this.stick.style.left = `${mv.ox}px`; this.stick.style.top = `${mv.oy}px`;
              this.knob.style.transform = `translate(-50%, calc(-50% - ${r}px))`;
              this.stick.classList.add('slide');
              setTimeout(() => this.stick.classList.remove('slide'), 350);
              mv.fwdAt = now;
              mv.fwd = { x: 0, y: 1, sprint: true };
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
/* >>> LUECKE: Zeilen 160-182 fehlen <<< */