// MIDSOMMARSJÖN: a Swedish lake farm on a low midsummer evening. A long east-west canal cuts the
// map in half; a covered timber bridge crosses in the middle, a shallow ford on one flank and a
// jetty with two lashed rowboats on the other. One flank is dense spruce forest, the other a
// clear-cut with stumps, slash piles and birches. Every team gets a Falun-red farm with a barn you
// can climb through, a maypole meadow, a sauna, a boathouse and a power line over the water.
// Behind each farm a turf root cellar hides a tunnel under the raised dirt road (lantern switch),
// and a stacked woodpile hangs on a slope above the east lane (trap).
// Point-symmetric: everything is built once in the north half (MapKit.Kit, s = 1) and mirrored by
// s = -1; the canal crossings are absolute, because both halves share them.
import * as THREE from 'three';
import { kayakView } from './KayakView.js';
import { channel } from './Kayak.js';
import { Occluders } from './Occluders.js';
import { Secrets } from './Secrets.js';
import { SecretsView } from './SecretsView.js';
import { setColor, worldUV, canvasTexture, lcg } from './ViewKit.js';
import { bakedMaterial } from './BakedLight.js';
import { cloudSky } from './OutdoorSky.js';
import {
  Kit, boxAO, buildBuckets, skyDome, quad, tri, panel, at, colored, turn, cyl,
  darken, lighten, mergeGeos as merge,
} from './MapKit.js';

const HX = 64, HZ = 48;
const WATER_Z = 6.05;
const SUN_DIR = new THREE.Vector3(-0.45, 0.62, 0.64).normalize();   // high midsummer afternoon sun

// Canal layout (shared by physics and view): |x| < 4.4 is the bridge, |x| 48.5..55.5 the jetty
// causeway, |x| 24..40 the shallow ford. Everything else is deep water.
const BRIDGE_HALF = 4.4;
const JETTY_IN = 48.5, JETTY_OUT = 55.5;
const FORD_IN = 24, FORD_OUT = 40;

export function swedenWater(x, z) {
  if (Math.abs(z) > WATER_Z) return 0;
  const ax = Math.abs(x);
  if (ax < BRIDGE_HALF) return 0;
  if (ax > JETTY_IN && ax < JETTY_OUT) return 0;
  if (ax > FORD_IN && ax < FORD_OUT) return 0.16;
  return 0.5 + 0.06 * Math.cos(x * 0.31 + z * 0.7);
}

const RED = 0xbb4835, RED_D = 0x973329, WHITE = 0xf0ebdc, ROOF = 0x795044;
const WOOD = 0x8a6c46, WOOD_D = 0x5d4631, WOOD_L = 0xb39262;
const STONE = 0x8d8b80, MOSS = 0x627746, HAY = 0xc3a65c, GRASS = 0x708a49;
const DIRT = 0x8a7352, LEAF = 0x6a9448, BIRCHLEAF = 0x9cbc5c;

// ------------------------------------------------------------------ textures
function textures() {
  // Vertex colours already carry the full albedo. Keep the texture palette light so e.g.
  // Falun red on a red board and pine green on pine needles don't turn almost black.
  const grass = canvasTexture(512, 512, (g, w, h) => {
    const r = lcg(11);
    g.fillStyle = '#d6e8ac'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {
      const x = r() * w, y = r() * h, k = r();
      g.strokeStyle = k > 0.72 ? `rgba(132,158,74,${0.25 + r() * 0.35})`
        : k > 0.4 ? `rgba(70,98,44,${0.25 + r() * 0.3})` : `rgba(108,132,62,${0.2 + r() * 0.3})`;
      g.lineWidth = 0.7 + r() * 1.3;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 4, y - 2 - r() * 6); g.stroke();
    }
    for (let i = 0; i < 90; i++) {
      const x = r() * w, y = r() * h;
      g.fillStyle = r() > 0.5 ? 'rgba(236,224,150,0.75)' : 'rgba(232,244,242,0.7)';
      g.beginPath(); g.arc(x, y, 1 + r() * 1.6, 0, 7); g.fill();
    }
  });
  const dirt = canvasTexture(256, 256, (g, w, h) => {
    const r = lcg(21);
    g.fillStyle = '#f2e3cc'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2400; i++) {
      const x = r() * w, y = r() * h, s = 0.6 + r() * 2.4;
      g.fillStyle = r() > 0.55 ? `rgba(112,88,60,${0.3 + r() * 0.4})` : `rgba(174,153,116,${0.2 + r() * 0.35})`;
      g.fillRect(x, y, s, s * 0.7);
    }
    for (let i = 0; i < 8; i++) {
      g.strokeStyle = 'rgba(96,74,50,0.35)'; g.lineWidth = 2 + r() * 3;
      g.beginPath(); g.moveTo(0, r() * h); g.bezierCurveTo(w * 0.3, r() * h, w * 0.7, r() * h, w, r() * h); g.stroke();
    }
  });
  const gravel = canvasTexture(256, 256, (g, w, h) => {
    const r = lcg(31);
    g.fillStyle = '#dedbd1'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1800; i++) {
      const x = r() * w, y = r() * h, s = 1 + r() * 4;
      const c = 105 + (r() * 70) | 0;
      g.fillStyle = `rgb(${c},${c - 3},${c - 12})`;
      g.beginPath(); g.ellipse(x, y, s, s * (0.6 + r() * 0.5), r() * 3, 0, 7); g.fill();
    }
  });
  const rock = canvasTexture(256, 256, (g, w, h) => {
    const r = lcg(41);
    g.fillStyle = '#dedad0'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 700; i++) {
      const x = r() * w, y = r() * h, s = 3 + r() * 18;
      g.fillStyle = r() > 0.5 ? `rgba(135,135,133,${0.2 + r() * 0.3})` : `rgba(250,248,241,${0.15 + r() * 0.25})`;
      g.beginPath(); g.ellipse(x, y, s, s * 0.6, r() * 3, 0, 7); g.fill();
    }
    for (let i = 0; i < 90; i++) {
      g.strokeStyle = 'rgba(67,65,60,0.45)'; g.lineWidth = 0.8;
      g.beginPath(); g.moveTo(r() * w, r() * h); g.lineTo(r() * w, r() * h); g.stroke();
    }
  });
  // Paper birch: broken lenticels and peeling curls on the bark itself.
  const birch = canvasTexture(256, 512, (g, w, h) => {
    const r = lcg(517);
    g.fillStyle = '#fff9ee';
    g.fillRect(0,0,w,h);
    for (let i=0;i<580;i++) {
      const x=r()*w, y=r()*h, width=3+r()*56;
      g.fillStyle = i%2 ? 'rgba(107,88,69,.09)' : 'rgba(200,191,168,.21)';
      g.fillRect(x,y,width,1+r()*6);
    }
    for (let i=0;i<94;i++) {
      const x=r()*w, y=r()*h, size=i%7===0 ? 14+r()*18 : 2+r()*13;
      const rise=size*(.05+r()*.26);
      for(const u of [x-w,x,x+w]) {
        g.fillStyle = i%7===0 ? '#544e49' : '#81786d';
        g.beginPath();
        g.moveTo(u-size,y);
        g.quadraticCurveTo(u,y-rise,u+size,y-.6);
        g.lineTo(u+size*.23,y+rise*.35);
        g.lineTo(u-size*.1,y+rise);
        g.closePath();
        g.fill();
        if (i%7===0) {
          g.fillStyle='#b4a694';
          g.fillRect(u-size*.85,y+rise+1,size*1.65,1.3);
          g.fillRect(u+size*.27,y-4,size*.79,1.6);
        }
      }
    }
  });
  const bark = canvasTexture(128, 256, (g, w, h) => {
    const r = lcg(51);
    g.fillStyle = '#efeae3'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const x = r() * w;
      g.strokeStyle = r() > 0.5 ? `rgba(98,86,74,${0.1 + r() * 0.35})` : `rgba(255,244,232,${0.2 + r() * 0.3})`;
      g.lineWidth = 1 + r() * 4;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (r() - 0.5) * 10, h); g.stroke();
    }
  });
  const needles = canvasTexture(256, 256, (g, w, h) => {
    const r = lcg(61);
    g.fillStyle = '#c9e6bd'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 5000; i++) {
      const x = r() * w, y = r() * h;
      g.strokeStyle = r() > 0.45 ? `rgba(237,255,170,${0.4 + r() * 0.4})` : `rgba(104,138,88,${0.4 + r() * 0.4})`;
      g.lineWidth = 0.8;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 7, y + 2 + r() * 4); g.stroke();
    }
  });
  const wood = canvasTexture(256, 256, (g, w, h) => {
    const r = lcg(71);
    g.fillStyle = '#f4e8d9'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 26) {
      g.fillStyle = `rgba(58,42,28,${0.25 + r() * 0.12})`; g.fillRect(0, y, w, 2);
      for (let i = 0; i < 60; i++) {
        g.strokeStyle = `rgba(114,95,84,${0.04 + r() * 0.1})`; g.lineWidth = 0.8;
        const yy = y + 4 + r() * 18;
        g.beginPath(); g.moveTo(0, yy); g.bezierCurveTo(w * 0.3, yy + (r() - 0.5) * 5, w * 0.7, yy + (r() - 0.5) * 5, w, yy); g.stroke();
      }
    }
  });
  const siding = canvasTexture(128, 256, (g, w, h) => {
    const r = lcg(81);
    g.fillStyle = '#efe7d9'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) {
      g.fillStyle = '#8d827b'; g.fillRect(x, 0, 2, h);
      g.fillStyle = '#fffaf3'; g.fillRect(x + 2, 0, 1, h);
      for (const y of [26, 154]) {
        g.fillStyle = '#655858'; g.fillRect(x + 8, y, 1.6, 1.6);
      }
    }
    for (let i = 0; i < 500; i++) {
      g.fillStyle = r() > 0.5 ? 'rgba(119,103,92,0.18)' : 'rgba(255,251,246,0.3)';
      g.fillRect(r() * w, r() * h, 0.7 + r(), 2 + r() * 16);
    }
  });
  const roof = canvasTexture(256, 256, (g, w, h) => {
    const r = lcg(91);
    g.fillStyle = '#756963'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) {
      for (let x = (y / 16) % 2 ? 0 : -16; x < w; x += 32) {
        const c = 190 + r() * 52 | 0;
        g.fillStyle = `rgb(${c},${c - 10},${c - 17})`;
        g.beginPath(); g.roundRect(x + 1, y + 1, 30, 14, 3); g.fill();
        g.fillStyle = '#fff0d6'; g.fillRect(x + 3, y + 12, 26, 1.5);
      }
    }
  });
  const hay = canvasTexture(256, 256, (g, w, h) => {
    const r = lcg(101);
    g.fillStyle = '#fceabf'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const x = r() * w, y = r() * h;
      g.strokeStyle = r() > 0.5 ? `rgba(222,198,124,${0.4 + r() * 0.4})` : `rgba(132,107,52,${0.3 + r() * 0.4})`;
      g.lineWidth = 0.8;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 12, y + (r() - 0.5) * 3); g.stroke();
    }
  });
  const water = canvasTexture(256, 256, (g, w, h) => {
    const r = lcg(111);
    g.fillStyle = '#91c4c6'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 220; i++) {
      const y = r() * h, x = r() * w;
      g.strokeStyle = r() > 0.5 ? `rgba(158,190,196,${0.08 + r() * 0.16})` : `rgba(28,58,70,${0.1 + r() * 0.2})`;
      g.lineWidth = 1 + r() * 2;
      g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + 20, y - 2, x + 50, y + 2, x + 90, y); g.stroke();
    }
    for (let i = 0; i < 40; i++) {
      g.fillStyle = 'rgba(196,216,214,0.16)';
      g.beginPath(); g.ellipse(r() * w, r() * h, 8 + r() * 22, 1 + r() * 2, 0, 0, 7); g.fill();
    }
  });
  const foam = canvasTexture(128, 64, (g, w, h) => {
    const r = lcg(121);
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = `rgba(245,250,248,${0.2 + r() * 0.5})`;
      g.beginPath(); g.arc(r() * w, r() * h, 0.6 + r() * 2.2, 0, 7); g.fill();
    }
  });
  const sky = canvasTexture(1024, 512, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, '#3f78bd');
    grd.addColorStop(0.33, '#78abdc');
    grd.addColorStop(0.5, '#d4e5e9');
    grd.addColorStop(0.68, '#e4ecee');
    grd.addColorStop(1, '#b9c8c4');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    cloudSky(g, w, h, SUN_DIR, { seed: 131, shade: [161, 182, 203], light: [255, 251, 231], cover: 0.49 });
  });
  return { grass, dirt, gravel, rock, bark, birch, needles, wood, siding, roof, hay, water, foam, sky };
}

const MATS = new WeakMap();
function swedenMaterials() {
  if (MATS.has(swedenMaterials)) return MATS.get(swedenMaterials);
  const T = textures();
  const std = (o) => bakedMaterial(new THREE.MeshStandardMaterial(o));
  const m = {
    grass: std({ map: T.grass, vertexColors: true, roughness: 1 }),
    dirt: std({ map: T.dirt, vertexColors: true, roughness: 1 }),
    gravel: std({ map: T.gravel, vertexColors: true, roughness: 1 }),
    rock: std({ map: T.rock, bumpMap:T.rock, bumpScale:0.065, vertexColors: true, roughness: 0.95, flatShading: true }),
    birch: std({ map:T.birch, bumpMap:T.birch, bumpScale:.009, vertexColors:true, roughness:.92 }),
    bark: std({ map: T.bark, bumpMap:T.bark, bumpScale:0.036, vertexColors: true, roughness: 0.95 }),
    canopy: std({ vertexColors:true, roughness:1 }),
    pine: std({ map: T.needles, vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }),
    leaf: std({ map: T.needles, vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }),
    wood: std({ map: T.wood, vertexColors: true, roughness: 0.85 }),
    red: std({ map: T.siding, bumpMap:T.siding, bumpScale:0.025, vertexColors: true, roughness: 0.82 }),
    white: std({ map: T.wood, vertexColors: true, roughness: 0.7 }),
    roof: std({ map: T.roof, vertexColors: true, roughness: 0.88 }),
    hay: std({ map: T.hay, vertexColors: true, roughness: 1 }),
    metal: std({ vertexColors: true, roughness: 0.45, metalness: 0.4 }),
    glass: std({ vertexColors: true, roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.82 }),
    paint: std({ vertexColors: true, roughness: 0.55 }),
    fabric: std({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    foam: new THREE.MeshBasicMaterial({ map: T.foam, transparent: true, opacity: 0.55, depthWrite: false, color: 0xffffff }),
    water: new THREE.MeshStandardMaterial({ map: T.water, bumpMap: T.water, bumpScale: 0.038, color: 0x498ab5, transparent: true, opacity: 0.88, roughness: 0.13, metalness: 0.15, envMapIntensity: 1.65, depthWrite: false }),
    sky: new THREE.MeshBasicMaterial({ map: T.sky, side: THREE.BackSide, fog: false, toneMapped: false }),
    door: new THREE.MeshStandardMaterial({ map: T.wood, color: 0x7a5b3c, roughness: 0.86 }),
    logs: new THREE.MeshStandardMaterial({ map: T.wood, color: 0x8a6a44, roughness: 0.9, flatShading: true }),
  };
  MATS.set(swedenMaterials, m);
  return m;
}

// ------------------------------------------------------------------ helpers
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function boxAt(min, max, seg = 1) {
  const g = new THREE.BoxGeometry(max[0] - min[0], max[1] - min[1], max[2] - min[2], seg, seg, seg);
  g.translate((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
  return g;
}
const col = (g, c) => { setColor(g, c); return g; };
const geoUV = (g, n = 2) => { worldUV(g, n); return g; };
function addGeo(K, key, g, c, uv = 2) {
  if (c !== undefined) setColor(g, c);
  if (uv) worldUV(g, uv);
  return K.geo(key, g);
}
function box(K, min, max, key, c, o = {}) {
  return K.box(min, max, key, c, o);
}
// flat painted patch (no collider)
function patch(K, x0, x1, z0, z1, y, key, c, uv = 3) {
  return K.box([x0, y, z0], [x1, y + 0.025, z1], key, c, { solid: false, uv });
}

// The same material buckets light the sculpted and fallback meshes. World-space
// UVs keep grain at a fixed size even for long, flattened granite shelves.
function tuft(K,x,z,seed) {
  K.model('sve_tuft_'+Math.abs(Math.floor(seed)%5),x,0.015,z,
    { tips:['leaf',seed%2 ? 0x97ad54 : 0x769546,0.65] },seed*2.39);
}
function boulder(K, x, z, rx, rz, h, seed = 1, c = 0x89877b) {
  K.solid([x - rx * 0.82, 0, z - rz * 0.82], [x + rx * 0.82, h * 0.95, z + rz * 0.82], 'can');
  if (K.view && z>6.5 && h>0.4) for(let j=0;j<4;j++) tuft(K,x+Math.cos(j*2.4+seed)*rx,z+Math.sin(j*2.4+seed)*rz,seed+j);
  if (K.model('sve_granite_'+Math.abs(Math.floor(seed)%5),x,0,z,{
    granite:['rock',(col,px,py,pz,ny)=>col.set(ny>0.63 && py>h*0.52 ? 0x918f72 : c).multiplyScalar(0.65+0.54*Math.max(0,py/h)),1.6],
    shale:['rock',darken(c,0.16),0.9],
  },(seed%2)*Math.PI,[rx,h,rz])) return;
  const g = new THREE.DodecahedronGeometry(1, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const f = 1 + 0.16*Math.sin(seed+p.getX(i)*8+p.getZ(i)*13);
    p.setXYZ(i, p.getX(i) * f, p.getY(i) * f, p.getZ(i) * f);
  }
  g.computeVertexNormals();
  g.scale(rx, h * 0.55, rz);
  g.translate(x, h * 0.5, z);
  setColor(g, (cc, gx, gy) => cc.set(c).multiplyScalar(0.72 + 0.34 * Math.max(0, gy / h)));
  worldUV(g, 2.5);
  K.geo('rock', g);
}

function tree(K, x, z, kind = 'pine', seed = 1) {
  const r = lcg(seed * 131 + 7);
  const h = kind === 'birch' ? 7.5 + r() * 4 : 8.5 + r() * 6;
  const tr = kind === 'birch' ? 0.20 : 0.30;
  K.round(x, z, tr + 0.12, h * 0.7);
  if(!K.view) return;
  const birch = kind === 'birch';
  const surface = birch ? 'birch' : 'bark';
  const bark = birch ? 0xfffdf7 : 0x644733;
  for(let i=0;i<3;i++) tuft(K,x+0.48*Math.sin(i*2+seed),z+0.48*Math.cos(i*2+seed),seed+i);
  if (!K.model('sve_bole_'+(seed%3),x,0,z,{wood:[surface,bark,birch ? 1.65 : 1.15]},seed,[tr,h,tr])) {
  const trunk = cyl(tr, h * 0.72, 7);
  trunk.translate(x, h * 0.36, z);
  setColor(trunk, kind === 'birch' ? 0xe7e4d2 : 0x5a4431);
  worldUV(trunk, 1.4);
  K.geo(surface, trunk);
  }
  for(let j=0;j<6;j++){
    const a=seed+j*2.4, len=kind==='birch'?1.9:1.55, rise=kind==='birch'?h*.18:.38;
    const axis=new THREE.Vector3(len*Math.cos(a),rise,len*Math.sin(a));
    const limb=new THREE.CylinderGeometry(.036,tr*.46,axis.length(),5);
    limb.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),axis.clone().normalize()));
    limb.translate(x+axis.x*.5,h*((kind === 'birch' ? 0.43 : 0.24)+.054*j)+rise*.5,z+axis.z*.5);
    addGeo(K,surface,limb,bark,1.2);
  }
  if (kind === 'birch') {
    for (let i = 0; i < 4; i++) {
      const a = r() * 6.28, rad = 0.9 + r() * 1.6;
      const crown = new THREE.IcosahedronGeometry(1,0).scale(2.13,1.53,2.01);
      crown.translate(x+Math.cos(a)*rad,h*(.47+i*.095)+1.2,z+Math.sin(a)*rad);
      K.geo('canopy',setColor(crown,0x82a34e));
      if(K.model('sve_hazel_'+((seed+i)%5),x+Math.cos(a)*rad,h*(0.47+i*0.095),z+Math.sin(a)*rad,{
        heart:['leaf',0x71964c,2],leaf:['leaf',BIRCHLEAF,2],tips:['leaf',0xa2c65a,1.7]
      },a,[1.95,2.52,1.86])) continue;
      const g = new THREE.IcosahedronGeometry(1, 1);
      g.scale(1.3 + r() * 0.9, 0.9 + r() * 0.7, 1.3 + r() * 0.9);
      g.translate(x + Math.cos(a) * rad, h * (0.62 + i * 0.1), z + Math.sin(a) * rad);
      setColor(g, (c, gx, gy) => c.set(BIRCHLEAF).multiplyScalar(0.8 + 0.28 * (gy / h)));
      worldUV(g, 3);
      K.geo('leaf', g);
    }
    return;
  }
  const tiers = 4;
  for (let i = 0; i < tiers; i++) {
    const f = 1 - i / tiers;
    const rad = (2.5 * f + 0.5) * (0.85 + r() * 0.3);
    const th = h * (0.28 + i * 0.18);
    const silhouette = new THREE.ConeGeometry(rad*.99,h*.35,8);
    silhouette.translate(x,th,z);
    K.geo('canopy',setColor(silhouette,0x527742));
    if(i<3) K.model('sve_spruce_'+((i+seed)%3),x,th,z,
      {heart:['pine',0x44673c,1.8],leaf:['pine',0x648847,2]},seed+i*1.6,[rad,h*.35,rad]);
    const g = new THREE.ConeGeometry(rad*.83, h * 0.35, 9, 1);
    g.rotateY(r() * 6.28);
    g.translate(x + (r() - 0.5) * 0.5, th, z + (r() - 0.5) * 0.5);
    setColor(g, (c, gx, gy) => c.set(0x5a8a48).multiplyScalar(0.72 + 0.4 * (gy / h)));
    worldUV(g, 2.2);
    K.geo('pine', g);
  }
}

function stump(K, x, z, r, seed = 1) {
  const rr = lcg(seed * 17 + 3);
  const hh = 0.55 + rr() * 0.4;
  K.round(x, z, r, hh);
  if (K.model('detail_stump' + seed % 3, x, 0, z, {
    bark: ['bark', 0x6b5138, 1.4], cut: ['wood', 0xd5b781, 1], grain: ['wood', 0xa67e50, 1],
  }, seed, [r, hh, r])) return;
  const g = cyl(r, hh, 9);
  g.translate(x, hh / 2, z);
  setColor(g, (c, gx, gy) => c.set(0x6b5138).multiplyScalar(0.8 + 0.3 * (gy / 0.6)));
  worldUV(g, 1.4);
  K.geo('bark', g);
  const top = new THREE.CircleGeometry(r * 0.92, 10);
  top.rotateX(-Math.PI / 2); top.translate(x, hh + 0.005, z);
  addGeo(K, 'wood', top, 0xc9a874, 1);
}

function woodpile(K, cx, cz, seed = 1, len = 2.6, wid = 1.25, h = 1.3) {
  if (K.model('sve_logs', cx, 0, cz, villageRoles, 0, [len, 1, wid])) {
    K.solid([cx - len / 2, 0, cz - wid / 2], [cx + len / 2, Math.max(h, 1.42), cz + wid / 2], 'low');
    return;
  }
  const r = lcg(seed * 43 + 5);
  const rows = 4, cols = 5;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const rad = 0.16 + r() * 0.05;
      const g = cyl(rad, len, 7);
      g.rotateZ(Math.PI / 2);
      g.translate(cx + (r() - 0.5) * 0.15, rad + j * 0.31 + 0.05, cz - wid / 2 + 0.18 + i * (wid - 0.36) / (cols - 1));
      setColor(g, (c) => c.set(0x8d6c45).multiplyScalar(0.78 + r() * 0.35));
      worldUV(g, 1.5);
      K.geo('wood', g);
    }
  }
  // split stump ends catching the light
  for (let j = 1; j < rows; j++) {
    const g = new THREE.CircleGeometry(0.16, 7);
    g.rotateY(Math.PI / 2);
    g.translate(cx + len / 2 + 0.01, 0.22 + j * 0.31, cz - wid / 2 + 0.5);
    addGeo(K, 'wood', g, 0xc7a77a, 1);
  }
  K.solid([cx - len / 2, 0, cz - wid / 2], [cx + len / 2, Math.max(h, 1.42), cz + wid / 2], 'low');
}

function hayBale(K, x, z, seed = 1) {
  const r = lcg(seed * 29 + 2);
  const y = 0.55;
  const g = cyl(0.55, 1.25, 12);
  g.rotateZ(Math.PI / 2);
  g.rotateY(r() * 3.14);
  g.translate(x, y, z);
  setColor(g, (c, gx, gy) => c.set(HAY).multiplyScalar(0.78 + r() * 0.3));
  worldUV(g, 1.8);
  K.geo('hay', g);
  K.solid([x - 0.65, 0, z - 0.6], [x + 0.65, 1.1, z + 0.6], 'low');
}

function fence(K, x0, z0, x1, z1, colr = 0xa19072) {
  const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
  const n = Math.max(1, Math.round(len / 2.2));
  for (let i = 0; i <= n; i++) {
    const x = x0 + dx * i / n, z = z0 + dz * i / n;
    const p = boxAt([x - 0.07, 0, z - 0.07], [x + 0.07, 1.15, z + 0.07], 1);
    addGeo(K, 'wood', p, 0x74604a, 1);
  }
  for (const y of [0.46, 0.94]) {
    const g = boxAt([Math.min(x0, x1), y, Math.min(z0, z1) - 0.04], [Math.max(x0, x1), y + 0.11, Math.max(z0, z1) + 0.04], 1);
    addGeo(K, 'wood', g, colr, 1.5);
  }
  if (Math.abs(dx) < 0.2) K.solid([x0 - 0.1, 0, Math.min(z0, z1)], [x0 + 0.1, 1.05, Math.max(z0, z1)], 'low');
  else K.solid([Math.min(x0, x1), 0, z0 - 0.1], [Math.max(x0, x1), 1.05, z0 + 0.1], 'low');
}

function hedge(K, x0, z0, x1, z1, h = 1.8, seed = 1) {
  const r = lcg(seed * 71 + 9);
  const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
  const n = Math.max(1, Math.round(len / 1.15));
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = x0 + dx * t, z = z0 + dz * t;
    if (K.view) {
      tuft(K,x+dz/len*.65,z-dx/len*.65,seed+i);
      const bush = new THREE.IcosahedronGeometry(1,0).scale(1.11,h*.61,.87);
      bush.rotateY(Math.atan2(-dz,dx)).translate(x,h*.49,z);
      K.geo('canopy',setColor(bush,0x668946));
    }
    if(K.model('sve_hazel_'+Math.abs(Math.floor(seed+i)%5),x,0,z,{
      heart:['leaf',0x476637,1.2], leaf:['leaf',i%3?0x678e43:0x71924d,1.4], tips:['leaf',0x98b354,1.25]
    },Math.atan2(-dz,dx)+Math.sin(seed+i)*.3,[1.03,h*(.92+.08*Math.sin(i*4.2)),.78])) continue;
    const g = new THREE.IcosahedronGeometry(0.85 + r() * 0.45, 1);
    g.scale(0.8 + r() * 0.3, h / 1.7 + r() * 0.25, 0.7 + r() * 0.3);
    g.translate(x + (r() - 0.5) * 0.5, 0.55 + r() * 0.35, z + (r() - 0.5) * 0.4);
    setColor(g, (c, gx, gy) => c.set(0x6a8f48).multiplyScalar(0.7 + 0.4 * Math.max(0, gy)));
    worldUV(g, 2.4);
    K.geo('leaf', g);
  }
  if (Math.abs(dx) < 0.2) K.solid([x0 - 0.55, 0, Math.min(z0, z1) - 0.3], [x0 + 0.55, h, Math.max(z0, z1) + 0.3], 'tall');
  else K.solid([Math.min(x0, x1) - 0.3, 0, z0 - 0.55], [Math.max(x0, x1) + 0.3, h, z0 + 0.55], 'tall');
}

function fallenTree(K, x, z, len = 5, alongX = true, seed = 1) {
  const r = lcg(seed * 37 + 4);
  const g = cyl(0.34, len, 8);
  g.rotateZ(Math.PI / 2);
  if (!alongX) g.rotateY(Math.PI / 2);
  g.translate(x, 0.36, z);
  setColor(g, 0x5e4631); worldUV(g, 2);
  K.geo('bark', g);
  // root plate
  const plate = cyl(0.9, 0.18, 10);
  plate.rotateZ(Math.PI / 2);
  if (!alongX) plate.rotateY(Math.PI / 2);
  plate.translate(alongX ? x - len / 2 : x, 0.85, alongX ? z : z - len / 2);
  setColor(plate, 0x6b5138); worldUV(plate, 1.6);
  K.geo('bark', plate);
  if (alongX) K.solid([x - len / 2, 0, z - 0.45], [x + len / 2, 0.78, z + 0.45], 'low');
  else K.solid([x - 0.45, 0, z - len / 2], [x + 0.45, 0.78, z + len / 2], 'low');
  for (let i = 0; i < 3; i++) {
    const a = r() * 6.28, rad = 0.9 + r() * 2;
    boulder(K, x + Math.cos(a) * rad, z + Math.sin(a) * rad, 0.35 + r() * 0.25, 0.3 + r() * 0.3, 0.4 + r() * 0.2, seed + i, 0x6f705f);
  }
}

function stringLights(K, ax, ay, az, bx, by, bz, n, color, power) {
  if (!K.view) return;
  const ivory = new THREE.Color(0xfff8d2);
  const sag = Math.hypot(bx-ax,bz-az)*.046;
  const curve = new THREE.QuadraticBezierCurve3(V(ax,ay,az),
    V((ax+bx)/2,(ay+by)/2-2*sag,(az+bz)/2),V(bx,by,bz));
  addGeo(K,'metal',new THREE.TubeGeometry(curve,n*4,.014,5),0x433e32,0);
  for (let i=0;i<n;i++) {
    const {x,y,z} = curve.getPoint((i+.5)/n);
    const drop = .09 + .034*Math.sin(i*2.7+ax);
    const paper = i%3===1;
    const h = paper ? .127 : .093;
    const tint = paper ? color : (i%2 ? 0xffdf9e : 0xffeed0);
    const cy = y-drop-.061-h;
    addGeo(K,'metal',cyl(.011,drop,5).translate(x,y-drop/2,z),0x453e33,0);
    addGeo(K,'metal',new THREE.CylinderGeometry(.032,.052,.075,8).translate(x,y-drop-.03,z),0x966531,0);
    const bulb = new THREE.SphereGeometry(paper ? .126 : .071,10,7);
    bulb.scale(1,paper ? 1.01 : 1.32,1).translate(x,cy,z);
    setColor(bulb,(c,u,v)=>c.set(tint).lerp(ivory,.24)
      .multiplyScalar(.98-.47*Math.pow((v-cy)/h,2)));
    K.geo('glow',bulb);
    if (paper) {
      for (const k of [-.54,0,.54]) {
        const hoop = new THREE.TorusGeometry(.126*Math.sqrt(1-k*k),.004,3,10);
        addGeo(K,'paint',hoop.rotateX(Math.PI/2).translate(x,cy+k*h,z),0xae602f,0);
      }
      addGeo(K,'metal',cyl(.041,.032,7).translate(x,cy-h,z),0x855634,0);
    }
    if (i%2===0) K.lamps.push({pos: V(x*K.s,cy,z*K.s),color:tint,power,range:3.5,wrap:.4,los:false});
  }
}

function lantern(K, x, y, z, size = 0.3, color = 0xffc477) {
  const g = new THREE.BoxGeometry(size, size * 1.25, size);
  g.translate(x, y, z);
  addGeo(K, 'glow', g, color, 0);
  const top = boxAt([x - size * 0.7, y + size * 0.62, z - size * 0.7], [x + size * 0.7, y + size * 0.72 + size * 0.2, z + size * 0.7], 1);
  addGeo(K, 'metal', top, 0x2e2a24, 1);
  K.lamps.push({ pos: V(x, y, z), color, power: 1.1, range: 5 + size * 5, wrap: 0.4, los: false });
}

function post(K, x, z, h = 2.2, r = 0.09, c = 0x6e5840) {
  const g = cyl(r, h, 7);
  g.translate(x, h / 2, z);
  addGeo(K, 'wood', g, c, 1);
  K.round(x, z, r, h);
}

// The same layout still builds simulation boxes and baked occlusion, including
// when the Blender shell replaces the procedural drawing in the view.
const villageRoles = {
  falun:['red',0xc54230], batten:['red',0xde5c42], ochre:['wood',0xffc364],
  timber:['wood',0x94613e], cedar:['wood',0xcc9059], cream:['white',0xfff6df],
  tile:['roof',0x99533f], seam:['metal',0x594745], iron:['metal',0x364653],
  stone:['rock',0xa69b88], slate:['rock',0x776f64], skyglass:['paint',0x38596b],
  reflection:['paint',0x7dabb8], gold:['paint',0xffc62f], blue:['paint',0x11609a],
  coral:['paint',0xff5532], moss:['leaf',0x628141], fern:['leaf',0x97aa52],
  hay:['hay',HAY], hide:['bark',0x65442e],
};
function shell(K, name, x, z, y=0) {
  if (!K.view || !K.model('sve_' + name, x, y, z, villageRoles)) return K;
  return Object.assign(Object.create(K), { view: false });
}

function rowboat(K, cx, cz, alongZ = true, c = 0x9a4a32) {
  const boat = K.model('sve_skiff', cx, 0, cz, villageRoles);
  // a low-poly clinker boat; decks are visual, the gunwales are the only colliders
  const L = 2.7, W = 1.15, H = 0.55;
  if (!boat) drawSkiff(K, cx, cz, c, L, W, H);
  if (alongZ) {
    K.solid([cx - W / 2, 0, cz - L / 2], [cx - W / 2 + 0.12, H, cz + L / 2], 'low');
    K.solid([cx + W / 2 - 0.12, 0, cz - L / 2], [cx + W / 2, H, cz + L / 2], 'low');
  }
}

function drawSkiff(K, cx, cz, c, L, W, H) {
  const g = boxAt([cx - W / 2, 0.04, cz - L / 2], [cx + W / 2, 0.16, cz + L / 2], 2);
  addGeo(K, 'paint', g, c, 2);
  for (const s of [-1, 1]) {
    const side = boxAt([cx + s * (W / 2 - 0.12), 0.12, cz - L / 2], [cx + s * (W / 2), H, cz + L / 2], 2);
    addGeo(K, 'paint', side, c, 1.5);
    const rim = boxAt([cx + s * (W / 2 - 0.18), H, cz - L / 2], [cx + s * (W / 2 + 0.06), H + 0.09, cz + L / 2], 2);
    addGeo(K, 'wood', rim, 0x7d5c3c, 1.2);
  }
  for (const s of [-1, 1]) {
    const end = boxAt([cx - W / 2 + 0.2, 0.1, cz + s * (L / 2 - 0.35)], [cx + W / 2 - 0.2, 0.5, cz + s * (L / 2)], 2);
    addGeo(K, 'paint', end, c, 1.5);
  }
  for (const x of [cx - 0.45, cx + 0.45]) {
    const seat = boxAt([x - 0.18, 0.32, cz - L / 2 + 0.25], [x + 0.18, 0.4, cz + L / 2 - 0.25], 2);
    addGeo(K, 'wood', seat, 0x97754a, 1.5);
  }
}

function maypole(K, x, z) {
  const scene = K;
  K = shell(K, 'pole', x, z);
  const g = cyl(0.16, 7.4, 8);
  g.translate(x, 3.7, z);
  addGeo(K, 'wood', g, 0xc3a56a, 2);
  K.round(x, z, 0.22, 7.4);
  const arm = woodBoxAt(x - 2.3, 5.7, z - 0.13, x + 2.3, 5.95, z + 0.13);
  addGeo(K, 'wood', arm, 0xb08c55, 1.5);
  for (const s of [-1, 1]) {
    const ring = new THREE.TorusGeometry(0.62, 0.11, 6, 14);
    ring.rotateX(Math.PI / 2);
    ring.translate(x + s * 2.45, 5.4, z);
    addGeo(K, 'leaf', ring, 0x54783a, 1.5);
  }
  // wreath around the pole
  const wreath = new THREE.TorusGeometry(0.8, 0.16, 6, 16);
  wreath.rotateX(Math.PI / 2);
  wreath.translate(x, 4.7, z);
  addGeo(K, 'leaf', wreath, 0x4e7136, 1.5);
  const r = lcg(301);
  const cols = [0xf0d7c4, 0xd6c25a, 0x6f93c9, 0xbb4a3c, 0xe8e2d0];
  for (let i = 0; i < 11; i++) {
    const a = i / 11 * Math.PI * 2, len = 4.4 + r() * 1.2;
    const g2 = new THREE.PlaneGeometry(0.22, len, 1, 6);
    g2.translate(0, -len / 2, 0);
    g2.rotateY(a);
    g2.rotateZ((r() - 0.5) * 0.18);
    g2.translate(x + Math.cos(a) * 0.5, 6.3, z - Math.sin(a) * 0.5);
    addGeo(K, 'fabric', g2, cols[i % cols.length], 0.8);
  }
  K = scene;
  for (let i = 0; i < 10; i++) {
    const a = r() * 6.28, rad = 3 + r() * 5;
    const fx = x + Math.cos(a) * rad, fz = z + Math.sin(a) * rad;
    for (let j = 0; j < 5; j++) {
      const gg = new THREE.ConeGeometry(0.07, 0.3, 4);
      gg.translate(fx + (r() - 0.5) * 0.7, 0.16, fz + (r() - 0.5) * 0.7);
      addGeo(K, 'paint', gg, r() > 0.5 ? 0xe6d06a : 0xe9e4d4, 0);
    }
  }
  for (const s of [-1, 1]) {
    const bench = boxAt([x + s * 2.2 - 0.9, 0.38, z + 1.8], [x + s * 2.2 + 0.9, 0.46, z + 2.2], 1);
    addGeo(K, 'wood', bench, 0x8a6a44, 1.5);
    for (const xx of [x + s * 2.2 - 0.7, x + s * 2.2 + 0.7]) {
      const leg = boxAt([xx - 0.06, 0, z + 1.9], [xx + 0.06, 0.38, z + 2.0], 1);
      addGeo(K, 'wood', leg, 0x6b4f34, 1);
    }
  }
  K.lamps.push({ pos: V(x, 5.2, z), color: 0xffe0b0, power: 0.5, range: 8, wrap: 0.3, los: false });
}

function woodBoxAt(x0, y0, z0, x1, y1, z1) {
  return boxAt([x0, y0, z0], [x1, y1, z1], 1);
}

// ------------------------------------------------------------------ ground, canal, sky
// Everything outside the field (looks only, no hitboxes): a dark forest floor to the horizon, the
// lake running on east and west and opening into wider water, spruce forest on rolling ground
// (one instanced mesh: ~2,400 trees in one draw call) and blue hills far away, softened by the haze.
function backdrop(M) {
  const root = new THREE.Group();
  root.name = 'backdrop';
  const r = lcg(4711);
  const land = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  // forest floor and far hills: one ring of ground that starts flat and rises into hills
  const ring = new THREE.RingGeometry(70, 470, 96, 22);
  ring.rotateX(-Math.PI / 2);
  const pos = ring.attributes.position;
  const cols = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), d = Math.hypot(x, z);
    const hill = Math.max(0, (d - 190) / 280);
    const n = Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.017 - 0.4) + 0.5 * Math.sin(x * 0.047 + z * 0.039);
    pos.setY(i, -0.35 + hill * hill * (36 + 22 * n) + (d > 150 ? 1.5 * n : 0));
    const c = new THREE.Color(0x2f4a2a).lerp(new THREE.Color(0x4d6a7a), Math.min(1, hill * 1.2));
    cols.push(c.r, c.g, c.b);
  }
  ring.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  ring.computeVertexNormals();
  const ground = new THREE.Mesh(ring, land);
  ground.receiveShadow = false;
  root.add(ground);
  // the lake beyond the field: the canal goes on and widens into open water
  const lake = new THREE.Shape();
  const half = (x) => WATER_Z + Math.max(0, Math.abs(x) - 80) * 0.22 + 6 * Math.max(0, Math.sin(Math.abs(x) * 0.03 - 2.6));
  for (const sgn of [1, -1]) {
    const sh = new THREE.Shape();
    const xs = [];
    for (let x = 63.5; x <= 420; x += 6) xs.push(x);
    sh.moveTo(sgn * xs[0], -half(xs[0]));
    for (const x of xs) sh.lineTo(sgn * x, -half(x));
    for (const x of [...xs].reverse()) sh.lineTo(sgn * x, half(x) * (sgn > 0 ? 1.3 : 0.8));
    sh.closePath();
    const g = new THREE.ShapeGeometry(sh, 2);
    g.rotateX(-Math.PI / 2);
    worldUV(g, 7);
    const m = new THREE.Mesh(g, M.water);
    m.position.y = 0.055; m.renderOrder = 2;
    root.add(m);
  }
  void lake;
  // spruce forest: one tree shape (trunk + four tiers), instanced with scale, turn and shade
  const parts = [];
  const trunk = cyl(0.3, 4, 6); trunk.translate(0, 2, 0); setColor(trunk, 0x4a3a2a); parts.push(trunk);
  for (let i = 0; i < 4; i++) {
    const f = 1 - i / 4, cone = new THREE.ConeGeometry(2.6 * f + 0.6, 4.2, 8, 1);
    cone.translate(0, 3.2 + i * 2.3, 0);
    setColor(cone, (c, gx, gy) => c.set(0x2f4c2c).multiplyScalar(0.7 + 0.04 * gy));
    parts.push(cone);
  }
  const treeGeo = merge(parts.map((g) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) n.deleteAttribute(k); return n; }));
  const spots = [];
  const inLake = (x, z) => Math.abs(x) > 60 && Math.abs(z) < half(Math.max(64, Math.abs(x))) * (x > 0 ? 1.35 : 1.05) + 4;
  while (spots.length < 2400) {
    const a = r() * Math.PI * 2, d = 70 + Math.pow(r(), 0.7) * 190;
    const x = Math.cos(a) * d * 1.15, z = Math.sin(a) * d;
    if (Math.abs(x) < HX + 4 && Math.abs(z) < HZ + 4) continue;   // the field and its rim stay free
    if (inLake(x, z)) continue;
    if (r() < 0.12) continue;                                   // clearings
    spots.push([x, z]);
  }
  // Divide the horizon into sectors so each camera only submits trees
  // inside its frustum. Distant silhouettes use two open crowns.
  const bins = new Map();
  const farParts = [new THREE.CylinderGeometry(.35,.52,4,5,1,true).translate(0,2,0),
    new THREE.ConeGeometry(3.2,7.6,6,1,true).translate(0,5.25,0),
    new THREE.ConeGeometry(2.05,6.6,6,1,true).translate(0,9.12,0)];
  const distant = merge(farParts.map((g,i)=>setColor(g.toNonIndexed(),[0x483a30,0x294629,0x34582e][i])));
  const material = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.95});
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), at3 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  for (const [x,z] of spots) {
    const far = Math.hypot(x,z)>125;
    const id = Math.floor((Math.atan2(z,x)+Math.PI)*6/Math.PI)%12 + (far?12:0);
    if (!bins.has(id)) bins.set(id,[]);
    const k = .8+r()*.9;
    q.setFromAxisAngle(up,r()*6.28);
    sc.set(k*(.85+r()*.3),k,k*(.85+r()*.3));
    mtx.compose(at3.set(x,-.3,z),q,sc);
    const v=.72+r()*.5;
    col.setRGB(v*(.86+r()*.2),v,v*(.8+r()*.2));
    bins.get(id).push([mtx.clone(),col.clone()]);
  }
  for(const [id,trees] of bins) {
    const forest = new THREE.InstancedMesh(id>=12 ? distant : treeGeo,material,trees.length);
    forest.name='forest-sector';
    trees.forEach(([matrix,tint],i)=>{
      forest.setMatrixAt(i,matrix);
      forest.setColorAt(i,tint);
    });
    forest.computeBoundingSphere();
    root.add(forest);
  }
  root.traverse((o) => { o.userData.backdrop = true; });
  return root;
}

function groundColor(c, x, z) {
  const n = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  const k = n - Math.floor(n);
  const xn = z >= 0 ? x : -x;
  let base;
  if (Math.abs(z) < WATER_Z + 0.6) base = 0x3c5844;
  else if (Math.abs(z) < 8.2) base = 0x7d7a52;
  else if (xn < -30) base = 0x3e5230;
  else if (xn > 30) base = 0x7c8450;
  else if (Math.abs(z) > 30) base = 0x738444;
  else base = 0x668347;
  c.set(base).multiplyScalar(0.86 + k * 0.22);
  if (Math.abs(x) > HX + 2 || Math.abs(z) > HZ + 2) c.multiplyScalar(0.72);
}

function ground(K) {
  const g = new THREE.PlaneGeometry(176, 148, 96, 80);
  g.rotateX(-Math.PI / 2);
  worldUV(g, 4.5);
  setColor(g, (c, x, y, z) => groundColor(c, x, z));
  K.geo('grass', g);
}

function reeds(K) {
  const r = lcg(1777);
  for (const zs of [6.15, -6.15]) {
    for (let i = 0; i < 150; i++) {
      const x = -63 + r() * 126;
      const ax = Math.abs(x);
      if (ax < 4.7 || (ax > 48.3 && ax < 55.7) || (ax > 23.7 && ax < 40.3)) continue;
      const z = zs + (r() - 0.5) * 0.75;
      const h = 0.7 + r() * 1.1;
      const g = new THREE.ConeGeometry(0.035 + r() * 0.03, h, 3);
      g.translate(x, h / 2, z);
      addGeo(K, 'leaf', g, r() > 0.4 ? 0x6d7d43 : 0x8a8452, 0);
      if (r() > 0.72) {
        const tip = new THREE.CylinderGeometry(0.035, 0.05, 0.22, 4);
        tip.translate(x, h + 0.08, z);
        addGeo(K, 'bark', tip, 0x5e4631, 0.5);
      }
    }
  }
}

function bankHedges(K) {
  const segs = [[-64, -55.5], [-48.5, -40], [-24, -4.5], [4.5, 24], [40, 48.5], [55.5, 56.2], [61.2, 64]];
  for (const [a, b] of segs) {
    hedge(K, a, 6.8, b, 6.8, 1.75, 40 + a);
    for (let i = 0; i < 4; i++) boulder(K, a + (b - a) * (0.15 + i * 0.23), 6.15, 0.5, 0.4, 0.55, 90 + a + i, 0x777568);
  }
}

function waterMesh(M) {
  const shape = new THREE.Shape();
  // shape y is -z, turned into z by rotateX(-PI/2)
  shape.moveTo(-64, -WATER_Z); shape.lineTo(64, -WATER_Z); shape.lineTo(64, WATER_Z); shape.lineTo(-64, WATER_Z); shape.closePath();
  const g = new THREE.ShapeGeometry(shape, 10);
  g.rotateX(-Math.PI / 2);
  worldUV(g, 7);
  const mesh = new THREE.Mesh(g, M.water);
  mesh.position.y = 0.055;
  mesh.renderOrder = 2;
  mesh.receiveShadow = true;
  mesh.name = 'canal';
  return mesh;
}

function foamStrip(K, zs) {
  const r = lcg(515);
  for (const [a, b] of [[-64, -55.5], [-48.5, -40], [-24, -4.5], [4.5, 24], [40, 48.5], [55.5, 64]]) {
    for (let x = a; x < b; x += 5.5) {
      const w = Math.min(5.5, b - x);
      const g = new THREE.PlaneGeometry(w, 0.5 + r() * 0.3);
      g.rotateX(-Math.PI / 2);
      g.translate(x + w / 2, 0.065, zs + (r() - 0.5) * 0.12);
      addGeo(K, 'foam', g, 0xffffff, 1.5);
    }
  }
}

function powerLine(K) {
  // timber poles on both banks, three wires over the canal
  for (const z of [-9.2, 9.2]) {
    const g = cyl(0.17, 8.6, 8);
    g.translate(-11, 4.3, z);
    addGeo(K, 'wood', g, 0x6c563c, 1.5);
    K.round(-11, z, 0.18, 8.6);
    const arm = boxAt([-12.6, 7.55, z - 0.09], [-9.4, 7.75, z + 0.09], 1);
    addGeo(K, 'wood', arm, 0x7d6446, 1.5);
    for (const x of [-12.3, -11, -9.7]) {
      const ins = cyl(0.08, 0.22, 6);
      ins.translate(x, 7.86, z);
      addGeo(K, 'glass', ins, 0x9fb8b2, 0.6);
    }
  }
  for (const x of [-12.3, -11, -9.7]) {
    const sag = x === -11 ? 0.55 : 0.4;
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x,7.94,-9.2),
      new THREE.Vector3(x,7.94-2*sag,0), new THREE.Vector3(x,7.94,9.2));
    const g = new THREE.TubeGeometry(curve,16,0.023,5,false);
    addGeo(K, 'metal', g, 0x3a3730, 2);

  }
}
// ------------------------------------------------------------------ buildings
function roofX(K, x0, x1, z0, z1, eave, ridge, c = ROOF, over = 0.45) {
  if (!K.view) return;
  const zc = (z0 + z1) / 2, half = (z1 - z0) / 2 + over, rise = ridge - eave;
  const slope = Math.hypot(half, rise), ang = Math.atan2(rise, half);
  for (const s of [-1, 1]) {
    const g = new THREE.BoxGeometry(x1 - x0 + over * 2, 0.14, slope);
    g.rotateX(s * ang);
    g.translate((x0 + x1) / 2, (eave + ridge) / 2 + 0.04, zc + s * half / 2);
    addGeo(K, 'roof', g, c, 2);
  }
  for (const x of [x0 - over, x1 + over]) {
    const g = tri([x, eave, z0 - over], [x, eave, z1 + over], [x, ridge, zc], [x < (x0 + x1) / 2 ? -1 : 1, 0, 0]);
    addGeo(K, 'red', g, RED_D, 0);
  }
  // Light fascia and a weathered metal gutter under each eave.
  for(const z of [z0-over,z1+over]){
    box(K,[x0-over,eave-.15,z-.055],[x1+over,eave+.025,z+.055],'white',WHITE,{solid:false,uv:1});
    box(K,[x0-over,eave-.19,z-.07],[x1+over,eave-.13,z+.07],'metal',0x525c60,{solid:false});
  }
  // ridge board
  const rb = boxAt([x0 - over, ridge - 0.1, zc - 0.08], [x1 + over, ridge + 0.06, zc + 0.08], 1);
  addGeo(K, 'roof', rb, darken(c, 0.25), 1);
}

function roofZ(K, x0, x1, z0, z1, eave, ridge, c = ROOF, over = 0.45) {
  if (!K.view) return;
  const xc = (x0 + x1) / 2, half = (x1 - x0) / 2 + over, rise = ridge - eave;
  const slope = Math.hypot(half, rise), ang = Math.atan2(rise, half);
  for (const s of [-1, 1]) {
    const g = new THREE.BoxGeometry(slope, 0.14, z1 - z0 + over * 2);
    g.rotateZ(-s * ang);
    g.translate(xc + s * half / 2, (eave + ridge) / 2 + 0.04, (z0 + z1) / 2);
    addGeo(K, 'roof', g, c, 2);
  }
  for (const z of [z0 - over, z1 + over]) {
    const g = tri([x0 - over, eave, z], [x1 + over, eave, z], [xc, ridge, z], [0, 0, z < (z0 + z1) / 2 ? -1 : 1]);
    addGeo(K, 'red', g, RED_D, 0);
  }
  const rb = boxAt([xc - 0.08, ridge - 0.1, z0 - over], [xc + 0.08, ridge + 0.06, z1 + over], 1);
  addGeo(K, 'roof', rb, darken(c, 0.25), 1);
}

function windowZ(K, x, y, z, w, h, out = 1) {
  const f = 0.07;
  box(K, [x - w / 2, y - h / 2, z - f * 0.2], [x + w / 2, y + h / 2, z + f], 'white', WHITE, { solid: false, uv: 1 });
  box(K, [x - w / 2 + 0.09, y - h / 2 + 0.09, z + f], [x + w / 2 - 0.09, y + h / 2 - 0.09, z + f + 0.02], 'glass', 0x9db9b7, { solid: false, uv: 1 });
  box(K, [x - 0.04, y - h / 2, z + f + 0.01], [x + 0.04, y + h / 2, z + f + 0.045], 'white', WHITE, { solid: false, uv: 1 });
  box(K, [x - w / 2, y - 0.035, z + f + 0.01], [x + w / 2, y + 0.035, z + f + 0.045], 'white', WHITE, { solid: false, uv: 1 });
}

function windowX(K, x, y, z, w, h, out = 1) {
  const f = 0.07;
  box(K, [x - f * 0.2, y - h / 2, z - w / 2], [x + f, y + h / 2, z + w / 2], 'white', WHITE, { solid: false, uv: 1 });
  box(K, [x + f, y - h / 2 + 0.09, z - w / 2 + 0.09], [x + f + 0.02, y + h / 2 - 0.09, z + w / 2 - 0.09], 'glass', 0x9db9b7, { solid: false, uv: 1 });
  box(K, [x + f + 0.01, y - h / 2, z - 0.04], [x + f + 0.045, y + h / 2, z + 0.04], 'white', WHITE, { solid: false, uv: 1 });
  box(K, [x + f + 0.01, y - 0.035, z - w / 2], [x + f + 0.045, y + 0.035, z + w / 2], 'white', WHITE, { solid: false, uv: 1 });
}

function cottage(K, x0, z0, x1, z1, h = 2.7, ridge = 4.8, doorX = null, porch = false) {
  const t = 0.24;
  K = shell(K, porch ? 'villa' : 'guest', (x0 + x1) / 2, z0);
  const dx = doorX ?? (x0 + x1) / 2;
  K.box([x0, 0, z1 - t], [x1, h, z1], 'red', RED);
  K.box([x0, 0, z0], [x0 + t, h, z1], 'red', RED);
  K.box([x1 - t, 0, z0], [x1, h, z1], 'red', RED);
  K.box([x0, 0, z0], [dx - 0.6, h, z0 + t], 'red', RED);
  K.box([dx + 0.6, 0, z0], [x1, h, z0 + t], 'red', RED);
  box(K, [dx - 0.6, 2.15, z0], [dx + 0.6, h, z0 + t], 'red', RED, { solid: false });
  // white corner boards and eaves
  for (const x of [x0 + 0.08, x1 - 0.14]) for (const z of [z0 + 0.08, z1 - 0.14]) {
    box(K, [x, 0, z], [x + 0.14, h + 0.08, z + 0.14], 'white', WHITE, { solid: false, uv: 1 });
  }
  for (const z of [z0 - 0.08, z1 - 0.04]) box(K, [x0 - 0.08, h - 0.12, z], [x1 + 0.08, h + 0.06, z + 0.12], 'white', WHITE, { solid: false, uv: 1 });
  // door frame + plank door
  box(K, [dx - 0.7, 0, z0 - 0.06], [dx + 0.7, 2.25, z0 + 0.08], 'white', WHITE, { solid: false, uv: 1 });
  box(K, [dx - 0.53, 0.02, z0 - 0.13], [dx + 0.53, 2.08, z0 - 0.02], 'wood', 0x6f5237, { solid: false, uv: 1 });
  box(K, [dx - 0.05, 1.0, z0 - 0.18], [dx + 0.05, 1.08, z0 - 0.1], 'metal', 0xc9b27a, { solid: false });
  // windows
  windowZ(K, x0 + 2.1, 1.55, z0, 1.15, 1.15);
  windowZ(K, x1 - 2.15, 1.55, z0, 1.15, 1.15);
  windowZ(K, (x0 + x1) / 2, 1.55, z1 - 0.02, 1.0, 1.05, -1);
  windowX(K, x1, 1.55, (z0 + z1) / 2, 1.2, 1.15, 1);
  // interior floor
  patch(K, x0 + t, x1 - t, z0 + t, z1 - t, 0.02, 'wood', 0x8d7048);
  roofX(K, x0, x1, z0, z1, h, ridge, ROOF);
  // chimney
  box(K, [x1 - 2.5, ridge - 1.2, (z0 + z1) / 2 - 0.35], [x1 - 1.9, ridge + 0.85, (z0 + z1) / 2 + 0.35], 'white', 0xd8d2c2, { solid: false, uv: 1 });
  if (porch) {
    const pz0 = z0 - 1.8, pz1 = z0;
    box(K, [x0 + 1.1, 0.02, pz0], [x0 + 4.9, 0.08, pz1], 'wood', 0x9b7a4f, { solid: false, uv: 2 });
    for (const x of [x0 + 1.2, x0 + 4.8]) {
      post(K, x, pz0 + 0.25, 2.25, 0.08, 0x7d6242);
      box(K, [x - 0.28, 0.02, pz0 + 0.05], [x + 0.28, 1.12, pz0 + 0.55], 'white', WHITE, { solid: false, uv: 1 });
    }
    roofX(K, x0 + 1.0, x0 + 5.0, pz0 - 0.15, pz1, 2.25, 2.8, ROOF, 0.2);
    // porch rail
    for (const z of [pz0 + 0.4]) box(K, [x0 + 1.2, 0.95, z], [x0 + 3.2, 1.08, z + 0.1], 'wood', WOOD_L, { solid: false, uv: 1 });
  }
}

function dalaHorse(K, x, y, z, s = 1) {
  const b = (dx, dy, dz, w, h, d, c = 0xb23c2e) => {
    const g = boxAt([x + dx, y + dy, z + dz], [x + dx + w * s, y + dy + h * s, z + dz + d * s], 1);
    addGeo(K, 'paint', g, c, 0);
  };
  b(-0.5, 0.42, -0.16, 1.0, 0.42, 0.32);
  b(0.35, 0.75, -0.12, 0.3, 0.45, 0.24);
  b(0.6, 1.05, -0.1, 0.38, 0.24, 0.2);
  b(0.82, 1.02, -0.08, 0.16, 0.16, 0.16);
  for (const dx of [-0.42, -0.18, 0.24, 0.44]) b(dx, 0, -0.12, 0.12, 0.46, 0.12);
  b(-0.44, 1.28, -0.1, 0.5, 0.08, 0.08, 0xefe6cf);
  b(-0.06, 0.55, -0.18, 0.3, 0.16, 0.36, 0xefe6cf);
}

function barn(K) {
  const x0 = -18, x1 = -8, z0 = 37, z1 = 45, h = 4.6, ridge = 6.7, t = 0.3;
  const scene = K;
  K = shell(K, 'barn', -13, z0);
  // walls: big south door gap
  K.box([x0, 0, z1 - t], [x1, h, z1], 'red', RED_D);
  K.box([x0, 0, z0], [x0 + t, h, z1], 'red', RED_D);
  K.box([x1 - t, 0, z0], [x1, h, z1], 'red', RED_D);
  K.box([x0, 0, z0], [-14, 2.5, z0 + t], 'red', RED_D);
  K.box([-10.5, 0, z0], [x1, 2.5, z0 + t], 'red', RED_D);
  box(K, [-14, 2.5, z0], [-10.5, 3.1, z0 + t], 'red', RED_D, { solid: false });
  box(K, [-14, 2.5, z0 - 0.06], [-10.5, 3.15, z0 + 0.1], 'white', WHITE, { solid: false, uv: 1 });
  // white corners
  for (const x of [x0 + 0.08, x1 - 0.2]) for (const z of [z0 + 0.08, z1 - 0.18]) {
    box(K, [x, 0, z], [x + 0.2, h, z + 0.2], 'white', WHITE, { solid: false, uv: 1 });
  }
  for (const x of [-14.14,-10.36]) {
    box(K,[x-.09,0,z0-.09],[x+.09,2.52,z0],'white',WHITE,{solid:false});
    for(const y of [.42,2.04]) box(K,[x-.12,y,z0-.14],[x+.12,y+.09,z0-.095],'metal',0x434a4f,{solid:false});
  }
  for(const z of [38.8,40.8,42.8,44.5]) box(K,[-16.1,2.28,z-.075],[-8.3,2.45,z+.075],'wood',WOOD_D,{solid:false});
  const exterior = K;
  K = scene;
  // loft floor (under it stays walkable; the ramp comes up along the west wall)
  K.box([-16.05, 2.45, z0 + 0.35], [x1 - 0.3, 2.56, z1 - 0.35], 'wood', 0x7e623f, { seg: 2, uv: 2 });
  // solid timber posts carry the loft so it is not a free-floating head-height slab
  for (const z of [39.45, 42.25]) {
    K.box([-15.98, 0, z], [-15.8, 2.45, z + 0.18], 'wood', 0x6b5238, { uv: 1 });
  }
  // ramp: 51 shallow timber steps, each within the walk-up tolerance
  const steps = 51, zA = z0 + 1.6, zB = 44.55, rise = 2.56;
  for (let i = 0; i < steps; i++) {
    const za = zA + (zB - zA) * i / steps, zb = zA + (zB - zA) * (i + 1) / steps;
    const top = (rise * (i + 1)) / steps;
    K.box([-17.7, 0, za], [-16.1, top, zb + 0.015], 'wood', i % 2 ? 0x836746 : 0x775c3d, { uv: 1, kind: 'stair' });
  }
  // loft railing along the ramp side
  for (const z of [39, 41.5, 43.2]) post(K, -16.35, z, 3.28, 0.07, 0x6b5238);
  box(K, [-16.42, 3.28, 39], [-16.28, 3.4, 43.3], 'wood', WOOD_L, { solid: false, uv: 1 });
  K = exterior;
  // east hay door, loft rail and windows
  box(K, [x1 - t - 0.03, 2.65, 40.4], [x1 + 0.03, 4.25, 42.8], 'wood', 0x5b432c, { solid: false, uv: 1 });
  box(K, [x1 - 0.02, 2.6, 40.3], [x1 + 0.04, 4.3, 42.9], 'white', WHITE, { solid: false, uv: 1 });
  windowZ(K, -13, 3.4, z1 - 0.02, 0.9, 0.8, -1);
  K = scene;
  // interior: hay bales, beams, a hanging lantern
  for (const [x, z] of [[-12.2, 39.6], [-9.0, 38.8], [-11.4, 43.8]]) {
    const g = new THREE.BoxGeometry(1.2, 0.85, 0.9);
    g.translate(x, 0.45, z);
    addGeo(K, 'hay', g, HAY, 1.5);
    K.solid([x - 0.6, 0, z - 0.45], [x + 0.6, 0.9, z + 0.45], 'low');
  }
  for (let z = z0 + 1.5; z < z1; z += 2.1) {
    const beam = boxAt([x0 + 0.3, 2.3, z - 0.09], [x1 - 0.3, 2.42, z + 0.09], 1);
    addGeo(K, 'wood', beam, 0x5f4730, 2);
  }
  lantern(K, -13, 2.05, 39.8, 0.26, 0xffc06a);
  K = exterior;
  roofZ(K, x0, x1, z0, z1, h, ridge, ROOF);
  box(K, [x0 + 3.5, ridge - 1.0, z1 - 2.2], [x0 + 4.4, ridge + 0.7, z1 - 1.6], 'white', 0xd8d2c2, { solid: false, uv: 1 });
}

function mailbox(K, x, z) {
  post(K, x, z, 1.25, 0.08, 0x6b5238);
  box(K, [x - 0.28, 1.05, z - 0.4], [x + 0.28, 1.42, z + 0.4], 'paint', 0x2e6a52, { uv: 1 });
  const flag = boxAt([x + 0.3, 1.28, z - 0.03], [x + 0.34, 1.5, z + 0.34], 1);
  addGeo(K, 'paint', flag, 0xc8b23a, 0.5);
  K.solid([x - 0.28, 0, z - 0.4], [x + 0.28, 1.42, z + 0.4], 'low');
}

function gate(K, x, z, w = 3.6) {
  post(K, x - w / 2, z, 1.6, 0.12, 0x6b5238);
  post(K, x + w / 2, z, 1.6, 0.12, 0x6b5238);
  // the leaf stands open along the road
  const g = boxAt([x + w / 2, 0.2, z - 0.02], [x + w / 2 + w, 1.25, z + 0.06], 1);
  addGeo(K, 'wood', g, 0x8e744f, 1.2);
  for (let i = 1; i < 5; i++) {
    const b = boxAt([x + w / 2 + i * w / 5 - 0.04, 0.2, z - 0.02], [x + w / 2 + i * w / 5 + 0.04, 1.25, z + 0.1], 1);
    addGeo(K, 'wood', b, 0x775d3e, 1);
  }
  const brace = boxAt([x + w / 2, 0.65, z - 0.01], [x + w / 2 + w, 0.78, z + 0.09], 1);
  addGeo(K, 'wood', brace, 0x9b805a, 1);
}

function hayWagon(K, x, z) {
  if (K.model('sve_wagon', x, 0, z, villageRoles)) {
    K.solid([x - 1.55, 0, z - 0.9], [x + 1.55, 1.7, z + 0.9], 'tall');
    return;
  }
  const bed = boxAt([x - 1.5, 0.55, z - 0.8], [x + 1.5, 1.05, z + 0.8], 1);
  addGeo(K, 'wood', bed, 0x8a6c46, 1.5);
  for (const dx of [-1.15, 1.15]) for (const dz of [-0.82, 0.82]) {
    const wheel = new THREE.TorusGeometry(0.45, 0.08, 5, 10);
    wheel.rotateY(Math.PI / 2);
    wheel.translate(x + dx, 0.48, z + dz);
    addGeo(K, 'wood', wheel, 0x6b5238, 1);
  }
  for (let i = 0; i < 5; i++) {
    const g = new THREE.BoxGeometry(0.5, 0.55, 1.4);
    g.translate(x - 1.1 + i * 0.55, 1.35, z);
    addGeo(K, 'hay', g, HAY, 1.3);
  }
  K.solid([x - 1.55, 0, z - 0.9], [x + 1.55, 1.7, z + 0.9], 'tall');
}

// ------------------------------------------------------------------ crossings
// Both approaches rise by less than 10 cm per board. Leave a real opening
// beneath each span, including the collision geometry used by paint and sight.
function canalDeck(K,cx,half) {
  // Five collision shapes per span instead of a collision test per board.
  const center = cx ? 1.16 : half;
  if (!K.view) {
    for (const [a,b,w,slope] of [[-7.2,-2.4,half,.30],[-2.4,-1.9,center,.30],
      [-1.9,1.9,center,0],[1.9,2.4,center,-.30],[2.4,7.2,half,-.30]]) {
      const eave = .032+(7.2-Math.max(Math.abs(a),Math.abs(b)))*.30;
      K.solid([cx-w,eave-.17,a],[cx+w,eave+Math.abs(slope)*(b-a),b],'stair');
      const deck = K.occ.boxes.at(-1);
      deck.walkableDeck = true;
      if (slope) deck.slope = {axis:'z',pitch:slope*K.s,eave,thickness:.17};
    }
  } else {
    for (let i=0;i<72;i++) {
      const z = (i-36)*.2, d = Math.abs(z+.1);
      const top = .032 + Math.min(1.59,(7.2-d)*.30);
      const w = d<2.4 ? center : half;
      K.box([cx-w,top-.17,z],[cx+w,top,z+.2],'wood',i%3?0x99744f:0x805d40,{solid:false,uv:1.55});
    }
  }
  for(const s of [-1,1]) for(const side of [-1,1]) {
    const x = cx+side*half;
    if (cx) {
      K.solid([x-.12,0,s*5.4-3],[x+.12,2.61,s*5.4+3],'medium');
      K.occ.boxes.at(-1).slope={axis:'z',pitch:-s*.26*K.s,eave:1.05,thickness:2.61};
    } else {
      K.box([x-.128,-.05,s*5.4-3],[x+.128,1.58,s*5.4+3],'wood',0x77352d,{uv:1.8});
    }
  }
  for(const z of [-7,-2.65,2.65,7]) for(const side of [-1,1]){
    const x = cx+side*(half-.19);
    K.box([x-.13,-.25,z-.11],[x+.13,(8.4-Math.abs(z))*.26,z+.11],'wood',0x563623,{uv:1.4});
  }
}

function bridge(K) {
  const scene = K;
  const half = 3.35, z0 = -8.4, z1 = 8.4;
  canalDeck(K,0,half);
  K = shell(K, 'bridge', 0, 0, 1.56);
  // solid side walls / railings
  for (const s of [-1, 1]) {
    K.box([s * half - 0.14, 1.56, z0], [s * half + 0.14, 3.46, z1], 'wood', 0x7c6040, { uv: 1.5 });
    for (const z of [z0 + 0.4, -2.8, 2.8, z1 - 0.4]) post(K, s * half, z, 3.81, 0.11, 0x6b5238);
  }
  // portal frames and roof
  for (const z of [z0, z1]) {
    box(K, [-half - 0.2, 3.56, z - 0.16], [half + 0.2, 3.86, z + 0.16], 'wood', 0x7c6040, { solid: false, uv: 1.5 });
    box(K, [-half - 0.1, 3.86, z - 0.1], [half + 0.1, 4.06, z + 0.1], 'white', WHITE, { solid: false, uv: 1 });
  }
  roofZ(K, -half - 0.45, half + 0.45, z0 - 0.2, z1 + 0.2, 3.91, 4.91, ROOF, 0.25);
  for (const z of [-5.4, 5.4]) {
    for (const x of [-2.2, 2.2]) {
      const brace = boxAt([x - 0.06, 3.46, z - 0.06], [x + 0.06, 3.9, z + 0.06], 1);
      addGeo(K, 'wood', brace, 0x6b5238, 1);
    }
    if (scene.view) {
      addGeo(scene,'metal',cyl(.025,.25,6).translate(0,4.36,z),0x33291f,0);
      addGeo(scene,'glow',new THREE.SphereGeometry(.123,10,7).scale(1,1.32,1).translate(0,4.14,z),0xffcf82,0);
      addGeo(scene,'metal',cyl(.089,.057,8).translate(0,4.292,z),0x695133,0);
      scene.lamps.push({pos:V(0,4.14,z),color:0xffbe72,power:1.1,range:6,wrap:.4,los:false});
    }
  }
  // painted sign over each portal
  for (const z of [z0 - 0.24, z1 + 0.24]) {
    const g = panel(1.7, 0.55);
    g.translate(0, 4.28, z);
    addGeo(K, 'paint', g, 0x2e5d78, 0.8);
  }
}

function ford(K) {
  const r = lcg(733);
  patch(K, 24.2, 39.8, -5.7, 5.7, 0.02, 'gravel', 0x9d9988, 3.2);
  for (let i = 0; i < 18; i++) {
    const x = 25 + r() * 14, z = -4 + r() * 8;
    boulder(K, x, Math.abs(z-channel(x))<1.38 ? channel(x)-1.44 : z, 0.22 + r() * 0.3, 0.2 + r() * 0.25, 0.16 + r() * 0.14, 500 + i, 0x8b897c);
  }
  // islet with a willow, splitting the ford into two channels
  boulder(K, 28, 0, 2.1, 1.6, 1.0, 777, 0x7c7a6d);
  const tr = cyl(0.18, 4.2, 7);
  tr.translate(28, 2.1, 0);
  addGeo(K, 'bark', tr, 0x6a5138, 1);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.3, g = new THREE.IcosahedronGeometry(0.8, 0);
    g.scale(1.2, 0.75, 1.2);
    g.translate(28 + Math.cos(a) * 0.9, 3.4 + i * 0.18, Math.sin(a) * 0.9);
    addGeo(K, 'leaf', g, 0x7d8e4a, 2);
  }
  for (const x of [24.5, 39.5]) {
    post(K, x, 7.4, 1.8, 0.08, 0x8a5f3a);
    post(K, x, -7.4, 1.8, 0.08, 0x8a5f3a);
    const tip = boxAt([x - 0.12, 1.82, 7.3], [x + 0.12, 1.95, 7.5], 1);
    addGeo(K, 'paint', tip, 0xd8d6c6, 0.4);
  }
}

function jetty(K) {
  const cx = 52, w = 1.5;
  canalDeck(K,cx,w);
  const scene = K;
  K = shell(K, 'jetty', cx, 0);
  for (const [za, zb] of [[2.4, 8.4], [-8.4, -2.4]]) {
    for (const x of [cx-w,cx+w]) {
      for (let z=za;z<zb;z+=.5) {
        const h = (8.4-Math.abs(z+.25))*.26;
        K.box([x-.1,h,z],[x+.1,h+1.05,z+.5],'wood',0x7a5f40,{solid:false,uv:1.2});
      }
    }
  }
  rowboat(scene,cx+2.35,-4.15);
  rowboat(scene,cx+2.35,4.15);
  // arch over the landward end, red crayfish lanterns
  for (const x of [cx - 1.8, cx + 1.8]) post(K, x, 8.7, 2.5, 0.11, 0x6b5238);
  box(K, [cx - 2.0, 2.5, 8.58], [cx + 2.0, 2.75, 8.82], 'wood', 0x7a5f40, { solid: false, uv: 1.5 });
  K = scene;
  for (const x of [cx - 1.5, cx, cx + 1.5]) {
    const g = new THREE.SphereGeometry(0.12, 7, 6);
    g.translate(x, 2.38, 8.7);
    addGeo(K, 'glow', g, 0xff3a24, 0);
    K.lamps.push({ pos: V(x, 2.38, 8.7), color: 0xff5a38, power: 0.7, range: 4, wrap: 0.4, los: false });
  }
  // sauna on the bank at the jetty
  const sx0 = 56.6, sx1 = 60.8, sz0 = 6.6, sz1 = 10.2;
  const h = 2.25, t = 0.2;
  K = shell(K, 'sauna', (sx0 + sx1) / 2, sz0);
  K.box([sx0, 0, sz1 - t], [sx1, h, sz1], 'wood', 0x7d5a3a);
  K.box([sx0, 0, sz0], [sx0 + t, h, sz1], 'wood', 0x7d5a3a);
  K.box([sx1 - t, 0, sz0], [sx1, h, sz1], 'wood', 0x7d5a3a);
  K.box([sx0, 0, sz0], [sx0 + 1.0, h, sz0 + t], 'wood', 0x7d5a3a);
  K.box([sx0 + 2.4, 0, sz0], [sx1, h, sz0 + t], 'wood', 0x7d5a3a);
  box(K, [sx0 + 1.0, 1.95, sz0], [sx0 + 2.4, h, sz0 + t], 'wood', 0x6b4d33, { solid: false });
  roofX(K, sx0, sx1, sz0, sz1, h, 3.5, darken(ROOF, 0.1));
  box(K, [sx1 - 0.8, 2.6, sz1 - 0.8], [sx1 - 0.2, 3.8, sz1 - 0.2], 'rock', 0x77746a, { solid: false, uv: 1 });
  windowZ(K, sx0 + 0.7, 1.45, sz0 - 0.01, 0.65, 0.6, 1);
  K = scene;
  lantern(K, sx0 + 0.35, 1.9, sz0 - 0.25, 0.2, 0xffb45a);
  patch(K, sx0, sx1, sz0 - 1.2, sz0, 0.03, 'wood', 0x9a7b4e);
  // benches and a warm stove glow inside
  box(K, [sx0 + 0.5, 0.42, sz1 - 1.0], [sx0 + 3.2, 0.52, sz1 - 0.5], 'wood', 0xa38354, { solid: false, uv: 1 });
  box(K, [sx1 - 1.2, 0.1, sz0 + 0.7], [sx1 - 0.5, 0.85, sz0 + 1.4], 'metal', 0x3d3a36, { solid: false });
  K.lamps.push({ pos: V(sx1 - 0.8, 0.8, sz0 + 1.0), color: 0xff7a30, power: 0.8, range: 5, wrap: 0.4, los: false });
}

// ------------------------------------------------------------------ secrets
function secretTunnel(K) {
  const scene = K;
  K = shell(K, 'cellar', -19.5, 24);
  const exterior = K;
  // turf root cellar with a walk-in north mouth, and a stone slab under the road
  const x0 = -22, x1 = -17, z0 = 24, z1 = 30, h = 2.15;
  K.box([x0, 0, z0], [x0 + 0.3, h, z1], 'rock', 0x7b7668, { uv: 1.5 });
  K.box([x1 - 0.3, 0, z0], [x1, h, z1], 'rock', 0x7b7668, { uv: 1.5 });
  K.box([x0, 0, z0], [x0 + 1.0, h, z0 + 0.3], 'rock', 0x7b7668, { uv: 1.5 });
  K.box([x0 + 3.4, 0, z0], [x1, h, z0 + 0.3], 'rock', 0x7b7668, { uv: 1.5 });
  K.box([x0, 0, z1 - 0.3], [x0 + 1.0, h, z1], 'rock', 0x7b7668, { uv: 1.5 });
  K.box([x0 + 3.5, 0, z1 - 0.3], [x1, h, z1], 'rock', 0x7b7668, { uv: 1.5 });
  box(K, [x0 + 1.0, 1.95, z1 - 0.3], [x0 + 3.5, h, z1], 'rock', 0x7b7668, { solid: false });
  // close the slivers beside the hidden door
  K.box([x0 + 1.0, 0, z1 - 0.3], [-20.65, h, z1], 'rock', 0x7b7668, { uv: 1.5 });
  K.box([x0 + 3.5, 0, z1 - 0.3], [-18.35, h, z1], 'rock', 0x7b7668, { uv: 1.5 });
  // turf roof and mound
  K.box([x0 - 0.7, h, z0 - 0.4], [x1 + 0.7, h + 0.35, z1 + 0.5], 'leaf', 0x4e6336, { uv: 2.5 });
  for (let i = 0; i < 8; i++) {
    const g = new THREE.IcosahedronGeometry(0.8 + (i % 3) * 0.2, 1);
    g.scale(1.3, 0.5, 1.0);
    g.translate(x0 - 0.2 + (i % 4) * 1.4, h + 0.35, z0 + 0.2 + Math.floor(i / 4) * 4.8);
    addGeo(K, 'leaf', g, 0x56693a, 2);
  }
  K = scene;
  // stone stoop and open north mouth
  patch(K, x0 + 1.0, x0 + 3.5, z1, z1 + 1.2, 0.02, 'gravel', 0x918c78);
  for (const x of [x0 + 0.85, x0 + 3.55]) {
    const g = boxAt([x - 0.2, 0, z1 - 0.1], [x + 0.2, 2.05, z1 + 0.35], 1);
    addGeo(K, 'rock', g, 0x827d6e, 1);
  }
  // interior: shelves, barrels, root bundles
  box(K, [x0 + 0.35, 1.0, z0 + 0.7], [x0 + 0.75, 1.08, z1 - 0.6], 'wood', 0x6b5238, { solid: false, uv: 1 });
  for (let i = 0; i < 4; i++) {
    const g = new THREE.CylinderGeometry(0.24, 0.26, 0.5, 8);
    g.translate(x0 + 0.7, 1.3, z0 + 1.2 + i * 1.4);
    addGeo(K, 'paint', g, 0x7d5a38, 1);
  }
  K = exterior;
  // tunnel south, under the raised road
  const tx0 = -20.65, tx1 = -18.35, tz0 = 16.7, tz1 = 24.0;
  K.box([tx0 - 0.25, 0, tz0], [tx0, 2.15, tz1], 'rock', 0x6f6b60, { uv: 1.6 });
  K.box([tx1, 0, tz0], [tx1 + 0.25, 2.15, tz1], 'rock', 0x6f6b60, { uv: 1.6 });
  K.box([tx0 - 0.3, 2.15, tz0], [tx1 + 0.3, 2.4, tz1], 'rock', 0x716d61, { uv: 1.6 });
  K = scene;
  for (let z = tz0; z < tz1; z += 0.55) {
    const g = boxAt([tx0, 0.01, z], [tx1, 0.045, Math.min(tz1, z + 0.5)], 1);
    addGeo(K, 'gravel', g, 0x7d786a, 1.2);
  }
  // south exit: stone lintel on short jambs, and hiding bushes
  box(K, [tx0 - 0.35, 1.9, tz0 - 0.35], [tx1 + 0.35, 2.3, tz0], 'rock', 0x7c7769, { uv: 1.3 });
  K.box([tx0 - 0.35, 0, tz0 - 0.35], [tx0 - 0.15, 1.9, tz0], 'rock', 0x7c7769, { uv: 1.3 });
  K.box([tx1 + 0.15, 0, tz0 - 0.35], [tx1 + 0.35, 1.9, tz0], 'rock', 0x7c7769, { uv: 1.3 });
  hedge(K, tx0 - 1.4, tz0 - 0.4, tx0, tz0 - 1.6, 1.4, 611);
  // the lantern switch on a post by the cellar mouth
  post(K, -16.4, 30.1, 1.5, 0.09, 0x5f4933);
  K.addSwitch({ id: 'cellarLantern', box: [[-16.62, 0.92, 29.9], [-16.18, 1.32, 30.3]], look: 'lantern', triggers: ['cellarDoor'] });
  K.addPassage({ id: 'cellarDoor', door: [[-20.65, 0, 23.9], [-18.35, 2.03, 24.12]], motion: 'swing', hinge: [-20.65, 24.01], angle: -Math.PI / 2, openFor: 13, kind: 'tall' });
  // signs of digging
  boulder(K, -22.8, 27, 0.7, 0.6, 0.5, 622, 0x7e7a6c);
  boulder(K, -16.4, 26.2, 0.5, 0.4, 0.35, 623, 0x7e7a6c);
}

function trapPile(K) {
  // a stacked woodpile on a timber trestle over the east lane, pinned by a lever
  const cx = 21, cz = 14.1;
  for (const x of [18.5, 23.5]) {
    post(K, x, 15.4, 2.4, 0.12, 0x6b5238);
    post(K, x, 12.2, 2.4, 0.12, 0x6b5238);
    const beam = boxAt([x - 0.13, 2.3, 12.1], [x + 0.13, 2.5, 15.5], 1);
    addGeo(K, 'wood', beam, 0x7a5d3e, 1.5);
  }
  box(K, [18.4, 2.3, 15.35], [23.6, 2.5, 15.6], 'wood', 0x7a5d3e, { solid: false, uv: 1.5 });
  // ramp skids under the pile
  for (const x of [18.9, 20.5, 22.1]) {
    const g = new THREE.BoxGeometry(0.18, 0.12, 4.6);
    g.rotateX(0.16);
    g.translate(x, 2.1, 13.6);
    addGeo(K, 'wood', g, 0x6b5238, 1.2);
  }
  // warning: a red rag and a skull on the pin post
  const rag = boxAt([19.5, 1.1, 14.6], [19.72, 1.7, 14.9], 1);
  addGeo(K, 'fabric', rag, 0xc0392b, 0.5);
  // the pin switch (a lever on a post)
  post(K, 19.85, 14.75, 1.25, 0.09, 0x5f4933);
  K.addSwitch({ id: 'logPin', box: [[19.62, 0.55, 14.52], [20.08, 1.0, 14.98]], look: 'lever', triggers: ['logRoll'] });
  K.addTrap({ id: 'logRoll', area: [[18, 0, 8], [24, 2.5, 13.9]], pos: [21, 1.7, 14.1], kind: 'fall', warn: 1.2, cooldown: 32 });
  // scattered logs that explain the pile
  for (let i = 0; i < 4; i++) {
    const g = cyl(0.15, 1.7, 7);
    g.rotateZ(Math.PI / 2);
    g.translate(19 + i * 1.1, 0.16, 10.3 + (i % 2) * 0.5);
    addGeo(K, 'wood', g, 0x8a6a44, 1);
  }
  K.solid([18.3, 0, 10.0], [23.0, 0.35, 10.95], 'low');
}

// ------------------------------------------------------------------ farm, flank, decor
function farm(K) {
  barn(K);
  cottage(K, 4, 32, 13, 39, 2.75, 4.9, 8.2, true);
  cottage(K, -5, 42, 3, 47, 2.55, 4.6, -1.0, false);
  dalaHorse(K, 4.8, 1.02, 30.7, 1.15);
  mailbox(K, 15.6, 34.4);
  woodpile(K, -6.8, 35.6, 31);
  woodpile(K, 10.6, 30.2, 32, 2.2, 1.1, 1.15);
  hayBale(K, -3.4, 36.8, 33);
  hayBale(K, 1.8, 33.8, 34);
  hayWagon(K, 0, 28.2);
  const paddock = shell(K, 'paddock', 14, 28.6);
  gate(paddock, 14, 28.6, 3.4);
  // paddock with a rail fence east of the farm
  fence(paddock, 16, 30.5, 30, 30.5);
  fence(paddock, 16, 30.5, 16, 39.5);
  fence(paddock, 30, 30.5, 30, 39.5);
  fence(paddock, 16, 39.5, 26, 39.5);
  hayBale(K, 20.2, 34.2, 35);
  hayBale(K, 25.4, 36.8, 36);
  boulder(K, 28.2, 33.4, 1.1, 0.9, 0.8, 37, 0x858270);
  // farm boundary hedge, gate gaps at the lane and at the courtyard
  hedge(K, -24, 31.2, -2, 31.2, 1.8, 38);
  hedge(K, 2, 31.2, 12, 31.2, 1.8, 39);
  hedge(K, 16, 31.2, 24, 31.2, 1.8, 40);
  // crayfish lanterns over the courtyard and along the porch
  if (K.view) {
    addGeo(K,'wood',cyl(.063,3.32,8).translate(3.6,1.66,39.8),WOOD_D,1.6);
    addGeo(K,'metal',cyl(.086,.11,8).translate(3.6,3.29,39.8),0x876542,0);
  }
  stringLights(K, 3.6,3.19,39.8, 12.35,2.77,39, 10,0xff6035,.55);
  stringLights(K, -8,3.12,39.6, 3.6,3.19,39.8, 13,0xffaf50,.5);
  // flag pole by the barn
  const fp = cyl(0.07, 6.5, 6);
  fp.translate(-6.6, 3.25, 44.6);
  addGeo(K, 'white', fp, 0xe8e2d2, 1);
  K.round(-6.6, 44.6, 0.1, 6.5);
  const flag = new THREE.PlaneGeometry(1.5, 0.9, 4, 1);
  flag.translate(-5.85, 6.0, 44.6);
  addGeo(K, 'paint', flag, 0x2b5f9e, 0.5);
  // woodpile by the barn door, tools, a barrel
  woodpile(K, -16.8, 36.2, 41, 2.2, 1.0, 1.2);
  for (let i = 0; i < 2; i++) {
    const g = new THREE.CylinderGeometry(0.3, 0.34, 0.85, 9);
    g.translate(-9.6 + i * 1.1, 0.43, 36.4);
    addGeo(K, 'wood', g, 0x7a5e3c, 1.2);
  }
}

function forest(K) {
  const r = lcg(9101);
  let n = 0, guard = 0;
  while (n < 52 && guard++ < 600) {
    const x = -62 + r() * 31.5, z = 8.6 + r() * 37.2;
    if (Math.abs(z - 21) < 3.4 && x < -8) continue;
    if (Math.abs(x + 32) < 4.2 && z < 13) continue;
    if (Math.abs(x + 52) < 4.5 && z < 12) continue;
    if (Math.hypot(x + 36, z - 14) < 3.4) continue;
    if (Math.hypot(x + 25, z - 28) < 5) continue;
    tree(K, x, z, r() > 0.16 ? 'pine' : 'birch', 1000 + n);
    n++;
  }
  for (let i = 0; i < 26; i++) {
    const x = -62 + r() * 31, z = 9 + r() * 36;
    if (Math.abs(z - 21) < 2.8 || Math.hypot(x + 25, z - 28) < 4.5) continue;
    const g = new THREE.IcosahedronGeometry(0.55 + r() * 0.6, 0);
    g.scale(1.2, 0.7, 1.2);
    g.translate(x, 0.4, z);
    addGeo(K, 'leaf', g, 0x4b6634, 1.5);
  }
  // a path winding through the forest to the ford and the jetty link
  patch(K, -34.5, -29.5, 6, 15, 0.02, 'dirt', 0x7c6b4e);
  patch(K, -54.5, -49.5, 6, 11, 0.02, 'dirt', 0x7c6b4e);
  fallenTree(K, -40, 18, 5.5, true, 51);
  fallenTree(K, -52, 30, 4.5, true, 52);
  fallenTree(K, -37, 34, 4.2, true, 53);
  woodpile(K, -45, 26, 54, 2.4, 1.2, 1.2);
  woodpile(K, -57, 38, 55, 2.2, 1.1, 1.15);
  boulder(K, -34, 24, 1.5, 1.2, 1.5, 56, 0x7f7d70);
  boulder(K, -46, 12, 1.2, 1.0, 1.0, 57, 0x7f7d70);
  boulder(K, -59, 20, 1.8, 1.4, 1.7, 58, 0x777569);
  stump(K, -45, 10, 0.32, 59);
  moose(K, -36, 14.2);
}

function moose(K, x, z) {
  if (K.model('sve_moose', x, 0, z, villageRoles)) {
    K.solid([x - 1.35, 0, z - 0.7], [x + 1.4, 2.3, z + 0.7], 'tall');
    return;
  }
  const c = 0x5b4630;
  const body = boxAt([x - 1.25, 1.15, z - 0.55], [x + 1.0, 2.05, z + 0.55], 1);
  addGeo(K, 'bark', body, c, 1.5);
  const hump = boxAt([x - 0.25, 2.0, z - 0.45], [x + 0.6, 2.55, z + 0.45], 1);
  addGeo(K, 'bark', hump, darken(c, 0.1), 1.2);
  for (const [dx, dz] of [[-1.0, -0.45], [-1.0, 0.45], [0.65, -0.45], [0.65, 0.45]]) {
    const leg = boxAt([x + dx - 0.09, 0, z + dz - 0.09], [x + dx + 0.09, 1.15, z + dz + 0.09], 1);
    addGeo(K, 'bark', leg, c, 1);
  }
  const neck = boxAt([x + 0.95, 1.7, z - 0.28], [x + 1.45, 2.2, z + 0.28], 1);
  addGeo(K, 'bark', neck, c, 1);
  const head = boxAt([x + 1.35, 2.06, z - 0.22], [x + 1.95, 2.35, z + 0.22], 1);
  addGeo(K, 'bark', head, darken(c, 0.06), 1);
  for (const s of [-1, 1]) {
    const ant = new THREE.CylinderGeometry(0.035, 0.05, 0.75, 5);
    ant.rotateZ(0.5);
    ant.translate(x + 1.55, 2.55, z + s * 0.3);
    addGeo(K, 'white', ant, 0xd9d2bb, 0.6);
    const ant2 = new THREE.CylinderGeometry(0.03, 0.035, 0.4, 5);
    ant2.rotateX(s * 0.9);
    ant2.translate(x + 1.7, 2.85, z + s * 0.55);
    addGeo(K, 'white', ant2, 0xd9d2cc, 0.6);
  }
  K.solid([x - 1.35, 0, z - 0.7], [x + 1.4, 2.3, z + 0.7], 'tall');
}

function clearcut(K) {
  const r = lcg(9203);
  for (let i = 0; i < 26; i++) {
    const x = 31 + r() * 30, z = 8.5 + r() * 37;
    if (Math.hypot(x - 52, z - 4) < 5.5) continue;
    if (Math.hypot(x - 58.5, z - 8.4) < 4) continue;
    if (Math.hypot(x - 21, z - 14) < 3) continue;
    tree(K, x, z, 'birch', 1200 + i);
  }
  for (let i = 0; i < 34; i++) {
    const x = 31 + r() * 31, z = 8.5 + r() * 36;
    if (Math.hypot(x - 52, z - 4) < 4.5 || Math.hypot(x - 58.5, z - 8.4) < 3.5) continue;
    if (Math.hypot(x - 21, z - 14) < 2.5) continue;
    stump(K, x, z, 0.28 + r() * 0.2, 1300 + i);
  }
  // slash piles
  for (const [x, z] of [[34, 14], [44, 26], [57, 33], [38, 38], [61, 17]]) {
    const rr = lcg(x * 3 + z);
    for (let i = 0; i < 9; i++) {
      const g = cyl(0.09 + rr() * 0.08, 1.2 + rr() * 1.2, 6);
      g.rotateZ(Math.PI / 2 + (rr() - 0.5) * 0.9);
      g.rotateY(rr() * 3.14);
      g.translate(x + (rr() - 0.5) * 1.8, 0.3 + rr() * 0.7, z + (rr() - 0.5) * 1.5);
      addGeo(K, 'bark', g, 0x6b5138, 1);
    }
    K.solid([x - 1.4, 0, z - 1.2], [x + 1.4, 1.1, z + 1.2], 'low');
  }
  // lane cover
  woodpile(K, 35, 23.5, 61, 2.4, 1.2, 1.25);
  woodpile(K, 44, 18.5, 62, 2.2, 1.1, 1.15);
  woodpile(K, 58, 28, 63, 2.4, 1.15, 1.2);
  hayBale(K, 39, 28, 64);
  hayBale(K, 56, 21, 65);
  boulder(K, 46, 33, 1.7, 1.2, 1.8, 66, 0x848173);
  boulder(K, 55, 40, 1.4, 1.1, 1.2, 67, 0x848173);
  boulder(K, 37, 33, 1.1, 0.9, 0.9, 68, 0x7d7a6d);
  fallenTree(K, 61, 11, 4.2, true, 69);
  fallenTree(K, 43, 41, 3.8, false, 70);
  // low rock shelf above the east lane, climbable by a step
  boulder(K, 40.5, 20, 2.6, 2.0, 1.35, 71, 0x858375);
  boulder(K, 38.3, 20, 1.1, 0.9, 0.55, 72, 0x8b897a);
  boulder(K, 42.7, 20, 1.2, 0.9, 0.6, 73, 0x8b897a);
}

function boathouse(K) {
  const scene = K;
  K = shell(K, 'boathouse', -14, 8.4);
  const x0 = -16.5, x1 = -11.5, z0 = 8.4, z1 = 12.2, h = 2.7, t = 0.22;
  K.box([x0, 0, z1 - t], [x1, h, z1], 'red', RED_D);
  K.box([x0, 0, z0], [x0 + t, h, z1], 'red', RED_D);
  K.box([x1 - t, 0, z0], [x1, h, z1], 'red', RED_D);
  K.box([x0, 0, z0], [x0 + 1.1, h, z0 + t], 'red', RED_D);
  K.box([x0 + 3.6, 0, z0], [x1, h, z0 + t], 'red', RED_D);
  box(K, [x0 + 1.1, 2.25, z0], [x0 + 3.6, h, z0 + t], 'red', RED_D, { solid: false });
  roofX(K, x0, x1, z0, z1, h, 4.3, ROOF);
  windowZ(K, x1 - 1.1, 1.5, z0, 0.8, 0.8, 1);
  patch(K, x0 + 0.7, x1 - 0.7, 6, z0, 0.02, 'wood', 0x8d7048);
  const fallback = K === scene;
  K = scene;
  // slipway, overturned boat and fishing nets
  const boat = shell(K, 'dinghy', x0 + 1.8, 14.2);
  const hull = new THREE.CylinderGeometry(0.85, 0.3, 2.6, 7, 1, false, 0, Math.PI);
  hull.rotateZ(Math.PI / 2);
  hull.rotateY(0.3);
  hull.translate(x0 + 1.8, 0.5, 14.2);
  addGeo(boat, 'paint', hull, 0x3f6d78, 1.5);
  K.solid([x0 + 0.7, 0, 13.2], [x0 + 2.9, 1.1, 15.2], 'low');
  if (fallback && K.view) for (let i = 0; i < 4; i++) {
    const g = boxAt([x1 - 2.2 + i * 0.25, 1.2, z0 - 0.5], [x1 - 2.1 + i * 0.25, 2.0, z0 - 0.3], 1);
    addGeo(K, 'fabric', g, 0x9a8f74, 0.6);
  }
  lantern(K, x0 + 0.4, 1.8, z0 - 0.3, 0.22, 0xffb85e);
}

function angler(K) {
  const x = 59.5, z = 2.0;
  rowboat(K, x, z, true, 0x5b6d72);
  // seated figure and a rod bending over the water
  box(K, [x - 0.18, 0.62, z - 0.2], [x + 0.18, 1.22, z + 0.25], 'paint', 0x7b3f2c, { solid: false });
  const head = new THREE.SphereGeometry(0.16, 7, 6);
  head.translate(x, 1.38, z);
  addGeo(K, 'paint', head, 0xc79a76, 0);
  const hat = new THREE.CylinderGeometry(0.22, 0.22, 0.08, 8);
  hat.translate(x, 1.5, z);
  addGeo(K, 'paint', hat, 0xd7c48a, 0);
  const rod = new THREE.CylinderGeometry(0.02, 0.035, 2.6, 5);
  rod.rotateZ(-1.0);
  rod.translate(x + 1.15, 1.85, z);
  addGeo(K, 'wood', rod, 0x5b432c, 1);
  const line = new THREE.BoxGeometry(0.012, 1.4, 0.012);
  line.translate(x + 2.52, 1.15, z + 0.3);
  addGeo(K, 'metal', line, 0xd8d4c0, 0);
  const bobber = new THREE.SphereGeometry(0.07, 6, 5);
  bobber.translate(x + 2.52, 0.42, z + 0.3);
  addGeo(K, 'paint', bobber, 0xd44a30, 0);
}

function centralCover(K) {
  // sightline breaks on both sides of the bridge and along the centre lane
  boulder(K, 7.6, 12.2, 1.6, 1.2, 1.3, 81, 0x82806f);
  boulder(K, -7.2, 11.4, 1.3, 1.0, 1.0, 82, 0x82806f);
  boulder(K, 10.5, 17.5, 1.0, 0.8, 0.7, 83, 0x7b796b);
  boulder(K, -11.5, 16.5, 1.2, 0.9, 0.9, 84, 0x7b796b);
  tree(K, 6.5, 15.5, 'birch', 1401);
  tree(K, -6.8, 15.0, 'birch', 1402);
  tree(K, 9.5, 22.5, 'birch', 1403);
  tree(K, -9.0, 23.0, 'birch', 1404);
  woodpile(K, 4.2, 18.4, 85, 2.2, 1.0, 1.1);
  woodpile(K, -4.4, 18.6, 86, 2.2, 1.0, 1.1);
  hayBale(K, 13.4, 14.2, 87);
  hayBale(K, -13.8, 13.8, 88);
  fallenTree(K, 16.8, 24.5, 4.6, true, 89);
  fallenTree(K, -12.5, 24.2, 4.6, true, 90);
  // low field walls
  for (const [x, z] of [[15, 8.6], [-15.5, 8.8], [15.2, 27.5], [-15.2, 27.2]]) {
    for (let i = 0; i < 3; i++) boulder(K, x + i * 0.55 - 0.5, z, 0.45, 0.35, 0.5, 150 + i, 0x8a887a);
  }
}

function road(K) {
  // dirt road from the farm to the bridge, then across the raised tunnel bridge
  patch(K, 12.6, 15.4, 21, 36, 0.018, 'dirt', 0x8a7452, 2.2);
  patch(K, -8, 14, 19.8, 22.2, 0.018, 'dirt', 0x8a7452, 2.2);
  patch(K, -63, -31, 19.8, 22.2, 0.018, 'dirt', 0x8a7452, 2.2);
  const scene = K;
  K = shell(K, 'overpass', -19.5, 21);
  // the raised timber bridge over the root-cellar tunnel
  for (const [x0, x1, up] of [[-31, -23, true], [-16, -8, false]]) {
    const n = 48;
    for (let i = 0; i < n; i++) {
      const ta = i / n, tb = (i + 1) / n;
      const ya = up ? 2.4 * ta : 2.4 * (1 - tb);
      const yb = up ? 2.4 * tb : 2.4 * (1 - ta);
      const xa = x0 + (x1 - x0) * ta, xb = x0 + (x1 - x0) * tb;
      K.box([xa, 0, 19.8], [xb + 0.01, Math.max(ya, yb) + 0.05, 22.2], 'dirt', 0x8a7452, { uv: 2 });
    }
  }
  K.box([-23, 2.38, 19.8], [-16, 2.5, 22.2], 'wood', 0x8a6c46, { uv: 2 });
  for (const z of [19.75, 22.25]) {
    box(K, [-23, 2.5, z - 0.08], [-16, 3.35, z + 0.08], 'wood', 0x7a5f40, { solid: false, uv: 1.2 });
  }
  K = scene;
  // farm lane gate and fence along the road
  // wheel ruts
  for (const x of [13.25, 14.75]) patch(K, x - 0.16, x + 0.16, 22, 35.5, 0.032, 'dirt', 0x6e5a3f, 1.2);
  for (const z of [20.6, 21.4]) patch(K, -62, 13, z - 0.14, z + 0.14, 0.032, 'dirt', 0x6e5a3f, 1.2);
  // cross-links into both flanks
  patch(K, 2, 14, 11.7, 13.3, 0.02, 'dirt', 0x827050, 1.8);
  patch(K, 25, 63, 11.7, 13.3, 0.02, 'dirt', 0x827050, 1.8);
  patch(K, -63, -25, 25.7, 27.3, 0.02, 'dirt', 0x827050, 1.8);
  patch(K, 16, 63, 25.7, 27.3, 0.02, 'dirt', 0x827050, 1.8);
}

function layoutHalf(K) {
  bankHedges(K);
  reeds(K);
  farm(K);
  road(K);
  ford(K);
  jetty(K);
  secretTunnel(K);
  trapPile(K);
  maypole(K, -25, 28);
  boathouse(K);
  angler(K);
  forest(K);
  clearcut(K);
  centralCover(K);
  // link paths
  patch(K, -31, -25, 27.6, 28.4, 0.02, 'dirt', 0x827050, 1.5);
  patch(K, -24, -18, 27.6, 28.4, 0.02, 'dirt', 0x827050, 1.5);
}
// ------------------------------------------------------------------ map + view
const SPAWNS = [
  [-15.6, 41.4], [-12.4, 42.0], [-9.3, 40.3], [-6.0, 38.8],
  [-2.6, 40.4], [0.8, 40.9], [2.8, 40.9], [12.2, 40.4],
];
const ZERO = new THREE.Vector3(0, 0, 0);

export function createSweden() {
  const occ = new Occluders();
  occ.bounds = { minX: -64, maxX: 64, minZ: -48, maxZ: 48 };
  occ.waterAt = swedenWater;
  const secrets = new Secrets(occ);
  const K = new Kit(occ, false);
  K.secrets = secrets;
  K.lamps = [];
  for (const s of [1, -1]) { K.s = s; layoutHalf(K); }
  K.s = 1;
  bridge(K);
  powerLine(K);

  const spawns = [];
  for (const [x, z] of SPAWNS) {
    spawns.push({ team: 0, pos: new THREE.Vector3(x, 0, z), yaw: 0 });
    spawns.push({ team: 1, pos: new THREE.Vector3(-x, 0, -z), yaw: Math.PI });
  }
  spawns.forEach((s, i) => { s.index = i; });
  return {
    id: 'sweden',
    occluders: occ,
    shapes: [],
    spawns,
    field: { halfX: 64, halfZ: 48, wallH: 2.4 },
    secrets,
    waterAt: swedenWater,
  };
}

function secretDoorGeometry() {
  const g = boxAt([-20.65, 0, 23.93], [-18.35, 2.03, 24.09], 2);
  return g;
}

function trapPileGeometry() {
  const parts = [];
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 4; i++) {
      const g = cyl(0.17 + (i % 2) * 0.02, 2.5, 7).toNonIndexed();
      g.rotateZ(Math.PI / 2);
      g.translate((i % 2) * 0.1, -0.55 + j * 0.35, -0.75 + i * 0.5);
      setColor(g, 0x8a6a44);
      worldUV(g, 1.4);
      parts.push(g);
    }
  }
  const g = merge(parts);
  return g;
}

export function buildSwedenView(arena) {
  const M = swedenMaterials();
  const group = new THREE.Group();
  group.name = 'sweden-view';
  const scratch = new Occluders();
  scratch.bounds = arena?.occluders?.bounds ?? { minX: -64, maxX: 64, minZ: -48, maxZ: 48 };
  const K = new Kit(scratch, true);
  K.lamps = [];
  // the physics map already owns the secret definitions; the view only needs the colliders/geometry
  K.secrets = { addSwitch() {}, addPassage() {}, addTrap() {} };

  ground(K);
  K.model('sve_mill', 78, 0, 0, villageRoles, Math.PI / 2);
  for (const s of [1, -1]) { K.s = s; layoutHalf(K); }
  K.s = 1;
  bridge(K);
  powerLine(K);
  for (const z of [6.05, -6.05]) foamStrip(K, z);

  const ao = boxAO(scratch.boxes);
  const opts = {
    cast: { grass: false, dirt: false, gravel: false, glow: false, foam: false, pine:false, leaf:false },
    unlit: ['glow', 'foam'],
  };
  // trees and hedges stand inside their own hitboxes: box occlusion would turn them black, so
  // they get a light, even occlusion instead
  const silhouettes = K.b.groups.get('canopy');
  K.b.groups.delete('canopy');
  const veg = new Map();
  for (const k of ['pine', 'leaf']) if (K.b.groups.has(k)) { veg.set(k, K.b.groups.get(k)); K.b.groups.delete(k); }
  buildBuckets(group, K.b, M, { lamps: K.lamps, boxes: scratch.boxes, ao }, opts);
  // Cull trees by grove. A single map-wide canopy was submitted in full
  // even when a reflection face only saw one corner of the forest.
  const groves = new Map();
  for (const [material, list] of veg) for (const g of list) {
    const p = g.attributes.position;
    const i = Math.floor(p.getX(0) / 32), j = Math.floor(p.getZ(0) / 48);
    const id = Math.max(-2, Math.min(1, i)) * 2 + (j < 0 ? 0 : 1);
    if (!groves.has(id)) groves.set(id, new Map());
    const bin = groves.get(id);
    if (!bin.has(material)) bin.set(material, []);
    bin.get(material).push(g);
  }
  const leafLight = { lamps: K.lamps, boxes: scratch.boxes, ao: (x, y) => 0.62 + 0.3 * Math.min(1, y / 6) };
  // A low-resolution canopy for shadow depth and cubemap captures. Both
  // passes see the same silhouettes, and the main camera keeps the detailed foliage.
  const detailed = new THREE.Group();
  detailed.name = 'canopy-detail';
  const canopy = new THREE.Group();
  canopy.name = 'canopy-silhouette';
  group.add(detailed,canopy);
  for (const bin of groves.values()) {
    K.b.groups = bin;
    buildBuckets(detailed,K.b,M,leafLight,opts);
  }
  K.b.groups = new Map([['canopy',silhouettes]]);
  buildBuckets(canopy,K.b,M,leafLight,opts);
  const simple = canopy.children[0];
  simple.layers.set(2); // the sun camera already includes this layer
  const probeDetail = enabled => {
    detailed.visible = !enabled;
    if (enabled) simple.layers.enable(0);
    else simple.layers.disable(0);
  };

  // water and the shaded channel under the bridge
  const water = waterMesh(M);
  group.add(water);
  const sky = skyDome(M.sky, 440);   // beyond the forest that runs to the horizon
  group.add(sky);
  group.add(backdrop(M));

  // secrets: two swinging cellar doors, two lantern switches and two log piles
  const sv = new SecretsView(arena.secrets);
  const rolls = [];
  for (const s of [1, -1]) {
    const sfx = s === 1 ? '' : '-s';
    const door = new THREE.Mesh(secretDoorGeometry(), M.door);
    if (s < 0) door.geometry.rotateY(Math.PI);
    door.name = 'secret_cellarDoor' + sfx;
    door.castShadow = true;
    door.receiveShadow = true;
    group.add(door);
    sv.passage('cellarDoor' + sfx, door);

    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(0.105, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffc477, toneMapped: false }),
    );
    glow.name = 'glow_cellarLantern' + sfx;
    glow.position.set(-16.4 * s, 1.12, 30.1 * s);
    group.add(glow);
    sv.glow('cellarLantern' + sfx, glow);

    const pile = new THREE.Mesh(trapPileGeometry(), M.logs);
    if (s < 0) pile.geometry.rotateY(Math.PI);
    pile.name = 'trap_logRoll' + sfx;
    pile.position.set(21 * s, 2.77, 14.1 * s);
    pile.castShadow = true;
    group.add(pile);
    sv.trap('logRoll' + sfx, pile, { drop: 2.2 });
    rolls.push({ id: 'logRoll' + sfx, mesh: pile, dir: -s, baseZ: 14.1 * s });
  }

  const baseUpdate = sv.update.bind(sv);
  sv.update = (secrets, time) => {
    baseUpdate(secrets, time);
    for (const it of rolls) {
      const t = secrets.get(it.id);
      if (!t) continue;
      if (t.warnUntil > time) {
        it.mesh.rotation.x = Math.sin(time * 26) * 0.03;
      } else if (t.cdUntil > time) {
        const since = time - (t.cdUntil - t.cooldown);
        const k = Math.min(1, Math.max(0, since) / 0.9, (t.cdUntil-time)/2);
        it.mesh.position.z = it.baseZ + it.dir * k * 2.5;
        it.mesh.rotation.x = it.dir * k * 3.4;
      } else {
        it.mesh.rotation.x = 0;
      }
    }
  };

  const env = {
    fog: { color: 0xc3d5e4, near: 28, far: 222 },   // light haze: the far forest turns blue
    background: 0xbcd3e6,
    exposure: 1.05,
    hemi: { sky: 0xbad7ff, ground: 0x9ca669, intensity: 1.24 },
    sun: {
      color: 0xfff0d4,
      intensity: 3.6,
      dir: SUN_DIR.clone(),
      dist: 180,
      box: [-84, 84, 66, -66],
      near: 10,
      far: 240,
      bias: -0.0004,
      normalBias: 0.025,
      needsShadow: true,
      key: true,
    },
    fill: { color: 0x9fb3b8, intensity: 0.32, pos: [45, 38, -65] },
    lamps: K.lamps.slice(0, 6).map((l) => ({
      pos: l.pos.clone(), color: l.color, intensity: l.power * 9, dist: l.range,
    })),
    far: 480,
  };

  const updateBoat = kayakView(group);
  function update(dt, t, camera, sim) {
    updateBoat(t,sim?.kayak);
    if (M.water.map) {
      M.water.map.offset.x = (t * 0.006) % 1;
      M.water.map.offset.y = (t * 0.0025) % 1;
    }
    // Game.render updates secretsView once after this callback.
  }

  group.userData = {
    env,
    probeDetail,
    sunDir: SUN_DIR.clone(),
    sky,
    field: arena?.field ?? { halfX: 64, halfZ: 48, wallH: 2.4 },
    paintable: [M.grass, M.dirt, M.gravel],
    update,
    secretDoor: rolls.length ? rolls[0].mesh : null,
    secretsView: sv,
    lampSpots: K.lamps.map((l) => l.pos.clone()),
    water,
  };
  return group;
}

export default createSweden;
