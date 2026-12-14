import { sides, tau } from './SetPiece.js';

export function yard(b, arena) {
  // A working container terminal on the far side of the warehouses.
  const paint=0xe47436, iron=0x474050, pale=0xffdb9c;
  for(const s of sides) {
    const z=34*s,x=s*6;
    for(const d of sides) {
      const px=x+d*14;
      for(const f of sides) {
        b.rod([px+2*d,0,z+f*4],[px,16,z+f*1.6],.78,paint,.54,6);
        b.box(px,16,z+f*1.6,1.9,1,1.2,iron);
      }
      b.rod([px,16,z],[px-5*d,21,z],.22,pale);
      b.rod([px,16,z],[px+5*d,21,z],.22,pale);
      b.box(px,21.6,z,.3,.45,.3,0xff4630,true);
    }
    for(const f of sides) {
      const p=z+1.6*f;
      for(const y of [16.4,19.1]) b.box(x,y,p,44,.55,.63,paint);
      for(let j=0;j<20;j++) {
        const a=x-22+j*2.2;
        b.rod([a,j%2?19:16.5,p],[a+2.2,j%2?16.5:19,p],.13,paint,.13,4);
      }
    }
    b.box(x-9,15.2,z,4,2.1,3.8,pale);
    for(let i=0;i<4;i++) b.box(x-10.45+i*.96,15.5,z-s*1.92,.8,1,.08,0x414451);
    const hook=x+4*s;
    b.box(hook,16,z,6,1,3.7,iron);
    const bottom=s>0?8.6:10;
    for(const d of sides) for(const f of sides)
      b.rod([hook+2*d,16,z+f],[hook+4*d,bottom+2.8,z+f],.048,iron);
    b.box(hook,bottom+2.7,z,9,.35,2.9,0xffb12c);
    b.box(hook,bottom+1.25,z,8.8,2.5,2.6,0x2a6673);
    for(let j=-10;j<=10;j++) b.box(hook+j*.41,bottom+1.25,z,.13,2.28,2.74,0x417c84);
  }
  // Slim corner castings and seam rails track the actual cover bounds.
  for(const s of arena.shapes ?? []) {
    if(!s.sx || s.sy<2 || s.sx<.8 || s.sz<.8) continue;
    for(const d of sides) for(const f of sides) {
      const x=s.x+d*(s.sx*.5-.065),z=s.z+f*(s.sz*.5-.065);
      b.box(x,s.sy*.5,z,.158,s.sy,.158,0x414551);
      for(const y of [.13,s.sy-.13]) b.box(x,y,z,.2,.2,.2,0x989390);
    }
  }
}

export function drain(b) {
  for(const s of sides) {
    const z=1.36*s;
    for(const [j,col] of [0x268e90,0xcc6c32].entries()) {
      const y=5.56+j*.39, p=z+s*j*.5;
      b.rod([-11,y,p],[11,y,p],.18,col,.18,12);
      for(let i=-10;i<=10;i+=2){
        b.rod([i-.07,y,p],[i+.07,y,p],.236,0x515e62,.236,12);
        b.rod([i-.024,y,p],[i+.024,y,p],.24,0xb8a572,.24,12);
        if(i%4===0)b.box(i,(y+6.4)/2,p,.08,6.4-y,.07,0x36393d);
      }
    }
    for(const x of [-6,0,6]){
      const p=3*s;
      for(const y of [.31,3.8,5.75]) b.box(x,y,p,2.08,.14,2.08,0x354244);
      for(const d of sides) b.box(x,3.63,p+d*1.018,1.47,.05,.04,0x9ff5e8,true);
    }
    for(const dx of sides) {
      const x=23.5*s+dx*1.58;
      b.rod([x,3.89,-17],[x,3.89,17],.19,0x407579,.19,10);
      for(let z=-16;z<=16;z+=4) b.rod([x,3.89,z-.08],[x,3.89,z+.08],.23,0x35434d);
    }
  }
}

export function market(b) {
  const pink=0xff548d, aqua=0x4bfada;
  for(const s of sides) {
    const z=4.83*s;
    // Neon ramen bowl, raised above the existing market sign.
    const tube=(x,y,X,Y,r,col)=>b.rod([x,y,z],[X,Y,z],r,col,r,6,true);
    for(const d of sides) {
      b.box(d*1.18,5.93,z-.17*s,.11,1.7,.1,0x39263a);
      b.box(d*6.86,4.27,z+.36*s,4.42,.09,.08,aqua,true);
      for(let i=0;i<5;i++){
        const x=d*(5.2+.8*i);
        b.box(x,3.97,z+.36*s,.65,.36,.065,i%2?0xa2224c:0xdb3e59);
        b.star(x,3.98,z+.41*s,.13,0xffde90,4);
      }
    }
    b.ring(0,7.02,z-.14*s,2.23,.061,0xff4179,0,52,-.3,Math.PI+.3);
    tube(-1.65,7,1.65,7,.074,0xffcd6a);
    tube(-.72,5.94,.72,5.94,.064,aqua);
    for(const d of sides) {
      tube(1.59*d,7,1.3*d,6.49,.074,pink);
      tube(1.3*d,6.49,.62*d,6.08,.074,pink);
      tube(.54,7+d*.078,1.79,8.4+d*.17,.041,0xffdb91);
    }
    for(let j=0;j<3;j++)for(let i=0;i<8;i++){
      const x=t=>-.88+.46*j+.115*Math.sin(t*.83+j);
      tube(x(i),7.25+i*.145,x(i+1),7.25+(i+1)*.145,.04,aqua);
    }
    for(const x of [-9,-4.5,0,4.5,9]) {
      for(const y of [.33,2.92,3.42]) b.box(x,y,s*4.5,.46,.085,.46,0xd19340);
      b.box(x,3.23,s*4.5,.48,.07,.48,0xffaf63,true);
    }
  }
}

export function hangar(b) {
  // Two suspended maintenance tracks with cross-bracing and a striped hoist.
  for(const s of sides) {
    const z=s*7.3;
    for(const y of [10.25,11.86])b.box(0,y,z,59,.36,1.1,0xb66e23);
    for(let j=-14;j<=14;j++) {
      const x=j*2;
      b.rod([x-1,10.36,z],[x+1,11.8,z],.13,0x77809b,.13,4);
      if(j%3===0) {
        b.box(x,13.8,z,.41,4.4,.51,0x465269);
        b.box(x,10.02,z,1.5,.14,.67,0xb7e6ff,true);
      }
    }
    const x=8*s;
    b.box(x,9.78,z,4.8,1.25,2.2,0x363f55);
    for(let j=-4;j<=4;j++)b.rod([x+j*.48-.21,9.27,z-s*1.12],[x+j*.48+.21,10.21,z-s*1.12],.11,0xf5b733,.11,4,true);
    for(const d of sides){
      b.rod([x+d,9.2,z],[x+d,7,z],.053,0x718095);
      b.box(x+1.98*d,9.08,z,.27,.16,1.77,0xff583c,true);
      for(let j=0;j<17;j++){
        const p=2+j*.96;
        b.rod([d*2.14,.029,s*p],[d*2.56,.029,s*(p+.37)],.036,j%3?0x65cefa:0xffae42,.036,4,true);
      }
    }
    b.box(x,7,z,2.55,.29,.74,0xe19324);
  }
}

export function starship(b) {
  const cyan=0x80e8ff, amber=0xffb655;
  for(const s of sides) {
    for(const x of [-12,-6,6,12]){
      b.box(x,5.64,8.94*s,5.9,.45,.12,0x27253c);
      for(let j=0;j<9;j++)b.box(x-2.34+j*.58,5.65,8.85*s,.48,j === 0 ? .28 : .12,.05,[amber,0xff8b72,0xaa99ff,cyan][(j+4)%4],true);
      b.box(x,6.35,5*s,.22,.21,8,0xb9c9eb);
    }
    for(const x of [-1.745,1.745]) {
      for(const y of [.19,3.22]) b.box(x,y,12.3*s,.05,.075,5.8,cyan,true);
    }
  }
  for(const r of [2.4,3.32,4.56]) {
    b.ring(0,6.39,0,r,.12,0x222944,Math.PI/2,80);
    for(let i=0;i<12;i++) b.ring(0,6.37,0,r,.065,i%3?cyan:amber,Math.PI/2,6,i*tau/12,i*tau/12+.43);
  }
  b.part([0,4.73,0],p=>{
    for(let j=0;j<3;j++) {
      p.ring(0,0,0,2.52,.022,cyan,Math.PI/2,32,j*tau/3,j*tau/3+1.66);
      for(let i=0;i<11;i++){
        const a=j*tau/3+.12*i;
        p.box(2.44*Math.cos(a),0,2.44*Math.sin(a),.045,i % 4 ? .086 : .23,.045,i%4?cyan:amber,true);
      }
    }
  },(m,t)=>m.rotation.y=t*.21,true);
}
