// WOLFSDORF block table and the block grid (renderer-free).
// Every block is a 1 m cube; block (x, y, z) fills [x, x+1) x [y, y+1) x [z, z+1) in metres. Layer
// y = -1 is the ground (grass, brook bed): its top is the y = 0 plane the whole game walks on.
import { TILES } from './VoxelTex.js';

export const HX = 55, HZ = 44;                  // the field: 110 x 88 blocks, x -55..54, z -44..43
export const PAD = 14;                          // scenery ring around the field (visual only)
export const COLLIDE_PAD = 2;                   // the perimeter wall sits outside the field, inside this ring
export const GX = 2 * (HX + PAD), GZ = 2 * (HZ + PAD), NY = 34, Y0 = -1;   // y from -1 up to NY - 2

export const B = {
  AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, COBBLE: 4, GRAVEL: 5, PLANKS: 6, DARK: 7, LOGY: 8, LOGX: 9, LOGZ: 10,
  LEAVES: 11, GLASS: 12, LIT: 13, BLUE: 14, RED: 15, WHITE: 16, BRICK: 17, HAY: 18, PUMPKIN: 19, PATH: 20,
  FARM: 21, CRATE: 22, SHINGLE: 23, STONEBRICK: 24, PLASTER: 25, KEG: 26, FUR: 27, MOSSY: 28, TORCH: 29,
  TALL: 30, FLOWER_R: 31, FLOWER_Y: 32, FIRE: 33, WATER: 34, JACK: 35, BELL: 36,
  SAND: 37, SANDSTONE: 38, SPRUCE_LOG: 39, SPRUCE_LEAVES: 40, GLOWSTONE: 41,
};

// faces: +x, -x, +y, -y, +z, -z
const all = (n) => [n, n, n, n, n, n];
const topSide = (top, side, bottom = side) => [side, side, top, bottom, side, side];
function cube(name, faces, o = {}) { return { name, solid: true, opaque: true, shape: 'cube', mat: 'solid', faces: faces.map((n) => TILES[n]), ...o }; }

export const INFO = [];
INFO[B.AIR] = { name: 'air', solid: false, opaque: false, shape: 'none' };
INFO[B.GRASS] = cube('grass', topSide('grass_top', 'grass_side', 'dirt'));
INFO[B.DIRT] = cube('dirt', all('dirt'));
INFO[B.STONE] = cube('stone', all('stone'));
INFO[B.COBBLE] = cube('cobble', all('cobble'));
INFO[B.GRAVEL] = cube('gravel', all('gravel'));
INFO[B.PLANKS] = cube('planks', all('planks'));
INFO[B.DARK] = cube('dark planks', all('planks_dark'));
INFO[B.LOGY] = cube('log', topSide('log_top', 'log_side', 'log_top'));
INFO[B.LOGX] = cube('log x', ['log_top', 'log_top', 'log_side_h', 'log_side_h', 'log_side_h', 'log_side_h']);
INFO[B.LOGZ] = cube('log z', ['log_side_h', 'log_side_h', 'log_side', 'log_side', 'log_top', 'log_top']);
INFO[B.LEAVES] = cube('leaves', all('leaves'), { opaque: false, mat: 'cutout' });
INFO[B.GLASS] = cube('glass', all('glass'), { opaque: false, mat: 'glass' });
INFO[B.LIT] = cube('lit window', all('window_lit'), { mat: 'emit' });
INFO[B.BLUE] = cube('wool blue', all('wool_blue'));
INFO[B.RED] = cube('wool red', all('wool_red'));
INFO[B.WHITE] = cube('wool white', all('wool_white'));
INFO[B.BRICK] = cube('brick', all('brick'));
INFO[B.HAY] = cube('hay', topSide('hay_top', 'hay_side', 'hay_top'));
INFO[B.PUMPKIN] = cube('pumpkin', topSide('pumpkin_top', 'pumpkin_side', 'pumpkin_top'));
INFO[B.PATH] = cube('path', topSide('path_top', 'dirt', 'dirt'));
INFO[B.FARM] = cube('farmland', topSide('farm_top', 'dirt', 'dirt'));
INFO[B.CRATE] = cube('crate', all('crate'));
INFO[B.SHINGLE] = cube('shingle', all('shingle'));
INFO[B.STONEBRICK] = cube('stone brick', all('stonebrick'));
INFO[B.PLASTER] = cube('plaster', all('plaster'));
INFO[B.KEG] = cube('powder keg', topSide('keg_top', 'keg_side', 'keg_top'));
INFO[B.FUR] = cube('fur', all('fur'));
INFO[B.MOSSY] = cube('mossy cobble', all('mossy'));
INFO[B.JACK] = cube('jack-o-lantern', ['jack_face', 'jack_face', 'pumpkin_top', 'pumpkin_top', 'jack_face', 'jack_face'], { mat: 'emit' });
INFO[B.BELL] = cube('bell', all('bell'));
INFO[B.SAND] = cube('sand', all('sand'));
INFO[B.SANDSTONE] = cube('sandstone', topSide('sandstone_top', 'sandstone_side', 'sandstone_top'));
INFO[B.SPRUCE_LOG] = cube('spruce log', topSide('spruce_log_top', 'spruce_log_side', 'spruce_log_top'));
INFO[B.SPRUCE_LEAVES] = cube('spruce leaves', all('spruce_leaves'), { opaque: false, mat: 'cutout' });
INFO[B.GLOWSTONE] = cube('glowstone', all('glowstone'), { mat: 'emit' });
INFO[B.TORCH] = { name: 'torch', solid: false, opaque: false, shape: 'torch', mat: 'solid' };
INFO[B.TALL] = { name: 'tall grass', solid: false, opaque: false, shape: 'cross', mat: 'cutout', faces: all('tallgrass').map((n) => TILES[n]) };
INFO[B.FLOWER_R] = { name: 'poppy', solid: false, opaque: false, shape: 'cross', mat: 'cutout', faces: all('flower_red').map((n) => TILES[n]) };
INFO[B.FLOWER_Y] = { name: 'dandelion', solid: false, opaque: false, shape: 'cross', mat: 'cutout', faces: all('flower_yellow').map((n) => TILES[n]) };
INFO[B.FIRE] = { name: 'fire', solid: false, opaque: false, shape: 'cross', mat: 'emit', faces: all('flame').map((n) => TILES[n]) };
INFO[B.WATER] = { name: 'water', solid: false, opaque: false, shape: 'water', mat: 'water' };
for (let i = 0; i < INFO.length; i++) INFO[i].id = i;

export const isSolid = (t) => INFO[t].solid;
export const isOpaque = (t) => INFO[t].opaque;
const SWAP = { [B.BLUE]: B.RED, [B.RED]: B.BLUE };
export const mirrorType = (t) => SWAP[t] ?? t;

// Point symmetry of the whole map: block (x, z) <-> (-x - 1, -z - 1).
export const mirrorX = (x) => -x - 1;
export const mirrorZ = (z) => -z - 1;

export class Grid {
  constructor() {
    this.t = new Uint8Array(GX * NY * GZ);        // block types
    this.grp = new Uint8Array(GX * NY * GZ);      // secret group (0 = none): such blocks form their own meshes and boxes
    this.terr = new Uint8Array(GX * NY * GZ);     // 1 = part of the ground (hills), not a building
    this.groups = ['-'];                           // group names by id
  }
  inside(x, y, z) { return x >= -HX - PAD && x < HX + PAD && z >= -HZ - PAD && z < HZ + PAD && y >= Y0 && y < Y0 + NY; }
  idx(x, y, z) { return ((y - Y0) * GZ + (z + HZ + PAD)) * GX + (x + HX + PAD); }
  get(x, y, z) { return this.inside(x, y, z) ? this.t[this.idx(x, y, z)] : B.AIR; }
  group(x, y, z) { return this.inside(x, y, z) ? this.grp[this.idx(x, y, z)] : 0; }
  // `grp` is a group id (see groupId) or 0/null for a normal block. One writer for both arrays, so a
  // block and its secret-group tag can never disagree.
  put(x, y, z, t, grp = 0) {
    if (!this.inside(x, y, z)) return;
    const i = this.idx(x, y, z);
    this.t[i] = t;
    this.grp[i] = grp || 0;
    this.terr[i] = 0;
  }
  groupId(name) { let i = this.groups.indexOf(name); if (i < 0) { i = this.groups.length; this.groups.push(name); } return i; }
}
