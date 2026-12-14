import { test, expect } from '@playwright/test';
import { openGame } from './helpers.mjs';

// Count actual WebGL allocations instead of relying on machine-dependent timings.
test('first use of map equipment reuses preloaded GPU resources', async ({page}) => {
  test.setTimeout(200000);
  await openGame(page, '?seed=7&map=manor&quality=medium');
  await page.waitForFunction(()=>window.__game.game.renderWarmupPending === false);
  const counts=await page.evaluate(()=>{
    const g=window.__game.game, r=g.renderer, sim=g.sim, me=g.me;
    g.loop.stop();
    const gl=r.getContext(), rows={};
    let programs=0,textures=0,buffers=0;
    for(const [k,count] of [['createProgram',()=>programs++],['createTexture',()=>textures++],['createBuffer',()=>buffers++]]){
      const orig=gl[k]; gl[k]=function(...args){count();return orig.apply(this,args)};
    }
    function check(key,fn){
      programs=textures=buffers=0;

      fn();g.render(1,.016);
      rows[key]=[programs,textures,buffers];
    }
    const pos=g.camera.getWorldDirection(g.camera.position.clone()).multiplyScalar(5).add(g.camera.position);
    check('idle',()=>{});

    for(const kind of ['pump','spring','auto'])check(kind,()=>{me.weaponId=kind;me.ads=kind==='spring'?1:0});
    check('paint',()=>{g.paintLayer.stamp(pos.x,pos.z,me.color,.2);g.fx.burst(pos,g.camera.up,me.color)});
    check('freeze',()=>g.grenadeView.burst(pos,me.color,'freeze'));
    check('smoke',()=>sim.grenades.clouds.push({id:56,t:.7,pos}));
    for(const kind of ['scan','drone','rain','intercept'])check(kind,()=>{
      for(let j=0;j<(kind==='rain'?5:1);j++)sim.streaks.effects.push({kind,id:kind+j,owner:me.id,pos:pos.clone(),color:me.color,start:sim.time,end:sim.time+3,height:2});
    });
    check('clear',()=>{sim.streaks.effects.length=0;sim.grenades.clouds.length=0});
    check('lights',()=>{me.laserOn=me.headOn=me.flashOn=true});
    return rows;
  });
  for (const [action,row] of Object.entries(counts)) {
    expect(row,action+' allocated programs, textures or buffers').toEqual([0,0,0]);
  }
});
