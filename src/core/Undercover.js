import { ACTIONS, CaseAction } from './CaseAction.js';
import { CaseTalk } from './CaseTalk.js';

// Private round state lives only on the host. Player teams remain unique public IDs.
export const CATALOG = {
  detective: [
    ['lens','Truth lens',2,'Check the player under your crosshair'],
    ['watch','Overtime',1,'Add 20 seconds to the case'],
    ['badge','Brass badge',1,'Gain one layer of armour'],
    ['echo','Last echo',1,'Read the paint signature on a body. It may be forged.'],
    ['beacon','Firefly',1,'Track the person in your sights for 18 seconds'],
    ['census','Roll call',1,'Count the traitors still alive'],
    ['seal','Royal seal',1,'Publish the last Truth lens result to everyone'],
    ['ward','Twin ward',2,'Shield yourself and a visible partner for 7 seconds'],
    ['lift','Winged pin',1,'Take flight for 12 seconds'],
    ...ACTIONS.detective
  ],
  traitor: [
    ['mask','Red masque',1,'Gain one layer of armour'],
    ['sand','Stolen time',2,'Remove 20 seconds from the case'],
    ['vial','Rush',1,'Rapid paint for 15 seconds'],
    ['frame','False portrait',1,'Copy a player’s signature onto your next elimination'],
    ['glove','Velvet glove',1,'Smudge the next scan of your identity'],
    ['fog','Ghost mist',1,'Release a cloud of smoke at your feet'],
    ['hush','Dead air',1,'Block reports and tracking for 15 seconds'],
    ['theft','Pickpocket',1,'Steal up to 2 credits from a detective within 4 m'],
    ['bell','Ghost bell',1,'Fake footsteps 9 metres ahead for 7 seconds'],
    ...ACTIONS.traitor
  ]
};
export const slotsFor = n => Math.max(4,Math.min(8,Number(n)|0 || 6));
export function focus(sim,me,body=false,skip=null) {
  const eye=me.eye(), dir=me.forward();
  let best=null, nearest=body?3.2:40;
  for(const p of sim.players){
    if(skip?.has(p.id) || p===me || p.left || p.joining || p.netHidden || p.alive===body) continue;
    const at=p.pos.clone(); at.y+=body ? .4 : p.bodyHeight*.68;
    const delta=at.clone().sub(eye), d=delta.length();
    if(d>=nearest || !sim.occ.lineOfSight(eye,at) || sim.grenades.smokeBlocks(eye,at)) continue;
    if(!body && (delta.dot(dir)<=0 || delta.cross(dir).length()>.55+d*.018)) continue;
    best=p; nearest=d;
  }
  return best;
}
export class Undercover {
  constructor(sim) { this.sim=sim; }
  start(){
    const sim=this.sim, deck=sim.active.slice();
    for(let i=deck.length-1;i>0;i--){
      const j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);
      [deck[i],deck[j]]=[deck[j],deck[i]];
    }
    this.detective=deck[0].id;
    this.end=sim.time+150;
    this.winner=null;
    this.files=new Map();
    this.public=new Set([this.detective]);
    this.report='';this.call='';this.callUntil=0;
    deck.forEach((p,i)=>{
      const role=i===0?'detective':i<=(deck.length>=7?2:1)?'traitor':'innocent';
      this.files.set(p.id,{role,credits:role==='innocent'?0:3,used:[],known:new Set(),note:'',until:0});
    });
    this.jammedUntil=0;
    this.bell=null;
    this.talk=new CaseTalk(this);
    this.actionFx=new CaseAction(this);
    for(const c of sim.ai){
      c.enemies=deck.filter(p=>p!==c.self && (!this.bad(c.self)||!this.bad(p)));
      c.enemy=c.enemies[0];
    }
  }
  bad(p){return this.files.get(p.id)?.role==='traitor';}
  view(p){
    const f=this.files.get(p.id);
    const roles={};
    for(const [id,file] of this.files){
      if(this.winner!==null || id===p.id || this.public.has(id) || f?.known.has(id) ||
         (f?.role==='traitor' && file.role==='traitor')) roles[id]=file.role;
    }
    const t=this.sim.time, jam=this.jammedUntil>t;
    const tracked=this.sim.players[f?.beacon];
    const signal=!jam&&p.alive&&tracked?.alive&&f.beaconEnd>t
      ? {id:tracked.id,pos:tracked.pos.toArray().map(n=>Math.round(n*2)/2),seconds:Math.ceil(f.beaconEnd-t)}:null;
    const bell=this.bell?.end>t && p.pos.distanceToSquared(this.bell.pos)<26**2 ? this.bell.pos.toArray():null;
    return {...this.actionFx.view(p),infractions:f?.infractions||0,locked:Math.max(0,Math.ceil((f?.lockEnd||0)-t)),lastMistake:f?.lastMistake,
      talk:this.winner===null?this.talk.forPlayer(p):[],signal,bell,jam:jam?Math.ceil(this.jammedUntil-t):0,
      role:f?.role||'waiting',roles,credits:f?.credits||0,used:f?.used||[],detective:this.detective,
      seconds:Math.max(0,Math.ceil(this.end-this.sim.time)),winner:this.winner,
      note:f?.until>this.sim.time?f.note:'',report:jam?'RADIO OFFLINE':this.callUntil>this.sim.time?this.call:this.report};
  }
  action(p,key){
    const sim=this.sim, f=p && this.files.get(p.id);
    if(!f || this.winner!==null || !p.alive || p.left || p.joining) return false;
    const tell=text=>{f.note=text; f.until=sim.time+4;return false;};
    if(this.jammedUntil>sim.time && ['call','seal','beacon','census'].includes(key))return tell('Radio jammed. Try again shortly.');
    if(key==='call'){
      const target=focus(sim,p);
      if(!target)return tell('Point at a player to flag suspicion');
      if(f.nextCall>sim.time)return tell('Wait a moment before calling again');
      f.nextCall=sim.time+6;
      this.talk.challenge(p,target,true);
      this.call=p.name+' suspects '+target.name;
      this.callUntil=sim.time+5;
      return true;
    }
    if(key==='inspect'){
      const dead=focus(sim,p,true,this.public) || focus(sim,p,true);
      if(!dead || !this.files.has(dead.id))return tell('Stand closer to a fallen player');
      if(this.public.has(dead.id))return tell(dead.name+' · '+this.files.get(dead.id).role);
      this.public.add(dead.id);
      if(f.role==='detective' && !f.bonus){f.credits++;f.bonus=true;tell('First inspection · +1 credit');}
      this.report=dead.name+' · '+this.files.get(dead.id).role;
      return true;
    }
    if(f.lockEnd>sim.time)return tell('Shop locked during penalty');
    const item=CATALOG[f.role]?.find(a=>a[0]===key);
    if(!item || f.used.includes(key) || f.credits<item[2])return false;
    if(ACTIONS[f.role].some(a=>a[0]===key)){
      if(!this.actionFx.use(key,p,key==='swap'?focus(sim,p):null,tell))return false;
    }else if(key==='lens'){
      const target=focus(sim,p);
      if(!target)return tell('Aim at a nearby player first');
      const subject=this.files.get(target.id);
      if(subject.glove){
        subject.glove=false;f.retry=sim.time+6;
        return tell('Smudged scan · retry in 6 seconds');
      }
      if(f.retry>sim.time)return tell('Lens recalibrating');
      f.known.add(target.id);f.scan=target.id;
      this.talk.scan(p,target);
      tell(target.name+' · '+subject.role);
    }else if(key==='seal'){
      if(f.scan==null)return tell('Use your Truth lens first');
      this.public.add(f.scan);
      this.report='Verified · '+sim.players[f.scan].name+' · '+this.files.get(f.scan).role;
    }else if(key==='echo'){
      const dead=focus(sim,p,true), signature=this.files.get(dead?.id)?.signature;
      if(signature==null)return tell('Find a nearby body with a paint signature');
      tell('Signature · '+sim.players[signature].name+' · unverified');
      if(!p.human)this.talk.add(p,sim.players[signature],60,'echo:'+dead.id);
    }else if(key==='census'){
      const count=sim.active.filter(a=>a.alive&&this.bad(a)).length;
      tell('Traitors alive · '+count);
    }else if(key==='beacon'||key==='ward'||key==='frame'||key==='theft'){
      const target=focus(sim,p);
      if(!target)return tell('Aim at a player first');
      if(key==='theft'){
        if(target.id!==this.detective||p.pos.distanceTo(target.pos)>4)return tell('Get within 4 m of the detective');
        const owner=this.files.get(target.id), n=Math.min(2,owner.credits);
        if(!n)return tell('Their wallet is empty');
        owner.credits-=n;f.credits+=n;
        owner.note='Someone picked your pocket!';owner.until=sim.time+4;
        tell('Stolen · '+n+' CR');
      }else if(key==='ward')p.power.shield=target.power.shield=sim.time+7;
      else if(key==='frame'){
        f.forgery=target.id;tell('Copied · '+target.name);
      }else{f.beacon=target.id;f.beaconEnd=sim.time+18;}
    }else if(key==='lift')p.power.jetpack=sim.time+12;
    else if(key==='glove')f.glove=true;
    else if(key==='fog')sim.grenades.spawn(p,p.pos.clone().setY(p.pos.y+.25),p.vel.clone().set(0,0,0),'smoke');
    else if(key==='hush'){
      this.jammedUntil=sim.time+15;
      const listener=sim.ai.find(c=>c.self.alive&&!this.bad(c.self));
      if(listener)this.talk.say(listener.self,'jam',null,2);
    }else if(key==='bell'){
      const start=p.eye(),end=start.clone().addScaledVector(p.forward(),9);
      const hit=sim.occ.raycast(start,end);
      this.bell={pos:hit?hit.point.clone().lerp(start,.08):end,end:sim.time+7,next:0};
    }else if(key==='watch'||key==='sand'){
      this.end+=key==='watch'?20:-20;
      this.report=key==='watch'?'Clock extended +20s':'Time stolen −20s';
    }else if(key==='vial')p.power.rapid=sim.time+15;
    else p.armor=100;
    f.used.push(key);f.credits-=item[2];
    return true;
  }
  friendly(target,shooter){
    return target!==shooter && this.files.has(shooter.id) && this.files.has(target.id) &&
      !this.bad(shooter) && !this.bad(target);
  }
  penalty(shooter,target){
    const f=this.files.get(shooter.id), sim=this.sim;
    f.infractions=(f.infractions||0)+1;
    f.lastMistake=target.id;
    f.lockEnd=sim.time+8;
    f.note='Friendly fire · '+target.name;f.until=sim.time+4;
    if(f.infractions===2 && shooter.alive){
      sim.eliminate(shooter,shooter,'penalty',shooter.eye(),shooter.forward());
    }
  }
  witness(target,shooter,zone){
    if(zone==='penalty')return;
    const owner=this.files.get(shooter.id), victim=this.files.get(target.id);
    if(!owner||!victim)return;
    victim.signature=owner.forgery??shooter.id;
    delete owner.forgery;
    this.talk.witness(target,shooter,zone);
  }
  command(p,cmd){
    const sim=this.sim;
    if(this.winner!==null)return {yaw:p.yaw,pitch:p.pitch,moveX:0,moveY:0,weaponSlot:-1,nadeType:-1};
    if(this.files.get(p.id)?.lockEnd>sim.time)return {...cmd,fire:false,grenade:false};
    if(p.human || !p.alive)return cmd;
    const c=sim.controllerFor(p), age=sim.time-sim.roundStartTime;
    const f=this.files.get(p.id);
    if(!f)return {...cmd,fire:false,grenade:false};
    if(this.bad(p) && age>12 && !f.plan){
      f.plan=['mask','glove','bell','hush'][p.id%4];
      this.action(p,f.plan);
    }
    const foe=c?.enemy;
    if(!foe)return cmd;
    if(age>14 && !f.actionPlayed && f.credits>0 && foe.alive && p.pos.distanceToSquared(foe.pos)<8**2 &&
       c.perception.canSee(foe) && (this.bad(p)||this.talk.score(p,foe)>=70)){
      const key=this.bad(p)?'eclipse':f.credits>=2?'phoenix':'nova';
      f.actionPlayed=this.action(p,key);
    }
    if(p.id===this.detective && age>9 && !f.used.includes('lens') && !(f.retry>sim.time) && c.perception.canSee(foe))this.action(p,'lens');
    if(f.scan!=null && !f.used.includes('seal') && f.credits>0 && this.jammedUntil<=sim.time)this.action(p,'seal');
    if(this.bad(p)){
      // Wait for a quieter moment unless time is running out.
      if(age<7 || this.bad(foe) || (age<28 && f.witnesses>1 && !p.stats.shots))return {...cmd,fire:false,grenade:false};
      return cmd;
    }
    const known=this.talk.score(p,foe)>=70 && foe.id!==this.detective;
    return {...cmd,fire:known && cmd.fire,grenade:false};
  }
  tick(){
    const s=this.sim;
    if(this.winner!==null)return;
    if(this.bell?.end>s.time && this.bell.next<s.time){
      this.bell.next=s.time+.65;
      for(const c of s.ai)if(!this.bad(c.self))c.perception.onSound(this.bell.pos,23,s.time);
    }
    this.actionFx.tick();
    this.talk.tick();
    const live=s.active.filter(p=>p.alive);
    if(!live.some(p=>this.bad(p)))this.finish(0);
    else if(!live.some(p=>!this.bad(p)))this.finish(1);
    else if(s.time>=this.end)this.finish(0);
  }
  finish(winner){
    const s=this.sim;
    this.winner=winner;s.roundOverAt=s.time+6;
    s.ballistics.clear();s.grenades.clear();
    s.points.onRoundWin(winner);
    s.events.emit('roundEnd',{winner});
  }
}
