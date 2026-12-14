// Area effects are resolved on the host. A favourite can be protected or
// caught in the effect regardless of allegiance, so a pulse cannot test roles.
export const ACTIONS = {
  detective:[
    ['nova','Ice nova',1,'Slow everyone in sight within 9 m for 3 seconds'],
    ['phoenix','Phoenix',2,'Break ice and darkness. Shield and rapid paint for 6 seconds'],
    ['prism','Aurora dome',1,'A 5 m sanctuary for 7 seconds. Anyone inside is shielded']
  ],
  traitor:[
    ['confetti','Paint carnival',2,'Send three bouncing splat balls in a fan. Keep your distance!'],
    ['swap','Switcheroo',1,'Trade places with a player in sight. Both must be on foot'],
    ['eclipse','Eclipse',1,'Darken everyone else’s view within 10 m for 3 seconds']
  ]
};

const radii={nova:9,phoenix:2,prism:5,confetti:1.55,swap:1.4,eclipse:10};
const shared=(sim,point,actor,radius)=>actor.alive&&!actor.joining&&!actor.left&&
  point.distanceToSquared(actor.eye())<=radius*radius&&sim.occ.lineOfSight(point,actor.eye());

export class CaseAction {
  constructor(game){
    this.game=game;
    this.sim=game.sim;
    this.fields=[];
    this.id=0;
  }
  emit(key,p){
    const t=this.sim.time, pos=p.pos.clone();
    pos.y+=.12;
    this.fields.push({id:++this.id,key,pos,r:radii[key],start:t,end:t+(key==='prism'?7:1.1)});
  }
  view(p){
    const sim=this.sim, f=this.game.files.get(p.id);
    const pulses=[];
    for(const a of this.fields){
      if(a.end<=sim.time||p.pos.distanceToSquared(a.pos)>32**2||!sim.occ.lineOfSight(p.eye(),a.pos))continue;
      pulses.push({id:a.id,key:a.key,pos:a.pos.toArray(),r:a.r,age:sim.time-a.start});
    }
    return {pulses,warp:f?.warp||0,dark:Math.max(0,(f?.dark||0)-sim.time)};
  }
  tick(){
    const sim=this.sim;
    if(!this.fields.length)return;
    for(let i=this.fields.length-1;i>=0;i--){
      const a=this.fields[i];
      if(sim.time>=a.end){this.fields.splice(i,1);continue;}
      if(a.key!=='prism'||a.next>sim.time)continue;
      a.next=sim.time+.1;
      const at=a.pos.clone();at.y+=1;
      for(const q of sim.active)if(shared(sim,at,q,a.r)){
        q.power.shield=Math.max(q.power.shield,Math.min(a.end,sim.time+.18));
      }
    }
  }
  use(key,p,target,tell){
    const sim=this.sim,t=sim.time, f=this.game.files.get(p.id);
    if(key==='swap'){
      if(!target||target.pos.distanceToSquared(p.pos)>18**2)return tell('Aim at a player within 18 m');
      if([p,target].some(q=>!q.onGround||q.mantle||q.slide||!sim.occ.clearAt(q.pos.x,q.pos.y,q.pos.z,.36,1.8)))
        return tell('Both players need clear ground');
      const from=p.pos.clone();
      p.pos.copy(target.pos);target.pos.copy(from);
      for(const q of [p,target]){
        const file=this.game.files.get(q.id);
        file.warp=(file.warp||0)+1;
        file.note='Switcheroo!';file.until=t+2;
        q.prevPos.copy(q.pos);q.vel.set(0,0,0);q.jumpBuf=0;
        this.emit(key,q);
      }
      return true;
    }
    if(key==='confetti'){
      const aim=p.forward(), side=aim.clone().set(Math.cos(p.yaw),0,-Math.sin(p.yaw));
      for(const i of [-1,0,1]){
        const v=aim.clone().multiplyScalar(i?8:11).addScaledVector(side,3*i);
        v.y+=2.6;
        sim.grenades.spawn(p,p.eye(),v,'splat');
      }
    }else if(key==='phoenix'){
      f.dark=0;p.blindUntil=p.slowUntil=-1;
      p.power.rapid=Math.max(p.power.rapid,t+6);
      p.power.shield=Math.max(p.power.shield,t+6);
    }else if(key==='nova'||key==='eclipse'){
      const origin=p.eye();
      const others=sim.active.filter(q=>q!==p&&shared(sim,origin,q,radii[key])&&!sim.grenades.smokeBlocks(origin,q.eye()));
      if(!others.length)return tell('No one in range. Credit saved.');
      for(const q of others){
        if(key==='nova')q.slowUntil=Math.max(t+3,q.slowUntil);
        else {
          this.game.files.get(q.id).dark=t+3;
          if(!q.human){q.blindUntil=t+3;q.blindDur=3;q.blindK=.75;}
        }
      }
    }else if(key!=='prism')return false;
    this.emit(key,p);
    if(key==='prism')this.tick();
    if(key!=='confetti')tell(ACTIONS[f.role].find(x=>x[0]===key)[1]+' activated');
    return true;
  }
}
