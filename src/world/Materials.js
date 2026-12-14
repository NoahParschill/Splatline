// Shared materials and procedural canvas textures (no downloaded binaries required).
// Art direction: a container yard / paint park at dusk — corrugated steel, concrete, plywood,
// hazard stripes, stencilled signage, worn asphalt with lane markings.
import * as THREE from 'three';
import { cloudSky } from './OutdoorSky.js';

export const YARD_SUN = new THREE.Vector3(0.728, 0.42, -0.686).normalize();

// Every character owns a paint colour: balls, tracers, splats, character paint and grenade bursts use it.
// Every player paints in its own colour: up to 4 humans (team ALPHA) and up to 11 bots (6 against 6
// with one human: 5 bot teammates + 6 enemies). More humans than colours (free for all, 12 slots)
// take bot colours, see Sim.freeColor.
export const PAINT_COLORS = {
  player: 0x1fd3ff,
  humans: [0x1fd3ff, 0x3dff7a, 0xffe14a, 0xf4f4ff],
  bots: [0xff3b8d, 0xff8a1f, 0xa65bff, 0xff4040, 0xff6fd8, 0x6f5bff, 0xff7a59, 0x2d6bff, 0xc9a0ff, 0xb5651d, 0x8d99ae],
  neutral: 0xffd23f,
};
PAINT_COLORS.ai = PAINT_COLORS.bots[0];
export const BOT_NAMES = ['keksShift', 'Mika', 'Juno', 'noScopeTea', 'mossByte', 'fjord', 'Lumi', 'sk8Finn', 'Yuki', 'BlueJam', 'Otter'];
export const MAX_HUMANS = 4;
export const MAX_BOTS = 11;

function lcg(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }

function canvasTexture(w, h, draw, { srgb = true, repeat = true } = {}) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function noise(g, w, h, n, rnd, color, alpha, size = 2) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = color(rnd());
    g.globalAlpha = alpha * rnd();
    const s = size * (0.5 + rnd());
    g.fillRect(rnd() * w, rnd() * h, s, s);
  }
  g.globalAlpha = 1;
}

function stains(g, w, h, n, rnd, rgb, maxR, alpha) {
  for (let i = 0; i < n; i++) {
    const x = rnd() * w, y = rnd() * h, r = maxR * (0.3 + rnd());
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${rgb},${alpha})`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

export function createMaterials(maxAniso = 8) {
  const rnd = lcg(7);

  // worn asphalt / concrete floor
  const asphalt = canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#5c5f63'; g.fillRect(0, 0, w, h);
    noise(g, w, h, 9000, rnd, (v) => (v > 0.5 ? '#7b7e83' : '#3f4246'), 0.5, 2);
    stains(g, w, h, 14, rnd, '20,22,26', 58, 0.13);
    stains(g, w, h, 8, rnd, '120,110,95', 60, 0.12);
    // expansion joints of the slab
    g.strokeStyle = 'rgba(25,26,28,0.65)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, 1); g.lineTo(w, 1); g.moveTo(1, 0); g.lineTo(1, h); g.stroke();
    // hairline cracks
    g.strokeStyle = 'rgba(30,30,32,0.5)'; g.lineWidth = 1;
    for (let i = 0; i < 7; i++) {
      let x = rnd() * w, y = rnd() * h;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 8; k++) { x += (rnd() - 0.5) * 40; y += (rnd() - 0.5) * 40; g.lineTo(x, y); }
      g.stroke();
    }
  });

  // corrugated steel (containers, walls): grey scale, tinted by vertex colours
  const steel = canvasTexture(256, 256, (g, w, h) => {
    const ribs = 8;
    for (let i = 0; i < ribs; i++) {
      const x0 = (i / ribs) * w, bw = w / ribs;
      const gr = g.createLinearGradient(x0, 0, x0 + bw, 0);
      gr.addColorStop(0, '#9a9a9a'); gr.addColorStop(0.25, '#e6e6e6'); gr.addColorStop(0.5, '#c8c8c8');
      gr.addColorStop(0.75, '#7c7c7c'); gr.addColorStop(1, '#9a9a9a');
      g.fillStyle = gr; g.fillRect(x0, 0, bw, h);
    }
    stains(g, w, h, 10, rnd, '110,60,30', 26, 0.28);          // rust blooms
    for (let i = 0; i < 18; i++) {                            // rust streaks running down
      const x = rnd() * w, y = rnd() * h * 0.6, l = 30 + rnd() * 90;
      const gr = g.createLinearGradient(0, y, 0, y + l);
      gr.addColorStop(0, 'rgba(95,52,25,0.35)'); gr.addColorStop(1, 'rgba(95,52,25,0)');
      g.fillStyle = gr; g.fillRect(x, y, 2 + rnd() * 3, l);
    }
    noise(g, w, h, 2500, rnd, () => '#3a3a3a', 0.25, 1.5);
  });

  // painted steel without printed ribs (the fort's Blender model has real corrugation): grime only
  const skin = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#c4c4c4'; g.fillRect(0, 0, w, h);
    stains(g, w, h, 10, rnd, '110,60,30', 26, 0.28);
    for (let i = 0; i < 18; i++) {
      const x = rnd() * w, y = rnd() * h * 0.6, l = 30 + rnd() * 90;
      const gr = g.createLinearGradient(0, y, 0, y + l);
      gr.addColorStop(0, 'rgba(95,52,25,0.35)'); gr.addColorStop(1, 'rgba(95,52,25,0)');
      g.fillStyle = gr; g.fillRect(x, y, 2 + rnd() * 3, l);
    }
    noise(g, w, h, 2500, rnd, () => '#3a3a3a', 0.25, 1.5);
  });

  // concrete (jersey barriers) with a hazard band at the top of the texture
  const concrete = canvasTexture(1024, 1024, (g, w, h) => {
    g.scale(4, 4); w /= 4; h /= 4;
    g.fillStyle = '#b9b5ad'; g.fillRect(0, 0, w, h);
    noise(g, w, h, 5000, rnd, (v) => (v > 0.5 ? '#d2cec6' : '#8e8a83'), 0.45, 2);
    stains(g, w, h, 8, rnd, '70,68,64', 40, 0.25);
    // Tie holes and grit in the concrete formwork. Six full stripe repeats per panel.
    noise(g, w, h, 57000, rnd, (v) => v > 0.5 ? '#f5eee1' : '#564c44', 0.4, 0.45);
    for (const x of [22, w - 22]) for (const y of [83, h - 26]) {
      const hole = g.createRadialGradient(x, y, 0.9, x, y, 3.8);
      hole.addColorStop(0, '#4d4743'); hole.addColorStop(0.55, '#746d69');
      hole.addColorStop(0.7, '#cfc8bc'); hole.addColorStop(1, 'rgba(170,165,155,0)');
      g.fillStyle = hole; g.fillRect(x - 4, y - 4, 8, 8);
    }
    // hazard band
    const bandY = 18, bandH = 46;
    g.save(); g.beginPath(); g.rect(0, bandY, w, bandH); g.clip();
    g.fillStyle = '#f2b51c'; g.fillRect(0, bandY, w, bandH);
    g.fillStyle = '#1b1b1b';
    for (let i = -2; i < 6; i++) {
      const x = i * w / 6;
      g.beginPath(); g.moveTo(x, bandY + bandH); g.lineTo(x + w / 12, bandY + bandH);
      g.lineTo(x + w / 12 + bandH, bandY); g.lineTo(x + bandH, bandY); g.fill();
    }
    noise(g, w, h, 14000, rnd, () => '#b9b5ad', 0.75, 0.85);
    for (let i = 0; i < 70; i++) {
      const x = rnd() * w, y = bandY + rnd() * bandH;
      g.fillStyle = 'rgba(195,188,171,0.64)';
      g.fillRect(x, y, 1 + rnd() * 12, 0.1 + rnd() * 0.65);
    }
    g.restore();
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, h - 10, w, 10);   // dirty foot
  });

  // plywood crate with frame boards
  const crate = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#b98a52'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 3) { g.fillStyle = `rgba(90,55,25,${0.08 + rnd() * 0.12})`; g.fillRect(0, y, w, 1 + rnd() * 2); }
    stains(g, w, h, 6, rnd, '80,50,20', 40, 0.2);
    g.fillStyle = '#8a5f33';
    g.fillRect(0, 0, w, 22); g.fillRect(0, h - 22, w, 22); g.fillRect(0, 0, 22, h); g.fillRect(w - 22, 0, 22, h);
    g.save(); g.translate(w / 2, h / 2); g.rotate(Math.atan2(h, w)); g.fillRect(-w * 0.72, -10, w * 1.44, 20); g.restore();
    g.fillStyle = '#2b2b2b'; for (const [x, y] of [[11, 11], [w - 11, 11], [11, h - 11], [w - 11, h - 11]]) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(40,25,10,0.6)'; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2);
  });

  // steel drum / tank: horizontal ribs
  const drum = canvasTexture(128, 256, (g, w, h) => {
    g.fillStyle = '#c9c9c9'; g.fillRect(0, 0, w, h);
    for (const y of [0.12, 0.36, 0.64, 0.88]) {
      const gy = y * h;
      const gr = g.createLinearGradient(0, gy - 6, 0, gy + 6);
      gr.addColorStop(0, '#9a9a9a'); gr.addColorStop(0.5, '#f0f0f0'); gr.addColorStop(1, '#808080');
      g.fillStyle = gr; g.fillRect(0, gy - 6, w, 12);
    }
    stains(g, w, h, 6, rnd, '100,55,25', 24, 0.25);
    noise(g, w, h, 1200, rnd, () => '#444', 0.25, 1.5);
  });

  // chain-link fence (alpha)
  const fence = canvasTexture(64, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(200,205,210,0.95)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(0, h);
    g.moveTo(-w / 2, h / 2); g.lineTo(w / 2, h * 1.5); g.moveTo(w / 2, -h / 2); g.lineTo(w * 1.5, h / 2);
    g.moveTo(w / 2, -h / 2); g.lineTo(-w / 2, h / 2); g.moveTo(w * 1.5, h / 2); g.lineTo(w / 2, h * 1.5);
    g.stroke();
  });

  // floor markings (white paint, used with UVs 0..1 per stripe)
  const markings = canvasTexture(128, 32, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    noise(g, w, h, 500, rnd, () => '#777', 0.6, 2);
  });

  // props: straw bales, burlap sandbags, pallet wood
  const hay = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#c7a24c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const x = rnd() * w, y = rnd() * h, l = 6 + rnd() * 16, a = (rnd() - 0.5) * 0.9;
      g.strokeStyle = rnd() > 0.5 ? `rgba(240,212,120,${0.3 + rnd() * 0.5})` : `rgba(120,88,30,${0.2 + rnd() * 0.4})`;
      g.lineWidth = 1 + rnd(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    g.fillStyle = 'rgba(70,45,20,0.85)';
    for (const x of [0.3, 0.7]) g.fillRect(x * w - 3, 0, 6, h);
  });
  const burlap = canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#a89268'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 3) { g.fillStyle = `rgba(80,64,40,${0.12 + rnd() * 0.12})`; g.fillRect(0, y, w, 1); }
    for (let x = 0; x < w; x += 3) { g.fillStyle = `rgba(200,180,140,${0.1 + rnd() * 0.12})`; g.fillRect(x, 0, 1, h); }
    stains(g, w, h, 5, rnd, '70,55,35', 30, 0.25);
  });
  const wood = canvasTexture(256, 64, (g, w, h) => {
    g.fillStyle = '#b38b5a'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(100,66,34,${0.06 + rnd() * 0.14})`; g.fillRect(0, y, w, 1 + rnd() * 1.5); }
    stains(g, w, h, 4, rnd, '90,60,30', 20, 0.25);
    noise(g, w, h, 300, rnd, () => '#5a3d1e', 0.4, 1.5);
  });

  const sky = skyTexture();
  [asphalt, steel, skin, concrete, crate, drum, fence, markings, hay, burlap, wood].forEach((t) => { if (t) t.anisotropy = Math.min(8, maxAniso); });

  return {
    ground: new THREE.MeshStandardMaterial({ color: 0xffffff, map: asphalt, bumpMap: asphalt, bumpScale: 0.21, roughness: 0.72, metalness: 0 }),
    markings: new THREE.MeshStandardMaterial({ color: 0xffffff, map: markings, roughness: 0.8, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    steel: new THREE.MeshStandardMaterial({ map: steel, bumpMap: steel, bumpScale: 0.19, vertexColors: true, roughness: 0.55, metalness: 0.35 }),
    skin: new THREE.MeshStandardMaterial({ map: skin, vertexColors: true, roughness: 0.62, metalness: 0.35 }),
    concrete: new THREE.MeshStandardMaterial({ map: concrete, bumpMap: concrete, bumpScale: 0.14, vertexColors: true, roughness: 0.9 }),
    crate: new THREE.MeshStandardMaterial({ map: crate, bumpMap: crate, bumpScale: 0.032, vertexColors: true, roughness: 0.85 }),
    drum: new THREE.MeshStandardMaterial({ map: drum, vertexColors: true, roughness: 0.5, metalness: 0.45 }),
    fence: new THREE.MeshStandardMaterial({ color: 0xb8c0c8, map: fence, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.6 }),
    post: new THREE.MeshStandardMaterial({ color: 0x6a7078, roughness: 0.5, metalness: 0.6 }),
    rubber: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 }),
    plastic: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.4 }),
    hay: new THREE.MeshStandardMaterial({ map: hay, vertexColors: true, roughness: 0.95 }),
    burlap: new THREE.MeshStandardMaterial({ map: burlap, vertexColors: true, roughness: 0.95 }),
    wood: new THREE.MeshStandardMaterial({ map: wood, vertexColors: true, roughness: 0.85 }),
    signs: new THREE.MeshStandardMaterial({ map: signAtlas(), transparent: true, alphaTest: 0.3, roughness: 0.7, emissive: 0xffffff, emissiveIntensity: 0.06, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    port: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    lampHead: new THREE.MeshBasicMaterial({ color: 0xffd9a0 }),
    sky: new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false }),
    gunMetal: new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.36, metalness: 0.66 }),
    gunPolymer: new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.72, metalness: 0.1 }),
    hopper: new THREE.MeshStandardMaterial({ color: 0x1d2a3a, roughness: 0.3, metalness: 0.1, transparent: true, opacity: 0.85 }),
  };
}

// Sunset behind the dock cranes. Keep the sky disc and its shadow direction in sync.
function skyTexture() {
  return canvasTexture(2048, 1024, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#132044');
    gr.addColorStop(0.28, '#485588');
    gr.addColorStop(0.39, '#b2819c');
    gr.addColorStop(0.45, '#ffab79');
    gr.addColorStop(0.5, '#ffdc9e');
    gr.addColorStop(0.56, '#936b78');
    gr.addColorStop(1, '#1c1f27');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    cloudSky(g, w, h, YARD_SUN, {
      seed: 86, shade: [82, 71, 119], light: [255, 190, 152], cover: 0.505, stretch: 3.4, radius: 0.019,
    });
  }, { repeat: false });
}

// Signage atlas, 4 cells (each 256x128): bay sign, yard sign, keep clear, chevrons; + 2 floor letters.
export const SIGN_CELLS = { bay: 0, yard: 1, clear: 2, chevrons: 3, floorA: 4, floorB: 5 };
function signAtlas() {
  return canvasTexture(1024, 256, (g) => {
    g.clearRect(0, 0, 1024, 256);
    const cell = (i) => [(i % 4) * 256, Math.floor(i / 4) * 128];
    const stencil = (txt, x, y, size, color) => { g.font = `900 ${size}px Impact, "Arial Black", sans-serif`; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, x, y); };
    let [x, y] = cell(0);
    g.fillStyle = 'rgba(15,20,26,0.85)'; g.fillRect(x + 6, y + 14, 244, 100);
    g.fillStyle = '#f2b51c'; g.fillRect(x + 6, y + 14, 244, 8);
    stencil('BAY 9', x + 128, y + 66, 54, '#f2f2f2');
    [x, y] = cell(1);
    stencil('PAINT YARD', x + 128, y + 52, 38, 'rgba(240,240,240,0.9)');
    stencil('PORT NINE', x + 128, y + 92, 24, 'rgba(242,181,28,0.9)');
    [x, y] = cell(2);
    g.fillStyle = '#c8202a'; g.fillRect(x + 10, y + 34, 236, 60);
    stencil('KEEP CLEAR', x + 128, y + 66, 36, '#ffffff');
    [x, y] = cell(3);
    g.fillStyle = 'rgba(242,181,28,0.9)';
    for (let i = 0; i < 4; i++) { const cx = x + 40 + i * 52; g.beginPath(); g.moveTo(cx, y + 34); g.lineTo(cx + 30, y + 64); g.lineTo(cx, y + 94); g.lineTo(cx + 14, y + 94); g.lineTo(cx + 44, y + 64); g.lineTo(cx + 14, y + 34); g.fill(); }
    [x, y] = cell(4);
    stencil('A', x + 128, y + 66, 120, 'rgba(70,190,255,0.75)');
    [x, y] = cell(5);
    stencil('B', x + 128, y + 66, 120, 'rgba(255,90,120,0.75)');
  }, { repeat: false });
}

export function signUV(cellIndex) {
  const u0 = (cellIndex % 4) / 4, v1 = 1 - Math.floor(cellIndex / 4) / 2;
  return [u0, v1 - 0.5, u0 + 0.25, v1];
}

export function splatTexture() {
  return canvasTexture(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#fff';
    const cx = w / 2, cy = h / 2;
    g.beginPath(); g.arc(cx, cy, 26, 0, Math.PI * 2); g.fill();
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + (i % 3) * 0.3;
      const d = 24 + ((i * 37) % 30);
      const r = 4 + ((i * 13) % 9);
      g.beginPath(); g.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d); g.lineWidth = r; g.strokeStyle = '#fff'; g.stroke();
    }
  }, { repeat: false });
}
