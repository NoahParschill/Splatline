import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim, emptyCmd } from '../../src/core/Sim.js';
import { Occluders } from '../../src/world/Occluders.js';
import { packCmd, applyCmd } from '../../src/net/Protocol.js';
import { Rooms } from '../../src/net/Rooms.js';
import { NetSim } from '../../src/net/NetSim.js';
import { TICK_DT } from '../../src/core/Loop.js';

function setup(){
  const sim=new Sim({mode:'ffa'});
  for(const bot of sim.ai) bot.frozen=true;
  const [p,q]=sim.players;
  sim.occ=sim.grenades.occ=new Occluders();
  p.pos.set(0,0,0); p.yaw=p.pitch=0;
  q.pos.set(0,0,-8); q.shieldUntil=0;
  return {sim,p,q,s:sim.streaks};
}
test('online: only the scanning team receives radar pings, remote counter clears it',()=>{
  const rooms = new Rooms();
  function connect(request) {
    const client = { inbox:[], on(){}, send(message){ rooms.handle(conn,message); } };
    const conn = {send(raw){
      const packet=JSON.parse(raw);
      if(packet.t==='snap') client.inbox.push(packet);
      if(packet.t==='welcome') client.welcome=packet;
    }};
    client.send(request);
    return new NetSim(client,client.welcome);
  }
  const host=connect({t:'create',mode:'ffa',name:'A'});
  const guest=connect({t:'join',code:host.code,name:'B'});
  const {sim}=rooms.rooms.get(host.code);
  for (const bot of sim.ai) bot.frozen=true;
  const advance=n=>{for(let i=0;i<n;i++){host.step(TICK_DT);guest.step(TICK_DT);rooms.step(TICK_DT);}};
  advance(110);
  sim.players[host.meId].stock=1;
  host.humanCmd.scan=true;
  advance(6);
  assert.ok(host.rewards.dots.length>0);
  assert.ok(guest.rewards.counter>0);
  assert.deepEqual(guest.rewards.dots,[]);
  guest.humanCmd.intercept=true;
  advance(8);
  assert.ok(host.drops.some(d=>d.kind==='intercept'));
  advance(60);
  assert.equal(host.rewards.radar,0);
  assert.equal(guest.rewards.counter,0);
});

test('earned tiers, no repeat award, death, radar and rocket counter',()=>{
  const {p,q,s,sim}=setup();
  for(let i=1;i<=7;i++){
    s.score(q,p,sim);
    assert.equal(p.stock,i<3?0:i<5?1:i<7?3:7);
  }
  s.use(sim,p,{scan:true});s.step(sim,TICK_DT);
  assert.equal(p.stock,6);
  assert.ok(s.state(p,sim).dots.length);
  assert.deepEqual(s.state(q,sim).dots,[]);
  sim.ai[0].frozen=false;
  sim.ai=[];
  s.use(sim,q,{intercept:true});
  sim.time+=1;s.step(sim,TICK_DT);
  assert.equal(s.effects.length,0);
  s.score(p,q,sim);assert.equal(p.chain,0);
});
test('drone launches facing away, follows a moving opponent and bursts on cover',()=>{
  const {p,q,s,sim}=setup();
  p.stock=2;p.yaw=Math.PI/2;
  for(const b of sim.players.slice(2))b.alive=false;
  s.use(sim,p,{drone:true});assert.equal(p.stock,0);
  q.pos.x=1;
  s.step(sim,TICK_DT);
  assert.ok(s.effects[0].pos.x>0);
  sim.occ.add(p.pos.clone().set(-5,0,-3),p.pos.clone().set(5,3,-2));
  let hits=0;sim.events.on('paintDrop',()=>hits++);
  for(let i=0;i<80;i++){sim.time+=TICK_DT;s.step(sim,TICK_DT);}
  assert.equal(hits,1);assert.ok(q.alive);
});
test('laser paint rain delays five drops and does not chain',()=>{
  const {p,q,s,sim}=setup();
  p.pitch=-0.2;p.stock=4;p.chain=7;
  s.use(sim,p,{rain:true});assert.equal(s.effects.length,5);
  let hits=0;sim.events.on('paintDrop',()=>hits++);
  for(let i=0;i<150;i++){sim.time+=TICK_DT;s.step(sim,TICK_DT);}
  assert.equal(hits,5);assert.equal(p.chain,7);assert.equal(q.alive,false);
});
test('command flags survive packing and disabled powerups grant nothing',()=>{
  for(const key of ['scan','drone','rain','intercept']){
    const c=emptyCmd();applyCmd(c,packCmd({[key]:true}));assert.equal(c[key],true);
  }
  const {p,q,s,sim}=setup();sim.pickups.enabled=false;
  for(let i=0;i<10;i++)s.score(q,p,sim);
  assert.equal(p.stock,0);
});

test('paint drone waits for players, chooses nearest and replaces a lost opponent',()=>{
  const {p,q,s,sim}=setup();
  for(const a of sim.players.slice(1))a.alive=false;
  p.stock=2;
  s.use(sim,p,{drone:true});
  s.step(sim,TICK_DT);
  const effect=s.effects[0];
  assert.equal(p.stock,0);
  assert.equal(effect.target,-1);
  const other=sim.players[2];
  q.alive=other.alive=true;
  other.shieldUntil=0;
  other.pos.set(0,0,4);
  s.step(sim,TICK_DT);
  assert.equal(effect.target,other.id);
  other.alive=false;
  s.step(sim,TICK_DT);
  assert.equal(effect.target,q.id);
});
test('revives are optional for teams and controlled by the online host',()=>{
  for(const revives of [false,true]){
    const sim=new Sim({teamSize:2,revives});
    const p=sim.players[0], enemy=sim.players.find(a=>a.team!==p.team);
    sim.eliminate(p,enemy,'body',p.eye(),p.forward());
    assert.equal(p.downed,revives);
  }
  const rooms=new Rooms();
  const connect=req=>{
    const c={send(raw){const m=JSON.parse(raw);if(m.t==='welcome')c.w=m;}};
    rooms.handle(c,req);
    return c;
  };
  const host=connect({t:'create',revives:false});
  const guest=connect({t:'join',code:host.w.code});
  assert.equal(guest.w.revives,false);
  rooms.handle(guest,{t:'cfg',revives:true});
  assert.equal(rooms.rooms.get(host.w.code).sim.revives,false);
  rooms.handle(host,{t:'cfg',revives:true});
  assert.equal(guest.w.revives,true);
});
