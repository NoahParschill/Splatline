// First-person weapon: hip / aim-down-sights placement, bob, sway, recoil, reload and switch motion,
// plus POV motion for every movement state: sprint lowering, slide roll, jump/land inertia, mantle.
// At full ADS the gun is placed so its optical axis coincides with the camera axis, which makes the
// reticle sit exactly on the screen centre = projectile launch direction.
import * as THREE from 'three';
import { buildGunModel } from './GunModels.js';
import { buildWandModel } from './WandModels.js';
import { buildBlasterModel, buildPulseModel } from './SciFiModels.js';
import { acogReticleTexture, holoReticleTexture, ScopeRenderer } from './Sights.js';
import { GUN_ORDER, oneHanded } from './Guns.js';
import { buildGunKit, mountGunKit, setKit } from '../actor/Lamps.js';
import { lerp, clamp } from '../core/math.js';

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
    // First-person markers get their own, slightly lifted materials: with the low dusk sun behind
    // the player the shared gun materials read as a black silhouette right in front of the camera.
    const lift = (m, color, emissive) => { const c = m.clone(); c.color.set(color); c.emissive.set(emissive); return c; };
    const vmMats = {
      ...mats,
      gunMetal: lift(mats.gunMetal, 0x4a515c, 0x0c1016),
      gunPolymer: lift(mats.gunPolymer, 0x2b3038, 0x0a0d12),
      hopper: lift(mats.hopper, 0x2e4560, 0x0a121c),
    };
    // markers, wands (wizard map), blasters + blade (hangar), pulse pistol (starship): see setStyle
    this.sets = { gun: {}, wand: {}, blaster: {}, pulse: {} };
    for (const [style, build] of [['gun', buildGunModel], ['wand', buildWandModel], ['blaster', buildBlasterModel], ['pulse', buildPulseModel]]) for (const id of GUN_ORDER) {
      const g = build(id, vmMats, { detail: false });
      g.visible = false;
      if (g.userData.sight?.type !== 'blade') g.userData.kit = mountGunKit(g, buildGunKit());   // light + laser (F / L)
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
      this.sets[style][id] = g;
    }
    this.guns = this.sets.gun;
    this.style = 'gun';
    this.flare = 0;
    this.current = null;
    this.bobT = 0;
    this.sway = new THREE.Vector2();
    this.kick = 0;
    this.lastShot = -1;
    this.switchAnim = 0;
    this.adsPos = new THREE.Vector3();
    this.sprintK = 0;
    this.slideK = 0;
    this.mantleK = 0;
    this.vy = 0;
    this.land = 0;
    this.lastLand = -10;
  }

  get sight() { return this.current ? this.guns[this.current].userData.sight : null; }
  get kit() { return this.current ? this.guns[this.current].userData.kit || null : null; }

  // 'gun' (paint markers) or 'wand' (the wizard map)
  setStyle(style) {
    if (!this.sets[style] || style === this.style) return;
    if (this.current) this.guns[this.current].visible = false;
    this.style = style;
    this.guns = this.sets[style];
    this.current = null;
  }

  update(actor, dt, look, time) {
    if (actor.weaponId !== this.current) {
      if (this.current) this.guns[this.current].visible = false;
      this.current = actor.weaponId;
      this.guns[this.current].visible = true;
      this.switchAnim = this.style === 'pulse' ? 0.12 : 1;   // one pistol: a mode click, no weapon swap
    }
    const g = this.guns[this.current];
    const s = g.userData.sight;
    this.root.visible = actor.alive;
    if (g.userData.kit) setKit(g.userData.kit, actor.flashOn, actor.laserOn);
    // one-handed weapons in the left hand (H / options): the whole first-person view is mirrored
    this.root.scale.x = actor.leftHand && oneHanded(actor.gun, this.style) ? -1 : 1;
    if (s.type === 'blade') { this.updateBlade(actor, dt, look, time, g); return; }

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
      this.kick = Math.min(1, this.kick + (actor.gun.recoil > 0.04 ? 1 : 0.5));
      this.flare = 1;
    }
    this.flare = Math.max(0, this.flare - dt * 7);
    const tip = g.userData.tip;
    if (tip) {   // the wand tip flares with every spell and glows softly in between; muzzles only flash
      tip.scale.setScalar(1 + this.flare * 2.6);
      tip.material.opacity = this.style === 'wand' ? 0.55 + 0.45 * this.flare : 0.95 * this.flare;
      tip.material.color.set(actor.color).lerp(new THREE.Color(0xffffff), 0.55 - 0.3 * this.flare);
    }
    this.kick = Math.max(0, this.kick - dt * 9);
    pos.z += this.kick * 0.035;

    // reload: lower and tilt; switching: raise from below
    const rl = actor.ammo.isReloading ? Math.sin(Math.min(1, actor.ammo.reloadProgress) * Math.PI) : 0;
    this.switchAnim = Math.max(0, this.switchAnim - dt * 2.4);
    pos.y -= rl * 0.09 + this.switchAnim * 0.25;

    // movement states
    const k = (rate) => 1 - Math.exp(-dt * rate);
    this.sprintK += ((actor.sprinting ? 1 : 0) - this.sprintK) * k(9);
    this.slideK += (actor.slideBlend - this.slideK) * k(12);
    this.mantleK += ((actor.mantle ? 1 : 0) - this.mantleK) * k(14);
    this.vy += (clamp(actor.vel.y, -9, 9) - this.vy) * k(12);
    if (actor.lastLandTime !== this.lastLand) { this.lastLand = actor.lastLandTime; this.land = Math.max(this.land, actor.landImpact); }
    this.land = Math.max(0, this.land - dt * 3.2);
    const landDip = Math.sin(Math.min(1, this.land) * Math.PI) * this.land;
    pos.x -= 0.07 * this.sprintK;
    pos.y -= 0.05 * this.sprintK + 0.006 * this.vy * (1 - ads) + 0.05 * landDip + 0.28 * this.mantleK;
    pos.z += 0.03 * this.sprintK;
    // sprint bob is stronger and rolls the gun
    const sb = Math.sin(this.bobT * 0.5) * this.sprintK;

    g.position.copy(pos);
    g.rotation.set(
      this.kick * 0.06 + this.sway.y * swayK - rl * 0.5 - 0.22 * this.sprintK - 0.7 * this.mantleK + 0.02 * this.vy * (1 - ads),
      this.sway.x * swayK + 0.55 * this.sprintK,
      rl * 0.6 + this.sway.x * 0.5 * swayK + 0.28 * this.sprintK + 0.06 * sb + 0.3 * this.slideK,
    );
  }

  // Energy blade: held to the right with the tip up; a swing slashes across the view; the block
  // stance (right mouse button) holds it diagonally in front.
  updateBlade(actor, dt, look, time, g) {
    const k = (rate) => 1 - Math.exp(-dt * rate);
    const sw = actor.lastShotTime > 0 ? (time - actor.lastShotTime) / 0.3 : 9;
    const swing = sw >= 0 && sw < 1 ? Math.sin(sw * Math.PI) : 0, sp = clamp(sw, 0, 1);
    const block = easeInOut(actor.ads);
    this.switchAnim = Math.max(0, this.switchAnim - dt * 2.4);
    const speed = Math.hypot(actor.vel.x, actor.vel.z);
    this.bobT += dt * speed * 1.9;
    const bob = Math.min(speed / 5, 1);
    this.sway.x = lerp(this.sway.x, -look.x * 0.6, k(10));
    this.sway.y = lerp(this.sway.y, look.y * 0.6, k(10));
    const pos = new THREE.Vector3(0.24 - 0.36 * swing * sp - 0.2 * block, -0.3 + 0.1 * block - this.switchAnim * 0.3 + Math.abs(Math.cos(this.bobT)) * 0.01 * bob, -0.42 - 0.08 * swing);
    g.position.copy(pos);
    g.rotation.set(
      0.95 - 0.9 * swing * (sp * 1.4) + this.sway.y - 0.4 * block,
      0.25 + this.sway.x + 0.6 * swing - 0.1 * block,
      -0.25 + 1.1 * swing * sp + 1.15 * block,
    );
    const blade = g.userData.blade;
    if (blade) {
      blade.material.color.set(actor.color).lerp(new THREE.Color(0xffffff), 0.15);
      blade.material.opacity = 0.5 + 0.08 * Math.sin(time * 40) + 0.3 * swing;
    }
  }

  // Angular diameter of the scope lens on screen (for the scope camera FOV).
  lensAngle(s = this.sight) {
    if (!s || s.type !== 'acog') return 0;
    const dist = Math.max(0.03, s.eyeZ - s.aimZ);
    return 2 * Math.atan(s.lensRadius / dist);
  }

  // Draw all current first-person models with the screen shader variant. The normal
  // world pass immediately clears this tiny viewport before the frame is shown.
  warmModels(renderer, scene) {
    const models = Object.values(this.guns);
    const cam = this.camera, sight = models.find(g => g.userData.sight?.type === 'acog')?.userData.sight;
    if (sight) this.scope.render(renderer, scene, cam, this.lensAngle(sight));
    const viewport = renderer.getViewport(new THREE.Vector4());
    const bg = scene.background, mask = cam.layers.mask, near = cam.near;
    const rootVisible = this.root.visible;
    const saved = models.map(g => [g, g.visible, g.position.clone(), g.rotation.clone()]);
    const culled = [];
    try {
      this.root.visible = true;
      for (const model of models) {
        model.visible = true;
        model.traverse(o => {
          if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; }
        });
        const s = model.userData.sight;
        model.position.set(0, -(s.axisY || 0), -(s.eyeZ || .4));
        model.rotation.set(0, 0, 0);
      }
      cam.layers.set(1);
      cam.near = .01;
      cam.updateProjectionMatrix();
      scene.background = null;
      if (sight) renderer.shadowMap.autoUpdate = false;
      renderer.setViewport(0, 0, 4, 4);
      renderer.render(scene, cam);
    } finally {
      renderer.setViewport(viewport);
      scene.background = bg;
      cam.layers.mask = mask;
      cam.near = near;
      cam.updateProjectionMatrix();
      for (const [g, visible, pos, rotation] of saved) {
        g.position.copy(pos);
        g.rotation.copy(rotation);
        g.visible = visible;
      }
      this.root.visible = rootVisible;
      for (const o of culled) o.frustumCulled = true;
    }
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
