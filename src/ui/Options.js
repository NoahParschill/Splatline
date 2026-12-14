// Options menu: graphics (preset, resolution, shadows, FPS limit, FPS counter, field of view),
// match rules (mode, map, opponents, difficulty, one hit / 100 HP, power-ups), controls
// (PC: mouse, key bindings; phone / tablet: touch look, button size, auto-fire), audio.
// A PC and a phone / tablet keep their own settings (Settings.js); each shows only its controls.
import { PRESETS } from '../perf/Quality.js';
import { saveSettings } from './Settings.js';
import { MAPS, MAP_IDS } from '../world/Arena.js';
import { ACTIONS, DEFAULT_KEYS, keyLabel } from '../core/Input.js';

const FPS_CHOICES = [0, 30, 60, 90, 120, 144, 165, 240];

export class Options {
  constructor(root, { quality, input, touch, hud, audio, settings, device = 'pc', onClose, onChange, onBots, onTeamSize, onDifficulty, onMap, getMap, getRevives, onMode, getMode, onMenu, isGuest, onRules, onFps }) {
    this.quality = quality;
    this.input = input;
    this.touch = touch;
    this.hud = hud;
    this.audio = audio;
    this.settings = settings;
    this.device = device;
    this.onClose = onClose;
    this.onChange = onChange || (() => {});
    this.onBots = onBots || (() => {});
    this.onTeamSize = onTeamSize || (() => {});
    this.onDifficulty = onDifficulty || (() => {});
    const pc = device !== 'touch';
    this.el = document.createElement('div');
    this.el.className = 'options';
    this.el.innerHTML = `
      <div class="panel">
        <h2>OPTIONS</h2>
        <p class="dev">${pc ? 'SETTINGS OF THIS PC' : 'SETTINGS OF THIS PHONE / TABLET'} · SAVED SEPARATELY PER DEVICE</p>
        <h3>GRAPHICS</h3>
        <label>Quality preset<select data-opt="preset">${Object.entries(PRESETS).map(([k, p]) => `<option value="${k}">${p.label}</option>`).join('')}<option value="custom" disabled>Custom</option></select></label>
        <label>Resolution scale <span data-val="res"></span><input type="range" min="0.4" max="1" step="0.05" data-opt="res"></label>
        <label><input type="checkbox" data-opt="shadows"> Shadows</label>
        <label>FPS limit<select data-opt="fps">${FPS_CHOICES.map((n) => `<option value="${n}">${n ? `${n} FPS` : 'Off (display rate)'}</option>`).join('')}</select></label>
        <label>Field of view <span data-val="fov"></span><input type="range" min="60" max="100" step="1" data-opt="fov"></label>
        <label><input type="checkbox" data-opt="fpsc"> FPS counter</label>
        <label><input type="checkbox" data-opt="perf"> Performance HUD</label>
        <h3>MATCH</h3>
        <p class="note" data-opt="guest">The host picks map, mode, rules and opponents of this online game.</p>
        <label>Mode<select data-opt="mode"><option value="coop">Team vs bots</option><option value="ffa">Free for all</option><option value="undercover">Undercover</option></select></label>
        <label>Undercover players<select data-opt="caseSize">${[4,5,6,7,8].map(n=>'<option>'+n+'</option>').join('')}</select></label>
        <label>Map<select data-opt="map">${MAP_IDS.map((id) => `<option value="${id}">${MAPS[id].name}${MAPS[id].large ? ' · Large' : ''}</option>`).join('')}</select></label>
        <label>Players per team<select data-opt="teamSize"><option value="0">Classic</option>${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}">${n} vs ${n}</option>`).join('')}</select></label>
        <label>Opponents<select data-opt="bots">${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}">${n} bot${n > 1 ? 's' : ''}</option>`).join('')}</select></label>
        <label>Difficulty<select data-opt="difficulty"><option value="easy">Easy</option><option value="normal">Normal</option><option value="hard">Hard</option></select></label>
        <label>Hits<select data-opt="hitMode"><option value="one">One hit and you are out</option><option value="hp">100 HP</option></select></label>
        <label><input type="checkbox" data-opt="powerups"> Power-ups on the map</label>
        <label><input type="checkbox" data-opt="revives"> Teammate revives</label>
        <h3>CONTROLS</h3>
        <label>One-handed weapons in the<select data-opt="hand"><option value="right">right hand</option><option value="left">left hand</option></select></label>
        ${pc ? `
        <label>Mouse sensitivity <span data-val="mouse"></span><input type="range" min="0.0005" max="0.006" step="0.0001" data-opt="mouse"></label>
        <label><input type="checkbox" data-opt="invert"> Invert Y</label>
        <div class="h3row"><h3>KEYS</h3><button data-opt="keyreset" class="alt">RESET</button></div>
        <div class="opt-keys" data-opt="keys"></div>` : `
        <label>Touch look <span data-val="touchSens"></span><input type="range" min="0.002" max="0.015" step="0.0005" data-opt="touchSens"></label>
        <label>Touch button size <span data-val="touchScale"></span><input type="range" min="0.8" max="1.6" step="0.05" data-opt="touchScale"></label>
        <label><input type="checkbox" data-opt="invert"> Invert Y</label>
        <label><input type="checkbox" data-opt="autofire"> Auto-fire on target</label>`}
        <label><input type="checkbox" data-opt="ai"> AI debug overlay (F3)</label>
        <h3>AUDIO</h3>
        <label>Volume <span data-val="volume"></span><input type="range" min="0" max="1" step="0.05" data-opt="volume"></label>
        <label>Music <span data-val="musicVolume"></span><input type="range" min="0" max="1" step="0.01" data-opt="musicVolume"></label>
        <label><input type="checkbox" data-opt="mute"> Mute</label>
        <p class="note">Lower the preset or the resolution scale until the frame-time graph stays under the dashed line. The FPS limit saves battery and heat.</p>
        <div class="net-box" data-opt="netbox"></div>
        <div class="opt-buttons"><button data-opt="close">RESUME</button><button data-opt="menu" class="alt">MAIN MENU</button></div>
      </div>`;
    root.appendChild(this.el);
    this.hide();
    const $ = (k) => this.el.querySelector(`[data-opt="${k}"]`);
    const on = (k, type, fn) => { const el = $(k); if (el) el.addEventListener(type, fn); };
    const val = (k, v) => { const el = this.el.querySelector(`[data-val="${k}"]`); if (el) el.textContent = v; };
    const set = (k, prop, v) => { const el = $(k); if (el) el[prop] = v; };
    const st = settings;
    const save = () => {
      st.mouse = input.mouseSensitivity; st.touchSens = input.touchSensitivity; st.invertY = input.invertY;
      st.touchScale = touch ? touch.layoutScale : 1;
      saveSettings(st);
    };
    this.save = save;
    const sync = () => {
      const s = quality.settings;
      set('preset', 'value', quality.preset);
      set('shadows', 'checked', s.shadows);
      set('res', 'value', s.resScale); val('res', `${Math.round(s.resScale * 100)}%`);
      set('fps', 'value', String(st.fpsLimit || 0));
      set('fov', 'value', st.fov || 75); val('fov', `${st.fov || 75}°`);
      set('fpsc', 'checked', !!st.fpsCounter);
      set('mouse', 'value', input.mouseSensitivity); val('mouse', input.mouseSensitivity.toFixed(4));
      set('touchSens', 'value', input.touchSensitivity); val('touchSens', input.touchSensitivity.toFixed(4));
      set('touchScale', 'value', touch ? touch.layoutScale : 1); val('touchScale', (touch ? touch.layoutScale : 1).toFixed(2));
      set('volume', 'value', st.volume); val('volume', `${Math.round(st.volume * 100)}%`);
      set('musicVolume', 'value', st.musicVolume); val('musicVolume', Math.round(st.musicVolume * 100)+'%');
      set('mute', 'checked', st.muted);
      set('invert', 'checked', input.invertY);
      set('autofire', 'checked', st.autoFire);
      set('perf', 'checked', hud.showPerf);
      set('ai', 'checked', hud.showAI);
      set('bots', 'value', String(st.bots));
      set('teamSize', 'value', String(st.teamSize || 0));
      set('difficulty', 'value', st.difficulty);
      set('hitMode', 'value', st.hitMode || 'one');
      set('powerups', 'checked', st.powerups !== false);
      set('revives','checked',(getMode?.() || st.mode) === 'coop' && (getRevives?.() ?? st.revives !== false));
      set('hand', 'value', st.hand || 'right');
      set('map', 'value', getMap?.() || st.map);
      const mode = getMode?.() || st.mode;
      set('mode', 'value', mode);
      // online guests watch the host's choice; free for all fills its slots (4, 12 on large maps) itself
      const guest = !!isGuest?.();
      $('caseSize').parentElement.style.display=mode==='undercover'?'':'none';
      $('caseSize').disabled=guest;
      $('caseSize').value=String(st.caseSize||6);
      $('revives').disabled = guest || mode !== 'coop';
      $('guest').style.display = guest ? '' : 'none';
      for (const k of ['mode', 'map', 'bots', 'teamSize', 'difficulty', 'hitMode', 'powerups']) $(k).disabled = guest;
      if(mode==='undercover'){$('powerups').checked=false;$('powerups').disabled=true;}
      if (mode !== 'coop') { $('bots').disabled = true; $('teamSize').disabled = true; }
      else if (st.teamSize) $('bots').disabled = true;   // as many opponents as the team size
      this.drawKeys();
    };
    this.sync = sync;
    on('preset', 'change', (e) => { quality.set(e.target.value); st.preset = e.target.value; st.overrides = {}; sync(); save(); this.onChange(); });
    on('shadows', 'change', (e) => { quality.override({ shadows: e.target.checked }); st.overrides.shadows = e.target.checked; sync(); save(); this.onChange(); });
    on('res', 'input', (e) => { quality.override({ resScale: Number(e.target.value) }); st.overrides.resScale = Number(e.target.value); sync(); save(); this.onChange(); });
    on('fps', 'change', (e) => { st.fpsLimit = Number(e.target.value); save(); onFps?.(st.fpsLimit); });
    on('fov', 'input', (e) => { st.fov = Number(e.target.value); val('fov', `${st.fov}°`); save(); });
    on('fpsc', 'change', (e) => { st.fpsCounter = e.target.checked; save(); });
    on('mouse', 'input', (e) => { input.mouseSensitivity = Number(e.target.value); sync(); save(); });
    on('touchSens', 'input', (e) => { input.touchSensitivity = Number(e.target.value); sync(); save(); });
    on('touchScale', 'input', (e) => { touch?.setScale(Number(e.target.value)); sync(); save(); });
    on('volume', 'input', (e) => { st.volume = Number(e.target.value); audio?.setVolume(st.volume); sync(); save(); });
    on('musicVolume','input',e=>{st.musicVolume=Number(e.target.value);audio?.music?.setVolume(st.musicVolume);sync();save();});
    on('mute', 'change', (e) => { st.muted = e.target.checked; audio?.setMuted(st.muted); save(); });
    on('autofire', 'change', (e) => { st.autoFire = e.target.checked; save(); });
    on('invert', 'change', (e) => { input.invertY = e.target.checked; save(); });
    on('perf', 'change', (e) => { hud.showPerf = e.target.checked; st.perfHud = e.target.checked; save(); });
    on('ai', 'change', (e) => { hud.showAI = e.target.checked; });
    on('hand', 'change', (e) => { st.hand = e.target.value; save(); });
    on('bots', 'change', (e) => { st.bots = Number(e.target.value); save(); this.onBots(st.bots); });
    on('caseSize','change',e=>{st.caseSize=Number(e.target.value);save();onRules?.({caseSize:st.caseSize});sync();});
    on('teamSize', 'change', (e) => { st.teamSize = Number(e.target.value); save(); this.onTeamSize(st.teamSize); sync(); });
    on('difficulty', 'change', (e) => { st.difficulty = e.target.value; save(); this.onDifficulty(st.difficulty); });
    on('hitMode', 'change', (e) => { st.hitMode = e.target.value; save(); onRules?.({ hitMode: st.hitMode }); });
    on('revives','change',e => { st.revives = e.target.checked; save(); onRules?.({revives:st.revives}); });
    on('powerups', 'change', (e) => { st.powerups = e.target.checked; save(); onRules?.({ powerups: st.powerups }); });
    on('map', 'change', (e) => { st.map = e.target.value; save(); onMap?.(st.map); });
    on('mode', 'change', (e) => { st.mode = e.target.value; save(); onMode?.(st.mode); sync(); });
    on('keyreset', 'click', () => { st.keys = {}; input.setBindings(st.keys); save(); this.drawKeys(); });
    on('close', 'click', () => this.hide(true));
    on('menu', 'click', () => onMenu?.());
    this.el.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    sync();
  }

  // PC key list: two keys per action; click one, then press a key or mouse button (Esc clears it).
  drawKeys() {
    const box = this.el.querySelector('[data-opt="keys"]');
    if (!box) return;
    const st = this.settings;
    const keysOf = (a) => [...(st.keys[a] || DEFAULT_KEYS[a] || [])];
    box.innerHTML = ACTIONS.map(([a, label]) => {
      const k = keysOf(a);
      return `<span>${label}</span>${[0, 1].map((i) => `<button data-bind="${a}" data-i="${i}">${keyLabel(k[i])}</button>`).join('')}`;
    }).join('');
    for (const b of box.querySelectorAll('[data-bind]')) {
      b.addEventListener('click', (e) => {
        e.preventDefault();
        if (this.input.capture) return;
        b.textContent = 'PRESS…'; b.classList.add('wait');
        const a = b.dataset.bind, i = Number(b.dataset.i);
        setTimeout(() => {   // the click that opened it must not be taken as the new binding
          this.input.capture = (code) => {
            // a key belongs to one action: take it away from any other
            if (code) for (const [o] of ACTIONS) if (o !== a) { const ks = keysOf(o); const j = ks.indexOf(code); if (j >= 0) { ks[j] = null; st.keys[o] = ks; } }
            const k = keysOf(a);
            k[i] = code || null;
            st.keys[a] = k;
            this.input.setBindings(st.keys);
            saveSettings(st);
            this.drawKeys();
          };
        }, 0);
      });
    }
  }

  get autoFire() { return !!this.settings.autoFire; }
  get visible() { return this.el.style.display !== 'none'; }
  show() { this.sync(); this.el.style.display = ''; }
  hide(user) { this.input.capture = null; this.el.style.display = 'none'; if (user) this.onClose?.(); }
}
