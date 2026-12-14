import { CasePulses } from './CasePulses.js';
import { footSurface } from '../core/Surfaces.js';
import { Vector3 } from 'three';
import { LINES } from '../core/CaseLines.js';
import { CLIPS } from './CaseClips.js';

const voices = new Map(Object.values(LINES).flat().map((line,i)=>[line,CLIPS[i]]));

export class CaseComms {
  constructor(game,root){
    this.game=game;
    this.pulses=new CasePulses(game,root);
    this.point=new Vector3();
    const make=part=>{
      const el=document.createElement('div');
      el.className='case-'+part;
      el.hidden=true;
      root.append(el);
      return el;
    };
    this.notice=make('notice');
    this.beacon=make('beacon');
    this.speech=make('speech');
    this.speech.innerHTML='<b></b><span></span>';
    this.reset();
  }
  reset(){
    this.stop();
    this.seq=0;
    this.spoken=0;
    this.nextStep=0;
  }
  stop(){
    this.pulses.clear();
    this.source?.stop();
    this.source=null;
    this.speech.hidden=true;
  }
  load(){
    const ctx=this.game.audio.ctx;
    if(ctx&&!this.loading){
      this.loading=fetch('assets/undercover/voices.wav')
        .then(r=>r.arrayBuffer()).then(buf=>ctx.decodeAudioData(buf))
        .then(buffer=>this.buffer=buffer).catch(()=>{ /* captions remain available */ });
    }
  }
  speak(actor,line){
    const audio=this.game.audio, ctx=audio.ctx;
    if(!this.buffer||ctx.state!=='running'||audio.muted)return;
    const [offset,length]=voices.get(line);
    this.source?.stop();
    const source=this.source=ctx.createBufferSource();
    source.buffer=this.buffer;
    source.playbackRate.value=.93+(actor.id%6)*.032;
    const gain=ctx.createGain();
    gain.gain.value=1.2;
    source.connect(gain).connect(audio.out(actor.eye(),'step'));
    source.start(0,offset,length);
    this.spoken=this.seq;
  }
  project(el,pos){
    const p=this.point.copy(pos).project(this.game.camera);
    const visible=p.z>=-1&&p.z<=1&&Math.abs(p.x)<1&&Math.abs(p.y)<.96;
    if(visible){
      const margin=el===this.speech?'min(26vw,130px)':'min(22vw,100px)';
      el.style.left='clamp('+margin+','+(50+p.x*50)+'%,calc(100% - '+margin+'))';
      el.style.top='max(82px,'+(50-p.y*50)+'%)';
    }
    return visible;
  }
  update(state,covered){
    const g=this.game,{me,sim}=g;
    this.load();
    this.pulses.update(state);
    const {locked,infractions,jam,bell,signal}=state;
    const warning=infractions>=2?'Friendly fire · removed for this round':
      locked?'Friendly fire · fire, grenades and shop locked for '+locked+' s':
      infractions?'One more friendly elimination ends your round':'';
    const info=[warning,jam?'Radio offline · '+jam+' s':''].filter(Boolean).join('   /   ');
    this.notice.hidden=!info||covered;
    if(this.notice.textContent!==info)this.notice.textContent=info;
    this.beacon.hidden=covered||!signal;
    if(signal&&!covered){
      const onScreen=this.project(this.beacon,new Vector3(...signal.pos).setY(signal.pos[1]+1));
      this.beacon.classList.toggle('offscreen',!onScreen);
      const bearing=(this.point.x<0)!==(this.point.z>1)?'◀ ':'▶ ';
      const tag=(onScreen?'◇ ':bearing)+(sim.players[signal.id]?.name||'Firefly')+' · '+signal.seconds+' s';
      if(this.beacon.textContent!==tag)this.beacon.textContent=tag;
    }
    if(bell&&sim.time>=this.nextStep&&state.winner===null){
      this.nextStep=sim.time+.43;
      const pos=new Vector3(...bell);
      pos.y-=1.5;
      g.audio.play('step',{pos,surface:footSurface(sim,pos),gain:1.75});
    }
    const msg=state.talk?.at(-1), actor=sim.players[msg?.speaker];
    const line=LINES[msg?.kind]?.[msg?.line];
    this.speech.hidden=covered||!actor||!line;
    if(state.winner!==null){this.stop();return;}
    if(!actor||!line)return;
    if(this.seq!==msg.seq){
      this.seq=msg.seq;
      const to=msg.to===me.id?'You':sim.players[msg.to]?.name;
      this.speech.firstChild.textContent=actor.name+(to?' → '+to:'');
      this.speech.lastChild.textContent=line;
    }
    if(this.spoken!==msg.seq)this.speak(actor,line);
    if(covered)return;
    const eye=me.eye(), at=actor.eye();
    const above=actor.alive&&!actor.netHidden&&sim.occ.lineOfSight(eye,at)&&!sim.grenades.smokeBlocks(eye,at)
      &&this.project(this.speech,at.setY(actor.pos.y+actor.bodyHeight+.24));
    this.speech.classList.toggle('offscreen',!above);
  }
}
