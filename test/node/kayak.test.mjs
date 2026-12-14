import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Sim } from '../../src/core/Sim.js';
import { Kayak,channel } from '../../src/world/Kayak.js';
import { snapshotOf } from '../../src/net/Protocol.js';

test('Sweden • one passenger, one fall, drift through round reset, countdown after arrival',()=>{
  const sim = new Sim({map:'sweden',seed:25,bots:1});
  const k=sim.kayak;
  sim.time=89.95;
  sim.startRound();
  sim.step(.01);
  assert.equal(k.active,false);
  sim.run(6,.01);
  assert.equal(k.active,true);
  sim.time=114;
  const x=k.xAt(sim.time), z=channel(x);
  const a=new Vector3(x,.8,z-1), dir=new Vector3(0,0,1);
  assert.equal(k.tryHit(a,a.clone().addScaledVector(dir,2),.2,sim.time),false);
  const ball=sim.ballistics.spawn(sim.players[0],a,dir,40,0xff3322);
  sim.ballistics.step(.04,[]);
  assert.equal(ball.alive,false);
  assert.equal(k.hitAt,114);
  assert.equal(k.tryHit(a,a.clone().addScaledVector(dir,2),1,115),false);
  sim.startRound();
  assert.ok(k.xAt(115)>x && k.xAt(115)-x<3);
  const remote=new Kayak();
  remote.unpack(snapshotOf(sim).kayak,2);
  assert.equal(remote.hitAt,2);
  assert.ok(Math.abs(remote.xAt(2)-x)<.001);
  for(sim.time=115;k.active && sim.time<170;sim.time+=.1) k.tick(sim.time);
  assert.ok(!k.active && k.nextAt>230);
  remote.unpack(snapshotOf(sim).kayak,45);
  assert.equal(remote.active,false);
  k.tick(k.nextAt-.001);
  assert.equal(k.active,false);
  k.tick(k.nextAt);
  assert.equal(k.serial,2);
  assert.equal(k.hitAt,null);
  k.tick(k.start+42);
  assert.equal(k.active,false);
  assert.equal(k.nextAt,k.start+132);
});

test('Sweden • boat and head clear the channel under all spans',()=>{
  const {occ} = new Sim({map:'sweden',seed:25,bots:1});
  for(let i=-62;i<62;i+=.25) for(const [dy,dz] of [[.15,.33],[.15,-.33],[1.24,0]]) {
    const a=new Vector3(i,dy,channel(i)+dz);
    const b=new Vector3(i+.25,dy,channel(i+.25)+dz);
    assert.ok(!occ.raycast(a,b),'obstruction at '+i+' / '+dy+' / '+dz);
  }
})
