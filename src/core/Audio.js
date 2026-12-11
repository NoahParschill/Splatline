// Procedural game audio (WebAudio): every sound is synthesized at runtime, no files.
// Positional cues use a PannerNode; the listener follows the camera. Every played cue is logged
// (also when audio is muted or not yet unlocked) so tests can assert that the right cues fire.
export const CUES = [
  'shot_spring', 'shot_pump', 'shot_auto', 'splat', 'bounce', 'reload', 'empty', 'switch', 'step', 'land', 'jump',
  'mantle', 'slide', 'hitmarker', 'elim', 'out', 'round', 'grenadeThrow', 'grenadeBounce', 'grenadeBurst', 'shield',
  'smokePop', 'flashBang', 'freezeBurst', 'flashRing', 'nadeSelect', 'spell_spring', 'spell_pump', 'spell_auto',
  'blaster_spring', 'blaster_auto', 'pulse_spring', 'pulse_pump', 'pulse_auto', 'bladeSwing', 'bladeHit', 'bladeClash', 'deflect',
];

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.volume = 0.7;
    this.muted = false;
    this.log = [];          // last cues: { cue, t }
    this.counts = {};
    this.noiseOfs = 0;
  }

  // Must be called from a user gesture (click / tap / key).
  unlock() {
    if (typeof window === 'undefined') return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!this.ctx) {
      this.ctx = new AC({ latencyHint: 'interactive' });
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 4;
      this.master = this.ctx.createGain();
      this.master.connect(comp); comp.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      let s = 12345;
      for (let i = 0; i < len; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; d[i] = s / 2147483648 - 1; }
      this.applyVolume();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setVolume(v) { this.volume = v; this.applyVolume(); }
  setMuted(m) { this.muted = m; this.applyVolume(); }
  applyVolume() { if (this.master) this.master.gain.value = this.muted ? 0 : this.volume; }

  setListener(pos, fwd) {
    if (!this.ctx) return;
    const l = this.ctx.listener, t = this.ctx.currentTime;
    if (l.positionX) {
      l.positionX.setValueAtTime(pos.x, t); l.positionY.setValueAtTime(pos.y, t); l.positionZ.setValueAtTime(pos.z, t);
      l.forwardX.setValueAtTime(fwd.x, t); l.forwardY.setValueAtTime(fwd.y, t); l.forwardZ.setValueAtTime(fwd.z, t);
      l.upX.setValueAtTime(0, t); l.upY.setValueAtTime(1, t); l.upZ.setValueAtTime(0, t);
    } else { l.setPosition(pos.x, pos.y, pos.z); l.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0); }
  }

  // ---- building blocks
  out(pos) {
    if (!pos) return this.master;
    const p = this.ctx.createPanner();
    p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 4; p.rolloffFactor = 1.1; p.maxDistance = 80;
    if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z);
    p.connect(this.master);
    return p;
  }
  env(dest, t0, a, d, peak) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
    g.connect(dest);
    return g;
  }
  noiseBurst(dest, t0, { type = 'bandpass', f = 1000, f2 = null, q = 1, a = 0.003, d = 0.1, peak = 0.5 }) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const filt = this.ctx.createBiquadFilter();
    filt.type = type; filt.frequency.setValueAtTime(f, t0); filt.Q.value = q;
    if (f2) filt.frequency.exponentialRampToValueAtTime(f2, t0 + a + d);
    src.connect(filt); filt.connect(this.env(dest, t0, a, d, peak));
    this.noiseOfs = (this.noiseOfs + 0.137) % 0.5;   // vary the noise slice (audio only, no RNG needed)
    src.start(t0, this.noiseOfs, a + d + 0.05);
  }
  tone(dest, t0, { type = 'sine', f = 440, f2 = null, a = 0.003, d = 0.1, peak = 0.3 }) {
    const o = this.ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + a + d);
    o.connect(this.env(dest, t0, a, d, peak));
    o.start(t0); o.stop(t0 + a + d + 0.05);
  }

  // ---- cues
  play(cue, { pos = null, gain = 1 } = {}) {
    this.log.push({ cue, t: typeof performance !== 'undefined' ? performance.now() : 0 });
    if (this.log.length > 200) this.log.shift();
    this.counts[cue] = (this.counts[cue] || 0) + 1;
    if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
    const t = this.ctx.currentTime + 0.005;
    const o = this.out(pos);
    const g = (v) => v * gain;
    switch (cue) {
      case 'shot_spring':
        this.tone(o, t, { f: 110, f2: 45, d: 0.16, peak: g(0.5) });
        this.noiseBurst(o, t, { f: 700, q: 0.8, d: 0.1, peak: g(0.6) });
        this.noiseBurst(o, t + 0.02, { type: 'highpass', f: 3000, d: 0.28, peak: g(0.12) });   // spring hiss
        break;
      case 'shot_pump':
        this.tone(o, t, { f: 140, f2: 60, d: 0.1, peak: g(0.45) });
        this.noiseBurst(o, t, { f: 950, q: 1, d: 0.07, peak: g(0.55) });
        this.noiseBurst(o, t + 0.2, { type: 'highpass', f: 2500, d: 0.025, peak: g(0.25) });  // pump clack
        this.noiseBurst(o, t + 0.29, { type: 'highpass', f: 2000, d: 0.03, peak: g(0.3) });
        break;
      case 'shot_auto':
        this.tone(o, t, { f: 170, f2: 90, d: 0.05, peak: g(0.3) });
        this.noiseBurst(o, t, { f: 1200, q: 1.2, d: 0.045, peak: g(0.42) });
        break;
      case 'splat':
        this.noiseBurst(o, t, { type: 'lowpass', f: 1400, f2: 300, d: 0.13, peak: g(0.5) });
        this.tone(o, t, { type: 'triangle', f: 240, f2: 70, d: 0.09, peak: g(0.18) });
        break;
      case 'bounce': this.tone(o, t, { f: 1500, f2: 900, d: 0.07, peak: g(0.22) }); break;
      case 'reload':
        [0, 0.22, 0.5].forEach((dt, i) => this.noiseBurst(o, t + dt, { type: 'highpass', f: 1800 + i * 600, d: 0.03, peak: g(0.25) }));
        break;
      case 'empty': this.noiseBurst(o, t, { type: 'highpass', f: 4000, d: 0.02, peak: g(0.25) }); break;
      case 'switch':
        this.noiseBurst(o, t, { type: 'highpass', f: 2200, d: 0.025, peak: g(0.2) });
        this.noiseBurst(o, t + 0.12, { type: 'bandpass', f: 1400, d: 0.03, peak: g(0.22) });
        break;
      case 'step': this.noiseBurst(o, t, { type: 'lowpass', f: 520, d: 0.06, peak: g(0.16) }); break;
      case 'land': this.noiseBurst(o, t, { type: 'lowpass', f: 300, d: 0.11, peak: g(0.4) }); break;
      case 'jump': this.noiseBurst(o, t, { type: 'bandpass', f: 600, d: 0.05, peak: g(0.12) }); break;
      case 'mantle': this.noiseBurst(o, t, { type: 'bandpass', f: 1500, f2: 700, d: 0.22, peak: g(0.16) }); break;
      case 'slide': this.noiseBurst(o, t, { type: 'bandpass', f: 900, f2: 400, a: 0.03, d: 0.5, peak: g(0.22) }); break;
      case 'hitmarker':
        this.tone(o, t, { f: 1900, d: 0.05, peak: g(0.2) });
        this.tone(o, t + 0.04, { f: 2500, d: 0.06, peak: g(0.16) });
        break;
      case 'elim':
        this.tone(o, t, { type: 'triangle', f: 660, d: 0.1, peak: g(0.25) });
        this.tone(o, t + 0.09, { type: 'triangle', f: 990, d: 0.16, peak: g(0.25) });
        break;
      case 'out': this.tone(o, t, { type: 'sawtooth', f: 420, f2: 110, a: 0.01, d: 0.45, peak: g(0.16) }); break;
      case 'round':
        for (const dt of [0, 0.42]) { this.tone(o, t + dt, { type: 'square', f: 330, a: 0.01, d: 0.3, peak: g(0.1) }); this.tone(o, t + dt, { type: 'square', f: 440, a: 0.01, d: 0.3, peak: g(0.08) }); }
        break;
      case 'grenadeThrow': this.noiseBurst(o, t, { type: 'bandpass', f: 400, f2: 1600, a: 0.02, d: 0.28, peak: g(0.25) }); break;
      case 'grenadeBounce': this.tone(o, t, { type: 'triangle', f: 720, f2: 520, d: 0.08, peak: g(0.2) }); break;
      case 'grenadeBurst':
        this.tone(o, t, { f: 80, f2: 28, a: 0.005, d: 0.55, peak: g(0.7) });
        this.noiseBurst(o, t, { type: 'lowpass', f: 2200, f2: 200, a: 0.005, d: 0.45, peak: g(0.7) });
        for (let i = 0; i < 4; i++) this.noiseBurst(o, t + 0.05 + i * 0.04, { type: 'lowpass', f: 1200, d: 0.08, peak: g(0.25) });
        break;
      case 'spell_spring':   // a charged crack with a rising shimmer
        this.tone(o, t, { type: 'sawtooth', f: 220, f2: 1400, a: 0.004, d: 0.16, peak: g(0.16) });
        this.noiseBurst(o, t, { type: 'bandpass', f: 2600, f2: 800, q: 2, a: 0.002, d: 0.22, peak: g(0.45) });
        this.tone(o, t + 0.03, { f: 1800, f2: 2600, a: 0.01, d: 0.35, peak: g(0.06) });
        break;
      case 'spell_pump':     // a wide whoosh with a low thump
        this.tone(o, t, { f: 120, f2: 55, d: 0.18, peak: g(0.45) });
        this.noiseBurst(o, t, { type: 'bandpass', f: 1200, f2: 300, q: 0.7, a: 0.004, d: 0.26, peak: g(0.5) });
        this.tone(o, t + 0.01, { type: 'triangle', f: 660, f2: 990, d: 0.12, peak: g(0.07) });
        break;
      case 'spell_auto':     // short zips
        this.tone(o, t, { type: 'triangle', f: 1500, f2: 700, a: 0.002, d: 0.06, peak: g(0.14) });
        this.noiseBurst(o, t, { type: 'highpass', f: 3500, d: 0.05, peak: g(0.16) });
        break;
      case 'blaster_spring':   // heavy bolt: a falling zap with a deep body
        this.tone(o, t, { type: 'sawtooth', f: 1800, f2: 140, a: 0.002, d: 0.22, peak: g(0.22) });
        this.tone(o, t, { type: 'square', f: 260, f2: 60, a: 0.002, d: 0.18, peak: g(0.16) });
        this.noiseBurst(o, t, { type: 'bandpass', f: 1800, f2: 400, q: 1.5, a: 0.002, d: 0.14, peak: g(0.25) });
        break;
      case 'blaster_auto':     // the classic falling 'pew'
        this.tone(o, t, { type: 'sawtooth', f: 2400, f2: 300, a: 0.001, d: 0.11, peak: g(0.16) });
        this.tone(o, t, { type: 'square', f: 900, f2: 160, a: 0.001, d: 0.08, peak: g(0.07) });
        break;
      case 'pulse_spring':     // a bright beam whine
        this.tone(o, t, { type: 'sine', f: 1300, f2: 2400, a: 0.004, d: 0.26, peak: g(0.16) });
        this.tone(o, t, { type: 'triangle', f: 650, f2: 1200, a: 0.004, d: 0.26, peak: g(0.1) });
        break;
      case 'pulse_pump':       // a wide warble
        for (let i = 0; i < 3; i++) this.tone(o, t + i * 0.012, { type: 'triangle', f: 700 + i * 260, f2: 300 + i * 90, a: 0.002, d: 0.16, peak: g(0.1) });
        this.noiseBurst(o, t, { type: 'bandpass', f: 1500, f2: 500, q: 1, d: 0.14, peak: g(0.18) });
        break;
      case 'pulse_auto':       // short chirps
        this.tone(o, t, { type: 'sine', f: 1900, f2: 1100, a: 0.001, d: 0.05, peak: g(0.13) });
        break;
      case 'bladeSwing':       // humming whoosh
        this.tone(o, t, { type: 'sawtooth', f: 95, f2: 160, a: 0.02, d: 0.28, peak: g(0.16) });
        this.tone(o, t, { type: 'sine', f: 190, f2: 320, a: 0.02, d: 0.28, peak: g(0.12) });
        this.noiseBurst(o, t, { type: 'bandpass', f: 600, f2: 1800, q: 0.8, a: 0.04, d: 0.24, peak: g(0.12) });
        break;
      case 'bladeHit':         // sizzling cut
        this.noiseBurst(o, t, { type: 'highpass', f: 2500, f2: 900, a: 0.002, d: 0.3, peak: g(0.35) });
        this.tone(o, t, { type: 'sawtooth', f: 140, f2: 70, d: 0.25, peak: g(0.2) });
        break;
      case 'bladeClash':       // two blades meeting: crackle and ring
        this.noiseBurst(o, t, { type: 'highpass', f: 3000, a: 0.001, d: 0.18, peak: g(0.45) });
        this.tone(o, t, { type: 'square', f: 420, f2: 260, a: 0.001, d: 0.3, peak: g(0.14) });
        this.tone(o, t, { type: 'sine', f: 1260, d: 0.4, peak: g(0.06) });
        break;
      case 'deflect':          // a bolt knocked away: zing
        this.tone(o, t, { type: 'sawtooth', f: 600, f2: 2600, a: 0.001, d: 0.12, peak: g(0.18) });
        this.noiseBurst(o, t, { type: 'highpass', f: 4000, a: 0.001, d: 0.08, peak: g(0.3) });
        break;
      case 'smokePop':   // a pop, then the long hiss of the cloud pouring out
        this.tone(o, t, { f: 180, f2: 70, d: 0.12, peak: g(0.35) });
        this.noiseBurst(o, t + 0.03, { type: 'highpass', f: 2400, f2: 1200, a: 0.25, d: 2.6, peak: g(0.14) });
        this.noiseBurst(o, t + 0.03, { type: 'bandpass', f: 900, q: 0.6, a: 0.15, d: 1.6, peak: g(0.12) });
        break;
      case 'flashBang':  // sharp crack and a ringing tail
        this.noiseBurst(o, t, { type: 'highpass', f: 1200, a: 0.001, d: 0.22, peak: g(0.95) });
        this.tone(o, t, { type: 'square', f: 140, f2: 40, a: 0.001, d: 0.25, peak: g(0.45) });
        this.noiseBurst(o, t + 0.02, { type: 'lowpass', f: 3000, f2: 300, a: 0.002, d: 0.6, peak: g(0.5) });
        break;
      case 'freezeBurst':  // glassy crack, ice crystals tinkling
        this.noiseBurst(o, t, { type: 'highpass', f: 4000, a: 0.002, d: 0.12, peak: g(0.4) });
        this.tone(o, t, { f: 90, f2: 50, d: 0.3, peak: g(0.35) });
        for (let i = 0; i < 6; i++) this.tone(o, t + 0.04 + i * 0.05, { type: 'triangle', f: 2600 + ((i * 733) % 1900), d: 0.18, peak: g(0.05) });
        this.noiseBurst(o, t + 0.05, { type: 'bandpass', f: 6000, q: 2, a: 0.05, d: 0.9, peak: g(0.1) });
        break;
      case 'flashRing':  // the own ears ringing after a flash
        this.tone(this.master, t, { f: 3600, a: 0.02, d: 2.6, peak: g(0.07) });
        this.tone(this.master, t, { f: 3720, a: 0.02, d: 2.2, peak: g(0.04) });
        break;
      case 'nadeSelect':
        this.tone(o, t, { type: 'triangle', f: 980, f2: 1320, d: 0.06, peak: g(0.12) });
        break;
      case 'shield':
        this.tone(o, t, { f: 520, a: 0.02, d: 0.3, peak: g(0.1) });
        this.tone(o, t, { f: 780, a: 0.02, d: 0.3, peak: g(0.08) });
        break;
      case 'pickup':     // a bright rising arpeggio
        this.tone(o, t, { type: 'triangle', f: 660, d: 0.08, peak: g(0.16) });
        this.tone(o, t + 0.07, { type: 'triangle', f: 880, d: 0.08, peak: g(0.16) });
        this.tone(o, t + 0.14, { type: 'triangle', f: 1320, d: 0.16, peak: g(0.16) });
        break;
      case 'revive':     // warm two-note chime
        this.tone(o, t, { f: 523, a: 0.02, d: 0.35, peak: g(0.16) });
        this.tone(o, t + 0.12, { f: 784, a: 0.02, d: 0.45, peak: g(0.16) });
        break;
      case 'hurt': this.noiseBurst(o, t, { type: 'lowpass', f: 900, f2: 300, d: 0.14, peak: g(0.3) }); break;
      case 'armorBreak': this.tone(o, t, { type: 'square', f: 1200, f2: 300, d: 0.18, peak: g(0.12) }); break;
      case 'jet': this.noiseBurst(o, t, { type: 'bandpass', f: 700, f2: 500, a: 0.02, d: 0.18, peak: g(0.1) }); break;
      case 'creak':      // a trap about to fall: groaning wood, dust trickling
        this.tone(o, t, { type: 'sawtooth', f: 90, f2: 140, a: 0.05, d: 0.5, peak: g(0.08) });
        this.tone(o, t + 0.25, { type: 'sawtooth', f: 130, f2: 70, a: 0.04, d: 0.4, peak: g(0.07) });
        this.noiseBurst(o, t, { type: 'highpass', f: 3000, a: 0.1, d: 0.6, peak: g(0.05) });
        break;
      default: break;
    }
  }
}
