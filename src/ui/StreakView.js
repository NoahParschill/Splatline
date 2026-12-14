import { itemModel, animateItem } from '../world/ItemModels.js';
import { themeFor } from '../world/ItemThemes.js';
import * as THREE from 'three';
import { REWARDS, COST } from '../core/Streaks.js';

const labels = ['UAV','DRONE','RAIN','ROCKET'];
const shapes = new Map();
function piece(root,role,material,x,y,z,w,h,d) {
  if (!shapes.has(role)) shapes.set(role,role==='loop' ? new THREE.RingGeometry(0.94,1,40)
    : role==='orb' ? new THREE.SphereGeometry(0.5,12,8) : new THREE.BoxGeometry());
  const m = new THREE.Mesh(shapes.get(role),material);
  m.position.set(x,y,z); m.scale.set(w,h,d);
  root.add(m);
  return m;
}
export function aircraft(e,map) {
  if(map!=='yard' && e.kind!=='rain'){
    const model=itemModel(map,e.kind,e.color);
    model.userData.mats=[model.children[0].material];
    model.userData.themed=true;
    return model;
  }
  const root = new THREE.Group();
  const paint = new THREE.MeshBasicMaterial({color:e.color, side:THREE.DoubleSide});
  const shell = new THREE.MeshStandardMaterial({color:0x263346,roughness:0.36,metalness:0.3});
  const light = new THREE.MeshBasicMaterial({color:0xffe684});
  root.userData.mats=[paint,shell,light];
  const add=(...args)=>piece(root,...args);
  if(e.kind==='rain'){
    root.userData.ring=add('loop',paint,0,-0.13,0,1.3,1.3,1);
    root.userData.ring.rotation.x=-Math.PI/2;
    const drop=root.userData.ball=itemModel(map,'rain',e.color);
    root.add(drop);
    root.userData.mats.push(drop.children[0].material);
    root.userData.beam=add('box',light,0,0,0,0.02,1,0.02);
  } else if(e.kind==='scan'){
    add('orb',shell,0,0,0,0.62,0.48,3.8);
    add('orb',paint,0,0.15,0.65,0.58,0.38,1.2);
    for(const s of [-1,1]){
      add('box',paint,1.38*s,0,0,2.7,0.11,0.7).rotation.y=0.25*s;
      add('orb',light,s*2.7,0,-0.34,0.17,0.17,0.17);
    }
    add('box',paint,0,0.35,-1.44,0.09,0.66,0.61).rotation.x=-0.42;
    add('box',shell,0,0,-1.45,1.7,0.08,0.4);
  } else if(e.kind==='drone'){
    const ivory=new THREE.MeshStandardMaterial({color:0xf3ebcd,roughness:.48});
    root.userData.mats.push(ivory);
    add('orb',ivory,0,0,0,.32,.32,1.35);
    add('orb',paint,0,0,.42,.29,.29,.49);
    add('orb',shell,0,0,.59,.22,.22,.23);
    add('orb',light,0,0,.693,.104,.104,.035);
    for(const z of [-.39,-.32,.19]) add('loop',shell,0,0,z,z<0?.146:.171,z<0?.146:.171,1);
    // Two swept X-shaped sets of fins with contrasting paint on the tips.
    for(let i=0;i<4;i++) {
      const arm=new THREE.Group();
      arm.rotation.z=Math.PI*(.25+i*.5);
      root.add(arm);
      for(const [z,len,chord] of [[.18,.54,.24],[-.43,.34,.15]]) {
        piece(arm,'box',shell,.12,0,z,.17,.077,chord+.034);
        piece(arm,'box',ivory,.13+len*.5,0,z-.045,len,.04,chord).rotation.y=.19;
        piece(arm,'box',paint,.12+len,0,z-.095,.103,.049,chord+.012).rotation.y=.19;
        piece(arm,'orb',light,.17+len,0,z-.048,.033,.052,.082);
      }
    }
    const rotor=root.userData.rotor=new THREE.Group();
    root.add(rotor);
    rotor.position.z=-.66;
    add('loop',paint,0,0,-.66,.214,.214,1);
    for(let i=0;i<3;i++){
      const angle=i*2*Math.PI/3;
      piece(rotor,'orb',shell,.108*Math.cos(angle),.108*Math.sin(angle),0,.19,.055,.022).rotation.z=angle;
    }
  } else {
    add('orb',paint,0,0,0,0.24,0.24,0.8);
    add('orb',light,0,0,-0.45,0.18,0.18,0.46);
    add('box',shell,0,0,-0.21,0.44,0.06,0.2);
  }
  return root;
}

export class StreakView {
  constructor(game) {
    this.objects=new Map();
    this.models=new Map();
    const el=this.el=document.createElement('div');
    el.className='reward-hud';
    el.innerHTML='<canvas width="288" height="216"></canvas><div class="chain"></div><div class="reward-row"></div>';
    this.map=el.firstChild;
    this.chain=el.children[1];
    this.buttons=REWARDS.map((k,i)=>{
      const b=document.createElement('button');
      b.setAttribute('aria-label',labels[i]);
      b.addEventListener('touchstart',ev=>{
        ev.preventDefault(); ev.stopPropagation();
        if (!b.disabled) game.input.tap(k);
      },{passive:false});
      el.lastChild.append(b);
      return b;
    });
    game.ui.append(el);
  }
  template(kind,color) {
    const key=kind+':'+color;
    if(!this.models.has(key)) this.models.set(key,aircraft({kind,color},this.sim.map));
    return this.models.get(key);
  }
  prepare(game) {
    const models=[];
    for(const color of new Set(game.sim.players.filter(p=>!p.left).map(p=>p.color))){
      for(const kind of REWARDS) models.push(this.template(kind,color));
    }
    return models;
  }
  instance(e) {
    const source=this.template(e.kind,e.color);
    // Keep animation pivots independent, sharing the uploaded meshes and materials.
    // The root userData references live children, so avoid serialising it with clone().
    const node=new THREE.Group();
    node.scale.copy(source.scale);
    for(const child of source.children) node.add(child.clone());
    for(const key of ['rotor','ring','ball','beam']){
      const ref=source.userData[key];
      if(ref) node.userData[key]=node.children[source.children.indexOf(ref)];
    }
    node.userData.themed=source.userData.themed;
    return node;
  }
  update(game) {
    const {sim,me,scene,audio,touch}=game, t=sim.time;
    const labels=themeFor(sim.map).rewards;
    const list=sim.streaks?.effects || sim.drops || [];
    const st=sim.streaks ? sim.streaks.state(me,sim) : sim.rewards;
    this.el.hidden=!me.alive || game.paused || !st;
    if(this.sim!==sim){
      this.buttons.forEach((button,i)=>{
        const title=labels[i]+' · '+['Radar','Pursuit drone','Paint rain','Radar counter'][i];
        button.title=title;button.setAttribute('aria-label',title);
      });
      const changedMap=this.sim?.map!==sim.map;
      this.sim=sim; this.lastStock=0; this.tipEnd=0; this.chime=-1;
      for(const node of this.objects.values()) node.removeFromParent();
      this.objects.clear();
      const keep = new Set(sim.players.flatMap(p => REWARDS.map(kind => kind+':'+p.color)));
      for(const [key,model] of this.models) {
        if(!changedMap && keep.has(key)) continue;
        this.remove(model);
        this.models.delete(key);
      }
    }
    for(const [id,node] of this.objects) if(!list.some(q=>q.id===id)){
      node.removeFromParent(); this.objects.delete(id);
    }
    for(const e of list){
      let node=this.objects.get(e.id);
      if(!node){
        node=this.instance(e); scene.add(node); this.objects.set(e.id,node);
        if(e.kind!=='rain' || t>(this.chime || -1)) audio.play(e.kind==='scan'?'scan':'flyby',{gain:0.65});
        if(e.kind==='rain' && t>(this.chime || -1)) {
          this.chime=t+0.45;
          if(e.owner===me.id) game.tracers.fading.push({a:me.eye().add(new THREE.Vector3(0,-0.23,0)),b:e.pos.clone(),color:0xff385a,life:0.21});
        }
      }
      if((e.kind==='intercept'||e.kind==='drone') && node.position.distanceToSquared(e.pos)>.00001) node.lookAt(e.pos);
      node.position.copy(e.pos);
      const age=t-e.start;
      if(node.userData.themed) animateItem(node,age);
      if(e.kind==='scan') node.rotation.y=Math.atan2(16*Math.cos(age*0.55),-11*Math.sin(age*0.55));
      if(e.kind==='drone') {
        if(node.userData.rotor) node.userData.rotor.rotation.z=age*37;
        node.visible=e.owner!==me.id || game.camera.position.distanceToSquared(e.pos)>.74;
      }
      if(e.kind==='rain'){
        const {ring,ball,beam}=node.userData;
        ring.scale.setScalar(1.35+0.22*Math.sin(t*13));
        const f=Math.max(0,Math.min(1,(e.end-t)/0.58));
        ball.position.y=e.height*f*(2-f);
        beam.scale.y=ball.position.y;
        beam.position.y=beam.scale.y/2;
      }
    }
    if(this.el.hidden) return;
    const cmd=game.frameInput;
    if(st.cd<=0 && cmd?.rain && (st.stock&4)) {
      this.tip='MARK OPEN GROUND · 3–36 M'; this.tipEnd=t+1.6;
    }
    if(st.cd>0) this.tipEnd=0;
    if(st.stock & ~this.lastStock) audio.play('pickup');
    this.lastStock=st.stock;
    const next=COST.find(n=>n>st.count);
    const danger=list.find(e=>(e.kind==='drone'||e.kind==='rain') && sim.players[e.owner]?.team!==me.team && e.pos.distanceToSquared(me.pos)<42);
    const info=danger ? (danger.kind==='rain'?'MOVE · '+labels[2]:'INCOMING '+labels[1]) : t<this.tipEnd ? this.tip : st.radar>0?labels[0]+'  '+Math.ceil(st.radar)+'s':st.count+'  STREAK'+(next?'  /  '+next:'');
    this.chain.classList.toggle('danger',!!danger);
    if(this.chain.textContent!==info) this.chain.textContent=info;
    this.buttons.forEach((b,i)=>{
      const ready=i===3 ? st.counter>0 : !!(st.stock & (1<<i));
      b.hidden=!ready && (touch || i===3);
      b.disabled=!ready || st.cd>0 || (i===0 && st.radar>0);
      const key=(game.settings.keys?.[REWARDS[i]]?.[0] || 'Digit'+(4+i)).replace(/^(Digit|Key)/,'');
      const text=(touch?'':key+' ')+labels[i]+(i===3?' '+Math.ceil(st.counter)+'s':!ready?' · '+COST[i]:'');
      if(text!==b.textContent) b.textContent=text;
    });
    this.map.hidden=!(st.radar>0);
    if(!this.map.hidden && (!this.drawAt || t>=this.drawAt || this.drawAt>t+0.1)){
      this.draw(st,me,sim.arena.field,t); this.drawAt=t+1/20;
    }
  }
  remove(node) {
    node.removeFromParent();
    if(node.userData.themed || node.userData.ball){
      (node.userData.ball || node).traverse(m=>m.geometry?.dispose());
    }
    for(const m of node.userData.mats) m.dispose();
  }
  draw(st,p,field,t) {
    const c=this.map.getContext('2d');
    c.setTransform(1,0,0,1,144,108);
    c.fillStyle='#061423e0'; c.fillRect(-144,-108,288,216);
    c.strokeStyle='#52809477'; c.beginPath();
    for(let i=-144;i<=144;i+=36){c.moveTo(i,-108);c.lineTo(i,108);c.moveTo(-144,i);c.lineTo(144,i);}
    c.stroke();
    const k=Math.min(134/field.halfX,98/field.halfZ);
    c.strokeStyle='#71f4ff';c.strokeRect(-k*field.halfX,-k*field.halfZ,2*k*field.halfX,2*k*field.halfZ);
    c.fillStyle='#8db4c542';
    for (const box of this.sim.occ.boxes) {
      if(box.off || box.min.y>0.15 || box.max.y<0.7) continue;
      c.fillRect(box.min.x*k,box.min.z*k,Math.max(1,(box.max.x-box.min.x)*k),Math.max(1,(box.max.z-box.min.z)*k));
    }
    c.fillStyle='#ff5376';
    for(const [x,z] of st.dots){c.beginPath();c.arc(x*k,z*k,6+Math.sin(6*t),0,Math.PI*2);c.fill();}
    c.translate(p.pos.x*k,p.pos.z*k); c.rotate(-p.yaw);
    c.fillStyle='#73f7ff'; c.beginPath();c.moveTo(0,-12);c.lineTo(-8,8);c.lineTo(0,5);c.lineTo(8,8);c.fill();
  }
}
