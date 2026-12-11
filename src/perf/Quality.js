// Graphics presets. Resolution scale multiplies devicePixelRatio; shadows can be switched off entirely.
export const PRESETS = {
  ultra:  { label: 'Ultra',  resScale: 1.0,  shadows: true,  shadowSize: 2048, paintMarks: 1600, paintRes: 2048, scopeRes: 768, maxDpr: 2,    lamps: 2 },
  high:   { label: 'High',   resScale: 1.0,  shadows: true,  shadowSize: 1024, paintMarks: 1200, paintRes: 2048, scopeRes: 512, maxDpr: 1.5,  lamps: 2 },
  medium: { label: 'Medium', resScale: 0.85, shadows: true,  shadowSize: 512,  paintMarks: 800, paintRes: 1536,  scopeRes: 384, maxDpr: 1.25, lamps: 0 },
  low:    { label: 'Low',    resScale: 0.7,  shadows: false, shadowSize: 512,  paintMarks: 500, paintRes: 1024,  scopeRes: 256, maxDpr: 1,    lamps: 0 },
  mobile: { label: 'Mobile', resScale: 0.6,  shadows: false, shadowSize: 512,  paintMarks: 320, paintRes: 1024,  scopeRes: 256, maxDpr: 1.5,  lamps: 0 },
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
