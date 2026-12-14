import { Rng } from './Rng.js';
import { THEMES, midi } from './MusicThemes.js';
import { musicMaster } from './MusicMaster.js';

// A phrase spans eight bars. Each new one grows from
// a small melodic cell, with different voicings, rests and a closing answer.
const nextChord=[[3,3,2,5,6],[3,4,0],[6,3,1],[0,2,6,4],[0,6,3],[3,2,4],[0,0,3,1]];
const hz=midi=>440*2**((midi-69)/12);
// Room size (seconds) and send per groove: the manor rings, the folk maps stay close.
// For the two seconds after a round the scale turns major (a win) or phrygian (a loss).
const BRIGHT=[0,2,4,5,7,9,11], DARK=[0,1,3,5,7,8,10];
const ROOMS={haunt:[3,.5],drift:[2.6,.42],orbit:[2.2,.34],waltz:[1.9,.32],pop:[1.7,.27],folk:[1.5,.27],break:[1.4,.24],machine:[1.3,.24]};

export class Composer {
  constructor(seed){
    this.rng=new Rng(seed);
    this.seen=new Set();
    this.last=0;
  }
  phrase(theme=THEMES.yard){
    const r=this.rng;
    for(;;){
      const bars=[];
      let degree=this.last, prev=8;
      const shape=r.pick([[0,2,4,2],[4,2,0,4],[2,4,6,4],[0,4,2,6],[4,6,4,0]]);
      for(let i=0;i<8;i++){
        degree=i<4 || r.chance(.55) ? theme.chords[i%4] : r.pick(nextChord[degree]);
        const notes=[];
        const slots=theme.meter===6 ? r.pick([[0,2,3],[0,3,5],[1,3,4],[0,1,3,5]]) :
          r.pick([[0,3,6],[1,4,5],[0,2,5,7],[0,4],[2,5,6],[0,3,4,6]]);
        for(let j=0;j<slots.length;j++){
          if((i===3||i===7)&&j>1)break;
          if(j>0&&r.chance(.26))continue;
          let n=degree+shape[(j+(i%2?1:0))%4];
          if(j>0&&r.chance(.22))n+=r.pick([-1,1]);
          while(n<prev-3)n+=7;
          while(n>prev+3)n-=7;
          if(n<5)n+=7;
          if(n>14)n-=7;
          if(n===prev&&j>0)continue;
          notes.push([slots[j],n]);
          prev=n;
        }
        bars.push({degree,notes});
      }
      const signature=JSON.stringify(bars);
      if(this.seen.has(signature))continue;
      this.seen.add(signature);
      this.last=degree;
      return bars;
    }
  }
}

export class Music {
  constructor(audio,seed=crypto.getRandomValues(new Uint32Array(1))[0]){
    this.audio=audio;
    this.composer=new Composer(seed);
    this.rng=this.composer.rng.fork(7);
    this.volume=.65;
    this.energy=0;
    this.steps=0;
    this.notes=0;
    this.bars=0;
    this.pressure=0;
    this.beat=0;
    this.next=0;
    this.level=-1;
    this.select('menu');
  }
  setVolume(v){this.volume=Math.max(0,Math.min(1,Number(v)||0));}
  select(name){
    if(this.map===name)return;
    this.map=name;
    this.theme=this.base=THEMES[name]||THEMES.yard;
    this.lift=this.liftTo=0;this.boostSign=0;
    this.tempo=this.theme.bpm;
    this.pressure=this.energy=this.hold=this.beat=this.next=0;
    this.accent=false;
    if(this.ctx)this.changeLayer(this.ctx.currentTime);
  }
  alert(strength){
    if(strength>=.8){
      if(this.energy<.56 && !this.hold)this.accent=true;
      this.hold=1.7;
    }
    this.pressure=Math.max(this.pressure,Math.min(1,strength));
  }
  // Director hooks (DynamicMusic.js): settle after a round and once out, a hit pulls the
  // score away for a moment, a kill streak lifts the key from the next bar on.
  settle(level,tau=.6){
    this.pressure=Math.min(this.pressure,level);
    this.hold=0;this.accent=false;
    this.releaseTau=tau;this.releaseFor=.25;
  }
  impact(at,depth=.22,length=.32){
    if(!this.bus||!this.level)return;
    const g=this.bus.gain;
    g.setTargetAtTime(this.level*depth,at,.012);
    g.setTargetAtTime(this.level,at+length,.08);
  }
  transpose(n){this.liftTo=n;}
  // Round end, instead of a fanfare: for two seconds the running score turns bold and bright (+1),
  // or sags like a slowing tape into the dark (-1): mode, energy, filter, loudness, tempo and pitch.
  boost(sign,seconds=2){
    this.boostSign=sign;this.boostLen=seconds;
    this.boostAt=this.ctx?this.ctx.currentTime:0;
    if(sign>0){
      this.pressure=Math.max(this.pressure,Math.min(1,this.energy+.3),.7);
      this.hold=seconds;this.accent=true;
    }else{
      this.pressure=Math.min(this.pressure,.1);this.hold=0;this.accent=false;
      this.releaseTau=1.1;this.releaseFor=seconds;
    }
    if(!this.swell)return;
    const g=this.swell.gain,now=this.boostAt;
    g.cancelScheduledValues(now);g.setValueAtTime(g.value,now);
    g.setTargetAtTime(sign>0?1.3:.55,now,sign>0?.06:.6);
    g.setTargetAtTime(1,now+seconds,sign>0?.35:1.2);   // after a loss the music comes back slowly
  }
  // the boost at an audio time: signed strength (eases in and out) and how far along it is
  tint(at){
    const t=at-this.boostAt;
    if(!this.boostSign||!(t>=0&&t<this.boostLen))return [0,0];
    return [this.boostSign*Math.min(1,t/.12,(this.boostLen-t)/.3),t/this.boostLen];
  }
  bend(at){
    const [k,along]=this.tint(at);
    return k<0?130*k*along:0;   // cents: down to about a semitone flat
  }
  shot(sim,me,{actor,origin,dir}){
    if(!me?.alive)return;
    if(actor===me){this.alert(.43);return;}
    if(!origin||!dir||actor?.team===me.team&&!sim.ffa&&!sim.caseGame&&!sim.caseState)return;
    const eye=me.eye(), delta=eye.clone().sub(origin), along=delta.dot(dir);
    if(along<0||along>32||delta.lengthSq()-along*along>3.5**2)return;
    if(sim.occ.lineOfSight(origin,eye))this.alert(1);
  }
  sense(sim,me){
    if(!me?.alive)return;
    const eye=me.eye();
    for(const g of sim.grenades.list){
      if(!g.alive||g.type==='smoke'||g.pos.distanceToSquared(eye)>7**2)continue;
      if(sim.occ.lineOfSight(eye,g.pos))this.alert(g.type==='splat'?1:.68);
    }
    for(const b of sim.ballistics.balls){
      if(!b.alive||b.owner===me||b.pos.distanceToSquared(eye)>5**2)continue;
      if(sim.occ.lineOfSight(eye,b.pos)){this.alert(1);break;}
    }
    if(me.frozen||me.blindUntil>sim.time)this.alert(.64);
    if(me.hp>0&&me.hp<35)this.alert(.75);
    if(me.sprinting)this.alert(.32);
    const seconds=sim.caseState?.seconds??(sim.caseGame?.end-sim.time);
    if(seconds>0&&seconds<21)this.alert(.75-seconds*.015);
    if(!sim.ffa && sim.mode!=='undercover' && sim.players?.length>2){
      let out=false,help=false;
      for(const p of sim.players){
        if(p===me||p.left||p.joining||p.team!==me.team)continue;
        if(p.alive)help=true;else out=true;
      }
      if(out&&!help)this.alert(.58);
    }
  }
  connect(){
    const c=this.audio.ctx;
    this.ctx=c;
    this.bus=c.createGain();this.bus.gain.value=0;
    this.master=musicMaster(this.audio);
    this.kit=this.master.kit;
    this.swell=c.createGain();   // the round-end boost (volume, ducks and hits stay on the bus)
    this.bus.connect(this.swell);this.swell.connect(this.master.input);
    this.room=c.createGain();
    this.swell.connect(this.room);this.room.connect(this.master.room);
    this.echo=c.createDelay(1);
    // Only the mids go into the echo, so bass and kick do not smear.
    this.echoIn=c.createBiquadFilter();this.echoIn.type='highpass';this.echoIn.frequency.value=320;
    this.echoIn.connect(this.echo);
    this.echo.delayTime.value=.41;
    const feedback=c.createGain();feedback.gain.value=.22;
    const warm=c.createBiquadFilter();warm.frequency.value=1850;
    this.echo.connect(warm);warm.connect(feedback);feedback.connect(this.echo);
    warm.connect(this.bus);
    const wave=partials=>c.createPeriodicWave(new Float32Array(partials.length),Float32Array.from(partials));
    this.timbre={
      keys:wave([0,1,.26,.12,.035,.01,.025]),
      pad:wave([0,1,.18,.11,.056,.04,.021]),
      string:wave([0,1,.41,.26,.18,.125,.095,.07,.046,.026,.014]),
      bass:wave([0,1,.32,.13,.025]),
      reed:wave([0,1,.08,.42,.04,.18,.01,.095]),
      flute:wave([0,1,.11,.041,.01]),
      fiddle:wave([0,1,.59,.22,.21,.08,.12,.038,.03]),
      neon:wave([0,1,.56,.34,.26,.18,.16,.13,.08,.06,.045]),
      chip:wave([0,1,0,.33,0,.2,0,.143]),
      toy:wave([0,1,.06,.33,.15,.014,.025]),
      glass:wave([0,1,.14,.01,.24,0,.07]),
      brass:wave([0,1,.74,.5,.36,.19,.08]),
      chime:wave([0,1,.09,.04,.11,.02,.15,.02,.038,.03]),
      metal:wave([0,1,.11,.12,.01,.28,0,.05,.1])
    };
    this.changeLayer(c.currentTime);
  }
  changeLayer(now){
    // Let old notes ring out into a short fade while the next arrangement starts.
    if(this.layer)this.layer.gain.setTargetAtTime(0,now,.18);
    const c=this.ctx;
    this.layer=c.createGain();this.layer.gain.value=0;
    this.layer.gain.setTargetAtTime(1,now,.14);
    this.layer.connect(this.bus);
    this.air=c.createBiquadFilter();this.air.type='lowpass';
    this.air.frequency.value=this.theme.brightness;
    this.air.connect(this.layer);
    const send=c.createGain();
    send.gain.value=this.theme.groove==='haunt'?.37:.17;
    this.layer.connect(send);send.connect(this.echoIn);
    const [size,wet]=ROOMS[this.theme.groove]||[1.8,.28];
    this.master.size(size);
    this.roomSend=wet;
    this.room.gain.setTargetAtTime(wet,now,.3);
    // Drums bypass the melodic lowpass, so the hats keep their shimmer.
    this.skins=c.createBiquadFilter();this.skins.type='lowpass';
    this.skins.frequency.value=Math.min(this.filterLimit??20000,16000);
    this.skins.connect(this.layer);
    this.kitPan=[-.24,0,.3].map(pan=>{
      const node=c.createStereoPanner();node.pan.value=pan;node.connect(this.skins);
      return node;
    });
    this.channels=[-.52,0,.52].map(pan=>{
      const node=c.createStereoPanner();node.pan.value=pan;node.connect(this.air);
      return node;
    });
  }
  voice(at,midi,instrument,peak,attack,decay,channel=1,cents=0){
    this.notes++;
    const c=this.ctx, osc=c.createOscillator(),gain=c.createGain();
    osc.setPeriodicWave(this.timbre[instrument]);
    osc.frequency.value=hz(midi);
    cents+=this.bend(at);
    if(this.boostSign<0){
      // after a loss the notes keep sinking while they sound
      const until=Math.min(at+attack+decay,this.boostAt+this.boostLen*.85);
      if(until>at+.03){
        osc.frequency.setValueAtTime(hz(midi),at);
        osc.frequency.exponentialRampToValueAtTime(hz(midi)*2**((this.bend(until)-this.bend(at))/1200),until);
      }
    }
    osc.detune.setValueAtTime(cents,at);
    if(instrument==='fiddle'||instrument==='flute'){
      const depth=instrument==='fiddle'?9:4;
      osc.detune.setValueAtTime(cents-17,at);
      osc.detune.linearRampToValueAtTime(cents,at+.07);
      for(let t=.18;t<Math.min(decay,1.4);t+=.21){
        osc.detune.linearRampToValueAtTime(cents+depth,at+t);
        osc.detune.linearRampToValueAtTime(cents-depth,at+t+.105);
      }
    }
    const env=gain.gain;
    env.setValueAtTime(0,at);
    env.linearRampToValueAtTime(peak,at+attack);
    env.exponentialRampToValueAtTime(.0001,at+attack+decay);
    osc.connect(gain);gain.connect(this.channels[channel]);
    osc.start(at);osc.stop(at+attack+decay+.02);
  }
  drums(at,step,half,e,groove){
    const r=this.rng, meter=this.theme.meter, back=meter===6?3:4;
    const electronic=groove==='orbit'||groove==='machine';
    const pulse=electronic||groove==='pop'||groove==='break';
    const intensity=Math.max(0,(e-.18)/.82);
    const weight=(pulse?.32:.12)+intensity*.89;
    const hit=(t,name,g,rate=1,side=1)=>this.hit(t,name,g*weight,rate,side);
    if(step===0 || step===back || (intensity>.42 && (step===back-1||step===meter-2)) ||
       (electronic&&step%2===0)){
      hit(at,'kick',.19,electronic?1.06:1);
    }
    if(groove==='haunt'&&step===0)hit(at+half*.7,'kick',.24,.86);
    if((pulse||e>.42) && (step===2||step===6)){
      hit(at+.004,'snare',.14);
    }
    if((pulse&&step%2===1)||e>.59){
      // the hat opens up on the last offbeat of a busy bar
      const open=e>.66&&step===meter-1;
      hit(at,open?'open':'hat',open?.036:step%2?.05:.03,r.range(.97,1.03),2);
      if(e>.75&&r.chance(.42))hit(at+half*.5,'hat',.027,1.04,2);
    }
    if(e>.63&&step===meter-1){
      // two toms falling into the next bar
      hit(at,'kick',.15,2.05,0);
      hit(at+half*.5,'kick',.17,1.6,2);
    }
  }
  hit(at,name,peak,rate=1,side=1){
    const c=this.ctx,src=c.createBufferSource(),gain=c.createGain();
    src.buffer=this.kit[name];src.playbackRate.value=rate*2**(this.bend(at)/1200);
    gain.gain.value=peak;
    src.connect(gain);gain.connect(this.kitPan[side]);
    src.start(at);
  }

  schedule(at){
    if(this.liftTo!==this.lift&&this.beat%this.theme.meter===0)
      this.theme={...this.base,key:this.base.key+(this.lift=this.liftTo)};
    const [tint,along]=this.tint(at);
    const theme=tint>.3?{...this.theme,scale:BRIGHT}:tint<-.3?{...this.theme,scale:DARK}:this.theme;
    const {meter,groove,key,lead,pattern}=theme;
    const n=this.beat%(8*meter),step=n%meter,bar=Math.floor(n/meter);
    if(n===0)this.phrase=this.composer.phrase(theme);
    const {degree,notes}=this.phrase[bar];
    const pitch=d=>midi(theme,degree+d);
    const r=this.rng,e=this.energy;
    const haunted=groove==='haunt',folk=groove==='folk',orbit=groove==='orbit';
    const combat=Math.max(0,(e-.34)/.66);
    // a loss drags the tempo down to about 60 % over the two seconds
    const half=30/(this.tempo+(this.battleTempo()-this.tempo)*e)/(tint<0?1+.4*tint*along:1);
    const down=step===0, off=step===meter/2;
    const dark=tint<0?1+.85*tint*along:1;   // a win opens the filter wide, a loss closes it
    this.air.frequency.setTargetAtTime(Math.min(this.filterLimit??20000,(theme.brightness+e*2900+4200*Math.max(0,tint))*dark),at,.16);
    this.skins.frequency.setTargetAtTime(Math.min(this.filterLimit??20000,16000*dark),at,.1);
    if(down){
      this.bars++;
      // calm rooms are wide and wet, a firefight gets drier and closer
      this.room.gain.setTargetAtTime(this.roomSend*(1-.4*combat),at,.6);
      const chord=haunted?[0,4,7]:[0,2,4,r.pick([6,8])];
      for(const [i,d] of chord.entries()){
        const m=pitch(d);
        this.voice(at+i*.021,m>key+14?m-12:m,haunted?'string':'pad',
          (.067-i*.006)*(1-.28*combat),haunted?.85:.32,half*(haunted?18:13),i%2?0:2,r.range(-5,5));
      }
      this.voice(at,pitch(0)-12,'bass',.126+e*.023,.025,half*11);
      if(haunted){
        // Tonic pedal and a second string a few cents apart produce a slow beating drone.
        this.voice(at,key-12,'string',.079,.46,half*20,0,-6);
        this.voice(at,key-12,'pad',.086,.57,half*19,2,7);
      }
    }
    const melody=notes.find(([slot])=>slot===step);
    if(melody){
      const m=midi(theme,melody[1]),pan=bar%2?0:2;
      const time=at+r.range(0,.014);
      const sustain=lead==='flute'||lead==='fiddle';
      const tail=sustain?half*5:orbit?half*2.7:haunted?4.7:2.4;
      this.voice(time,m,lead,r.range(.105,.144)*(1-.26*combat),sustain?.075:.008,tail,pan);
      if(haunted){
        this.voice(time+.012,m+12.36,'glass',.033,.004,1.9,2-pan);
        this.voice(time+.034,m,'chime',.042,.009,3.8,2-pan,-16);
      }else if(folk||orbit||groove==='pop'){
        this.voice(time+.023,m+(folk?-12:12),'keys',.038,.014,half*2.7,2-pan,5);
      }
    }
    // Local colour remains audible even at maximum intensity.
    const d=pattern[step];
    if(d!==null){
      if(orbit){
        this.voice(at,pitch(d)+12,'chip',.051,.004,half*1.52,step%2?0:2);
        this.voice(at,pitch(step%2?4:0)-12,'neon',step%2?.046:.093,.004,half*1.65);
      }else if(haunted){
        this.voice(at,pitch(d),'keys',.058,.01,2.4,step%2?0:2,-14);
        if(step===5)this.voice(at+.03,key+13,'string',.031,.54,2.1,2,-11);
      }else{
        this.voice(at,pitch(d),folk?'keys':groove==='machine'?'metal':'glass',
          (down||off?.075:.047)*r.range(.87,1.16),.006,half*(folk?3.9:2.4),step%2?2:0);
        if(folk&&off)this.voice(at,pitch(4)-12,'bass',.085,.024,half*4.5);
      }
    }
    this.drums(at,step,half,e,groove);
    if(e>.28){
      const k=(e-.28)/.72;
      const part=orbit?'neon':'string';
      const note=pitch([0,4,2,4,0,2,4,6][step]);
      this.voice(at,note,part,.122*k,.014,half*1.78,step%2?2:0);
      if(e>.66){
        this.voice(at+half*.5,pitch(step%2?4:0)+12,part,.073*k,.008,half*1.25,step%2?0:2);
        if(down||off){
          this.voice(at,pitch(0),'brass',.126*k,.038,half*3.1,1,-7);
          this.voice(at,pitch(4),'brass',.072*k,.044,half*2.4,2,5);
        }
      }
      if(step%2===0)this.voice(at,pitch(0)-12,part,.125*k,.009,half*2.3);
    }
    this.beat++;
    this.steps++;
    return half;
  }
  battleTempo(){
    return this.theme.groove==='orbit'?171:this.theme.groove==='haunt'?150:158;
  }
  advance(dt){
    const target=this.pressure;
    const release=this.releaseFor>0?this.releaseTau:2.25;
    this.releaseFor=Math.max(0,(this.releaseFor||0)-dt);
    this.energy+=(target-this.energy)*(1-Math.exp(-dt/(target>this.energy?.115:release)));
    this.hold=Math.max(0,this.hold-dt);
    if(!this.hold)this.pressure=Math.max(0,this.pressure-dt*.32);
  }
  surge(at){
    // Immediate downbeat on the first close call, even between scheduled notes.
    const root=this.theme.key;
    this.audio.tone(this.air,at,{f:151,f2:43,a:.005,d:.46,peak:.27});
    this.audio.noiseBurst(this.air,at,{f:370,f2:3700,a:.22,d:.32,q:.72,peak:.11});
    this.voice(at,root-12,'brass',.152,.035,.92);
    this.voice(at+.054,root+7,'string',.107,.11,.73,0);
    this.voice(at+.1,root+12,'string',.09,.12,.87,2);
    if(this.tint(at)[0]>0)this.voice(at+.14,root+16,'string',.085,.1,1.1,0);   // a won round: the major third
  }
  update(dt,playing,duck=false){
    const c=this.audio.ctx;
    if(!c||c.state!=='running')return;
    if(!this.ctx){
      if(!playing||!this.volume||this.audio.muted)return;
      this.connect();
    }
    const now=c.currentTime;
    const level=playing&&!this.audio.muted?this.volume*(duck?.42:1):0;
    if(level!==this.level){
      this.bus.gain.setTargetAtTime(level,now,level<this.level?.09:.44);
      this.level=level;
    }
    this.advance(dt);
    if(!level){this.next=now;this.accent=false;return;}
    if(this.accent){
      this.accent=false;
      this.surge(now+.012);
    }
    if(this.next<now)this.next=now+.018;
    while(this.next<now+.29)this.next+=this.schedule(this.next);
  }
}
