// Set dressing in world metres. One vertex-coloured batch per static set or
// independently moving assembly. All tints are linear and share the arena fog.
import * as THREE from 'three';
import { lcg } from './ViewKit.js';

export const tau = 2 * Math.PI;
export const sides = [-1, 1];
const surface = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
const luminous = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false,
  transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
const vec = a => new THREE.Vector3(...a);
const up = new THREE.Vector3(0, 1, 0);
const key = new THREE.Vector3(-0.45, 0.79, 0.41).normalize();

export class SetPiece {
  constructor(seed = 147) {
    this.positions = [];
    this.colors = [];
    this.rand = lcg(seed);
    this.tints = new Map();
    this.animations = [];
    this.parts = [];
  }
  color(c) {
    if (!this.tints.has(c)) this.tints.set(c, new THREE.Color(c));
    return this.tints.get(c);
  }
  tri(a,b,c,tint,ka=1,kb=ka,kc=ka) {
    const { r,g,b:blue } = this.color(tint);
    this.positions.push(...a,...b,...c);
    this.colors.push(r*ka,g*ka,blue*ka,r*kb,g*kb,blue*kb,r*kc,g*kc,blue*kc);
  }
  quad(a,b,c,d,tint,k=1,l=k) {
    this.tri(a,b,c,tint,k,k,l);
    this.tri(a,c,d,tint,k,l,l);
  }
  // Loft a tube or tapered beam around any axis, with a square-section option.
  rod(a,b,r,c,top=r,n=7,lit=false) {
    const axis = vec(b).sub(vec(a)).normalize();
    const u = new THREE.Vector3().crossVectors(axis, Math.abs(axis.y)>.99 ? new THREE.Vector3(1,0,0) : up).normalize();
    const v = new THREE.Vector3().crossVectors(axis,u);
    const dir = new THREE.Vector3();
    let lo,hi;
    for(let i=0;i<=n;i++) {
      const t = i*tau/n;
      dir.copy(u).multiplyScalar(Math.cos(t)).addScaledVector(v,Math.sin(t));
      const p=vec(a).addScaledVector(dir,r).toArray(), q=vec(b).addScaledVector(dir,top).toArray();
      if(i) {
        const k = lit ? 1 : .65+.33*key.dot(dir);
        if (r) this.tri(lo,p,q,c,k*.88,k*.88,k);
        if (top) this.tri(lo,q,hi,c,k*.88,k,k);
        if(r) this.tri(a,p,lo,c,lit?1:.48);
        if(top) this.tri(b,hi,q,c,lit?1:.96);
      }
      lo=p; hi=q;
    }
  }
  box(x,y,z,w,h,d,c,lit=false) {
    const x0=x-w/2,x1=x+w/2,y0=y-h/2,y1=y+h/2,z0=z-d/2,z1=z+d/2;
    const a=[x0,y0,z0], b=[x1,y0,z0], f=[x1,y0,z1], e=[x0,y0,z1];
    const A=[x0,y1,z0], B=[x1,y1,z0], F=[x1,y1,z1], E=[x0,y1,z1];
    this.quad(A,B,F,E,c);
    this.quad(a,b,f,e,c,lit?1:.43);
    for(const [p,q,s,t,k] of [[a,b,B,A,.77],[b,f,F,B,.59],[f,e,E,F,.83],[e,a,A,E,.7]])
      this.quad(p,q,s,t,c,lit?1:k*.76,lit?1:k);
  }
  ball(x,y,z,r,c,sy=1,n=10,sx=1) {
    const p=(a,t)=>[x+sx*r*Math.cos(t)*Math.cos(a),y+sy*r*Math.sin(t),z+r*Math.cos(t)*Math.sin(a)];
    for(let i=0;i<n;i++) for(let j=0;j<6;j++) {
      const a=i*tau/n,b=(i+1)*tau/n,t=(j-3)*tau/12,h=t+tau/12;
      const k=.66+.22*Math.sin(t)+.15*Math.sin(a-.55)*Math.cos(t);
      const tint = Array.isArray(c) ? c[i % c.length] : c;
      if (j > 0) this.tri(p(a,t),p(b,t),p(b,h),tint,k,k,k+.1);
      if (j < 5) this.tri(p(a,t),p(b,h),p(a,h),tint,k,k+.1,k+.1);
    }
  }
  // Ellipses in XY, with inclination rotating the vertical axis toward Z.
  ring(x,y,z,r,w,c,tilt=0,n=48,start=0,end=tau) {
    const p=(a,d)=>[x+d*Math.cos(a),y+d*Math.sin(a)*Math.cos(tilt),z+d*Math.sin(a)*Math.sin(tilt)];
    for(let i=0;i<n;i++) {
      const a=start+(end-start)*i/n,b=start+(end-start)*(i+1)/n;
      this.quad(p(a,r-w),p(b,r-w),p(b,r),p(a,r),c,.8,1);
    }
  }
  star(x,y,z,r,c,n=5) {
    const p=i=>[x+Math.sin(i*Math.PI/n)*r*(i % 2 ? .43 : 1),y+Math.cos(i*Math.PI/n)*r*(i % 2 ? .43 : 1),z];
    for(let i=0;i<2*n;i++) this.tri([x,y,z+.04*r],p(i),p(i+1),c,1,i % 2 ? .65 : 1,.94);
  }
  string(a,b,sag,n,fn) {
    let prev=a;
    for(let i=1;i<=n;i++){
      const t=i/n, p=a.map((v,k)=>v+(b[k]-v)*t);
      p[1]-=4*t*(1-t)*sag;
      this.rod(prev,p,.017,0x443738,.017,4);
      if(i<n) fn(...p,i);
      prev=p;
    }
  }
  part(origin,draw,move,glow=false) {
    const child=new SetPiece();
    draw(child);
    const mesh=child.mesh(glow);
    mesh.position.set(...origin);
    this.parts.push(mesh);
    if(move) this.animations.push(t=>move(mesh,t));
  }
  mesh(glow=false) {
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.positions,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3));
    const mesh=new THREE.Mesh(g,glow?luminous:surface);
    mesh.name='landmark';
    return mesh;
  }
  addTo(group) {
    if(this.positions.length) group.add(this.mesh());
    for(const m of this.parts) group.add(m);
    const update=group.userData.update, animations=this.animations;
    if(animations.length) group.userData.update=function(dt,t,...args){
      update?.call(this,dt,t,...args);
      for(const move of animations) move(t);
    };
  }
}
