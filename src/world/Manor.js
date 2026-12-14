// BLACKWOOD MANOR: a walled manor estate at night in a thunderstorm (110 x 88 m, dark, 8-12 players).
// The mansion at the centre is the hero: a walkable ground floor (great hall with a grand staircase,
// library, dining room, kitchen, conservatory), an upstairs gallery round an open atrium and a wine
// cellar under the whole house, reached by a real staircase in the kitchen. The garden has a hedge
// maze, a fountain parterre, a pavilion, a graveyard with a mausoleum, a greenhouse, a coach house
// (remise) and a gatehouse. Everything is point-symmetric: each piece is written once in north-half
// coordinates and the Kit mirrors it for the south half.
// Secret passages (Secrets API): a fireplace back that sinks, a bookcase that slides into the wall,
// a gallery painting that slides aside and a wine-cellar tunnel to a garden grotto. Two traps:
// the hall chandelier (falls) and the cellar barrels (burst). Easter eggs: a suit of armour that
// turns its head, a piano that plays by itself, lightning that really lights the whole scene.
import * as THREE from 'three';
import { modelGroup } from './ModelLib.js';
import { Occluders } from './Occluders.js';
import { Secrets } from './Secrets.js';
import { furnishManor, manorFabrics } from './ManorInterior.js';
import { SecretsView } from './SecretsView.js';
import { Kit, face, tri, panel, turn, buildBuckets, skyDome, weather, boxAO, colored } from './MapKit.js';
import { backdrop, treeShape } from './Backdrop.js';
import { boxAt, worldUV, setColor, canvasTexture, lcg } from './ViewKit.js';
import { bakeLight, bakedMaterial } from './BakedLight.js';

export const MANOR_META = { id: 'manor', name: 'BLACKWOOD MANOR', tag: 'Manor at night in a thunderstorm', dark: true, large: true };

export const HX = 55, HZ = 44;
const DECK = 4.3, WING = 8.3, RIDGE = 13.2, CELLAR = -2.4;

// Palette
const P = {
  plaster: 0xcfc4b2, plasterDark: 0x9d9282, stone: 0xb4ab9c, stoneDark: 0x857c6e, marble: 0xe4ddcc,
  parquet: 0x8a6a4a, wood: 0x5c3f2c, woodDark: 0x3c2a1e, roof: 0x3e4650, brick: 0x6a4038,
  hedge: 0x27402a, leaf: 0x2e4a2c, grass: 0x2c3a26, gravel: 0x6e6a60, iron: 0x2b2f34,
  gold: 0xc8a45a, cloth: 0x6e2226, carpet: 0x5c1e24, fire: 0xffb050,
};

// ------------------------------------------------------------------ painted textures
function textures() {
  const T = {};
  const noise = (g, w, h, r, n, cols, a0, a1, sz) => {
    for (let i = 0; i < n; i++) {
      g.globalAlpha = a0 + r() * (a1 - a0);
      g.fillStyle = cols[(r() * cols.length) | 0];
      const s = 1 + r() * sz;
      g.fillRect(r() * w, r() * h, s, s);
    }
    g.globalAlpha = 1;
  };
  T.plaster = canvasTexture(256, 256, (g, w, h) => {
    const r = lcg(11);
    g.fillStyle = '#8b8072'; g.fillRect(0, 0, w, h);
    noise(g, w, h, r, 5200, ['#7d7264', '#958a7a', '#847a6b', '#6f6558', '#9c9181'], 0.18, 0.55, 3);
    for (let i = 0; i < 9; i++) { g.globalAlpha = 0.07 + r() * 0.05; g.fillStyle = '#3e362c'; g.fillRect(0, i * 29 + r() * 8, w, 1 + r() * 3); }
    g.globalAlpha = 0.12; g.fillStyle = '#4a4234'; g.fillRect(0, h * 0.72, w, h * 0.28); g.globalAlpha = 1;
  });
  T.stone = canvasTexture(256, 256, (g, w, h) => {
    const r = lcg(12);
    g.fillStyle = '#8e8678'; g.fillRect(0, 0, w, h);
    const rowH = 42;
    for (let y = 0, row = 0; y < h; y += rowH, row++) {
      const off = row % 2 ? 34 : 0;
      for (let x = -off; x < w; x += 68) {
        g.fillStyle = ['#948c7d', '#8a8274', '#9c9484', '#847c6e'][(r() * 4) | 0];
        g.fillRect(x + 2, y + 2, 64, rowH - 4);
        g.globalAlpha = 0.12; g.fillStyle = '#2f2a22'; g.fillRect(x + 62, y + 2, 3, rowH - 4); g.globalAlpha = 1;
      }
      g.globalAlpha = 0.35; g.fillStyle = '#5a5246'; g.fillRect(0, y, w, 2); g.globalAlpha = 1;
    }
    noise(g, w, h, r, 2600, ['#6f685c', '#a49c8c'], 0.06, 0.2, 2);
  });
  T.marble = canvasTexture(256, 256, (g, w, h) => {
    const r = lcg(13);
    g.fillStyle = '#ddd6c6'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 22; i++) {
      g.strokeStyle = i % 3 ? 'rgba(120,118,110,0.22)' : 'rgba(90,88,82,0.35)';
      g.lineWidth = 0.6 + r() * 1.6; g.beginPath();
      let x = r() * w, y = 0; g.moveTo(x, y);
      for (; y < h; y += 14) { x += (r() - 0.5) * 22; g.lineTo(x, y); }
      g.stroke();
    }
    noise(g, w, h, r, 1400, ['#cfc8b8', '#eee7d6'], 0.08, 0.3, 2);
  });
  T.parquet = canvasTexture(256, 256, (g, w, h) => {
    const r = lcg(14);
    g.fillStyle = '#6e5238'; g.fillRect(0, 0, w, h);
    for (let row = 0; row < 8; row++) {
      const y = row * 32;
      for (let x = -((row * 37) % 96); x < w; x += 96) {
        g.fillStyle = ['#7d5c3e', '#745538', '#846242', '#6a4c33'][(r() * 4) | 0];
        g.fillRect(x + 1, y + 1, 94, 30);
        g.globalAlpha = 0.18; g.fillStyle = '#2e2015'; g.fillRect(x, y, 96, 2); g.globalAlpha = 1;
      }
    }
    noise(g, w, h, r, 1200, ['#5a4028', '#8a6848'], 0.08, 0.2, 2);
  });
  T.carpet = canvasTexture(128, 128, (g, w, h) => {
    const r = lcg(15);
    g.fillStyle = '#4a161c'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#9c7434'; g.lineWidth = 3; g.strokeRect(6, 6, w - 12, h - 12);
    g.strokeStyle = '#6d2428'; g.lineWidth = 2;
    for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(w / 2, h / 2, 14 + i * 10, 0, 6.3); g.stroke(); }
    noise(g, w, h, r, 1800, ['#3a1014', '#5c1e26', '#7a2a30'], 0.2, 0.5, 2);
  });
  T.roof = canvasTexture(128, 128, (g, w, h) => {
    const r = lcg(16);
    g.fillStyle = '#3a424c'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) for (let x = -((y / 16) % 2 ? 12 : 0); x < w; x += 24) {
      g.fillStyle = ['#414a55', '#39414b', '#4a535e', '#333b44'][(r() * 4) | 0];
      g.fillRect(x + 1, y + 1, 22, 14);
    }
    noise(g, w, h, r, 900, ['#2b323a', '#566270'], 0.1, 0.3, 2);
  });
  T.brick = canvasTexture(128, 128, (g, w, h) => {
    const r = lcg(17);
    g.fillStyle = '#5a3a32'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) for (let x = -((y / 16) % 2 ? 16 : 0); x < w; x += 32) {
      g.fillStyle = ['#6a4438', '#5e3c32', '#744a3c', '#523228'][(r() * 4) | 0];
      g.fillRect(x + 1, y + 1, 30, 14);
    }
  });
  T.hedge = canvasTexture(128, 128, (g, w, h) => {
    const r = lcg(18);
    g.fillStyle = '#1f3522'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = ['#2a4a2c', '#213c24', '#37603a', '#182c1b', '#44703f'][(r() * 5) | 0];
      g.globalAlpha = 0.5 + r() * 0.5;
      const x = r() * w, y = r() * h, a = r() * 6.3, s = 2 + r() * 4;
      g.beginPath(); g.ellipse(x, y, s, s * 0.55, a, 0, 6.3); g.fill();
    }
    g.globalAlpha = 1;
  });
  T.grass = canvasTexture(256, 256, (g, w, h) => {
    const r = lcg(19);
    g.fillStyle = '#28331f'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 7000; i++) {
      g.strokeStyle = ['#31401f', '#22301c', '#3b4a24', '#1c2816', '#44522a'][(r() * 5) | 0];
      g.globalAlpha = 0.3 + r() * 0.5; g.lineWidth = 1;
      const x = r() * w, y = r() * h;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 3, y - 2 - r() * 4); g.stroke();
    }
    g.globalAlpha = 1;
  });
  T.gravel = canvasTexture(128, 128, (g, w, h) => {
    const r = lcg(20);
    g.fillStyle = '#4e4a42'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1600; i++) {
      g.fillStyle = ['#6e6a60', '#5c584e', '#7c786c', '#46423a', '#88847a'][(r() * 5) | 0];
      g.globalAlpha = 0.5 + r() * 0.4;
      const x = r() * w, y = r() * h, s = 1 + r() * 3;
      g.beginPath(); g.ellipse(x, y, s, s * 0.7, r() * 3, 0, 6.3); g.fill();
    }
    g.globalAlpha = 1;
  });
  T.wood = canvasTexture(128, 128, (g, w, h) => {
    const r = lcg(21);
    g.fillStyle = '#987454'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 22) {
      g.fillStyle = ['#ad845d', '#a27952', '#bc9063'][(r() * 3) | 0];
      g.fillRect(0, y + 1, w, 20);
      g.globalAlpha = 0.3; g.fillStyle = '#2a1c12'; g.fillRect(0, y, w, 2); g.globalAlpha = 1;
    }
    for (let i = 0; i < 220; i++) { g.globalAlpha = 0.1 + r() * 0.12; g.fillStyle = '#2a1c12'; g.fillRect(r() * w, r() * h, 8 + r() * 30, 1); }
    g.globalAlpha = 1;
  });
  T.window = canvasTexture(128, 192, (g, w, h) => {
    // Warm frosted panes behind gathered velvet curtains, with rain trails on the outside.
    const r = lcg(49), light = g.createRadialGradient(w / 2, h * 0.62, 4, w / 2, h * 0.55, h * 0.64);
    light.addColorStop(0, '#fff3be'); light.addColorStop(0.35, '#d88944');
    light.addColorStop(0.7, '#884033'); light.addColorStop(1, '#212339');
    g.fillStyle = light; g.fillRect(0, 0, w, h);
    for (const side of [0, 1]) {
      g.save();
      if (side) { g.translate(w, 0); g.scale(-1, 1); }
      for (let i = 0; i < 6; i++) {
        g.fillStyle = i % 2 ? '#351c27' : '#582430';
        g.beginPath(); g.moveTo(0, 0); g.lineTo(55 - i * 8, 0);
        g.quadraticCurveTo(45 - i * 7, 74, 16 - i * 3, 118);
        g.lineTo(34 - i * 6, h); g.lineTo(0, h); g.fill();
      }
      g.fillStyle = '#a36a39'; g.fillRect(0, 115, 18, 5);
      g.restore();
    }
    g.fillStyle = 'rgba(220,230,255,0.13)';
    for (let i = 0; i < 145; i++) g.fillRect(r() * w, r() * h, 1, 1 + r() ** 3 * 18);
    g.strokeStyle = '#1b141c'; g.lineWidth = 4;
    g.strokeRect(1, 1, w - 2, h - 2);
    for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(i * w / 4, 0); g.lineTo(i * w / 4, h); g.stroke(); }
    for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(0, i * h / 6); g.lineTo(w, i * h / 6); g.stroke(); }
  });
  T.water = canvasTexture(128, 128, (g, w, h) => {
    const r = lcg(22);
    g.fillStyle = '#0e2228'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      g.strokeStyle = `rgba(120,190,210,${0.05 + r() * 0.12})`; g.lineWidth = 1 + r() * 2;
      const y = r() * h; g.beginPath(); g.moveTo(-4, y);
      for (let x = 0; x <= w + 4; x += 8) g.lineTo(x, y + Math.sin(x * 0.2 + i) * 2);
      g.stroke();
    }
  });
  T.dot = canvasTexture(32, 32, (g, w, h) => {
    const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,240,190,0.7)'); gr.addColorStop(1, 'rgba(255,220,150,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  // portraits / landscapes atlas: 4 x 2 cells of 256 px
  T.art = canvasTexture(1024, 512, (g) => {
    const r = lcg(23);
    g.fillStyle = '#161210'; g.fillRect(0, 0, 1024, 512);
    const cells = [[0, 0], [256, 0], [512, 0], [768, 0], [0, 256], [256, 256], [512, 256], [768, 256]];
    cells.forEach(([x0, y0], i) => {
      g.save(); g.beginPath(); g.rect(x0 + 8, y0 + 8, 240, 240); g.clip();
      if (i < 4) {   // portraits
        const bg = ['#2a1c14', '#1c2026', '#241a1a', '#20261c'][i];
        g.fillStyle = bg; g.fillRect(x0, y0, 256, 256);
        const gr = g.createRadialGradient(x0 + 128, y0 + 96, 12, x0 + 128, y0 + 128, 150);
        gr.addColorStop(0, 'rgba(190,160,110,0.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.fillRect(x0, y0, 256, 256);
        g.fillStyle = ['#3a2a20', '#2c3038', '#362626', '#2e3428'][i];
        g.beginPath(); g.moveTo(x0 + 52, y0 + 256); g.quadraticCurveTo(x0 + 76, y0 + 168, x0 + 128, y0 + 168);
        g.quadraticCurveTo(x0 + 180, y0 + 168, x0 + 204, y0 + 256); g.closePath(); g.fill();   // shoulders
        g.fillStyle = '#c9a27c'; g.beginPath(); g.ellipse(x0 + 128, y0 + 116, 40, 52, 0, 0, 6.3); g.fill();
        g.fillStyle = '#b28a66'; g.beginPath(); g.ellipse(x0 + 128, y0 + 128, 40, 40, 0, 0, Math.PI); g.fill();
        g.fillStyle = '#1c1410'; g.fillRect(x0 + 100, y0 + 104, 12, 5); g.fillRect(x0 + 144, y0 + 104, 12, 5);
        g.fillStyle = '#7a4a3a'; g.fillRect(x0 + 118, y0 + 144, 20, 3);
        g.fillStyle = ['#d8cdb8', '#8c6a3c', '#6a2a24', '#3c4a3a'][i];   // cravat / collar
        g.beginPath(); g.moveTo(x0 + 100, y0 + 186); g.lineTo(x0 + 156, y0 + 186); g.lineTo(x0 + 128, y0 + 218); g.closePath(); g.fill();
        g.fillStyle = '#e8dcc0'; g.font = '11px serif'; g.fillText(['LORD BLACKWOOD', 'LADY BLACKWOOD', 'THE FOUNDER', 'THE HUNTSMAN'][i], x0 + 70, y0 + 238);
      } else {       // landscapes
        const sky = g.createLinearGradient(0, y0, 0, y0 + 256);
        sky.addColorStop(0, ['#2a3a52', '#3a2e26', '#1a2a2e', '#241a2a'][i - 4]);
        sky.addColorStop(1, ['#7a6a4a', '#8a6a3a', '#5a6a52', '#4a3a52'][i - 4]);
        g.fillStyle = sky; g.fillRect(x0, y0, 256, 256);
        g.fillStyle = 'rgba(240,230,190,0.7)'; g.beginPath(); g.arc(x0 + 190, y0 + 58, 14, 0, 6.3); g.fill();
        g.fillStyle = ['#1e2a24', '#2a2018', '#20281e', '#1e1a24'][i - 4];
        g.beginPath(); g.moveTo(x0, y0 + 180);
        for (let x = 0; x <= 256; x += 16) g.lineTo(x0 + x, y0 + 168 + r() * 30);
        g.lineTo(x0 + 256, y0 + 256); g.lineTo(x0, y0 + 256); g.closePath(); g.fill();
        g.fillStyle = 'rgba(90,120,90,0.4)'; g.fillRect(x0, y0 + 210, 256, 46);
        g.fillStyle = '#e8dcc0'; g.font = '10px serif';
        g.fillText(['THE LAKE AT DUSK', 'THE OLD OAK', 'THE HERON', 'MIDSUMMER'][i - 4], x0 + 72, y0 + 246);
      }
      g.restore();
    });
  });
  T.sky = canvasTexture(1024, 512, (g, w, h) => {
    const r = lcg(24);
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#02040a'); gr.addColorStop(0.55, '#0a1020'); gr.addColorStop(0.8, '#121a28'); gr.addColorStop(1, '#0a0e16');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 240; i++) { g.fillStyle = `rgba(200,215,255,${0.15 + r() * 0.5})`; g.fillRect(r() * w, r() * h * 0.7, 1 + r(), 1 + r()); }
    // Stretch horizontally at altitude to keep the crescent round on the dome.
    g.save(); g.translate(740, 164); g.scale(1.18, 1);
    const mg = g.createRadialGradient(0, 0, 4, 0, 0, 115);
    mg.addColorStop(0, 'rgba(220,230,255,0.55)'); mg.addColorStop(0.2, 'rgba(180,200,240,0.2)'); mg.addColorStop(1, 'rgba(120,150,200,0)');
    g.fillStyle = mg; g.fillRect(-115, -115, 230, 230);
    g.fillStyle = '#dfe8ff'; g.beginPath(); g.arc(0, 0, 16, 0, 6.3); g.fill();
    g.fillStyle = '#324361'; g.beginPath(); g.arc(-5, -4, 15, 0, 6.3); g.fill();
    g.restore();
    // Ragged cloud banks with a pale rim above each dark core, wrapped over the seam.
    for (let i = 0; i < 135; i++) {
      const cx = r() * w, cy = 35 + r() * 215, rw = 35 + r() * 125, rh = 7 + r() * 23;
      for (const x of [cx - w, cx, cx + w]) {
        if (x + rw < 0 || x - rw > w) continue;
        g.save(); g.translate(x, cy); g.scale(rw, rh);
        const cg = g.createRadialGradient(0, 0.3, 0, 0, 0, 1);
        cg.addColorStop(0, 'rgba(7,12,24,0.85)'); cg.addColorStop(0.68, 'rgba(78,100,141,0.30)'); cg.addColorStop(1, 'rgba(78,100,141,0)');
        g.fillStyle = cg; g.fillRect(-1, -1, 2, 2); g.restore();
      }
    }
  });
  return T;
}

const MATS = new WeakMap();
function manorMaterials() {
  if (MATS.has(manorMaterials)) return MATS.get(manorMaterials);
  const T = {...textures(),...manorFabrics()};
  const std = (o) => bakedMaterial(new THREE.MeshStandardMaterial(o));
  const add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false };
  const m = {
    damask: std({map:T.damask,vertexColors:true,roughness:.89}),
    runner: std({map:T.runner,vertexColors:true,roughness:.96}),
    plaster: std({ map: T.plaster, vertexColors: true, roughness: 0.95 }),
    stone: std({ map: T.stone, vertexColors: true, roughness: 0.9 }),
    marble: std({ map: T.marble, vertexColors: true, roughness: 0.32, metalness: 0.05 }),
    parquet: std({ map: T.parquet, vertexColors: true, roughness: 0.7 }),
    carpet: std({ map: T.carpet, vertexColors: true, roughness: 0.98 }),
    roof: std({ map: T.roof, vertexColors: true, roughness: 0.8 }),
    brick: std({ map: T.brick, vertexColors: true, roughness: 0.95 }),
    hedge: std({ map: T.hedge, vertexColors: true, roughness: 1 }),
    grass: std({ map: T.grass, vertexColors: true, roughness: 1 }),
    gravel: std({ map: T.gravel, vertexColors: true, roughness: 1 }),
    wood: std({ map: T.wood, vertexColors: true, roughness: 0.7 }),
    books: std({ vertexColors: true, roughness: 0.85 }),
    iron: std({ vertexColors: true, roughness: 0.42, metalness: 0.7 }),
    gold: std({ vertexColors: true, roughness: 0.3, metalness: 0.85 }),
    cloth: std({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }),
    art: std({ map: T.art, vertexColors: true, roughness: 0.85 }),
    glass: std({ vertexColors: true, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.2, depthWrite: false }),
    window: new THREE.MeshBasicMaterial({ map: T.window, vertexColors: true, toneMapped: false }),
    fire: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, ...add }),
    water: std({ map: T.water, vertexColors: true, roughness: 0.12, metalness: 0.3, transparent: true, opacity: 0.85, depthWrite: false }),
    leaf: std({ vertexColors: true, roughness: 0.9 }),
    bark: std({ vertexColors: true, roughness: 1 }),
    sky: new THREE.MeshBasicMaterial({ map: T.sky, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false }),
    rain: new THREE.LineBasicMaterial({ color: 0x9fb4d0, transparent: true, opacity: 0.3 }),
    note: new THREE.PointsMaterial({ map: T.dot, size: 0.3, color: 0xffe2a8, ...add, opacity: 0.85 }),
  };
  MATS.set(manorMaterials, m);
  return m;
}

// ------------------------------------------------------------------ shared helpers
const rnd = lcg(4242);
const pick = (a) => a[(rnd() * a.length) | 0];
const V3 = (a) => new THREE.Vector3(...a);

function lamp(K, x, y, z, color, power = 8, range = 9) {
  if (!K.view) return;
  K.lamps.push({ pos: new THREE.Vector3(x * K.s, y, z * K.s), color, power, range, wrap: 0.45, los: true });
  K.lampDefs.push({ pos: [x * K.s, y, z * K.s], color, power, range });
}
function dyn(K, o) { if (K.view) K.dyn.push(o); }
function geo(K, key, g, col = 0xffffff, uv = 0) {
  if (uv) worldUV(g, uv);
  setColor(g, col);
  K.geo(key, g);
}
function glowMesh(K, x, y, z, r, col) {
  if (!K.view) return;
  K.glows.push({ id: null, pos: [x * K.s, y, z * K.s], r, col });
}
function cylGeo(r0, r1, h, seg = 10) { return new THREE.CylinderGeometry(r0, r1, h, seg); }
function sphGeo(r, ws = 8, hs = 6) { return new THREE.SphereGeometry(r, ws, hs); }
function boxGeo(min, max, seg = 1) { return boxAt(min, max, seg); }

// Flat slab that can be a gate (the nav grid ignores it) — the cellar ceiling / ground floor.
function slab(K, min, max, key = 'stone', col = 0x9a948a, o = {}) {
  if (!K.view) {
    K.solid(min, max, o.kind ?? 'low');
    return;
  }
  geo(K, key, boxGeo(min, max, o.seg ?? 2), col, o.uv ?? 3);
}

// A picture / painting hung on a wall facing (nx, nz); `cell` indexes the 4x2 art atlas.
const CELLS = Array.from({ length: 8 }, (_, i) => [(i % 4) * 0.25, i < 4 ? 0 : 0.5, (i % 4) * 0.25 + 0.25, i < 4 ? 0.5 : 1]);
function picture(K, x, y, z, w, h, nx, nz, cell = 0) {
  if (!K.view) return;
  const g = panel(w, h, CELLS[cell % 8]);
  turn(g, nx, nz);
  g.translate(x, y, z);
  geo(K, 'art', g, 0xffffff, 0);
  // frame: four thin bars a little proud of the wall
  const ox = nx * 0.04, oz = nz * 0.04, tx = nz, tz = -nx;
  const bars = [
    [[x + ox - tx * (w / 2 + 0.05), y - h / 2 - 0.08, z + oz - tz * (w / 2 + 0.05)], [x + ox + tx * (w / 2 + 0.05), y - h / 2, z + oz + tz * (w / 2 + 0.05)]],
    [[x + ox - tx * (w / 2 + 0.05), y + h / 2, z + oz - tz * (w / 2 + 0.05)], [x + ox + tx * (w / 2 + 0.05), y + h / 2 + 0.08, z + oz + tz * (w / 2 + 0.05)]],
  ];
  for (const [a, b] of bars) {
    const mn = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])];
    const mx = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])];
    mn[0] = Math.min(mn[0], mx[0]); mn[2] = Math.min(mn[2], mx[2]);
    geo(K, 'gold', boxGeo(mn, mx), P.gold, 1);
  }
  for (const s of [-1, 1]) {
    const a = [x + ox + tx * s * (w / 2 + 0.02) - nx * 0.02, y - h / 2, z + oz + tz * s * (w / 2 + 0.02) - nz * 0.02];
    const b = [x + ox + tx * s * (w / 2 + 0.02) + nx * 0.02, y + h / 2, z + oz + tz * s * (w / 2 + 0.02) + nz * 0.02];
    const mn = [Math.min(a[0], b[0]) - Math.abs(tx) * 0.05, y - h / 2, Math.min(a[2], b[2]) - Math.abs(tz) * 0.05];
    const mx = [Math.max(a[0], b[0]) + Math.abs(tx) * 0.05, y + h / 2, Math.max(a[2], b[2]) + Math.abs(tz) * 0.05];
    geo(K, 'gold', boxGeo(mn, mx), P.gold, 1);
  }
}

// Bookshelf run along x on a wall at z (facing -z or +z), or along z on a wall at x.
function books(K, x0, z0, len, alongX, faceZ, y0 = 0.1, y1 = 2.4, depth = 0.4) {
  const x1 = alongX ? x0 + len : x0, z1 = alongX ? z0 : z0 + len;
  const zA = faceZ > 0 ? z0 : z0 - depth, zB = faceZ > 0 ? z0 + depth : z0;
  const shelfAt = (y) => { if (alongX) geo(K, 'wood', boxGeo([x0, y, zA], [x1, y + 0.06, zB]), P.wood, 1); else geo(K, 'wood', boxGeo([zA * 0 + x0, y, z0], [x0 + depth, y + 0.06, z1]), P.wood, 1); };
  if (alongX) {
    geo(K, 'wood', boxGeo([x0, y0, zA], [x1, y1, zA + 0.06]), P.woodDark, 1);
    geo(K, 'wood', boxGeo([x0, y0, zA], [x0 + 0.08, y1, zB]), P.wood, 1);
    geo(K, 'wood', boxGeo([x1 - 0.08, y0, zA], [x1, y1, zB]), P.wood, 1);
    for (let y = y0 + 0.5; y < y1 - 0.2; y += 0.5) geo(K, 'wood', boxGeo([x0, y, zA], [x1, y + 0.05, zB]), P.wood, 1);
    for (let row = 0; row < 4; row++) {
      const y = y0 + 0.56 + row * 0.5;
      let x = x0 + 0.1;
      while (x < x1 - 0.2) {
        const w = 0.05 + rnd() * 0.07, h = 0.26 + rnd() * 0.14;
        if (rnd() < 0.9) geo(K, 'books', boxGeo([x, y, zB - 0.03], [x + w, y + h, zB - 0.24]), pick([0x5a2020, 0x243a5a, 0x2a4a2a, 0x6a5220, 0x402040, 0x704028, 0x203040]), 0);
        x += w + 0.02;
      }
    }
    if (K.occ) K.solid([x0, y0, Math.min(zA, zB)], [x1, y1, Math.max(zA, zB)], 'tall');
  } else {
    geo(K, 'wood', boxGeo([x0, y0, z0], [x0 + 0.06, y1, z1]), P.woodDark, 1);
    geo(K, 'wood', boxGeo([x0, y0, z0], [x0 + depth, y0 + 0.06, z1]), P.wood, 1);
    for (let y = y0 + 0.5; y < y1 - 0.2; y += 0.5) geo(K, 'wood', boxGeo([x0, y, z0], [x0 + depth, y + 0.05, z1]), P.wood, 1);
    if (K.occ) K.solid([x0, y0, z0], [x0 + depth, y1, z1], 'tall');
  }
}

// ------------------------------------------------------------------ the layout (north half; mirrored)
const paint = geo;   // (K, material key, geometry, colour, uv scale)
const BP = (K, min, max, key, col, o) => K.box(min, max, key, col, o);

function deep(K, min, max, key, col, o = {}) {   // geometry below ground: invisible to the 2D nav grid
  K.box(min, max, key, col, o);
  if (!K.view) K.occ.boxes[K.occ.boxes.length - 1].gate = true;
}

function build(K) {
  shared(K);
  for (const s of [1, -1]) { K.s = s; half(K); }
  K.s = 1;
}

function shared(K) {
  K.s = 1;
  const F = K.field;
  // ground: one shape with holes for the two grottos and the two cellar stairwells
  if (K.view) {
    const shape = new THREE.Shape();
    shape.moveTo(-HX, -HZ); shape.lineTo(HX, -HZ); shape.lineTo(HX, HZ); shape.lineTo(-HX, HZ); shape.closePath();
    const hole = (x0, x1, z0, z1) => {
      const p = new THREE.Path();
      p.moveTo(x0, -z0); p.lineTo(x0, -z1); p.lineTo(x1, -z1); p.lineTo(x1, -z0); p.closePath();
      shape.holes.push(p);
    };
    hole(-4.2, 4.2, 16.8, 21.6); hole(-4.2, 4.2, -21.6, -16.8);
    hole(-14, -10.2, 1, 6); hole(10.2, 14, -6, -1);
    const g = new THREE.ShapeGeometry(shape, 1).rotateX(-Math.PI / 2);
    g.translate(0, 0.02, 0);
    paint(K, 'grass', g, 0xffffff, 9);
  }
  // the cellar and the two tunnels/grottos are floor pits (support drops to CELLAR inside)
  if (!K.view) {
    K.occ.addPit(V3([-14, CELLAR, -10]), V3([14, 0, 10]), -CELLAR).open = true;
    K.occ.addPit(V3([-1.2, CELLAR, 10]), V3([1.2, 0, 17]), -CELLAR).open = true;
    K.occ.addPit(V3([-1.2, CELLAR, -17]), V3([1.2, 0, -10]), -CELLAR).open = true;
    K.occ.addPit(V3([-4.2, CELLAR, 16.8]), V3([4.2, 0, 21.6]), -CELLAR).open = true;
    K.occ.addPit(V3([-4.2, CELLAR, -21.6]), V3([4.2, 0, -16.8]), -CELLAR).open = true;
  }
  // perimeter: stone plinth + iron railing (a real net collider: nobody leaves the estate)
  const sides = [
    [[-HX - 0.4, 0, HZ], [HX + 0.4, 3.2, HZ + 0.4]],
    [[-HX - 0.4, 0, -HZ - 0.4], [HX + 0.4, 3.2, -HZ]],
    [[-HX - 0.4, 0, -HZ], [-HX, 3.2, HZ]],
    [[HX, 0, -HZ], [HX + 0.4, 3.2, HZ]],
  ];
  for (const [mn, mx] of sides) {
    if (!K.view) { K.occ.add(V3(mn), V3(mx), 'net'); continue; }
    paint(K, 'stone', boxGeo([mn[0], 0, mn[2]], [mx[0], 0.55, mx[2]], 2), 0x8c8478, 2);
    const along = mx[0] - mn[0] > mx[2] - mn[2];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const x = along ? mn[0] + t * (mx[0] - mn[0]) : mn[0] + 0.18;
      const z = along ? mn[2] + 0.18 : mn[2] + t * (mx[2] - mn[2]);
      paint(K, 'iron', boxGeo([x - 0.06, 0.55, z - 0.06], [x + 0.06, 2.5, z + 0.06]), P.iron, 1);
    }
    paint(K, 'iron', boxGeo([mn[0] + 0.1, 2.4, mn[2] + 0.1], [mx[0] - 0.1, 2.48, mx[2] - 0.1]), P.iron, 1);
  }
  // corner pylons
  for (const [x, z] of [[-HX, -HZ], [HX, -HZ], [HX, HZ], [-HX, HZ]]) {
    BP(K, [x - 0.9, 0, z - 0.9], [x + 0.9, 4.2, z + 0.9], 'stone', 0xa89e8c, { uv: 2 });
    paint(K, 'stone', boxGeo([x - 1.12, 4.2, z - 1.12], [x + 1.12, 4.62, z + 1.12], 1), 0x93897a, 2);
  }
  // paths (non-colliding)
  const path = (x0, z0, x1, z1, key = 'gravel', col = 0x8a8478) => K.box([x0, 0, z0], [x1, 0.06, z1], key, col, { solid: false, uv: 3 });
  // Do not lay gravel across the grotto stairwell.
  path(-5, 12.4, 5, 16.8);
  path(-5, 16.8, -4.2, 21.6); path(4.2, 16.8, 5, 21.6);
  path(-5, 21.6, 5, HZ); path(-44, 22, 44, 24.5); path(-44, -24.5, 44, -22);
  path(-24, 11, 24, 15.4); path(-24, -15.4, 24, -11);
  path(-50, 33, -44, 44); path(44, -44, 50, -33);
  K.s = 1;
}

function half(K) {
  mansion(K);
  grounds(K);
  upper(K);
  cellar(K);
  gardens(K);
  eggs(K);
  if(K.view) furnishManor(K,{paint,lamp,pic,P});
}

// ------------------------------------------------------------------ the mansion: shell, roof, windows
function mansion(K) {
  // ---- ground floor visual floor (no collider: the nav grid walks at y 0)
  const fl = (x0, z0, x1, z1, key, col) => K.box([x0, 0, z0], [x1, 0.05, z1], key, col, { solid: false, uv: 2 });
  fl(-7, 0, 7, 12, 'marble', 0xd9d2c2);
  fl(-16, 0, -14, 6.2, 'stone', 0xa8a094);
  fl(-10.2, 0, -7, 6.2, 'stone', 0xa8a094);
  fl(-14, 0, -10.2, 1, 'stone', 0xa8a094);
  fl(-16, 6.2, -7, 12, 'parquet', 0x8a6a4a);
  fl(7, 0, 16, 12, 'parquet', 0x8a6a4a);
  fl(16, 2, 23, 11, 'stone', 0xb8b0a0);
  // carpets
  K.box([-3.2, 0.05, -8.4], [3.2, 0.075, 8.4], 'carpet', P.carpet, { solid: false, uv: 2 });
  K.box([-15.6, 0.05, 6.5], [-11.8, 0.075, 11.6], 'carpet', P.carpet, { solid: false, uv: 2 });
  // ---- cellar ceiling: gate slabs (nav ignores them; they hold the ground floor up over the pit)
  const ceil = (x0, z0, x1, z1) => slab(K, [x0, -0.22, z0], [x1, 0, z1], 'stone', 0x8a8276, { gate: true });
  ceil(-14, 0, 14, 1); ceil(-10.2, 1, 14, 6); ceil(-14, 6, 14, 10);
  ceil(-1.2, 10, 1.2, 17);   // the tunnel roof
  // ---- outer walls
  const W = (min, max, col = P.plaster) => wall(K, min, max, col);
  // north facade z 12..12.7: main door x -2.4..2.4 (0..3.2); observatory door x -1.6..1.4 (4.3..6.5)
  W([-16, 0, 12], [-2.4, 8.4, 12.7]);
  W([2.4, 0, 12], [16, 8.4, 12.7]);
  W([-2.4, 3.2, 12], [-1.6, 8.4, 12.7]);
  W([1.4, 3.2, 12], [2.4, 8.4, 12.7]);
  W([-2.4, 3.2, 12], [2.4, 4.3, 12.7]);
  W([-1.6, 6.5, 12], [1.4, 8.4, 12.7]);
  // west wall x -16.7..-16: service door z 1.4..2.6 (y<2.9), fireplace opening z 8.6..10.4 (y<2.2)
  W([-16.7, 0, 0], [-16, 8.4, 1.4]);
  W([-16.7, 2.9, 1.4], [-16, 8.4, 2.6]);
  W([-16.7, 0, 2.6], [-16, 8.4, 8.6]);
  W([-16.7, 2.2, 8.6], [-16, 8.4, 10.4]);
  W([-16.7, 0, 10.4], [-16, 8.4, 12]);
  // east wall x 16..16.7: conservatory opening z 2..10 below 4.3
  W([16, 0, 0], [16.7, 8.4, 2]);
  W([16, 0, 10], [16.7, 8.4, 12]);
  W([16, 4.3, 2], [16.7, 8.4, 10]);
  // upper storey walls over the hall
  W([-7.6, 8.4, 0], [-7, 11.3, 12]);
  W([7, 8.4, 0], [7.6, 11.3, 12]);
  W([-7, 8.4, 12], [7, 11.3, 12.7]);
  // Three closed gables. Extend the clerestory to the front of the facade.
  for (const s of [-1,1]) {
    const a = s > 0 ? 7 : -7.6;
    W([a,8.4,12],[a+.6,11.3,12.7]);
    // Carry the raised hall wall on the gallery, enclosing its underside.
    const cx=s*7.3;
    K.box([cx-.43,8.12,0],[cx+.43,8.42,12],'wood',P.woodDark,{uv:2});
    for(const z of [2.4,7.9,11.76]){
      K.box([cx-.15,DECK,z-.15],[cx+.15,8.12,z+.15],'wood',P.wood,{uv:1.5});
      K.box([cx-.23,7.9,z-.23],[cx+.23,8.12,z+.23],'wood',P.woodDark,{uv:1});
      K.box([cx-.16,7.81,z-.16],[cx+.16,7.9,z+.16],'gold',P.gold,{solid:false});
    }
    pitchRoof(K,'x',0,12.7,s*7.6,0,11.3,13.5,false,[[12,12.7]]);
    for (const edge of [7.6,16.7]) {
      pitchRoof(K,'x',0,12.7,s*edge,s*11.6,8.4,10,false,[[12,12.7]]);
    }
    const corner = s>0 ? 16 : -16.7;
    W([corner,0,12],[corner+.7,8.4,12.7]);
    for(const [x,y] of [[7.6,11.3],[16.7,8.4],[11.6,10]]) {
      K.box([x*s-.1,y-.14,0],[x*s+.1,y+.045,12.78],'roof',0x707a86,{solid:false});
    }
  }
  // ridge caps + chimneys
  paint(K, 'roof', boxGeo([-0.16, 13.42, 0], [0.16, 13.62, 12.4]), 0x707a86, 2);
  for (const x of [-4.6, 4.6]) {
    BP(K, [x - 0.55, 11.6, 9.0], [x + 0.55, 14.6, 10.2], 'brick', 0x5a3c34, { uv: 2 });
    paint(K, 'stone', boxGeo([x - 0.72, 14.6, 8.85], [x + 0.72, 14.9, 10.35], 1), 0x8e8678, 1);
    paint(K, 'brick', boxGeo([x - 0.3, 14.9, 9.4], [x + 0.3, 15.25, 9.9], 1), 0x4a3028, 1);
  }
  // ---- turrets flanking the facade (clear of the west-wall fireplace and its priest hole)
  for (const sx of [-1, 1]) {
    const cx = sx * 18.0, cz = 14.2;
    const base=sx<0?3.18:0;
    if(base){
      // A low postern through the west turret, aligned with the chimney corridor.
      for(const [a,b] of [[-20.25,-17.95],[-16.7,-15.75]]){
        K.box([a,0,11.95],[b,2.9,16.45],'stone',0x978878,{uv:2.1});
        K.box([a,0,16.45],[b,.34,16.58],'stone',0x756b62);
      }
      K.box([-20.35,2.9,11.88],[-15.65,base,16.55],'stone',0xb7aa94);
      K.box([-17.95,0,11.95],[-16.7,.048,16.55],'stone',0x948576,{solid:false});
      for(const x of [-18.09,-16.56]){
        K.box([x-.135,0,16.45],[x+.135,2.9,16.61],'stone',0xbdaf9d);
        K.box([x-.18,2.76,16.46],[x+.18,2.9,16.68],'stone',0xd3c5a5,{solid:false});
      }
      if(K.view){
        paint(K,'gold',boxGeo([-17.5,2.91,16.56],[-17.15,3.16,16.62]),P.gold);
        paint(K,'fire',cylGeo(.075,.075,.28,8).translate(-17.325,2.68,15.92),0xffcf82);
        paint(K,'iron',cylGeo(.12,.12,.08,8).translate(-17.325,2.86,15.92),P.iron);
      }
      lamp(K,-17.325,2.55,15.8,0xffcb89,9,5);
    }
    if (K.view) {
      paint(K, 'stone', new THREE.CylinderGeometry(2.1, 2.3, 12.6-base, 12).translate(cx, (12.6+base)/2, cz), 0xa89e8c, 3);
      paint(K, 'roof', new THREE.ConeGeometry(2.45, 3.6, 12).translate(cx, 14.4, cz), 0x7a8494, 3);
      paint(K, 'gold', new THREE.ConeGeometry(0.12, 0.9, 5).translate(cx, 16.4, cz), P.gold, 0);
      paint(K, 'window', boxGeo([cx - 0.28, 9.4, cz - 2.16], [cx + 0.28, 10.3, cz - 2.1]), 0xffd090, 0);
      paint(K, 'window', boxGeo([cx - 0.28, 3.2, cz - 2.33], [cx + 0.28, 4.3, cz - 2.27]), 0xffd090, 0);
    } else {
      if(base)K.solid([cx-2.25,base,cz-2.25],[cx+2.25,12.6,cz+2.25]);
      else K.round(cx, cz, 2.25, 12.6);
    }
  }
  // ---- windows on the facade and the side walls
  for (const x of [-5.4, -9.6, -13.4, 5.4, 9.6, 13.4]) {
    win(K, x, 2.3, 12.7, 1.1, 1.9, 0, 1, x > 0 ? 0.35 : 0.8);
    if (Math.abs(x) < 15) win(K, x, 6.4, 12.7, 1.0, 1.7, 0, 1, 0.25);
  }
  win(K, 0, 9.5, 12.7, 2.0, 2.2, 0, 1, 0.9);   // rose window over the door
  for (const z of [3.4, 6.2, 9.0]) { if (z !== 9) win(K, -16.7, 2.4, z, 1.0, 1.7, -1, 0, 0.4); win(K, 16.7, 5.8, z, 1.0, 1.7, 1, 0, 0.3); }
  // The opening into the winter garden is clear of windows and mullions.
  // ---- porch: steps, columns, and the observatory above (built in upper())
  BP(K, [-3.4, 0, 12.7], [3.4, 0.16, 14.9], 'stone', 0xa89e8c, { uv: 2, solid: false });
  BP(K, [-3.9, 0, 13.5], [3.9, 0.08, 15.6], 'stone', 0xa89e8c, { uv: 2, solid: false });
  for (const x of [-3.0, 3.0]) {
    BP(K, [x - 0.28, 0, 14.2], [x + 0.28, 4.06, 14.76], 'stone', 0xb0a692, { uv: 1.5 });
    paint(K, 'stone', boxGeo([x - 0.42, 3.7, 14.1], [x + 0.42, 4.06, 14.88], 1), 0xb8ae9c, 1);
    if (K.view) {
      // Brass entrance lanterns. Bake their spill into the steps and columns only once.
      paint(K, 'iron', boxGeo([x - 0.05, 2.26, 14.7], [x + 0.05, 2.33, 15.18]), P.iron);
      paint(K, 'fire', cylGeo(0.18, 0.125, 0.38, 6).translate(x, 2.52, 15.1), 0xffc36e);
      paint(K, 'gold', cylGeo(0.02, 0.23, 0.22, 6).translate(x, 2.82, 15.1), P.gold);
      paint(K, 'gold', cylGeo(0.16, 0.08, 0.12, 6).translate(x, 2.28, 15.1), P.gold);
      K.lamps.push({ pos: V3([x * K.s, 2.54, 15.18 * K.s]), color: 0xffa45b, power: 12, range: 6, wrap: 0.4 });
    }
  }
  // door surround + open leaves
  for (const x of [-2.55, 2.55]) BP(K, [x - 0.18, 0, 12.6], [x + 0.18, 3.5, 12.9], 'stone', 0xb8ae9c, { uv: 1 });
  paint(K, 'stone', boxGeo([-2.9, 3.2, 12.55], [2.9, 3.7, 13.0], 1), 0xb8ae9c, 1.5);
  for (const side of [-1,1]) openLeaf(K,'z',12.76,2.31*side,2.31,3.15);
}

// Permanently open panel, hinged at the wall face. The same local axes
// position the solid oak core, rebated panels and brass hardware.
function openLeaf(K,axis,hinge,across,length,height=2.85) {
  const part=(u,v,y,h,w,d,key,col,solid=false)=>{
    const a=hinge+Math.sign(length)*u, b=across+v;
    const [x,z,dx,dz]=axis==='x'?[a,b,w,d]:[b,a,d,w];
    K.box([x-dx/2,y,z-dz/2],[x+dx/2,y+h,z+dz/2],key,col,{solid,uv:1.35});
  };
  const w=Math.abs(length);
  part(w/2,0,.03,height-.03,w,.105,'wood',P.woodDark,true);
  if (!K.view) return;
  for (const s of [-1,1]) {
    for(const [y,h] of [[.17,.77],[1.22,height-1.39]]){
      part(w/2,.056*s,y,h,w-.26,.022,'wood',0x945b35);
      part(w/2,.071*s,y+.05,h-.1,w-.36,.018,'wood',0x583420);
    }
    part(w-.13,.065*s,.94,.29,.085,.043,'gold',P.gold);
    part(w-.19,.105*s,1.08,.044,.19,.05,'gold',P.gold);
    for(const y of [.24,1.28,height-.34]) part(.055,.058*s,y,.18,.11,.041,'iron',P.iron);
  }
}

function wall(K, min, max, col = P.plaster) {
  K.box(min, max, 'plaster', col, { uv: 2.6, seg: 2 });
}

// a window: pane + stone frame + shutters, on the wall face (nx, nz) at point (x,y,z)
function win(K, x, y, z, w, h, nx, nz, lit = 0.4) {
  const t = (g) => { turn(g, nx, nz); g.translate(x + nx * 0.06, y, z + nz * 0.06); return g; };
  const g = t(panel(w, h, [0, 0, 1, 1]));
  paint(K, 'window', g, new THREE.Color(1, 0.9, 0.78).multiplyScalar(0.12 + lit * lit).getHex(), 0);
  const stone = 0xb2a894;
  paint(K, 'stone', t(boxGeo([-w / 2 - 0.14, -h / 2 - 0.18, -0.02], [w / 2 + 0.14, -h / 2, 0.18])), stone, 1);
  paint(K, 'stone', t(boxGeo([-w / 2 - 0.12, h / 2, -0.02], [w / 2 + 0.12, h / 2 + 0.16, 0.12])), stone, 1);
  paint(K, 'stone', t(boxGeo([-w / 2 - 0.12, -h / 2, -0.02], [-w / 2, h / 2, 0.12])), stone, 1);
  paint(K, 'stone', t(boxGeo([w / 2, -h / 2, -0.02], [w / 2 + 0.12, h / 2, 0.12])), stone, 1);
  paint(K, 'stone', t(boxGeo([-w / 2 - 0.2, h / 2 + 0.16, -0.05], [w / 2 + 0.2, h / 2 + 0.3, 0.1])), 0x9a9080, 1);
  for (const s of [-1, 1]) {
    paint(K, 'wood', t(boxGeo([s * (w / 2 + 0.16), -h / 2, 0.0], [s * (w / 2 + 0.16 + 0.34), h / 2, 0.06])), 0x3c2a1e, 1);
  }
  // mullions
  paint(K, 'iron', t(boxGeo([-0.03, -h / 2, 0.06], [0.03, h / 2, 0.1])), P.iron, 0);
  paint(K, 'iron', t(boxGeo([-w / 2, -0.03, 0.06], [w / 2, 0.03, 0.1])), P.iron, 0);
}

// ------------------------------------------------------------------ ground floor
function grounds(K) {
  // ---- interior walls (segments + lintels keep the doorways open)
  // hall / west rooms, x -7.6..-7: doors to the kitchen (z 2.4..3.8) and library (z 9.4..10.8)
  const X = (x0, x1, z0, z1, y0, y1, col = P.plasterDark) => wall(K, [x0, y0, z0], [x1, y1, z1], col);
  X(-7.6, -7, 0, 2.4, 0, 4.3); X(-7.6, -7, 3.8, 9.4, 0, 4.3); X(-7.6, -7, 10.8, 12, 0, 4.3);
  X(-7.6, -7, 2.4, 3.8, 2.9, 4.3); X(-7.6, -7, 9.4, 10.8, 2.9, 4.3);
  // hall / dining, x 7..7.6: door z 9.2..10.6
  X(7, 7.6, 0, 9.2, 0, 4.3); X(7, 7.6, 10.6, 12, 0, 4.3); X(7, 7.6, 9.2, 10.6, 2.9, 4.3);
  // kitchen / library, z 6..6.5: door x -10.6..-9.2, secret stair x -14..-12.72
  const Z = (z0, z1, x0, x1, y0, y1, col = P.plasterDark) => wall(K, [x0, y0, z0], [x1, y1, z1], col);
  Z(6, 6.5, -16, -14, 0, 4.3); Z(6, 6.5, -12.72, -10.6, 0, 4.3); Z(6, 6.5, -9.2, -7.6, 0, 4.3);
  Z(6, 6.5, -10.6, -9.2, 2.9, 4.3); Z(6, 6.5, -14, -12.72, 2.4, 4.3);
  // window head at the gallery? (the upper wall is at 4.3 already)
  // Face trim sits on masonry, leaving the full wall cutout clear.
  function doorway(axis,lo,hi,a,b,hinge,side) {
    for (const face of [lo-.038,hi+.038]) {
      const trim=(start,end,y,top)=>{
        const x=axis==='x';
        K.box(x?[face-.04,y,start]:[start,y,face-.04],
          x?[face+.04,top,end]:[end,top,face+.04],'wood',P.woodDark,{uv:1.4});
      };
      trim(a-.115,a,0,2.9);
      trim(b,b+.115,0,2.9);
      trim(a-.17,b+.17,2.9,3.06);
    }
    openLeaf(K,axis,side<0?lo-.08:hi+.08,hinge,b-a>1.3?side*1.33:side*1.15);
  }
  doorway('x',-7.6,-7,2.4,3.8,2.34,-1);
  doorway('x',-7.6,-7,9.4,10.8,9.34,-1);
  doorway('x',7,7.6,9.2,10.6,10.66,1);
  doorway('z',6,6.5,-10.6,-9.2,-9.14,1);
  doorway('x',-16.7,-16,1.4,2.6,1.34,-1);
  // ---- hall: portraits, seat, clock, armour plinth, chandelier is the trap (dynamic)
  pic(K, -7.55, 2.5, 6.4, 1.5, 2.1, 1, 0, 0);
  pic(K, -7.55, 2.5, -2.6, 1.4, 2.0, 1, 0, 2);
  pic(K, 7.55, 2.6, 6.0, 1.6, 2.2, -1, 0, 1);
  pic(K, 7.55, 2.6, -5.2, 1.3, 1.8, -1, 0, 3);
  K.box([-6.3, 0, 8.0], [-4.3, 0.46, 8.7], 'wood', P.woodDark, { uv: 1 });
  K.box([-6.3, 0.46, 8.0], [-4.3, 1.15, 8.16], 'wood', P.woodDark, { uv: 1 });
  // grandfather clock
  K.box([5.7, 0, 11.18], [6.5, 2.55, 11.98], 'wood', P.woodDark, { uv: 1 });
  if (K.view) paint(K, 'gold', boxGeo([5.82, 1.75, 11.12], [6.38, 2.3, 11.18]), P.gold, 0);
  // stone benches round the hall
  for (const z of [-1.2, 11.4]) { K.box([-6.9, 0, z], [-6.2, 0.45, z + 0.5], 'stone', 0x9a9080, { uv: 1 }); }
  lamp(K, 0, 4.0, 6.0, 0xffb060, 9, 9);
  lamp(K, 0, 3.4, -2.0, 0xffb060, 7, 8);
  // ---- grand staircase, matching playable treads
  for (let i=0;i<24;i++) {
    const z=1+i*7.6/24, top=(i+1)*DECK/24;
    K.box([4.4,0,z],[6.8,top,z+7.6/24],'stone',0xb0a692,{kind:'stair',uv:.6});
    K.box([4.2,0,z],[4.4,top+.83,z+7.6/24],'stone',0x9a9080,{uv:1});
  }
  if (K.view) {
    const rail = boxGeo([-.14,-.155,-4.38],[.14,.07,4.38]);
    rail.rotateX(-Math.atan2(DECK,7.6)).translate(4.3,DECK/2+1,4.8);
    paint(K,'wood',rail,P.woodDark,1);
  }
  for(const z of [2.4,6.4,8.46]){
    const y=1.34+(z-1)*DECK/7.6;
    if(K.view){
      paint(K,'gold',boxGeo([4.22,y-.3,z-.08],[4.38,y-.11,z+.08]),P.gold);
      paint(K,'fire',cylGeo(.065,.065,.22,8).translate(4.3,y-.005,z),0xffcf82);
      paint(K,'iron',cylGeo(.03,.095,.07,8).translate(4.3,y+.14,z),P.iron);
    }
    lamp(K,4.52,y,z,0xffbd70,3.8,4);
  }
  // ---- library fireplace with the secret back (the hearth itself is the passage)
  K.box([-16, 0, 8.15], [-15.3, 2.7, 8.6], 'stone', 0xa89e8c, { uv: 1.5 });
  K.box([-16, 0, 10.4], [-15.3, 2.7, 10.85], 'stone', 0xa89e8c, { uv: 1.5 });
  K.box([-16, 2.2, 8.05], [-15.05, 2.75, 10.95], 'stone', 0xb0a692, { uv: 1.5 });
  K.box([-16, 0, 8.5], [-15.25, 0.12, 10.5], 'stone', 0x8c8274, { solid: false, uv: 1 });
  if (K.view) {
    const logs=[], flames=[];
    for (const z of [9.0, 9.35, 9.7, 10.05]) logs.push(cylGeo(0.1, 0.12, 0.9, 6).rotateZ(Math.PI / 2).translate(-15.55, 0.2, z));
    for (let i = 0; i < 8; i++) {
      const h = 0.3 + (i % 3) * 0.16;
      const flame=new THREE.ConeGeometry(0.12,h,5).translate(-15.6+(i%2?.28:.5),.24+h/2,8.95+i*.19);
      setColor(flame,i%2?0xffa030:0xffd070);
      flames.push(flame);
    }
    const grate=mergeDyn(logs), fire=mergeDyn(flames);
    setColor(grate,0x3a2618);
    if(K.s<0){grate.rotateY(Math.PI);fire.rotateY(Math.PI);}
    K.hearths.set(K.s>0?'hearth':'hearth-s',{grate,fire});
  }
  pic(K, -15.94, 3.35, 9.5, 1.5, 1.9, 1, 0, 6);
  lamp(K, -15.1, 1.3, 9.5, 0xffa050, 15, 8);
  // the priest hole behind the hearth
  K.box([-18.1, 0, 7.9], [-17.95, 2.9, 11.1], 'brick', 0x5a4a3c, { uv: 2 });
  // Covered passage behind the chimney forks to the service yard and the front garden.
  K.box([-18.1,0,11.1],[-17.95,2.9,11.95],'brick',0x5a4a3c,{uv:2});
  K.box([-18.1,2.9,11.1],[-16.7,3.15,11.95],'stone',0x7a7266);
  K.box([-18.2,3.15,7.8],[-16.6,3.28,11.88],'roof',0x41404a);
  lamp(K,-17.35,2.1,13.96,0xffb875,5,4);
  K.box([-18.1, 2.9, 7.9], [-16.7, 3.15, 11.1], 'stone', 0x7a7266, { uv: 2 });
  K.box([-18.1, 0, 7.9], [-16.7, 0.05, 11.1], 'stone', 0x8a8276, { solid: false, uv: 1 });
  if (K.view) paint(K, 'window', boxGeo([-18.12, 1.5, 9.1], [-18.04, 2.05, 9.7]), 0xffd090, 0);
  lamp(K, -17.3, 1.3, 9.5, 0xffb870, 4, 4);
  // bookshelves: north wall (z 12) and west (z 6.5..8.6)
  shelf(K, -16, 12, 4.6, true, -1);
  shelf(K, -10.9, 12, 2.2, true, -1);
  shelf(K, -16, 6.6, 1.9, false, 1);
  // reading table, chairs, globe
  K.box([-12.5, 0, 7.4], [-10.6, 0.78, 8.5], 'wood', P.wood, { uv: 1 });
  for (const [x, z] of [[-12.3, 7.6], [-10.9, 8.3]]) K.box([x, 0, z], [x + 0.5, 0.98, z + 0.5], 'wood', P.woodDark);
  K.box([-15.7, 0, 6.7], [-14.9, 0.55, 7.4], 'cloth', 0x5a2020, { uv: 1 });
  K.box([-15.7, 0.55, 6.7], [-14.9, 1.15, 6.82], 'cloth', 0x5a2020, { uv: 1 });
  if (K.view) {
    paint(K, 'gold', sphGeo(0.3, 10, 8).translate(-10.4, 1.5, 10.9), 0xb8a060, 0);
    paint(K, 'wood', cylGeo(0.08, 0.12, 1.2, 6).translate(-10.4, 0.6, 10.9), P.woodDark, 0);
    paint(K, 'wood', cylGeo(0.4, 0.4, 0.06, 10).translate(-10.4, 0.06, 10.9), P.woodDark, 0);
  }
  lamp(K, -12.6, 2.0, 9.6, 0xffc070, 6, 7);
  // ---- dining room (x 7..16): table, chairs, sideboard, fireplace
  K.box([9, 0.72, 4.0], [14.4, 0.84, 7.1], 'wood', P.wood, { uv: 1 });
  for (const [x, z] of [[9.3, 4.3], [9.3, 6.5], [14.1, 4.3], [14.1, 6.5]]) K.box([x, 0, z], [x + 0.3, 0.72, z + 0.3], 'wood', P.woodDark);
  for (let i = 0; i < 4; i++) {
    const x = 9.7 + i * 1.3;
    for (const z of [3.2, 7.6]) {
      K.box([x, 0.46, z], [x + 0.5, 0.54, z + 0.5], 'wood', P.woodDark);
      K.box([x, 0.54, z + (z < 6 ? 0.42 : -0.06)], [x + 0.5, 1.3, z + (z < 6 ? 0.5 : 0.02)], 'wood', P.woodDark);
      for (const [dx, dz] of [[0, 0], [0, 0.42], [0.42, 0], [0.42, 0.42]]) K.box([x + dx, 0, z + dz], [x + dx + 0.08, 0.46, z + dz + 0.08], 'wood', P.woodDark);
    }
  }
  if (K.view) {
    for (let i = 0; i < 3; i++) {
      const x = 10.2 + i * 1.7;
      paint(K, 'gold', cylGeo(0.03, 0.07, 0.42, 6).translate(x, 1.02, 5.5), P.gold, 0);
      for (const dx of [-0.15, 0, 0.15]) paint(K, 'fire', new THREE.ConeGeometry(0.03, 0.15, 4).translate(x + dx, 1.3, 5.5), 0xffcf80, 0);
      paint(K, 'marble', cylGeo(0.16, 0.16, 0.03, 10).translate(x, 0.86, 6.1), 0xe8e0cc, 0);
    }
  }
  K.box([14.3, 0, 9.7], [15.9, 1.15, 10.9], 'wood', P.woodDark, { uv: 1 });
  pic(K, 15.94, 3.1, 5.4, 1.4, 1.8, -1, 0, 7);
  pic(K, 14.4, 3.0, 11.94, 1.3, 1.7, 0, -1, 5);
  lamp(K, 12.4, 2.1, 5.9, 0xffc070, 6, 7);
  // ---- kitchen (x -16..-7.6, z 0..6)
  for (const [a,b] of [[.2,1.22],[2.78,5.9]]) {
    K.box([-16,0,a],[-15.3,.92,b],'stone',0x8e8678,{uv:1.5});
    K.box([-16,.92,a],[-15.25,.98,b],'marble',0xb8b0a0,{uv:1});
  }
  K.box([-15.3, 0, 3.1], [-14.14, 0.82, 4.5], 'wood', P.wood, { uv: 1 });
  for (const [x, z] of [[-15.2, 3.3], [-14.35, 3.3], [-15.2, 4.3], [-14.35, 4.3]]) K.box([x, 0, z], [x + 0.15, 0.82, z + 0.15], 'wood', P.woodDark);
  K.box([-8.9, 0, 4.5], [-7.65, 1.45, 6.0], 'brick', 0x5a3c34, { uv: 1 });
  if (K.view) {
    paint(K, 'fire', boxGeo([-8.65, 0.4, 4.44], [-7.95, 0.95, 4.5]), 0xff8a30, 0);
    for (let i = 0; i < 4; i++) paint(K, 'iron', cylGeo(0.13, 0.15, 0.22, 8).translate(-8.72 + i * 0.29, 1.56, 5.25), 0x2b2f34, 0);
    for (let i = 0; i < 5; i++) paint(K, 'iron', cylGeo(0.02, 0.02, 0.7, 4).translate(-15.05, 2.0 - i * 0.12, 2.96 + i * 0.65), P.iron, 0);
    for (let i = 0; i < 4; i++) paint(K, 'iron', cylGeo(0.15, 0.11, 0.22, 8).translate(-15.05, 1.6 - i * 0.12, 3.05 + i * 0.65), 0x3a3a3c, 0);
  }
  lamp(K, -13.4, 2.2, 3.6, 0xffcf88, 7, 7);
  // The risers end before the low kitchen ceiling begins.
  for (let i = 0; i < 7; i++) {
    const z0 = 1 + i * .6, z1 = z0 + .6;
    // Opposing flights. The hidden one starts behind the library shelf.
    K.box([-14, CELLAR, 7-z1], [-12.72, -.3*(i+1), 7-z0], 'stone', 0x746350, {uv:1});
    K.box([-12.6, CELLAR, z0], [-10.2, -.3 * (i + 1), z1], 'stone', 0x8a8276, { uv: 1 });
  }
  K.box([-14.14,0,1],[-14,2.7,6],'stone',0x9a9080,{uv:1});
  lamp(K,-13.35,1.8,4.35,0xffbb77,5,5);
  K.box([-12.72, CELLAR, 1], [-12.6, 2.7, 6], 'stone', 0x9a9080, { uv: 1 });
  K.box([-10.2, 0, 1], [-10.0, 1.05, 6], 'stone', 0x9a9080, { uv: 1 });
  // A sealed stairwell hides the library shortcut from the public kitchen stairs.
  K.box([-14.14,2.7,1],[-12.6,2.87,6],'wood',P.woodDark);
  K.box([-14.14,0,1],[-12.6,2.7,1.14],'stone',0x9a9080);
  K.box([-14,-.8,1.34],[-13.96,0,1.82],'wood',P.woodDark);
  lamp(K,-13.35,-.65,1.35,0xffbc75,3,3);
  // pantry shelves
  K.box([-7.9, 0, 0.2], [-7.65, 2.2, 0.9], 'wood', P.woodDark, { uv: 1 });
  glassHall(K,16.7,2,23,11,true);
  for (let i = 0; i < 2; i++) {
    K.box([16.9, 0, 3 + i * 4.25], [22.7, 0.45, 4.8 + i * 4.25], 'brick', 0x4a3430, { uv: 1 });
    if (K.view) for (let j = 0; j < 5; j++) {
      const x = 17.6 + j * 1.1, z = 3.9 + i * 4.25;
      paint(K, 'leaf', sphGeo(0.42 + (j % 2) * 0.1, 7, 5).scale(1, 1.35, 1).translate(x, 0.95, z), j % 2 ? 0x2a5a2c : 0x356a34, 0);
      paint(K, 'bark', cylGeo(0.05, 0.07, 0.55, 5).translate(x, 0.62, z), 0x3a2a1c, 0);
    }
  }
  if (K.view) {
    for (const [x, z] of [[17.4, 9.3], [21.5, 9.5], [19.5, 2.6]]) {
      paint(K, 'brick', cylGeo(0.3, 0.22, 0.5, 9).translate(x, 0.31, z), 0x6a4034, 0);
      paint(K, 'leaf', sphGeo(0.55, 7, 5).scale(1, 1.6, 1).translate(x, 1.2, z), 0x2e5a30, 0);
    }
  }
  lamp(K, 19.6, 3.3, 6.2, 0x9fc8b0, 5, 7);
}

function pic(K, x, y, z, w, h, nx, nz, cell) {
  if (!K.view) return;
  const g = panel(w, h, CELLS[cell % 8]);
  turn(g, nx, nz);
  g.translate(x + nx * 0.03, y, z + nz * 0.03);
  paint(K, 'art', g, 0xffffff, 0);
  const framePart = (a) => { const b = boxGeo(a[0], a[1]); turn(b, nx, nz); b.translate(x + nx * 0.01, y, z + nz * 0.01); paint(K, 'gold', b, P.gold, 0); };
  framePart([[-w / 2 - 0.06, -h / 2 - 0.07, 0], [w / 2 + 0.06, -h / 2, 0.05]]);
  framePart([[-w / 2 - 0.06, h / 2, 0], [w / 2 + 0.06, h / 2 + 0.07, 0.05]]);
  framePart([[-w / 2 - 0.06, -h / 2, 0], [-w / 2, h / 2, 0.05]]);
  framePart([[w / 2, -h / 2, 0], [w / 2 + 0.06, h / 2, 0.05]]);
}

function shelf(K, x0, z0, len, alongX, faceZ) {
  const H = 2.35, D = 0.42;
  if (alongX) {
    const zA = faceZ > 0 ? z0 : z0 - D, zB = faceZ > 0 ? z0 + D : z0;
    K.box([x0,0,zB-.07], [x0 + len, H, zB], 'wood', P.woodDark, { uv: 1 });
    K.box([x0, 0, zA], [x0 + 0.09, H, zB], 'wood', P.wood, { uv: 1 });
    K.box([x0 + len - 0.09, 0, zA], [x0 + len, H, zB], 'wood', P.wood, { uv: 1 });
    for (let y = 0.05; y < H; y += 0.52) K.box([x0, y, zA], [x0 + len, y + 0.06, zB], 'wood', P.wood, { uv: 1, solid: false });
    if (!K.view) return;
    for (let row = 0; row < 4; row++) {
      const y = 0.12 + row * 0.52;
      let x = x0 + 0.12;
      while (x < x0 + len - 0.2) {
        const w = 0.05 + rnd() * 0.06, h = 0.24 + rnd() * 0.13;
        paint(K, 'books', boxGeo([x,y,zA+.012],[x+w,y+h,zA+.29]), pick([0x5a2020, 0x243a5a, 0x2a4a2a, 0x6a5220, 0x402040, 0x704028, 0x203040]), 0);
        x += w + 0.02;
      }
    }
  } else {
    const xA = x0, xB = x0 + D;
    K.box([xA, 0, z0], [xA + 0.07, H, z0 + len], 'wood', P.woodDark, { uv: 1 });
    K.box([xA, 0, z0], [xB, H, z0 + 0.09], 'wood', P.wood, { uv: 1 });
    K.box([xA, 0, z0 + len - 0.09], [xB, H, z0 + len], 'wood', P.wood, { uv: 1 });
    for (let y = 0.05; y < H; y += 0.52) K.box([xA, y, z0], [xB, y + 0.06, z0 + len], 'wood', P.wood, { uv: 1, solid: false });
    if (!K.view) return;
    for (let row = 0; row < 4; row++) {
      const y = 0.12 + row * 0.52;
      let z = z0 + 0.12;
      while (z < z0 + len - 0.2) {
        const w = 0.05 + rnd() * 0.06, h = 0.24 + rnd() * 0.13;
        paint(K, 'books', boxGeo([xB-.24,y,z],[xB-.05,y+h,z+w]), pick([0x5a2020, 0x243a5a, 0x2a4a2a, 0x6a5220, 0x402040, 0x704028]), 0);
        z += w + 0.02;
      }
    }
  }
}

// ------------------------------------------------------------------ upper floor, observatory
function upper(K) {
  // gallery deck ring round the atrium
  const deck = (x0, z0, x1, z1) => K.box([x0, 4.05, z0], [x1, DECK, z1], 'parquet', 0x7c5c40, { uv: 2 });
  deck(-16, 8.6, 16, 12);
  deck(-16, 0, -7, 8.6);
  deck(7, 0, 16, 8.6);
  // upper outer walls
  wall(K, [-16, 4.3, 12], [-7.6, WING, 12.7]);
  wall(K, [7.6, 4.3, 12], [16, WING, 12.7]);
  wall(K, [-16.7, 4.3, 0], [-16, WING, 12]);
  wall(K, [16, 4.3, 0], [16.7, WING, 12]);
  // Build each rail and collider from the same endpoints. The mirrored
  // gallery supplies the opposite landing and the other long side.
  const bal = (x0,z0,x1,z1) => {
    K.box([x0,DECK,z0],[x1,DECK+.92,z1],'stone',0xb0a692,{uv:1.6});
    K.box([x0,DECK+.92,z0],[x1,DECK+1.05,z1],'wood',P.woodDark,{uv:1.2});
    if (!K.view) return;
    const horizontal=x1-x0>z1-z0;
    const n=Math.ceil(Math.max(x1-x0,z1-z0)/2.3);
    for(let i=0;i<=n;i++) {
      const x=horizontal?x0+.12+(x1-x0-.24)*i/n:(x0+x1)/2;
      const z=horizontal?(z0+z1)/2:z0+.12+(z1-z0-.24)*i/n;
      paint(K,'wood',boxGeo([x-.145,DECK,z-.145],[x+.145,DECK+1.05,z+.145]),P.woodDark,1);
      paint(K,'gold',boxGeo([x-.15,DECK+.85,z-.15],[x+.15,DECK+.9,z+.15]),P.gold);
    }
  };
  bal(-6.9,8.35,4.4,8.6);
  bal(-7.15,-8.6,-6.9,8.6);
  K.box([-5, DECK + 0.05, 9.0], [5, DECK + 0.07, 11.6], 'carpet', P.carpet, { solid: false, uv: 2 });
  if (K.s > 0) {   // the x ± walls are symmetric: draw the pair once, not once per half
    pic(K, -15.94, 6.2, 9.6, 1.4, 1.9, 1, 0, 4);
    pic(K, 15.94, 6.2, 4.4, 1.5, 2.0, -1, 0, 0);
    pic(K, 15.94, 6.2, 9.8, 1.2, 1.6, -1, 0, 2);
    pic(K, 15.0, 6.1, 0.5, 1.2, 1.6, -1, 0, 3);
  }
  pic(K, -9.6, 6.1, 11.94, 1.5, 1.9, 0, -1, 1);
  pic(K, 8.6, 6.0, 11.94, 1.2, 1.6, 0, -1, 6);
  // card table
  K.box([-13.3, DECK + 0.74, 9.2], [-11.7, DECK + 0.82, 10.4], 'wood', P.wood, { uv: 1 });
  for (const [x, z] of [[-13.1, 9.4], [-11.9, 10.2]]) K.box([x, DECK, z], [x + 0.14, DECK + 0.74, z + 0.14], 'wood', P.woodDark);
  // the stair landing threshold + the observatory beyond the facade door
  K.box([-1.8, 4.05, 11.9], [1.6, DECK, 12.7], 'parquet', 0x7c5c40, { uv: 1 });
  wall(K, [-3.4, DECK, 12.7], [-3, 7.3, 13.1]);
  wall(K, [3, DECK, 12.7], [3.4, 7.3, 13.1]);
  wall(K, [-1.6, 6.5, 12.7], [1.4, 7.3, 13.1]);
  // Two open observation bays with continuous stone cover at crouch height.
  wall(K, [-3.4, DECK, 14.7], [3.4, 5.38, 15.1]);
  wall(K, [-3.4, 6.78, 14.7], [3.4, 7.3, 15.1]);
  for (const x of [-3.2,0,3.2]) {
    K.box([x-.2,5.38,14.7],[x+.2,6.78,15.1],'stone',0x968876,{uv:1});
    K.box([x-.26,6.62,14.63],[x+.26,6.8,15.17],'stone',0xb0a692,{uv:1});
  }
  wall(K, [-3.4, DECK, 13.1], [-3, 7.3, 14.7]);
  // A second approach from the garden. The portrait conceals a full flanking route.
  wall(K,[3,6.6,13.1],[3.4,7.3,14.7]);
  K.box([3.4,4.05,12.7],[5.3,DECK,15.1],'stone',0xb7aa94);
  K.box([3.4,DECK,14.78],[5.3,5.25,15.1],'stone',0x978c7a);
  K.box([4.14,5.25,14.78],[4.62,5.94,15.1],'stone',0x9a8d7e);
  K.box([4.09,5.94,14.73],[4.67,6.04,15.15],'stone',0xc8beaa);
  K.box([4.91,0,14.71],[5.3,4.05,15.1],'stone',0x978c7a);
  for(let i=0;i<20;i++){
    const x=5.3+i*.37, y=DECK*(19-i)/20;
    if(i<19)K.box([x,0,12.7],[x+.37,y,14.78],'stone',0xb3a38b,{kind:'stair',uv:1.6});
    K.box([x,0,14.78],[x+.37,y+.52,15.1],'stone',0x978c7a);
    K.box([x,y+.52,14.76],[x+.37,y+.6,15.12],'stone',0xc8beaa);
    if(i%3===0||i===19)K.box([x,y+.6,14.89],[x+.055,y+1.21,14.95],'iron',P.iron);
  }
  if(K.view){
    const slope=Math.atan2(DECK,7.4);
    paint(K,'gold',boxGeo([-Math.hypot(7.4,DECK)/2,-.032,-.04],[Math.hypot(7.4,DECK)/2,.032,.04]).rotateZ(-slope).translate(9,DECK/2+1.01,14.92),P.gold);
  }
  lamp(K,4.2,5.9,14.36,0xffc475,6,5);
  K.box([-3.4, 4.05, 12.7], [3.4, DECK, 15.1], 'stone', 0x8c8478, { uv: 2 });
  K.box([-3.6, 7.3, 12.5], [3.6, 7.6, 15.3], 'roof', 0x3e4650, { uv: 2 });
  // balustrade round the observatory
  K.box([-3.35, 4.3, 15.0], [3.35, 5.25, 15.2], 'stone', 0xb0a692, { uv: 1 });
  if (K.view) {
    paint(K, 'iron', cylGeo(0.08, 0.16, 2.3, 8).rotateX(0.55).translate(0, 5.4, 14.0), P.iron, 0);
    paint(K, 'iron', cylGeo(0.3, 0.36, 0.12, 10).translate(0, 4.36, 13.8), 0x3a3a3c, 0);
    paint(K, 'gold', cylGeo(0.11, 0.11, 0.1, 10).rotateX(0.55).translate(0, 6.4, 14.5), P.gold, 0);
    for (let i = 0; i < 3; i++) paint(K, 'iron', boxGeo([-0.05, 4.3, 13.7 + i * 0.35], [0.05, 5.2, 13.8 + i * 0.35]), P.iron, 0);

  }
  lamp(K, 0, 5.7, 13.9, 0x8fb0e0, 5, 6);
  lamp(K, 0, 6.6, 3.0, 0xffb060, 8, 9);   // gallery chandelier light over the atrium
}

// ------------------------------------------------------------------ cellar, tunnel, grotto
function cellar(K) {
  // the cellar / tunnel / grotto pits are added once in shared()
  if (K.view) {
    paint(K, 'stone', new THREE.PlaneGeometry(28, 10, 6, 3).rotateX(-Math.PI / 2).translate(0, CELLAR, 5), 0x6a6458, 3);
    paint(K, 'stone', new THREE.PlaneGeometry(2.4, 7).rotateX(-Math.PI / 2).translate(0, CELLAR, 13.5), 0x645e54, 3);
    paint(K, 'stone', new THREE.PlaneGeometry(8.4, 4.8).rotateX(-Math.PI / 2).translate(0, CELLAR, 19.2), 0x5e584e, 3);
  }
  if (!K.view) {
    for (const [w,a,b] of [[14,0,10],[1.2,10,16.8],[4.2,16.8,21.6]]) {
      deep(K,[-w,CELLAR-.16,a],[w,CELLAR,b],'stone',0x6a6458);
    }
  }
  // pit walls (below ground: gate so the nav grid above stays open)
  deep(K, [-14.5, CELLAR, 0], [-14, 0, 10.5], 'stone', 0x7a7266, { uv: 2.5 });
  deep(K, [14, CELLAR, 0], [14.5, 0, 10.5], 'stone', 0x7a7266, { uv: 2.5 });
  deep(K, [-14.5, CELLAR, 10], [-1.25, 0, 10.5], 'stone', 0x7a7266, { uv: 2.5 });   // north wall, tunnel door gap
  deep(K, [1.25, CELLAR, 10], [14.5, 0, 10.5], 'stone', 0x7a7266, { uv: 2.5 });
  deep(K, [-1.25, -0.38, 10], [1.25, 0, 10.5], 'stone', 0x7a7266, { uv: 2.5 });      // over the tunnel door
  // tunnel + grotto walls
  deep(K, [-1.6, CELLAR, 10], [-1.2, -0.22, 17], 'brick', 0x5c4438, { uv: 2 });
  deep(K, [1.2, CELLAR, 10], [1.6, -0.22, 17], 'brick', 0x5c4438, { uv: 2 });
  deep(K, [-4.6, CELLAR, 16.8], [-4.2, 0, 21.6], 'stone', 0x6a6256, { uv: 2 });
  deep(K, [4.2, CELLAR, 16.8], [4.6, 0, 21.6], 'stone', 0x6a6256, { uv: 2 });
  deep(K, [-4.2, CELLAR, 21.6], [4.2, 0, 22.0], 'stone', 0x6a6256, { uv: 2 });
  // Close the exposed soil on either side of the tunnel mouth.
  for (const [a,b] of [[-4.6,-1.2],[1.2,4.6]]) {
    deep(K,[a,CELLAR,16.45],[b,0,16.8],'stone',0x6a6256,{uv:2});
  }
  // Eight walkable risers with a level landing at both ends.
  for (let i = 0; i < 7; i++) {
    const z1 = 21.6 - i * .52, z0 = z1 - .52;
    K.box([-1.4, CELLAR, z0], [1.4, -.3 * (i + 1), z1], 'stone', 0x8a8276, { uv: 1 });
  }
  // iron skylight grates over the sides of the grotto (the stair lane stays open)
  for (const [x0, x1] of [[-4.2, -1.4], [1.4, 4.2]]) {
    K.box([x0, 0, 16.8], [x1, 0.08, 21.6], 'iron', P.iron, { uv: 1 });
    if (K.view) for (let i = 0; i <= 6; i++) {
      const x = x0 + i * (x1 - x0) / 6;
      paint(K, 'iron', boxGeo([x - 0.04, 0.08, 16.8], [x + 0.04, 0.16, 21.6]), 0x3a3f46, 0);
    }
  }
  // parapet round the grotto hole
  K.box([-4.6, 0, 21.4], [-1.45, 0.5, 22.0], 'stone', 0x9a9080, { uv: 1 });
  K.box([1.45, 0, 21.4], [4.6, 0.5, 22.0], 'stone', 0x9a9080, { uv: 1 });
  K.box([-4.6, 0, 16.8], [-4.2, 0.5, 21.6], 'stone', 0x9a9080, { uv: 1 });
  K.box([4.2, 0, 16.8], [4.6, 0.5, 21.6], 'stone', 0x9a9080, { uv: 1 });
  // columns (north half only: the mirror builds the south row)
  for (const [x, z] of [[-5, 5], [5, 5]]) {
    deep(K, [x - 0.4, CELLAR, z - 0.4], [x + 0.4, -0.22, z + 0.4], 'stone', 0x8e8678, { uv: 1 });
    if (K.view) paint(K, 'stone', boxGeo([x - 0.55, -0.4, z - 0.55], [x + 0.55, -0.22, z + 0.55], 1), 0x9a9282, 1);
  }
  if (K.s > 0) for (const x of [-5, 5]) {   // the columns on the atrium axis exist once
    deep(K, [x - 0.4, CELLAR, -0.4], [x + 0.4, -0.22, 0.4], 'stone', 0x8e8678, { uv: 1 });
    if (K.view) paint(K, 'stone', boxGeo([x - 0.55, -0.4, -0.55], [x + 0.55, -0.22, 0.55], 1), 0x9a9282, 1);
  }
  // wine racks
  if (K.view) {
    for (let row = 0; row < 4; row++) {
      const y = CELLAR + 0.4 + row * 0.46;
      for (let i = 0; i < 10; i++) {
        const z = -8.4 + i * 0.8;
        paint(K, 'wood', boxGeo([-13.95, y, z], [-13.4, y + 0.06, z + 0.75]), P.wood, 1);
        for (let k = 0; k < 3; k++) paint(K, 'wood', cylGeo(0.05, 0.05, 0.32, 6).rotateZ(1.2).translate(-13.65, y + 0.17, z + 0.14 + k * 0.2), 0x2a1c14, 0);
      }
    }
  }
  // barrels (the burst trap) — wine barrels in a cluster
  const barrels = [[-8.6, 2.7, 0.46], [-7.5, 2.2, 0.4], [-9.2, 1.5, 0.38], [-7.1, 3.4, 0.42], [-8.8, 3.7, 0.36], [-6.9, 1.2, 0.34]];
  for (const [x, z, r] of barrels) {
    deep(K, [x - r, CELLAR, z - r], [x + r, CELLAR + r * 2.2, z + r], 'wood', 0x4a3424, { uv: 1 });
    if (K.view) {
      paint(K, 'wood', cylGeo(r, r * 0.86, r * 2.2, 10).translate(x, CELLAR + r * 1.1, z), 0x4a3424, 0);
      for (const k of [0.5, 1.7]) paint(K, 'iron', cylGeo(r * 1.02, r * 1.02, 0.05, 10).translate(x, CELLAR + r * k, z), 0x2c2c2e, 0);
    }
  }
  lamp(K, -8.4, -1.2, 2.6, 0xffb060, 11, 9);
  lamp(K, 3.4, -1.2, 6.2, 0xffb060, 8, 8);
  lamp(K,-1.85,-.83,9.12,0xffc984,5,3);
  // tunnel door frame + glow
  K.box([-1.5, -0.72, 9.85], [-1.2, 0, 10.3], 'brick', 0x4a3a30, { uv: 1 });
  K.box([1.2, -0.72, 9.85], [1.5, 0, 10.3], 'brick', 0x4a3a30, { uv: 1 });
  if (K.view) {
    // roots, a shrine, glowing mushrooms in the grotto
    for (let i = 0; i < 7; i++) paint(K, 'bark', cylGeo(0.05, 0.13, 1.6 + (i % 3) * 0.6, 5).rotateZ(0.2 * (i % 2 ? 1 : -1)).translate(-4.05 + (i % 2) * 0.25, -1.2, 17.3 + i * 0.6), 0x2a2018, 0);
    paint(K, 'stone', boxGeo([1.9, -2.4, 19.2], [2.6, -1.7, 20.0], 1), 0x7a7264, 1);
    paint(K, 'stone', sphGeo(0.3, 6, 5).scale(1, 1.7, 1).translate(2.25, -1.5, 19.6), 0x8a8274, 0);
    for (let i = 0; i < 9; i++) paint(K, 'glow', sphGeo(0.075, 5, 4).translate(-3.4 + (i % 3) * 2.2, -2.1 + (i % 4) * 0.22, 17.4 + ((i * 1.3) % 3.5)), 0x7af0d0, 0);
  }
  for (const [x,z] of [[-1.09,11.4],[1.09,15.55],[-3.9,19.5]]) {
    if (K.view) {
      paint(K,'iron',boxGeo([x-.085,-1.34,z-.12],[x+.085,-.79,z+.12]),P.iron);
      paint(K,'fire',cylGeo(.112,.112,.32,8).translate(x,-1.04,z),0xffcf82);
    }
    lamp(K,x*.72,-1.04,z,0xffb875,7,5);
  }
}

// ------------------------------------------------------------------ garden furniture and the estate
function gardens(K) {
  const r = lcg(90);
  // parterre + fountain (east of the mansion)
  K.box([26, 0, 14], [44, 0.06, 30], 'gravel', 0x7c786c, { solid: false, uv: 4 });
  K.box([28, 0, 18.6], [42, 0.7, 19.9], 'hedge', P.hedge, { uv: 2 });
  K.box([28, 0, 24.6], [42, 0.7, 25.9], 'hedge', P.hedge, { uv: 2 });
  const cx = 35, cz = 22.2, R = 3.9;
  if (K.view) {
    paint(K, 'stone', new THREE.CylinderGeometry(R, R + 0.12, 0.95, 26, 1, true).translate(cx, 0.72, cz), 0xa89e8c, 2);
    paint(K, 'stone', cylGeo(R + 0.24, R + 0.24, 0.2, 26).translate(cx, 1.19, cz), 0xb0a694, 1.5);
    paint(K, 'water', new THREE.CircleGeometry(R - 0.15, 26).rotateX(-Math.PI / 2).translate(cx, 0.72, cz), 0x9fc8d0, 0);
    paint(K, 'stone', cylGeo(0.36, 0.52, 1.7, 10).translate(cx, 1.85, cz), 0xb8ae9a, 1);
    for (let i = 0; i < 3; i++) paint(K, 'stone', cylGeo(0.32 - i * 0.06, 0.36, 0.14, 10).translate(cx, 2.75 + i * 0.16, cz), 0xc0b6a2, 1);
    paint(K, 'stone', cylGeo(0.26, 0.5, 1.1, 8).translate(cx, 3.55, cz), 0xc4baa6, 1);
    paint(K, 'stone', sphGeo(0.17, 6, 4).translate(cx, 4.25, cz), 0xcabfaa, 0);
    for (let i = 0; i < 7; i++) paint(K, 'water', cylGeo(0.02, 0.05, 1.5, 5).translate(cx + Math.cos(i) * 1.5, 1.9, cz + Math.sin(i) * 1.5), 0xaad0da, 0);
  } else {
    K.round(cx, cz, R + 0.3, 1.15);
    K.solid([cx - 0.55, 0, cz - 0.55], [cx + 0.55, 2.2, cz + 0.55], 'tall');
  }
  lamp(K, 35, 3.1, 26.4, 0xbfd8ff, 6, 8);
  // urns
  for (const [x, z] of [[27, 15.4], [43, 15.4], [27, 29.0], [43, 29.0]]) {
    K.box([x - 0.45, 0, z - 0.45], [x + 0.45, 1.0, z + 0.45], 'stone', 0x9a9080, { uv: 1 });
    if (K.view) paint(K, 'leaf', sphGeo(0.55, 7, 5).scale(1, 0.7, 1).translate(x, 1.2, z), 0x4a5a30, 0);
  }
  greenhouse(K, 24, 2, 38, 10);
  maze(K, -48, 4, -30, 20);
  graveyard(K, -50, 22, -36, 38);
  remise(K, -34, 30, -22, 40);
  pavilion(K, 26, 38, 36, 43);
  gatehouse(K, 9, 39, 8, 43);
  // clipped hedges + statues framing the approach
  K.box([-13, 0, 13.2], [-9, 1.6, 14.3], 'hedge', P.hedge, { uv: 2 });
  K.box([8.3, 0, 15.7], [10.33, 1.15, 16.65], 'hedge', P.hedge, { uv: 2 });
  for (const [x, z] of [[-11, 16.5], [11, 16.5], [-20, 14.5], [20, 14.5]]) {
    K.box([x - 0.55, 0, z - 0.55], [x + 0.55, 0.5, z + 0.55], 'stone', 0x9a9080, { uv: 1 });
    if (K.view) {
      paint(K, 'stone', cylGeo(0.2, 0.3, 1.5, 7).translate(x, 1.25, z), 0xb0a692, 1);
      paint(K, 'stone', sphGeo(0.14, 6, 4).translate(x, 2.05, z), 0xb8ae9a, 0);
    }
  }
  for (const [x, z] of [[-7.3, 18], [7.3, 22], [-7.3, 27], [7.3, 31]]) {
    K.box([x - 0.35, 0, z - 0.9], [x + 0.35, 0.45, z + 0.9], 'wood', P.woodDark, { uv: 1 });
    K.box([x - 0.35, 0.45, z + 0.75], [x + 0.35, 1.0, z + 0.9], 'wood', P.woodDark, { uv: 1 });
  }
  for (const [x, z] of [[-10.5, 20], [10.5, 20], [-10.5, 30], [10.5, 30], [-10.5, 37], [10.5, 37], [-23, 18], [23, 18], [-26, 26], [26, 26], [-19, 33.5], [19, 33.5]]) tree(K, x, z, 3.2 + ((Math.abs(x * 7 + z) % 5) * 0.45), r);
  for (const [x, z] of [[5.6, 26], [-5.6, 34], [13.5, 23.4], [-17.5, 23.4], [40, 41], [-40, 41], [48, 12], [-48, 12]]) lantern(K, x, z);
}

function tree(K, x, z, h, r) {
  K.box([x - 0.3, 0, z - 0.3], [x + 0.3, h * 0.6, z + 0.3], 'bark', 0x3a2c1e, { uv: 1 });
  if (K.view) {
    paint(K, 'bark', cylGeo(0.22, 0.42, h * 0.7, 6).translate(x, h * 0.35, z), 0x3c2c1c, 0);
    for (let i = 0; i < 3; i++) paint(K, 'leaf', sphGeo(h * (0.4 - i * 0.07), 8, 6).scale(1, 0.75, 1).translate(x + (r() - 0.5) * 0.8, h * (0.62 + i * 0.15), z + (r() - 0.5) * 0.8), [0x34502c, 0x3e5c32, 0x2a4224][i], 0);
  }
  K.round(x, z, 0.44, 2.4);
}

function lantern(K, x, z) {
  K.box([x - 0.12, 0, z - 0.12], [x + 0.12, 2.5, z + 0.12], 'iron', P.iron, { uv: 1 });
  K.box([x - 0.3, 2.5, z - 0.3], [x + 0.3, 2.95, z + 0.3], 'iron', P.iron, { uv: 1 });
  if (K.view) {
    paint(K, 'fire', boxGeo([x - 0.21, 2.58, z - 0.21], [x + 0.21, 2.88, z + 0.21]), 0xffc070, 0);
    paint(K, 'iron', new THREE.ConeGeometry(0.38, 0.26, 4).translate(x, 3.05, z), P.iron, 0);
  }
  lamp(K, x, 2.7, z, 0xffb060, 6, 7);
}

// A roof plane and its two end triangles share the same eave and ridge.
// Collision slope uses the world axis after the half-map rotation.
function pitchRoof(K, axis, from, to, edge, peak, eave, high, glass, ends) {
  const xSlope = axis === 'x';
  const point = (u, y, v) => xSlope ? [u, y, v] : [v, y, u];
  const pitch = (high - eave) / (peak - edge);
  const thickness = glass ? .065 : .15;
  const panelBox = (a, b, depth) => {
    const min = point(Math.min(edge, peak), eave - (depth === Infinity ? 0 : depth), a);
    const max = point(Math.max(edge, peak), high, b);
    const [lo, hi] = K.mir(min, max);
    K.occ.add(V3(lo), V3(hi), 'roof').slope = { axis, pitch: pitch * K.s, eave, thickness: depth };
  };
  if (!K.view) {
    panelBox(from, to, thickness);
    for (const [a,b] of ends) panelBox(a,b,Infinity);
    return;
  }
  const key = glass ? 'glass' : 'roof';
  const color = glass ? 0x94c4c5 : 0x9aa4b0;
  const corners = y => [point(edge,eave-y,from),point(peak,high-y,from),
    point(peak,high-y,to),point(edge,eave-y,to)];
  paint(K,key,face(...corners(0),[0,1,0]),color,2.4);
  paint(K,key,face(...corners(thickness),[0,-1,0]),color,2.4);
  for (const [a,b] of ends) {
    for (const v of [a,b]) {
      const normal = point(0,0,v === a ? -1 : 1);
      paint(K,glass ? 'glass' : 'plaster',tri(point(edge,eave,v),point(peak,high,v),
        point(peak,eave,v),normal),glass ? color : P.plasterDark,2.4);
    }
  }
  // Narrow rafters follow the incline instead of filling the space below it.
  const length = Math.hypot(peak-edge,high-eave);
  const count = Math.ceil((to-from)/(glass ? 2 : 3.2));
  for (let i=0;i<=count;i++) {
    const v = from+(to-from)*i/count;
    const w = glass ? .086 : .16;
    const beam = new THREE.BoxGeometry(...point(length,w,w));
    if (xSlope) beam.rotateZ(Math.atan(pitch));
    else beam.rotateX(-Math.atan(pitch));
    beam.translate(...point((edge+peak)/2,(eave+high)/2-thickness,v));
    paint(K,glass ? 'iron' : 'wood',beam,glass ? P.iron : P.woodDark,1.5);
  }
}

function glassHall(K, x0, z0, x1, z1, attached) {
  const sill = attached ? .15 : .55, eave = attached ? 4 : 3.4;
  const zc = (z0+z1)/2, ridge = eave+1.6;
  const pane = (l,r,a,b,base=sill) => {
    if (base === sill) K.box([l,0,a],[r,sill,b],'brick',0x6a4034,{uv:2});
    K.box([l,base,a],[r,eave,b],'glass',0x9ac0b8,{kind:'tall'});
  };
  const beam = (min,max) => K.box(min,max,'iron',P.iron,{solid:false});
  for (const z of [z0,z1-.14]) {
    pane(x0,x1,z,z+.14);
    beam([x0,eave-.09,z-.025],[x1,eave+.04,z+.165]);
    const n = Math.ceil((x1-x0)/2);
    for(let i=0;i<=n;i++) {
      const x=x0+(x1-x0)*i/n;
      beam([x-.056,sill,z-.02],[x+.056,eave,z+.16]);
    }
  }
  // A clear two-metre opening at either end of the planting aisle.
  // The attached winter garden opens directly into the dining room.
  const ends = [];
  for (const x of attached ? [x1-.14] : [x0,x1-.14]) {
    ends.push([x,x+.14]);
    pane(x,x+.14,z0+.14,zc-1);
    pane(x,x+.14,zc+1,z1-.14);
    pane(x,x+.14,zc-1,zc+1,2.9);
    for (const z of [zc-1.05,zc+1.05]) beam([x-.04,0,z-.05],[x+.18,eave,z+.05]);
    beam([x-.04,2.9,zc-1],[x+.18,3.02,zc+1]);
    beam([x-.025,eave-.09,z0],[x+.165,eave+.04,z1]);
    beam([x,eave,zc-.045],[x+.14,ridge,zc+.045]);
  }
  for(const z of [z0,z1]) pitchRoof(K,'z',x0,x1,z,zc,eave,ridge,true,ends);
  beam([x0,ridge-.08,zc-.07],[x1,ridge+.05,zc+.07]);
}

function greenhouse(K, x0, z0, x1, z1) {
  glassHall(K,x0,z0,x1,z1,false);
  K.box([x0+.14,0,z0+.14],[x1-.14,.06,z1-.14],'gravel',0x6a665c,{solid:false,uv:3});
  if (K.view) {
    for (let i = 0; i < 2; i++) {
      K.box([x0 + 0.6, 0, z0 + 1.2 + i * 4.2], [x1 - 0.6, 0.42, z0 + 2.6 + i * 4.2], 'wood', P.woodDark, { uv: 1 });
      for (let j = 0; j < 7; j++) {
        const x = x0 + 1.2 + j * 1.9, z = z0 + 1.9 + i * 4.2;
        paint(K, 'leaf', sphGeo(0.4, 6, 5).scale(1, 0.9, 1).translate(x, 0.68, z), pick([0x2e5a2c, 0x3a6a30, 0x24502a]), 0);
        if (j % 2) paint(K, 'cloth', sphGeo(0.09, 5, 4).translate(x + 0.2, 1.02, z), 0xc86060, 0);
      }
    }
    K.box([x1 - 4.0, 0.5, z0 + 0.55], [x1 - 1.2, 0.92, z0 + 1.15], 'wood', P.wood, { uv: 1 });
    for (let i = 0; i < 3; i++) paint(K, 'brick', cylGeo(0.22, 0.16, 0.3, 8).translate(x1 - 1.6 - i * 0.7, 1.07, z0 + 0.8), 0x6a4034, 0);
  }
  lamp(K, (x0 + x1) / 2, 2.9, z0 + 2, 0xbfe0c0, 5, 7);
}

function maze(K, x0, z0, x1, z1) {
  const H = 2.25, T = 0.9;
  const walls = [
    [x0, z0, x1, z0 + T], [x0, z0, x0 + T, z1],
    [x1 - T, z0 + 3.2, x1, z1], [x0, z1 - T, x1, z1],
    [x0 + 4.6, z0 + 4.0, x1 - 3.0, z0 + 4.9],
    [x0 + 4.6, z0 + 7.8, x1 - 6.2, z0 + 8.7],
    [x0 + 8.2, z0 + 4.9, x0 + 9.1, z0 + 11.4],
    [x0 + 12.2, z0 + 4.9, x0 + 13.1, z0 + 15.6],
    [x0 + 4.6, z0 + 11.4, x0 + 8.2, z0 + 12.3],
    [x1 - 5.4, z0 + 11.4, x1, z0 + 12.3],
    [x0, z0 + 7.8, x0 + T, z0 + 12.3],
    [x0, z0 + 15.6, x0 + 4.6, z0 + 16.5],
  ];
  for (const [a, b, c, d] of walls) K.box([a, 0, b], [c, H, d], 'hedge', P.hedge, { uv: 2.5 });
  K.box([x0 + 0.4, 0, z0 + 0.4], [x1 - 0.4, 0.06, z1 - 0.4], 'gravel', 0x6e6a60, { solid: false, uv: 3 });
  if (K.view) {
    paint(K, 'stone', boxGeo([x0 + 13.2, 0.05, z0 + 8.4], [x0 + 15.0, 0.55, z0 + 9.0]), 0x9a9282, 1);
    paint(K, 'stone', sphGeo(0.42, 6, 5).translate(x0 + 14.1, 1.35, z0 + 8.7), 0xb0a692, 0);
  }
  for (const [x, z] of [[x0 + 14.1, z0 + 2.0], [x0 + 2.0, z0 + 18.2]]) lantern(K, x, z);
  lamp(K, x0 + 14, 2.4, z0 + 8.7, 0xffb870, 7, 9);
}

function graveyard(K, x0, z0, x1, z1) {
  const H = 0.9;
  K.box([x0, 0, z0], [x1, H, z0 + 0.4], 'stone', 0x8e8678, { uv: 2 });
  K.box([x0, 0, z1 - 0.4], [x1, H, z1], 'stone', 0x8e8678, { uv: 2 });
  K.box([x0, 0, z0], [x0 + 0.4, H, z1], 'stone', 0x8e8678, { uv: 2 });
  K.box([x1 - 0.4, 0, z0], [x1, H, z0 + 5.0], 'stone', 0x8e8678, { uv: 2 });
  K.box([x1 - 0.4, 0, z0 + 8.8], [x1, H, z1], 'stone', 0x8e8678, { uv: 2 });
  K.box([x1 - 0.4, 0, z0 + 5.0], [x1, 1.7, z0 + 5.7], 'stone', 0x9a9080, { uv: 1 });
  K.box([x1 - 0.4, 0, z0 + 8.1], [x1, 1.7, z0 + 8.8], 'stone', 0x9a9080, { uv: 1 });
  if (K.view) for (let i = 0; i < 3; i++) paint(K, 'iron', boxGeo([x1 - 0.24, 0.2 + i * 0.15, z0 + 5.7], [x1 - 0.12, 0.3 + i * 0.15, z0 + 8.1]), P.iron, 0);
  const stones = [];
  for (let i = 0; i < 5; i++) stones.push([x0 + 3.4 + i * 2.0, z0 + 3.0, 0.7, 1.1]);
  for (let i = 0; i < 4; i++) stones.push([x0 + 4.4 + i * 2.0, z0 + 7.2, 0.8, 1.3]);
  for (let i = 0; i < 3; i++) stones.push([x0 + 3.6 + i * 2.4, z0 + 11.0, 0.6, 0.9]);
  for (const [i, [x, z, w, h]] of stones.entries()) {
    const min = [x - w / 2, 0, z - 0.16], max = [x + w / 2, h, z + 0.16];
    K.solid(min, max);
    if (!K.model('detail_memorial' + i % 3, x, 0, z, {
      face: ['stone', 0x948b7d, 1], base: ['stone', 0x736b60, 1], relief: ['stone', 0x574e44, 1],
    }, 0, [w, h, 1])) {
      K.box(min, max, 'stone', 0x847c6e, { uv: 1, solid: false });
      paint(K, 'stone', sphGeo(w / 2, 7, 4).scale(1, 0.55, 1).translate(x, h, z), 0x847c6e, 0);
      paint(K, 'stone', boxGeo([x - w * 0.35, h * 0.55, z + 0.17], [x + w * 0.35, h * 0.62, z + 0.19]), 0x6a6256, 0);
      paint(K, 'stone', boxGeo([x - 0.02, h * 0.25, z + 0.17], [x + 0.02, h * 0.75, z + 0.19]), 0x6a6256, 0);
      paint(K, 'stone', boxGeo([x - w * 0.18, h * 0.45, z + 0.17], [x + w * 0.18, h * 0.5, z + 0.19]), 0x6a6256, 0);
    }
  }
  for (const [x, z] of [[x0 + 5.0, z0 + 5.2], [x0 + 9.2, z0 + 9.2]]) {
    K.box([x - 1.1, 0, z - 0.6], [x + 1.1, 0.9, z + 0.6], 'stone', 0x9a9080, { uv: 1 });
    if (K.view) paint(K, 'stone', boxGeo([x - 1.2, 0.9, z - 0.7], [x + 1.2, 1.05, z + 0.7], 1), 0xa49a88, 1);
  }
  // mausoleum
  const mx0 = x0 + 6.5, mx1 = x0 + 11.5, mz0 = z0 + 12.8, mz1 = z0 + 16.8;
  K.box([mx0, 0, mz0], [mx0 + 0.5, 4.2, mz1], 'stone', 0x9a9282, { uv: 2 });
  K.box([mx1 - 0.5, 0, mz0], [mx1, 4.2, mz1], 'stone', 0x9a9282, { uv: 2 });
  K.box([mx0, 0, mz0], [mx1, 4.2, mz0 + 0.5], 'stone', 0x9a9282, { uv: 2 });
  K.box([mx0, 0, mz1 - 0.5], [mx0 + 1.3, 4.2, mz1], 'stone', 0x9a9282, { uv: 2 });
  K.box([mx1 - 1.3, 0, mz1 - 0.5], [mx1, 4.2, mz1], 'stone', 0x9a9282, { uv: 2 });
  K.box([mx0 + 1.3, 2.9, mz1 - 0.5], [mx1 - 1.3, 4.2, mz1], 'stone', 0x9a9282, { uv: 2 });
  K.box([mx0, 4.2, mz0], [mx1, 4.6, mz1], 'roof', 0x3e4650, { uv: 2 });
  K.box([mx0 + 2.2, 0, mz0 + 1.4], [mx1 - 2.2, 0.95, mz0 + 2.7], 'stone', 0x8e8678, { uv: 1 });
  for (const x of [mx0+.7,mx1-.7]) K.box([x-.3,0,mz1],[x+.3,4.3,mz1+.45],'stone',0xb0a692,{uv:2});
  if (K.view) {
    paint(K, 'stone', sphGeo(0.55, 8, 5).scale(1, 0.65, 1.5).translate((mx0 + mx1) / 2, 4.6, (mz0 + mz1) / 2), 0xb8ae9a, 0);
    pic(K, (mx0 + mx1) / 2, 2.5, mz0 + 0.52, 1.4, 1.6, 0, 1, 3);
  }
  lamp(K, mx0 + 2.4, 1.7, mz1 + 0.9, 0xffb060, 4, 5);
  for (const [x, z] of [[x0 + 2.0, z0 + 12.6], [x1 - 2.6, z0 + 12.0], [x0 + 12.8, z0 + 2.2]]) tree(K, x, z, 5.5, lcg((Math.abs(x * 13 + z)) | 0));
}

function remise(K, x0, z0, x1, z1) {
  const H = 4.7;
  K.box([x0, 0, z0], [x0 + 0.5, H, z1], 'stone', 0x9a9282, { uv: 2 });
  K.box([x1 - 0.5, 0, z0], [x1, H, z1], 'stone', 0x9a9282, { uv: 2 });
  K.box([x0, 0, z0], [x1, H, z0 + 0.5], 'stone', 0x9a9282, { uv: 2 });
  K.box([x0, 0, z1 - 0.5], [x0 + 3.4, H, z1], 'stone', 0x9a9282, { uv: 2 });
  K.box([x1 - 3.4, 0, z1 - 0.5], [x1, H, z1], 'stone', 0x9a9282, { uv: 2 });
  K.box([x0 + 3.4, 3.7, z1 - 0.5], [x1 - 3.4, H, z1], 'stone', 0x9a9282, { uv: 2 });
  K.box([x0 + 0.5, 0, z0 + 0.5], [x1 - 0.5, 0.06, z1 - 0.5], 'stone', 0x7a7266, { solid: false, uv: 3 });
  if (K.view) {
    const zc = (z0 + z1) / 2;
    paint(K, 'roof', face([x0 - 0.3, H, z0 - 0.2], [x1 + 0.3, H, z0 - 0.2], [x1 + 0.3, H + 2.3, zc], [x0 - 0.3, H + 2.3, zc], [0, 1, 0]), 0x3e4650, 3);
    paint(K, 'roof', face([x0 - 0.3, H + 2.3, zc], [x1 + 0.3, H + 2.3, zc], [x1 + 0.3, H, z1 + 0.2], [x0 - 0.3, H, z1 + 0.2], [0, 1, 0]), 0x3e4650, 3);
    paint(K, 'plaster', tri([x0, H, z1 - 0.5], [x0, H + 2.3, zc], [x0, H, z0 + 0.5], [-1, 0, 0]), P.plasterDark, 2);
    paint(K, 'plaster', tri([x1, H, z0 + 0.5], [x1, H + 2.3, zc], [x1, H, z1 - 0.5], [1, 0, 0]), P.plasterDark, 2);
    paint(K, 'wood', boxGeo([x0 + 0.6, 2.7, z0 + 0.6], [x1 - 0.6, 2.85, z0 + 5.2]), P.wood, 1);
    for (let i = 0; i < 10; i++) paint(K, 'cloth', boxGeo([x0 + 1.2 + (i % 4) * 2.4, 2.85 + (i * 0.17) % 0.4, z0 + 1.0 + ((i * 1.7) % 3.4)], [x0 + 2.1 + (i % 4) * 2.4, 3.15 + (i * 0.17) % 0.4, z0 + 1.7 + ((i * 1.7) % 3.4)]), 0x8a7434, 0);
    // carriage
    paint(K, 'wood', boxGeo([x0 + 3.2, 0.8, z0 + 3.2], [x0 + 7.0, 1.95, z0 + 4.9]), 0x3a2a1e, 1);
    paint(K, 'wood', boxGeo([x0 + 3.0, 1.95, z0 + 3.0], [x0 + 7.2, 2.4, z0 + 5.1]), 0x2e2016, 1);
    for (const [wx, wz] of [[x0 + 3.6, z0 + 3.1], [x0 + 6.4, z0 + 3.1], [x0 + 3.6, z0 + 5.0], [x0 + 6.4, z0 + 5.0]])
      paint(K, 'iron', cylGeo(0.44, 0.44, 0.12, 12).rotateX(Math.PI / 2).translate(wx, 0.52, wz), 0x2c2c2e, 0);
    paint(K, 'wood', boxGeo([x0 + 7.0, 1.05, z0 + 3.8], [x0 + 8.3, 1.25, z0 + 4.3]), P.wood, 1);
    paint(K, 'fire', boxGeo([x0 + 1.0, 2.2, z1 - 0.6], [x0 + 1.3, 2.5, z1 - 0.3]), 0xffc070, 0);
  }
  lamp(K, (x0 + x1) / 2, 2.7, (z0 + z1) / 2, 0xffb060, 6, 8);
  for (const [x, z] of [[x0 - 2.4, z1 + 1.4], [x1 + 2.4, z1 + 1.4]]) tree(K, x, z, 4.6, lcg((Math.abs(x * 3 + z)) | 0));
}

function pavilion(K, x0, z0, x1, z1) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = Math.min(x1 - x0, z1 - z0) / 2;
  K.box([cx - r, 0, cz - r], [cx + r, 0.36, cz + r], 'stone', 0xa89e8c, { uv: 1 });
  if (K.view) {
    paint(K, 'stone', new THREE.CylinderGeometry(r, r, 0.36, 8).translate(cx, 0.18, cz), 0xa89e8c, 2);
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3 + 0.26;
      paint(K, 'stone', cylGeo(0.16, 0.2, 3.0, 8).translate(cx + Math.cos(a) * (r - 0.6), 1.86, cz + Math.sin(a) * (r - 0.6)), 0xb0a692, 1);
      paint(K, 'stone', boxGeo([cx + Math.cos(a) * (r - 0.7) - 0.5, 0.36, cz + Math.sin(a) * (r - 0.7) - 0.06], [cx + Math.cos(a) * (r - 0.7) + 0.5, 1.0, cz + Math.sin(a) * (r - 0.7) + 0.06]), 0xb0a692, 1);
    }
    paint(K, 'roof', cylGeo(r + 0.3, r - 0.4, 1.8, 8).translate(cx, 4.2, cz), 0x3e4650, 2);
    paint(K, 'gold', sphGeo(0.22, 8, 5).translate(cx, 5.25, cz), P.gold, 0);
    for (const [dx, dz] of [[-1.4, 0.6], [1.4, -0.6]]) {
      paint(K, 'wood', boxGeo([cx + dx - 0.7, 0.36, cz + dz - 0.25], [cx + dx + 0.7, 0.46, cz + dz + 0.25]), P.wood, 1);
      paint(K, 'wood', boxGeo([cx + dx - 0.7, 0.46, cz + dz - 0.25], [cx + dx + 0.7, 0.96, cz + dz - 0.15]), P.woodDark, 1);
    }
    for (let i = 0; i < 8; i++) { const a = i * 0.79; paint(K, 'leaf', sphGeo(0.5, 6, 4).translate(cx + Math.cos(a) * (r + 0.35), 1.0 + (i % 3) * 0.7, cz + Math.sin(a) * (r + 0.35)), 0x2c4a2a, 0); }
  }
  lamp(K, cx, 3.5, cz, 0xffcf90, 8, 9);
}

function gatehouse(K, x0, z0) {
  for (const sx of [-1, 1]) {
    const x = sx * x0;
    K.box([x - 0.9, 0, z0], [x + 0.9, 5.0, z0 + 4], 'stone', 0xa89e8c, { uv: 2 });
    if (K.view) {
      paint(K, 'stone', boxGeo([x - 1.12, 5.0, z0 - 0.2], [x + 1.12, 5.45, z0 + 4.2], 1), 0x93897a, 2);
      paint(K, 'stone', sphGeo(0.35, 6, 5).translate(x, 5.65, z0 + 2), 0xb0a692, 0);
      paint(K, 'iron', boxGeo([x - 0.5, 0.4, z0 - 0.06], [x + 0.5, 3.6, z0]), P.iron, 0);
    }
  }
  // Fold the grilles back against the piers, out of the spawn lane.
  for(const s of [-1,1]){
    const x=s*(x0-1);
    for(const h of [.3,1.72]) K.box([x-.09,h,z0],[x+.09,h+.12,z0+4],'iron',P.iron);
    for(let i=0;i<=12;i++){
      const z=z0+i/3;
      K.box([x-.055,.3,z-.035],[x+.055,2.02,z+.035],'iron',P.iron,{solid:false});
    }
  }
  lamp(K, 0, 3.7, z0 + 0.7, 0xffb060, 8, 10);
}

// ------------------------------------------------------------------ easter eggs
function eggs(K) {
  // a suit of armour by the stair: the head turns to watch a player who comes close
  K.box([3.02, 0, 6.4], [4.02, 0.92, 7.4], 'stone', 0x8e8678, { uv: 1 });
  K.solid([3.30,.92,6.59],[3.72,2.18,7.21]);
  K.solid([3.31,2.18,6.72],[3.69,2.55,7.08]);
  if (K.view) { K.knights.push({ x: 3.52, z: 6.9, s: K.s }); }
  // a grand piano in the dining room that plays by itself
  if (K.view) { K.pianos.push({ x: 13.16, z: 9.1, s: K.s }); }
  K.solid([12.18,0,8.75],[14.14,.96,9.81]);
  K.solid([12.18,0,8.3],[13.04,.94,8.75]);
  K.solid([12.76,.94,9.09],[13.56,1.3,9.28]);
}

// ------------------------------------------------------------------ secrets
// Anchor at the mounting surface. Collision, model and illuminated crown share one transform.
function mechanism(id,trigger,x,y,z,nx=0,nz=-1,look='lever'){
  const depth=.18, half=.14, x1=x+nx*depth,z1=z+nz*depth;
  const box=[[Math.min(x,x1)-Math.abs(nz)*half,y-.213,Math.min(z,z1)-Math.abs(nx)*half],
             [Math.max(x,x1)+Math.abs(nz)*half,y+.213,Math.max(z,z1)+Math.abs(nx)*half]];
  return {id,triggers:[trigger],box,look,x,y,z,nx,nz};
}
const SECRETS = {
  switches: [
    mechanism('candle','hearth',-15.3,1.56,10.64,1,0,'candle'),
    mechanism('latch','hearth',-17.95,1.37,10.42,1,0),
    mechanism('book','shelf',-12.84,1.37,11.56,0,-1,'book'),
    mechanism('pull','shelf',-14,-1.03,1.58,1,0),
    mechanism('lion','painting',1.8,5.97,12),
    mechanism('moon','painting',4.38,5.51,14.78),
    mechanism('valve','tunnel',-1.89,-1.17,10),
    mechanism('sluice','tunnel',1.2,-1.17,11.69,-1,0),
    mechanism('bell','chandelier',-2.95,1.62,12),
    mechanism('spigot','barrels',-6.68,-1.87,3.4,1,0),
  ],
  passages: [
    { id: 'hearth', door: [[-16.05, 0, 8.6], [-15.85, 2.2, 10.4]], motion: 'sink', travel: [0, -2.25, 0] },
    { id: 'shelf', door: [[-14, 0, 6.02], [-12.72, 2.4, 6.5]], motion: 'slide', travel: [-1.36, 0, 0] },
    { id: 'painting', door: [[-1.6, DECK, 11.91], [1.4, 6.5, 12.12]], motion: 'slide', travel: [3.1, 0, 0] },
    { id: 'tunnel', door: [[-1.25, -2.4, 9.8], [1.25, -0.38, 10.1]], motion: 'slide', travel: [2.9, 0, 0] },
  ],
  traps: [
    { id: 'chandelier', area: [[-3.0, 0, 3.4], [3.0, 3.2, 8.6]], kind: 'fall', pos: [0, 8.5, 6.0], warn: 1.1, cooldown: 32 },
    { id: 'barrels', area: [[-10.2, -2.4, 1.0], [-6.4, -0.2, 4.5]], kind: 'burst', pos: [-8.2, -0.9, 2.7], warn: 0.9, cooldown: 28 },
  ],
};

function registerSecrets(K, secrets) {
  K.secrets = secrets;
  for (const s of [1, -1]) {
    K.s = s;
    for (const sw of SECRETS.switches) K.addSwitch({ id: sw.id, box: sw.box, look: sw.look, triggers: sw.triggers });
    for (const p of SECRETS.passages) {
      const door = K.addPassage({ id: p.id, door: p.door, motion: p.motion, travel: p.travel, kind: 'tall', openFor: 20 });
      // Keep the panel clear while a player is using the room behind it.
      const bounds = p.id === 'hearth' ? [[-18.1,0,7.9],[-15.85,2.9,11.1]]
        : p.id === 'painting' ? [[-3.4,DECK,11.91],[3.4,7.3,15.1]] : null;
      if (bounds) {
        const [min,max] = K.mir(...bounds);
        door.occupancy = { min: V3(min), max: V3(max) };
      }
    }
    for (const t of SECRETS.traps) K.addTrap({ id: t.id, area: t.area, kind: t.kind, warn: t.warn, cooldown: t.cooldown, pos: t.pos });
  }
  K.s = 1;
}

// the visible, moving parts of the secrets (world coordinates; the view gives them to SecretsView)
function secretVisuals(K) {
  const D = (g) => { if (K.s < 0) g.rotateY(Math.PI); return g; };
  for (const p of SECRETS.passages) {
    const [[x0, y0, z0], [x1, y1, z1]] = p.door;
    let g, key;
    if (p.id === 'hearth') {
      g = boxGeo([x0, y0, z0], [x1, y1, z1], 2); worldUV(g, 2); setColor(g, 0x6e6458); key = 'stone';
    } else if (p.id === 'shelf') {
      const parts = [];
      parts.push(boxGeo([x0, y0, z0], [x1, y1, z1 - 0.27]));
      for (let row = 0; row < 4; row++) {
        const y = y0 + 0.08 + row * 0.56;
        parts.push(boxGeo([x0, y, z1 - 0.04], [x1, y + 0.05, z1]));
        let x = x0 + 0.08;
        while (x < x1 - 0.12) {
          const bw = 0.05 + rnd() * 0.07, bh = 0.25 + rnd() * 0.14;
          parts.push(boxGeo([x, y + 0.06, z1 - 0.26], [x + bw, y + 0.06 + bh, z1 - 0.05]));
          x += bw + 0.02;
        }
      }
      parts.forEach((piece,i)=>setColor(piece,i===0?0x352421:piece.parameters.width>1?0x805133:
        [0x663444,0x844820,0x1e4d44,0x273b62,0x6a4621][i%5]));
      g = mergeDyn(parts); key = 'books';
    } else if (p.id === 'painting') {
      // A solid canvas also occludes the gallery from the observatory side.
      g = boxGeo([x0,y0,z0],[x1,y1,z1]);
      const uv = g.attributes.uv;
      for (let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)*.25,uv.getY(i)*.5);
      setColor(g,0xffffff);
      key = 'art';
    } else {
      g = boxGeo([x0, y0, z0], [x1, y1, z1], 1); worldUV(g, 2); setColor(g, 0x4a3828); key = 'wood';
    }
    D(g);
    dyn(K, { kind: 'passage', id: K.s > 0 ? p.id : `${p.id}-s`, key, g });
  }
  for (const sw of SECRETS.switches) {
    const {x,y,z,nx,nz}=sw;
    const trap=sw.triggers[0]==='barrels'||sw.triggers[0]==='chandelier';
    const roles={dark:['iron',0x344044],gold:['gold',0xfac672],steel:['stone',0xffe6bc],red:['books',trap?0xc63824:0x167665]};
    if(!K.model('manor_key_'+sw.id,x,y,z,roles,Math.atan2(nx,nz))){
      const disk=cylGeo(.135,.135,.064,16).rotateX(Math.PI/2).rotateY(Math.atan2(nx,nz));
      paint(K,'gold',disk.translate(x+.032*nx,y,z+.032*nz),P.gold);
    }
    dyn(K,{kind:'switch',id:K.s>0?sw.id:sw.id+'-s',trap,
      pos:[(x+.057*nx)*K.s,y+.161,(z+.057*nz)*K.s]});
  }
  // chandelier trap mesh
  {
    const t = SECRETS.traps[0], [cx, cy, cz] = t.pos;
    const iron = [], fire = [], brass = [];
    iron.push(new THREE.TorusGeometry(1.15, 0.06, 6, 18).rotateX(Math.PI / 2).translate(cx, cy, cz));
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      iron.push(new THREE.CylinderGeometry(0.03, 0.03, 0.75, 5).translate(cx + Math.cos(a) * 1.15, cy + 0.38, cz + Math.sin(a) * 1.15));
      fire.push(new THREE.ConeGeometry(0.055, 0.22, 4).translate(cx + Math.cos(a) * 1.15, cy + 0.88, cz + Math.sin(a) * 1.15));
      iron.push(new THREE.CylinderGeometry(0.02, 0.02, 1.9, 4).translate(cx + Math.cos(a) * 1.15, cy + 1.7, cz + Math.sin(a) * 1.15));
    }
    iron.push(new THREE.CylinderGeometry(0.035, 0.035, 3.6, 4).translate(cx, cy + 2.3, cz));
    // A brass crown, suspended crystal drops and looped chains on the falling fixture.
    for(const [r,h] of [[1.14,.11],[.65,1.42],[.32,2.4]]){
      brass.push(new THREE.TorusGeometry(r,.038,6,36).rotateX(Math.PI/2).translate(cx,cy+h,cz));
    }
    for(let i=0;i<16;i++){
      const a=i*Math.PI/8, x=cx+1.15*Math.cos(a), z=cz+1.15*Math.sin(a);
      brass.push(new THREE.CylinderGeometry(.065,.033,.22,8).translate(x,cy+.18,z));
      fire.push(new THREE.OctahedronGeometry(.066).scale(1,1.65,1).translate(x,cy+.025,z));
      if(i%2)continue;
      const path=new THREE.QuadraticBezierCurve3(new THREE.Vector3(x,cy+.18,z),
        new THREE.Vector3(cx+.9*Math.cos(a),cy+1.95,cz+.9*Math.sin(a)),new THREE.Vector3(cx,cy+2.7,cz));
      brass.push(new THREE.TubeGeometry(path,12,.022,5,false));
    }
    const gb=mergeDyn(brass);setColor(gb,0xf3be65);D(gb);
    const gi = mergeDyn(iron), gf = mergeDyn(fire);
    for (const g of [gi, gf]) D(g);
    dyn(K, { kind: 'trap', id: K.s > 0 ? t.id : `${t.id}-s`, parts: [{ key: 'iron', g: gi }, { key: 'fire', g: gf }, {key:'gold',g:gb}], drop: cy - 0.16, at: [cx * K.s, cy, cz * K.s], flash: false });
  }
  // barrel burst flash
  {
    const t = SECRETS.traps[1], [bx, by, bz] = t.pos;
    const g = sphGeo(0.65, 8, 6).translate(bx, by, bz);
    D(g);
    dyn(K, { kind: 'trap', id: K.s > 0 ? t.id : `${t.id}-s`, parts: [{ key: 'glow', g }], drop: 0, at: [bx * K.s, by, bz * K.s], flash: true });
  }
}

function mergeDyn(geos) {
  const clean = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  if (!clean[0].attributes.color) for (const g of clean) setColor(g, 0xffffff);
  if (clean[0].attributes.uv) { /* keep */ } else for (const g of clean) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  let n = 0; for (const g of clean) n += g.attributes.position.count;
  const out = new THREE.BufferGeometry();
  for (const [k, w] of Object.entries({ position: 3, normal: 3, uv: 2, color: 3 })) {
    if (!clean[0].attributes[k]) continue;
    const arr = new Float32Array(n * w); let o = 0;
    for (const g of clean) { arr.set(g.attributes[k].array, o); o += g.attributes[k].array.length; }
    out.setAttribute(k, new THREE.BufferAttribute(arr, w));
  }
  return out;
}

// ------------------------------------------------------------------ create
export function createManor() {
  const occ = new Occluders();
  occ.bounds = { minX: -HX, maxX: HX, minZ: -HZ, maxZ: HZ };
  const K = new Kit(occ, false);
  K.view = false;
  K.field = { halfX: HX, halfZ: HZ, wallH: 3.2 };
  K.s = 1;
  build(K);
  const secrets = new Secrets(occ);
  registerSecrets(K, secrets);
  const spawns = [];
  const V = (x, z) => new THREE.Vector3(x, 0, z);
  const pts = [
    [-18, 38.6], [-12, 38.6], [-4, 38.6], [4, 38.6],        // ALPHA: the north gate
    [24.6, 35.2], [27.8, 35.2], [31.0, 35.2], [34.2, 35.2],  // ALPHA: the pavilion yard
  ];
  for (const [x, z] of pts) {
    spawns.push({ team: 0, pos: V(x, z), yaw: 0 });
    spawns.push({ team: 1, pos: V(-x, -z), yaw: Math.PI });
  }
  spawns.forEach((s, i) => { s.index = i; });
  return { occluders: occ, shapes: [], spawns, field: { halfX: HX, halfZ: HZ, wallH: 3.2 }, ceiling: 24, secrets };
}

// ------------------------------------------------------------------ view
export function buildManorView(arena) {
  const M = manorMaterials();
  const group = new THREE.Group();
  group.name = 'arena';
  const scratch = new Occluders();
  const K = new Kit(scratch, true);
  Object.assign(K, { view: true, field: arena.field, hearths:new Map(), lamps: [], lampDefs: [], dyn: [], knights: [], pianos: [], trapFlashes: [] });
  build(K);
  for (const s of [1,-1]) { K.s = s; secretVisuals(K); }
  K.s = 1;
  const bk = { lamps: K.lamps, boxes: scratch.boxes, ao: boxAO(scratch.boxes, { floorK: 0.55, roofK: 0.7 }),
    // Diffuse bounce for recessed corners. Keep the cellar and garden dark.
    extra(x,y,z,nx,ny,nz,c) {
      if(y<0 || Math.abs(x)>16.05 || Math.abs(z)>12.1) return;
      const k=(y>4.25?.58:.76)*(ny<-.5?.72:1);
      c.r+=k; c.g+=k*.79; c.b+=k*.62;
    }
  };
  const bopts = {
    cast: { runner:false,damask:false,grass: false, gravel: false, glass: false, window: false, fire: false, glow: false, water: false, leaf: false, carpet: false, art: false, books: true },
    unlit: ['window', 'fire', 'glow'],
  };
  // tree crowns and bushes stand inside their own hitboxes: box occlusion turned them black
  const leaves = K.b.groups.get('leaf');
  K.b.groups.delete('leaf');
  buildBuckets(group, K.b, M, bk, bopts);
  if (leaves) {
    K.b.groups = new Map([['leaf', leaves]]);
    buildBuckets(group, K.b, M, { ...bk, ao: (x, y) => 0.65 + 0.3 * Math.min(1, y / 6) }, bopts);
  }

  // ---- secret parts
  const sv = new SecretsView();
  for (const d of K.dyn) {
    if (d.kind === 'passage') {
      const g = d.g;
      bakeLight(g, bk);
      const mesh = new THREE.Mesh(g, M[d.key]);
      mesh.name = `secret_${d.id}`;
      mesh.castShadow = d.key !== 'glass'; mesh.receiveShadow = true;
      group.add(mesh);
      const hearth=K.hearths.get(d.id);
      if(hearth) mesh.add(new THREE.Mesh(hearth.grate,M.wood),new THREE.Mesh(hearth.fire,M.fire));
      sv.passage(d.id, mesh);
    } else if (d.kind === 'switch') {
      const mat = new THREE.MeshBasicMaterial({ color: d.trap?0xff532a:0x72ffdb, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(.023, 10, 6).translate(d.pos[0], d.pos[1], d.pos[2]), mat);
      mesh.name = `switch_${d.id}`; mesh.renderOrder = 4;
      group.add(mesh);
      sv.glow(d.id, mesh);
    } else if (d.kind === 'trap') {
      const tg = new THREE.Group(); tg.name = `trap_${d.id}`;
      for (const p of d.parts) {
        bakeLight(p.g, bk);
        const mat = p.key === 'glow' ? new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }) : M[p.key];
        const mesh = new THREE.Mesh(p.g, mat);
        tg.add(mesh);
      }
      group.add(tg);
      sv.trap(d.id, tg, { drop: d.drop });
      if (d.flash) K.trapFlashes.push({ id: d.id, group: tg });
    }
  }

  // ---- knights (head turns toward a nearby player)
  const enamel=(color,metalness,roughness)=>new THREE.MeshStandardMaterial({color,metalness,roughness,emissive:color,emissiveIntensity:.17});
  const trim=enamel(0xe4ac4f,.63,.3);
  const armour={steel:enamel(0x9caab5,.53,.34),gold:trim,dark:enamel(0x222029,.36,.44),red:enamel(0xb22b3a,.12,.52)};
  const pianoMat={...armour,steel:enamel(0xf5dfb8,.01,.55),dark:enamel(0x3f1e1a,.15,.25)};
  const knights = [];
  for (const kn of K.knights) {
    const root = new THREE.Group(); root.name = 'knight';
    root.position.set(kn.x*kn.s, 0.92, kn.z*kn.s);
    const body = modelGroup('manor_warden',role=>armour[role]) ?? new THREE.Mesh(mergeDyn([
      boxGeo([-0.3, 0, -0.2], [0.3, 0.72, 0.2]),
      boxGeo([-0.36, 0.72, -0.24], [0.36, 1.1, 0.24]),
      boxGeo([-0.44, 0.9, -0.2], [0.44, 1.08, 0.2]),
      boxGeo([-0.13, 1.02, -0.13], [0.13, 1.2, 0.13]),
      cylGeo(0.03, 0.03, 0.95, 4).rotateZ(0.45).translate(0.42, 0.95, 0),
      boxGeo([0.48, 1.42, -0.03], [0.6, 1.5, 0.03]),
      sphGeo(0.07, 5, 4).translate(-0.36, 1.0, 0), sphGeo(0.07, 5, 4).translate(0.36, 1.0, 0),
    ]), M.iron);
    const head = modelGroup('manor_helm',role=>armour[role]) ?? new THREE.Mesh(mergeDyn([
      sphGeo(0.14, 8, 6).translate(0, 1.36, 0),
      boxGeo([-0.15, 1.33, 0.1], [0.15, 1.47, 0.17]),
      boxGeo([-0.015, 1.3, 0.11], [0.015, 1.44, 0.15]),
      cylGeo(0.02, 0.02, 0.26, 4).translate(0, 1.24, 0),
      cylGeo(0.02, 0.02, 0.3, 4).rotateZ(0.5).translate(-0.16, 1.5, 0),
    ]).translate(0,-1.23,0), M.iron);
    head.position.set(0, 1.25, 0);
    root.add(body, head);
    root.rotation.y = -kn.s*Math.PI/2;
    group.add(root);
    knights.push({ root, head, eye:root.position.clone().add(new THREE.Vector3(-.235*kn.s,1.43,0)), side:kn.s, x: kn.x * kn.s, z: kn.z * kn.s });
  }

  // ---- pianos (keys press; ghost notes rise)
  const pianos = [];
  for (const pn of K.pianos) {
    const root = new THREE.Group(); root.name = 'piano';
    root.position.set(pn.x * pn.s, 0, pn.z * pn.s);
    root.rotation.y = pn.s < 0 ? Math.PI : 0;
    const body = modelGroup('manor_nocturne',role=>pianoMat[role]) ?? new THREE.Mesh(mergeDyn([
      boxGeo([-1.0, 0.7, -0.5], [1.0, 0.84, 0.5]),
      boxGeo([-1.0, 0.84, -0.5], [0.7, 0.92, 0.5]),
      boxGeo([-0.95, 0, -0.42], [-0.75, 0.7, -0.22]), boxGeo([0.75, 0, -0.42], [0.95, 0.7, -0.22]),
      boxGeo([-0.95, 0, 0.22], [-0.75, 0.7, 0.42]), boxGeo([0.75, 0, 0.22], [0.95, 0.7, 0.42]),
      boxGeo([-0.7, 0.92, 0.1], [0.55, 1.06, 0.45]),
      boxGeo([-0.7, 0.92, -0.45], [0.55, 1.6, -0.34]),
      boxGeo([-0.05, 0.35, 0.45], [0.05, 0.55, 0.5]),
    ]), M.wood);
    root.add(body);
    const keys = new THREE.InstancedMesh(boxGeo([-.0295,0,-.139],[.0295,.029,.139]), new THREE.MeshStandardMaterial({ color: 0xe8e2d0, roughness: 0.35 }), 28);
    const mtx = new THREE.Matrix4();
    for (let i = 0; i < 28; i++) { mtx.makeTranslation((i-13.5)*.061,.931,.54); keys.setMatrixAt(i, mtx); }
    keys.instanceMatrix.needsUpdate = true;
    root.add(keys);
    const notes = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(24 * 3), 3)), M.note);
    notes.frustumCulled = false;
    root.add(notes);
    group.add(root);
    pianos.push({ keys, notes, t: pn.s > 0 ? 0 : 7.5 });
  }

  // ---- sky, rain, lightning
  const sky = skyDome(M.sky, 440);
  group.add(sky);
  // the estate lies in dark woods that run on to the hills
  group.add(backdrop({
    hx: HX, hz: HZ, ground: 0x1e2a1c, far: 0x0c1018, hill: 46, seed: 11, trees: 2000,
    tree: treeShape('conifer', { trunk: 0x3a2c1e, leaf: 0x2a4428 }),
  }));
  // Rain wraps vertically in two moving layers. Clip the streaks under
  // cover, including the underground passages, without hiding outdoor rain.
  M.rain.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 rainPosition;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n rainPosition = (modelMatrix * vec4(position,1.)).xyz;'
    );
    shader.fragmentShader = 'varying vec3 rainPosition;\n' + shader.fragmentShader.replace(
      '#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      vec3 p = rainPosition;
      if (p.z < 0.) p.xz = -p.xz;
      if (p.y < 0. ||
          (abs(p.x) < 16.7 && p.z < 12.7 && p.y < 13.5) ||
          (abs(p.x) < 3.6 && p.z < 15.3 && p.y < 7.6) ||
          (p.x > 16.7 && p.x < 23. && abs(p.z-6.5)<4.5 && p.y < 5.6) ||
          (p.x > 24. && p.x < 38. && abs(p.z-6.)<4. && p.y < 5.)) discard;`
    );
  };
  const rain = weather({ count: 2400, box: [-56, 56, 0, 26, -45, 45], speed: 26, drift: 2.4, streak: 0.9, seed: 5, material: M.rain });
  group.add(rain.root);
  const flash = new THREE.DirectionalLight(0xcfe0ff, 0);
  flash.position.set(26, 70, -20);
  group.add(flash);
  const bolt = new THREE.Group();
  {
    const r = lcg(31);
    for (let i = 0; i < 3; i++) {
      const pts = []; let x = -46 + i * 40, y = 72;
      for (let k = 0; k < 9; k++) { pts.push(new THREE.Vector3(x, y, -175)); x += (r() - 0.5) * 13; y -= 8; }
      bolt.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: 0xd8e8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })));
    }
    bolt.visible = false;
    group.add(bolt);
  }
  const skyBase = new THREE.Color(0x93a2c4), fogBase = new THREE.Color(0x344968), flashFog = new THREE.Color(0x93a8d8);
  const env = {
    // stormy night, but bright enough to read the grounds at 30 m: the lightning still flares
    background: 0x0a0e18,
    fog: { color: fogBase.getHex(), near: 9, far: 111 },
    far: 480, exposure: 1.6,
    hemi: { sky: 0x7890bb, ground: 0x514853, intensity: 1.35 },
    sun: { color: 0x9db2e2, intensity: 1.2, dir: new THREE.Vector3(0.42, 0.78, 0.32).normalize(), dist: 95, box: [-64, 64, 52, -52], near: 1, far: 230, bias: -0.0006, normalBias: 0.06 },
    fill: { color: 0x7286ba, intensity: 0.48, pos: [40, 34, -30] },
    lamps: K.lampDefs.map((d) => ({ pos: new THREE.Vector3(...d.pos), color: d.color, intensity: Math.min(30, d.power * 1.7), dist: d.range })),
    decalAmbient: 0.55,
  };
  const baseLamp = env.lamps.map((l) => l.intensity);
  let lastFlash = 0;
  const update = (dt, t, camera, sim) => {
    rain.update(t);
    const cyc = t % 13;
    let k = 0;
    for (const [at, amp] of [[2.6, 1], [2.88, 0.6], [3.26, 0.32]]) k = Math.max(k, amp * Math.max(0, 1 - Math.abs(cyc - at) / 0.1));
    lastFlash = k;
    flash.intensity = k * 4.5;
    M.sky.color.copy(skyBase).lerp(new THREE.Color(0xffffff), k * 0.9);
    if (camera && camera.parent && camera.parent.fog) camera.parent.fog.color.copy(fogBase).lerp(flashFog, k * 0.65);
    bolt.visible = k > 0.35;
    for (const b of bolt.children) b.material.opacity = k * 0.9;
    if (env.live) for (let i = 0; i < env.live.length; i++) {
      env.live[i].intensity = (baseLamp[i] ?? 8) * (0.8 + 0.13 * Math.sin(t * (7.1 + i * 1.7) + i * 2.1) + 0.07 * Math.sin(t * (17.3 + i)));
    }
    if (sim) {
      for (const kn of knights) {
        let near = null, best = 42;
        for (const p of sim.players) {
          if (!p.alive) continue;
          const d = (p.pos.x - kn.x) ** 2 + (p.pos.z - kn.z) ** 2;
          if (d < best && !p.netHidden && Math.abs(p.pos.y)<1.9 && (kn.x-p.pos.x)*kn.side>0 &&
              sim.occ.lineOfSight(kn.eye,p.eye())) { best = d; near = p; }
        }
        const target = near ? THREE.MathUtils.clamp(Math.atan2((near.pos.z-kn.z)*kn.side,(kn.x-near.pos.x)*kn.side),-1.23,1.23) : 0;
        kn.head.rotation.y += (target - kn.head.rotation.y) * Math.min(1, dt * 2.6);
        kn.head.rotation.x = near ? Math.sin(t * 1.4) * 0.05 : 0;
      }
    }
    for (const pn of pianos) {
      pn.t += dt;
      const cy = pn.t % 20, playing = cy > 3 && cy < 9.5;
      const mtx = new THREE.Matrix4();
      for (let i = 0; i < 28; i++) {
        const press = playing ? Math.max(0, Math.sin(cy * 8.5 + i * 1.9)) ** 6 * 0.028 : 0;
        mtx.makeTranslation((i-13.5)*.061,.931-press,.54);
        pn.keys.setMatrixAt(i, mtx);
      }
      pn.keys.instanceMatrix.needsUpdate = true;
      const pos = pn.notes.geometry.attributes.position;
      for (let i = 0; i < 24; i++) {
        const life = (pn.t * 0.32 + i / 24) % 1, a = i * 1.7 + pn.t * 0.8;
        pos.setXYZ(i, Math.sin(a) * 1.1, 1.2 + life * 2.6, 0.5 + Math.cos(a) * 0.6);
      }
      pos.needsUpdate = true;
      pn.notes.material.opacity = playing ? 0.85 : 0;
    }
    for (const tf of K.trapFlashes) {
      const tr = sim && sim.secrets && sim.secrets.get(tf.id);
      let on = 0;
      if (tr) on = tr.warnUntil > 0 ? 0.55 : Math.max(0, 1 - Math.abs(sim.time - (tr.cdUntil - tr.cooldown)) / 0.3);
      const mesh = tf.group.children[0];
      if (mesh.material) mesh.material.opacity = Math.min(1, on);
    }
  };

  group.userData = {
    lampSpots: [], sky, field: arena.field, sunDir: env.sun.dir, env,
    paintable: [M.grass], update, secretsView: sv,
    lightning: { light: flash, sky: M.sky, bolt, intensity: () => lastFlash, rain: rain.root },
  };
  return group;
}
