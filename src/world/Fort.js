// The container fort in the middle of the yard: two rows of walk-through containers (tunnels) with a
// courtyard between them, a second level of containers on top, an archway container bridging the
// courtyard at each end, and a side tunnel from each team's half that joins the row (a T junction)
// with its own side door. A crate lets players climb onto the tunnel roof for high ground.
// Point-symmetric like the rest of the yard: the z > 0 half is listed, the other half is mirrored.
// Renderer-free (sim, AI, tests); the view builds its geometry from the same boxes.
//
// Ceilings inside are at 2.66 m: a jump reaches 1.8 m + 0.76 m, so heads never touch them.

const W = 0.12;          // container wall thickness
const H = 2.8;           // container height (level 1: 0..2.8, level 2: 2.8..5.6)
const CEIL = 2.66;       // underside of the roof

// part: 'wall' (corrugated side), 'roof' (slab between the walls), 'solid' (closed container),
// 'step' (crate to climb). c: container colour.
const NORTH = [
  // row container (tunnel) x -8.4..8.4, z 2.2..4.6: door to the courtyard at x 1.0..2.8,
  // door to the side tunnel at x -3.8..-2.0, open ends under the archways
  { part: 'wall', min: [-8.4, 0, 2.2], max: [1.0, H, 2.2 + W], c: 0x2f7f8f },
  { part: 'wall', min: [2.8, 0, 2.2], max: [8.4, H, 2.2 + W], c: 0x2f7f8f },
  { part: 'wall', min: [-8.4, 0, 4.6 - W], max: [-3.8, H, 4.6], c: 0x2f7f8f },
  { part: 'wall', min: [-2.0, 0, 4.6 - W], max: [8.4, H, 4.6], c: 0x2f7f8f },
  { part: 'roof', min: [-8.4, CEIL, 2.2 + W], max: [8.4, H, 4.6 - W], c: 0x2f7f8f },
  // side tunnel x -4.1..-1.7, z 4.6..9.4: open at the far end, side door east at z 6.6..8.4
  { part: 'wall', min: [-4.1, 0, 4.6], max: [-4.1 + W, H, 9.4], c: 0x2e5f9e },
  { part: 'wall', min: [-1.7 - W, 0, 4.6], max: [-1.7, H, 6.6], c: 0x2e5f9e },
  { part: 'wall', min: [-1.7 - W, 0, 8.4], max: [-1.7, H, 9.4], c: 0x2e5f9e },
  { part: 'roof', min: [-4.1 + W, CEIL, 4.6 - W], max: [-1.7 - W, H, 9.4], c: 0x2e5f9e },
  // second level on the west half of the row
  { part: 'solid', min: [-6.0, H, 2.2], max: [0, H * 2, 4.6], c: 0xd2a12a },
  // archway: a container across both rows at the east end (its mirror is the west arch)
  { part: 'solid', min: [6.0, H, -4.6], max: [8.4, H * 2, 4.6], c: 0x3f8f4f },
  // climbing crate against the row (ground -> 1.2 m -> roof at 2.8 m)
  { part: 'step', min: [4.2, 0, 4.6], max: [5.4, 1.2, 5.8], c: 0xe8e2d6 },
];

// the other half's colours (team 1 side gets the warm tints, like the steel walls)
export const SOUTH_COLOR = { 0x2f7f8f: 0xa8452b, 0x2e5f9e: 0xc06a2a, 0xd2a12a: 0xd2a12a, 0x3f8f4f: 0x3f8f4f, 0xe8e2d6: 0xf0d8c8 };

export function fortParts() {
  const out = [];
  for (const p of NORTH) {
    out.push({ ...p, side: 0 });
    out.push({ ...p, side: 1, c: SOUTH_COLOR[p.c] ?? p.c, min: [-p.max[0], p.min[1], -p.max[2]], max: [-p.min[0], p.max[1], -p.min[2]] });
  }
  return out;
}

// occluder kind: walls and crates by height, everything that starts overhead is 'roof'
export const fortKind = (p) => (p.min[1] >= 2 ? 'roof' : p.max[1] <= 1.1 ? 'low' : p.max[1] < 2 ? 'medium' : 'tall');

// interior lights (visual): strips under the roofs, as [x, z, length along x?]
export const FORT_LIGHTS = [[-6, 3.4, true], [-2, 3.4, true], [2, 3.4, true], [6, 3.4, true], [-2.9, 6.2, false], [-2.9, 8.6, false]];
export const FORT_CEIL = CEIL;
