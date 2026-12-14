import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Input } from '../../src/core/Input.js';
import { packCmd, applyCmd } from '../../src/net/Protocol.js';
import { cycleSlot, GUN_ORDER } from '../../src/weapon/Guns.js';
import { createArena } from '../../src/world/Arena.js';
import { footSurface, contactSurface } from '../../src/core/Surfaces.js';

test('mouse wheel direction and multi-notch wrap survive command transport',()=>{
  const canvas=new EventTarget(), target=new EventTarget(), input=new Input();
  const prior=globalThis.document;
  globalThis.document=canvas;
  try {
    input.attachDesktop(target,canvas);
    const scroll=(deltaY,ctrlKey=false)=>target.dispatchEvent(Object.assign(new Event('wheel'),{deltaY,ctrlKey}));
    for(const [deltas,expected] of [[[-100],'pump'],[[100],'spring'],[[-1,1],'auto'],[[120,120],'pump'],[[-1,-1,-1,-1],'pump']]){
      for(const d of deltas)scroll(d);
      const cmd=input.sample(),server={};
      cmd.weaponSlot=cycleSlot('auto',cmd.weaponScroll);
      applyCmd(server,packCmd(cmd));
      assert.equal(GUN_ORDER[server.weaponSlot],expected);
      assert.equal(input.sample().weaponScroll,0);
    }
    scroll(10,true);scroll(0);
    assert.equal(input.sample().weaponScroll,0);
    scroll(10);target.dispatchEvent(new Event('blur'));
    assert.equal(input.sample().weaponScroll,0);
    assert.equal(cycleSlot('auto',-1,cycleSlot('auto',1)),2);
  } finally {input.detach();if(prior)globalThis.document=prior;else delete globalThis.document;}
});
test('Manor: footfalls and paint contact follow actual finishes on both halves',()=>{
  const arena=createArena('manor'),sim={arena,map:'manor',occ:arena.occluders};
  for(const s of [-1,1]){
    for(const [x,z,type] of [[0,6,'cloth'],[-10,9,'wood'],[5,10,'stone'],[18,6,'stone']]){
      const p=new Vector3(x*s,0,z*s);
      assert.equal(footSurface(sim,p),type);
      assert.equal(contactSurface(sim,p),type);
    }
    const pane=sim.occ.raycast(new Vector3(22*s,1.3,4*s),new Vector3(24*s,1.3,4*s));
    assert.equal(contactSurface(sim,pane.point,pane.box,false),'glass');
  }
});
test('Sweden: water, dirt road, grass and the deck have different step sounds',()=>{
  const arena=createArena('sweden'),sim={arena,map:'sweden',occ:arena.occluders};
  assert.equal(footSurface(sim,new Vector3(9,0,0)),'water');
  assert.equal(footSurface(sim,new Vector3(13.5,0,25)),'gravel');
  assert.equal(contactSurface(sim,new Vector3(26,0,31)),'grass');
  assert.equal(contactSurface(sim,new Vector3(0,2,0),{walkableDeck:true}),'wood');
});
