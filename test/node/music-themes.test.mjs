import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Composer, Music } from '../../src/core/Music.js';
import { THEMES } from '../../src/core/MusicThemes.js';
import { MAP_IDS } from '../../src/world/Arena.js';

test('music: generated phrases stay distinct, reproducible by seed and in range',()=>{
  const a=new Composer(166), b=new Composer(166), c=new Composer(1042);
  const first=a.phrase();
  assert.deepEqual(first,b.phrase());
  assert.notDeepEqual(first,c.phrase());
  for(let i=0;i<2000;i++){
    const bars=a.phrase();
    assert.equal(bars.length,8);
    for(const bar of bars)for(const [step,pitch] of bar.notes){
      assert.ok(step>=0 && step<8 && pitch>=5 && pitch<=14);
    }
  }
  assert.equal(a.seen.size,2001);
});
test('music: nearby incoming paint raises intensity, walls and own paint do not, calm returns',()=>{
  const music=new Music({ctx:{state:'running',currentTime:0},muted:true},9);
  music.ctx=music.audio.ctx;
  music.bus={gain:{setTargetAtTime(){}}};
  const me={alive:true,hp:100,eye:()=>new Vector3()};
  const b={alive:true,pos:new Vector3(1,1,1),owner:me};
  const sim={time:1,ballistics:{balls:[b]},grenades:{list:[]},occ:{lineOfSight:()=>true}};
  music.sense(sim,me);assert.equal(music.pressure,0);
  b.owner={};sim.occ.lineOfSight=()=>false;
  music.sense(sim,me);assert.equal(music.pressure,0);
  sim.occ.lineOfSight=()=>true;
  for(let i=0;i<60;i++){music.sense(sim,me);music.update(1/60,true);}
  assert.ok(music.energy>.75);
  for(let i=0;i<900;i++)music.update(1/60,true);
  assert.ok(music.energy<.02);
  assert.equal(music.beat,0);
});

test('music: every arena has a distinct score, with valid phrases in both meters',()=>{
  assert.deepEqual(Object.keys(THEMES).sort(),[...MAP_IDS,'menu'].sort());
  const music=new Music({},15);
  const rhythms=new Set();
  for(const name of Object.keys(THEMES)){
    music.select(name);
    const t=music.theme;
    assert.ok(music.battleTempo()-t.bpm>=50);
    rhythms.add(t.pattern.join(','));
    for(let i=0;i<20;i++)for(const bar of music.composer.phrase(t)){
      assert.ok(bar.notes.length>0);
      assert.ok(bar.notes.every(([slot])=>slot<t.meter));
    }
  }
  assert.equal(rhythms.size,Object.keys(THEMES).length);
});

test('music: incoming fire triggers a rapid sustained surge, not shots going away or behind cover',()=>{
  const music=new Music({},42);
  music.select('manor');
  const me={alive:true,team:0,eye:()=>new Vector3()};
  const sim={occ:{lineOfSight:()=>true}};
  const event={actor:{team:1},origin:new Vector3(0,0,-12),dir:new Vector3(0,0,-1)};
  music.shot(sim,me,event);
  assert.equal(music.pressure,0);
  event.dir.negate();
  sim.occ.lineOfSight=()=>false;
  music.shot(sim,me,event);
  assert.equal(music.pressure,0);
  sim.occ.lineOfSight=()=>true;
  music.shot(sim,me,event);
  assert.ok(music.accent);
  music.advance(.3);
  assert.ok(music.energy>.9);
  music.advance(1);
  assert.equal(music.pressure,1);
  music.select('menu');
  assert.equal(music.energy,0);
  assert.equal(music.pressure,0);
  assert.equal(music.accent,false);
});

test('music: the director settles the score fast and lifts its key only on a bar line',()=>{
  const music=new Music({},5);
  music.select('yard');
  music.alert(1);music.advance(.5);
  assert.ok(music.energy>.95);
  for(let i=0;i<20;i++){music.settle(.1,.45);music.advance(.05);}
  assert.ok(music.energy<.25,`settled to ${music.energy}`);
  // key change: the theme keeps its key until the next downbeat
  const param={setTargetAtTime(){}};
  music.voice=()=>{};music.drums=()=>{};music.air=music.skins={frequency:param};music.room={gain:param};
  const key=music.theme.key,meter=music.theme.meter;
  music.schedule(0);
  music.transpose(2);
  for(let i=1;i<meter;i++){music.schedule(i);assert.equal(music.theme.key,key);}
  music.schedule(meter);
  assert.equal(music.theme.key,key+2);
  music.select('menu');music.select('yard');
  assert.equal(music.theme.key,key);
});

test('music: the round-end boost bends the running score: major and bold after a win, phrygian, slow and flat after a loss',()=>{
  const scales=(sign)=>{
    const music=new Music({},9);
    music.select('yard');   // dorian: a minor third
    const param={setTargetAtTime(){}}, notes=[];
    music.voice=(at,m)=>notes.push(m);music.drums=()=>{};music.air=music.skins={frequency:param};music.room={gain:param};
    music.energy=music.pressure=.5;
    const calm=music.schedule(0);
    if(sign)music.boost(sign,2);
    notes.length=0;
    let half=0;
    for(let t=.2;t<1.8;t+=half)half=music.schedule(t);
    return {music,calm,half,pcs:new Set(notes.map(m=>((m-music.theme.key)%12+12)%12))};
  };
  const won=scales(1),lost=scales(-1),plain=scales(0);
  const within=(pcs,scale)=>[...pcs].every(pc=>scale.includes(pc));
  assert.ok(won.pcs.has(4)&&within(won.pcs,[0,2,4,5,7,9,11]),`major after a win: ${[...won.pcs]}`);
  assert.ok(lost.pcs.has(3)&&within(lost.pcs,[0,1,3,5,7,8,10]),`phrygian after a loss: ${[...lost.pcs]}`);
  assert.ok(plain.pcs.has(3)&&!plain.pcs.has(4),`dorian otherwise: ${[...plain.pcs]}`);
  assert.ok(won.music.pressure>=.7&&won.music.hold>0,'a win lifts the energy');
  assert.ok(lost.music.pressure<=.1,'a loss lets it fall');
  assert.ok(lost.half>won.half*1.4,`a loss drags the tempo: ${lost.half} vs ${won.half}`);
  assert.ok(lost.music.bend(1.6)<-90&&lost.music.bend(2.1)===0&&won.music.bend(1)===0,'only a loss sags in pitch, and only for the boost');
  const [k]=won.music.tint(.05);
  assert.ok(k>0&&k<1&&won.music.tint(1)[0]===1&&won.music.tint(2.5)[0]===0,'eases in, holds, ends');
});
