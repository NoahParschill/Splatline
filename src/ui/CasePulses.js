import { AdditiveBlending, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, RingGeometry, SphereGeometry } from 'three';

const palette={
  nova:[0x88eaff,'freezeBurst'],phoenix:[0xffa034,'shield'],prism:[0x52fff2,'shield'],
  confetti:[0xff518e,'nadeSelect'],swap:[0xc083ff,'switch'],eclipse:[0x854bd6,'smokePop']
};

export class CasePulses {
  constructor(game,root){
    this.game=game;
    this.live=new Map();
    this.eclipse=document.createElement('div');
    this.eclipse.className='case-eclipse';this.eclipse.hidden=true;
    root.prepend(this.eclipse);
  }
  remove(id){
    const group=this.live.get(id);
    group.removeFromParent();
    for(const child of group.children)child.material.dispose();
    this.live.delete(id);
  }
  clear(){
    for(const key of this.live.keys())this.remove(key);
    this.eclipse.hidden=true;
  }
  create(pulse){
    const [color,sound]=palette[pulse.key];
    const g=this.game,group=new Group();
    group.position.fromArray(pulse.pos);
    const mat=()=>new MeshBasicMaterial({color,transparent:true,side:DoubleSide,depthWrite:false,blending:AdditiveBlending,toneMapped:false});
    this.ring??=new RingGeometry(.961,1,56).rotateX(-Math.PI/2);
    this.dome??=new SphereGeometry(1,32,12,0,Math.PI*2,0,Math.PI/2);
    group.add(new Mesh(this.ring,mat()),new Mesh(this.dome,mat()));
    group.children[0].material.color.lerp(new Color(0xffffff),.38);
    this.live.set(pulse.id,group);
    g.scene.add(group);
    if(pulse.age<.35){
      g.audio.play(sound,{pos:group.position,gain:.62});
      const up=group.position.clone().set(0,1,0);
      g.fx.burst(group.position,up,color,1.4);
      g.flashLights.flash(group.position.clone().setY(group.position.y+.9),color,16,6,.34);
    }
    return group;
  }
  update(state){
    const pulses=state.pulses||[];
    for(const id of this.live.keys())if(!pulses.some(a=>a.id===id))this.remove(id);
    for(const a of pulses){
      const group=this.live.get(a.id)||this.create(a);
      const shield=a.key==='prism', k=Math.min(1,a.age/(shield?.4:1.1));
      const size=Math.max(.02,a.r*(1-(1-k)**3));
      const level=shield?Math.min(1,7-a.age)*(.77+.21*Math.sin(a.age*4)):1-k;
      group.scale.set(size,shield?size*.72:Math.min(size,2.4),size);
      group.children[0].material.opacity=level*.86;
      group.children[1].material.opacity=level*.086;
    }
    this.eclipse.hidden=!state.dark||!this.game.me.alive;
    if(!this.eclipse.hidden)this.eclipse.style.opacity=Math.min(1,state.dark/.85);
  }
}
