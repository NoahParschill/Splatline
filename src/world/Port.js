// Beyond the nets at Port Nine. Unlit silhouettes, windows and beacons share a single
// mesh, so the skyline needs no extra lights or shadow casters.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lcg, setColor } from './ViewKit.js';

export function portBackdrop({ halfX, halfZ }, material) {
  const parts = [], rnd = lcg(91);
  const block = (x, y, z, w, h, d, colour, yaw = 0, tilt = 0) => {
    const box = new THREE.BoxGeometry(w, h, d).rotateZ(tilt).rotateY(yaw).translate(x, y, z);
    parts.push(setColor(box, colour));
  };
  // Clerestory windows, roof flashing, steel columns and vents on the four sheds.
  for (let side = 0; side < 4; side++) {
    const yaw = side * Math.PI / 2, c = Math.cos(yaw), s = Math.sin(yaw);
    const depth = (side % 2 ? halfX : halfZ) + 8.5, width = (side % 2 ? halfZ : halfX) + 8.5;
    const detail = (x, y, z, w, h, d, color) =>
      block(c * x + s * (z - depth), y, c * (z - depth) - s * x, w, h, d, color, yaw);
    detail(0, 9.02, 0, width * 2, 0.18, 0.54, 0x303141);
    for (let x = 4; x < width; x += 8) for (const sign of [-1, 1]) {
      detail(sign * x, 4.52, 0.07, 0.18, 9, 0.24, 0x363745);
      if (x + 7.7 > width) continue;
      const base = (x + 4) * sign;
      if (rnd() < 0.45) {
        detail(base, 9.5, -0.75, 4.2, 1.1, 1.8, 0x383949);
        detail(base, 10.1, -0.75, 4.45, 0.12, 1.95, 0x262836);
      }
      detail(base, 7.25, 0.06, 7, 1.5, 0.2, 0x202431);
      const lit = rnd() > 0.36, warm = rnd() > 0.35;
      for (let j = -3; j <= 3; j++) {
        const tint = !lit || rnd() < 0.17 ? 0x435064 : warm ? 0xffc48b : 0x98cce0;
        const col = new THREE.Color(tint).multiplyScalar(0.52 + rnd() * 0.46);
        detail(base + j * 0.97, 7.25, 0.17, 0.88, 1.26, 0.05, col);
      }
      detail(base, 7.43, 0.22, 6.95, 0.075, 0.05, 0x343448);
    }
  }
  // Dock cranes with trussed masts, cables, counterweights and suspended spreaders.
  for (const [x, z, yaw, h] of [[-21, -47, -0.28, 21], [35, -58, 0.4, 25], [-52, 16, -1.1, 23], [12, 50, 0.24, 20], [56, 20, 1.4, 22]]) {
    const steel = 0x472f3b, dark = 0x292335;
    const part = (u, y, w, height, d, col, tilt = 0) =>
      block(x + Math.cos(yaw) * u, y, z - Math.sin(yaw) * u, w, height, d, col, yaw, tilt);
    const beam = (a, b, u, v, size) =>
      part((a + u) / 2, (b + v) / 2, Math.hypot(u - a, v - b), size, size, dark, Math.atan2(v - b, u - a));
    for (const sign of [-1, 1]) part(sign * 1.4, h / 2, 0.45, h, 1.3, steel);
    for (let y = h; y > 6; y -= 3) {
      beam(-1.4, y, 1.4, y - 3, 0.2);
      beam(1.4, y, -1.4, y - 3, 0.2);
    }
    part(5, h, 32, 0.9, 1.6, steel);
    part(-8, h - 1.65, 5, 2.4, 2.5, dark);
    part(0, h + 1.3, 5.2, 2, 2.3, dark);
    part(0, h + 1.65, 4.8, 0.55, 2.36, 0xffac5e);
    for (const u of [-10, -2, 2, 15, 21]) beam(u, h, 0, h + 7, Math.abs(u) === 2 ? 0.34 : 0.105);
    part(0, h + 7.15, 0.32, 0.32, 0.32, 0xff4a32);
    const drop = 3 + rnd() * 4;
    for (const u of [11, 12]) beam(u, h, u, h - drop, 0.08);
    part(11.5, h - drop, 2.8, 0.55, 1, dark);
  }
  const mesh = new THREE.Mesh(mergeGeometries(parts), material);
  mesh.name = 'port';
  return mesh;
}
