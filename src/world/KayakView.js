import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { channel } from './Kayak.js';

const V = (x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const along = V(1,0,0), up = V(0,1,0), across = V(0,0,1);
const {sin,cos,PI} = Math;
const navy=0x152635, rubber=0x15202a, shell=0xff9521, yellow=0xffdc47, skin=0xde9061;
const shirt=0x146e85, beard=0x853819, ivory=0xfff6dc;

// Bake the rigid pieces of each moving part into one vertex-coloured mesh.
function part(parent,material,build) {
  const pieces=[];
  function add(geo,color,x,y,z,rx=0,ry=0,rz=0) {
    geo.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z);
    if(geo.index) geo=geo.toNonIndexed();
    geo.deleteAttribute('uv');
    const rgb = new T.Color(color), attr = new T.BufferAttribute(new Float32Array(geo.attributes.position.count*3),3);
    for(let i=0;i<attr.count;i++) attr.setXYZ(i,rgb.r,rgb.g,rgb.b);
    geo.setAttribute('color',attr);
    pieces.push(geo);
  }
  build({
    add,
    egg:(c,x,y,z,w,h,d,...rot)=>add(new T.SphereGeometry(1,16,10).scale(w,h,d),c,x,y,z,...rot),
    box:(c,x,y,z,w,h,d,...rot)=>add(new T.BoxGeometry(w,h,d),c,x,y,z,...rot),
    rod:(c,a,b,r)=>{const axis=b.clone().sub(a);
      const geo=new T.CylinderGeometry(r,r,axis.length(),8);
      geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,axis.normalize()));
      add(geo,c,...a.clone().lerp(b,.5).toArray());}
  });
  const mesh=new T.Mesh(mergeGeometries(pieces),material);
  mesh.castShadow=true;
  parent.add(mesh);
  return mesh;
}

function boat({add,egg,rod,box}) {
  const rows=[[-2,.016,.155],[-1.58,.18,.065],[-.86,.315,.012],[0,.366,0],[.75,.327,.014],[1.55,.18,.075],[2.12,.01,.183]];
  const section=[[0,-.17],[.78,-.095],[1,.09],[.99,.124],[.88,.18],[0,.215],[-.88,.18],[-.99,.124],[-1,.09],[-.78,-.095]];
  const point=([x,w,h],j)=>[x,h+section[j][1],w*section[j][0]];
  for(let i=1;i<rows.length;i++) for(let j=0;j<section.length;j++){
    const k=(j+1)%section.length, a=rows[i-1], b=rows[i];
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute([
      ...point(a,j),...point(b,k),...point(a,k),...point(a,j),...point(b,j),...point(b,k)],3));
    g.computeVertexNormals();
    add(g,j===2||j===7?navy:j<2||j>7?ivory:j===3||j===6?shell:yellow,0,0,0);
  }
  egg(rubber,.06,.212,0,.595,.058,.298);
  egg(0x374855,.065,.247,0,.538,.035,.25);
  egg(navy,-.35,.32,0,.073,.135,.21);
  for(const s of [-1,1]){
    egg(navy,s*1.12,.257,0,.204,.031,.17);
    egg(0x47535b,s*1.12,.27,0,.16,.022,.13);
    for(const k of [-1,1]){
      rod(rubber,V(s*.66,.215,k*.24),V(s*.92,.232,-k*.216),.012);
      rod(rubber,V(s*1.35,.24,k*.149),V(s*1.61,.269,-k*.116),.011);
      box(ivory,s*.86,.128,k*.312,.231,.035,.024,0,k*s*.19);
    }
    rod(navy,V(s*1.77,.313,0),V(s*1.91,.355,0),.024);
  }
}

function paddler({egg,box,rod}) {
  egg(navy,.058,.038,0,.195,.133,.188);
  egg(shirt,0,.256,0,.16,.32,.205);
  egg(0xf05423,0,.29,0,.19,.26,.23);
  for(const s of [-1,1]){
    egg(shell,.065,.412,s*.142,.125,.158,.092);
    box(navy,.12,.294,s*.123,.065,.39,.042,0,0,.135);
    box(ivory,.161,.395,s*.123,.034,.071,.047);
    egg(navy,.135,.69,s*.066,.048,.045,.072);
    rod(navy,V(.14,.701,s*.09),V(-.037,.69,s*.144),.012);
    egg(skin,0,.65,s*.145,.03,.048,.024);
  }
  egg(navy,0,.222,0,.196,.057,.237);
  box(0xb9c9b8,.198,.223,0,.021,.049,.074);
  egg(skin,0,.55,0,.086,.14,.092);
  egg(skin,.014,.664,0,.155,.18,.147);
  egg(beard,.059,.569,0,.147,.122,.145);
  egg(skin,.174,.641,0,.047,.039,.037);
  egg(ivory,.197,.582,0,.011,.014,.056);
  egg(0xba391e,.003,.799,0,.163,.139,.161);
  egg(0xe94d28,.003,.759,0,.178,.068,.174);
  egg(yellow,-.04,.937,0,.057,.05,.058);
  box(0x295a95,.173,.765,0,.018,.063,.085);
  box(yellow,.184,.765,0,.006,.014,.085);
  box(yellow,.184,.765,.015,.006,.063,.014);
}

export function kayakView(root) {
  const mat = new T.MeshStandardMaterial({vertexColors:true,roughness:.55});
  const group = new T.Group();
  group.name='Midsommar • Kajak';
  root.add(group);
  const hull=part(group,mat,boat), body=part(group,mat,paddler);
  const paddle=part(group,mat,({rod,egg})=>{
    rod(rubber,V(0,0,-1),V(0,0,1),.019);
    for(const s of [-1,1]){
      egg(yellow,0,0,s*1.084,.108,.023,.264,0,0,s*.27);
      egg(0xe64c22,0,0,s*1.225,.087,.026,.13,0,0,s*.27);
      egg(navy,0,0,s*.74,.055,.055,.014);
    }
  });
  const arms = [-1,1].map(s=>({
    s, upper:part(group,mat,({egg})=>egg(shirt,0,0,0,.081,.63,.081)),
    lower:part(group,mat,({egg})=>egg(0x20556a,0,0,0,.066,.61,.066)),
    hand:part(group,mat,({egg})=>egg(skin,0,0,0,.069,.061,.055))
  }));
  const foam=new T.MeshBasicMaterial({color:0xd9f8ff,transparent:true,opacity:.63,depthWrite:false});
  const spray=new T.InstancedMesh(new T.SphereGeometry(1,6,4),foam,42);
  spray.frustumCulled=false;
  spray.renderOrder=4;
  group.add(spray);
  const dot=new T.Object3D(), shaft=V(), shoulder=V(), elbow=V(), direction=V(), bend=V();
  function link(mesh,a,b){
    mesh.position.lerpVectors(a,b,.5);
    direction.subVectors(b,a);
    mesh.scale.y=direction.length();
    mesh.quaternion.setFromUnitVectors(up,direction.normalize());
  }
  function bubble(x,y,z,w,h,d){
    dot.position.set(x,y,z); dot.scale.set(w,h,d); dot.updateMatrix();
    spray.setMatrixAt(spray.count++,dot.matrix);
  }
  return (t,k)=>{
    group.visible=!!k?.active;
    if(!group.visible) return;
    const x=k.xAt(t), age=t-k.start, fall=k.hitAt==null?0:Math.max(0,t-k.hitAt);
    group.position.set(x,.055,channel(x));
    group.rotation.y=-Math.atan((channel(x+.2)-channel(x-.2))/.4);
    const phase=(age-fall)*4.85, wave=.019*sin(2*age*4.85)+.013*sin(t*3);
    hull.position.y=wave;
    hull.rotation.x=.043*sin(age*4.85)+.21*sin(fall*11)*Math.exp(-fall*2.9);
    hull.rotation.z=.014*cos(t*3);
    const roll=Math.min(1,fall*1.95);
    body.visible=paddle.visible=fall<1.14;
    body.position.set(-.1-.48*fall,.258+wave+.26*sin(roll*PI)-1.44*fall*fall,roll*1.03);
    body.rotation.set(.078*cos(phase)+roll*1.87,.42*sin(phase),-.088+.05*sin(2*phase)+roll*.42);
    shaft.set(-.65*sin(phase),-.78*cos(phase),.77).normalize().applyAxisAngle(along,roll*1.87);
    paddle.position.set(.298-.41*fall,.697+wave-.051*cos(phase*2)+.32*sin(roll*PI)-1.58*fall*fall,roll*1.05);
    paddle.quaternion.setFromUnitVectors(across,shaft);
    for(const {s,hand,upper,lower} of arms){
      hand.visible=upper.visible=lower.visible=body.visible;
      if(!body.visible) continue;
      hand.position.copy(paddle.position).addScaledVector(shaft,.365*s);
      shoulder.set(0,.448,.19*s).applyQuaternion(body.quaternion).add(body.position);
      direction.subVectors(hand.position,shoulder);
      const reach=direction.length();
      direction.normalize();
      bend.set(-.65,-.65,s).applyQuaternion(body.quaternion);
      bend.addScaledVector(direction,-bend.dot(direction)).normalize();
      elbow.lerpVectors(shoulder,hand.position,.5).addScaledVector(bend,Math.sqrt(Math.max(0,.34**2-reach**2/4)));
      link(upper,shoulder,elbow); link(lower,elbow,hand.position);
    }
    spray.count=0;
    for(let i=0;i<13;i++) {
      const u=(i/13+age*.82)%1;
      for(const s of [-1,1]) bubble(.88-u*4,.021+.015*sin(16*u),s*(.28+u*.44),.17*(1-u),.012,.025);
    }
    if(fall<.11){
      const s=Math.sign(cos(phase));
      if(Math.abs(shaft.y)>.52) for(let j=0;j<10;j++){
        const u=(j/10+age*3)%1;
        bubble(.3+s*shaft.x- .55*u,.022+.12*sin(PI*u),s*(shaft.z+.28*u),.031,.026,.025);
      }
    } else if(fall<1.13) for(let j=0;j<16;j++){
      const u=(fall-.25-.013*j)*1.5;
      if(u>0&&u<1) bubble(-1.4*fall+cos(j*4)*u,2.7*u*(1-u),.91+sin(j*4)*u,.047,.113,.048);
    }
    spray.instanceMatrix.needsUpdate=true;
  };
}
