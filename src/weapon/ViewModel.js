// First-person weapon: hip / aim-down-sights placement, bob, sway, recoil, reload and switch motion.
// At full ADS the gun is placed so its optical axis coincides with the camera axis, which makes the
// reticle sit exactly on the screen centre = projectile launch direction.
import * as THREE from 'three';
import { buildGunModel } from './GunModels.js';
import { acogReticleTexture, holoReticleTexture, ScopeRenderer } from './Sights.js';
import { GUNS, GUN_ORDER } from './Guns.js';
import { lerp } from '../core/math.js';

const HIP = new THREE.Vector3(0.2, -0.21, -0.44);

export class ViewModel {
  constructor(camera, mats) {
    this.camera = camera;
    this.root = new THREE.Group();
    this.root.name = 'viewModel';
    camera.add(this.root);
    this.guns = {};
    this.scope = new ScopeRenderer(512);
    const acogTex = acogReticleTexture();
    const holoTex = holoReticleTexture();
    for (const id of GUN_ORDER) {
      const g = buildGunModel(id, mats, { detail: false });
      g.visible = false;
      g.traverse((o) => { o.layers.set(1); o.castShadow = false; });
      const s = g.userData.sight;
      if (s.type === 'acog') {
        s.lens.material = new THREE.MeshBasicMaterial({ map: this.scope.rt.texture, toneMapped: false });
        s.reticle.material.map = acogTex;
        s.reticle.material.needsUpdate = true;
      } else if (s.type === 'holo') {
        s.reticle.material.map = holoTex;
        s.reticle.material.needsUpdate = true;
      }
      this.root.add(g);
      this.guns[id] = g;
    }
    this.current = null;
    this.bobT = 0;
    this.sway = new THREE.Vector2();
    this.kick = 0;
    this.lastShot = -1;
    this.switchAnim = 0;
    this.adsPos = new THREE.Vector3();
  }

  get sight() { return this.current ? this.guns[this.current].userData.sight : null; }

  update(actor, dt, look, time) {
    if (actor.weaponId !== this.current) {
      if (this.current) this.guns[this.current].visible = false;
      this.current = actor.weaponId;
      this.guns[this.current].visible = true;
      this.switchAnim = 1;
    }
    const g = this.guns[this.current];
    const s = g.userData.sight;
    this.root.visible = actor.alive;

    // ADS target: optical axis on camera axis, eye at the sight's eye relief
    this.adsPos.set(0, -s.axisY, -s.eyeZ);
    const ads = easeInOut(actor.ads);
    const pos = new THREE.Vector3().lerpVectors(HIP, this.adsPos, ads);

    // bob + sway (reduced while aiming so the sight picture stays stable)
    const speed = Math.hypot(actor.vel.x, actor.vel.z);
    this.bobT += dt * speed * 1.9;
    const bobAmt = Math.min(speed / 5, 1) * (1 - 0.85 * ads);
    pos.x += Math.sin(this.bobT) * 0.012 * bobAmt;
    pos.y += Math.abs(Math.cos(this.bobT)) * 0.012 * bobAmt;
    this.sway.x = lerp(this.sway.x, -look.x * 0.6, 1 - Math.exp(-dt * 10));
    this.sway.y = lerp(this.sway.y, look.y * 0.6, 1 - Math.exp(-dt * 10));
    const swayK = 1 - 0.8 * ads;

    // recoil kick
    if (actor.lastShotTime !== this.lastShot && actor.lastShotTime > time - 0.1) {
      this.lastShot = actor.lastShotTime;
      this.kick = Math.min(1, this.kick + (GUNS[this.current].recoil > 0.04 ? 1 : 0.5));
    }
    this.kick = Math.max(0, this.kick - dt * 9);
    pos.z += this.kick * 0.035;

    // reload: lower and tilt; switching: raise from below
    const rl = actor.ammo.isReloading ? Math.sin(Math.min(1, actor.ammo.reloadProgress) * Math.PI) : 0;
    this.switchAnim = Math.max(0, this.switchAnim - dt * 2.4);
    pos.y -= rl * 0.09 + this.switchAnim * 0.25;

    g.position.copy(pos);
    g.rotation.set(
      this.kick * 0.06 + this.sway.y * swayK - rl * 0.5,
      this.sway.x * swayK,
      rl * 0.6 + this.sway.x * 0.5 * swayK,
    );
  }

  // Angular diameter of the scope lens on screen (for the scope camera FOV).
  lensAngle() {
    const s = this.sight;
    if (!s || s.type !== 'acog') return 0;
    const dist = Math.max(0.03, s.eyeZ - s.aimZ);
    return 2 * Math.atan(s.lensRadius / dist);
  }

  // World position of the reticle centre (for alignment tests).
  reticleWorld(out = new THREE.Vector3()) {
    const s = this.sight;
    const g = this.guns[this.current];
    g.updateWorldMatrix(true, false);
    return out.set(0, s.axisY, s.aimZ).applyMatrix4(g.matrixWorld);
  }
}

function easeInOut(t) { return t * t * (3 - 2 * t); }
