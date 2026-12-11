// LED vests, weapon lights, head lamps and lasers (looks only: the sim just carries flashOn /
// headOn / laserOn per player).
//  - vest: five LEDs across the chest, front and back, plus a soft glow. Team games: the team's
//    colour for everybody in it; free for all: the player's own paint colour.
//  - weapon kit: a small light and a laser module on the side of every marker (L / F)
//  - head lamp on the mask (H)
//  - LampRig (Game): a fixed pool of spot lights (own weapon light, own head lamp and the nearest
//    few lamps of the others; a fixed count, so no shader recompiles when lamps switch), light
//    cones on dark maps, laser lines with a dot where they hit.
import * as THREE from 'three';
import { isDarkMap } from '../world/Arena.js';

export const VEST_TEAM = [0x1fd3ff, 0xff3b3b];   // ALPHA cyan, BRAVO red
export const vestColor = (actor, ffa) => (ffa ? actor.color : VEST_TEAM[actor.team] ?? actor.color);

let _glowTex = null;
function glowTexture() {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  _glowTex = new THREE.CanvasTexture(c);
  return _glowTex;
}
const hasDom = () => typeof document !== 'undefined';

// Vest for the chest bone (chest-local: -z is the front; the torso surface is at z -0.152 / +0.125).
export function buildVest(color) {
  const g = new THREE.Group();
  g.name = 'ledVest';
  const panelMat = new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.55, metalness: 0.2 });
  const led = new THREE.MeshBasicMaterial({ color, toneMapped: false });
  const trim = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(0.7), toneMapped: false });
  const glows = [];
  for (const side of [-1, 1]) {   // -1 front, +1 back
    // front: high on the chest, above the arms holding the marker; back: mid back
    const z0 = side < 0 ? -0.124 : 0.129, y = side < 0 ? 0.195 : 0.06;
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 0.05), panelMat);   // reaches into the torso: no gap
    panel.position.set(0, y, z0 - side * 0.009);
    g.add(panel);
    for (let i = 0; i < 5; i++) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.04, 0.012), led);
      l.position.set(-0.13 + i * 0.065, y, z0 + side * 0.019);
      g.add(l);
    }
    for (const dy of [-0.046, 0.046]) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.009, 0.006), trim);
      t.position.set(0, y + dy, z0 + side * 0.018);
      g.add(t);
    }
    if (hasDom()) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      s.scale.set(0.62, 0.24, 1);
      s.position.set(0, y, z0 + side * 0.05);
      g.add(s);
      glows.push(s);
    }
  }
  g.traverse((o) => { o.castShadow = false; });
  g.userData = { led, trim, glows, base: new THREE.Color(color), state: 'on' };
  return g;
}

// on: lit; off: dark (out); blink: downed or spawn-protected
export function setVest(vest, state, time) {
  const u = vest.userData;
  const k = state === 'off' ? 0.12 : state === 'blink' ? (Math.sin(time * 14) > 0 ? 1 : 0.2) : 1;
  if (u.k === k) return;
  u.k = k;
  u.led.color.copy(u.base).multiplyScalar(k);
  u.trim.color.copy(u.base).multiplyScalar(0.7 * k);
  for (const s of u.glows) s.material.opacity = 0.55 * k;
}

// Light + laser module for the side of a weapon (gun-local: -z forward).
export function buildGunKit() {
  const g = new THREE.Group();
  g.name = 'gunKit';
  const body = new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.45, metalness: 0.6 });
  const lens = new THREE.MeshBasicMaterial({ color: 0x3a3c40, toneMapped: false });
  const laserLens = new THREE.MeshBasicMaterial({ color: 0x401010, toneMapped: false });
  const torch = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.015, 0.1, 12).rotateX(Math.PI / 2), body);
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.014, 14), lens);
  face.position.z = -0.0505; face.rotation.y = Math.PI;
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.02, 0.06), body);
  box.position.set(0, -0.03, 0.01);
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.005, 8), laserLens);
  dot.position.set(0, -0.03, -0.0205); dot.rotation.y = Math.PI;
  const lampAt = new THREE.Object3D(); lampAt.position.z = -0.06;
  const laserAt = new THREE.Object3D(); laserAt.position.set(0, -0.03, -0.025);
  g.add(torch, face, box, dot, lampAt, laserAt);
  g.userData = { lens, laserLens, lampAt, laserAt };
  return g;
}

// Mounts a kit on the right side of a weapon model, towards its front.
export function mountGunKit(gun, kit) {
  const m = gun.matrix.clone(), p = gun.parent;
  if (p) p.remove(gun);
  gun.position.set(0, 0, 0); gun.quaternion.identity(); gun.scale.set(1, 1, 1); gun.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(gun);
  m.decompose(gun.position, gun.quaternion, gun.scale);
  if (p) p.add(gun);
  const len = bb.max.z - bb.min.z;
  kit.position.set(Math.min(0.06, bb.max.x + 0.012), (bb.min.y + bb.max.y) / 2 + 0.01, bb.min.z + Math.min(0.2, len * 0.3));
  gun.add(kit);
  return kit;
}

export function setKit(kit, flash, laser) {
  const u = kit.userData;
  u.lens.color.setHex(flash ? 0xfff6e0 : 0x3a3c40);
  u.laserLens.color.setHex(laser ? 0xff2a2a : 0x401010);
}

// Small lamp on the mask (head-bone local: the face is at -z).
export function buildHeadLamp() {
  const g = new THREE.Group();
  g.name = 'headLamp';
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.035, 0.03), new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.5 }));
  const lens = new THREE.MeshBasicMaterial({ color: 0x3a3c40, toneMapped: false });
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.013, 12), lens);
  face.position.z = -0.0155; face.rotation.y = Math.PI;
  const at = new THREE.Object3D(); at.position.z = -0.03;
  g.add(body, face, at);
  g.position.set(0, 0.188, -0.13);   // on the helmet, above the visor brim
  g.userData = { lens, at };
  return g;
}
export function setHeadLamp(h, on) { h.userData.lens.color.setHex(on ? 0xfff6e0 : 0x3a3c40); }

// ------------------------------------------------------------------ Game side
const BEAM_LEN = 7.5;
function beamGeometry(radius) {
  // open cone, tip at the origin, opening along -z; uv.y 0 at the tip
  const g = new THREE.CylinderGeometry(radius, 0.03, BEAM_LEN, 20, 1, true);
  g.translate(0, BEAM_LEN / 2, 0).rotateX(-Math.PI / 2);
  return g;
}
let _beamTex = null;
function beamTexture() {
  if (_beamTex || !hasDom()) return _beamTex;
  const c = document.createElement('canvas'); c.width = 4; c.height = 64;
  const g = c.getContext('2d'), r = g.createLinearGradient(0, 0, 0, 64);
  r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(0.5, 'rgba(255,255,255,0.35)'); r.addColorStop(1, 'rgba(255,255,255,1)');
  g.fillStyle = r; g.fillRect(0, 0, 4, 64);
  _beamTex = new THREE.CanvasTexture(c);
  return _beamTex;
}

export class LampRig {
  constructor(scene, { others = 3 } = {}) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'lamps';
    scene.add(this.group);
    const spot = (angle, dist, intensity) => {
      const s = new THREE.SpotLight(0xfff1dc, 0, dist, angle, 0.55, 0.8);   // flat falloff: walls close by do not burn out
      s.userData.full = intensity;
      s.castShadow = false;
      this.group.add(s, s.target);
      return s;
    };
    this.ownFlash = spot(0.36, 40, 900);
    this.ownHead = spot(0.62, 26, 260);
    for (const s of [this.ownFlash, this.ownHead]) s.userData.noViewModel = true;   // would burn out the own weapon
    this.pool = Array.from({ length: others }, () => spot(0.4, 32, 600));
    const beamMat = (op) => new THREE.MeshBasicMaterial({ color: 0xfff1d8, alphaMap: beamTexture(), transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    this.beamGeo = { flash: beamGeometry(1.1), head: beamGeometry(1.5) };
    this.beamMat = { flash: beamMat(0.09), head: beamMat(0.05) };
    this.beams = [];      // reusable cone meshes
    this.lasers = [];     // reusable { line, dot }
    this.laserMat = new THREE.LineBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.85, toneMapped: false });
    this.dotMat = hasDom() ? new THREE.SpriteMaterial({ map: glowTexture(), color: 0xff3030, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }) : null;
    this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._d = new THREE.Vector3(); this._e = new THREE.Vector3();
  }

  beam(i, kind) {
    let b = this.beams[i];
    if (!b) { b = new THREE.Mesh(this.beamGeo.flash, this.beamMat.flash); b.frustumCulled = false; this.group.add(b); this.beams[i] = b; }
    b.geometry = this.beamGeo[kind]; b.material = this.beamMat[kind];
    b.visible = true;
    return b;
  }

  laser(i) {
    let l = this.lasers[i];
    if (!l) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const line = new THREE.Line(g, this.laserMat); line.frustumCulled = false;
      const dot = this.dotMat ? new THREE.Sprite(this.dotMat) : new THREE.Object3D();
      dot.scale.setScalar(0.09);
      this.group.add(line, dot);
      l = this.lasers[i] = { line, dot };
    }
    l.line.visible = true; l.dot.visible = true;
    return l;
  }

  static aim(s, from, dir) {
    s.position.copy(from);
    s.target.position.copy(from).addScaledVector(dir, 10);
    s.target.updateMatrixWorld();
  }

  // emitters: [{ actor, me, flash: Object3D|null, head: Object3D|null, laser: Object3D|null }]
  update({ map, occ, camera, emitters }) {
    const dark = isDarkMap(map);
    for (const b of this.beams) b.visible = false;
    for (const l of this.lasers) { l.line.visible = false; l.dot.visible = false; }
    this.ownFlash.intensity = 0; this.ownHead.intensity = 0;
    for (const s of this.pool) s.intensity = 0;
    const cam = camera.getWorldPosition(this._e);
    const others = [];
    let nb = 0, nl = 0;
    for (const em of emitters) {
      const a = em.actor;
      const dir = a.forward(this._d.clone());
      if (em.me) {
        if (a.flashOn && em.flash) LampRig.aim(this.ownFlash, em.flash.getWorldPosition(this._a), dir), (this.ownFlash.intensity = this.ownFlash.userData.full);
        if (a.headOn) LampRig.aim(this.ownHead, this._a.copy(cam).addScaledVector(dir, 0.1).add(new THREE.Vector3(0, 0.08, 0)), dir), (this.ownHead.intensity = this.ownHead.userData.full);
      } else {
        for (const kind of ['flash', 'head']) {
          if (!(kind === 'flash' ? a.flashOn : a.headOn) || !em[kind]) continue;
          const p = em[kind].getWorldPosition(new THREE.Vector3());
          others.push({ p, dir: dir.clone(), d: p.distanceToSquared(cam), kind });
          if (dark) {
            const b = this.beam(nb++, kind);
            b.position.copy(p);
            b.lookAt(this._b.copy(p).sub(dir));   // lookAt points +z at the target: the cone opens along -z
          }
        }
      }
      if (a.laserOn && em.laser) {
        const from = em.laser.getWorldPosition(new THREE.Vector3());
        const eye = a.eye(new THREE.Vector3());
        const far = this._b.copy(eye).addScaledVector(dir, 80);
        const hit = occ.raycast(eye, far);
        const end = hit ? hit.point : far;
        const l = this.laser(nl++);
        const arr = l.line.geometry.attributes.position.array;
        arr[0] = from.x; arr[1] = from.y; arr[2] = from.z; arr[3] = end.x; arr[4] = end.y; arr[5] = end.z;
        l.line.geometry.attributes.position.needsUpdate = true;
        l.dot.position.copy(end);
        l.dot.visible = !!hit;
      }
    }
    // the nearest lamps of the others light the scene for real
    others.sort((x, y) => x.d - y.d);
    this.pool.forEach((s, i) => {
      const o = others[i];
      if (!o) return;
      LampRig.aim(s, o.p, o.dir);
      s.angle = o.kind === 'head' ? 0.6 : 0.4;
      s.intensity = s.userData.full * (o.kind === 'head' ? 0.5 : 1);
    });
  }

  dispose() { this.scene.remove(this.group); }
}
