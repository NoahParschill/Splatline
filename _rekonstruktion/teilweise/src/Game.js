/* >>> LUECKE: Zeilen 1-139 fehlen <<< */
    if (autostart) this.enter();
  }

  // ---------------------------------------------------------------- match setup
  newMatch() {
    if (this.views) for (const v of this.views) v.dispose(this.scene);
    this.sim = new Sim({ seed: this.seed, bots: this.settings.bots, difficulty: this.settings.difficulty });
    for (const c of this.sim.ai) c.frozen = !this.aiEnabled;
    this.views = this.sim.players.map((p) => {
      const v = new CharacterView(p, this.mats);
      this.scene.add(v.root);
      this.scene.add(v.paint);
      return v;
    });
    this.views[0].root.visible = false;   // first person: own body hidden
    this.views[0].paint.visible = false;
    this.paintMarks.clear(); this.fx.clear(); this.tracers.clear(); this.grenadeView.clear();
    this.look = { yaw: this.sim.players[0].yaw, pitch: 0, dx: 0, dy: 0 };
    this.stepDist = new Map();
    this.bindSimEvents();
    if (this.onMatch) this.onMatch(this.sim);
  }

  bindSimEvents() {
    const ev = this.sim.events;
    const me = this.sim.players[0];
    const at = (a) => (a === me ? null : a.pos.clone().setY(a.pos.y + 1.2));
    ev.on('shot', (e) => this.audio.play(`shot_${e.actor.weaponId}`, { pos: at(e.actor), gain: e.actor === me ? 0.8 : 1 }));
    ev.on('splat', (e) => {
      this.fx.world(e.point, e.normal, e.color);
      if (e.ball) { this.tracers.onImpact(e.ball, e.point); this.audio.play('splat', { pos: e.point, gain: 0.7 }); }
    });
    ev.on('hit', (e) => this.tracers.onImpact(e.ball, e.point));
    ev.on('elimination', (e) => {
      const nade = e.zone === 'grenade';
      this.fx.character(this.views[e.target.id], e.point, e.shooter.color, { scale: nade ? 1.3 : 1, blobs: nade ? 6 : 3 });
      if (e.shooter === me) { this.hud.hitMarker(true); this.audio.play('hitmarker'); this.audio.play('elim'); this.hud.banner(`${e.target.name.toUpperCase()} OUT`, 1.6, e.zone === 'head' ? 'HEADSHOT +150' : nade ? 'GRENADE +75' : 'ELIMINATION +100', 'good'); }
      if (e.target === me) { this.audio.play('out'); this.hud.banner('ELIMINATED', 2.4, `PAINTED BY ${e.shooter.name.toUpperCase()}`, 'bad'); this.hud.direction(this.angleTo(e.shooter.pos), true); }
    });
    ev.on('bounce', (e) => {
      this.fx.burst(e.point, new THREE.Vector3(0, 1, 0), e.shooter.color, 0.6);
      this.audio.play('bounce', { pos: e.point });
      if (e.shooter === me) { this.hud.hitMarker(false); this.hud.banner('BOUNCE', 0.7, 'BALL DID NOT BREAK'); }
      if (e.target === me) this.hud.banner('LUCKY', 0.9, 'IT BOUNCED');
    });
    ev.on('shieldBlock', (e) => {
      this.fx.burst(e.point, new THREE.Vector3(0, 1, 0), 0x9fe8ff, 0.8);
      this.audio.play('shield', { pos: e.point, gain: 0.6 });
      if (e.shooter === me) this.hud.banner('SHIELDED', 0.7, 'SPAWN PROTECTION');
    });
    ev.on('roundStart', (e) => {
      this.hud.banner(`ROUND ${String(e.round).padStart(2, '0')}`, 1.6, 'MATCH LIVE · 5 S SPAWN SHIELD', 'gold');
      this.audio.play('round');
      for (const v of this.views) v.clearSplats();   // character paint is washed off; the yard keeps its paint
      this.tracers.clear(); this.grenadeView.clear();
      this.look.yaw = this.sim.players[0].yaw; this.look.pitch = 0;
    });
    ev.on('roundEnd', (e) => {
      if (e.winner === 0) this.hud.banner('ROUND WON', 2.6, 'ALPHA TAKES IT', 'good');
      else if (e.winner === 1) this.hud.banner('ROUND LOST', 2.6, 'BRAVO TAKES IT', 'bad');
      else this.hud.banner('DRAW', 2.6, e.timeout ? 'TIME LIMIT' : 'TRADE', 'gold');
    });
    ev.on('grenadeThrow', (e) => this.audio.play('grenadeThrow', { pos: at(e.owner) }));
    ev.on('grenadeBounce', (e) => this.audio.play('grenadeBounce', { pos: e.point }));
    ev.on('grenadeBurst', (e) => {
      this.grenadeView.burst(e.pos, e.color);
      for (let i = 0; i < 3; i++) this.fx.burst(e.pos, new THREE.Vector3(0, 1, 0), e.color, 2.2);
      this.audio.play('grenadeBurst', { pos: e.pos });
    });
  }

  // ---------------------------------------------------------------- UI pieces
  buildStartScreen() {
    const el = document.createElement('div');
    el.className = 'start';
    el.innerHTML = `
      <div class="panel">
        <div class="kicker">3D PAINTBALL · YOU VS BOTS</div>
        <h1>PAINT <em>YARD</em></h1>
        <p>Container yard at dusk. One broken ball and you are out.</p>
        <div class="keys">${this.touch ? `
          <div><b>LEFT STICK</b>move · full push sprints</div><div><b>DRAG RIGHT</b>look around</div><div><b>FIRE</b>hold · drag to aim</div><div><b>AIM</b>sights on / off</div>
          <div><b>JUMP · CLIMB</b>lights up at ledges</div><div><b>SWIPE STICK DOWN</b>slide out of a sprint</div><div><b>NADE</b>paint grenade</div><div><b>⇄</b>next marker</div>` : `
          <div><b>WASD</b>move</div><div><b>SHIFT</b>sprint</div><div><b>C / CTRL</b>crouch · slide</div><div><b>SPACE</b>jump · climb</div>
          <div><b>LMB</b>fire</div><div><b>RMB</b>sights</div><div><b>G</b>paint grenade</div><div><b>1 2 3</b>markers</div>`}
        </div>
        <div class="row">
          <select data-start="bots"><option value="1">1 vs 1</option><option value="2">1 vs 2</option><option value="3">1 vs 3</option></select>
          <button data-start="go">${this.touch ? 'TAP TO ENTER' : 'ENTER ARENA'}</button>
        </div>
      </div>`;
    this.ui.appendChild(el);
    this.startEl = el;
    const sel = el.querySelector('[data-start="bots"]');
    sel.value = String(this.settings.bots);
    sel.addEventListener('change', () => { this.settings.bots = Number(sel.value); saveSettings(this.settings); this.newMatch(); });
    const go = (e) => { e.preventDefault(); this.enter(true); };
    el.querySelector('[data-start="go"]').addEventListener('click', go);
    el.querySelector('[data-start="go"]').addEventListener('touchend', go, { passive: false });
    el.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    this.hud.setHint(false);
  }

  enter(user = false) {
    if (this.startEl) { this.startEl.remove(); this.startEl = null; }
    this.paused = false;
    this.input.enabled = true;
    if (user) {
      this.audio.unlock();
      if (this.touch) {
        document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
      } else if (!this.input.noPointerLock) {
        try { const p = this.renderer.domElement.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* ignore */ }
      }
    }
    this.hud.setHint(!this.touch && !document.pointerLockElement);
  }

  buildRotatePrompt() {
    const el = document.createElement('div');
    el.className = 'rotate';
    el.innerHTML = '<b>📱</b>ROTATE YOUR PHONE<br><span style="opacity:.6;font-size:11px">landscape plays best</span>';
    this.ui.appendChild(el);
    const upd = () => document.body.classList.toggle('portrait', window.innerHeight > window.innerWidth * 1.05);
    upd();
    window.addEventListener('resize', upd);
  }

  start() { this.loop.start(); }

  openOptions() {
    this.paused = true;
    this.input.enabled = false;
    this.input.held.clear();
    if (document.pointerLockElement) document.exitPointerLock();
/* >>> LUECKE: Zeilen 275-540 fehlen <<< */