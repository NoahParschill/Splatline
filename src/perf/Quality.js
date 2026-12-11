// Graphics presets. envRes: reflection cube size (0 off), rendered one face every envEvery frames;
// flashLights / vestLights: dynamic light pools (see world/DynLights.js). paintRes / paintResLarge:
// floor paint texels along the longer side on a normal / a large (8-12 player) map.
// Resolution scale multiplies devicePixelRatio; shadows can be switched off entirely.
export const PRESETS = {
  ultra:  { label: 'Ultra',  resScale: 1.0,  shadows: true,  shadowSize: 2048, paintMarks: 1600, paintRes: 2048, paintResLarge: 4096, scopeRes: 768, maxDpr: 2,    lamps: 2, envRes: 256, envEvery: 1, flashLights: 4, vestLights: 2 },
  high:   { label: 'High',   resScale: 1.0,  shadows: true,  shadowSize: 1024, paintMarks: 1200, paintRes: 2048, paintResLarge: 3072, scopeRes: 512, maxDpr: 1.5,  lamps: 2, envRes: 128, envEvery: 1, flashLights: 4, vestLights: 2 },
  medium: { label: 'Medium', resScale: 0.85, shadows: true,  shadowSize: 512,  paintMarks: 800, paintRes: 1536, paintResLarge: 2560, scopeRes: 384, maxDpr: 1.25, lamps: 0, envRes: 64, envEvery: 2, flashLights: 2, vestLights: 0 },
  low:    { label: 'Low',    resScale: 0.7,  shadows: false, shadowSize: 512,  paintMarks: 500, paintRes: 1024, paintResLarge: 2048, scopeRes: 256, maxDpr: 1,    lamps: 0, envRes: 0, envEvery: 1, flashLights: 0, vestLights: 0 },
  mobile: { label: 'Mobile', resScale: 0.6,  shadows: false, shadowSize: 512,  paintMarks: 320, paintRes: 1024, paintResLarge: 1536, scopeRes: 256, maxDpr: 1.5,  lamps: 0, envRes: 0, envEvery: 1, flashLights: 0, vestLights: 0 },
};

export class Quality {
  constructor(initial = 'high') {
    this.preset = initial;
    this.settings = { ...PRESETS[initial] };
    this.listeners = new Set();
  }

  set(preset) {
    if (!PRESETS[preset]) return;
    this.preset = preset;
    this.settings = { ...PRESETS[preset] };
    this.emit();
  }

  override(patch) {
    Object.assign(this.settings, patch);
    this.preset = 'custom';
    this.emit();
  }

  onChange(fn) { this.listeners.add(fn); }
  emit() { for (const fn of this.listeners) fn(this.settings); }

  pixelRatio(dpr) { return Math.min(dpr, this.settings.maxDpr) * this.settings.resScale; }
}
