// Persistent options (localStorage). Everything the options menu changes is stored here and
// restored on the next load.
export const SETTINGS_KEY = 'paintball.settings.v1';

export const DEFAULT_SETTINGS = {
  preset: null,          // touch devices only (null = High); a PC always starts on Ultra (see Game)
  overrides: {},         // shadows / resScale tweaks on top of the preset
  mouse: 0.0022,
  touchSens: 0.0055,
  touchScale: 1,
  invertY: false,
  perfHud: null,         // null = auto (on for desktop, off on touch)
  volume: 0.7,
  muted: false,
  difficulty: 'normal',
  bots: 1,              // co-op: 1-6 bots
  mode: 'coop',          // 'coop' (team vs bots) or 'ffa' (free for all)
  map: 'yard',           // a map id from world/Arena.js MAPS
  name: '',              // name shown to other players online
  autoFire: false,
};

function store() { try { return globalThis.localStorage || null; } catch { return null; } }

export function loadSettings() {
  const s = store();
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse((s && s.getItem(SETTINGS_KEY)) || '{}') }; } catch { return { ...DEFAULT_SETTINGS }; }
}

export function saveSettings(settings) {
  const s = store();
  try { s?.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* private mode / quota */ }
}
