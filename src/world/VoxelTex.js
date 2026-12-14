// WOLFSDORF block textures: every tile is 16 x 16 pixels, painted here pixel by pixel from fixed
// seeds (no image files, nothing taken from another game). Renderer-free: tilePixels() returns
// plain RGBA bytes, so the tests can look at the pixels; the view puts them into one atlas canvas
// that is sampled with NearestFilter (hard pixels, no blur).
export const TILE = 16;
export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 8;

export const TILE_NAMES = [
  'grass_top', 'grass_side', 'dirt', 'stone', 'cobble', 'gravel', 'planks', 'planks_dark',
  'log_side', 'log_top', 'leaves', 'glass', 'window_lit', 'wool_blue', 'wool_red', 'wool_white',
  'brick', 'hay_side', 'hay_top', 'pumpkin_side', 'pumpkin_top', 'path_top', 'farm_top', 'crate',
  'shingle', 'tallgrass', 'flower_red', 'flower_yellow', 'flame', 'torch_flame', 'keg_side', 'keg_top',
  'fur', 'jack_face', 'mossy', 'plaster', 'stonebrick', 'log_side_h', 'bed', 'bell',
  'sand', 'sandstone_top', 'sandstone_side', 'spruce_log_side', 'spruce_log_top', 'spruce_leaves', 'glowstone',
];
export const TILES = Object.fromEntries(TILE_NAMES.map((n, i) => [n, i]));

function lcg(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const pick = (rnd, list) => list[Math.floor(rnd() * list.length) % list.length];
const mul = (c, k) => [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];

class Tile {
  constructor() { this.d = new Uint8ClampedArray(TILE * TILE * 4); }
  set(x, y, c, a = 255) {
    if (x < 0 || y < 0 || x >= TILE || y >= TILE) return;
    const i = (y * TILE + x) * 4;
    this.d[i] = c[0]; this.d[i + 1] = c[1]; this.d[i + 2] = c[2]; this.d[i + 3] = a;
  }
  get(x, y) { const i = (y * TILE + x) * 4; return [this.d[i], this.d[i + 1], this.d[i + 2], this.d[i + 3]]; }
  fill(fn) { for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) { const r = fn(x, y); if (r) this.set(x, y, r, r.length > 3 ? r[3] : 255); } }
  rect(x0, y0, w, h, c, a = 255) { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) this.set(x, y, c, a); }
}

// ---- the grass edge: per pixel column 2..5 px of grass, random but periodic, so that the edge
// carries on from one block to the next without a jump (column 15 meets column 0 of the next block)
export function grassEdge() {
  const rnd = lcg(0xC0FFEE);
  for (let attempt = 0; attempt < 200; attempt++) {
    const d = [3 + Math.floor(rnd() * 2)];
    for (let x = 1; x < TILE; x++) {
      let v = d[x - 1] + Math.floor(rnd() * 5) - 2;      // steps of -2..+2: jagged, not a ramp
      if (rnd() < 0.25) v = 2 + Math.floor(rnd() * 4);   // now and then a fresh random depth
      d.push(Math.max(2, Math.min(5, v)));
    }
    const distinct = new Set(d).size;
    if (Math.abs(d[TILE - 1] - d[0]) <= 1 && distinct >= 4 && d.some((v, i) => Math.abs(v - d[(i + 1) % TILE]) >= 2)) return d;
  }
  return [3, 4, 3, 2, 3, 5, 4, 3, 2, 3, 4, 5, 3, 2, 3, 4];
}
export const GRASS_EDGE = grassEdge();

const GRASS = [hex(0x62a83c), hex(0x589a38), hex(0x6cb544), hex(0x4f8d32), hex(0x5aa03a)];
const DIRT = [hex(0x8a5c38), hex(0x7a4e2e), hex(0x946642), hex(0x6e462a), hex(0x82553a)];

function grassPx(rnd) { const r = rnd(); return r < 0.07 ? hex(0x3f7a2c) : r < 0.12 ? hex(0x7cc552) : pick(rnd, GRASS); }
function dirtPx(rnd) { const r = rnd(); return r < 0.05 ? hex(0x9c8f7c) : r < 0.09 ? hex(0x5a3a22) : pick(rnd, DIRT); }

function bricksTile(t, rnd, base, mortar, rows = 4, w = 8) {
  const rh = TILE / rows;
  t.fill((x, y) => {
    const row = Math.floor(y / rh), ly = y % rh;
    const off = (row % 2) * (w / 2);
    const lx = (x + off) % w;
    if (ly === rh - 1 || lx === w - 1) return mortar[Math.floor(rnd() * mortar.length)];
    const k = 0.9 + ((row * 7 + Math.floor((x + off) / w) * 13) % 5) * 0.045;
    return mul(base[Math.floor(rnd() * base.length)], k);
  });
}

const PAINTERS = {
  grass_top(t, rnd) { t.fill(() => grassPx(rnd)); },
  dirt(t, rnd) { t.fill(() => dirtPx(rnd)); },
  grass_side(t, rnd) {
    t.fill((x, y) => {
      const d = GRASS_EDGE[x];
      if (y < d) return y === d - 1 ? mul(grassPx(rnd), 0.82) : grassPx(rnd);   // darker fringe row at the jagged edge
      return dirtPx(rnd);
    });
  },
  stone(t, rnd) {
    const g = [hex(0x8c8c8c), hex(0x7f7f7f), hex(0x989898), hex(0x727272), hex(0x868686)];
    t.fill(() => pick(rnd, g));
    for (let i = 0; i < 5; i++) { // short dark cracks
      let x = Math.floor(rnd() * 16), y = Math.floor(rnd() * 16);
      for (let k = 0; k < 3 + Math.floor(rnd() * 3); k++) { t.set(x, y, hex(0x5e5e5e)); x += rnd() < 0.5 ? 1 : 0; y += rnd() < 0.6 ? 1 : 0; if (x > 15 || y > 15) break; }
    }
  },
  cobble(t, rnd) {
    const pts = [];
    for (let i = 0; i < 9; i++) pts.push([(i % 3) * 5.33 + rnd() * 3.5, Math.floor(i / 3) * 5.33 + rnd() * 3.5, 0.78 + rnd() * 0.4]);
    t.fill((x, y) => {
      let d1 = 1e9, d2 = 1e9, id = 0;
      pts.forEach((p, i) => {
        let dx = Math.abs(x - p[0]), dy = Math.abs(y - p[1]);
        dx = Math.min(dx, 16 - dx); dy = Math.min(dy, 16 - dy);
        const d = Math.hypot(dx, dy);
        if (d < d1) { d2 = d1; d1 = d; id = i; } else if (d < d2) d2 = d;
      });
      if (d2 - d1 < 0.95) return hex(0x4e4a46);
      const v = pts[id][2] * (0.94 + rnd() * 0.1) * 118;
      return [v, v * 0.98, v * 0.94];
    });
  },
  mossy(t, rnd) {
    PAINTERS.cobble(t, rnd);
    t.fill((x, y) => { if (rnd() < 0.3 && y < 9) return [60 + rnd() * 20, 100 + rnd() * 30, 44]; return null; });
  },
  gravel(t, rnd) {
    const g = [hex(0x8a857c), hex(0x6f6a62), hex(0xa09a8e), hex(0x7c6f60), hex(0x5e5a54), hex(0x938a7a)];
    t.fill(() => pick(rnd, g));
    for (let i = 0; i < 26; i++) { const x = Math.floor(rnd() * 15), y = Math.floor(rnd() * 15), c = pick(rnd, g); t.set(x, y, c); t.set(x + 1, y, c); }
  },
  planks(t, rnd) {
    const base = [hex(0xb88a52), hex(0xa97c47), hex(0xc4955c), hex(0xb08048)];
    for (let b = 0; b < 4; b++) {
      const c = pick(rnd, base), cut = Math.floor(rnd() * 12) + 2;
      for (let y = b * 4; y < b * 4 + 4; y++) for (let x = 0; x < 16; x++) {
        let v = c;
        if (y === b * 4 + 3) v = mul(c, 0.66);
        else if (rnd() < 0.18) v = mul(c, 0.88 + rnd() * 0.2);
        if (x === cut && y < b * 4 + 3) v = mul(c, 0.7);
        t.set(x, y, v);
      }
    }
  },
  planks_dark(t, rnd) {
    const base = [hex(0x6b4a2c), hex(0x5f4126), hex(0x74512f), hex(0x674628)];
    for (let b = 0; b < 4; b++) {
      const c = pick(rnd, base), cut = Math.floor(rnd() * 12) + 2;
      for (let y = b * 4; y < b * 4 + 4; y++) for (let x = 0; x < 16; x++) {
        let v = c;
        if (y === b * 4 + 3) v = mul(c, 0.6);
        else if (rnd() < 0.2) v = mul(c, 0.86 + rnd() * 0.22);
        if (x === cut && y < b * 4 + 3) v = mul(c, 0.66);
        t.set(x, y, v);
      }
    }
  },
  log_side(t, rnd) {
    const cols = [];
    for (let x = 0; x < 16; x++) cols.push(0.8 + rnd() * 0.4);
    t.fill((x, y) => { const k = cols[x] * (rnd() < 0.15 ? 0.82 : 1); return [100 * k, 72 * k, 44 * k]; });
    for (let i = 0; i < 9; i++) { const x = Math.floor(rnd() * 16), y = Math.floor(rnd() * 12); for (let k = 0; k < 3; k++) t.set(x, y + k, hex(0x3e2a18)); }
  },
  log_top(t, rnd) {
    t.fill((x, y) => {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));   // square rings, like the blocks they come from
      if (d > 6.9) return mul(hex(0x6a4a2c), 0.8 + rnd() * 0.3);   // bark rim
      const ring = Math.floor(d) % 2;
      const c = ring ? hex(0xb5894f) : hex(0xc9a066);
      return mul(c, 0.93 + rnd() * 0.12);
    });
  },
  leaves(t, rnd) {
    const g = [hex(0x3f7d2e), hex(0x4a8f35), hex(0x356b27), hex(0x58a03e)];
    t.fill((x, y) => (rnd() < 0.2 && y > 0 ? [0, 0, 0, 0] : pick(rnd, g)));   // holes for the alpha test
  },
  glass(t, rnd) {
    t.fill(() => [200, 230, 240, 0]);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const edge = x === 0 || y === 0 || x === 15 || y === 15;
      if (edge) t.set(x, y, hex(0xbfe4f0), 235);
      else t.set(x, y, hex(0xaadcf0), 38);
    }
    for (let k = 3; k < 9; k++) t.set(k, 12 - k + 2, hex(0xffffff), 170);          // glint
    for (let k = 9; k < 12; k++) t.set(k, 21 - k, hex(0xffffff), 130);
  },
  window_lit(t, rnd) {
    t.fill((x, y) => {
      const edge = x < 2 || y < 2 || x > 13 || y > 13 || x === 7 || x === 8 || y === 7 || y === 8;
      if (edge) return mul(hex(0x4a3320), 0.9 + rnd() * 0.2);
      const d = Math.hypot(x - 7.5, y - 7.5);
      return [255, 190 - d * 6 + rnd() * 10, 80 - d * 4];
    });
  },
  wool(t, rnd, c) {
    t.fill((x, y) => {
      const k = 0.88 + rnd() * 0.2 + (((x >> 1) + (y >> 1)) % 2 ? 0.03 : 0);
      return mul(c, k);
    });
    for (let i = 0; i < 18; i++) { const x = Math.floor(rnd() * 14), y = Math.floor(rnd() * 16); t.set(x, y, mul(c, 1.18)); t.set(x + 1, y, mul(c, 1.12)); }
  },
  wool_blue(t, rnd) { PAINTERS.wool(t, rnd, hex(0x2f5fc0)); },
  wool_red(t, rnd) { PAINTERS.wool(t, rnd, hex(0xc0392b)); },
  wool_white(t, rnd) { PAINTERS.wool(t, rnd, hex(0xe9e4d6)); },
  brick(t, rnd) { bricksTile(t, rnd, [hex(0xa5442f), hex(0x93392a), hex(0xb2503a), hex(0x8a3526)], [hex(0xb7ad9c), hex(0xa59b8c)]); },
  stonebrick(t, rnd) { bricksTile(t, rnd, [hex(0x8d8a84), hex(0x7f7c76), hex(0x98948c)], [hex(0x5c5a56), hex(0x66635e)], 4, 8); },
  hay_side(t, rnd) {
    t.fill((x, y) => {
      const band = x === 3 || x === 12;
      const base = [hex(0xd9b64a), hex(0xc8a23c), hex(0xe4c25a), hex(0xb9922f)];
      if (band) return hex(0x7d5a2a);
      return y % 2 ? mul(pick(rnd, base), 0.92) : pick(rnd, base);
    });
  },
  hay_top(t, rnd) {
    t.fill((x, y) => {
      const a = Math.atan2(y - 7.5, x - 7.5), d = Math.hypot(x - 7.5, y - 7.5);
      const k = 0.85 + 0.2 * Math.sin(a * 6 + d * 0.8) + rnd() * 0.08;
      return mul(hex(0xd4ae44), k);
    });
  },
  pumpkin_side(t, rnd) {
    t.fill((x, y) => {
      const ridge = x % 4 === 0;
      return mul(hex(0xe2761b), (ridge ? 0.74 : 0.94 + rnd() * 0.1) * (y > 13 ? 0.85 : 1));
    });
  },
  pumpkin_top(t, rnd) {
    t.fill((x, y) => mul(hex(0xe2761b), (x % 4 === 0 ? 0.76 : 0.96) + rnd() * 0.06));
    t.rect(6, 6, 4, 4, hex(0x5a7a2a));
    t.rect(7, 7, 2, 2, hex(0x3d5a1c));
  },
  jack_face(t, rnd) {
    PAINTERS.pumpkin_side(t, rnd);
    for (const [x, y, w, h] of [[3, 4, 3, 3], [10, 4, 3, 3], [7, 8, 2, 2], [3, 10, 10, 2], [5, 12, 2, 1], [9, 12, 2, 1]]) t.rect(x, y, w, h, hex(0xffd23a));
  },
  path_top(t, rnd) {
    const b = [hex(0xa07c52), hex(0x94714a), hex(0xad8a5e), hex(0x8a6a44)];
    t.fill(() => pick(rnd, b));
    for (let i = 0; i < 14; i++) t.set(Math.floor(rnd() * 16), Math.floor(rnd() * 16), pick(rnd, [hex(0xc2b8a4), hex(0x6e5a40)]));
  },
  farm_top(t, rnd) {
    t.fill((x, y) => {
      const furrow = x % 4 === 1 || x % 4 === 2;
      const c = furrow ? hex(0x4d301c) : hex(0x6e4a2c);
      return mul(c, 0.92 + rnd() * 0.16);
    });
  },
  crate(t, rnd) {
    PAINTERS.planks(t, rnd);
    t.fill((x, y) => {
      const frame = x < 2 || y < 2 || x > 13 || y > 13;
      const diag = Math.abs(x - y) < 2 || Math.abs(x + y - 15) < 2;
      if (frame || diag) return mul(hex(0x8a6030), 0.85 + rnd() * 0.15);
      return null;
    });
  },
  shingle(t, rnd) {
    const rows = 4, rh = 4;
    const base = [hex(0x4b5a6e), hex(0x425064), hex(0x55657a), hex(0x3c4a5c)];
    t.fill((x, y) => {
      const row = Math.floor(y / rh), ly = y % rh, off = (row % 2) * 4, lx = (x + off) % 8;
      if (ly === rh - 1) return hex(0x252d38);
      if (lx === 7) return mul(hex(0x252d38), 1.3);
      return mul(base[(row * 3 + Math.floor((x + off) / 8)) % base.length], 0.95 + rnd() * 0.1);
    });
  },
  tallgrass(t, rnd) {
    t.fill(() => [0, 0, 0, 0]);
    for (let b = 0; b < 7; b++) {
      const x = 1 + Math.floor(rnd() * 14), h = 5 + Math.floor(rnd() * 8), lean = rnd() < 0.5 ? -1 : 1;
      for (let k = 0; k < h; k++) t.set(x + (k > h * 0.6 ? lean : 0), 15 - k, k > h - 3 ? hex(0x7cc552) : pick(rnd, GRASS));
    }
  },
  flower(t, rnd, petal, mid) {
    t.fill(() => [0, 0, 0, 0]);
    for (let k = 0; k < 8; k++) t.set(7, 15 - k, hex(0x3f7a2c));
    t.set(5, 12, hex(0x4f8d32)); t.set(6, 11, hex(0x4f8d32)); t.set(9, 13, hex(0x4f8d32)); t.set(8, 12, hex(0x4f8d32));
    for (const [x, y] of [[6, 6], [8, 6], [7, 5], [7, 7], [6, 5], [8, 7]]) t.set(x, y, petal);
    t.set(7, 6, mid);
  },
  flower_red(t, rnd) { PAINTERS.flower(t, rnd, hex(0xe03a3a), hex(0xffe27a)); },
  flower_yellow(t, rnd) { PAINTERS.flower(t, rnd, hex(0xf2d23a), hex(0xd2792a)); },
  flame(t, rnd) {
    t.fill(() => [0, 0, 0, 0]);
    for (let y = 0; y < 16; y++) {
      const w = Math.max(0, Math.round((y / 15) * 5.5 - (y < 5 ? 2 : 0)) + (y % 5 === 0 ? 1 : 0));
      for (let x = 8 - w; x < 8 + w; x++) {
        const core = Math.abs(x - 7.5) < w * 0.45 && y > 6;
        t.set(x, y, core ? hex(0xfff0a0) : y > 11 ? hex(0xff9a2a) : hex(0xff6a1c));
      }
    }
    t.set(8, 0, hex(0xffd060)); t.set(7, 1, hex(0xffa030));
  },
  torch_flame(t, rnd) {
    t.fill((x, y) => (Math.abs(x - 7.5) + Math.abs(y - 7.5) < 7 ? [255, 200 - Math.abs(x - 7.5) * 6 + (y < 8 ? 20 : 0), 90 + (y < 8 ? 50 : 0)] : [255, 130, 40]));
  },
  keg_side(t, rnd) {
    t.fill((x, y) => {
      const band = y === 2 || y === 3 || y === 12 || y === 13;
      if (band) return mul(hex(0x4a4a4e), 0.9 + rnd() * 0.2);
      return mul(x % 4 === 0 ? hex(0x4e3218) : hex(0x6e4826), 0.9 + rnd() * 0.18);
    });
    t.rect(6, 6, 4, 4, hex(0xc8c0a8));       // chalk skull-ish mark: powder keg
    t.rect(7, 7, 1, 1, hex(0x222222)); t.rect(9 - 1, 7, 1, 1, hex(0x222222)); t.rect(7, 9, 2, 1, hex(0x222222));
  },
  keg_top(t, rnd) {
    t.fill((x, y) => { const d = Math.hypot(x - 7.5, y - 7.5); return d > 7 ? hex(0x4a4a4e) : mul(hex(0x6e4826), 0.9 + rnd() * 0.2 + (d % 3 < 1 ? 0.08 : 0)); });
    t.rect(7, 7, 2, 2, hex(0x222222));
  },
  fur(t, rnd) {
    const g = [hex(0x8b8d94), hex(0x7a7c84), hex(0x9a9ca4), hex(0x6a6c74)];
    t.fill(() => pick(rnd, g));
    for (let i = 0; i < 14; i++) { const x = Math.floor(rnd() * 16), y = Math.floor(rnd() * 14); t.set(x, y, hex(0x5a5c64)); t.set(x, y + 1, hex(0x5a5c64)); }
  },
  plaster(t, rnd) {
    t.fill(() => mul(hex(0xe6dcc0), 0.94 + rnd() * 0.08));
    for (let i = 0; i < 8; i++) t.set(Math.floor(rnd() * 16), Math.floor(rnd() * 16), hex(0xc9bd9c));
  },
  bed(t, rnd) { t.fill(() => pick(rnd, [hex(0x6f6a62), hex(0x5e5a54), hex(0x7c6f60)])); },
  bell(t, rnd) { t.fill((x, y) => mul(hex(0xd6a63a), 0.85 + rnd() * 0.3)); },
  // ---- Minecraft-authentic building blocks: beige sand, layered sandstone, dark spruce, glowstone
  sand(t, rnd) {
    const s = [hex(0xdbd3a3), hex(0xd3cb99), hex(0xe2dbaa), hex(0xc9c08c), hex(0xe7dfb2)];
    t.fill(() => pick(rnd, s));
    for (let i = 0; i < 22; i++) {   // hard 1-2 px grains, no blur
      const x = Math.floor(rnd() * 15), y = Math.floor(rnd() * 15), c = pick(rnd, [hex(0xbdb384), hex(0xf0e8bc)]);
      t.set(x, y, c); if (rnd() < 0.4) t.set(x + 1, y, c);
    }
  },
  sandstone_top(t, rnd) {
    const s = [hex(0xd8cc95), hex(0xd0c48c), hex(0xe0d5a0)];
    t.fill(() => pick(rnd, s));
    t.fill((x, y) => (x === 0 || y === 0 || x === 15 || y === 15) ? mul(pick(rnd, s), 0.88) : null);
    for (let i = 0; i < 9; i++) t.set(Math.floor(rnd() * 16), Math.floor(rnd() * 16), hex(0xc4b87e));
  },
  sandstone_side(t, rnd) {
    t.fill((x, y) => {
      const cap = y < 2;                               // pale top course, like Minecraft sandstone
      let c = cap ? hex(0xe0d6a4) : (y === 2 ? hex(0xb8a970) : pick(rnd, [hex(0xd4c88f), hex(0xccbf83), hex(0xdacf99)]));
      if (!cap && (y === 6 || y === 11 || y === 15)) c = mul(c, 0.86);   // hard sediment lines
      if (!cap && x === 7 && y > 2 && y < 15) c = mul(c, 0.9);            // a fine vertical seam
      return c;
    });
    for (let i = 0; i < 6; i++) t.set(Math.floor(rnd() * 16), 3 + Math.floor(rnd() * 12), hex(0xb4a56c));
  },
  spruce_log_side(t, rnd) {
    const cols = [];
    for (let x = 0; x < 16; x++) cols.push(0.72 + rnd() * 0.3);
    t.fill((x, y) => { const k = cols[x] * (rnd() < 0.12 ? 0.78 : 1); return [58 * k, 40 * k, 24 * k]; });
    for (let i = 0; i < 11; i++) {                       // dark vertical bark grooves and knots
      const x = Math.floor(rnd() * 16), y = Math.floor(rnd() * 12);
      for (let k = 0; k < 4; k++) t.set(x, y + k, hex(0x24180e));
      if (rnd() < 0.35) t.set(x + 1, y + 1, hex(0x33220f));
    }
    for (let i = 0; i < 5; i++) t.set(Math.floor(rnd() * 16), Math.floor(rnd() * 16), hex(0x5c4326));
  },
  spruce_log_top(t, rnd) {
    t.fill((x, y) => {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      if (d > 6.9) return mul(hex(0x3b2a18), 0.8 + rnd() * 0.3);
      const ring = Math.floor(d) % 2;
      return mul(ring ? hex(0x6b4b2a) : hex(0x80603a), 0.92 + rnd() * 0.12);
    });
  },
  spruce_leaves(t, rnd) {
    const g = [hex(0x27452a), hex(0x1f3a23), hex(0x33552f), hex(0x2b4b2c), hex(0x18301c)];
    t.fill((x, y) => {
      if (rnd() < 0.24 && !(x === 7 && y === 0)) return [0, 0, 0, 0];   // needle gaps for the alpha test
      return pick(rnd, g);
    });
    for (let i = 0; i < 9; i++) {                        // short diagonal needle sprays
      const x = Math.floor(rnd() * 14), y = Math.floor(rnd() * 14);
      t.set(x, y, hex(0x40633a)); t.set(x + 1, y + 1, hex(0x355630));
    }
  },
  glowstone(t, rnd) {
    const base = [hex(0xc08f3e), hex(0xb07f34), hex(0xd6a851), hex(0x9a6a2c)];
    t.fill(() => pick(rnd, base));
    for (let i = 0; i < 18; i++) {                       // bright 2x2 clusters, the Minecraft glowstone look
      const x = 1 + Math.floor(rnd() * 13), y = 1 + Math.floor(rnd() * 13);
      const c = pick(rnd, [hex(0xffe9a0), hex(0xf7d271), hex(0xfff3c4)]);
      t.set(x, y, c); t.set(x + 1, y, c); t.set(x, y + 1, c); t.set(x + 1, y + 1, c);
    }
    for (let i = 0; i < 5; i++) { const x = Math.floor(rnd() * 15), y = Math.floor(rnd() * 15); t.set(x, y, hex(0x6e4a1e)); t.set(x + 1, y, hex(0x80581f)); }
  },
};

const SEEDS = {};
TILE_NAMES.forEach((n, i) => { SEEDS[n] = 0x1000 + i * 7919; });

// log_side_h: the bark turned by 90 degrees (horizontal beams)
export function tilePixels(name) {
  if (name === 'log_side_h') {
    const a = tilePixels('log_side'), t = new Tile();
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const i = (x * 16 + y) * 4; t.set(x, y, [a[i], a[i + 1], a[i + 2]], a[i + 3]); }
    return t.d;
  }
  const t = new Tile();
  const fn = PAINTERS[name];
  if (!fn) throw new Error('no painter for tile ' + name);
  fn(t, lcg(SEEDS[name]));
  return t.d;
}

// 16 x 16 water, tileable, scrolled by the view
export function waterPixels() {
  const t = new Tile(), rnd = lcg(0x77A7E2);
  t.fill((x, y) => {
    const w = Math.sin((x + y * 0.5) * 0.9) * 0.5 + Math.sin(y * 1.2 + x * 0.3) * 0.3;
    const c = [52 + w * 14, 108 + w * 18, 176 + w * 14];
    return rnd() < 0.05 ? [150, 200, 235] : c;
  });
  return t.d;
}

// Sky: sunset gradient in hard bands, stars and a big moon of square pixels. 256 x 128 equirectangular.
export function skyPixels(W, H, moon) {
  const d = new Uint8ClampedArray(W * H * 4), rnd = lcg(0x5EED);
  const bands = [
    [0.00, [18, 22, 52]], [0.18, [30, 34, 78]], [0.30, [52, 48, 104]], [0.40, [88, 66, 118]],
    [0.46, [150, 84, 120]], [0.49, [226, 118, 92]], [0.51, [255, 164, 88]], [0.55, [120, 80, 100]], [1.0, [50, 44, 66]],
  ];
  const bandAt = (v) => { let c = bands[0][1]; for (const [t, col] of bands) if (v >= t) c = col; return c; };
  const sun = moon.sun;   // [u, v] of the sunset glow
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = y / H, u = x / W;
    let c = bandAt(v).slice();
    // sunset glow: warmer near the sun direction, in steps
    let du = Math.abs(u - sun[0]); du = Math.min(du, 1 - du);
    const glow = Math.max(0, 1 - du * 3.2) * Math.max(0, 1 - Math.abs(v - 0.5) * 5);
    const gs = Math.floor(glow * 5) / 5;
    c = [c[0] + (255 - c[0]) * gs * 0.6, c[1] + (150 - c[1]) * gs * 0.55, c[2] + (80 - c[2]) * gs * 0.3];
    const i = (y * W + x) * 4;
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
  }
  const dot = (x, y, c) => { x = ((x % W) + W) % W; if (y < 0 || y >= H) return; const i = (y * W + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; };
  for (let i = 0; i < 260; i++) {
    const x = Math.floor(rnd() * W), y = Math.floor(rnd() * H * 0.42), k = 150 + Math.floor(rnd() * 105);
    if (y < H * 0.4 * (0.35 + rnd() * 0.65)) dot(x, y, [k, k, Math.min(255, k + 20)]);
  }
  // Stepped banks of clouds with cool tops and a one-pixel sunset rim.
  for (let i = 0; i < 15; i++) {
    const cx = Math.floor(rnd() * W), cy = Math.floor(H * (0.31 + rnd() * 0.15)), len = 10 + Math.floor(rnd() * 22);
    for (let k = 0; k < len; k++) {
      const height = Math.round(Math.sin(Math.PI * k / len) * (3 + 1.8 * Math.cos(k * 0.6 + i)));
      for (let j = 0; j <= height; j++) {
        const col = !j ? (cy > 0.4 * H ? [209, 113, 123] : [141, 98, 151])
          : j < 3 ? [80, 63, 117] : [61, 58, 110];
        dot(cx + k, cy - j, col);
      }
    }
  }
  // Two overlapping rows of distant, terraced peaks above the spruce woods.
  for (let row = 0; row < 2; row++) for (let x = 0; x < W; x++) {
    const a = x * Math.PI * 2 / W;
    const y = Math.floor((0.447 + row * 0.016) * H + 2.5 * Math.sin(14 * a + row * 4) + 1.3 * Math.sin(35 * a));
    for (let k = y; k < H * 0.55; k++) {
      dot(x, k, row ? [50, 50, 85] : k === y ? [134, 83, 129] : [93, 67, 115]);
    }
  }
  // the moon: a big disc of square pixels with maria, inside a tilted ring of dust
  const mx = Math.round(moon.u * W), my = Math.round(moon.v * H), R = moon.r;
  const ring = moon.ring || 0;
  if (ring) {
    for (let a = 0; a < 120; a++) {
      const th = (a / 120) * Math.PI * 2;
      if (rnd() < 0.16) continue;                    // broken, dusty arcs
      const rx = Math.cos(th) * R * ring, ry = Math.sin(th) * R * ring * 0.3 - rx * 0.28;
      for (let k = -1; k <= 1; k++) dot(mx + Math.round(rx), my + Math.round(ry) + k, k ? [92, 96, 140] : [176, 176, 206]);
    }
  }
  for (let y = -R - 2; y <= R + 2; y++) for (let x = -R - 2; x <= R + 2; x++) {
    const r = Math.hypot(x, y);
    if (r > R + 2.4) continue;
    if (r > R) { dot(mx + x, my + y, [96, 100, 150]); continue; }   // halo ring
    let k = 236 - r * 2;
    const m = Math.sin(x * 0.9 + 3) * Math.cos(y * 0.8 - 1) + Math.sin((x + y) * 0.5);
    if (m > 1.0 && r < R - 1) k -= 46;
    if (((x * 7 + y * 13) & 7) === 0) k -= 12;
    dot(mx + x, my + y, [k, k * 0.97, k * 0.86]);
  }
  return d;
}
