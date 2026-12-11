// Procedural magic wands: the weapons of the wizard stadium map. Same frame and sight contract as
// GunModels (tip toward -Z, +Y up, origin at the grip; userData.sight with axisY / eyeZ / aimZ), so
// the first-person placement, aiming down the sight and the scope work exactly as with the markers.
//  spring (Sniper Wand)  - long ebony wand with silver bands; a floating seeing-glass ring as 4x scope
//  pump   (Shotgun Wand) - short gnarled wand splitting into three crystal prongs; rune notch + bead
//  auto   (Auto Wand)    - pale wand with a glowing rune spiral; a floating rune frame as holo sight
// The tip ('wandTip') flares when a spell leaves the wand (ViewModel).
import * as THREE from 'three';

let M = null;
function wandMats() {
  if (M) return M;
  M = {
    ebony: new THREE.MeshStandardMaterial({ color: 0x2a1a14, roughness: 0.45, metalness: 0.05 }),
    oak: new THREE.MeshStandardMaterial({ color: 0x6a4428, roughness: 0.7 }),
    bone: new THREE.MeshStandardMaterial({ color: 0xe8dcc4, roughness: 0.5 }),
    silver: new THREE.MeshStandardMaterial({ color: 0xc8ccd4, roughness: 0.25, metalness: 0.85 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xd8a640, roughness: 0.3, metalness: 0.8, emissive: 0x2a1a04 }),
    crystal: new THREE.MeshStandardMaterial({ color: 0x9fe8ff, roughness: 0.1, metalness: 0.1, emissive: 0x3aa8d8, emissiveIntensity: 0.8, transparent: true, opacity: 0.9 }),
    rune: new THREE.MeshBasicMaterial({ color: 0x8ff0ff, toneMapped: false }),
    tip: new THREE.MeshBasicMaterial({ color: 0xcff6ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
  };
  return M;
}

function mesh(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(geo, mat);
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  return o;
}
// A turned wand body: profile [[radius, along], ...] (along = metres toward the tip), lathe axis -> -Z.
function lathe(profile, seg = 14) {
  const g = new THREE.LatheGeometry(profile.map(([r, a]) => new THREE.Vector2(r, a)), seg);
  g.rotateX(-Math.PI / 2);   // +y (along) becomes -z
  return g;
}
// Knots and twists in the wood: pushes the surface in and out along the length.
function gnarl(g, k = 0.0022, seed = 1) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(y, x);
    const w = 1 + (Math.sin(z * 55 + a * 3 + seed) * 0.6 + Math.sin(z * 23 - a * 2 + seed * 2) * 0.4) * k / Math.max(0.006, Math.hypot(x, y));
    p.setXY(i, x * w, y * w);
  }
  g.computeVertexNormals();
  return g;
}

export function buildWandModel(id, mats, { detail = true } = {}) {
  const W = wandMats();
  const g = new THREE.Group();
  g.name = `wand_${id}`;
  let sight = null, tipZ = -0.45;

  if (id === 'spring') {
    tipZ = -0.6;
    g.add(mesh(lathe([[0, -0.11], [0.016, -0.108], [0.021, -0.095], [0.017, -0.08], [0.016, -0.02], [0.019, 0.0], [0.0205, 0.012], [0.016, 0.025], [0.0135, 0.1], [0.011, 0.3], [0.0075, 0.55], [0.0045, 0.6], [0, 0.605]]), W.ebony));
    for (const z of [-0.012, 0.09, 0.24, 0.4]) g.add(mesh(new THREE.TorusGeometry(0.0145 - z * 0.012, 0.0022, 6, 18), W.silver, 0, 0, -z));
    g.add(mesh(new THREE.SphereGeometry(0.012, 12, 8), W.crystal, 0, 0, 0.113));      // pommel stone
    // seeing glass: two gold rings joined by rods, floating above the wand; lens toward the eye
    const axisY = 0.088, zEye = 0.02, zObj = -0.1;
    for (const z of [zEye, zObj]) g.add(mesh(new THREE.TorusGeometry(0.0225, 0.0028, 8, 28), W.gold, 0, axisY, z));
    for (let i = 0; i < 3; i++) {
      const a = i * 2.094 + 0.5;
      g.add(mesh(new THREE.CylinderGeometry(0.0016, 0.0016, zEye - zObj, 5), W.gold, Math.cos(a) * 0.0225, axisY + Math.sin(a) * 0.0225, (zEye + zObj) / 2, Math.PI / 2));
    }
    g.add(mesh(new THREE.CylinderGeometry(0.0022, 0.003, axisY - 0.03, 6), W.gold, 0, (axisY + 0.012) / 2 + 0.008, -0.04));   // stem
    for (let i = 0; i < 8; i++) g.add(mesh(new THREE.BoxGeometry(0.003, 0.003, 0.003), W.rune, Math.cos(i * 0.785) * 0.0255, axisY + Math.sin(i * 0.785) * 0.0255, zObj));
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.0195, 32), new THREE.MeshBasicMaterial({ color: 0x0a1418 }));
    lens.position.set(0, axisY, zEye + 0.001);
    lens.name = 'scopeLens';
    g.add(lens);
    const reticle = new THREE.Mesh(new THREE.CircleGeometry(0.0195, 32), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    reticle.position.set(0, axisY, zEye + 0.0015);
    reticle.name = 'scopeReticle';
    reticle.renderOrder = 3;
    g.add(reticle);
    sight = { type: 'acog', axisY, eyeZ: zEye + 0.001 + 0.075, lens, reticle, aimZ: zEye + 0.0015, lensRadius: 0.0195 };
  } else if (id === 'pump') {
    tipZ = -0.4;
    g.add(mesh(gnarl(lathe([[0, -0.1], [0.02, -0.097], [0.024, -0.08], [0.021, -0.05], [0.023, -0.01], [0.026, 0.01], [0.021, 0.03], [0.019, 0.15], [0.017, 0.3], [0.019, 0.34], [0, 0.35]], 12), 0.0026, 3), W.oak));
    g.add(mesh(new THREE.TorusGeometry(0.0225, 0.003, 6, 16), W.gold, 0, 0, -0.012));
    // three crystal prongs spreading from the head of the wand
    for (let i = 0; i < 3; i++) {
      const a = i * 2.094;
      const p = mesh(new THREE.ConeGeometry(0.0065, 0.07, 6), W.crystal, Math.cos(a) * 0.012, Math.sin(a) * 0.012, -0.37, -Math.PI / 2 + Math.sin(a) * 0.25, 0, Math.cos(a) * 0.25);
      g.add(p);
    }
    // rune notch (two little gold horns) at the grip, glowing bead up front. Sight line at y = 0.068
    const axisY = 0.068;
    g.add(mesh(new THREE.BoxGeometry(0.024, 0.008, 0.01), W.gold, 0, axisY - 0.02, 0.05));
    for (const s of [-1, 1]) g.add(mesh(new THREE.ConeGeometry(0.0035, 0.02, 5), W.gold, s * 0.0068, axisY - 0.006, 0.05, 0, 0, -s * 0.25));
    g.add(mesh(new THREE.CylinderGeometry(0.0025, 0.004, 0.05, 6), W.gold, 0, axisY - 0.03, -0.3));
    g.add(mesh(new THREE.SphereGeometry(0.0032, 10, 8), W.rune, 0, axisY + 0.001, -0.3));
    g.add(mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.06, 5), W.gold, 0, axisY - 0.045, -0.3));
    sight = { type: 'iron', axisY, eyeZ: 0.05 + 0.24, aimZ: -0.3 };
  } else {
    tipZ = -0.47;
    g.add(mesh(lathe([[0, -0.1], [0.017, -0.098], [0.02, -0.085], [0.0165, -0.06], [0.018, -0.005], [0.0195, 0.008], [0.015, 0.02], [0.0125, 0.2], [0.009, 0.42], [0.006, 0.47], [0, 0.475]]), W.bone));
    // rune spiral wound around the shaft
    const pts = [];
    for (let i = 0; i <= 80; i++) { const t = i / 80, z = -0.03 - t * 0.38, r = 0.0135 - t * 0.0042; pts.push(new THREE.Vector3(Math.cos(t * 26) * r, Math.sin(t * 26) * r, z)); }
    g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.0016, 4), W.rune));
    g.add(mesh(new THREE.TorusGeometry(0.019, 0.0025, 6, 18), W.gold, 0, 0, -0.01));
    g.add(mesh(new THREE.OctahedronGeometry(0.01), W.crystal, 0, 0, 0.105));
    // floating rune frame: the holo sight
    const axisY = 0.09;
    const Wd = 0.04, Hd = 0.03, z0 = -0.07, z1 = -0.02;
    for (const s of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.0035, Hd + 0.006, 0.004), W.gold, s * (Wd / 2 + 0.002), axisY, z0));
    for (const s of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(Wd + 0.008, 0.0035, 0.004), W.gold, 0, axisY + s * (Hd / 2 + 0.002), z0));
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(mesh(new THREE.BoxGeometry(0.004, 0.004, 0.004), W.rune, x * (Wd / 2 + 0.002), y * (Hd / 2 + 0.002) + axisY, z0));
    g.add(mesh(new THREE.CylinderGeometry(0.002, 0.0028, axisY - Hd / 2 - 0.012, 6), W.gold, 0, (axisY - Hd / 2 + 0.012) / 2, z0));
    const glass = mesh(new THREE.PlaneGeometry(Wd, Hd), new THREE.MeshStandardMaterial({ color: 0x9fe0ff, transparent: true, opacity: 0.1, roughness: 0.05, depthWrite: false }), 0, axisY, z0 + 0.002);
    g.add(glass);
    const reticle = mesh(new THREE.PlaneGeometry(Wd * 0.9, Wd * 0.9), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0x7ff0ff }), 0, axisY, z0 + 0.003);
    reticle.name = 'holoReticle';
    reticle.renderOrder = 3;
    g.add(reticle);
    sight = { type: 'holo', axisY, eyeZ: z1 + 0.16, reticle, aimZ: z0 + 0.003 };
  }
  const tip = mesh(new THREE.SphereGeometry(0.011, 10, 8), W.tip.clone(), 0, 0, tipZ - 0.004);
  tip.name = 'wandTip';
  g.add(tip);
  g.traverse((o) => { if (o.isMesh) o.castShadow = detail && o !== tip; });
  g.userData.sight = sight;
  g.userData.tip = tip;
  return g;
}

export const WAND_NAMES = { spring: 'Sniper Wand', pump: 'Shotgun Wand', auto: 'Auto Wand' };
export const WAND_TAGS = { spring: 'SNIPER', pump: 'SHOTGUN', auto: 'AUTO' };
