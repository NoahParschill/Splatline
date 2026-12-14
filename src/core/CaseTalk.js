import { LINES } from './CaseLines.js';

const NEAR=23;
const distance=(a,b)=>a.pos.distanceToSquared(b.pos);


// Each bot maintains its own case. An accusation is an observation by somebody
// else, not proof. Only direct evidence or a published test establishes guilt.
export class CaseTalk {
  constructor(game){
    this.game=game;
    this.sim=game.sim;
    this.rng=this.sim.rng.fork(127);
    this.serial=0;
    this.pending=[];
    this.messages=[];
    this.cooldown=new Map();
    this.lastLine=new Map();
    this.nextTalk=0;
    this.nextLook=0;
    this.memory=new Map(this.sim.ai.map(c=>[c.self.id,new Map()]));
  }
  record(bot,target){
    if(!this.memory.has(bot.id))this.memory.set(bot.id,new Map());
    const notes=this.memory.get(bot.id);
    if(!notes.has(target.id))notes.set(target.id,{score:0,at:this.sim.time,sources:new Set(),seen:0});
    const note=notes.get(target.id);
    if(!note.proof)note.score=Math.max(0,note.score-(this.sim.time-note.at)*.85);
    note.at=this.sim.time;
    return note;
  }
  score(bot,target){
    if(!bot || !target || bot===target || !this.memory.has(bot.id))return 0;
    if(this.game.public.has(target.id))return this.game.bad(target)?100:0;
    if(this.game.bad(bot))return 0;
    const note=this.memory.get(bot.id).get(target.id);
    if(!note || note.cleared)return 0;
    return note.proof?100:Math.max(0,note.score-(this.sim.time-note.at)*.85);
  }
  add(bot,target,weight,source){
    if(!this.memory.has(bot.id)||!bot.alive||bot===target||this.game.bad(bot)||this.game.public.has(target.id))return;
    const note=this.record(bot,target);
    if(note.cleared || note.proof || note.sources.has(source))return;
    note.sources.add(source);
    // Repeated hearsay can draw attention but cannot cause an attack by itself.
    note.score=Math.min(note.direct?100:65,note.score+weight);
  }
  say(bot,kind,target=null,priority=1,delay=0){
    if(!bot?.alive||bot.human||bot.left)return;
    const t=this.sim.time;
    if(priority<3 && (this.cooldown.get(bot.id)||0)>t)return;
    const entry={bot,kind,target,priority,after:t+delay,expires:t+delay+5};
    const i=this.pending.findIndex(q=>q.bot===bot);
    if(i<0)this.pending.push(entry);
    else if(this.pending[i].priority<priority)this.pending[i]=entry;
  }
  heardBy(actor,speaker){
    return actor.alive&&!actor.left&&distance(actor,speaker)<NEAR*NEAR &&
      this.sim.occ.lineOfSight(actor.eye(),speaker.eye());
  }
  // Delivered names and lines only. No private scores or coordinates leave the host.
  forPlayer(p){
    return this.messages.filter(m=>m.until>this.sim.time&&m.listeners.has(p.id))
      .map(m=>({seq:m.seq,speaker:m.speaker,to:m.to,kind:m.kind,line:m.line}));
  }
  challenge(speaker,target,radio=false){
    if(!target?.alive)return;
    for(const c of this.sim.ai){
      const bot=c.self;
      if(bot===speaker||!bot.alive||(!radio&&!this.heardBy(bot,speaker)))continue;
      if(bot===target){
        this.say(bot,'answer',speaker,2,1.3);
        continue;
      }
      const note=this.record(bot,target);
      if(note.cleared || (note.together>this.sim.time-1 && !note.direct)){
        this.say(bot,'defend',target,2,1.4);
      }else if(note.proof){
        this.say(bot,'agree',speaker,2,1.3);
      }else{
        this.add(bot,target,speaker.id===this.game.detective?36:20,'rumour:'+speaker.id);
        if(this.rng.next()<.28)this.say(bot,'doubt',speaker,1,1.7);
      }
    }
  }
  publish(){
    const t=this.sim.time;
    this.messages=this.messages.filter(m=>m.until>t);
    this.pending=this.pending.filter(q=>q.bot.alive&&!q.bot.left&&q.expires>t&&(!q.target?.left));
    const q=this.pending.filter(a=>a.after<=t).sort((a,b)=>b.priority-a.priority||a.after-b.after)[0];
    if(!q)return;
    this.pending.splice(this.pending.indexOf(q),1);
    const {bot,target}=q;
    const choose=arr=>arr[Math.floor(this.rng.next()*arr.length)];
    // A real witness and a bluff must sound identical, even in network snapshots.
    const kind=['bluff','accuse'].includes(q.kind)?choose(['accuse','bluff']):q.kind;
    const lines=LINES[kind];
    const line=choose(lines.map((_,i)=>i).filter(i=>i!==this.lastLine.get(kind)));
    this.lastLine.set(kind,line);
    const listeners=new Set(this.sim.active.filter(p=>this.heardBy(p,bot)).map(p=>p.id));
    this.messages.push({seq:++this.serial,speaker:bot.id,to:target?.id??null,kind,line,listeners,until:t+3.45});
    this.nextTalk=t+2.25;
    this.cooldown.set(bot.id,t+6);
    if(['suspect','bluff','accuse','caught'].includes(kind))this.challenge(bot,target);
    if(kind==='defend')for(const c of this.sim.ai){
      if(!listeners.has(c.self.id)||!target)continue;
      const n=this.record(c.self,target);
      if(!n.proof&&!n.direct)n.score=Math.max(0,n.score-18);
    }
  }
  scan(bot,target){
    if(bot.human)return;
    const n=this.record(bot,target);
    n.proof=this.game.bad(target);n.cleared=!n.proof;
    this.say(bot,n.proof?'caught':'clear',target,4);
  }
  observeShot(shooter,dir){
    if(!shooter.alive||this.game.public.has(shooter.id))return;
    const file=this.game.files.get(shooter.id);
    if(!file || file.lastNoise>this.sim.time-.75)return;
    file.lastNoise=this.sim.time;
    for(const c of this.sim.ai){
      const bot=c.self;
      if(!bot.alive||bot===shooter||this.game.bad(bot)||distance(bot,shooter)>36**2)continue;
      const towards=bot.eye().sub(shooter.eye()).normalize().dot(dir);
      if(towards<.976||!c.perception.canSee(shooter))continue;
      const note=this.record(bot,shooter);
      if(note.cleared||note.proof)continue;
      note.direct=true;
      note.score=Math.min(100,note.score+54);
      this.say(bot,'warn',shooter,2);
    }
  }
  witness(victim,shooter,zone){
    if(shooter===victim || zone==='trap')return;
    for(const c of this.sim.ai){
      const bot=c.self;
      if(!bot.alive||bot===shooter||bot===victim||!c.perception.canSee(shooter)||!c.perception.canSee(victim))continue;
      const note=this.record(bot,shooter);
      if(this.game.bad(bot)){
        if(!this.game.bad(shooter)&&shooter.id!==this.game.detective)this.say(bot,'bluff',shooter,3);
      }else if(!note.cleared && !this.game.public.has(shooter.id) && this.score(bot,victim)<70){
        note.direct=true;note.score=100;
        this.say(bot,'accuse',shooter,4);
      }
    }
  }
  look(c){
    const bot=c.self, g=this.game, t=this.sim.time;
    if(!bot.alive || !this.memory.has(bot.id))return;
    const file=g.files.get(bot.id);
    if(!file || bot.blindUntil>t)return;
    const nearby=this.sim.active.filter(a=>a!==bot && !a.joining && distance(a,bot)<14**2);
    const seen=nearby.filter(a=>a.alive && c.perception.canSee(a));
    const body=nearby.find(a=>!a.alive&&!g.public.has(a.id)&&distance(bot,a)<3.2**2 &&
      this.sim.occ.lineOfSight(bot.eye(),a.pos.clone().setY(a.pos.y+.4)));
    if(body && !g.bad(bot)){
      if(!file.found?.has(body.id)){
        (file.found??=new Set()).add(body.id);
        this.say(bot,'inspect',null,2);
        for(const a of seen)if(distance(a,body)<5**2)this.add(bot,a,32,'scene:'+body.id);
      }else if(g.action(bot,'inspect')) this.say(bot,g.bad(body)?'found':'reveal',body,2);
    }
    const last=file.company||new Set();
    file.company=new Set(seen.map(p=>p.id));
    file.witnesses=seen.length;
    for(const a of seen){
      const n=this.record(bot,a);
      n.seen=last.has(a.id)?n.seen+1:1;
      if(n.seen>=10 && !n.direct && !n.proof)n.together=t;
    }
    if(t<this.nextTalk || file.nextChat>t||t-this.sim.roundStartTime<2)return;
    const peer=seen.find(a=>a.id!==g.detective&&!g.public.has(a.id)&&(!g.bad(bot)||!g.bad(a))&&!this.record(bot,a).cleared);
    if(peer){
      const n=this.record(bot,peer);
      if(g.bad(bot)&&!g.bad(peer)&&seen.length>1&&t-this.sim.roundStartTime>6){
        this.say(bot,'bluff',peer,2);
      }else if(!g.bad(bot) && (n.score>=24 || (n.seen>=5&&distance(bot,peer)<6**2))){
        this.say(bot,'suspect',peer);
      }else if(seen.length && this.rng.next()<.16)this.say(bot,'shadow',peer);
      else return;
      file.nextChat=t+10;
    }else if(t-this.sim.roundStartTime>14 && this.rng.next()<.012){
      this.say(bot,'group');file.nextChat=t+25;
    }
  }
  tick(){
    const t=this.sim.time;
    if(t>=this.nextLook){
      this.nextLook=t+.48;
      for(const c of this.sim.ai)this.look(c);
    }
    if(t>=this.nextTalk)this.publish();
  }
}
