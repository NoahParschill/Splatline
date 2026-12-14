import { sides, tau } from './SetPiece.js';
import { modelParts } from './ModelLib.js';

export function sweden(b) {
  if (!modelParts('sve_mill')) return;
  b.part([72.25,13,0], p => {
    for(let i=0;i<4;i++) {
      const t=i*tau/4;
      const at=(u,v)=>[0,u*Math.cos(t)-v*Math.sin(t),u*Math.sin(t)+v*Math.cos(t)];
      p.rod(at(0,0),at(10,0),.19,0x56352a,.1);
      p.quad(at(3,.1),at(9.8,.1),at(9.8,1.63),at(3,1.63),0xffedc4);
      for(let j=3;j<=10;j++) p.rod(at(j,0),at(j,1.74),.044,0x9d7151);
      p.rod(at(3,1.68),at(10,1.68),.065,0x724b38);
    }
    p.ball(0,0,0,.52,0xffcb59);
  },(m,t)=>m.rotation.x=.58+t*.16);
}

export function forest(b) {
  for(const s of sides) {
    for(const [a,d] of [[-22.5,3.2],[-9.8,2.2],[14.6,3.8],[24.8,6.6],[4.8,8.8],[-26,12.5],[26.5,15.5],[-4.5,18.6]]){
      const x=a*s,z=d*s;
      for(let j=0;j<7;j++){
        const t=j*2.4,l=.6+b.rand()*.67;
        const u=x+l*Math.cos(t),v=z+l*Math.sin(t);
        b.tri([u-.2,0,v],[u+.2,0,v],[u+.6*Math.cos(t),.27+l*.23,v+.6*Math.sin(t)],0x73a479,.14,.24,.8);
        if(j>2) continue;
        const h=.14+b.rand()*.25;
        b.rod([u,0,v],[u,h,v],.055,0xe7d3ae,.026,5);
        b.rod([u,h,v],[u,h+.13,v],h*.59,0xdf5037,.046,8);
      }
    }
    b.part([0,0,s*11.5],p=>{
      for(let i=0;i<42;i++){
        const x=p.rand()*1.1-.55,y=p.rand()*2.2+.63,z=p.rand()-.5;
        p.box(x,y,z,.021,.065,.022,0xff9638,true);
      }
    },(m,t)=>{m.position.y=.23*Math.sin(t*2);m.rotation.y=t*.66;},true);
  }
  b.part([0,0,0],p=>{
    for(let i=0;i<180;i++) p.box(p.rand()*52-26,.42+p.rand()*2.8,p.rand()*36-18,.042,.042,.042,0xffdf62,true);
  },(m,t)=>{m.position.x=Math.sin(t*.56);m.position.y=.24*Math.cos(t*.72);},true);
}

export function shrine(b) {
  for(const s of sides) {
    const z=s*11;
    b.string([-2.63,3.33,z],[2.63,3.33,z],.41,18,(x,y,d,i)=>{
      b.rod([x-.17,y,d],[x+.17,y,d],.078,0xc79959);
      if(i%3===0) {
        for(let j=0;j<3;j++) b.quad([x-.09,y-j*.13,d],[x+.08,y-j*.13,d],[x+.19,y-.18-j*.13,d],[x+.03,y-.18-j*.13,d],0xfff3d9);
      }
    });
    for(const k of sides){
      const x=k*2.16;
      b.rod([x,3.2,z],[x,2.51,z],.034,0x292335);
      b.ball(x,2.68,z,.26,[0xff7034,0xffb255],1.43,16);
      for(const y of [2.33,3.03]) b.rod([x,y-.05,z],[x,y+.05,z],.16,0x271829);
    }
    b.part([s*4,0,0],p=>{
      for(let i=0;i<66;i++){
        const x=p.rand()*5-2.5,y=p.rand()*4+.36,d=p.rand()*8-4;
        p.quad([x-.12,y,d],[x,y+.07,d+.06],[x+.13,y+.04,d],[x,y-.04,d-.05],i%2?0xffb02c:0xed5524);
      }
    },(m,t)=>{m.position.y=.3*Math.sin(t*.8+s);m.rotation.y=t*s*.09;});
  }
}

export function cove(b) {
  const x=18,z=-39;
  for(let i=0;i<13;i++) b.ball(x+Math.sin(i*2.4)*6,0,z+Math.cos(i*2.4)*5,3+b.rand()*1.7,0x6a6771,.88,7);
  for(let i=0;i<5;i++) b.rod([x,1+i*3,z],[x,4+i*3,z],3-i*.24,i%2?0xc04432:0xfff0ce,2.76-i*.24,18);
  b.rod([x,16,z],[x,16.58,z],2.08,0x33394c,2.81,20);
  b.rod([x,16.58,z],[x,19,z],1.43,0xffdc87,1.43,12);
  for(let j=0;j<12;j++){
    const a=j*tau/12,u=Math.cos(a),v=Math.sin(a);
    for(const r of [1.46,2.66]) b.rod([x+r*u,16.5,z+r*v],[x+r*u,r<2?19:17.45,z+r*v],.071,0x262d40);
  }
  b.ring(x,17.42,z,2.72,.14,0x262d40,tau/4);
  b.rod([x,19,z],[x,21.2,z],2.25,0xa43829,.16,16);
  for(const s of sides){
    const u=s*43,v=s*18;
    b.rod([u,0,v],[u,12,v],.15,0x5d4935);
    b.tri([u,12,v],[u,2,v],[u+6,2,v+3],0xfff0cc);
    b.tri([u,10,v],[u-5,2,v-2],[u,2,v],0xe85c3d);
    b.ball(u,0,v,2,0x513627,.8,10,3);
  }
}

export function voxel(b) {
  b.part([0,0,0],p=>{
    for(const s of sides) for(let j=0;j<2;j++) for(let i=-65;i<65;i++) {
      const z=s*(60+j*8+Math.round(5*Math.sin(i*.12)));
      const y=12+j*4+Math.round(4*Math.sin(i*.13+j)+2*Math.cos(i*.32));
      const h=12+Math.round(8*p.rand());
      p.quad([i,y,z],[i+1,y,z],[i+1,y+h,z],[i,y+h,z],j?0x7270fd:0x42ebbf,.34+p.rand()*.18,0);
      if(p.rand()<.28) p.box(i,20+p.rand()*21,z,.28,.28,.28,0xbbfffb,true);
    }
  },(m,t)=>m.position.y=.65*Math.sin(t*.23),true);
}

export function alien(b) {
  b.ball(-24,27,-59,13,0x9775d3,1,44);
  b.ring(-24,27,-59,22,4,0x84f8ff,1.32,88);
  b.ring(-24,27,-59,24,.55,0xd3b5ff,1.32,88);
  b.ball(-7,33,-59,2.66,0xffc7ba,1,16);
  for(const s of sides) for(const j of sides) {
    b.part([s*12,9,j*12],p=>{
      p.ball(0,0,0,1.54,[0x57efdf,0x95affe],.52,18);
      p.ring(0,-.28,0,1.65,.23,0xaffeec,tau/4);
      for(let i=0;i<9;i++){
        const at=k=>[Math.cos(tau*i/9)*1.1+.2*Math.sin(i+k),-.32-k*.42,Math.sin(tau*i/9)*1.1+.23*Math.cos(k+i)];
        for(let k=0;k<6;k++) p.rod(at(k),at(k+1),.047,0xeab6ff,.034,4);
      }
    },(m,t)=>{m.position.y=9+j+Math.sin(t*.6+s+j);m.rotation.y=t*.24;});
  }
}
