// Browser game: renders the deterministic Sim, maps human input to commands, owns HUD/options/audio.
import * as THREE from 'three';
import { CaseView } from './ui/CaseView.js';
import { warmEffects } from './perf/WarmEffects.js';
import { channel } from './world/Kayak.js';
import { Atmosphere } from './world/Atmosphere.js';
import { Sim, REVIVE, ROUND_TIME_LIMIT } from './core/Sim.js';
import { cycleSlot, oneHanded } from './weapon/Guns.js';
import { ACTOR } from './actor/Actor.js';
import { Loop, TICK_DT } from './core/Loop.js';
import { Clock } from './core/Clock.js';
import { Input } from './core/Input.js';
import { TouchControls, isTouchDevice } from './core/TouchControls.js';
import { contactSurface, footSurface } from './core/Surfaces.js';
import { GameAudio } from './core/Audio.js';
import { Music } from './core/Music.js';
import { DynamicMusic } from './core/DynamicMusic.js';
import { Rng } from './core/Rng.js';
import { clamp, DEG } from './core/math.js';
import { buildArenaView, MAPS, MAP_IDS, mapId, isDarkMap } from './world/Arena.js';
import { disposeView } from './world/ViewKit.js';
import { createMaterials } from './world/Materials.js';
import { PaintMarks } from './world/PaintMarks.js';
import { PaintLayer } from './world/PaintLayer.js';
import { Tracers } from './world/Tracers.js';
import { GrenadeView } from './world/GrenadeView.js';
import { themeFor } from './world/ItemThemes.js';
import { PickupView } from './world/PickupView.js';
import { CharacterView } from './actor/CharacterView.js';
import { ANIMATION_NAMES } from './actor/AnimationController.js';
import { LampRig } from './actor/Lamps.js';
import { FlashLights, VestLights, EnvProbe } from './world/DynLights.js';
import { ViewModel } from './weapon/ViewModel.js';
import { PaintSplat } from './weapon/PaintSplat.js';
import { NADES } from './weapon/Grenades.js';
import { Perf } from './perf/Perf.js';
import { FootShade } from './world/FootShade.js';
import { StreakView } from './ui/StreakView.js';
import { Quality } from './perf/Quality.js';
import { analyzeBudget, measureDisplayHz } from './perf/FrameBudget.js';
import { HUD, POWER_UI } from './ui/HUD.js';
import { Options } from './ui/Options.js';
import { loadSettings, saveSettings } from './ui/Settings.js';
import { NetClient, NetSim, netUrl } from './net/NetSim.js';


export class Game {
  constructor(container, { seed = 1234, quality, aiEnabled = true, autostart = false } = {}) {
    this.container = container;
    this.seed = seed;
    this.matchIndex = 0;
    this.touch = isTouchDevice();
    // Phones: always fullscreen. Browsers only allow it inside a tap, and drop it on the back
    // gesture, a notification or an app switch, so every tap asks again while it is not active
    // (touchend / pointerup are the events that count as a user gesture for touch).
    if (this.touch && typeof document !== 'undefined') {
      const again = () => { if (!document.fullscreenElement) this.goFullscreen(); };
      window.addEventListener('touchend', again, { capture: true, passive: true });
      window.addEventListener('pointerup', again, { capture: true, passive: true });
    }
    document.body.classList.toggle('touch', this.touch);
    // A PC (a mouse is the main pointer, also on laptops with a touch screen) and a phone / tablet
    // keep separate settings. Default preset: Ultra on a PC, High on touch devices. A ?quality=
    // URL parameter still wins (tests).
    const pc = !this.touch || !!window.matchMedia?.('(pointer: fine)').matches;
    this.device = pc ? 'pc' : 'touch';
    this.settings = loadSettings(this.device);
    this.quality = new Quality(quality || this.settings.preset || (pc ? 'ultra' : 'high'));
    if (!quality && this.settings.overrides && Object.keys(this.settings.overrides).length) this.quality.override(this.settings.overrides);
    this.aiEnabled = aiEnabled;
    this.fxRng = new Rng(seed ^ 0xabcdef);

    // --- renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: !this.touch, powerPreference: 'high-performance', stencil: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;
    this.renderer.domElement.className = 'game-canvas';
    container.appendChild(this.renderer.domElement);

    // --- scene: lights and atmosphere come from the map (see setArena / applyEnv)
    this.scene = new THREE.Scene();
    this.mats = createMaterials(this.renderer.capabilities.getMaxAnisotropy());
    this.hemi = new THREE.HemisphereLight(0x8fb0e0, 0x2e2620, 0.9);
    this.sun = new THREE.DirectionalLight(0xffc38a, 2.8);
    this.fill = new THREE.DirectionalLight(0x6f8fd8, 0.55);
    this.scene.add(this.hemi, this.sun, this.sun.target, this.fill);
    this.sun.shadow.camera.layers.enable(2); // first-person body casts onto the world only
    this.footShade = new FootShade(this.scene);
    this.lamps = [];
    const urlMap = new URLSearchParams(location.search).get('map');
    if (urlMap && MAPS[urlMap]) this.settings.map = urlMap;
    if(new URLSearchParams(location.search).get('mode')==='undercover')this.settings.mode='undercover';

    this.camera = new THREE.PerspectiveCamera(this.settings.fov || 75, 1, 0.03, 400);
    this.camera.layers.enable(1);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    this.paintMarks = new PaintMarks(1600);
    this.scene.add(this.paintMarks.mesh);
    // the whole floor keeps every splat (the rectangle follows the map, see setArena)
    this.paintLayer = new PaintLayer(this.renderer, { minX: -30.5, maxX: 30.5, minZ: -20.5, maxZ: 20.5 }, 2048);
    this.fx = new PaintSplat(this.scene, this.paintMarks, this.fxRng, this.paintLayer);
    this.tracers = new Tracers(this.scene);
    this.grenadeView = new GrenadeView(this.scene);
    this.pickupView = new PickupView(this.scene);
    this.viewModel = new ViewModel(this.camera, this.mats);
    this.lampRig = new LampRig(this.scene);
    this.flashLights = new FlashLights(this.scene, 4);   // muzzle flashes, paint hits, grenade bursts
    this.vestLights = new VestLights(this.scene, 2);     // LED vests light their surroundings (dark maps)
    this.atmosphere = new Atmosphere();
    this.envProbe = new EnvProbe(this.renderer, this.scene);   // live reflections
    this.gear = { flash: false, head: false, laser: false };   // weapon light (F), head lamp (H), laser (L)
    this.audio = new GameAudio();
    this.audio.lite = this.touch;   // phones: the music master keeps its rooms short
    this.audio.music = new Music(this.audio);
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden)this.audio.music.update(0,false);
    });
    this.audio.setVolume(this.settings.volume);
    this.audio.setMuted(this.settings.muted);
    this.music = new DynamicMusic(this.audio, { lite: this.touch, score: this.audio.music });
    this.music.setVolume(this.settings.music ?? 0.65);

    // --- input / UI
    this.input = new Input();
    this.input.mouseSensitivity = this.settings.mouse;
    this.input.touchSensitivity = this.settings.touchSens;
    this.input.invertY = this.settings.invertY;
    this.input.setBindings(this.settings.keys);
    this.input.attachDesktop(window, this.renderer.domElement);
    this.ui = document.createElement('div');
    this.ui.className = 'ui-root';
    container.appendChild(this.ui);
    this.hud = new HUD(this.ui);
    this.hud.showPerf = this.settings.perfHud ?? !this.touch;
    this.touchUI = new TouchControls(this.input, this.ui);
    this.touchUI.setVisible(this.touch);
    this.rewardView = new StreakView(this);
    this.caseView = new CaseView(this);
    this.touchUI.setScale(this.settings.touchScale);
    if (this.touch) this.hud.setHint(false);
    this.options = new Options(this.ui, {
      quality: this.quality, input: this.input, touch: this.touchUI, hud: this.hud, audio: this.audio, music: this.music, settings: this.settings, device: this.device,
      onRules: (r) => { if (this.sim?.net) this.sim.configure(r); else this.newMatch(); },
      onFps: (n) => { this.loop.fpsLimit = n; },
      onClose: () => { this.paused = false; this.input.enabled = true; },
      onChange: () => this.applyQuality(),
      onBots: (n) => { if (this.sim?.net) this.sim.configure({ bots: n }); else this.newMatch(); },
      onTeamSize: (n) => { if (this.sim?.net) this.sim.configure({ teamSize: n }); else this.newMatch(); },
      onDifficulty: (lvl) => this.sim.setDifficulty(lvl),
      onMap: (id) => { this.startMap?.(id); if (this.sim?.net) this.sim.configure({ map: id }); else this.loadArena(id); },
      getMap: () => this.sim?.map,
      getRevives: () => this.sim?.revives,
      onMode: (m) => { this.startMode?.(m); if (this.sim?.net) this.sim.configure({ mode: m, caseSize:this.settings.caseSize }); else this.newMatch(); },
      getMode: () => this.sim?.mode,
      onMenu: () => this.showMainMenu(),
      isGuest: () => !!this.sim?.net && !this.sim.isHost,
    });
    this.menuBtn = document.createElement('button');
    this.menuBtn.className = 'menu-btn';
    this.menuBtn.textContent = '☰';
    this.menuBtn.addEventListener('click', () => this.openOptions());
    this.menuBtn.addEventListener('touchstart', (e) => { e.stopPropagation(); e.preventDefault(); this.openOptions(); }, { passive: false });
    this.ui.appendChild(this.menuBtn);
    this.buildStartScreen();
    this.buildRotatePrompt();
    window.addEventListener('keydown', (e) => {
      this.audio.unlock();
      if (e.code === 'Escape') { if (this.options.visible) this.options.hide(true); else if (!this.startEl) this.openOptions(); }
      if (e.code === 'F3') { this.hud.showAI = !this.hud.showAI; e.preventDefault(); }
    });
    // Include the menu, name field and map cards in the first audio gesture.
    window.addEventListener('pointerdown', () => this.audio.unlock(), true);
    window.addEventListener('touchend', () => this.audio.unlock(), true);
    document.addEventListener('pointerlockchange', () => this.hud.setHint(!document.pointerLockElement && !this.touch && !this.startEl));

    this.perf = new Perf(240);
    this.clock = new Clock();
    this.loop = new Loop({ step: (dt) => this.step(dt), render: (a, dt) => this.render(a, dt), clock: this.clock });
    this.loop.fpsLimit = this.settings.fpsLimit || 0;
    this.paused = !autostart;
    this.netUrl = new URLSearchParams(location.search).get('net') || netUrl();
    this.pendingEdges = {};
    this.prev = {};      // previous player state for audio/POV edge detection
    this.camKick = 0;
    this.newMatch();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.ready = true;
    this.applyQuality();
    this.api = this.createApi();
    if (autostart) this.enter();
  }

  // ---------------------------------------------------------------- match setup
  get meId() { return this.sim.meId ?? 0; }
  get me() { return this.sim.players[this.meId]; }

  // Local match (solo): co-op vs 1-6 bots (or n against n with bot teammates), or free-for-all (4 players, 12 on large maps).
  newMatch() {
    this.loadToken = null;
    this.leaveNet(false);
    this.attachSim(this.localSim());
  }

  localSim() {
    const st = this.settings;
    const sim = new Sim({ seed: this.seed, tagSeed: this.seed + this.matchIndex++, bots: st.bots, teamSize: st.teamSize, difficulty: st.difficulty, mode: st.mode, caseSize:st.caseSize, map: st.map, hitMode: st.hitMode, powerups: st.powerups, revives: st.revives, humans: [{ name: 'You' }] });
    for (const c of sim.ai) c.frozen = !this.aiEnabled;
    return sim;
  }

  // Let the browser present each stage before heavier synchronous work.
  loadingArt(id) {
    if (this.loadingImage?.id === id) return this.loadingImage;
    const image = new Image();
    image.decoding = 'async';
    image.src = 'assets/maps/loading/' + id + '.webp';
    return this.loadingImage = {id, image, ready:image.decode().then(()=>true,()=>false)};
  }

  async loadArena(id, client = null, welcome = null) {
    const build = () => client ? new NetSim(client,welcome) : this.localSim();
    const token = this.loadToken = {};
    if (this.sim.map === id) {
      this.loadToken = null;
      if (client) this.attachSim(build());
      return;
    }
    const overlay = document.createElement('div');
    overlay.className = 'arena-load';
    overlay.innerHTML = '<div><small>LOADING MAP</small><h2></h2><progress max="3" value="0"></progress><span role="status"></span></div>';
    overlay.querySelector('h2').textContent = MAPS[id].name;
    const art = this.loadingArt(id);
    overlay.style.backgroundImage = 'url("assets/maps/'+id+'.jpg")';
    art.ready.then(ok=>{
      if(ok && this.loadToken===token)overlay.style.backgroundImage='url("'+art.image.src+'")';
    });
    this.ui.append(overlay);
    const stage = async (value,label) => {
      overlay.querySelector('progress').value = value;
      overlay.querySelector('span').textContent = label;
      if (!document.hidden) await new Promise(resolve => {
        const timeout = setTimeout(resolve,250);
        requestAnimationFrame(()=>requestAnimationFrame(()=>{clearTimeout(timeout);resolve();}));
      });
      return token === this.loadToken && (!client || client === this.net);
    };
    try {
      await Promise.race([art.ready,new Promise(resolve=>setTimeout(resolve,900))]);
      if (!await stage(0,'Preparing field')) return;
      const sim = build();
      if (!await stage(1,'Building scenery')) return;
      this.attachSim(sim);
      if (!await stage(2,'Preparing models and effects')) return;
      await stage(3,'Ready');
    } finally {
      if (token === this.loadToken) this.loadToken = null;
      overlay.remove();
    }
  }

  attachSim(sim) {
    if (this.views) for (const v of this.views) v?.dispose(this.scene);
    // empty before setArena: a new weapon kit must not build views of its own for this sim
    // (they would be dropped here without being freed and stand around in the scene)
    this.views = [];
    this.sim = sim;
    this.pickupView.setMap(sim.map);
    this.hud.itemTheme=themeFor(sim.map);
    this.setArena(sim.arena);
    sim.onRoster = () => this.syncViews();
    this.syncViews();
    this.renderWarmupPending = true; // new player models even when the arena is reused
    this.paintMarks.clear(); this.paintLayer.clear(); this.fx.clear(); this.tracers.clear(); this.grenadeView.clear(); this.pickupView.clear();
    this.look = { yaw: this.me.yaw, pitch: 0, dx: 0, dy: 0 };
    this.stepDist = new Map();
    this.doorState = new WeakMap();
    this.prev = {};
    this.bindSimEvents();
    this.hud.setMode(sim.mode, sim.net ? sim.code : null);
    if (this.options?.visible) this.options.sync();
    if (this.onMatch) this.onMatch(sim);
  }

  // Builds the view of the sim's map (if it is not the one shown) with its lights and atmosphere.
  setArena(arena) {
    if (this.arenaView?.userData.map === arena.map) return;
    this.music.setMap(arena.map, isDarkMap(arena.map));
    this.musicSense=null;
    if (this.arenaView) { this.scene.remove(this.arenaView); disposeView(this.arenaView); }
    this.arenaView = buildArenaView(arena, this.mats);
    this.scene.add(this.arenaView);
    const F = arena.field;
    this.paintLayer.setRect({ minX: -F.halfX - 0.5, maxX: F.halfX + 0.5, minZ: -F.halfZ - 0.5, maxZ: F.halfZ + 0.5 }, arena.occluders.boxes);
    for (const m of this.arenaView.userData.paintable) {
      this.paintLayer.apply(m);
      this.envProbe.smooth(m);
    }
    // Matte terrain can update less often, keep glossy floors and water responsive.
    this.probeInterval = ['yard', 'stadium', 'forest', 'shrine', 'voxel', 'manor', 'starship'].includes(arena.map) ? 2 : 1;
    this.atmosphere.apply(this.arenaView);
    this.applyEnv(this.arenaView.userData.env);
    this.setWeaponStyle(this.arenaView.userData.weapons || this.sim.arena?.kit || 'gun');
    if (this.ready) this.applyQuality();
  }

  applyEnv(env) {
    this.env = env;
    this.scene.background = new THREE.Color(env.background);
    this.scene.fog = env.fog ? new THREE.Fog(env.fog.color, env.fog.near, env.fog.far) : null;
    this.camera.far = env.far ?? 400;   // a big map may need to see further than the default
    this.camera.updateProjectionMatrix();
    this.renderer.toneMappingExposure = env.exposure ?? 1;
    this.hemi.color.set(env.hemi.sky); this.hemi.groundColor.set(env.hemi.ground); this.hemi.intensity = env.hemi.intensity;
    const s = env.sun;
    this.sun.color.set(s.color); this.sun.intensity = s.intensity;
    this.sun.position.copy(s.dir).multiplyScalar(s.dist);
    const sc = this.sun.shadow.camera;
    [sc.left, sc.right, sc.top, sc.bottom] = s.box; sc.near = s.near; sc.far = s.far;
    sc.updateProjectionMatrix();
    this.sun.shadow.bias = s.bias; this.sun.shadow.normalBias = s.normalBias;
    this.fill.color.set(env.fill.color); this.fill.intensity = env.fill.intensity; this.fill.position.set(...env.fill.pos);
    this.fill.visible = env.fill.intensity > 0;
    for (const l of this.lamps) this.scene.remove(l);
    this.lamps = env.lamps.map((d) => { const l = new THREE.PointLight(d.color, d.intensity, d.dist, 2); l.position.copy(d.pos); this.scene.add(l); return l; });
    env.live = this.lamps;   // the map's update() may animate them (flickering fires)
    this.paintMarks.setAmbient?.(env.decalAmbient ?? 1);
    this.flashLights?.clear();
    if (this.envProbe) {
      this.envProbe.intensity = env.reflections ?? 0.46;
      this.envProbe.primed = false;
    }   // new map: capture the whole cube again
  }

  // Paint markers, or wands on the wizard map: first person, characters, HUD names, bolts, sounds.
  setWeaponStyle(style) {
    if (style === this.weaponStyle) return;
    this.weaponStyle = style;
    this.viewModel.setStyle(style);
    this.pickupView?.setStyle(style);
    this.hud.setWeaponStyle(style);
    this.tracers.setStyle(style === 'wand' ? 'spell' : style === 'blaster' || style === 'pulse' ? 'laser' : 'gun');
    if (this.views?.length) {   // characters carry the other weapons now
      for (const v of this.views) v?.dispose(this.scene);
      this.views = [];
      this.syncViews();
    }
  }

  // One character view per player id (players can join a running online match).
  syncViews() {
    const ffa = this.sim.mode !== 'coop';
    this.sim.players.forEach((p, i) => {
      if (this.views[i] && this.views[i].ffa !== ffa) { this.views[i].dispose(this.scene); this.views[i] = null; }   // vest colours differ
      if (!p || this.views[i]) return;
      const v = new CharacterView(p, this.mats, this.weaponStyle, { ffa, map:this.sim.map });
      v.ffa = ffa;
      v.actorId = p.id;
      this.scene.add(v.root);
      this.scene.add(v.paint);
      this.views[i] = v;
    });
  }

  bindSimEvents() {
    const ev = this.sim.events;
    const isMe = (a) => a === this.me;
    const at = (a) => (isMe(a) ? null : a.pos.clone().setY(a.pos.y + 1.2));
    const ffa = this.sim.mode === 'ffa';
    const CUE = { wand: 'spell', blaster: 'blaster', pulse: 'pulse' };
    const near = (p, r) => p.distanceToSquared(this.camera.position) < r * r;
    const music = this.music;
    const paintImpact = (ball,point,surface) => {
      if (!ball || ball.volley?.sounded) return;
      if (ball.volley) ball.volley.sounded = true;
      if (!near(point,55)) return;
      if(ball.owner!==this.me && this.me.alive && point.distanceToSquared(this.me.eye())<4**2 &&
         this.sim.occ.lineOfSight(this.me.eye(),point))this.audio.music.alert(.73);
      const voice = CUE[this.weaponStyle] || 'shot';
      this.audio.play(voice+'_'+(ball.weaponId || 'auto'),{pos:point,surface,gain:isMe(ball.owner)?1.05:.9});
      if(surface!=='cloth')this.audio.play('splat',{pos:point,surface,gain:surface==='water'?.45:.24});
    };
    ev.on('shot', (e) => {
      if(!this.paused && !this.startEl)this.audio.music.shot(this.sim,this.me,e);
      // Multiple pellets carry one sound, located at the first contact.
      if(e.extra?.length && e.ball){
        const volley=e.ball.volley={sounded:false};
        for(const pellet of e.extra)pellet.ball.volley=volley;
      }
      if (isMe(e.actor)) music.event('myShot');
      else if (this.me.alive && e.actor.team !== this.me.team) {
        const d = e.actor.pos.distanceTo(this.me.pos);
        if (d < 30) music.event('enemyShot', 1 - d / 30);
      }
      // muzzle flash: lights the shooter, the weapon and what is around for a moment
      const a = e.actor, f = a.forward(new THREE.Vector3());
      const p = a.eye(new THREE.Vector3()).addScaledVector(f, isMe(a) ? 0.9 : 0.7).add(new THREE.Vector3(0, -0.12, 0));
      if (near(p, 45)) this.flashLights.flash(p, this.weaponStyle === 'gun' ? 0xffc27a : a.color, 9, 7, 0.07);
    });
    ev.on('swing', (e) => { if (isMe(e.actor)) music.event('myShot'); this.audio.play('bladeSwing', { pos: at(e.actor), gain: isMe(e.actor) ? 0.8 : 1 }); if (e.hit) this.audio.play('bladeHit', { pos: at(e.actor) }); });
    ev.on('deflect', (e) => {
      this.audio.play(e.clash ? 'bladeClash' : 'deflect', { pos: e.point });
      this.tracers.fading.push({ a: e.point.clone(), b: e.point.clone().addScaledVector(e.dir, 0.7), color: 0xfff0c0, life: 0.22 });
    });
    const inWater = (p) => p.y < 0.3 && (this.sim.arena.waterAt?.(p.x, p.z) || 0) > 0.03;
    ev.on('splat', (e) => {
      if (e.box?.door) this.fx.burst(e.point, e.normal, e.color, 0.8);   // sliding doors keep no paint
      else if (e.normal.y > 0.7 && inWater(e.point)) this.fx.burst(e.point.clone().setY(0.08), e.normal, 0xd8ecf0, 0.9);   // paint in the sea splashes away
      else this.fx.world(e.point, e.normal, e.color, e);
      if (e.ball) { this.tracers.onImpact(e.ball, e.point); paintImpact(e.ball,e.point,contactSurface(this.sim,e.point,e.box,e.normal.y>.65)); }
      if (e.ball && near(e.point, 25)) this.flashLights.flash(e.point.clone().addScaledVector(e.normal, 0.25), e.color, 2.5, 3, 0.16);   // paint pop
    });
    ev.on('hit', (e) => {
      this.tracers.onImpact(e.ball, e.point);
      paintImpact(e.ball,e.point,'cloth');
    });
    ev.on('elimination', (e) => {
      const nade = e.zone === 'grenade';
      const view = this.views[e.target.id];
      if (view) this.fx.character(view, e.point, e.shooter.color, { scale: nade ? 1.3 : 1, blobs: nade ? 6 : 3 });
      if(e.zone==='penalty'){
        if(isMe(e.target)){this.audio.play('out');this.hud.banner('REMOVED FROM ROUND',3,'TWO FRIENDLY ELIMINATIONS','bad');}
        return;
      }
      if(isMe(e.shooter) && (e.friendly || this.sim.caseState?.lastMistake===e.target.id)){
        this.hud.banner('FRIENDLY FIRE',2.4,'8 S LOCK · NEXT MISTAKE ENDS YOUR ROUND','bad');
        return;
      }
      if (isMe(e.shooter) && !isMe(e.target)) music.event('kill');
      if (isMe(e.target)) music.event(e.target.downed ? 'down' : 'out');
      else if (!ffa && e.target.team === this.me.team) music.event('allyDown');
      if (isMe(e.shooter) && !isMe(e.target)) {
        this.hud.hitMarker(true); this.audio.play('hitmarker'); this.audio.play('elim');
        const k = this.sim.points.kills?.[this.meId] ?? 0;
        const sub = ffa ? `${k} / ${this.sim.points.target} KILLS` : e.zone === 'head' ? 'HEADSHOT +150' : nade ? 'GRENADE +75' : e.zone === 'trap' ? 'TRAP +100' : 'ELIMINATION +100';
        this.hud.banner(`${e.target.name.toUpperCase()} OUT`, 1.6, sub, 'good');
      }
      if (isMe(e.target)) { this.audio.play('out'); this.hud.banner(e.target.downed ? 'DOWNED' : 'ELIMINATED', 2.4, isMe(e.shooter) ? 'OWN GRENADE' : e.zone === 'trap' ? `TRAP SET BY ${e.shooter.name.toUpperCase()}` : `PAINTED BY ${e.shooter.name.toUpperCase()}`, 'bad'); if (!isMe(e.shooter)) this.hud.direction(this.angleTo(e.shooter.pos), true); }
    });
    // secrets (world/Secrets.js): a passage opens, a trap creaks, then goes off
    const mid = (a, b) => a.clone().add(b).multiplyScalar(0.5);
    ev.on('secretOpen', (e) => {
      const c = mid(e.passage.box.min, e.passage.box.max);
      this.audio.play('slide', { pos: c, gain: 1.6 });
      this.flashLights.flash(c.setY(1.4), 0xffe2a8, 30, 9, 0.5);
      if (isMe(e.by)) this.hud.banner('SECRET', 1.4, 'A PASSAGE OPENS', 'gold');
    });
    ev.on('trapWarn', (e) => {
      const c = mid(e.trap.min, e.trap.max);
      this.audio.play('creak', { pos: c, gain: 1.6 });
      if (isMe(e.by)) this.hud.banner('TRAP SET', 0.9, 'STAND CLEAR OF THE AREA');
      else if (this.me.alive && this.me.team !== e.by.team && this.sim.secrets.inArea(e.trap, this.me)) { music.event('threat'); this.hud.banner('WATCH OUT', 0.8, ({pit:'MOVE OFF THE HATCH',fall:'CLEAR THE DROP ZONE',burst:'PAINT BURST',cloud:'SPORE CLOUD'})[e.trap.kind], 'bad'); }
    });
    ev.on('trapFire', (e) => {
      const c = e.trap.kind === 'fall' ? mid(e.trap.min, e.trap.max) : e.trap.pos.clone();
      this.audio.play(e.trap.kind === 'fall' ? 'land' : 'smokePop', { pos: c, gain: 2.2 });
      if (e.trap.kind === 'fall' || e.trap.kind === 'pit') this.flashLights.flash(c.setY(c.y + 0.5), 0xffd9a0, 60, 14, 0.35);   // dust and sparks
    });
    ev.on('bounce', (e) => {
      if(isMe(e.target))this.audio.music.alert(.82);
      this.fx.burst(e.point, new THREE.Vector3(0, 1, 0), e.shooter.color, 0.6);
      this.audio.play('bounce', { pos: e.point });
      if (isMe(e.shooter) && !isMe(e.target)) { this.hud.hitMarker(false); this.hud.banner('BOUNCE', 0.7, 'BALL DID NOT BREAK'); }
      if (isMe(e.target)) { this.hud.banner('LUCKY', 0.9, 'IT BOUNCED'); music.event('shotAt'); }
    });
    ev.on('shieldBlock', (e) => {
      if(isMe(e.target))this.audio.music.alert(.88);
      this.fx.burst(e.point, new THREE.Vector3(0, 1, 0), 0x9fe8ff, 0.8);
      this.audio.play('shield', { pos: e.point, gain: 0.6 });
      if (isMe(e.target)) music.event('shotAt');
      if (isMe(e.shooter)) this.hud.banner('SHIELDED', 0.7, 'SPAWN PROTECTION');
    });
    ev.on('roundStart', (e) => {
      if (ffa) this.hud.banner('FREE FOR ALL', 1.8, `FIRST TO ${this.sim.points.target} KILLS`, 'gold');
      else this.hud.banner(`ROUND ${String(e.round).padStart(2, '0')}`, 1.6, 'MATCH LIVE · 5 S SPAWN SHIELD', 'gold');
      this.audio.play('round');
      music.event('roundStart');
      for (const v of this.views) v?.clearSplats();   // character paint is washed off; the yard keeps its paint
      this.tracers.clear(); this.grenadeView.clear();
      this.envProbe.primed = false;   // refresh all faces at the new spawn
      this.look.yaw = this.me.yaw; this.look.pitch = 0;
    });
    ev.on('respawn', (e) => {
      if (!isMe(e.actor)) return;
      this.look.yaw = e.actor.yaw; this.look.pitch = 0;
      this.views[this.meId]?.clearSplats();
    });
    ev.on('roundEnd', (e) => {
      this.fanfareUntil=performance.now()+2300;
      if(this.sim.mode==='undercover'){
        const state=this.sim.caseState || this.sim.caseGame.view(this.me);
        this.audio.play((state.role==='traitor')===!!e.winner?'victory':'defeat');
        return;
      }
      const mine = this.me.team;
      music.event(e.winner === mine ? 'roundWon' : e.winner === 1 - mine ? 'roundLost' : 'draw');
      this.audio.play(e.winner === mine ? 'victory' : e.winner === 1-mine ? 'defeat' : 'draw');
      if (e.winner === mine) this.hud.banner('ROUND WON', 2.6, mine === 0 ? 'ALPHA TAKES IT' : 'BRAVO TAKES IT', 'good');
      else if (e.winner === 1 - mine) this.hud.banner('ROUND LOST', 2.6, mine === 1 ? 'ALPHA TAKES IT' : 'BRAVO TAKES IT', 'bad');
      else this.hud.banner('DRAW', 2.6, e.timeout ? 'TIME LIMIT' : 'TRADE', 'gold');
    });
    ev.on('matchEnd', (e) => {
      const won = isMe(e.winner);
      music.event(won ? 'matchWon' : 'matchLost');
      this.hud.banner(won ? 'YOU WIN' : `${e.winner.name.toUpperCase()} WINS`, 5.5, `${this.sim.points.target} KILLS · NEXT MATCH IN 6 S`, won ? 'good' : 'bad');
      this.audio.play(won ? 'victory' : 'defeat');
    });
    ev.on('damage', (e) => {
      if(isMe(e.target))this.audio.music.alert(1);
      if (isMe(e.shooter) && !isMe(e.target)) { this.hud.hitMarker(false); this.audio.play('hitmarker'); music.event('myHit'); }
      if (isMe(e.target)) { this.audio.play('hurt'); music.setThreatDir(this.angleTo(e.shooter.pos)); music.event('hurt', 0.5 + (e.amount || 0) / 60); this.hud.direction(this.angleTo(e.shooter.pos), true); }
      const view = this.views[e.target.id];
      if (view && e.zone !== 'grenade') this.fx.character(view, e.point, e.shooter.color, { scale: 0.7, blobs: 1 });
    });
    ev.on('armorBreak', (e) => {
      this.fx.burst(e.point, new THREE.Vector3(0, 1, 0), 0x7ec8ff, 0.8);
      this.audio.play('armorBreak', { pos: e.point });
      if (isMe(e.shooter) && !isMe(e.target)) this.hud.banner('ARMOR', 0.8, 'THEIR ARMOR TOOK IT');
      if (isMe(e.target)) { this.hud.banner('ARMOR BROKEN', 1.2, 'THAT WAS CLOSE', 'bad'); music.event('hurt', 0.7); }
    });
    ev.on('pickup', (e) => {
      this.audio.play('pickup', { pos: isMe(e.actor) ? null : e.actor.pos });
      this.pickupView?.flash(e.spot);
      if (isMe(e.actor)) {
        const k = e.type === 'jetpack' && this.weaponStyle === 'wand' ? 'broom' : e.type;
        const sub = { jetpack: 'HOLD SPACE TO FLY', broom: 'HOLD SPACE TO FLY', shield: 'NOTHING GETS THROUGH', rapid: 'DOUBLE FIRE RATE', armor: this.sim.hitMode === 'hp' ? '+50 ARMOR' : 'STOPS ONE HIT', supply: 'AMMO, GRENADES & HEALTH' }[k];
        this.hud.banner(this.hud.itemTheme[k] ?? POWER_UI[k].name, 1.4, this.touch && e.type==='jetpack'?'SWIPE UP & HOLD AT RIGHT EDGE':sub, 'gold');
      }
    });
    ev.on('revive', (e) => {
      this.audio.play('revive', { pos: isMe(e.actor) ? null : e.actor.pos });
      if (isMe(e.actor)) music.event('revived');
      if (isMe(e.actor)) this.hud.banner('REVIVED', 1.6, e.by ? `BY ${e.by.name.toUpperCase()}` : '', 'good');
      else if (e.by && isMe(e.by)) this.hud.banner(`${e.actor.name.toUpperCase()} IS BACK`, 1.4, 'REVIVE', 'good');
      this.views[e.actor.id]?.clearSplats();
    });
    ev.on('bleedOut', (e) => { if (isMe(e.actor)) music.event('out'); });
    ev.on('grenadeThrow', (e) => this.audio.play('grenadeThrow', { pos: at(e.owner) }));
    ev.on('grenadeBounce', (e) => this.audio.play('grenadeBounce', { pos: e.point }));
    ev.on('grenadeBurst', (e) => {
      const type = e.type || 'splat';
      this.grenadeView.burst(e.pos, e.color, type, e.floor);
      const L = { splat: [e.color, 55, 12, 0.45], flash: [0xffffff, 160, 18, 0.5], freeze: [0x9fe8ff, 45, 11, 0.5], smoke: [0xc8c8c8, 8, 6, 0.3] }[type] || [e.color, 40, 10, 0.4];
      this.flashLights.flash(e.pos.clone().setY(e.pos.y + 0.5), ...L);
      if (type === 'splat' && inWater(e.pos)) for (let i = 0; i < 3; i++) this.fx.burst(e.pos.clone().setY(0.08), new THREE.Vector3(0, 1, 0), 0xd8ecf0, 2.2);
      else if (type === 'splat') {
        if (Math.abs(e.floor ?? 0)<.1) this.fx.pool(e.pos, e.color, 2.2);
        for (let i = 0; i < 3; i++) this.fx.burst(e.pos, new THREE.Vector3(0, 1, 0), e.color, 2.2);
      }
      this.audio.play({ splat: 'grenadeBurst', smoke: 'smokePop', flash: 'flashBang', freeze: 'freezeBurst' }[type], { pos: e.pos });
      const dm = this.me.alive ? e.pos.distanceTo(this.me.pos) : 99;
      if (dm < 9) music.event('blast', 1 - dm / 9);
    });
  }

  // ---------------------------------------------------------------- online play
  // Creates (code = null) or joins (4-digit code) an online match on this game's own server.
  async goOnline({ code = null, name = this.settings.name } = {}) {
    const client = new NetClient(this.netUrl);
    await client.connect();
    const ans = client.wait(['welcome', 'error']);
    if (code) client.send({ t: 'join', code: String(code), name });
    else client.send({ t: 'create', name, mode: this.settings.mode, caseSize:this.settings.caseSize, bots: this.settings.bots, teamSize: this.settings.teamSize, difficulty: this.settings.difficulty, map: this.settings.map, hitMode: this.settings.hitMode, powerups: this.settings.powerups, revives: this.settings.revives });
    const m = await ans;
    if (m.t === 'error') { client.close(); throw new Error(m.msg); }
    this.leaveNet(false);
    this.net = client;
    // the host's settings changes (bots, mode, difficulty) restart the match for everyone
    client.on('welcome', (w) => {
      if (this.net === client) this.loadArena(w.map,client,w);
    });
    client.on('close', () => { if (this.net === client) { this.net = null; this.hud.banner('DISCONNECTED', 4, 'BACK TO SOLO PLAY', 'bad'); this.newMatch(); } });
    client.on('error', (e) => this.hud.banner('ONLINE', 2.5, String(e.msg).toUpperCase(), 'bad'));
    await this.loadArena(m.map,client,m);
    return m.code;
  }

  leaveNet(rebuild = true) {
    if (!this.net) return;
    const c = this.net;
    this.net = null;
    c.close();
    if (rebuild) this.newMatch();
  }

  // ---------------------------------------------------------------- UI pieces
  buildStartScreen() {
    const el = document.createElement('div');
    el.className = 'start';
    const st = this.settings;
    el.innerHTML = `
      <div class="panel">
        <div class="head">

          <h1>PAINT <em>YARD</em></h1>

        </div>
        <details class="keys"><summary>Controls</summary><div class="bindings">${this.touch ? `
          <div><b>LEFT STICK</b>move · full push sprints</div><div><b>DRAG RIGHT</b>look around</div><div><b>FIRE</b>hold · drag to aim</div><div><b>AIM</b>sights on / off</div>
          <div><b>JUMP</b>swipe up at right edge · hold to fly</div><div><b>CLIMB</b>push forward at ledges</div><div><b>SWIPE STICK DOWN</b>slide out of a sprint</div><div><b>GRENADE</b>tap to throw · hold &amp; swipe to select</div><div><b>LIGHTS</b>hold &amp; swipe · down toggles all</div><div><b>LEAN</b>drag aim left or right</div>` : `
          <div><b>WASD</b>move</div><div><b>SHIFT</b>sprint</div><div><b>C / CTRL</b>crouch · slide</div><div><b>SPACE</b>jump · climb</div>
          <div><b>LMB</b>fire</div><div><b>RMB</b>sights</div><div><b>G</b>paint grenade</div><div><b>1 2 3</b>markers</div>`}
          <div><b>${this.touch ? 'STREAKS' : '4 · 5 · 6'}</b>3 radar · 5 pursuit · 7 paint rain</div>
          <div><b>${this.touch ? 'COUNTER' : '7 · COUNTER'}</b>disable enemy radar</div>
        </div></details>
        <div class="ctl">
        <div class="row modes">
          <button data-mode="coop">TEAM VS BOTS<small>1–4 players · rounds</small></button>
          <button data-mode="ffa">FREE FOR ALL<small>4–12 players · first to 20</small></button>
          <button data-mode="undercover">UNDERCOVER<small>4–8 · hidden roles</small></button>
        </div>
        <div class="row opts">
          <label data-show="coop">BOTS<select data-start="bots">${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}">${n}</option>`).join('')}</select></label>
          <label data-show="coop">TEAM SIZE<select data-start="teamSize"><option value="0">CLASSIC</option>${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}">${n} VS ${n}</option>`).join('')}</select></label>
          <label data-show="undercover">PLAYERS<select data-start="caseSize">${[4,5,6,7,8].map(n=>'<option>'+n+'</option>').join('')}</select></label>
          <label>NAME<input data-start="name" maxlength="12" spellcheck="false" autocomplete="off"></label>
        </div>
        <small data-show="undercover" class="case-rule">${this.touch?"Tap your role to open the case file":"B · Case file & shop   /   I · Inspect"} · Bots fill empty seats</small>
        <label class="revive-option" data-show="coop"><input type="checkbox" data-start="revives"> Teammate revives</label>
        <div class="row">
          <button data-start="go">${this.touch ? 'PLAY SOLO' : 'PLAY SOLO'}</button>
          <button data-start="host" class="alt">HOST ONLINE</button>
        </div>
        <div class="row join">
          <input data-start="code" inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="CODE" autocomplete="off">
          <button data-start="join" class="alt">JOIN</button>
        </div>
        <div class="status" data-start="status"></div>
        </div>
        <div class="mapcol">
          <div class="label">Choose a field <b data-start="chosen"></b></div>
          <div class="maps">${MAP_IDS.map((id) => `<button data-map="${id}" title="${MAPS[id].name}"><img src="assets/maps/${id}.jpg" alt="" decoding="async" fetchpriority="low" draggable="false"><span>${MAPS[id].name}${MAPS[id].large ? '<small>LARGE · 8–12 PLAYERS</small>' : ''}</span></button>`).join('')}</div>
        </div>
      </div>`;
    this.ui.appendChild(el);
    this.startEl = el;
    const $ = (k) => el.querySelector(`[data-start="${k}"]`);
    const sel = $('bots'), teams = $('teamSize'), name = $('name'), code = $('code'), status = $('status');
    sel.value = String(Math.min(6, st.bots));
    teams.value = String(st.teamSize || 0);
    sel.disabled = !!st.teamSize;   // with a team size the opponents are as many as the team
    name.value = st.name || '';
    $('revives').checked = st.revives !== false;
    $('revives').onchange = e => { st.revives = e.target.checked; saveSettings(st); this.newMatch(); };
    const setMode = (m) => {
      st.mode = m; saveSettings(st);
      for(const size of el.querySelectorAll('[data-map] small'))size.textContent=m==='undercover'?'LARGE · 4–8 PLAYERS':'LARGE · 8–12 PLAYERS';
      for (const b of el.querySelectorAll('[data-mode]')) b.classList.toggle('on', b.dataset.mode === m);
      for (const x of el.querySelectorAll('[data-show]')) x.style.display = x.dataset.show === m ? '' : 'none';
    };
    $('caseSize').value=String(st.caseSize||6);
    $('caseSize').onchange=e=>{st.caseSize=Number(e.target.value);saveSettings(st);this.newMatch();};
    setMode(st.mode || 'coop');
    this.startMode = setMode;
    for (const b of el.querySelectorAll('[data-mode]')) b.addEventListener('click', () => { setMode(b.dataset.mode); this.newMatch(); });
    const setMap = (id) => {
      st.map = mapId(id); saveSettings(st);
      $('chosen').textContent = MAPS[st.map].name;
      el.style.setProperty('--field','url("assets/maps/'+st.map+'.jpg")');
      for (const b of el.querySelectorAll('[data-map]')) b.classList.toggle('on', b.dataset.map === st.map);
    };
    setMap(st.map);
    this.startMap = setMap;
    for (const b of el.querySelectorAll('[data-map]')) b.addEventListener('click', () => { setMap(b.dataset.map); this.loadArena(st.map); });
    sel.addEventListener('change', () => { st.bots = Number(sel.value); saveSettings(st); this.newMatch(); });
    teams.addEventListener('change', () => { st.teamSize = Number(teams.value); sel.disabled = !!st.teamSize; saveSettings(st); this.newMatch(); });
    name.addEventListener('change', () => { st.name = name.value.trim().slice(0, 12); saveSettings(st); });
    code.addEventListener('input', () => { code.value = code.value.replace(/\D/g, '').slice(0, 4); });
    const online = async (c) => {
      st.name = name.value.trim().slice(0, 12) || st.name || ''; saveSettings(st);
      status.textContent = c ? `JOINING ${c} …` : 'CREATING GAME …';
      status.className = 'status';
      try {
        const got = await this.goOnline({ code: c, name: st.name || undefined });
        this.enter(true);
        this.hud.banner(`GAME ${got}`, 5, c ? (this.sim.mode === 'ffa' ? 'JOINED · YOU ENTER IN A MOMENT' : 'JOINED · YOU ENTER AT THE NEXT ROUND') : 'SHARE THIS CODE · FRIENDS ENTER WITH IT', 'gold');
      } catch (err) { status.textContent = String(err.message || err).toUpperCase(); status.className = 'status bad'; }
    };
    const go = (e) => { e.preventDefault(); this.enter(true); };
    $('go').addEventListener('click', go);
    $('host').addEventListener('click', (e) => { e.preventDefault(); online(null); });
    $('join').addEventListener('click', (e) => {
      e.preventDefault();
      if (!/^\d{4}$/.test(code.value)) { status.textContent = 'ENTER THE 4-DIGIT CODE'; status.className = 'status bad'; return; }
      online(code.value);
    });
    code.addEventListener('keydown', (e) => { if (e.key === 'Enter') $('join').click(); });
    el.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    el.addEventListener('keydown', (e) => e.stopPropagation());
    this.hud.setHint(false);
  }

  goFullscreen() {
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req || document.fullscreenElement || document.webkitFullscreenElement) return;
    const now = performance.now();
    if (now - (this.fsAsked || 0) < 400) return;   // one ask per tap (touchend and pointerup both fire)
    this.fsAsked = now;
    try {
      const p = req.call(el, { navigationUI: 'hide' });
      if (p && p.then) p.then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
    } catch { /* not allowed here */ }
  }

  enter(user = false) {
    if (this.startEl) { this.startEl.remove(); this.startEl = null; }
    this.paused = false;
    this.input.enabled = true;
    if (user) {
      this.audio.unlock();
      if (this.touch) {
        this.goFullscreen();
      } else if (!this.input.noPointerLock) {
        try { const p = this.renderer.domElement.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* ignore */ }
      }
    }
    this.hud.setHint(!this.touch && !document.pointerLockElement);
  }

  // Back to the start screen (from the options menu): leaves an online game, so another one can
  // be hosted or joined, or a different map and mode picked.
  showMainMenu() {
    this.options.hide();
    if (this.net) this.leaveNet();
    if (document.pointerLockElement) document.exitPointerLock();
    this.paused = true;
    this.touchUI.reset();
    this.input.enabled = false;
    this.input.held.clear();
    if (!this.startEl) this.buildStartScreen();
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

  start() {
    this.loop.start();
    if(!this.audio.muted && this.audio.music.volume)this.audio.unlock();
    // Use the audio clock independently of the 3D frame rate.
    this.musicTimer ??= window.setInterval(()=>this.tickScore(),65);
  }

  tickScore(){
    const {music,ctx}=this.audio;
    if(!ctx || ctx.state!=='running')return;
    const now=ctx.currentTime;
    const dt=Math.max(0,now-(this.musicClock??now));
    this.musicClock=now;
    const menu=!!this.startEl;
    const playing=!document.hidden && this.loop.running;
    const sim=this.sim, me=this.me;
    music.select(menu?'menu':sim.map);
    if(playing && me)this.updateMusic(me,Math.min(dt,.25));
    const active=playing&&!menu&&!this.paused&&!this.loadToken;
    if(active && music.volume && !this.audio.muted){
      music.sense(sim,me);
      music.alert(this.music.scoreLevel());
    }
    const speech=this.caseView?.comms;
    const duck=!menu && (!me?.alive || performance.now()<this.fanfareUntil ||
      (speech?.source && !speech.speech.hidden));
    music.update(dt,playing,duck);
  }

  openOptions() {
    this.paused = true;
    this.touchUI.reset();
    this.input.enabled = false;
    this.input.held.clear();
    if (document.pointerLockElement) document.exitPointerLock();
    const box = this.options.el.querySelector('[data-opt="netbox"]');
    if (this.sim.net) {
      const n = this.sim.players.filter((p) => p && p.human && !p.left).length;
      box.innerHTML = `ONLINE GAME <b>${this.sim.code}</b> · ${n}/4 PLAYERS${this.sim.isHost ? ' · YOU HOST' : ''} <button data-net="leave">LEAVE</button>`;
      box.querySelector('[data-net="leave"]').addEventListener('click', () => { this.options.hide(true); this.leaveNet(); });
    } else box.innerHTML = '';
    this.options.show();
  }

  applyQuality() {
    const s = this.quality.settings;
    this.renderer.setPixelRatio(this.quality.pixelRatio(window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = s.shadows;
    this.sun.castShadow = s.shadows;
    // underground the sun only reaches the floor through the grates: without shadows it stays off,
    // unless the map marks the sun as its key light (env.sun.key). Hangar and starship are lit by
    // their sun, so switching shadows off used to darken them by 39 % (mean luminance 49.6 -> 30.2,
    // dark pixels 6.8 -> 19.2 %) at an unchanged exposure -- a shadow budget must not remove light.
    this.sun.visible = s.shadows || !this.env?.sun.needsShadow || !!this.env?.sun.key;
    // Retain the original ambient level on low presets and in enclosed arenas.
    // On sunlit maps let the key light carry more of the exposure.
    const { sun, hemi, fill } = this.env;
    const daylight = ['yard','frost','stadium','sweden','shrine','cove'].includes(this.sim.map);
    this.hemi.intensity = hemi.intensity * (s.shadows ? daylight ? 0.72 : 0.89 : 1);
    this.fill.intensity = fill.intensity * (s.shadows ? daylight ? 0.58 : 0.78 : 1);
    this.sun.intensity = sun.intensity * (s.shadows ? daylight ? 1.09 : 1.04 : 1);
    const shadow = this.sun.shadow;
    const texel = (sun.box[1] - sun.box[0]) / s.shadowSize;
    // Keep PCF softness roughly constant in metres. Large maps need less bias
    // in depth-buffer units, otherwise boots and fence posts lose contact.
    shadow.radius = THREE.MathUtils.clamp((daylight ? 0.06 : 0.075) / texel, 0.85, 2.15);
    shadow.bias = -Math.min(Math.abs(sun.bias), (0.009 + 0.19 * texel) / (sun.far - sun.near));
    shadow.normalBias = Math.min(sun.normalBias, 0.012 + texel * 0.44);
    if (this.sun.shadow.mapSize.x !== s.shadowSize) {
      this.sun.shadow.mapSize.set(s.shadowSize, s.shadowSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.lamps.forEach((l, i) => { l.visible = i < (s.lamps ?? 0); });
    this.flashLights.setCount(s.flashLights ?? 0);
    this.vestLights.setCount(s.vestLights ?? 0);
    this.envProbe.setSize(s.envRes ?? 0, s.envEvery ?? 1);
    this.paintMarks.setMax(s.paintMarks);
    this.paintLayer.setResolution((this.sim?.arena?.large && s.paintResLarge) || s.paintRes || 2048);
    this.viewModel.scope.setSize(s.scopeRes);
    this.renderWarmupPending = true;
    // materials must recompile when shadows / light counts change
    this.scene.traverse((o) => { if (o.material) { const m = Array.isArray(o.material) ? o.material : [o.material]; m.forEach((x) => { x.needsUpdate = true; }); } });
    this.resize();
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth, h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- fixed-step simulation
  step(dt) {
    if (this.loadToken) return;
    const cmd = this.sim.humanCmd;
    if (this.paused) {
      // online matches keep running while the menu is open (the player just stands still)
      if (!this.sim.net) return;
      cmd.moveX = 0; cmd.moveY = 0; cmd.fire = false; cmd.aim = false; cmd.sprint = false; cmd.fly = false; cmd.leanL = false; cmd.leanR = false;
      this.sim.step(dt);
      return;
    }
    cmd.yaw = this.look.yaw;
    cmd.pitch = this.look.pitch;
    const s = this.frameInput || {};
    cmd.moveX = s.moveX || 0; cmd.moveY = s.moveY || 0;
    cmd.fire = !!s.fire || (this.sim.mode!=='undercover' && this.options.autoFire && this.touch && this.crosshairOnEnemy());
    cmd.aim = !!s.aim; cmd.crouch = !!s.crouch; cmd.sprint = !!s.sprint;
    cmd.autoClimb = this.touch;
    cmd.fly = !!s.jumpHeld; cmd.leanL = !!s.leanL; cmd.leanR = !!s.leanR;
    cmd.lefty = this.settings.hand === 'left';
    cmd.flash = this.gear.flash; cmd.head = this.gear.head; cmd.laser = this.gear.laser;
    // edges: deliver once
    const e = this.pendingEdges;
    for (const k of ['reload', 'jump', 'nextWeapon', 'grenade', 'slide', 'scan', 'drone', 'rain', 'intercept']) if (e[k]) { cmd[k] = true; e[k] = false; }
    if (e.weaponSlot >= 0) { cmd.weaponSlot = e.weaponSlot; e.weaponSlot = -1; }
    if (e.nadeType >= 0) { cmd.nadeType = e.nadeType; e.nadeType = -1; }
    this.sim.step(dt);
  }

  crosshairOnEnemy() {
    const me = this.me;
    if (!me.alive) return false;
    const eye = me.eye();
    const fwd = me.forward();
    for (const bot of this.sim.players) {
      if (!bot || bot.netHidden || bot.team === me.team || !bot.alive || bot.shielded(this.sim.time)) continue;
      const c = bot.pos.clone().setY(bot.pos.y + 1.1);
      const to = c.clone().sub(eye);
      const d = to.length();
      if (fwd.angleTo(to) > Math.atan(0.35 / d) + 0.01) continue;
      if (this.sim.occ.lineOfSight(eye, c)) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- per-frame rendering
  // Lamps and lasers of everybody: own ones from the first-person weapon / the camera.
  updateLamps() {
    const sim = this.sim, ems = [];
    const me = this.me;
    if (me?.alive && !this.spec?.free) {
      const k = this.viewModel.kit;
      ems.push({ actor: me, me: true, flash: k?.userData.lampAt || null, laser: k?.userData.laserAt || null, head: null });
    }
    sim.players.forEach((p, i) => {
      const v = this.views[i];
      if (!p || !v || !p.alive || p.left || p.netHidden || !v.root.visible) return;
      if (p === me && !this.spec?.free) return;
      if (!p.flashOn && !p.headOn && !p.laserOn) return;
      v.root.updateMatrixWorld(true);
      ems.push({ actor: p, me: false, ...v.emitters() });
    });
    this.lampRig.update({ map: sim.map, occ: sim.occ, camera: this.camera, emitters: ems });
  }

  // Flash pool, vest glow, and one face of the reflection cube (at the camera).
  updateDynLights(dt) {
    this.flashLights.update(dt);
    const vests = [];
    for (const v of this.views) if (v?.root.visible && !v.shadowOnly) vests.push({ vest: v.vest, lit: (v.vest.userData.k ?? 1) >= 0.5 ? 1 : 0 });
    this.vestLights.update(vests, this.camera.position, isDarkMap(this.sim.map));
    const probeDetail = this.arenaView.userData.probeDetail;
    probeDetail?.(true);
    try {
      this.envProbe.update(this.camera.position, this.probeInterval);
    } finally {
      probeDetail?.(false);
    }
  }

  // The world with the near plane at 10 cm (3x the depth precision of 3 cm: no flicker where two
  // surfaces nearly touch), then the weapon in front of it with a near plane of 1 cm. The lights
  // join layer 1 so that they also light the weapon (three.js tests lights against the layers).
  renderTwoPass() {
    const r = this.renderer, cam = this.camera, scene = this.scene;
    if (((this._lf = (this._lf || 0) + 1) % 30) === 1) scene.traverse((o) => { if (o.isLight && !o.userData.noViewModel) o.layers.enable(1); });   // new lights (map change)
    this.viewModel.root.traverse((o) => { if (o.layers.mask !== 2) o.layers.set(1); });
    if (this.renderWarmupPending) {
      this.viewModel.warmModels(r, scene);
      warmEffects(this);
      this.renderWarmupPending = false;
    }
    cam.layers.set(0); cam.near = 0.1; cam.updateProjectionMatrix();
    r.render(scene, cam);
    const auto = r.autoClear, bg = scene.background, fog = scene.fog;
    r.autoClear = false; r.clearDepth();
    r.shadowMap.autoUpdate = false;
    scene.background = null;
    cam.layers.set(1); cam.near = 0.01; cam.updateProjectionMatrix();
    r.render(scene, cam);
    scene.background = bg; scene.fog = fog; r.autoClear = auto;
    cam.layers.enable(0);
  }

  render(alpha, frameDt) {
    const t0 = performance.now();
    this.perf.begin(t0);
    const s = this.input.sample();
    this.frameInput = s;
    for (const k of ['reload', 'jump', 'nextWeapon', 'grenade', 'slide', 'scan', 'drone', 'rain', 'intercept']) if (s[k]) this.pendingEdges[k] = true;
    if (s.weaponSlot >= 0) this.pendingEdges.weaponSlot = s.weaponSlot;
    else if (s.weaponScroll && !this.paused && !this.caseView?.open) {
      // Accumulate notches even when several frames precede the next simulation tick.
      this.pendingEdges.weaponSlot = cycleSlot(this.me.weaponId, s.weaponScroll, this.pendingEdges.weaponSlot);
    }
    if (s.nadeType >= 0) this.pendingEdges.nadeType = s.nadeType;
    if (s.nadeCycle) this.pendingEdges.nadeType = (NADES.indexOf(this.me.nadeType) + 1) % NADES.length;
    if(s.allLights && !this.paused){
      const on=!(this.gear.head&&this.gear.flash&&this.gear.laser);
      this.gear.head=this.gear.flash=this.gear.laser=on;
      this.hud.banner(on?'ALL LIGHTS ON':'ALL LIGHTS OFF',.7);
    }
    for (const [k, name] of [['flash', 'WEAPON LIGHT'], ['head', 'HEAD LAMP'], ['laser', 'LASER']]) {
      if (!s[k] || this.paused) continue;
      this.gear[k] = !this.gear[k];
      this.hud.banner(`${name} ${this.gear[k] ? 'ON' : 'OFF'}`, 0.7);
    }
    if (s.hand && !this.paused) {
      this.settings.hand = this.settings.hand === 'left' ? 'right' : 'left';
      saveSettings(this.settings);
      if (oneHanded(this.me.gun, this.weaponStyle)) this.hud.banner(this.settings.hand === 'left' ? 'LEFT HAND' : 'RIGHT HAND', 0.8);
    }

    const sim = this.sim;
    const me = this.me;
    if (!this.paused) {
      // look applied at render rate for responsiveness; ADS slows it proportionally to zoom
      const zoom = 1 + (this.adsZoom(me) - 1) * me.ads;
      this.look.yaw -= s.lookDX / zoom;
      this.look.pitch = clamp(this.look.pitch - s.lookDY / zoom, -1.45, 1.45);
    }
    this.look.dx = s.lookDX; this.look.dy = s.lookDY;

    // camera = interpolated eye + POV motion (landing kick, slide roll, sprint bob)
    const pos = new THREE.Vector3().lerpVectors(me.prevPos, me.pos, alpha);
    if (me.lastLandTime !== this.prev.land) { this.prev.land = me.lastLandTime; this.camKick = Math.max(this.camKick, me.landImpact); if (me.landImpact > 0.3) this.audio.play('land',{surface:footSurface(this.sim,me.pos)}); }
    this.camKick = Math.max(0, this.camKick - frameDt * 3);
    const kick = Math.sin(Math.min(1, this.camKick) * Math.PI) * this.camKick;
    const sprintBob = me.sprinting ? Math.sin(sim.time * 13) * 0.025 : 0;
    this.camera.position.set(pos.x, pos.y + me.eyeHeight - kick * 0.07 + Math.abs(sprintBob), pos.z);
    this.camera.rotation.set(this.look.pitch + me.recoil * 0.5 - kick * 0.05, this.look.yaw, -0.09 * me.slideBlend + sprintBob * 0.3);
    if (me.alive) {
      // leaning: the eye moves sideways (sim) and the view rolls a little
      this.camera.position.x += me.leanX; this.camera.position.z += me.leanZ;
      this.camera.rotation.z -= 0.16 * me.lean;
      this.spec = null;
    } else this.spectate(me, pos, frameDt, s);
    const zoom = 1 + (this.adsZoom(me) - 1) * me.ads;
    const BASE_FOV = this.baseFov;
    const fov = BASE_FOV / zoom + 6 * (me.sprinting ? 1 : 0) * (1 - me.ads) + 8 * me.slideBlend;
    this.fovNow = this.fovNow === undefined ? fov : this.fovNow + (fov - this.fovNow) * (1 - Math.exp(-frameDt * 14));
    const f = me.ads > 0.01 ? BASE_FOV / zoom : this.fovNow;   // ADS FOV is exact (sight alignment tests)
    if (Math.abs(this.camera.fov - f) > 0.01) { this.camera.fov = f; this.camera.updateProjectionMatrix(); }
    this.arenaView.userData.sky?.position.copy(this.camera.position);
    this.arenaView.userData.update?.(frameDt, sim.time, this.camera, sim);
    this.arenaView.userData.secretsView?.update(sim.secrets, sim.time);

    this.viewModel.update(me, frameDt, { x: s.lookDX, y: s.lookDY }, sim.time);
    for (let i = 0; i < this.views.length; i++) {
      const v = this.views[i], p = sim.players[i];
      if (!v || !p) continue;
      const show = (i !== this.meId || (!p.alive && this.spec?.free)) && !p.left && !p.joining && !p.netHidden;   // first person: own body hidden (seen while spectating)
      const shadowOnly = i === this.meId && p.alive && !p.joining && this.sun.castShadow && this.sun.visible;
      if (v.shadowOnly !== shadowOnly) {
        v.shadowOnly = shadowOnly;
        v.root.traverse(o => o.layers.set(shadowOnly ? 2 : 0));
      }
      v.root.visible = show || shadowOnly;
      v.paint.visible = show;
      if (v.root.visible) v.update(p, alpha, frameDt, sim.time);
    }
    this.footShade.update(this.views,sim);
    this.rewardView.update(this);
    this.fx.update(frameDt);
    this.fx.trail(sim.ballistics.balls);
    this.camera.updateMatrixWorld();
    this.tracers.update(sim.ballistics.balls, alpha, frameDt, this.camera.position);
    this.pickupView.update(sim.pickups, sim.time, frameDt);
    this.grenadeView.update(sim.grenades.list, alpha, frameDt, sim.time, { clouds: sim.grenades.clouds, players: sim.players, camera: this.camera, meId: me.id });
    this.updateAudio(me, frameDt);
    this.checkNearMisses(me);
    if(this.touch)this.touchUI.updateGear(this.gear);

    this.paintLayer.flush();   // new floor paint of this frame
    this.renderer.info.reset();
    const sight = this.viewModel.sight;
    const scoped = sight && sight.type === 'acog' && me.ads > 0.2 && me.alive;
    if (scoped && !this.renderWarmupPending) this.viewModel.scope.render(this.renderer, this.scene, this.camera, this.viewModel.lensAngle());
    // the scope pass already rendered this frame's shadow map: reuse it for the main view
    if (scoped && !this.renderWarmupPending) this.renderer.shadowMap.autoUpdate = false;
    this.updateLamps();
    this.updateDynLights(frameDt);
    this.renderTwoPass();
    this.renderer.shadowMap.autoUpdate = true;

    const mp = me.alive ? me.mantleProbe : null;
    let prompt = mp ? (this.touch ? 'MOVE FORWARD TO CLIMB' : `▲ ${mp.kind === 'climb' ? 'CLIMB' : 'VAULT'}  ·  SPACE`) : '';
    if (!me.alive) {
      if (me.respawnAt > sim.time) prompt = `RESPAWN IN ${(me.respawnAt - sim.time).toFixed(1)}`;
      else if (me.downed) prompt = me.reviveT > 0 ? 'BEING REVIVED …' : `DOWNED · A TEAMMATE CAN REVIVE YOU · ${Math.max(0, me.downUntil - sim.time).toFixed(0)} S`;
      else if (me.joining || sim.mode !== 'ffa') prompt = me.joining ? 'YOU ENTER AT THE NEXT ROUND' : 'OUT · WAITING FOR THE NEXT ROUND';
      if (this.spec?.free && !this.touch) prompt += '  ·  FREE CAM: WASD · SPACE / C · SHIFT';
    } else if (me.power.jetpack > sim.time && !mp) prompt = this.hud.itemTheme.jetpack + (this.touch?' · SWIPE UP & HOLD AT RIGHT EDGE':' · HOLD SPACE TO RISE');
    // grenade effects on the own view: flash (white), freeze (frost at the edges), standing in smoke (grey)
    const t = sim.time, alive = me.alive;
    const blind = alive && me.blindUntil > t ? me.blindK * Math.min(1, (me.blindUntil - t) / (me.blindDur * 0.65)) : 0;
    const frost = alive && me.slowUntil > t ? Math.min(1, (me.slowUntil - t) / 0.6) : 0;
    const smoke = this.grenadeView.smokeAt(this.camera.position, sim.grenades.clouds);
    this.hud.updateExtras(me, sim.time, { hitMode: sim.hitMode, marks: this.worldMarks(me), fpsCounter: this.settings.fpsCounter, perf: this.perf, dt: frameDt });
    this.hud.update(frameDt, {
      perf: this.perf, player: me, players: sim.players, points: sim.points, ai: this.aiDebugText(), ads: me.ads,
      time: sim.time, roundTime: sim.mode==='undercover' ? (sim.caseState?.seconds ?? Math.ceil(sim.caseGame.end-sim.time)) : sim.time - sim.roundStartTime, prompt,
      wheel: alive && !this.paused ? this.input.wheelInfo() : null, fx: { blind, frost, smoke },
    });
    if (sim.net && this.net) this.hud.setNetInfo(sim.code, Math.round((this.net.rtt || 0) / 5) * 5);
    this.caseView.update();
    this.perf.end(performance.now(), this.renderer.info);
  }

  // State-change sounds for the player and footsteps for everybody.
  updateAudio(me, dt) {
    const p = this.prev;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    this.audio.setListener(this.camera.position, fwd);
    for (const door of this.sim.occ.doors) {
      const wasOpen = this.doorState.get(door);
      this.doorState.set(door,door.open);
      if (wasOpen !== undefined && wasOpen !== door.open && Math.hypot(me.pos.x-door.cx,me.pos.z-door.cz)<28) {
        this.audio.play(door.open?'doorOpen':'doorClose',{pos:{x:door.cx,y:door.min.y+1.35,z:door.cz}});
      }
    }
    const boat = this.sim.kayak;
    if (boat?.active && boat.hitAt != null && boat.serial !== p.yodel && this.sim.time-boat.hitAt < .45) {
      p.yodel = boat.serial;
      const x = boat.xAt(boat.hitAt);
      this.audio.play('yodel',{pos:{x,y:.45,z:channel(x)}});
    }
    const reloading = me.ammo.isReloading;
    if (reloading && !p.reloading) this.audio.play('reload');
    p.reloading = reloading;
    if (p.weapon && p.weapon !== me.weaponId) this.audio.play('switch');
    if (p.nade && p.nade !== me.nadeType) this.audio.play('nadeSelect');
    p.nade = me.nadeType;
    if (me.blindUntil > this.sim.time && me.blindUntil !== p.blind) { if (me.blindK > 0.4) this.audio.play('flashRing', { gain: me.blindK }); p.blind = me.blindUntil; }
    p.weapon = me.weaponId;
    if (me.lastJumpTime !== p.jump) { if (p.jump !== undefined) this.audio.play('jump'); p.jump = me.lastJumpTime; }
    if (!!me.mantle && !p.mantle) this.audio.play('mantle');
    p.mantle = !!me.mantle;
    if (me.stats.slides !== p.slides) { if (p.slides !== undefined) this.audio.play('slide'); p.slides = me.stats.slides; }
    p.emptyT = (p.emptyT || 0) - dt;
    if (this.frameInput?.fire && me.alive && me.ammo.mag === 0 && !reloading && p.emptyT <= 0) { this.audio.play('empty'); p.emptyT = 0.3; }
    for (const a of this.sim.players) {
      if (!a.alive || !a.onGround || a.netHidden || a.slide) continue;
      const d = (this.stepDist.get(a) || 0) + Math.hypot(a.pos.x - a.prevPos.x, a.pos.z - a.prevPos.z) * (dt / TICK_DT);
      const stride = a.sprinting ? 1.91 : a.crouch>.5 ? 1.22 : 1.55;
      this.stepDist.set(a,d % stride);
      if (d < stride || (a !== me && me.pos.distanceToSquared(a.pos)>28*28)) continue;
      const gain = a === me ? .72 : (a.crouch>.5 ? .39 : 1.3) *
        (this.sim.occ.lineOfSight(me.eye(),a.eye()) ? 1 : .38);
      const weight = a.sprinting ? 1.18 : (a===me && a.crouch>.5 ? .52 : 1);
      this.audio.play('step',{pos:a===me?null:a.pos,gain:gain*weight,surface:footSurface(this.sim,a.pos)});
    }
  }

  get baseFov() { return this.settings.fov || 75; }

  // Out of play: a moment of death cam, then a free camera (WASD, Space up, C down, Shift fast).
  spectate(me, pos, dt, s) {
    const since = this.sim.time - me.lastHitTime;
    if (!this.spec) this.spec = { free: false, pos: new THREE.Vector3() };
    const sp = this.spec;
    if (!sp.free) {
      const k = Math.min(1, since / 0.8);
      this.camera.position.y = pos.y + me.eyeHeight * (1 - 0.6 * k);
      this.camera.rotation.z = 0.5 * k;
      if (since > 1.2 || me.joining) { sp.free = true; sp.pos.copy(this.camera.position); sp.pos.y += 0.6; }
      return;
    }
    if (!this.paused) {
      const fast = s.sprint ? 16 : 7;
      const cy = Math.cos(this.look.yaw), sy = Math.sin(this.look.yaw), cp = Math.cos(this.look.pitch), spch = Math.sin(this.look.pitch);
      const fx = -sy * cp, fy = spch, fz = -cy * cp;          // view direction
      const rx = cy, rz = -sy;                                 // right
      const up = (s.jumpHeld ? 1 : 0) - (s.crouch ? 1 : 0);
      sp.pos.x += (fx * (s.moveY || 0) + rx * (s.moveX || 0)) * fast * dt;
      sp.pos.y += (fy * (s.moveY || 0) + up) * fast * dt;
      sp.pos.z += (fz * (s.moveY || 0) + rz * (s.moveX || 0)) * fast * dt;
      const b = this.sim.occ.bounds;
      sp.pos.x = clamp(sp.pos.x, b.minX - 12, b.maxX + 12);
      sp.pos.z = clamp(sp.pos.z, b.minZ - 12, b.maxZ + 12);
      sp.pos.y = clamp(sp.pos.y, 0.3, 40);
    }
    this.camera.position.copy(sp.pos);
    this.camera.rotation.set(this.look.pitch, this.look.yaw, 0);
  }

  // Screen markers: downed teammates (revive progress), and yourself while you wait for one.
  worldMarks(me) {
    const out = [];
    if (this.sim.mode !== 'coop') return out;
    const w = this.container.clientWidth || window.innerWidth, h = this.container.clientHeight || window.innerHeight;
    const v = this._mv || (this._mv = new THREE.Vector3());
    for (const p of this.sim.players) {
      if (!p || !p.downed || p.left || p.team !== me.team) continue;
      if (p === me && !this.spec?.free) continue;
      v.set(p.pos.x, p.pos.y + 0.9, p.pos.z).project(this.camera);
      if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) continue;
      const left = Math.max(0, p.downUntil - this.sim.time);
      const d = this.camera.position.distanceTo(p.pos);
      out.push({ x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h, text: `${p === me ? 'YOU' : 'REVIVE ' + p.name.toUpperCase()} · ${left.toFixed(0)}S${p === me ? '' : ` · ${d.toFixed(0)}M`}`, progress: p.reviveT / REVIVE.time, cls: p === me ? 'me' : '' });
    }
    return out;
  }

  // Screen angle (0 = ahead, + = right) from the camera to a world point.
  angleTo(p) {
    const dx = p.x - this.camera.position.x, dz = p.z - this.camera.position.z;
    let rel = Math.atan2(-dx, -dz) - this.look.yaw;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    return -rel;
  }

  // Enemy paint flying close past the player's head shows where it came from.
  checkNearMisses(me) {
    if (!me.alive) return;
    const eye = me.eye(this._eye || (this._eye = new THREE.Vector3()));
    const ab = this._ab || (this._ab = new THREE.Vector3()), ap = this._ap || (this._ap = new THREE.Vector3());
    for (const b of this.sim.ballistics.balls) {
      if (!b.alive || b.owner.team === me.team) continue;
      // closest approach along the path since the last frame (fast balls cross metres per frame)
      const a = b.seenAt || b.origin || b.pos;
      ab.subVectors(b.pos, a); ap.subVectors(eye, a);
      const len2 = ab.lengthSq(), k = len2 > 1e-9 ? clamp(ap.dot(ab) / len2, 0, 1) : 0;
      const d2 = ap.addScaledVector(ab, -k).lengthSq();
      (b.seenAt || (b.seenAt = new THREE.Vector3())).copy(b.pos);
      if (!b.musicMiss && d2 < 3.2 * 3.2) { b.musicMiss = true; this.audio.music.alert(1); this.music.setThreatDir(this.angleTo(b.origin || b.owner.pos)); this.music.event('nearMiss', d2 < 1.8 * 1.8 ? 1 : 0.6); }   // shot at: the music tenses up
      if (b.nearMissShown) continue;
      if (d2 < 1.8 * 1.8) {
        b.nearMissShown = true;
        this.hud.direction(this.angleTo(b.origin || b.owner.pos));
      }
    }
  }

  // What the music reacts to besides events (core/DynamicMusic.js): enemies close by and in view,
  // one aiming at you, health, the last one of the team standing, the final duel, the round clock.
  // Lines of sight are checked four times a second.
  updateMusic(me, dt) {
    const sim = this.sim, t = sim.time, ffa = sim.mode === 'ffa';
    const m = this.musicSense || (this.musicSense = { next: 0, threat: 0, aimed: 0, clutch: false, final: false, v: [0, 1, 2, 3].map(() => new THREE.Vector3()) });
    const now = performance.now();
    if (now >= m.next) {
      m.next = now + 250;
      let threat = 0, aimed = 0, seen = false;
      if (me.alive && !this.startEl && sim.mode!=='undercover') {
        const [eye, c, f, to] = m.v;
        me.eye(eye);
        for (const p of sim.players) {
          if (!p || p === me || p.left || p.netHidden || !p.alive || p.team === me.team) continue;
          const d = p.pos.distanceTo(me.pos);
          if (d > 45) continue;
          p.eye(c);
          const los = sim.occ.lineOfSight(eye, c);
          threat += (d < 10 ? 1 : 1 - (d - 10) / 35) * (los ? 1 : 0.35);
          if (los && d < 35) seen = true;
          if (los && d < 35 && p.forward(f).dot(to.subVectors(eye, c).normalize()) > 0.95) aimed = Math.max(aimed, 1 - d / 45);
        }
      }
      m.threat = Math.min(1, threat * 0.6); m.aimed = aimed;
      if (seen && !this.paused && now - (m.lastSeen ?? -1e9) > 8000) this.music.event('contact');   // first contact after a quiet while
      if (seen) m.lastSeen = now;
      let clutch = false, final = false;
      if (ffa) {
        const top = Math.max(0, ...(sim.points.kills || []).filter((k) => k !== undefined));
        final = me.alive && top >= (sim.points.target || 20) - 2;   // match point is near
      } else if (me.alive) {
        let mates = 0, matesAll = 0, foes = 0, all = 0;
        for (const p of sim.players) {
          if (!p || p.left || p.joining) continue;
          all++;
          if (p.team === me.team) { if (p !== me) { matesAll++; if (p.alive) mates++; } } else if (p.alive) foes++;
        }
        clutch = matesAll > 0 && mates === 0 && foes > 0;   // the last one of the team
        final = mates === 0 && foes === 1 && all > 2;       // the deciding duel
      }
      if (clutch && !m.clutch) this.music.event('clutch');
      m.clutch = clutch; m.final = final;
    }
    const live = !ffa && !(sim.roundOverAt >= 0);
    this.music.update(dt, {
      menu: !!this.startEl, paused: this.paused, alive: me.alive, downed: !!me.downed,
      hpFrac: sim.hitMode === 'hp' ? me.hp / ACTOR.maxHp : undefined,
      threat: m.threat, aimed: m.aimed, clutch: m.clutch, final: m.final,
      roundLeft: sim.mode==='undercover' ? (sim.caseState?.seconds ?? sim.caseGame?.end-t) :
        live ? ROUND_TIME_LIMIT - (t - sim.roundStartTime) : undefined,
      blind: me.alive && me.blindUntil > t && me.blindK > 0.4,
    });
  }

  adsZoom(actor) {
    const g = actor.gun;
    return g.sight === 'acog' ? 1.25 : g.adsZoom; // ACOG magnification happens inside the scope
  }

  aiDebugText() {
    if (!this.hud.showAI) return '';
    return this.sim.ai.map((c) => {
      const bb = c.bb;
      const sc = Object.entries(c.utility.lastScores).map(([k, v]) => `${k}:${v.toFixed(2)}`).join(' ');
      return `${c.self.name}: ${bb.intent} | visible: ${bb.targetVisible} | pressure: ${bb.pressure.toFixed(2)} | ${c.self.weaponId} ${c.self.ammo.mag} | nades ${c.self.grenades}\n  ${sc}\n  last: ${bb.events.slice(-4).map((e) => e.type).join(', ')}`;
    }).join('\n');
  }

  // ---------- test / automation API ----------
  createApi() {
    const game = this;
    return {
      enter: () => game.enter(false),
      setMap: (id) => { game.settings.map = mapId(id); game.newMatch(); return game.sim.map; },
      press: (a) => game.input.press(a),
      release: (a) => game.input.release(a),
      tap: (a) => game.input.tap(a),
      look: (dx, dy) => game.input.addLook(dx, dy),
      pause: () => { game.paused = true; },
      resume: () => { game.paused = false; },
      setAI: (on) => { game.aiEnabled = on; for (const c of game.sim.ai) c.frozen = !on; },
      setBots: (n) => { game.settings.bots = n; game.newMatch(); },
      setTeamSize: (n) => { game.settings.teamSize = n; game.newMatch(); },
      setMode: (m) => { game.settings.mode = m; game.newMatch(); },
      host: (opts = {}) => { Object.assign(game.settings, opts); return game.goOnline({ name: opts.name }); },
      join: (code, name) => game.goOnline({ code, name }),
      leave: () => game.leaveNet(),
      teleport: (id, x, z, yaw = null, y = 0) => {
        const p = game.sim.players[id];
        p.pos.set(x, y, z); p.prevPos.copy(p.pos);
        if (yaw !== null) { p.yaw = yaw; if (id === game.meId) game.look.yaw = yaw; }
      },
      musicEvent: (name, k) => game.music.event(name, k),
      setShield: (id, seconds) => { game.sim.players[id].shieldUntil = game.sim.time + seconds; },
      setLook: (yaw, pitch) => { game.look.yaw = yaw; game.look.pitch = pitch; },
      setQuality: (p) => { game.quality.set(p); game.applyQuality(); },
      state: () => {
        const me = game.me;
        const sim = game.sim;
        const firstEnemy = sim.players.find((p) => p && p.team !== me.team && !p.left) || me;
        return {
          time: game.sim.time, tick: game.sim.tick,
          player: { pos: me.pos.toArray(), yaw: me.yaw, pitch: me.pitch, weapon: me.weaponId, mag: me.ammo.mag, reserve: me.ammo.reserve, reloading: me.ammo.isReloading, ads: me.ads, crouch: me.crouch, alive: me.alive, shots: me.stats.shots, grenades: me.grenades, sprinting: me.sprinting, sliding: !!me.slide, mantling: !!me.mantle, shielded: me.shielded(game.sim.time), color: me.color },
          bot: { pos: firstEnemy.pos.toArray(), alive: firstEnemy.alive, intent: sim.ai[0]?.bb.intent ?? null },
          bots: sim.players.filter((b) => b && !b.human && !b.left).map((b) => ({ name: b.name, color: b.color, alive: b.alive })),
          players: sim.players.filter((b) => b && !b.left).map((b) => ({ id: b.id, name: b.name, human: !!b.human, team: b.team, alive: b.alive, pos: b.pos.toArray(), kills: sim.points.kills?.[b.id] ?? 0 })),
          mode: sim.mode, map: sim.map, meId: game.meId,
          net: sim.net ? { code: sim.code, host: sim.isHost, rtt: game.net?.rtt ?? 0, snaps: sim.stats.snaps, corrections: sim.stats.corrections } : null,
          fov: game.camera.fov, score: sim.points.score, kills: sim.points.kills, rounds: sim.points.rounds,
          paintMarks: game.paintMarks.count + game.paintLayer.stamps, wallPaint: game.paintMarks.count, floorPaint: game.paintLayer.stamps, lookSpikes: game.input.lookSpikes, dmgIndicators: game.hud.dmgCount || 0, lastDir: game.hud.lastDir ?? null, tracers: { ...game.tracers.stats }, audio: { ...game.audio.counts }, music: game.music.snapshot(),
          settings: { ...game.settings },
        };
      },
      sightAlignment: () => {
        const me = game.me;
        game.camera.updateMatrixWorld(true);
        const w = game.viewModel.reticleWorld();
        const ndc = w.clone().project(game.camera);
        const launch = me.forward();
        const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(game.camera.quaternion);
        return { sight: game.viewModel.sight.type, ads: me.ads, ndc: [ndc.x, ndc.y], fov: game.camera.fov, zoom: game.adsZoom(me), scopeMagnification: game.viewModel.scope.magnification, launchVsCameraDeg: launch.angleTo(camFwd) / DEG - me.recoil * 0.5 / DEG };
      },
      animationReport: () => {
        const v = game.views[1];
        const out = {};
        for (const name of ANIMATION_NAMES) {
          const clip = v.character.clips[name];
          let motion = 0;
          const bones = new Set();
          for (const tr of clip.tracks) {
            const n = tr.values.length / tr.getValueSize();
            const sz = tr.getValueSize();
            for (let i = 1; i < n; i++) {
              let d = 0;
              for (let k = 0; k < sz; k++) d += Math.abs(tr.values[i * sz + k] - tr.values[(i - 1) * sz + k]);
              motion += d;
              if (d > 1e-4) bones.add(tr.name.split('.').slice(0, -1).join('.'));
            }
          }
          out[name] = { exists: !!clip, tracks: clip.tracks.length, motion: Number(motion.toFixed(4)), bones: [...bones] };
        }
        return out;
      },
      perfStats: () => game.perf.stats(),
      budget: async (seconds = 4) => {
        const displayHz = await measureDisplayHz(60);
        game.perf.n = 0;
        await new Promise((r) => setTimeout(r, seconds * 1000));
        return analyzeBudget(game.perf.stats(), { hz: 144, displayHz });
      },
      tickDt: TICK_DT,
    };
  }
}

