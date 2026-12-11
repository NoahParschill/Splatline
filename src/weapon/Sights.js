// Reticle textures and the 4x scope picture-in-picture renderer.
import * as THREE from 'three';

function tex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ACOG-style: red/amber chevron at the aim point, bullet-drop marks below, dark eye-box vignette.
export function acogReticleTexture() {
  return tex(512, (g, s) => {
    const c = s / 2;
    // vignette (limited eye-box)
    const grd = g.createRadialGradient(c, c, s * 0.36, c, c, s * 0.5);
    grd.addColorStop(0, 'rgba(0,0,0,0)');
    grd.addColorStop(0.7, 'rgba(0,0,0,0.65)');
    grd.addColorStop(1, 'rgba(0,0,0,1)');
    g.fillStyle = grd; g.fillRect(0, 0, s, s);
    // fine black crosshair stadia
    g.strokeStyle = 'rgba(10,10,10,0.95)'; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(c, c + 18); g.lineTo(c, s * 0.86); g.stroke();
    g.beginPath(); g.moveTo(s * 0.14, c); g.lineTo(c - 40, c); g.moveTo(c + 40, c); g.lineTo(s * 0.86, c); g.stroke();
    // BDC holdover marks for 40 / 55 / 70 m (spring sniper: 118 m/s -> 0.81 / 1.11 / 1.41 deg drop;
    // the lens shows ~7.3 deg -> ~70 px per degree on this 512 px texture)
    g.lineWidth = 3;
    [[57, 28], [78, 22], [99, 16]].forEach(([dy, w]) => { g.beginPath(); g.moveTo(c - w / 2, c + dy); g.lineTo(c + w / 2, c + dy); g.stroke(); });
    // illuminated chevron: tip = aim point at the exact centre
    g.shadowColor = 'rgba(255,60,30,0.9)'; g.shadowBlur = 8;
    g.strokeStyle = '#ff3b1f'; g.lineWidth = 4; g.lineJoin = 'miter';
    g.beginPath(); g.moveTo(c - 15, c + 17); g.lineTo(c, c); g.lineTo(c + 15, c + 17); g.stroke();
  });
}

// Holographic: 65 MOA ring + 1 MOA dot.
export function holoReticleTexture() {
  return tex(256, (g, s) => {
    const c = s / 2;
    g.clearRect(0, 0, s, s);
    g.shadowColor = 'rgba(255,40,40,1)'; g.shadowBlur = 6;
    g.strokeStyle = '#ff3030'; g.lineWidth = 5;
    g.beginPath(); g.arc(c, c, s * 0.3, 0, Math.PI * 2); g.stroke();
    // tick marks at 12/3/6/9
    g.lineWidth = 5;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      g.beginPath();
      g.moveTo(c + Math.cos(a) * s * 0.3, c + Math.sin(a) * s * 0.3);
      g.lineTo(c + Math.cos(a) * s * 0.35, c + Math.sin(a) * s * 0.35);
      g.stroke();
    }
    g.fillStyle = '#ff3a3a';
    g.beginPath(); g.arc(c, c, 6, 0, Math.PI * 2); g.fill();
  });
}

// Renders the magnified view into a texture that is shown on the scope lens.
export class ScopeRenderer {
  constructor(size = 512) {
    this.rt = new THREE.WebGLRenderTarget(size, size, { samples: 2 });
    this.rt.texture.colorSpace = THREE.SRGBColorSpace;
    this.cam = new THREE.PerspectiveCamera(10, 1, 0.1, 400);
    this.cam.layers.set(0); // world only; the view model lives on layer 1
    this.magnification = 4;
    this.active = false;
  }

  setSize(size) { this.rt.setSize(size, size); }

  // lensAngle: angular diameter (rad) the lens occupies in the main view.
  render(renderer, scene, mainCam, lensAngle) {
    this.cam.position.copy(mainCam.getWorldPosition(_p));
    this.cam.quaternion.copy(mainCam.getWorldQuaternion(_q));
    this.cam.fov = THREE.MathUtils.radToDeg(lensAngle / this.magnification);
    this.cam.updateProjectionMatrix();
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.rt);
    renderer.render(scene, this.cam);
    renderer.setRenderTarget(prev);
  }
}
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
