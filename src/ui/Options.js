// Options menu: graphics presets, shadows, resolution scale, sensitivities, audio, opponents,
// touch layout, auto-fire. Every change is written to localStorage (Settings.js).
import { PRESETS } from '../perf/Quality.js';
import { saveSettings } from './Settings.js';
import { MAPS, MAP_IDS } from '../world/Arena.js';

export class Options {
  constructor(root, { quality, input, touch, hud, audio, settings, onClose, onChange, onBots, onDifficulty, onMap, getMap, onMode, getMode, onMenu, isGuest }) {
    this.quality = quality;
    this.input = input;
    this.touch = touch;
    this.hud = hud;
    this.audio = audio;
    this.settings = settings;
    this.onClose = onClose;
    this.onChange = onChange || (() => {});
    this.onBots = onBots || (() => {});
    this.onDifficulty = onDifficulty || (() => {});
    this.el = document.createElement('div');
    this.el.className = 'options';
    this.el.innerHTML = `
      <div class="panel">
        <h2>OPTIONS</h2>
        <h3>GRAPHICS</h3>
        <label>Quality preset<select data-opt="preset">${Object.entries(PRESETS).map(([k, p]) => `<option value="${k}">${p.label}</option>`).join('')}<option value="custom" disabled>Custom</option></select></label>
        <label>Resolution scale <span data-val="res"></span><input type="range" min="0.4" max="1" step="0.05" data-opt="res"></label>
        <label><input type="checkbox" data-opt="shadows"> Shadows</label>
        <label><input type="checkbox" data-opt="perf"> Performance HUD</label>
        <h3>MATCH</h3>
        <p class="note" data-opt="guest">The host picks map, mode and opponents of this online game.</p>
        <label>Mode<select data-opt="mode"><option value="coop">Team vs bots</option><option value="ffa">Free for all</option></select></label>
        <label>Map<select data-opt="map">${MAP_IDS.map((id) => `<option value="${id}">${MAPS[id].name}</option>`).join('')}</select></label>
        <label>Opponents<select data-opt="bots">${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}">${n} bot${n > 1 ? 's' : ''}</option>`).join('')}</select></label>
        <label>Difficulty<select data-opt="difficulty"><option value="easy">Easy</option><option value="normal">Normal</option><option value="hard">Hard</option></select></label>
        <h3>CONTROLS</h3>
        <label>Mouse sensitivity <span data-val="mouse"></span><input type="range" min="0.0005" max="0.006" step="0.0001" data-opt="mouse"></label>
        <label>Touch look <span data-val="touchSens"></span><input type="range" min="0.002" max="0.015" step="0.0005" data-opt="touchSens"></label>
        <label>Touch button size <span data-val="touchScale"></span><input type="range" min="0.8" max="1.6" step="0.05" data-opt="touchScale"></label>
        <label><input type="checkbox" data-opt="invert"> Invert Y</label>
        <label><input type="checkbox" data-opt="autofire"> Touch auto-fire on target</label>
        <label><input type="checkbox" data-opt="ai"> AI debug overlay (F3)</label>
        <h3>AUDIO</h3>
        <label>Volume <span data-val="volume"></span><input type="range" min="0" max="1" step="0.05" data-opt="volume"></label>
        <label><input type="checkbox" data-opt="mute"> Mute</label>
        <p class="note">The browser renders at your display's refresh rate. Lower the preset or resolution scale until the frame-time graph stays under the dashed 144 Hz line. On a PC the game always starts on Ultra; the other settings are saved on this device.</p>
        <div class="net-box" data-opt="netbox"></div>
        <div class="opt-buttons"><button data-opt="close">RESUME</button><button data-opt="menu" class="alt">MAIN MENU</button></div>
      </div>`;
    root.appendChild(this.el);
    this.hide();
    const $ = (k) => this.el.querySelector(`[data-opt="${k}"]`);
    const val = (k, v) => { this.el.querySelector(`[data-val="${k}"]`).textContent = v; };
    const st = settings;
    const save = () => {
      st.mouse = input.mouseSensitivity; st.touchSens = input.touchSensitivity; st.invertY = input.invertY;
      st.touchScale = touch ? touch.layoutScale : 1;
      saveSettings(st);
    };
    this.save = save;
    const sync = () => {
      const s = quality.settings;
      $('preset').value = quality.preset;
      $('shadows').checked = s.shadows;
      $('res').value = s.resScale; val('res', `${Math.round(s.resScale * 100)}%`);
      $('mouse').value = input.mouseSensitivity; val('mouse', input.mouseSensitivity.toFixed(4));
      $('touchSens').value = input.touchSensitivity; val('touchSens', input.touchSensitivity.toFixed(4));
      $('touchScale').value = touch ? touch.layoutScale : 1; val('touchScale', (touch ? touch.layoutScale : 1).toFixed(2));
      $('volume').value = st.volume; val('volume', `${Math.round(st.volume * 100)}%`);
      $('mute').checked = st.muted;
      $('invert').checked = input.invertY;
      $('autofire').checked = st.autoFire;
      $('perf').checked = hud.showPerf;
      $('ai').checked = hud.showAI;
      $('bots').value = String(st.bots);
      $('difficulty').value = st.difficulty;
      $('map').value = getMap?.() || st.map;
      const mode = getMode?.() || st.mode;
      $('mode').value = mode;
      // online guests watch the host's choice; free for all always has four players
      const guest = !!isGuest?.();
      $('guest').style.display = guest ? '' : 'none';
      for (const k of ['mode', 'map', 'bots', 'difficulty']) $(k).disabled = guest;
      if (mode === 'ffa') $('bots').disabled = true;
    };
    this.sync = sync;
    sync();
    $('preset').addEventListener('change', (e) => { quality.set(e.target.value); st.preset = e.target.value; st.overrides = {}; sync(); save(); this.onChange(); });
    $('shadows').addEventListener('change', (e) => { quality.override({ shadows: e.target.checked }); st.overrides.shadows = e.target.checked; sync(); save(); this.onChange(); });
    $('res').addEventListener('input', (e) => { quality.override({ resScale: Number(e.target.value) }); st.overrides.resScale = Number(e.target.value); sync(); save(); this.onChange(); });
    $('mouse').addEventListener('input', (e) => { input.mouseSensitivity = Number(e.target.value); sync(); save(); });
    $('touchSens').addEventListener('input', (e) => { input.touchSensitivity = Number(e.target.value); sync(); save(); });
    $('touchScale').addEventListener('input', (e) => { touch?.setScale(Number(e.target.value)); sync(); save(); });
    $('volume').addEventListener('input', (e) => { st.volume = Number(e.target.value); audio?.setVolume(st.volume); sync(); save(); });
    $('mute').addEventListener('change', (e) => { st.muted = e.target.checked; audio?.setMuted(st.muted); save(); });
    $('autofire').addEventListener('change', (e) => { st.autoFire = e.target.checked; save(); });
    $('invert').addEventListener('change', (e) => { input.invertY = e.target.checked; save(); });
    $('perf').addEventListener('change', (e) => { hud.showPerf = e.target.checked; st.perfHud = e.target.checked; save(); });
    $('ai').addEventListener('change', (e) => { hud.showAI = e.target.checked; });
    $('bots').addEventListener('change', (e) => { st.bots = Number(e.target.value); save(); this.onBots(st.bots); });
    $('difficulty').addEventListener('change', (e) => { st.difficulty = e.target.value; save(); this.onDifficulty(st.difficulty); });
    $('map').addEventListener('change', (e) => { st.map = e.target.value; save(); onMap?.(st.map); });
    $('mode').addEventListener('change', (e) => { st.mode = e.target.value; save(); onMode?.(st.mode); sync(); });
    $('close').addEventListener('click', () => this.hide(true));
    $('menu').addEventListener('click', () => onMenu?.());
    this.el.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
  }

  get autoFire() { return !!this.settings.autoFire; }
  get visible() { return this.el.style.display !== 'none'; }
  show() { this.sync(); this.el.style.display = ''; }
  hide(user) { this.el.style.display = 'none'; if (user) this.onClose?.(); }
}
