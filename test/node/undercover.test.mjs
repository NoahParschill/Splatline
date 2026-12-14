import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../../src/core/Sim.js';
import { Rooms } from '../../src/net/Rooms.js';

test('Undercover: 4–8 seats, private roles, clocks and new rounds',()=>{
  for(let n=4;n<=8;n++){
    const s=new Sim({mode:'undercover',caseSize:n});
    const c=s.caseGame, det=s.players[c.detective], bad=s.active.filter(p=>c.bad(p)), other=s.active.find(p=>p!==det&&!c.bad(p));
    assert.equal(s.active.length,n);
    assert.equal(bad.length,n>=7?2:1);
    assert.equal(Object.keys(c.view(other).roles).length,2);
    assert.equal(c.view(det).roles[bad[0].id],undefined);
    assert.equal(c.action(other,'watch'),false);
    assert.ok(c.action(det,'watch'));
    assert.equal(c.end,170);
    assert.ok(c.action(bad[0],'sand'));
    assert.equal(c.action(bad[0],'sand'),false);
    assert.equal(c.end,150);
    s.time=151;c.tick();
    assert.equal(c.winner,0);
    assert.equal(Object.keys(c.view(det).roles).length,n);
    assert.equal(c.action(det,'badge'),false);
    s.time=158;s.step(1/60);
    assert.equal(c.winner,null);
    assert.equal(c.view(s.players[c.detective]).credits,3);
    for(const p of s.active)if(!c.bad(p))p.bench(s.time);
    c.tick();assert.equal(c.winner,1);
  }
});
test('Undercover: scan and inspect respect range, live state and credits',()=>{
  const s=new Sim({mode:'undercover',caseSize:4});
  const c=s.caseGame, det=s.players[c.detective], bad=s.active.find(p=>c.bad(p));
  det.pos.set(26,0,14);det.yaw=0;det.pitch=0;bad.pos.set(26,0,16);
  for(const p of s.players)if(p!==det&&p!==bad)p.pos.set(-26,0,15);
  assert.equal(c.action(det,'lens'),false);
  bad.pos.set(26,0,12);
  assert.ok(c.action(det,'call'));
  assert.equal(c.action(det,'call'),false);
  assert.ok(c.view(bad).report.includes(bad.name));
  assert.ok(c.action(det,'lens'));
  assert.equal(c.view(det).roles[bad.id],'traitor');
  assert.equal(c.view(det).credits,1);
  assert.equal(c.action(det,'lens'),false);
  bad.bench(0);assert.ok(c.action(det,'inspect'));
  for(const p of s.players)assert.equal(c.view(p).roles[bad.id],'traitor');
  c.tick();assert.equal(c.winner,0);
});
test('Undercover: online joins, private snapshots and server-validated purchases',()=>{
  const hub=new Rooms(), people=[];
  function connect(message){
    const c={send(data){const m=JSON.parse(data);this[m.t]=m;}};
    hub.handle(c,JSON.stringify(message));people.push(c);return c;
  }
  const host=connect({t:'create',mode:'undercover',caseSize:8});
  const code=host.welcome.code, s=hub.rooms.get(code).sim;
  for(let i=1;i<8;i++)connect({t:'join',code,name:'Guest'+i});
  hub.step(.08);
  assert.equal(s.humans.length,8);
  assert.equal(s.active.length,8);
  assert.equal(s.ai.length,0);
  for(const c of people){
    const me=s.players[c.welcome.you], view=c.snap.caseState;
    assert.equal(view.role,s.caseGame.view(me).role);
    if(view.role!=='traitor')assert.ok(!Object.values(view.roles).includes('traitor'));
    hub.handle(c,JSON.stringify({t:'case',action:'mask',id:s.caseGame.detective}));
    assert.equal(me.armor===100,view.role==='traitor');
  }
  assert.ok(connect({t:'join',code}).error);
  hub.disconnect(people[2]);
  assert.equal(s.active.length,8);assert.equal(s.ai.length,1);
  s.startRound();hub.step(.1);
  assert.equal(s.active.filter(p=>p.alive).length,8);
});
test('Manor: every switch is usable from a standing position and resets with the round',()=>{
  const s=new Sim({map:'manor',mode:'undercover'}), sec=s.secrets;
  assert.equal(sec.switches.length,20);
  for(const sw of sec.switches){
    const t=sw.box.min.clone().lerp(sw.box.max,.5);
    let ok=false;
    for(const r of [1.1,1.8,2.5,3.8])for(let i=0;i<24&&!ok;i++){
      const a=i*Math.PI/12,x=t.x+r*Math.cos(a),z=t.z+r*Math.sin(a);
      const y=s.occ.supportHeight(x,z,.3,t.y-.2);
      if(!Number.isFinite(y)||Math.abs(y+1.6-t.y)>1.4||!s.occ.clearAt(x,y,z,.32,1.82))continue;
      const hit=s.occ.raycast(t.clone().set(x,y+1.6,z),t);
      if(hit?.box!==sw.box)continue;
      assert.ok(sec.onSplat(s,{box:hit.box,ball:{owner:s.players[0]}}),sw.id);
      assert.equal(sec.ready(sw,s.time),false);
      ok=true;
    }
    assert.ok(ok,sw.id);
    sec.reset();assert.ok(sec.ready(sw,s.time));
  }
});
test('Manor: synced gates hold for occupants, trap warnings cancel on reset',()=>{
  const s=new Sim({map:'manor'}), remote=new Sim({map:'manor'});
  const sec=s.secrets,me=s.players[0];
  sec.ready(sec.switches[0],s.time);
  for(const p of sec.passages){
    sec.trigger(sec.switches.find(sw=>sw.targets.includes(p)),me,s);
    me.pos.copy(p.box.min).lerp(p.box.max,.5);me.pos.y=p.box.min.y;
    s.time=p.until+.1;sec.step(s);
    assert.ok(p.open,p.id);
    remote.secrets.unpack(sec.pack(s.time),s.time);
    assert.ok(remote.secrets.get(p.id).box.off,p.id);
    me.pos.set(30,0,32);s.time=p.until+1;sec.step(s);
    assert.ok(!p.open,p.id);
  }
  let fired=0;s.events.on('trapFire',()=>fired++);
  for(const t of sec.traps)sec.trigger(sec.switches.find(sw=>sw.targets.includes(t)),me,s);
  s.startRound();s.time+=3;sec.step(s);assert.equal(fired,0);
});

test('Manor: barrel traps affect the cellar, not the room above, on both halves',()=>{
  const sim=new Sim({map:'manor',bots:2});
  const [owner,below,above]=sim.players;
  for(const sign of [1,-1]){
    sim.startRound();
    sim.time+=6;
    below.pos.set(-9.5*sign,-2.4,3*sign);
    above.pos.set(-9.5*sign,0,3*sign);
    const sw=sim.secrets.get(sign===1?'spigot':'spigot-s');
    assert.ok(sim.secrets.trigger(sw,owner,sim));
    sim.time+=1;sim.secrets.step(sim);
    assert.equal(below.alive,false);
    assert.equal(above.alive,true);
    assert.equal(sim.secrets.trigger(sw,owner,sim),false);
    sim.time+=29;assert.ok(sim.secrets.ready(sw,sim.time));
  }
});
