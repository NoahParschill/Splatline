// Procedural sci-fi weapons, same frame and sight contract as GunModels / WandModels (muzzle toward
// -Z, +Y up, origin at the grip, userData.sight with axisY / eyeZ / aimZ, userData.tip = muzzle glow).
// Style 'blaster' (DOCKING BAY 7):
//   spring - Long Blaster: long rifle with a cooling-fin barrel and a 4x scope
//   pump   - Energy Blade: hilt with a glowing blade (melee; sight type 'blade', posed by the ViewModel)
//   auto   - Hand Blaster: chunky pistol with a power cell and a holo sight
// Style 'pulse' (STARSHIP): the same small pulse pistol in every slot, the mode light changes colour.
import * as THREE from 'three';

let M = null;
function sciMats() {
  if (M) return M;
  M = {
    dark: new THREE.MeshStandardMaterial({ color: 0x23262c, roughness: 0.45, metalness: 0.6 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x8a9098, roughness: 0.3, metalness: 0.85 }),
    white: new THREE.MeshStandardMaterial({ color: 0xd8dce2, roughness: 0.35, metalness: 0.1 }),
    grip: new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.8 }),
    accent: new THREE.MeshStandardMaterial({ color: 0x8a5a2a, roughness: 0.5, metalness: 0.3 }),
    glass: new THREE.MeshBasicMaterial({ color: 0x0a1418 }),
    cell: new THREE.MeshBasicMaterial({ color: 0x5ad8ff, toneMapped: false }),
    core: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    glow: new THREE.MeshBasicMaterial({ color: 0x5ab8ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    tip: new THREE.MeshBasicMaterial({ color: 0xff6a5a, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
  };
  return M;
}
const mesh = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); return o; };
const box = (w, h, d, mat, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
const tube = (r0, r1, len, mat, x, y, z, seg = 12) => mesh(new THREE.CylinderGeometry(r0, r1, len, seg), mat, x, y, z, Math.PI / 2);

// 4x scope: lens + reticle on the optical axis (the ViewModel puts the scope image on the lens)
function scope(g, W, axisY, zEye, zObj, r = 0.0195) {
  g.add(tube(r + 0.004, r + 0.004, zEye - zObj, W.dark, 0, axisY, (zEye + zObj) / 2, 16));
  g.add(tube(r + 0.007, r + 0.006, 0.02, W.dark, 0, axisY, zObj - 0.005, 16));
  for (const z of [zEye - 0.02, zObj + 0.02]) g.add(box(0.012, axisY - 0.03, 0.012, W.dark, 0, (axisY + 0.03) / 2, z));
  const lens = new THREE.Mesh(new THREE.CircleGeometry(r, 32), W.glass.clone());
  lens.position.set(0, axisY, zEye + 0.001); lens.name = 'scopeLens'; g.add(lens);
  const reticle = new THREE.Mesh(new THREE.CircleGeometry(r, 32), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
  reticle.position.set(0, axisY, zEye + 0.0015); reticle.name = 'scopeReticle'; reticle.renderOrder = 3; g.add(reticle);
  return { type: 'acog', axisY, eyeZ: zEye + 0.001 + 0.075, lens, reticle, aimZ: zEye + 0.0015, lensRadius: r };
}
// holo sight: a small frame with a reticle plane
function holo(g, W, axisY, z0, z1, w = 0.036, h = 0.026, color = 0xff6a5a) {
  for (const s of [-1, 1]) g.add(box(0.003, h + 0.006, 0.006, W.dark, s * (w / 2 + 0.0015), axisY, z0));
  g.add(box(w + 0.006, 0.003, 0.006, W.dark, 0, axisY + h / 2 + 0.0015, z0));
  g.add(box(w + 0.006, 0.006, 0.03, W.dark, 0, axisY - h / 2 - 0.003, z0 + 0.01));
  const reticle = mesh(new THREE.PlaneGeometry(w * 0.9, w * 0.9), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color }), 0, axisY, z0 + 0.003);
  reticle.name = 'holoReticle'; reticle.renderOrder = 3; g.add(reticle);
  return { type: 'holo', axisY, eyeZ: z1 + 0.16, reticle, aimZ: z0 + 0.003 };
}
function muzzleTip(g, W, z, r = 0.014) {
  const tip = mesh(new THREE.SphereGeometry(r, 10, 8), W.tip.clone(), 0, 0, z);
  tip.name = 'wandTip';
  g.add(tip);
  return tip;
}

export function buildBlasterModel(id, mats, { detail = true } = {}) {
  const W = sciMats();
  const g = new THREE.Group();
  g.name = `blaster_${id}`;
  let sight, tip = null;
  if (id === 'spring') {
    // Long Blaster: receiver, long barrel with fins, stock, scope
    g.add(box(0.05, 0.07, 0.3, W.white, 0, 0.03, -0.08));
    g.add(box(0.045, 0.05, 0.22, W.dark, 0, 0.0, 0.18));                 // stock
    g.add(box(0.04, 0.09, 0.04, W.dark, 0, -0.04, 0.26));
    g.add(box(0.03, 0.08, 0.04, W.grip, 0, -0.05, 0.02));               // grip
    g.add(tube(0.012, 0.012, 0.5, W.dark, 0, 0.035, -0.47));
    for (let i = 0; i < 9; i++) g.add(tube(0.018, 0.018, 0.012, W.steel, 0, 0.035, -0.3 - i * 0.04, 10));
    g.add(tube(0.016, 0.02, 0.05, W.dark, 0, 0.035, -0.73));
    g.add(box(0.012, 0.02, 0.08, W.cell, 0.028, 0.03, -0.1));             // glowing power strip
    sight = scope(g, W, 0.105, 0.02, -0.12);
    tip = muzzleTip(g, W, -0.76, 0.02);
    tip.position.y = 0.035;
  } else if (id === 'pump') {
    // Energy Blade: hilt along -Z with the blade beyond it
    g.add(tube(0.017, 0.017, 0.22, W.steel, 0, 0, 0.0, 16));
    for (let i = 0; i < 6; i++) g.add(tube(0.0195, 0.0195, 0.012, W.grip, 0, 0, 0.07 - i * 0.022, 16));
    g.add(tube(0.022, 0.018, 0.04, W.dark, 0, 0, -0.12, 16));               // emitter
    g.add(tube(0.019, 0.019, 0.02, W.steel, 0, 0, 0.12, 16));               // pommel
    g.add(box(0.008, 0.016, 0.03, W.cell, 0, 0.02, -0.04));                // switch
    const core = tube(0.007, 0.009, 0.95, W.core, 0, 0, -0.62, 10);
    const glow = tube(0.022, 0.026, 1.0, W.glow.clone(), 0, 0, -0.62, 14);
    core.name = 'bladeCore'; glow.name = 'bladeGlow';
    g.add(core, glow);
    g.userData.blade = glow;
    sight = { type: 'blade', axisY: 0, eyeZ: 0.5, aimZ: -0.4 };
  } else {
    // Hand Blaster: blocky pistol with a power cell under the barrel and a holo sight
    g.add(box(0.045, 0.06, 0.2, W.dark, 0, 0.03, -0.06));
    g.add(box(0.034, 0.1, 0.045, W.grip, 0, -0.04, 0.03, 0));
    g.children[g.children.length - 1].rotation.x = -0.2;
    g.add(tube(0.013, 0.013, 0.22, W.steel, 0, 0.035, -0.24));
    g.add(tube(0.017, 0.015, 0.03, W.dark, 0, 0.035, -0.36));
    g.add(box(0.03, 0.03, 0.12, W.accent, 0, -0.008, -0.17));
    g.add(box(0.032, 0.012, 0.06, W.cell, 0, -0.008, -0.17));
    for (let i = 0; i < 4; i++) g.add(box(0.05, 0.006, 0.01, W.steel, 0, 0.062, -0.1 - i * 0.025));
    sight = holo(g, W, 0.085, -0.08, -0.03);
    tip = muzzleTip(g, W, -0.38, 0.016);
    tip.position.y = 0.035;
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = detail && o !== tip && !o.name.startsWith('blade'); });
  g.userData.sight = sight;
  g.userData.tip = tip;
  return g;
}

const MODE_COL = { spring: 0x5ab8ff, pump: 0xffa040, auto: 0x6aff8a };
export function buildPulseModel(id, mats, { detail = true } = {}) {
  const W = sciMats();
  const g = new THREE.Group();
  g.name = `pulse_${id}`;
  // small curved pistol: grip, flat body, emitter head; three mode lights on the side
  const body = new THREE.Shape();
  body.moveTo(0.04, -0.12); body.lineTo(0.065, -0.115); body.lineTo(0.05, -0.02); body.lineTo(0.03, 0.01);
  body.lineTo(-0.2, 0.012); body.quadraticCurveTo(-0.235, 0.008, -0.235, -0.015); body.lineTo(-0.2, -0.03); body.lineTo(-0.02, -0.03); body.lineTo(0.0, -0.12); body.closePath();
  const bg = new THREE.ExtrudeGeometry(body, { depth: 0.032, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 6 });
  bg.translate(0, 0, -0.016).rotateY(Math.PI / 2);      // shape x -> -z
  g.add(mesh(bg, W.white, 0, 0.03, 0));
  g.add(box(0.026, 0.07, 0.04, W.grip, 0, -0.03, 0.045));
  g.add(tube(0.012, 0.016, 0.03, W.steel, 0, 0.03, -0.24));
  g.add(box(0.036, 0.01, 0.12, W.dark, 0, 0.046, -0.12));
  const lights = [];
  ['spring', 'pump', 'auto'].forEach((m, i) => {
    const on = m === id;
    const l = box(0.004, 0.008, 0.012, on ? new THREE.MeshBasicMaterial({ color: MODE_COL[m], toneMapped: false }) : W.dark, 0.021, 0.035, -0.05 - i * 0.02);
    lights.push(l); g.add(l);
  });
  g.add(box(0.006, 0.01, 0.06, new THREE.MeshBasicMaterial({ color: MODE_COL[id], toneMapped: false }), -0.02, 0.03, -0.14));
  const sight = holo(g, W, 0.075, -0.07, -0.03, 0.03, 0.022, MODE_COL[id]);
  const tip = muzzleTip(g, W, -0.26, 0.016);
  tip.position.y = 0.03;
  tip.material.color.set(MODE_COL[id]);
  g.traverse((o) => { if (o.isMesh) o.castShadow = detail && o !== tip; });
  g.userData.sight = sight;
  g.userData.tip = tip;
  return g;
}

export const STYLE_NAMES = {
  blaster: { spring: 'Long Blaster', pump: 'Energy Blade', auto: 'Hand Blaster' },
  pulse: { spring: 'Pulse · Precise', pump: 'Pulse · Spread', auto: 'Pulse · Auto' },
};
export const STYLE_TAGS = {
  blaster: { spring: 'SNIPER', pump: 'BLADE', auto: 'AUTO' },
  pulse: { spring: 'PRECISE', pump: 'SPREAD', auto: 'AUTO' },
};
