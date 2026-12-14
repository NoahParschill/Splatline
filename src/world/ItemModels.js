import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { themeFor } from './ItemThemes.js';

const cream=0xfff0cc, ink=0x172539, gold=0xffb93c, white=0xe6f4ff, red=0xe13830;
const pi=Math.PI;
const feathered=['owl','parrot','gull','raven','crane','bat','firefly','scarab','bee','orb','ray'];

// Static pieces share a vertex-coloured mesh. Only articulated parts get their own pivot.
export function itemModel(map,kind,teamColor) {
  const theme=themeFor(map), {base:b,accent:a}=theme;
  const root=new T.Group();
  root.name=map+'-'+kind;
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.48,metalness:.13});
  mat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * .23;');
  };
  let pieces=[];
  function geo(g,c,x,y,z,rx=0,ry=0,rz=0){
    g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z);
    if(g.index)g=g.toNonIndexed();
    g.deleteAttribute('uv');
    const attr=new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3), col=new T.Color(c);
    for(let i=0;i<attr.count;i++)attr.setXYZ(i,col.r,col.g,col.b);
    g.setAttribute('color',attr);pieces.push(g);
  }
  const box=(c,x,y,z,w,h,d,...rot)=>geo(new T.BoxGeometry(w,h,d),c,x,y,z,...rot);
  const egg=(c,x,y,z,w,h,d,...rot)=>geo(new T.SphereGeometry(1,14,9).scale(w,h,d),c,x,y,z,...rot);
  const tube=(c,x,y,z,r,h,top=r,...rot)=>geo(new T.CylinderGeometry(top,r,h,12),c,x,y,z,...rot);
  const hoop=(c,x,y,z,r,w,...rot)=>geo(new T.TorusGeometry(r,w,6,24),c,x,y,z,...rot);
  const gem=(c,x,y,z,r,h,rz=0)=>geo(new T.OctahedronGeometry(1).scale(r,h,r),c,x,y,z,0,0,rz);
  const both=fn=>{fn(-1);fn(1);};
  function flush(name='core'){
    if(!pieces.length)return;
    const mesh=new T.Mesh(mergeGeometries(pieces),mat);
    mesh.name=name;mesh.castShadow=false;root.add(mesh);pieces=[];
  }
  function wings(type){
    flush();
    both(s=>{
      if(type==='bat'||type==='ray'||type==='firefly'){
        const sh=new T.Shape();
        sh.moveTo(0,.08);sh.quadraticCurveTo(.26,.41,.68,.26);
        sh.lineTo(.79,.04);
        if(type==='bat'){
          sh.quadraticCurveTo(.56,.16,.53,-.14);sh.quadraticCurveTo(.38,.01,.3,-.24);
          sh.quadraticCurveTo(.16,-.1,0,-.27);
        }else sh.quadraticCurveTo(.34,-.53,0,-.18);
        sh.closePath();
        geo(new T.ExtrudeGeometry(sh,{depth:.027,bevelEnabled:false}).scale(s,1,s),type==='bat'?0x733957:a,0,0,0);
        for(let i=0;i<3;i++)egg(type==='bat'?ink:b,s*(.14+i*.12),.05-i*.031,.029,.018,.25-i*.026,.016,0,0,-s*(.65+i*.37));
      }else if(type==='bee'){
        box(cream,.34*s,.15,0,.53,.07,.27,0,0,s*.45);
      }else{
        const plumage=type==='raven'?0x25324d:type==='parrot'?0x1f87b5:type==='scarab'?a:type==='owl'&&map==='forest'?0xb89165:cream;
        for(let i=0;i<6;i++)egg(i===5?b:plumage,s*(.22+i*.093),.12+i*.015,-.09+i*.021,
          .105,.052,.36-i*.024,0,-s*.44,s*.16);
        egg(type==='scarab'?gold:plumage,s*.361,.14,.148,.36,.069,.096,0,0,s*.23);
      }
      flush(s<0?'wingL':'wingR');
    });
  }
  function lantern(x,y,z,k){
    egg(red,x,y,z,k*.83,k,k*.83);
    for(let i=-2;i<=2;i++)hoop(i===0?gold:b,x,y+i*k*.32,z,k*.83*Math.sqrt(1-(i*.32)**2),k*.037,pi/2);
    both(s=>tube(gold,x,y+s*.92*k,z,.43*k,.135*k));
    tube(gold,x,y-1.25*k,z,.12*k,.52*k,.04*k);
  }
  function pack(){
    const type=theme.flight;
    if(['bat','firefly','scarab'].includes(type)){
      egg(b,0,0,0,.144,.252,.117);
      gem(a,0,0,.12,.08,.173);
      wings(type);return;
    }
    box(b,0,0,0,.33,.41,.16);
    both(s=>box(ink,s*.116,0,.084,.034,.42,.04));
    if(type==='eva'||type==='pods'){
      box(white,0,0,.079,.35,.418,.15);
      box(ink,0,.056,.158,.24,.14,.022);
      for(let j=0;j<4;j++)box(j===0?red:a,-.078+j*.051,.06,.179,.032,.069,.012);
      for(let j=0;j<3;j++)box(b,0,-.067-j*.032,.158,.188,.014,.025);
      both(s=>{
        tube(white,.207*s,0,.043,.069,.369);
        egg(white,.207*s,.18,.043,.068,.07,.068);
        for(const y of [-.149,.139])tube(type==='eva'?red:a,.207*s,y,.043,.071,.04);
        tube(ink,.207*s,-.21,.043,.082,.084,.054);
        tube(a,.207*s,-.256,.043,.068,.014);
        box(b,.233*s,.168,.104,.101,.099,.156);
        tube(a,.233*s,.167,.187,.028,.022,.028,pi/2);
      });
    }else if(type==='balloons'){
      both(s=>box(cream,.102*s,.26,0,.012,.67,.012,0,0,-s*.33));
      for(const s of [-1,0,1])egg([a,gold,0x529afe][s+1],s*.233,.51+(s===0?.178:0),.02,.163,.216,.164);
    }else if(type==='lantern'){
      both(s=>lantern(.205*s,.035,.057,.233));
      box(gold,0,.289,.05,.6,.035,.035);
    }else if(type==='mill'){
      box(cream,0,0,.14,.23,.27,.12);
      flush();
      for(let i=0;i<4;i++){
        const angle=i*pi/2+.5;
        const blade=(c,d,w,h,z)=>box(c,Math.cos(angle)*d,Math.sin(angle)*d,z,w,h,.025,0,0,angle);
        blade(b,.313,.62,.129,.222);blade(a,.41,.068,.134,.238);
        blade(a,.34,.559,.034,.238);
      }
      egg(gold,0,0,.24,.071,.071,.06);flush('spin');
    }else if(type==='sail'){
      tube(0x71442d,0,.185,.126,.024,.91);
      box(gold,0,.506,.128,.86,.032,.031);
      for(let i=0;i<7;i++)box(i%2?red:cream,(i-3)*.107,.249,.19,.108,.48,.039);
      gem(gold,0,.66,.126,.05,.091);
    }else if(type==='fan'){
      both(s=>{for(let i=0;i<8;i++){
        const r=.2+i*.253;
        const blade=(c,d,w,h)=>box(c,s*Math.sin(r)*d,Math.cos(r)*d,.021+i*.011,w,h,.021,0,0,-s*r);
        blade(i%2?a:0xf39a42,.38,.158,.438);blade(b,.27,.018,.623);
      }});
    }else both(s=>{
      if(type==='blocks'){
        for(let i=0;i<4;i++)box(i%2?a:0x55af91,s*(.203+i*.102),.07*i,0,.117,.49-.07*i,.123);
      }else if(type==='crystals'){
        for(let i=0;i<3;i++)gem(i%2?b:a,s*(.19+i*.116),.164,.036,.109,.398-i*.041,-s*(.27+i*.32));
      }else if(type==='skis'){
        box(white,s*.233,0,.121,.121,1.04,.061,0,0,-s*.34);
        egg(red,s*.403,.48,.14,.063,.109,.052,0,0,-s*.34);
        box(b,s*.23,0,.17,.13,.15,.09);
      }else{
        tube(a,.174*s,.023,.078,.099,.407);
        egg(a,.174*s,.21,.078,.098,.1,.098);
        for(const y of [-.138,.148])tube(ink,.174*s,y,.078,.104,.042);
        tube(cream,.174*s,-.204,.078,.074,.081,.05);
        if(type==='pump')hoop(a,.174*s,.05,.085,.141,.029,0,pi/2);
      }
    });
  }
  function craft(type){
    const c=teamColor??a;
    if(type==='satellite'){
      box(white,0,0,0,.37,.31,.52);
      tube(gold,0,0,.27,.153,.144,.24,pi/2);
      both(s=>{
        box(ink,s*.61,0,0,.82,.055,.52);
        for(let i=0;i<4;i++)for(let j=0;j<3;j++)
          box(0x31589a,s*(.315+.197*i),0,(j-1)*.172,.18,.072,.156);
      });
    }else if(['plane','shuttle','swift','probe','sub'].includes(type)){
      egg(type==='probe'?white:b,0,0,0,.18,.17,.644);
      both(s=>{
        box(type==='plane'?a:cream,s*.341,0,-.06,.546,.069,.275,0,s*.33);
        box(c,s*.594,0,-.15,.064,.09,.242);
        tube(b,s*.23,.041,-.218,.072,.52,.094,pi/2);
        egg(a,s*.23,.041,-.48,.06,.058,.031);
      });
      if(type==='probe')hoop(a,0,0,-.16,.33,.036);
      else box(a,0,.146,-.414,.056,.31,.238,-.35);
      egg(c,0,.05,.384,.162,.126,.211);
    }else if(type==='blimp'){
      egg(a,0,.092,0,.35,.33,.657);box(b,0,-.24,0,.22,.205,.41);
      both(s=>hoop(cream,0,.092,s*.25,.321,.019));
      box(c,0,.19,-.56,.078,.396,.211);
    }else if(type==='kite'){
      geo(new T.OctahedronGeometry(.54).scale(1,.17,1.3),red,0,0,0);
      box(gold,0,0,0,1.1,.035,.025);
      both(s=>box(c,s*.192,0,-.65,.046,.026,.81,0,-s*.18));
    }else if(type==='horse'){
      egg(red,0,0,0,.153,.195,.33);
      egg(red,0,.25,.196,.134,.248,.127,-.19);
      egg(red,0,.362,.312,.107,.116,.193);
      both(s=>{
        box(ink,s*.096,.485,.205,.041,.117,.064);
        egg(ink,s*.115,.392,.271,.022,.026,.028);
        for(const z of [-.195,.194])box(red,s*.081,-.196,z,.097,.288,.098);
        egg(0x377bba,s*.14,.065,0,.032,.122,.151);
        egg(gold,s*.17,.065,0,.019,.053,.063);
      });
    }else if(type==='lantern')lantern(0,0,0,.341);
    else if(type==='snow'){
      egg(white,0,0,0,.282,.28,.29);
      egg(red,0,.21,0,.257,.16,.255);egg(cream,0,.39,0,.076,.078,.076);
      tube(a,0,0,.331,.056,.21,.002,pi/2);
    }else if(type==='bot'||type==='cube'){
      box(type==='bot'?cream:a,0,0,0,.52,.46,.467);
      box(ink,0,.05,.241,.414,.156,.047);
      both(s=>box(c,.1*s,.053,.27,.068,.082,.025));
      if(type==='bot')both(s=>tube(b,.311*s,0,0,.097,.38));
    }else if(type==='jelly'){
      egg(a,0,.1,0,.327,.218,.323);
      for(let i=-2;i<=2;i++)gem(b,i*.118,-.134,0,.045,.223);
    }else if(type==='koi'){
      egg(cream,0,0,0,.142,.165,.437);
      egg(red,0,.067,.102,.14,.126,.169);
      both(s=>egg(a,s*.091,0,-.448,.062,.047,.165,0,-s*.55));
    }else if(type==='relic'){
      gem(gold,0,0,0,.261,.4);hoop(a,0,0,0,.364,.038);
    }else{
      const body=type==='raven'||type==='bat'?0x252439:type==='owl'?(map==='frost'?white:map==='forest'?0x9b6946:0xd9a349):type==='gull'||type==='crane'?cream:type==='orb'||type==='bee'?gold:a;
      if(type==='bee') {
        box(gold,0,0,0,.47,.38,.586);
        for(const z of [-.174,.074])box(ink,0,0,z,.477,.385,.074);
      }else{
        egg(body,0,0,0,.195,.188,.326);
        egg(body,0,.081,.198,.188,.172,.177);
        if(type==='bat'||type==='owl')both(s=>tube(body,s*.117,.237,.18,.078,.16,.003));
        if(['raven','owl','crane','gull','parrot'].includes(type))tube(gold,0,.04,.392,.065,.183,.002,pi/2);
      }
      if(feathered.includes(type))wings(type);
    }
    if(!['plane','satellite','sub','probe','shuttle','swift','blimp','kite','horse','relic','cube','bot','lantern','orb'].includes(type))
      both(s=>egg(type==='raven'||type==='bat'?gold:ink,s*.086,.092,.349,.029,.041,.026));
    if(type==='gull' && map==='cove'){
      box(ink,0,.26,.18,.39,.052,.25);
      egg(ink,0,.326,.18,.146,.114,.11);
      box(gold,0,.317,.291,.122,.026,.015);
    }
    if(type==='owl')both(s=>hoop(gold,s*.08,.1,.348,.067,.012));
    if(type==='orb')hoop(cream,0,0,.133,.182,.014,pi/2);
    hoop(c,0,0,0,.215,.025);
    egg(c,0,-.154,0,.105,.079,.118);
  }

  if(kind==='jetpack') pack();
  else if(kind==='scan'||kind==='drone') craft(theme[kind]);
  else if(kind==='rapid'){
    if(map==='sweden'){
      both(s=>egg(0x548244,s*.08,.14,0,.052,.126,.041,0,0,-s*.85));
      for(const [x,y,z] of [[-.108,0,0],[.108,0,0],[0,-.088,.072]]){
        egg(red,x,y,z,.114,.117,.11);gem(ink,x,y+.035,z+.1,.036,.03);
      }
    }else if(map==='alien'||map==='frost'){
      for(let i=-1;i<=1;i++)gem(i?a:b,i*.12,i?0:.05,0,.095,i?.167:.24,-i*.38);
    }else for(let i=-1;i<=1;i++){
      const x=.159*i;
      if(['manor','stadium','forest','shrine'].includes(map)){
        egg(0xfe6b4c,x,-.054,0,.083,.101,.083);
        tube(cream,x,.051,0,.033,.093);tube(b,x,.109,0,.039,.037);
      }else if(map==='voxel'||map==='playroom')box(0xff6859,x,0,0,.129,.231,.128);
      else {tube(0xff6859,x,0,0,.062,.287);tube(b,x,.144,0,.064,.043);}
      box(a,x,0,.077,.075,.033,.016,0,0,.42);
    }
  }else if(kind==='supply'){
    if(map==='alien')egg(b,0,0,0,.219,.225,.219);
    else box(b,0,0,0,.46,.29,.311);
    if(['cove','manor','stadium','museum'].includes(map))tube(a,0,.119,0,.157,.455,.157,0,0,pi/2);
    else box(a,0,.142,0,.48,.062,.332);
    both(s=>box(ink,s*.159,.018,0,.028,.361,.34));
    if(['starship','frost','hangar','yard','drain','playroom'].includes(map)){
      both(s=>box(ink,s*.087,.207,0,.03,.092,.057));
      box(a,0,.25,0,.202,.036,.057);
    }else if(['manor','cove','stadium','museum'].includes(map)){
      both(s=>{for(const y of [-.116,.122])box(gold,s*.21,y,.153,.069,.061,.052)});
      hoop(gold,0,.119,.172,.051,.011);
    }else if(['market','shrine'].includes(map)){
      both(s=>hoop(a,s*.061,.218,0,.058,.018,0,s*.65));
    }
    box(cream,0,0,.174,.149,.046,.031);box(cream,0,0,.174,.046,.147,.031);
  }else if(kind==='armor'){
    if(['shrine','sweden','museum','cove'].includes(map))tube(b,0,0,0,.254,.067,.254,pi/2);
    else {box(b,0,.041,0,.435,.346,.081);gem(b,0,-.122,0,.213,.186);}
    hoop(a,0,0,.05,.147,.024);
    if(map==='sweden'){
      for(let n=0;n<8;n++)egg(gold,.207*Math.cos(n*pi/4),.207*Math.sin(n*pi/4),.036,.016,.016,.016);
      box(a,0,0,.067,.4,.042,.022);box(a,0,0,.067,.042,.4,.022);
    }else if(map==='manor'||map==='stadium'){
      both(s=>box(gold,0,0,.083,.032,.32,.022,0,0,s*.75));
      gem(a,0,0,.09,.056,.079);
    }else if(map==='voxel')box(a,0,0,.083,.16,.16,.05,0,0,pi/4);
    else gem(0x68b4ff,0,0,.095,.089,.148);
  }else if(kind==='shield'){
    hoop(0x5bffd7,0,0,0,.299,.022,pi/2);
    if(map==='voxel'){
      for(let i=0;i<3;i++)for(let j=0;j<4;j++)box(a,0,0,0,.04,.5,.04,0,i*pi/3,j*pi/4);
    }else if(['starship','hangar','stadium','museum'].includes(map)){
      for(let i=-1;i<=1;i++)hoop(a,0,0,0,.24,.018,i*.84,0,i*.7);
      both(s=>gem(white,s*.245,0,0,.05,.083));
    }else if(['forest','shrine','market','sweden','alien','frost'].includes(map)){
      for(let i=0;i<6;i++)hoop(a,.115*Math.cos(i*pi/3),.115*Math.sin(i*pi/3),0,.132,.013,0,0,i*pi/3);
    }else {
      for(let i=0;i<4;i++)hoop(a,0,0,0,.258,.011,0,i*pi/4);
      if(['playroom','drain','cove'].includes(map))both(s=>hoop(white,s*.175,.176,0,.068,.012));
    }
    gem(b,0,0,0,.116,.185);
  }else if(kind==='rain'||kind==='intercept'){
    const c=teamColor??a;
    if(kind==='intercept'&&map==='museum'){
      hoop(c,0,.135,0,.099,.034);box(c,0,-.085,0,.062,.293,.059);box(c,0,0,0,.296,.057,.058);
    }else if(map==='sweden'&&kind==='rain'){
      egg(red,0,0,0,.152,.162,.152);egg(0x679343,.076,.156,0,.045,.112,.033,0,0,-1);
    }else if(map==='stadium'||(map==='playroom'&&kind==='intercept')){
      for(let i=0;i<5;i++)gem(c,-.11*Math.sin(i*2*pi/5),.11*Math.cos(i*2*pi/5),0,.093,.149,i*2*pi/5);
    }else if(map==='voxel'||map==='playroom')box(c,0,0,0,.305,.305,.305);
    else if(map==='alien'||map==='frost'||map==='starship')gem(c,0,0,0,.179,.292);
    else if(map==='shrine'||map==='market'||map==='forest'){
      for(let i=0;i<6;i++)egg(c,.117*Math.cos(i*pi/3),.117*Math.sin(i*pi/3),0,.076,.135,.05,0,0,i*pi/3-pi/2);
    }else egg(c,0,0,0,.163,.189,.163);
    hoop(a,0,0,0,.192,.018,pi/4);
    if(kind==='intercept')both(s=>egg(b,s*.139,0,-.193,.061,.041,.194,0,-s*.35));
  }
  flush();
  if(kind==='scan')root.scale.setScalar(2.35);
  return root;
}

export function animateItem(model,t) {
  for(const p of model.children){
    if(p.name==='spin')p.rotation.z=t*4;
    if(p.name==='wingL'||p.name==='wingR')p.rotation.z=(p.name==='wingL'?-1:1)*.49*Math.sin(t*9);
  }
}
