// Graphics presets. Resolution scale multiplies devicePixelRatio; shadows can be switched off entirely.
export const PRESETS = {
  ultra:  { label: 'Ultra',  resScale: 1.0,  shadows: true,  shadowSize: 2048, paintMarks: 400, scopeRes: 768, maxDpr: 2 },
  high:   { label: 'High',   resScale: 1.0,  shadows: true,  shadowSize: 1024, paintMarks: 300, scopeRes: 512, maxDpr: 1.5 },
  medium: { label: 'Medium', resScale: 0.85, shadows: true,  shadowSize: 512,  paintMarks: 200, scopeRes: 384, maxDpr: 1.25 },
  low:    { label: 'Low',    resScale: 0.7,  shadows: false, shadowSize: 512,  paintMarks: 120, scopeRes: 256, maxDpr: 1 },
  mobile: { label: 'Mobile', resScale: 0.6,  shadows: false, shadowSize: 512,  paintMarks: 80,  scopeRes: 256, maxDpr: 1.5 },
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
