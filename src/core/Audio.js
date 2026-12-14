// Procedural WebAudio effects. The Undercover dialogue bank uses the same master bus.
// Positional cues use a PannerNode; the listener follows the camera. Every played cue is logged
// (also when audio is muted or not yet unlocked) so tests can assert that the right cues fire.
export const CUES = [
  'shot_spring', 'shot_pump', 'shot_auto', 'splat', 'bounce', 'reload', 'empty', 'switch', 'step', 'doorOpen', 'doorClose', 'victory', 'defeat', 'draw', 'yodel', 'land', 'jump',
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
    this.variation = 0;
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
  out(pos, cue) {
    if (!pos) return this.master;
    const p = this.ctx.createPanner();
    const impact=/^(shot|spell|pulse|blaster)_/.test(cue);
    const spatial = impact || ['step','doorOpen','doorClose','yodel'].includes(cue);
    p.panningModel = spatial ? 'HRTF' : 'equalpower'; p.distanceModel = 'inverse';
    p.refDistance = cue === 'yodel' ? 16 : impact ? 8 : spatial ? 5.5 : 4; p.rolloffFactor = 1.1; p.maxDistance = 80;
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

  // Chest / falsetto call. Audio-only random choices never touch the match RNG.
  yodel(out, at, gain) {
    const rand = Math.random, key = 171 + rand()*49, beat = .142 + rand()*.032;
    const vowels = [[480,820],[340,1920],[730,1180],[310,2360],[550,1740]]; // å ö a i e
    const melody = [0,12,7,rand()<.5?16:19,12,4,14,7,0];
    melody.forEach((note,i)=>{
      const high = note>=12, last=i===melody.length-1;
      const len = beat*(last?2.9:i===3?1.65:.82+rand()*.36);
      const f = key*2**(note/12), voice = this.ctx.createOscillator();
      voice.type = 'sawtooth';
      voice.frequency.setValueAtTime(f*(high?.77:.92),at);
      voice.frequency.exponentialRampToValueAtTime(f,at+.036);
      for(let j=1;j<=12;j++) voice.frequency.linearRampToValueAtTime(
        f*(1+.022*Math.sin(j*len*3.4)-(last?.36*j/12:0)),at+.036+(len-.036)*j/12);
      const amp = this.ctx.createGain();
      amp.gain.setValueAtTime(0,at);
      amp.gain.linearRampToValueAtTime(.42*gain,at+.026);
      amp.gain.linearRampToValueAtTime(.32*gain,at+len*.72);
      amp.gain.linearRampToValueAtTime(0,at+len);
      amp.connect(out);
      const vowel = high ? (rand()<.5?3:1) : (i===0||last?0:rand()<.5?2:4);
      vowels[vowel].forEach((hz,k)=>{
        const filter = this.ctx.createBiquadFilter();
        filter.type='bandpass'; filter.Q.value=k?5:2;
        filter.frequency.setValueAtTime(k?2150:320,at);
        filter.frequency.exponentialRampToValueAtTime(hz,at+.044);
        voice.connect(filter); filter.connect(amp);
      });
      voice.start(at); voice.stop(at+len);
      at += len;
    });
  }

  // Sole, weight transfer and surface texture have independent envelopes.
  foot(o,t,s,g,landing=false) {
    const j=1+.052*Math.sin(++this.variation*2.39);
    const stride=landing?1.32:(this.leftFoot=!this.leftFoot)?1.03:.97;
    const k=j*stride, soft=['grass','cloth','snow','sand'].includes(s);
    const noise=(dt,f,end,d,level,q=.88)=>this.noiseBurst(o,t+dt,{f:f*j,f2:end,d,peak:g(level*stride),q});
    const note=(dt,f,end,d,level)=>this.tone(o,t+dt,{f:f*k,f2:end*j,d,peak:g(level*stride)});
    note(0,landing?145:172,soft?49:66,landing?.22:.135,soft?.115:.175);
    noise(0,soft?580:990,240,.12,soft?.31:.46);
    const toe=landing?.023:.052*k;
    switch(s){
      case 'metal':
        noise(.002,4300,1450,.046,.33);
        note(.003,612,581,.21,.066);note(.006,1032,987,.14,.037);
        noise(toe,1860,850,.079,.31);break;
      case 'wood':
        note(.002,266,206,.146,.119);note(.014,448,430,.103,.044);
        noise(toe,1290,590,.092,.31,1.35);break;
      case 'glass':
        note(.006,1530,1500,.18,.042);noise(toe,3200,1750,.075,.22);break;
      case 'water':
        noise(0,880,2850,.14,.37);noise(toe,4380,980,.24,.31);
        note(toe,360,745,.09,.067);note(toe+.047,590,990,.055,.036);break;
      case 'snow':
        noise(.002,3700,1330,.177,.34);noise(toe,1900,600,.22,.35,1.7);
        noise(toe+.032,4900,3090,.11,.17);break;
      case 'gravel':
        for(let i=0;i<5;i++)noise(i*.023*j,2150+(i*1379)%3200,1270,.05,.22-i*.02,1.55);
        noise(toe,1120,510,.136,.29);break;
      case 'sand':
        noise(.008,1180,570,.16,.29);noise(toe,3800,1560,.185,.16);break;
      case 'grass':
        noise(.006,1600,3700,.085,.21);noise(toe,4210,1820,.134,.18);
        noise(toe+.048,1950,900,.095,.16);break;
      case 'cloth':
        noise(.016,710,290,.14,.23);noise(toe,1180,510,.084,.085);break;
      default:
        noise(.002,2810,1200,.048,.29);noise(toe,1620,650,.11,.27);
        note(.011,344,292,.068,.04);
    }
  }

  paint(o,t,s,g,cue) {
    const j=1+.055*Math.sin(++this.variation*2.39);
    const body=cue==='shot_spring'?1.22:cue==='shot_pump'?1.08:.94;
    const muted=['snow','sand','cloth','grass'].includes(s);
    // Keep the wet pop recognisable. Only the short reflection changes material.
    this.noiseBurst(o,t,{f:muted?1640:2580,f2:620,d:.051,q:.7,peak:g(.53*body)});
    this.tone(o,t,{type:'triangle',f:325*j/body,f2:78,d:.082*body,peak:g(.255*body)});
    this.noiseBurst(o,t+.013,{f:920*j,f2:260,d:.114,peak:g(.38)});
    const tail={metal:[1260,.135,.045],wood:[361,.102,.069],glass:[2090,.165,.045],stone:[696,.065,.037]}[s];
    if(tail)this.tone(o,t+.003,{f:tail[0]*j,f2:tail[0]*.97*j,d:tail[1],peak:g(tail[2])});
    else if(s==='water')this.noiseBurst(o,t+.012,{f:730,f2:3500,d:.17,peak:g(.24)});
    else this.noiseBurst(o,t+.005,{f:s==='gravel'?3860:920,f2:480,d:.102,peak:g(.17)});
  }

  // ---- cues
  play(cue, { pos = null, gain = 1, surface = null } = {}) {
    this.log.push({ cue, surface, t: typeof performance !== 'undefined' ? performance.now() : 0 });
    if (this.log.length > 200) this.log.shift();
    this.counts[cue] = (this.counts[cue] || 0) + 1;
    if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
    const t = this.ctx.currentTime + 0.005;
    const o = this.out(pos, cue);
    const g = (v) => v * gain;
    if (/^(spell|blaster|pulse)_/.test(cue)) this.paint(o,t,surface,v=>g(v*.56),cue);
    switch (cue) {
      case 'shot_spring': case 'shot_pump': case 'shot_auto':
        this.paint(o,t,surface,g,cue);break;
      case 'splat':
        this.noiseBurst(o,t+.017,{f:2200,f2:420,q:.72,d:.105,peak:g(.49)});
        this.noiseBurst(o,t+.039,{f:3500,f2:1200,q:1.2,d:.076,peak:g(.25)});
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
      case 'step': this.foot(o,t,surface,g);break;
      case 'doorOpen': case 'doorClose': {
        const open = cue === 'doorOpen', duration = open ? .21 : .32;
        this.noiseBurst(o,t,{f:open?3400:1600,f2:open?900:2900,a:.018,d:duration,peak:g(.38)});
        for (const k of [1,2.01]) this.tone(o,t,{type:'triangle',f:(open?120:320)*k,
          f2:(open?430:85)*k,a:.055,d:duration,peak:g(.16/k)});
        this.tone(o,t+duration,{f:open?135:185,f2:48,d:.19,peak:g(open?.2:.34)});
        this.noiseBurst(o,t+duration,{f:880,d:.095,peak:g(.42)});
        if (!open) this.noiseBurst(o,t+duration+.055,{f:2450,d:.085,peak:g(.25)});
        break;
      }
      case 'victory': case 'defeat': case 'draw': {
        const win = cue === 'victory';
        const chords = win ? [[48,60,67],[52,64,72],[55,67,76],[59,71,79],[60,67,76,84]]
          : cue === 'defeat' ? [[45,57,64],[41,56,60],[38,53,59],[35,50,56],[33,45,52,60]] : [[50,57],[50,62]];
        chords.forEach((notes,i)=>{
          const at = t + i*(win?.139:.213), last = i === chords.length-1;
          this.tone(o,at,{f:125,f2:48,d:.25,peak:g(.19)});
          this.noiseBurst(o,at,{f:win?4800:780,d:last?.8:.13,peak:g(.13)});
          notes.forEach((n,j)=>{
            const f = 440*2**((n-69)/12);
            this.tone(o,at,{type:'triangle',f,f2:win?f*1.004:f*(last?.72:.95),a:.021,d:last?1.44:.49,peak:g(.135)});
            this.tone(o,at+.013,{f:f*2.002,a:.033,d:last?1:.32,peak:g(.046)});
          });
        });
        break;
      }
      case 'yodel':
        this.noiseBurst(o,t,{f:800,f2:4100,a:.045,d:.74,peak:g(.64)});
        this.yodel(o,t+.04,gain);
        break;
      case 'land': this.foot(o,t,surface,g,true);break;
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
      case 'scan':
        for (const delay of [0,0.22]) this.tone(o,t+delay,{ type:'sine', f:960, f2:1530, d:0.25, peak:g(0.13) });
        break;
      case 'flyby':
        this.noiseBurst(o,t,{ type:'bandpass', f:350, f2:2100, d:0.45, peak:g(0.23) });
        this.tone(o,t,{ type:'triangle', f:230, f2:620, d:0.36, peak:g(0.11) });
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
