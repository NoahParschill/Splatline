// Persistent options (localStorage). Everything the options menu changes is stored here and
// restored on the next load. A PC and a phone / tablet keep separate settings (they are different
// devices, but a laptop with a touch screen and its browser share one storage): 'pc' or 'touch'.
export const SETTINGS_KEY = 'paintball.settings.v1';
export const settingsKey = (device) => `${SETTINGS_KEY}.${device === 'touch' ? 'touch' : 'pc'}`;

export const DEFAULT_SETTINGS = {
  preset: null,          // null = Ultra on a PC, High on a phone / tablet
  overrides: {},         // shadows / resScale tweaks on top of the preset
  mouse: 0.0022,
  touchSens: 0.0055,
  touchScale: 1,
  invertY: false,
  perfHud: null,         // null = auto (on for desktop, off on touch)
  fpsLimit: 0,           // frames per second the game renders at most (0 = display rate)
  fpsCounter: false,     // small FPS readout in the corner
  fov: 75,               // horizontal-ish field of view of the camera (degrees, vertical in three.js)
  volume: 0.7,
  muted: false,
  music: 0.65,           // volume of the dynamic music (0 = off)
  difficulty: 'normal',
  bots: 1,              // co-op: 1-6 bots (classic: you and your friends against them)
  teamSize: 0,          // co-op: 1-6 players per team (bot teammates fill ALPHA up, BRAVO = bots); 0 = classic
  caseSize: 6,
  mode: 'coop',          // 'coop' (team vs bots) or 'ffa' (free for all)
  map: 'yard',           // a map id from world/Arena.js MAPS
  hitMode: 'one',        // 'one' = one broken ball and you are out, 'hp' = 100 HP
  revives: true,
  powerups: true,        // power-up pickups on the maps
  hand: 'right',         // hand that holds one-handed weapons (wands, pulse pistol, blade)
  name: '',              // name shown to other players online
  autoFire: false,
  keys: {},              // PC key bindings changed by the player: action -> [code, code]
};

function store() { try { return globalThis.localStorage || null; } catch { return null; } }

export function loadSettings(device = 'pc') {
  const s = store();
  try {
    // first start with separate settings: take over the shared ones saved before
    const raw = (s && (s.getItem(settingsKey(device)) ?? s.getItem(SETTINGS_KEY))) || '{}';
    const out = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    if (out.musicVolume != null) {
      out.music = out.musicVolume;
      delete out.musicVolume;
    }
    out.device = device;
    out.keys = { ...(out.keys || {}) };
    return out;
  } catch { return { ...DEFAULT_SETTINGS, device, keys: {} }; }
}

export function saveSettings(settings) {
  const s = store();
  try { s?.setItem(settingsKey(settings.device), JSON.stringify(settings)); } catch { /* private mode / quota */ }
}
