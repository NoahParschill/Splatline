// Dynamic procedural music (WebAudio, no files).
//
// MusicDirector (pure logic, no audio: node tests) turns what happens to the player into one
// intensity 0..1 and a level (calm, tension, combat, peak):
//   - enemies close by or in view, an enemy aiming at you
//   - paint flying past your head, hits taken, grenades bursting next to you (fast "danger")
//   - your own fight: shots, hits, kills (slow "heat", held while the fight goes on)
//   - low health, being the last one of your team, the final duel, the round clock running out
// It rises within a second and falls back over many seconds, so a fight does not stop dead.
//
// DynamicMusic plays it: a step sequencer in a minor key the map picks. The more intense, the more
// layers (pad, arpeggio, bass, drums, motif, chord stabs), the busier their patterns, the faster the
// tempo and the brighter the filters. A tremolo cluster and a noise riser swell the moment paint
// flies past (from the side the fire comes from), a heartbeat comes in at low health and while
// downed, stingers mark kills, hits taken, downs, revives and round ends, kill streaks lift the key,
// the clock ticks through the last ten seconds of a round, and the mix goes muffled while downed,
// out, blinded or paused. In the game the map's score (Music.js) plays the backing track; the
// director drives its energy, settles it after a round and once out, pulls it away for a moment
// when a hit lands, transposes it on a streak and dulls it at low health.
import { musicMaster } from './MusicMaster.js';

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

export const LEVELS = ['calm', 'tension', 'combat', 'peak'];
const UP = [0.25, 0.5, 0.74];   // intensity where the next level starts; it drops HYST below
const HYST = 0.07;
const LIFT = [0, 0, 2, 3, 5];   // semitones the key rises with a streak of 2, 3, 4+ kills (12 s apart at most)

// heat: slow (the fight of the last seconds), danger: fast (shot at right now); k scales both.
// cap: own shots and far enemy fire alone do not push the music past tension.
export const MUSIC_EVENTS = {
  nearMiss: { heat: 0.08, danger: 0.5 },
  shotAt: { heat: 0.06, danger: 0.35 },          // a ball bounced off you or your shield
  hurt: { heat: 0.22, danger: 0.85, sting: 'hurt' },
  blast: { heat: 0.15, danger: 0.6 },            // a grenade bursts next to you
  threat: { heat: 0.1, danger: 0.4 },            // a trap creaks above you
  contact: { heat: 0.15, sting: 'contact' },      // an enemy comes into view after a quiet while
  enemyShot: { heat: 0.04, danger: 0.05, cap: 0.5 },
  myShot: { heat: 0.03, cap: 0.42 },
  myHit: { heat: 0.06 },
  kill: { heat: 0.08, sting: 'kill' },
  allyDown: { heat: 0.1, danger: 0.15, sting: 'allyDown' },
  clutch: { heat: 0.2, sting: 'clutch' },
  down: { sting: 'down' },
  out: { sting: 'out' },
  revived: { sting: 'revived', clear: true },
  roundStart: { sting: 'start', set: 0.32 },
  // No fanfare at the end of a round: the running music gets a short boost instead (BOOST).
  roundWon: { boost: 1, outro: 5 },
  roundLost: { boost: -1, outro: 5 },
  draw: { outro: 5 },
  matchWon: { boost: 1, outro: 7 },
  matchLost: { boost: -1, outro: 7 },
};
export const BOOST = 2;   // seconds: bold and bright after a win, sagging and dark after a loss

export class MusicDirector {
  constructor() { this.reset(); }

  reset() {
    this.t = 0;
    this.heat = 0; this.danger = 0; this.hold = 0; this.outro = 0;
    this.intensity = 0.06; this.target = 0.06; this.level = 0;
    this.mood = 'menu'; this.deadT = 0; this.paused = false;
    this.lowHp = 0; this.aimed = 0; this.threat = 0; this.blind = false;
    this.stingers = [];
    this.counts = {};
    this.streak = 0; this.lastKill = -1e9; this.lift = 0; this.lastSec = undefined;
    this.boost = 0; this.boostLeft = 0; this.boostFrom = 0;
  }

  // the round-end boost right now: +1 bright and bold, -1 sagging and dark, easing in and out
  get tint() {
    return this.boostLeft > 0 ? this.boost * Math.min(1, (BOOST - this.boostLeft) / 0.12, this.boostLeft / 0.3) : 0;
  }

  event(name, k = 1) {
    const e = MUSIC_EVENTS[name];
    if (!e) return;
    this.counts[name] = (this.counts[name] || 0) + 1;
    k = clamp01(k);
    if (e.heat) {
      const h = this.heat + e.heat * k;
      this.heat = clamp01(e.cap ? Math.max(this.heat, Math.min(e.cap, h)) : h);
    }
    if (e.danger) this.danger = clamp01(this.danger + e.danger * k);
    if ((e.heat || e.danger) && !e.cap) this.hold = Math.max(this.hold, 4);
    if (e.set !== undefined) { this.heat = e.set; this.danger = 0; this.hold = 3; this.outro = 0; }
    if (e.clear) this.danger = 0;
    if (e.outro) { this.outro = e.outro; this.danger = 0; this.heat = Math.min(this.heat, 0.2); }
    if (e.outro || e.set !== undefined) { this.boost = e.boost || 0; this.boostLeft = e.boost ? BOOST : 0; this.boostFrom = this.intensity; }
    let sting = e.sting;
    if (name === 'kill') {
      // a streak lifts the key (and keeps it until you go down or the round ends)
      this.streak = this.t - this.lastKill < 12 ? this.streak + 1 : 1;
      this.lastKill = this.t;
      const lift = LIFT[Math.min(this.streak, LIFT.length - 1)];
      if (lift > this.lift) { this.lift = lift; sting = 'streak'; }
    }
    if (name === 'down' || name === 'out' || e.set !== undefined || e.outro) { this.streak = 0; this.lift = 0; }
    if (sting && this.stingers.length < 6) this.stingers.push({ name: sting, k });
  }

  // s: { menu, paused, alive, downed, hpFrac, threat 0..1, aimed 0..1, clutch, final, roundLeft (s), blind }
  update(dt, s = {}) {
    this.t += dt;
    this.paused = !!s.paused && !s.menu;
    if (this.paused) return this;   // the options menu holds the music where it is (muffled)
    const mood = s.menu ? 'menu' : s.alive === false ? (s.downed ? 'downed' : 'dead') : 'play';
    if (mood !== this.mood) { this.mood = mood; this.deadT = 0; }
    this.deadT += dt;
    this.danger *= Math.pow(0.5, dt / 0.8);
    this.hold = Math.max(0, this.hold - dt);
    if (this.hold === 0) this.heat *= Math.pow(0.5, dt / 5);
    this.outro = Math.max(0, this.outro - dt);
    this.boostLeft = Math.max(0, this.boostLeft - dt);
    if (!this.boostLeft) this.boost = 0;
    this.threat = clamp01(s.threat || 0);
    this.aimed = mood === 'play' ? clamp01(s.aimed || 0) : 0;
    this.lowHp = mood === 'play' && s.hpFrac !== undefined ? smooth(0.65, 0.2, s.hpFrac) : 0;
    this.blind = !!s.blind;
    const urgency = s.roundLeft !== undefined && s.roundLeft < 30 ? clamp01((30 - s.roundLeft) / 30) : 0;
    // the clock ticks through the last ten seconds (louder in the last three)
    const left = s.roundLeft;
    if (mood !== 'menu' && left > 0 && left < 10.5) {
      const sec = Math.ceil(left);
      if (this.lastSec !== undefined && sec !== this.lastSec && this.stingers.length < 6) this.stingers.push({ name: 'tick', k: sec <= 3 ? 1 : 0.55 });
      this.lastSec = sec;
    } else this.lastSec = undefined;
    let target;
    if (mood === 'menu') target = 0.06;
    else if (mood === 'downed') target = 0.32 + 0.3 * this.danger;
    else if (mood === 'dead') target = 0.1 + 0.25 * this.heat;
    else {
      target = Math.max(0.1 + 0.42 * this.threat, this.heat) + 0.42 * this.danger + 0.22 * this.lowHp + 0.14 * this.aimed
        + (s.clutch ? 0.14 : 0) + (s.final ? 0.1 : 0) + 0.12 * urgency;
    }
    if (this.outro > 0) target = Math.min(target, 0.1);
    // the round-end boost first lifts the music from where it was (a win) or lets it sink (a loss)
    if (this.boostLeft > 0) target = this.boost > 0 ? Math.max(this.boostFrom + 0.25, 0.6) : this.boostFrom * 0.35;
    this.target = clamp01(target);
    // up within a second; down over many (faster after the round and once you are out)
    const rate = this.target > this.intensity ? 3 : this.boostLeft > 0 ? 1.4 : this.outro > 0 ? 1.5 : mood === 'play' || mood === 'menu' ? 0.28 : 0.8;
    this.intensity += (this.target - this.intensity) * (1 - Math.exp(-dt * rate));
    while (this.level < 3 && this.intensity > UP[this.level]) this.level++;
    while (this.level > 0 && this.intensity < UP[this.level - 1] - HYST) this.level--;
    return this;
  }
}

// ---------------------------------------------------------------- the music
const KEYS = [9, 2, 4, 0, 7, 5, 11];   // A, D, E, C, G, F, B minor: the map picks one
// chords as semitones above the key's root
const CH = { i: [0, 3, 7], III: [3, 7, 10], iv: [5, 8, 12], v: [7, 10, 14], V: [7, 11, 14], VI: [8, 12, 15], VII: [10, 14, 17], bII: [1, 5, 8] };
const PROGS = [
  [['i', 'VI', 'III', 'VII'], ['i', 'iv', 'VI', 'v'], ['i', 'VII', 'VI', 'VII']],     // calm
  [['i', 'iv', 'VI', 'V'], ['i', 'VI', 'iv', 'V'], ['i', 'i', 'bII', 'i']],           // tension
  [['i', 'VI', 'VII', 'i'], ['i', 'VII', 'VI', 'V'], ['i', 'iv', 'VII', 'III']],     // combat
  [['i', 'VII', 'VI', 'V'], ['i', 'bII', 'VII', 'i'], ['VI', 'VII', 'i', 'V']],      // peak
];
// 16 steps a bar, one row per level: x = hit, o = softer, - = ghost
const KICK = ['................', 'x.........o.....', 'x.......x..o....', 'x...x...x...x.o.'];
const SNARE = ['................', '................', '....x.......x...', '....x..-....x.-.'];
const HAT = ['................', '..-...-...-...-.', 'o.x.o.x.o.x.o.x.', 'oxoxoxoxoxoxoxox'];
const BASS = ['................', 'x.......x.......', 'x.x.x.o.x.x.x.o.', 'x.xxx.xxx.xxx.xx'];
const ARP = ['x...o...x...o...', 'x.o.x.o.x.o.x.o.', 'x.ooxoo.x.ooxoo.', 'xoxoxoxoxoxoxoxo'];
const STAB = 'x..x..x...x..x..';
const ARP_ORDER = [[0, 1, 2, 1], [0, 1, 2, 3, 2, 1], [0, 2, 1, 3, 2, 4, 3, 1], [0, 3, 1, 4, 2, 5, 4, 3]];
const RHYTHMS = ['x..x..x.x.x.x...', 'x.x...x.x..x.x..', 'x...x.x...x.xx..', 'x..x..x...x.x.x.'];
const ACC = { x: 1, o: 0.6, '-': 0.3 };

export class DynamicMusic {
  constructor(audio, { lite = false, offline = false, score = null } = {}) {
    this.score = score;
    this.audio = audio;
    this.lite = lite;                 // phones: one oscillator per pad voice, no echo
    this.offline = offline;           // rendered into an OfflineAudioContext (tests, demos): no timer
    this.director = new MusicDirector();
    this.volume = 0.55;
    this.ctx = null;
    this.step = 0; this.bar = 0; this.nextT = 0; this.bpm = 84;
    this.restUntil = 0; this.arpI = 0; this.lastLevel = 0;
    this.chord = CH.i; this.motif = null; this.pick = 0;
    this.stats = { steps: 0, bars: 0, notes: 0, stingers: {} };
    this.setMap('yard', false);
  }

  rand() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }

  setVolume(v) { this.volume = v; this.score?.setVolume(v); }

  event(name, k) {
    this.director.event(name, k);
    const boost = MUSIC_EVENTS[name]?.boost;
    if (boost && this.score) this.score.boost(boost, BOOST);   // the map score bends with it (Music.boost)
  }

  // The energy the director hands the score (Game.tickScore): its own surges go higher.
  scoreLevel() {
    const d = this.director, out = d.mood === 'downed' || d.mood === 'dead';
    return Math.min(0.76, out ? Math.min(d.intensity, 0.35) : d.intensity);
  }

  // Where the fire comes from: screen angle (0 = ahead, + = right).
  setThreatDir(angle) { this.pan = Math.max(-0.85, Math.min(0.85, Math.sin(angle) * 0.9)); }

  // Each map has its own key (and dark maps a slower, duller mix).
  setMap(id, dark = false) {
    let h = 2166136261;
    for (const c of String(id)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    const pc = KEYS[h % KEYS.length];
    this.base = this.keyBase = 28 + ((pc - 4 + 12) % 12);   // bass root between E1 and D#2
    this.dark = dark;
    this.seed = h || 1;
    this.motif = null; this.bar = 0; this.step = 0;
    this.retune();
  }

  // ---- audio graph (built once the audio context runs)
  build() {
    const c = this.ctx = this.audio.ctx;
    const gain = (v, to) => { const n = c.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
    const filt = (type, f, q, to) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; if (to) n.connect(to); return n; };
    this.master = musicMaster(this.audio);   // shared EQ, saturation, glue and room with the map score
    this.out = gain(0, this.master.input);
    this.out.connect(gain(0.28, this.master.room));
    this.muffle = filt('lowpass', 20000, 0.7, this.out);
    this.bus = gain(1, this.muffle);
    this.dangerPan = c.createStereoPanner();   // the danger layer comes from the side the fire comes from
    this.dangerPan.connect(this.bus);
    this.L = { pad: gain(0, this.bus), arp: gain(0, this.bus), bass: gain(0, this.bus), drums: gain(0, this.bus), lead: gain(0, this.bus), danger: gain(0, this.dangerPan) };
    this.padF = filt('lowpass', 800, 0.8, this.L.pad);
    this.arpF = filt('lowpass', 2000, 1.5, this.L.arp);
    this.bassF = filt('lowpass', 400, 5, this.L.bass);
    this.leadF = filt('lowpass', 2400, 1.2, this.L.lead);
    this.stingOut = gain(0.9, this.out);   // stingers and the heartbeat are not muffled
    if (!this.lite) {
      // dotted-eighth echo for arpeggio, motif and stingers
      this.echo = c.createDelay(2);
      this.echo.delayTime.value = 0.5;
      const fb = gain(0.3), lp = filt('lowpass', 2600, 0.5);
      this.echo.connect(lp); lp.connect(fb); fb.connect(this.echo); lp.connect(gain(0.3, this.bus));
      this.send = filt('highpass', 320, 0.7, this.echo);   // only the mids echo, booms stay dry
      this.L.arp.connect(this.send); this.L.lead.connect(this.send); this.stingOut.connect(this.send);
    }
    // danger: a dissonant cluster with a 16th-note tremolo, and a rising noise
    const trem = gain(0.5), bp = filt('bandpass', 1500, 0.9, this.L.danger);
    trem.connect(bp);
    this.lfo = c.createOscillator(); this.lfo.frequency.value = 6;
    this.lfo.connect(gain(0.5, trem.gain)); this.lfo.start();
    this.dz = [0, 1, 2].map(() => { const o = c.createOscillator(); o.type = 'sawtooth'; o.connect(gain(0.33, trem)); o.start(); return o; });
    const n = c.createBufferSource(); n.buffer = this.audio.noise; n.loop = true;
    this.riserF = filt('bandpass', 800, 1.2);
    this.riser = gain(0, this.L.danger);
    n.connect(this.riserF); this.riserF.connect(this.riser); n.start();
    this.retune();
    this.nextT = c.currentTime + 0.1;
    if (!this.score && !this.offline && typeof setInterval !== 'undefined') this.timer = setInterval(() => this.pump(), 40);   // low frame rates do not starve it
  }

  retune() {
    if (!this.dz) return;
    const R = this.base + 36, t = this.ctx.currentTime;
    [1, 12, 6].forEach((s, i) => this.dz[i].frequency.setTargetAtTime(mtof(R + s), t, 0.05));   // b2, octave, tritone
  }

  // Per frame: the director, then the mix follows it (layers, filters, danger, muffle).
  update(dt, s = {}) {
    const d = this.director.update(dt, s);
    const a = this.audio;
    if (!a.ctx || (!this.offline && a.ctx.state !== 'running') || !a.noise) return;
    if (!this.ctx) this.build();
    this.silent = a.muted || this.volume <= 0.001;
    // schedule further ahead when frames are slow (weak devices), so the beat does not stumble
    this.dtAvg = (this.dtAvg ?? dt) * 0.9 + dt * 0.1;
    this.ahead = Math.min(0.6, Math.max(0.2, 2.5 * this.dtAvg));
    // the mix follows at 20 Hz, and only values that changed are sent (keeps the automation lists short)
    this.mixT = (this.mixT || 0) - dt;
    if (this.mixT > 0) { this.pump(); return; }
    this.mixT = 0.05;
    const I = d.intensity, now = this.ctx.currentTime, last = this.sent || (this.sent = new Map());
    const T = (p, v, tc = 0.2) => {
      const o = last.get(p);
      if (o !== undefined && Math.abs(v - o) <= 0.002 * Math.max(1, Math.abs(o))) return;
      last.set(p, v);
      p.setTargetAtTime(v, now, tc);
    };
    const tint = d.tint;   // round-end boost: a swell after a win, a sinking after a loss
    T(this.out.gain, this.silent ? 0 : this.volume * 0.6 * (0.55 + 0.65 * I) * (1 + 0.3 * Math.max(0, tint) - 0.45 * Math.max(0, -tint)), 0.1);   // louder as it gets busier
    T(this.L.pad.gain, 1 - 0.35 * I);
    T(this.L.arp.gain, 1.4 + 1.1 * I);
    T(this.L.bass.gain, smooth(0.16, 0.36, I));
    T(this.L.drums.gain, 0.8 * smooth(0.2, 0.38, I));
    T(this.L.lead.gain, 2.5 * smooth(0.45, 0.62, I));
    const dz = clamp01(d.danger * 1.1 + d.aimed * 0.25);
    T(this.L.danger.gain, 0.3 * dz, 0.05);
    T(this.riser.gain, 0.5 * dz, 0.05);
    T(this.riserF.frequency, 500 + 3500 * dz, 0.08);
    T(this.lfo.frequency, this.bpm / 15, 0.3);
    const bright = this.dark ? 0.7 : 1;
    T(this.padF.frequency, bright * (350 + 2600 * Math.pow(I, 1.4)));
    T(this.arpF.frequency, bright * (900 + 4200 * I));
    T(this.bassF.frequency, 220 + 1100 * I);
    T(this.leadF.frequency, bright * (1600 + 2600 * I));
    if (this.echo) T(this.echo.delayTime, 45 / this.bpm, 0.5);
    let m = 20000;
    if (d.mood === 'menu') m = 5000;
    if (d.paused) m = 900;
    if (d.mood === 'downed') m = 700;
    if (d.mood === 'dead') m = d.deadT < 2.5 ? 450 : 2200;
    if (d.blind) m = Math.min(m, 500);
    // a win opens the music up even when you are out; a loss closes it (the score does that itself)
    if (d.boostLeft > 0) m = d.boost > 0 ? 20000 : this.score ? m : Math.min(m, 500 + 3000 * d.boostLeft / BOOST);
    if (this.score) this.score.filterLimit = Math.min(m, d.lowHp > 0.05 ? 4400 - 2400 * d.lowHp : 20000);   // low health: tunnel hearing
    if (this.dangerPan) T(this.dangerPan.pan, this.pan || 0, 0.08);
    T(this.muffle.frequency, Math.min(m, this.ctx.sampleRate * 0.45), 0.15);
    this.pump();
  }

  // Schedules steps a little ahead of the audio clock (called per frame and by a timer).
  pump() {
    if (!this.ctx || (!this.offline && this.ctx.state !== 'running')) return;
    const now = this.ctx.currentTime;
    if (this.silent) { this.director.stingers.length = 0; this.nextT = now + 0.05; return; }
    // In game the map composer owns the backing track and clock. Keep
    // the director's accents and heartbeat on that same grid.
    if (this.score) {
      const score = this.score;
      this.bpm = score.tempo + score.energy * (score.battleTempo() - score.tempo);
      this.nextT = Math.max(now, score.next);
      if (this.base !== score.theme.key - 12) { this.base = score.theme.key - 12; this.retune(); }
      const d = this.director;
      if (d.boostLeft > 0) { /* the round-end boost plays out first (Music.boost) */ }
      else if (d.outro > 0) score.settle(this.scoreLevel(), 0.45);                              // the round is over
      else if (d.mood === 'downed' || d.mood === 'dead') score.settle(this.scoreLevel(), 0.5);  // out of the fight
      score.transpose(d.lift);
      while (this.director.stingers.length) this.playSting(this.director.stingers.shift(), now);
      const hb = d.mood === 'downed' ? 1 : d.lowHp;
      if (hb > .05 && now >= (this.nextHeart || 0)) {
        this.heart(now + .01, hb);
        this.nextHeart = now + 60 / this.bpm;
      }
      this.stats.steps = score.steps;
      this.stats.bars = score.bars;
      this.stats.notes = score.notes;
      return;
    }
    if (this.nextT < now - 0.1) this.nextT = now + 0.05;   // after a stall (hidden tab): skip, do not catch up
    while (this.director.stingers.length) this.playSting(this.director.stingers.shift(), now);
    while (this.nextT < now + (this.ahead || 0.2)) {
      const sd = 15 / this.bpm;
      this.playStep(this.nextT, sd);
      this.nextT += sd;
      this.step = (this.step + 1) % 16;
      if (this.step === 0) this.bar++;
    }
  }

  tempo() {
    const d = this.director;
    let target = 84 + 52 * d.intensity;
    if (this.dark) target -= 6;
    if (d.mood === 'downed') target = 76;
    const diff = target - this.bpm;
    this.bpm += Math.max(-3, Math.min(4, diff));
  }

  barStart(t, sd) {
    const d = this.director, L = d.level, pos = this.bar % 4;
    this.stats.bars++;
    if (this.base !== this.keyBase + d.lift) { this.base = this.keyBase + d.lift; this.retune(); }
    if (pos === 0 || !this.motif) { this.pick = Math.floor(this.rand() * 3); this.motif = this.makeMotif(); }
    const prog = d.mood === 'downed' ? PROGS[1][2] : PROGS[L][this.pick];
    this.chord = CH[prog[pos]];
    if (t < this.restUntil) { this.padDue = true; return; }
    this.padDue = false;
    this.pad(t, sd * 16);
    if (L >= 2 && (pos === 0 || L > this.lastLevel)) this.crash(t, L === 3 ? 1 : 0.7);
    this.lastLevel = L;
  }

  makeMotif() {
    const r = RHYTHMS[Math.floor(this.rand() * RHYTHMS.length)];
    let idx = 3;
    return [...r].map((c) => {
      if (c !== 'x') return null;
      idx = Math.max(1, Math.min(5, idx + Math.floor(this.rand() * 5) - 2));
      return idx;
    });
  }

  tones() { const c = this.chord; return [c[0], c[1], c[2], c[0] + 12, c[1] + 12, c[2] + 12]; }

  playStep(t, sd) {
    const d = this.director, i = this.step, L = d.level;
    if (i === 0) this.barStart(t, sd);
    if (i % 4 === 0) this.tempo();
    this.stats.steps++;
    // heartbeat: low health or downed (not muffled)
    const hb = Math.max(d.lowHp, d.mood === 'downed' ? 0.8 : 0);
    if (hb > 0.05 && (i === 0 || i === 8 || (hb > 0.6 && (i === 4 || i === 12)))) this.heart(t, hb);
    if (t < this.restUntil) return;
    if (this.padDue && i % 4 === 0) { this.padDue = false; this.pad(t, sd * (16 - i)); }   // after a stinger: back in on the beat
    const acc = (row) => ACC[row[i]] || 0;
    const fill = L >= 2 && this.bar % 4 === 3 && i >= 12;
    const k = acc(KICK[L]); if (k) this.kick(t, k);
    const sn = fill ? 0.35 + (i - 12) * 0.2 : acc(SNARE[L]); if (sn) this.snare(t, sn);
    if (fill && L === 3) this.snare(t + sd / 2, sn * 0.7);
    const h = acc(HAT[L]); if (h && !fill) this.hat(t, h, L >= 2 && i % 4 === 2);
    const b = acc(BASS[L]);
    if (b) {
      const oct = L >= 2 && (i % 4 === 3 || BASS[L][i] === 'o') ? 12 : 0;
      const approach = !oct && i >= 14 && this.bar % 4 === 3 ? 7 : 0;
      this.bassNote(t, this.base + this.chord[0] + oct + approach, L === 1 ? sd * 6 : L === 2 ? sd * 1.6 : sd * 0.9, b);
    }
    const ar = acc(ARP[L]); if (ar) this.arpNote(t, ar, L);
    if (L === 3 && STAB[i] === 'x') this.stab(t);
    if (L >= 2 && this.bar % 2 === 1 && this.motif[i] != null) this.motifNote(t, this.motif[i], sd);
  }

  // ---- instruments
  note(dest, t, f, { type = 'triangle', a = 0.005, hold = 0, r = 0.2, peak = 0.1, detune = 0, f2 = null, ft = null, lin = false } = {}) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    peak = Math.max(peak, 0.0002);
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (detune) o.detune.value = detune;
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + (ft ?? a + hold + r));
    g.gain.setValueAtTime(0.0001, t);
    if (lin) g.gain.linearRampToValueAtTime(peak, t + a); else g.gain.exponentialRampToValueAtTime(peak, t + a);
    if (hold) g.gain.setValueAtTime(peak, t + a + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + r);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + a + hold + r + 0.05);
    this.stats.notes++;
  }

  pad(t, dur) {
    const R = this.base + 24;
    for (const s of this.chord) {
      const f = mtof(R + s);
      if (this.lite) this.note(this.padF, t, f, { type: 'sawtooth', a: 0.4, hold: dur - 0.4, r: 0.9, peak: 0.05, lin: true });
      else for (const dt of [-9, 9]) this.note(this.padF, t, f, { type: 'sawtooth', a: 0.4, hold: dur - 0.4, r: 0.9, peak: 0.032, detune: dt, lin: true });
    }
    this.note(this.padF, t, mtof(R - 12 + this.chord[0]), { type: 'sine', a: 0.5, hold: dur - 0.5, r: 0.9, peak: 0.07, lin: true });
  }

  arpNote(t, k, L) {
    const ord = ARP_ORDER[L], tn = this.tones();
    const f = mtof(this.base + 36 + tn[ord[this.arpI++ % ord.length]]);
    if (L === 0) this.note(this.arpF, t, f, { type: 'sine', r: 0.6, peak: 0.07 * k });
    else if (L === 1) this.note(this.arpF, t, f, { type: 'triangle', r: 0.28, peak: 0.08 * k });
    else this.note(this.arpF, t, f, { type: 'square', r: 0.13, peak: 0.045 * k });
  }

  bassNote(t, m, dur, k) {
    const f = mtof(m);
    this.note(this.L.bass, t, f, { type: 'sine', r: dur, peak: 0.24 * k });
    this.note(this.bassF, t, f, { type: 'sawtooth', r: dur, peak: 0.13 * k });
  }

  stab(t) {
    const R = this.base + 36;
    for (const s of this.chord) this.note(this.leadF, t, mtof(R + s), { type: 'sawtooth', r: 0.1, peak: 0.04 });
  }

  motifNote(t, idx, sd) {
    const f = mtof(this.base + 36 + this.tones()[idx]);
    this.note(this.leadF, t, f, { type: 'sawtooth', a: 0.01, r: sd * 2.2, peak: 0.055 });
    this.note(this.leadF, t, f / 2, { type: 'square', a: 0.01, r: sd * 2, peak: 0.02 });
  }

  // drum hits are buffers the music master rendered once (MusicMaster.js)
  hit(dest, t, name, peak, rate = 1) {
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain();
    s.buffer = this.master.kit[name]; s.playbackRate.value = rate; g.gain.value = peak;
    s.connect(g); g.connect(dest); s.start(t);
  }

  kick(t, k, dest = this.L.drums) { this.hit(dest, t, 'kick', 0.55 * k); }

  snare(t, k, dest = this.L.drums) { this.hit(dest, t, 'snare', 0.16 * k); }

  hat(t, k, open, dest = this.L.drums) { this.hit(dest, t, open ? 'open' : 'hat', (open ? 0.05 : 0.065) * k, open ? 1.25 : 1); }

  crash(t, k, dest = this.L.drums) {
    this.audio.noiseBurst(dest, t, { type: 'highpass', f: 4500, a: 0.003, d: 1.6, peak: 0.15 * k });
    this.audio.noiseBurst(dest, t, { type: 'bandpass', f: 9000, q: 0.7, a: 0.003, d: 0.9, peak: 0.08 * k });
  }

  heart(t, k) {
    this.note(this.out, t, 62, { type: 'sine', f2: 40, ft: 0.1, a: 0.004, r: 0.16, peak: 0.55 * k });
    this.note(this.out, t + 0.19, 58, { type: 'sine', f2: 38, ft: 0.1, a: 0.004, r: 0.16, peak: 0.38 * k });
  }

  // ---- stingers
  playSting({ name, k }, now) {
    this.stats.stingers[name] = (this.stats.stingers[name] || 0) + 1;
    const sd = 15 / this.bpm, R = this.base + 36, o = this.stingOut;
    // on the next 16th of the grid (a hit taken plays at once)
    const q = name === 'hurt' || name === 'tick' ? now + 0.01 : Math.max(now + 0.01, this.nextT - sd * Math.floor((this.nextT - now) / sd));
    const line = (notes, every, opts) => notes.forEach((s, j) => this.note(o, q + j * every, mtof(R + s), opts));
    const chord = (t, notes, dur, opts) => { for (const s of notes) this.note(o, t, mtof(R + s), { a: 0.02, hold: dur, r: 0.8, lin: true, ...opts }); };
    if (this.score && name === 'hurt') this.score.impact(q, 0.22, 0.32);                       // the hit knocks the score away for a moment
    if (this.score && (name === 'down' || name === 'out')) this.score.impact(q, 0.08, 0.8);
    switch (name) {
      case 'tick':
        this.note(o, q, k >= 1 ? 2093 : 1568, { type: 'sine', a: 0.001, r: 0.07, peak: 0.13 * k });
        this.audio.noiseBurst(o, q, { type: 'highpass', f: 6000, a: 0.001, d: 0.012, peak: 0.1 * k });
        break;
      case 'streak':     // a triumphant major lift; the key rises from the next bar
        line([0, 4, 7, 12, 16], sd, { type: 'sawtooth', a: 0.004, r: 0.28, peak: 0.05 });
        line([12, 16, 19, 24, 28], sd, { type: 'square', a: 0.004, r: 0.2, peak: 0.03 });
        this.crash(q + sd * 4, 0.9, o);
        break;
      case 'kill':
        line([7, 12, 19], sd, { type: 'square', r: 0.22, peak: 0.06 });
        this.hat(q, 0.8, true, o);
        break;
      case 'hurt':
        this.note(o, q, 95, { type: 'sine', f2: 38, ft: 0.25, a: 0.003, r: 0.45, peak: 0.6 * Math.max(0.5, k) });
        for (const s of [1, 6, 12]) this.note(o, q, mtof(R - 12 + s), { type: 'sawtooth', a: 0.004, r: 0.5, peak: 0.045 });
        this.audio.noiseBurst(o, q, { type: 'bandpass', f: 600, f2: 3500, q: 1.5, a: 0.25, d: 0.15, peak: 0.1 });
        break;
      case 'contact':     // first sight of an enemy: a low hit and a dark stab
        this.note(o, q, 110, { type: 'sine', f2: 55, ft: 0.2, a: 0.003, r: 0.7, peak: 0.45 });
        for (const s of [-12, -9, -5]) this.note(o, q, mtof(R + s), { type: 'sawtooth', a: 0.005, r: 0.35, peak: 0.04 });
        this.crash(q, 0.5, o);
        break;
      case 'allyDown':
        line([-9, -10], sd * 2, { type: 'triangle', r: 0.6, peak: 0.08 });
        break;
      case 'clutch':
        for (const s of [-24, -17, -12]) this.note(o, q, mtof(R + s), { type: 'sawtooth', a: 0.01, r: 1.3, peak: 0.07 });
        this.kick(q, 1, o); this.crash(q, 0.8, o);
        break;
      case 'down':
      case 'out': {
        const notes = name === 'down' ? [7, 3, 2, 0, -5] : [12, 7, 3, 0, -12];
        this.restUntil = q + sd * 3 * notes.length + 0.4;
        line(notes, sd * 3, { type: 'triangle', r: 0.7, peak: 0.09 });
        this.note(o, q, mtof(this.base + 12), { type: 'sine', a: 0.3, hold: 1.2, r: 1.2, peak: 0.16, lin: true });
        break;
      }
      case 'revived':
        line([0, 4, 7, 12], sd, { type: 'triangle', r: 0.45, peak: 0.08 });
        break;
      case 'start': {
        // a snare roll into the first bar
        const n = 10, len = 0.8;
        for (let j = 0; j < n; j++) this.snare(q + len * (1 - Math.pow(1 - j / n, 1.4)), 0.15 + 0.5 * j / n, o);
        this.restUntil = q + len;
        this.nextT = q + len; this.step = 0; this.bar = 0; this.motif = null;
        this.kick(q + len, 1, o); this.crash(q + len, 1, o);
        break;
      }
      default: break;
    }
  }

  // test / debug view
  snapshot() {
    const d = this.director, r = (x, n = 3) => Number(x.toFixed(n));
    return {
      on: !!this.ctx && !this.silent, intensity: r(d.intensity), target: r(d.target), level: d.level, levelName: LEVELS[d.level],
      mood: d.mood, danger: r(d.danger), heat: r(d.heat), streak: d.streak, lift: d.lift, pan: r(this.pan || 0, 2), lowHp: r(d.lowHp, 2), threat: r(d.threat, 2), aimed: r(d.aimed, 2),
      bpm: Math.round(this.bpm), key: this.base % 12, steps: this.stats.steps, bars: this.stats.bars, notes: this.stats.notes,
      stingers: { ...this.stats.stingers }, events: { ...d.counts },
    };
  }
}
