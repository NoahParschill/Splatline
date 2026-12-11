// Mag-fed paintball markers with their sights as real 3D parts.
// Local frame: muzzle toward -Z, +Y up, origin at the grip. `sight` describes the optical axis.
// The bodies come from Blender (tools/blender/weapons.py -> assets/models/weapons.glb, see
// ModelLib); the sight optics (lens, reticles, iron posts) stay here at fixed coordinates. Without
// the GLB (Node, failed load) the simple procedural bodies below are used.
import * as THREE from 'three';
import { modelGroup } from '../world/ModelLib.js';

const ACCENT = { spring: 0x4a5a3a, pump: 0x34383e, auto: 0x3a3f4a };
const OLD_ACCENT = { spring: 0x4a5a3a, pump: 0x7a4a2a, auto: 0x3a3f4a };
const CACHE = new WeakMap();
// role -> material for the Blender bodies (one set per game material set: the first-person view
// has its own lifted metal / polymer)
function roleMats(mats, id) {
  let c = CACHE.get(mats);
  if (!c) CACHE.set(mats, (c = {}));
  if (!c.shared) c.shared = {
    metal: mats.gunMetal, poly: mats.gunPolymer, grip: mats.gunPolymer, dark: mats.gunMetal,
    scope: new THREE.MeshStandardMaterial({ color: 0x4a473d, roughness: 0.55, metalness: 0.3 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x0a1418, roughness: 0.06, metalness: 0.75 }),
    fibre: new THREE.MeshBasicMaterial({ color: 0xff6a1a }),
    wood: new THREE.MeshStandardMaterial({ color: 0x5a3820, roughness: 0.5 }),
  };
  if (!c[id]) c[id] = { ...c.shared, accent: new THREE.MeshStandardMaterial({ color: ACCENT[id], roughness: 0.55, metalness: 0.2 }) };
  return c[id];
}

function m(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  return mesh;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r, l, s = 12) => new THREE.CylinderGeometry(r, r, l, s);

export function buildGunModel(id, mats, { detail = true } = {}) {
  const g = new THREE.Group();
  g.name = `gun_${id}`;
  const metal = mats.gunMetal, poly = mats.gunPolymer;
  let sight = null;
  const body = modelGroup(`gun_${id}`, (role) => roleMats(mats, id)[role]);
  const old = !body;          // procedural fallback
  const accent = old ? new THREE.MeshStandardMaterial({ color: OLD_ACCENT[id], roughness: 0.6 }) : null;
  if (body) for (const c of [...body.children]) g.add(c);
  const add = (o) => { if (old) g.add(o); };

  // common: grip, trigger guard, magazine
  add(m(box(0.035, 0.1, 0.05), poly, 0, -0.05, 0.02, 0.25));
  add(m(box(0.012, 0.03, 0.06), metal, 0, -0.02, -0.03));

  if (id === 'spring') {
    add(m(box(0.05, 0.065, 0.42), accent, 0, 0.03, -0.08));                       // body
    add(m(cyl(0.014, 0.55), metal, 0, 0.045, -0.55, Math.PI / 2));                 // long barrel
    add(m(box(0.045, 0.09, 0.22), accent, 0, 0.0, 0.22));                          // stock
    add(m(box(0.05, 0.12, 0.04), poly, 0, -0.02, 0.33));                           // butt pad
    add(m(cyl(0.008, 0.05), metal, 0.035, 0.05, 0.05, 0, 0, Math.PI / 2));         // bolt handle
    add(m(box(0.03, 0.09, 0.04), poly, 0, -0.06, -0.08));                          // magazine
    add(m(box(0.03, 0.012, 0.2), metal, 0, 0.068, -0.05));                         // rail
    // ACOG-style 4x prism: housing, objective, eyepiece. Optical axis at y = 0.105
    const axisY = 0.105;
    const housing = new THREE.Group();
    const scopeMat = new THREE.MeshStandardMaterial({ color: 0x3b3a33, roughness: 0.55, metalness: 0.35 }); // FDE-ish
    housing.add(m(cyl(0.0215, 0.12, 20), scopeMat, 0, axisY, -0.05, Math.PI / 2));   // main tube
    housing.add(m(new THREE.CylinderGeometry(0.0255, 0.0215, 0.035, 20), scopeMat, 0, axisY, -0.125, Math.PI / 2)); // objective bell
    housing.add(m(new THREE.CylinderGeometry(0.0215, 0.0235, 0.03, 20), scopeMat, 0, axisY, 0.03, Math.PI / 2));    // eyepiece
    housing.add(m(new THREE.TorusGeometry(0.0222, 0.0018, 6, 24), metal, 0, axisY, 0.0455));                         // eyepiece ring
    housing.add(m(box(0.02, 0.012, 0.03), metal, 0, axisY + 0.03, -0.05));           // top fiber
    housing.add(m(box(0.03, 0.02, 0.05), metal, 0, axisY - 0.03, -0.05));            // mount
    add(housing);
    // lens surface (filled with the scope render target at runtime)
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.0195, 32), new THREE.MeshBasicMaterial({ color: 0x0a1418 }));
    lens.position.set(0, axisY, 0.046);
    lens.name = 'scopeLens';
    g.add(lens);
    const reticle = new THREE.Mesh(new THREE.CircleGeometry(0.0195, 32), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    reticle.position.set(0, axisY, 0.0465);
    reticle.name = 'scopeReticle';
    reticle.renderOrder = 3;
    g.add(reticle);
    sight = { type: 'acog', axisY, eyeZ: 0.046 + 0.075, lens, reticle, aimZ: 0.0465, lensRadius: 0.0195 };
  } else if (id === 'pump') {
    add(m(box(0.048, 0.07, 0.3), accent, 0, 0.03, -0.04));
    add(m(cyl(0.015, 0.38), metal, 0, 0.05, -0.37, Math.PI / 2));
    add(m(cyl(0.02, 0.14, 10), poly, 0, 0.0, -0.3, Math.PI / 2));                  // pump handle
    add(m(box(0.04, 0.08, 0.2), accent, 0, 0.0, 0.2));
    add(m(box(0.03, 0.08, 0.04), poly, 0, -0.055, -0.04));
    // iron sights: rear notch (two ears) + front post. Sight line at y = 0.098
    const axisY = 0.098;
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5 });
    const dot = new THREE.MeshBasicMaterial({ color: 0xff7a1a });
    g.add(m(box(0.026, 0.01, 0.01), ironMat, 0, axisY - 0.017, 0.08));                   // rear base
    g.add(m(box(0.0065, 0.016, 0.008), ironMat, -0.0068, axisY - 0.004, 0.08));          // rear ear L
    g.add(m(box(0.0065, 0.016, 0.008), ironMat, 0.0068, axisY - 0.004, 0.08));           // rear ear R  (gap = notch)
    g.add(m(box(0.012, 0.036, 0.012), ironMat, 0, axisY - 0.03, -0.5));                  // front sight base
    g.add(m(box(0.0045, 0.022, 0.006), ironMat, 0, axisY - 0.006, -0.5));                // front post
    g.add(m(new THREE.SphereGeometry(0.0022, 8, 6), dot, 0, axisY + 0.001, -0.497));      // fibre dot
    sight = { type: 'iron', axisY, eyeZ: 0.08 + 0.24, aimZ: -0.5 };
  } else {
    add(m(box(0.05, 0.07, 0.32), accent, 0, 0.03, -0.05));
    add(m(cyl(0.015, 0.3), metal, 0, 0.05, -0.36, Math.PI / 2));
    add(m(box(0.04, 0.05, 0.12), poly, 0, 0.0, -0.28));                            // handguard
    add(m(box(0.04, 0.08, 0.16), poly, 0, 0.0, 0.19));
    add(m(box(0.03, 0.12, 0.045), poly, 0, -0.08, -0.06, 0.1));                    // long mag
    add(m(box(0.03, 0.012, 0.22), metal, 0, 0.068, -0.06));                        // rail
    // holographic sight (EOTech/Halo style): base, hood, rectangular window
    const axisY = 0.112;
    add(m(box(0.045, 0.024, 0.085), metal, 0, 0.085, -0.05));
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1a1c1f, roughness: 0.5, metalness: 0.3 });
    const W = 0.04, H = 0.03, z0 = -0.07, z1 = -0.02;
    add(m(box(0.006, H + 0.006, z1 - z0), frameMat, -W / 2 - 0.003, axisY, (z0 + z1) / 2));
    add(m(box(0.006, H + 0.006, z1 - z0), frameMat, W / 2 + 0.003, axisY, (z0 + z1) / 2));
    add(m(box(W + 0.012, 0.006, z1 - z0), frameMat, 0, axisY + H / 2 + 0.003, (z0 + z1) / 2));
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x88aacc, transparent: true, opacity: 0.12, roughness: 0.05, metalness: 0.2, depthWrite: false });
    const glass = m(new THREE.PlaneGeometry(W, H), glassMat, 0, axisY, z0 + 0.002);
    g.add(glass);
    const reticle = m(new THREE.PlaneGeometry(W * 0.9, W * 0.9), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xff2020 }), 0, axisY, z0 + 0.003);
    reticle.name = 'holoReticle';
    reticle.renderOrder = 3;
    g.add(reticle);
    sight = { type: 'holo', axisY, eyeZ: -0.02 + 0.16, reticle, aimZ: z0 + 0.003 };
  }

  g.traverse((o) => { if (o.isMesh) { o.castShadow = detail; } });
  g.userData.sight = sight;
  return g;
}
