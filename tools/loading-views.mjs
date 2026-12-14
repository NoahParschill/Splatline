// Re-render the loading screens directly from the live arena geometry.
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import {chromium} from 'playwright';
const cameras={"yard":[10,5,17,0,3.4,1,59],"playroom":[-14,5,4,2,4,0,62],"market":[-12,2.1,14,-4,2.5,2,65],"stadium":[0,6,18.3,0,4,0,64],"forest":[4,3.4,19,0,2,8,60],"shrine":[-9,7,9,0,3,0,64],"cove":[-12,5,15,0,2,0,62],"frost":[-10,6,14,0,3,0,60],"drain":[-10,2.3,1.3,0,1.8,0,73],"museum":[4.4,2,6.8,0,3,0,73],"hangar":[9,6,15,0,4,0,57],"starship":[2,3,8,0,2,0,68],"alien":[-12,12,27,0,3,0,52],"manor":[0,6,36,0,5,0,47],"voxel":[-16,11,24,0,6,0,62],"sweden":[16,13,20,0,5,0,62]};
const port=8981;
const server=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:port},stdio:['ignore','pipe','inherit']});
await new Promise((ok,fail)=>{server.stdout.once('data',ok);server.once('exit',()=>fail(Error('server stopped')))});
const browser=await chromium.launch({args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
const dir='assets/maps/loading';
fs.mkdirSync(dir,{recursive:true});
try{
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 page.on('pageerror',err=>console.error(err.message));
 await page.goto('http://127.0.0.1:'+port+'/?autostart=1&quality=ultra',{timeout:240000});
 await page.waitForFunction(()=>window.__game?.api,null,{timeout:240000});
 for(const id of process.argv.length>2?process.argv.slice(2):Object.keys(cameras)){
   const data=await page.evaluate(([id,coords])=>{
     const {game:g,api}=window.__game;
     g.loop.stop();
     if(g.sim.map!==id)api.setMap(id);
     const r=g.renderer,c=g.camera;
     r.setPixelRatio(1);r.setSize(2560,1440,false);
     g.render(1,.016);
     const [x,y,z,tx,ty,tz,fov=54]=coords;
     c.layers.set(0);c.near=.1;c.position.set(x,y,z);c.lookAt(tx,ty,tz);c.fov=fov;c.updateProjectionMatrix();
     g.arenaView.userData.sky?.position.copy(c.position);
     g.arenaView.userData.update?.(.016,2.4,c,g.sim);
     for(const v of g.views)if(v)v.root.visible=false;
     g.pickupView.root.visible=false;
     g.envProbe.primed=false;g.updateDynLights(.016);
     r.render(g.scene,c);
     if(r.domElement.width!==2560)throw Error('wrong resolution');
     return r.domElement.toDataURL('image/webp',.88).split(',')[1];
   },[id,cameras[id]]);
   const file=Buffer.from(data,'base64');
   console.log(id,file.length);
   fs.writeFileSync(dir+'/'+id+'.webp',file);
 }
}finally{await browser.close();server.kill()}
