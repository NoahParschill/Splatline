// Grenades in flight (instanced canisters: paint ones in the owner's colour, the others in the colour
// of their kind), burst flashes, smoke clouds (camera-facing puffs), the frost ring of a freeze
// grenade and the ice shell around frozen players.
import * as THREE from 'three';
import { NADE, cloudState } from '../weapon/Grenades.js';

const MAX = 12;
const PUFFS = 30;
const ZAXIS = new THREE.Vector3(0, 0, 1);

function puffTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  let s = 7;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 14; i++) {
    const a = rnd() * 6.28, r = rnd() * 26, x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r, R = 22 + rnd() * 22;
    const gr = g.createRadialGradient(x, y, 0, x, y, R);
    gr.addColorStop(0, `rgba(255,255,255,${0.35 + rnd() * 0.2})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function frostTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  let s = 3;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const gr = g.createRadialGradient(128, 128, 20, 128, 128, 128);
  gr.addColorStop(0, 'rgba(230,248,255,0.85)'); gr.addColorStop(0.7, 'rgba(200,236,255,0.55)'); gr.addColorStop(1, 'rgba(200,236,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(255,255,255,0.8)';
  for (let i = 0; i < 70; i++) {   // ice needles growing out of the centre
    const a = rnd() * 6.28, r0 = 10 + rnd() * 60, r1 = r0 + 20 + rnd() * 55;
    g.lineWidth = 0.6 + rnd() * 1.6;
    g.beginPath(); g.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0); g.lineTo(128 + Math.cos(a) * r1, 128 + Math.sin(a) * r1); g.stroke();
    const m = (r0 + r1) / 2, b = a + (rnd() - 0.5) * 1.2;
    g.beginPath(); g.moveTo(128 + Math.cos(a) * m, 128 + Math.sin(a) * m); g.lineTo(128 + Math.cos(a) * m + Math.cos(b) * 12, 128 + Math.sin(a) * m + Math.sin(b) * 12); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class GrenadeView {
  constructor(scene) {
    const g = new THREE.CylinderGeometry(0.045, 0.045, 0.14, 10);
    g.rotateZ(Math.PI / 2);
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.3, emissive: 0xffffff, emissiveIntensity: 0.15 }), MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.name = 'grenades';
    this.mesh.setColorAt(0, new THREE.Color());
    scene.add(this.mesh);
    this.flashGeo = new THREE.SphereGeometry(1, 16, 10);
    this.flashes = [];
    this.scene = scene;
    // smoke: one instanced mesh of puffs per cloud
    this.puffGeo = new THREE.PlaneGeometry(1, 1);
    this.puffTex = puffTexture();
    this.clouds = new Map();
    // freeze: frost rings on the ground and ice shells around frozen players
    this.frostGeo = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2);
    this.frostTex = frostTexture();
    this.pool = { flash: [], frost: [], smoke: [] };
    this.rings = [];
    this.shells = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.42, 1.05, 4, 12).translate(0, 0.95, 0),
      new THREE.MeshStandardMaterial({ color: 0xbfeaff, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.38, emissive: 0x4aa8d8, emissiveIntensity: 0.35, depthWrite: false }), 16);
    this.shells.count = 0;
    this.shells.frustumCulled = false;
    this.shells.renderOrder = 2;
    scene.add(this.shells);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._s = new THREE.Vector3(1, 1, 1); this._p = new THREE.Vector3(); this._c = new THREE.Color();
  }

  make(kind) {
    if (kind === 'flash') return new THREE.Mesh(this.flashGeo, new THREE.MeshBasicMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    if (kind === 'frost') return new THREE.Mesh(this.frostGeo, new THREE.MeshBasicMaterial({
      map: this.frostTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    const mat = new THREE.MeshLambertMaterial({ map: this.puffTex, color: 0xc4c8cc, transparent: true, depthWrite: false, opacity: 0 });
    const mesh = new THREE.InstancedMesh(this.puffGeo, mat, PUFFS);
    mesh.setColorAt(0, this._c);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    return mesh;
  }

  prepare() {
    return Object.entries(this.pool).map(([kind, pool]) => pool[0] ??= this.make(kind));
  }

  recycle(kind, mesh) {
    mesh.removeFromParent();
    if (this.pool[kind].length < 4) this.pool[kind].push(mesh);
    else { mesh.material.dispose(); mesh.dispose?.(); }
  }

  burst(pos, color, type = 'splat', floor = 0) {
    const big = type === 'flash';
    const col = type === 'splat' ? color : type === 'flash' ? 0xffffff : NADE[type].color;
    const m = this.pool.flash.pop() ?? this.make('flash');
    const mat = m.material;
    mat.color.set(col);
    mat.opacity = big ? 1 : 0.7;
    m.position.copy(pos);
    m.scale.setScalar(0.3);
    this.scene.add(m);
    this.flashes.push({ mesh: m, t: 0, life: big ? 0.5 : 0.35, size: big ? 7 : type === 'smoke' ? 1.6 : 4.2, peak: mat.opacity });
    if (type === 'freeze') {
      const r = this.pool.frost.pop() ?? this.make('frost');
      r.material.opacity = 1;
      r.position.set(pos.x, floor + 0.02, pos.z);
      r.scale.setScalar(0.1);
      r.renderOrder = 1;
      this.scene.add(r);
      this.rings.push({ mesh: r, t: 0 });
    }
  }

  // How deep the point is inside smoke (0..1): for the grey screen when the camera is in a cloud.
  smokeAt(p, clouds) {
    let k = 0;
    for (const c of clouds) {
      const s = cloudState(c);
      const dx = p.x - c.pos.x, dy = (p.y - c.pos.y - 1.2) * 1.6, dz = p.z - c.pos.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) / (s.r * 0.9);
      k = Math.max(k, Math.min(1, (1 - d) * 2.2) * s.k);
    }
    return Math.max(0, k);
  }

  updateClouds(clouds, camera, time) {
    const live = new Set();
    for (const c of clouds) {
      live.add(c.id);
      let v = this.clouds.get(c.id);
      if (!v) {
        const mesh = this.pool.smoke.pop() ?? this.make('smoke');
        let s = c.id * 977 + 13;
        const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
        const puffs = [];
        for (let i = 0; i < PUFFS; i++) {
          const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()), h = rnd();
          puffs.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y: 0.15 + h * 0.95, size: 0.9 + rnd() * 0.7, spin: (rnd() - 0.5) * 0.4, ph: rnd() * 6.28 });
          mesh.setColorAt(i, this._c.setScalar(0.82 + rnd() * 0.18));
        }
        mesh.instanceColor.needsUpdate = true;
        this.scene.add(mesh);
        v = { mesh, puffs };
        this.clouds.set(c.id, v);
      }
      const { r, k } = cloudState(c);
      v.mesh.material.opacity = 0.9 * k;
      const q = camera.quaternion;
      v.puffs.forEach((p, i) => {
        const wob = Math.sin(time * 0.4 + p.ph) * 0.12 * r;
        this._p.set(c.pos.x + p.x * r * 0.85 + wob, c.pos.y + p.y * r * 0.62, c.pos.z + p.z * r * 0.85 + Math.cos(time * 0.33 + p.ph) * 0.1 * r);
        this._q.setFromAxisAngle(ZAXIS, p.ph + time * p.spin);
        this._q.premultiply(q);
        this._s.setScalar(p.size * r * 0.95);
        v.mesh.setMatrixAt(i, this._m.compose(this._p, this._q, this._s));
      });
      v.mesh.instanceMatrix.needsUpdate = true;
    }
    for (const [id, v] of this.clouds) {
      if (live.has(id)) continue;
      this.recycle('smoke', v.mesh);
      this.clouds.delete(id);
    }
    this._s.set(1, 1, 1);
  }

  update(grenades, alpha, dt, time, { clouds = [], players = [], camera = null, meId = -1 } = {}) {
    let n = 0;
    for (const g of grenades) {
      if (!g.alive || n >= MAX) continue;
      this._p.lerpVectors(g.prev, g.pos, alpha);
      this._e.set(time * 9 + g.id, time * 5, 0);
      this._m.compose(this._p, this._q.setFromEuler(g.resting ? this._e.set(0, g.id, 0) : this._e), this._s);
      this.mesh.setMatrixAt(n, this._m);
      // blink faster as the fuse runs down
      const fuse = NADE[g.type]?.fuse ?? 1.65;
      const blink = Math.sin(time * (8 + (fuse - g.fuse) * 14)) > 0 ? 1.3 : 0.8;
      this.mesh.setColorAt(n, this._c.set(g.type && g.type !== 'splat' ? NADE[g.type].color : g.color).multiplyScalar(blink));
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    for (const f of this.flashes) {
      f.t += dt;
      const k = f.t / f.life;
      f.mesh.scale.setScalar(0.3 + f.size * Math.sqrt(Math.min(1, k)));
      f.mesh.material.opacity = Math.max(0, f.peak * (1 - k));
      if (k >= 1) this.recycle('flash', f.mesh);
    }
    this.flashes = this.flashes.filter((f) => f.t < f.life);
    for (const r of this.rings) {
      r.t += dt;
      const T = NADE.freeze.time;
      r.mesh.scale.setScalar(NADE.freeze.radius * Math.min(1, 0.25 + r.t * 4));
      r.mesh.material.opacity = r.t < T - 0.8 ? 1 : Math.max(0, (T - r.t) / 0.8);
      if (r.t >= T) this.recycle('frost', r.mesh);
    }
    this.rings = this.rings.filter((r) => r.t < NADE.freeze.time);
    if (camera) this.updateClouds(clouds, camera, time);
    let s = 0;
    for (const p of players) {
      if (!p || !p.alive || p.id === meId || !(p.slowUntil > time) || s >= 16) continue;
      this._p.copy(p.pos);
      this._s.setScalar(0.92 + 0.08 * Math.min(1, (p.slowUntil - time) * 3));
      this.shells.setMatrixAt(s++, this._m.compose(this._p, this._q.identity(), this._s));
    }
    this._s.set(1, 1, 1);
    this.shells.count = s;
    this.shells.instanceMatrix.needsUpdate = true;
  }

  clear() {
    for (const f of this.flashes) this.recycle('flash', f.mesh);
    for (const r of this.rings) this.recycle('frost', r.mesh);
    for (const v of this.clouds.values()) this.recycle('smoke', v.mesh);
    this.clouds.clear();
    this.flashes.length = 0; this.rings.length = 0; this.mesh.count = 0; this.shells.count = 0;
  }
}
