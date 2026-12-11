// Persistent options (localStorage). Everything the options menu changes is stored here and
// restored on the next load.
export const SETTINGS_KEY = 'paintball.settings.v1';

export const DEFAULT_SETTINGS = {
  preset: null,          // null = auto (high on desktop, mobile on touch)
  overrides: {},         // shadows / resScale tweaks on top of the preset
  mouse: 0.0022,
  touchSens: 0.0055,
  touchScale: 1,
  invertY: false,
  perfHud: true,
  volume: 0.7,
  muted: false,
  difficulty: 'normal',
  bots: 1,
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
