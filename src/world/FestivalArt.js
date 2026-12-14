import { sides, tau } from './SetPiece.js';

const brass=0xeab360, linen=0xffecd0, steel=0x465269;

export function playroom(b) {
  b.rod([0,11,0],[0,30,0],.05,steel);
  b.part([0,11,0],p=>{
    p.ring(0,0,0,4,.21,0xf6be5f,tau/4);
    for(let i=0;i<8;i++){
      const a=i*tau/8,x=3.88*Math.cos(a),z=3.88*Math.sin(a),y=-2+.65*Math.sin(3*a);
      if(i%2===0) p.rod([x,0,z],[0,2,0],.036,steel);
      p.rod([x,0,z],[x,y,z],.025,steel);
      if(i%2) p.star(x,y,z,.81,0xffc745);
      else if(i===2){
        p.rod([x,y-.78,z],[x,y+.56,z],.5,linen,.48,12);
        p.rod([x,y+.56,z],[x,y+1.53,z],.51,0xef4839,0);
        p.ball(x,y,z+.45,.26,0x358acb,1,10);
        p.rod([x,y-.79,z],[x,y-1.6,z],.31,0xff9e36,.01);
        for(const s of sides) p.tri([x,y+.1,z],[x+s*.91,y-.96,z],[x,y-.68,z],0xf43e3b);
      } else {
        p.ball(x,y,z,.79,[0x40b8cd,0xff8061,0x967ceb][i/2%3],1,16);
        p.ring(x,y,z,1.31,.29,linen,1.22);
      }
    }
  },(m,t)=>m.rotation.y=t*.085);
}

export function museum(b) {
  for(const x of [-6.6,6.6]) for(const z of [-4.6,4.6]) {
    for(const y of [.24,.49,6.65,6.87]) b.rod([x,y,z],[x,y+.1,z],.59,brass,.58,16);
  }
  b.rod([0,7,0],[0,10,0],.037,brass);
  b.ball(0,7,0,.68,0xffbe55,1,24);
  b.part([0,7,0],p=>{
    for(let i=0;i<5;i++){
      const r=1.28+i*.74,t=1.35+.46*(i%2),a=i*2.35;
      const x=r*Math.cos(a),y=r*Math.sin(a)*Math.cos(t),z=r*Math.sin(a)*Math.sin(t);
      p.ring(0,0,0,r,.051,brass,t,72);
      p.ball(x,y,z,.18+i*.06,[0x90d3d9,0xf3bd93,0x3e95bc,0xc45c46,0xdfac75][i],1,14);
      if(i===4) p.ring(x,y,z,.77,.15,linen,.86);
    }
    p.ring(0,0,0,1.03,.044,brass,.22);
  },(m,t)=>m.rotation.y=t*.085);
}

export function stadium(b) {
  for(const s of sides) for(const j of sides) {
    const x=s*(j>0?21:13),z=j*38;
    b.part([x,22,z],p=>{
      const c=s===j?0xb83039:0x255795;
      p.ball(0,0,0,4,[c,linen],1.16,24);
      p.rod([0,-5,0],[0,-2.9,0],1.05,c,3,16);
      p.rod([0,-5.17,0],[0,-4.88,0],1.13,brass,1.13,16);
      p.box(0,-7.2,0,1.65,1.28,1.65,0xa96a37);
      for(const k of sides) for(const l of sides) p.rod([k,-5,l],[k*.77,-6.8,l*.77],.069,steel);
      p.string([0,-7.4,0],[6,-8,0],1.2,9,(a,y,d,i)=>p.tri([a-.3,y,d],[a+.3,y,d],[a,y-.87,d],i%2?c:linen));
    },(m,t)=>m.position.y=22+s*2+Math.sin(t*.38+j+s)*.86);
  }
}

export function frost(b) {
  for(const s of sides) for(const axis of [0,1]){
    const at=(u,y,v)=>axis?[v,y,u]:[u,y,v];
    b.string(at(-3.33,3.35,s*3.42),at(3.33,3.35,s*3.42),.59,22,(x,y,z,i)=>{
      b.ball(x,y,z,.135,i%3?0x285e4b:0xc53529,.94,6);
      if(i%2) b.ball(x,y-.19,z,.073,0xffdf8b,1.4,6);
      if(i%6===5) b.rod([x,y-.48,z],[x,y-.12,z],.16,brass,.064);
    });
  }
  for(const s of sides) b.star(0,6.79,s*.14,.66,0xffda73,8);
}

export function manor(b) {
  for(const s of sides) {
    const z=s*13.12;
    b.rod([0,9.5,z-s*.43],[0,9.5,z],1.76,0x293449,1.69,40);
    for(const r of [1.61,1.42,.51]) b.ring(0,9.5,z+s*.03,r,.065,brass);
    for(let i=0;i<12;i++){
      const a=i*tau/12;
      const pt=(r,t=0)=>[r*Math.sin(a+t),9.5+r*Math.cos(a+t),z+s*.05];
      b.quad(pt(.25),pt(.89,-.21),pt(1.35),pt(.89,.21),i%2?0x56b6cb:0xe69759,.5,1.3);
      b.rod(pt(1.43),pt(1.59),.041,linen);
    }
    for(const [x,y] of [[-.7,10.05],[.44,10.62]]) b.rod([0,9.5,z+s*.13],[x,y,z+s*.13],.073,brass,.032);
    for(const j of sides) {
      b.rod([0,13.55,s*12.98],[j*7.9,11.1,s*12.98],.093,brass);
      for(const x of [3.8,7.55,11.58,15.55]){
        b.box(x*j,4.27,s*12.75,.39,8.54,.35,steel);
        for(const y of [.32,4,8.22]) b.box(x*j,y,s*12.79,.64,.19,.53,0xb49164);
      }
    }
  }
}
