// The music's master section, shared by the map score (Music.js) and the director (DynamicMusic.js).
// It cuts rumble, takes some boom out of the low mids, adds a little presence and air, then soft
// saturation and a gentle bus compressor glue the parts together. The parts also send into a stereo
// room whose size each map picks. A small drum kit is rendered into buffers once, so every hit is a
// single buffer source instead of a stack of oscillators and filters.
// Everything is built once per audio context and kept on the GameAudio object.

// tanh soft clip with unity gain for small signals; peaks round off gently
const softClip = (drive, n = 2048) => Float32Array.from({ length: n }, (_, i) => Math.tanh(drive * (i / (n - 1) * 2 - 1)) / drive);

// RBJ biquad, used only while rendering the kit
function biquad(type, f, q, sr) {
  const w = 2 * Math.PI * f / sr, s = Math.sin(w), co = Math.cos(w), al = s / (2 * q), a0 = 1 + al;
  const [b0, b1, b2] = type === 'hp' ? [(1 + co) / 2, -(1 + co), (1 + co) / 2] : type === 'bp' ? [al, 0, -al] : [(1 - co) / 2, 1 - co, (1 - co) / 2];
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => { const y = (b0 * x + b1 * x1 + b2 * x2 + 2 * co * y1 - (1 - al) * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}

function render(c, seconds, fill) {
  const sr = c.sampleRate, buf = c.createBuffer(1, Math.ceil(seconds * sr), sr), d = buf.getChannelData(0);
  let s = 0x9e3779b9, peak = 0;
  const noise = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2147483648 - 1);
  fill(d, sr, noise);
  for (const v of d) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < d.length; i++) d[i] /= peak || 1;
  return buf;
}

export function drumKit(c) {
  // six square waves at inharmonic ratios through a band- and highpass: a metallic hat
  const metal = (decay) => (d, sr, noise) => {
    const fs = [205.3, 304.4, 369.6, 522.7, 540, 800], bp = biquad('bp', 8200, 0.9, sr), hp = biquad('hp', 6800, 0.7, sr), hn = biquad('hp', 7500, 0.7, sr), lp = biquad('lp', 12500, 0.7, sr);
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      let m = 0;
      for (const f of fs) m += (t * f % 1 < 0.5 ? 1 : -1);
      d[i] = lp(hp(bp(m / 6)) + 0.35 * hn(noise())) * Math.exp(-t / decay) * Math.min(1, t / 0.0006);
    }
  };
  return {
    // the pitch falls fast (a punch, not a boom), a click on top, a short tail, a touch of clip
    kick: render(c, 0.5, (d, sr, noise) => {
      const lp = biquad('lp', 4500, 0.7, sr);
      for (let i = 0, ph = 0; i < d.length; i++) {
        const t = i / sr;
        ph += 2 * Math.PI * (55 + 120 * Math.exp(-t / 0.028)) / sr;
        const body = Math.sin(ph) * (0.82 * Math.exp(-t / 0.07) + 0.18 * Math.exp(-t / 0.2)) * Math.min(1, t / 0.0012);
        d[i] = Math.tanh(1.7 * (body + 0.45 * lp(noise()) * Math.exp(-t / 0.0035))) / Math.tanh(1.7);
      }
    }),
    // two tuned shell modes and a bright burst of wires
    snare: render(c, 0.38, (d, sr, noise) => {
      const hp = biquad('hp', 1300, 0.7, sr), lp = biquad('lp', 9000, 0.7, sr);
      for (let i = 0, ph = 0; i < d.length; i++) {
        const t = i / sr;
        ph += 2 * Math.PI * 182 * (1 + 0.22 * Math.exp(-t / 0.012)) / sr;
        d[i] = 0.62 * Math.sin(ph) * Math.exp(-t / 0.05) + 0.3 * Math.sin(ph * 1.8) * Math.exp(-t / 0.028) +
          0.85 * lp(hp(noise())) * Math.exp(-t / 0.07) * Math.min(1, t / 0.0008);
      }
    }),
    hat: render(c, 0.12, metal(0.021)),
    open: render(c, 0.6, metal(0.15)),
  };
}

// a stereo impulse response: decorrelated noise per side, a few early reflections, highs die first
export function impulse(c, seconds) {
  const sr = c.sampleRate, n = Math.ceil(seconds * sr), pre = Math.floor(0.011 * sr);
  const buf = c.createBuffer(2, n, sr);
  let s = 0x2545f491;
  const noise = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2147483648 - 1);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let y = 0, energy = 0;
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / sr, a = 0.08 + 0.75 * Math.exp(-t / (seconds * 0.22));   // one-pole damping that closes over time
      y += a * (noise() - y);
      d[i] = y * Math.exp(-6.9 * t / seconds) * Math.min(1, t / 0.006);
    }
    for (let k = 0; k < 7; k++) {
      const i = pre + Math.floor((0.004 + noise() ** 2 * 0.06) * sr);
      d[i] += noise() * 0.9 * (1 - k / 9);
    }
    for (const v of d) energy += v * v;
    const norm = 1 / Math.sqrt(energy || 1);
    for (let i = 0; i < n; i++) d[i] *= norm;
  }
  return buf;
}

export function musicMaster(audio) {
  const c = audio.ctx;
  if (audio.musicMaster?.ctx === c) return audio.musicMaster;
  const lite = !!audio.lite;   // phones: shorter rooms, no oversampling
  const gain = (v) => { const g = c.createGain(); g.gain.value = v; return g; };
  const filt = (type, f, q = 0.71, db = 0) => {
    const b = c.createBiquadFilter();
    b.type = type; b.frequency.value = Math.min(f, c.sampleRate * 0.45); b.Q.value = q; b.gain.value = db;
    return b;
  };
  const chain = (...nodes) => { for (let i = 1; i < nodes.length; i++) nodes[i - 1].connect(nodes[i]); return nodes[0]; };

  const input = gain(1);
  const shaper = c.createWaveShaper();
  shaper.curve = softClip(1.9);
  shaper.oversample = lite ? 'none' : '2x';
  const glue = c.createDynamicsCompressor();
  glue.threshold.value = -21; glue.knee.value = 10; glue.ratio.value = 2.2; glue.attack.value = 0.014; glue.release.value = 0.24;
  chain(input, filt('highpass', 34), filt('peaking', 230, 0.9, -3), filt('peaking', 3100, 0.8, 2), filt('highshelf', 7500, 0.71, 3),
    shaper, glue, gain(0.56), audio.master);   // the compressor adds its own makeup gain (about +7 dB)

  // room: the sends are highpassed, so bass and kick stay dry and the space does not get muddy
  const room = gain(1), tone = filt('lowpass', 7500, 0.5), wet = gain(0.9);
  chain(room, filt('highpass', 280, 0.6), tone);
  wet.connect(glue);
  let conv = null, size = 0;
  return (audio.musicMaster = {
    ctx: c, input, room, lite,
    get kit() { return this._kit || (this._kit = drumKit(c)); },
    // Each map picks its room: the haunted manor rings long, the folk maps stay close.
    size(seconds) {
      seconds = lite ? Math.min(seconds, 1.2) : seconds;
      if (Math.abs(seconds - size) < 0.15) return;
      size = seconds;
      const now = c.currentTime, node = c.createConvolver(), fade = gain(0);
      node.normalize = false;
      node.buffer = impulse(c, seconds);
      tone.connect(node); node.connect(fade); fade.connect(wet);
      fade.gain.setTargetAtTime(1, now, 0.2);
      if (conv) {   // crossfade, then let the old room go
        const old = conv;
        old.fade.gain.setTargetAtTime(0, now, 0.2);
        if (typeof setTimeout !== 'undefined') setTimeout(() => tone.disconnect(old.node), 2500);
      }
      conv = { node, fade };
    },
  });
}
