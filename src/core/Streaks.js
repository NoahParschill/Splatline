import { Vector3 } from 'three';

export const REWARDS = ['scan', 'drone', 'rain', 'intercept'];
export const COST = [3, 5, 7];
const V = (...xyz) => new Vector3(...xyz);
const active = p => p && p.alive && !p.left && !p.joining;

// One stock per tier. Team survivors carry progress between rounds. Paint drops
// can score, but don't fund the next reward. Radar only shares periodic XZ pings.
export class Streaks {
  constructor() {
    this.effects = [];
    this.pings = [];
    this.id = 0;
  }
  reset(players, clear) {
    this.effects.length = this.pings.length = 0;
    for (const p of players) {
      if (clear) { p.chain = 0; p.stock = 0; }
      p.nextReward = 0;
    }
  }
  score(target, shooter, sim) {
    target.chain = 0;
    if (!sim.pickups.enabled || !active(shooter) || shooter.team === target.team || this.bursting) return;
    const count = shooter.chain = (shooter.chain || 0) + 1;
    const tier = COST.indexOf(count);
    if (tier >= 0) shooter.stock = (shooter.stock || 0) | (1 << tier);
  }
  state(p, sim) {
    if (!sim.pickups.enabled) return null;
    const planes = this.effects.filter(e => e.kind === 'scan');
    const own = planes.find(e => e.team === p.team);
    const enemy = planes.find(e => e.team !== p.team && !e.locked);
    return { count:p.chain || 0, stock:p.stock || 0, cd:Math.max(0,(p.nextReward || 0)-sim.time),
      radar:own ? own.end-sim.time : 0, counter:enemy ? enemy.end-sim.time : 0,
      dots:own ? this.pings.filter(q => q[0] !== p.team).map(q => q.slice(1)) : [] };
  }
  add(sim, p, kind, pos, duration, target = -1) {
    const e = { id:++this.id, owner:p.id, team:p.team, color:p.color, kind, pos, start:sim.time, end:sim.time+duration, target };
    this.effects.push(e);
    return e;
  }
  use(sim, p, cmd) {
    if (!active(p) || p.nextReward > sim.time || !sim.pickups.enabled || sim.roundOverAt >= 0 || sim.matchOverAt >= 0) return;
    const bot = sim.controllerFor(p);
    if (bot?.frozen || (bot && (sim.tick + p.id * 17) % 39)) return;
    if (!bot && !REWARDS.some(k => cmd[k])) return;
    if (!p.stock && !this.effects.length) return;
    const state = this.state(p, sim);
    const visible = bot?.bb.targetVisible;
    const kind = bot ? (state.counter && !visible && state.counter < 8 ? 'intercept'
      : p.stock & 1 && !state.radar ? 'scan' : visible && p.stock & 4 ? 'rain'
      : p.stock & 2 ? 'drone' : null) : REWARDS.find(k => cmd[k]);
    if (!kind) return;
    const bit = 1 << REWARDS.indexOf(kind);
    if (kind !== 'intercept' && !(p.stock & bit)) return;
    const eye = p.eye(), dir = p.forward(V());
    if (kind === 'scan') {
      if (state.radar) return;
      this.pings = [];
      this.add(sim,p,kind,V(0,14,0),12);
    } else if (kind === 'intercept') {
      const plane = this.effects.find(e => e.kind === 'scan' && e.team !== p.team && !e.locked);
      if (!plane) return;
      plane.locked = true;
      this.add(sim,p,kind,eye,0.85,plane.id);
    } else if (kind === 'drone') {
      // A stored paint drone can be released without aiming at another player.
      this.add(sim,p,kind,eye,8);
    } else {
      const end = eye.clone().addScaledVector(dir,36);
      const mark = sim.occ.raycast(eye,end);
      const centre = mark ? mark.point.clone().addScaledVector(mark.normal,0.12) : end;
      if (centre.distanceTo(eye)<3 || centre.y>eye.y+4) return;
      const floor = sim.occ.raycast(centre,V(centre.x,-1,centre.z));
      if (!floor || floor.point.distanceTo(eye)>36 || !sim.occ.lineOfSight(eye,floor.point.clone().add(V(0,0.15,0)))) return;
      const c = floor.point.clone().add(V(0,0.18,0));
      if (Math.abs(c.x)>sim.arena.field.halfX || Math.abs(c.z)>sim.arena.field.halfZ) return;
      const before=this.effects.length;
      for (let i=0;i<5;i++) {
        const spot = c.clone().add(V(Math.cos(i*1.57),0,Math.sin(i*1.57)).multiplyScalar(i ? 2.45 : 0));
        if (Math.abs(spot.x)>sim.arena.field.halfX || Math.abs(spot.z)>sim.arena.field.halfZ || !sim.occ.lineOfSight(c,spot)) continue;
        const surface=sim.occ.raycast(spot,V(spot.x,-1,spot.z));
        if(!surface) continue;
        spot.y=surface.point.y+0.18;
        const h = Math.min(9,sim.occ.ceilingAbove(spot.x,spot.z,0.1,spot.y)-spot.y-0.1);
        if (h>0) this.add(sim,p,kind,spot,1.55+i*0.19).height=h;
      }
      if(before===this.effects.length) return;
    }
    p.stock &= ~bit;
    p.nextReward = sim.time+2;
  }
  step(sim,dt) {
    if (!this.effects.length) return;
    if (sim.matchOverAt >= 0 || sim.roundOverAt >= 0) { this.effects.length=0; return; }
    if (this.effects.some(e=>e.kind==='scan') && (!this.pings.length || sim.tick % 72 === 0)) {
      this.pings = sim.players.filter(active).map(p=>[p.team,Math.round(p.pos.x),Math.round(p.pos.z)]);
      for (const bot of sim.ai) {
        if (bot.frozen || !active(bot.self) || bot.bb.targetVisible) continue;
        const dots = this.state(bot.self,sim)?.dots;
        if (!dots?.length) continue;
        const pos = bot.self.pos;
        const distance = ([x,z]) => (x-pos.x)**2 + (z-pos.z)**2;
        const [x,z] = dots.sort((a,b)=>distance(a)-distance(b))[0];
        bot.bb.heardPos = V(x,0,z);
        bot.bb.heardTime = sim.time;
      }
    }
    const t = sim.time;
    for (const e of this.effects) {
      const p=sim.players[e.owner];
      if (!p || p.left) {e.end=t; continue;}
      if (e.kind==='scan') {
        e.pos.set(16*Math.sin((t-e.start)*0.55),14,11*Math.cos((t-e.start)*0.55));
        continue;
      }
      if (e.kind==='intercept') {
        const plane=this.effects.find(q=>q.id===e.target);
        if (!plane) {e.end=t;continue;}
        e.pos.lerp(plane.pos,Math.min(1,dt/Math.max(dt,e.end-t+dt)));
        if (t>=e.end) plane.end=t;
        continue;
      }
      if (e.kind==='drone') {
        let a=sim.players[e.target];
        if (!active(a) || a.team===e.team || a.shielded(t)) {
          a=null;
          let best=Infinity;
          for (const other of sim.players) {
            if (!active(other) || other.team===e.team || other.shielded(t)) continue;
            const distance=e.pos.distanceToSquared(other.pos);
            if (distance<best) { best=distance; a=other; }
          }
          e.target=a?.id ?? -1;
        }
        if (!a) {
          // Float clear of the player's view while waiting for a respawn.
          const next=e.pos.clone();
          next.y+=Math.min(dt*2,Math.max(0,1.15-(t-e.start)*2));
          if (!sim.occ.raycast(e.pos,next)) e.pos.copy(next);
          continue;
        }
        const goal=a.pos.clone().add(V(0,a.bodyHeight*0.62,0));
        const next=e.pos.clone().lerp(goal,Math.min(1,dt*11/Math.max(0.01,e.pos.distanceTo(goal))));
        const hit=sim.occ.raycast(e.pos,next);
        if (hit) { e.pos.copy(hit.point).addScaledVector(hit.normal,0.06); e.end=t; }
        else { e.pos.copy(next); if (e.pos.distanceTo(goal)<0.4) e.end=t; }
      }
      if (t>=e.end) {
        sim.events.emit('paintDrop',{owner:p,pos:e.pos.clone(),kind:e.kind});
        this.bursting=true;
        paintDrop(sim,p,e.pos,e.kind);
        this.bursting=false;
      }
    }
    this.effects=this.effects.filter(e=>e.end>t);
  }
  pack(t) {
    return this.effects.map(e=>[e.id,e.kind,e.owner,e.color,...e.pos.toArray().map(x=>Math.round(x*100)/100),e.start-t,e.end-t,e.height || 0]);
  }
}
export function paintDrop(sim,owner,pos,kind) {
  const g={id:sim.grenades.nextId++,owner,pos:pos.clone(),color:owner.color,type:'splat',scale:kind==='drone'?1.32:0.69};
  sim.grenades.burst(g,sim.players,ev=>sim.onBurst(ev));
}
