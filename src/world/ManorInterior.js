import * as THREE from 'three';
import { canvasTexture } from './ViewKit.js';
import { turn } from './MapKit.js';

// One tile per timber bay. The upper damask is tinted separately by room.
export function manorFabrics() {
  const motif=(g,x,y,r,n,ink)=>{
    g.save(); g.translate(x,y); g.fillStyle=ink;
    for(let i=0;i<n;i++){
      g.rotate(2*Math.PI/n);
      g.beginPath(); g.moveTo(0,0);
      g.bezierCurveTo(-r*.31,-r*.55,-r*.15,-r*.61,0,-r);
      g.bezierCurveTo(r*.15,-r*.61,r*.31,-r*.55,0,0);
      g.fill();
    }
    g.restore();
  };
  const damask=canvasTexture(256,512,(g,w,h)=>{
    g.fillStyle='#526560'; g.fillRect(0,0,w,h);
    for(let j=0;j<=8;j++) for(let i=0;i<=2;i++){
      const x=i*128+(j%2)*64, y=j*64;
      motif(g,x,y,45,4,'#75877b');
      motif(g,x,y,18,8,'#a3966e');
      g.strokeStyle='#879081';g.lineWidth=1.6;
      for(const s of [-1,1]){
        g.beginPath();g.moveTo(x,y-64);
        g.bezierCurveTo(x,y-38,x+64*s,y-35,x+64*s,y);g.stroke();
        g.beginPath();g.moveTo(x,y+64);
        g.bezierCurveTo(x,y+38,x+64*s,y+35,x+64*s,y);g.stroke();
      }
    }
    for(let x=0;x<w;x+=3){g.fillStyle='#20180917';g.fillRect(x,0,1,h);}
  });
  const runner=canvasTexture(512,512,(g,w,h)=>{
    g.fillStyle='#912736';g.fillRect(0,0,w,h);
    for(let i=0;i<=4;i++)for(let j=0;j<=4;j++){
      const x=i*128,y=j*128;
      motif(g,x,y,57,8,'#bd5945');motif(g,x,y,30,8,'#602033');
      motif(g,x+64,y+64,27,6,'#cb8c59');
    }
    for(const [r,c] of [[169,'#e1aa62'],[163,'#283e43'],[131,'#c2854e'],[126,'#7c2630'],[83,'#d9b880'],[78,'#213439']]){
      g.beginPath();
      for(let j=0;j<32;j++){
        const a=j*Math.PI/16,d=r*(j%2?.81:1);
        g.lineTo(256+Math.cos(a)*d,256+Math.sin(a)*d);
      }
      g.fillStyle=c;g.fill();
    }
    motif(g,256,256,110,12,'#eac48b');motif(g,256,256,47,12,'#943634');
    for(let i=0;i<4;i++){
      g.fillStyle='#372935';g.fillRect(0,0,w,40);
      for(const y of [5,35,43]){g.fillStyle='#d5a261';g.fillRect(0,y,w,2);}
      for(let j=0;j<16;j++)motif(g,j*32,20,13,6,'#deb67a');
      g.translate(w,0);g.rotate(Math.PI/2);
    }
    for(let y=0;y<h;y+=2){g.fillStyle='#10071528';g.fillRect(0,y,w,1);}
  });
  return {damask,runner};
}

export function furnishManor(K,{paint,lamp,pic,P}) {
  const walnut=0xb98559, brass=0xe0b065, linen=0xffe6be;
  const block=(key,x,y,z,w,h,d,c)=>K.box([x-w/2,y-h/2,z-d/2],[x+w/2,y+h/2,z+d/2],key,c,{solid:false,uv:1.55});
  const round=(key,x,y,z,r,h,c,top=r,n=12)=>paint(K,key,new THREE.CylinderGeometry(top,r,h,n).translate(x,y,z),c);
  const ball=(key,x,y,z,w,h,d,c)=>paint(K,key,new THREE.SphereGeometry(1,12,8).scale(w,h,d).translate(x,y,z),c);
  const trim=(x,z,nx,nz,len,floor=0,h=4.05,tint=0xffffff)=>{
    const at=(key,y,height,depth,width,c,offset=0)=>{
      block(key,x+nz*offset+nx*depth*.49,floor+y,z-nx*offset+nz*depth*.49,
        nx?depth:width,height,nx?width:depth,c);
    };
    const n=Math.max(1,Math.round(len/1.35));
    const fabric=new THREE.PlaneGeometry(len,h-1.08,n*3,6);
    const uv=fabric.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setX(i,uv.getX(i)*n);
    turn(fabric,nx,nz).translate(x+nx*.009,floor+(h+1.08)/2,z+nz*.009);
    paint(K,'damask',fabric,tint);
    at('wood',.56,1.12,.032,len,walnut);
    at('wood',.105,.21,.08,len,0x89654e);
    at('wood',1.09,.125,.095,len,walnut);
    at('gold',1.148,.023,.099,len,brass);
    at('wood',h-.11,.22,.11,len,walnut);
    at('gold',h-.21,.03,.13,len,brass);
    for(let i=0;i<=n;i++)at('wood',.604,.87,.061,.084,0xd1a87b,(len-.085)*(i/n-.5));
  };
  // Only unbroken wall runs, omitting every doorway and moving panel.
  trim(-7,6.6,1,0,5.6);
  trim(7,4.6,-1,0,9.2);
  trim(-4.7,12,0,-1,4.6);
  trim(4.7,12,0,-1,4.6);
  trim(-7.6,6.6,-1,0,5.6,0,4.05,0xffbaa7);
  trim(7.6,4.6,1,0,9.2,0,4.05,0xb7d8ff);
  trim(11.8,12,0,-1,8.4,0,4.05,0xb7d8ff);
  trim(-16,6,1,0,12,4.3,4.05);
  trim(16,6,-1,0,12,4.3,4.05);
  for(const s of [-1,1]){
    trim(8.9*s,12,0,-1,14.2,4.3,4.05,0xd7d8ff);
    // Coffered ceilings on both wings, flush above the doors.
    for(let i=0;i<4;i++)block('wood',11.8*s,3.98,1.5+3*i,8.38,.14,.155,walnut);
    for(const x of [9.6,13.95])block('wood',x*s,3.998,6,.12,.104,12,walnut);
  }
  for(const x of [-4.3,4.3])pic(K,x,2.38,11.92,1.44,1.89,0,-1,x>0?3:6);
  for(const x of [-6.4,6.4])pic(K,x,6.34,11.92,1.65,2.15,0,-1,x>0?2:5);
  // Warm wall lanterns, light baked once with the architecture.
  function sconce(x,y,z,nx,nz) {
    block('gold',x+nx*.08,y,z+nz*.08,nx?.09:.18,.55,nx?.18:.09,brass);
    block('gold',x+nx*.21,y-.18,z+nz*.21,nx?.39:.05,.046,nx?.05:.39,brass);
    x+=nx*.38; z+=nz*.38;
    round('gold',x,y-.12,z,.108,.13,brass,.05);
    round('fire',x,y+.09,z,.145,.32,0xffd998,.092,10);
    for(const dy of [-.075,.25])round('gold',x,y+dy,z,dy<0?.153:.10,.029,brass);
    lamp(K,x+nx*.12,y+.06,z+nz*.12,0xffbd76,4.8,4.45);
  }
  for(const [x,z] of [[-7,1.85],[-7,8.84],[7,8.65],[-7.6,4.16],[7.6,8.52],[-7.6,8.88]]){
    sconce(x,2.24,z,Math.sign(x)*(Math.abs(x)>7?1:-1),0);
  }
  for(const x of [-3.35,3.35,-12,12])sconce(x,6.54,12,0,-1);
  // Long rugs with a woven border and a single centred medallion per repeat.
  function rug(x,y,z,w,d,repeats){
    const g=new THREE.PlaneGeometry(w,d,8,Math.ceil(d*1.6));
    const uv=g.attributes.uv;
    for(let i=0;i<uv.count;i++){
      if(w>d)uv.setXY(i,uv.getY(i),uv.getX(i)*repeats);
      else uv.setY(i,uv.getY(i)*repeats);
    }
    paint(K,'runner',g.rotateX(-Math.PI/2).translate(x,y,z),0xcfbfae);
  }
  if(K.s===1)rug(0,.082,0,5.35,16.7,3);
  rug(-13.65,.083,9.02,3.69,4.88,1);
  rug(0,4.38,10.26,9.92,2.52,4);
  // Reading desk with a green glass shade, book stack and open folio.
  const x=-12.16,z=7.65;
  round('gold',x,.809,z,.145,.055,brass,.11);
  round('gold',x,1.012,z,.021,.39,brass);
  ball('cloth',x,1.235,z,.216,.104,.128,0x198453);
  ball('fire',x,1.188,z,.19,.05,.11,0xffe4ae);
  lamp(K,x,1.08,z,0xffdd9b,1.8,2.35);
  for(let i=0;i<3;i++){
    block('books',-10.96,.821+i*.083,7.77,.41,.08,.28,[0x872933,0x384e67,0x35654d][i]);
    block('cloth',-10.96,.821+i*.083,7.909,.38,.049,.008,linen);
  }
  for(const s of [-1,1]){
    const page=new THREE.BoxGeometry(.24,.032,.31).rotateZ(s*.13).translate(-11.64+s*.12,.818,8.13);
    paint(K,'cloth',page,linen);
    for(let j=0;j<6;j++)block('books',-11.64+s*.125,.837,8.05+.03*j,.15,.002,.006,0x755541);
  }
  // Dining service, linen and stemware.
  block('cloth',11.7,.85,5.55,5.43,.018,1.08,0x8e2536);
  for(const s of [-1,1]) {
    block('cloth',11.7,.864,5.55+s*.46,5.43,.008,.027,brass);
    for(let i=0;i<4;i++){
      const a=9.95+i*1.3,b=5.55+s*1.07;
      round('cloth',a,.866,b,.17,.045,linen,.205,20);
      round('gold',a,.892,b,.192,.009,brass,.192,20);
      round('cloth',a,.897,b,.174,.009,linen,.174,20);
      round('gold',a+.31,.917,b-s*.22,.016,.15,brass);
      round('gold',a+.31,1.038,b-s*.22,.045,.112,brass,.081);
      for(const dx of [-.265,.265])block('iron',a+dx,.855,b,.026,.014,.29,0xcacdd2);
    }
  }
  // Kitchen tiles, copper canisters and pantry jars.
  for(let i=0;i<6;i++){
    const b=3.1+i*.46,h=.19+.05*(i%3);
    round('books',-15.67,.98+h/2,b,.118,h,i%2?0xa64f27:0xd9c298);
    round('gold',-15.67,.99+h,b,.127,.039,brass,.11);
    round('wood',-15.67,1.03+h,b,.029,.052,walnut);
  }
  for(const [a,b] of [[-9.43,2.71],[11.68,5.53]]){
    const y=3.02;
    round('gold',a,3.67,b,.018,.76,brass);
    round('gold',a,y+.25,b,.39,.33,brass,.095,16);
    round('fire',a,y+.065,b,.35,.052,0xffdfac,.36,16);
    ball('fire',a,y+.035,b,.105,.116,.105,0xffebc6);
    lamp(K,a,y-.18,b,0xffcd8d,6.3,5);
  }
}
