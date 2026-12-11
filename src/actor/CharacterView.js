// Render-side character: skinned mesh + held marker + animation controller, interpolated from the sim.
// Paint that hits the character sticks to the animated rig (one instanced mesh per character) and
// is cleared on respawn. A translucent bubble shows the 5 s spawn protection.
import * as THREE from 'three';
import { buildCharacter } from './SkeletonBuilder.js';
import { AnimationController } from './AnimationController.js';
import { buildGunModel } from '../weapon/GunModels.js';
import { buildWandModel } from '../weapon/WandModels.js';
import { buildBlasterModel, buildPulseModel } from '../weapon/SciFiModels.js';
const BUILDERS = { wand: buildWandModel, blaster: buildBlasterModel, pulse: buildPulseModel };
import { GUN_ORDER } from '../weapon/Guns.js';

const MAX_PAINT = 28;

export class CharacterView {
  constructor(actor, mats, style = 'gun') {
    this.character = buildCharacter({ team: actor.team, color: actor.color });
    this.root = new THREE.Group();
    this.root.name = `characterView_${actor.id}`;
    this.root.add(this.character.mesh);
    this.anim = new AnimationController(this.character);
    // attach markers to the right hand, oriented along the body's forward axis at rest pose
    const hand = this.character.bones['hand.R'];
    this.character.mesh.updateMatrixWorld(true);
    const handQ = hand.getWorldQuaternion(new THREE.Quaternion());
    this.guns = {};
    for (const id of GUN_ORDER) {
      const g = (BUILDERS[style] || buildGunModel)(id, mats, { detail: true });
      if (g.userData.tip && style === 'wand') g.userData.tip.material.color.set(actor.color).lerp(new THREE.Color(0xffffff), 0.4);
      if (g.userData.blade) g.userData.blade.material.color.set(actor.color).lerp(new THREE.Color(0xffffff), 0.15);
      g.quaternion.copy(handQ.clone().invert());
      g.position.set(0, -0.05, 0.02);
      g.visible = false;
      hand.add(g);
      this.guns[id] = g;
    }
    // stuck paint
    this.paint = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 6), new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0 }), MAX_PAINT);
    this.paint.count = 0;
    this.paint.frustumCulled = false;
    this.paint.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.paint.setColorAt(0, new THREE.Color());
    this.paint.name = `characterPaint_${actor.id}`;
    this.blobs = [];   // { bone, local: Matrix4 }
    // spawn shield bubble
    this.shield = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), new THREE.MeshBasicMaterial({ color: actor.color, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.shield.scale.set(0.62, 1.05, 0.62);
    this.shield.position.y = 0.95;
    this.shield.visible = false;
    this.root.add(this.shield);
    this.current = null;
    this.spawnCount = -1;
    this._p = new THREE.Vector3();
    this._m = new THREE.Matrix4();
  }

  get splats() { return this.blobs; }

  // Stick a flattened blob of paint to the closest bone.
  addPaint(point, color, rng, scale = 1) {
    let best = null, bd = Infinity;
    const wp = new THREE.Vector3();
    this.root.updateMatrixWorld(true);
    for (const b of Object.values(this.character.bones)) {
      b.getWorldPosition(wp);
      const d = wp.distanceToSquared(point);
      if (d < bd) { bd = d; best = b; }
    }
    if (!best) return;
    if (this.blobs.length >= MAX_PAINT) this.blobs.shift();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.next() * 3, rng.next() * 3, rng.next() * 3));
    const s = (0.06 + rng.next() * 0.05) * scale;
    const world = new THREE.Matrix4().compose(point, q, new THREE.Vector3(s * 1.3, s * 0.55, s * 1.3));
    const local = best.matrixWorld.clone().invert().multiply(world);
    this.blobs.push({ bone: best, local, color: new THREE.Color(color) });
  }

  clearSplats() { this.blobs.length = 0; this.paint.count = 0; }

  update(actor, alpha, dt, time) {
    if (actor.weaponId !== this.current) {
      if (this.current) this.guns[this.current].visible = false;
      this.current = actor.weaponId;
      this.guns[this.current].visible = true;
    }
    this._p.lerpVectors(actor.prevPos, actor.pos, alpha);
    this.root.position.copy(this._p);
    this.anim.update(actor, dt, time, actor.yaw);
    this.root.rotation.y = this.anim.bodyYaw;
    const B = this.character.bones;
    // crouch / slide: lower the hips and bend the legs
    const c = actor.alive ? Math.max(actor.crouch, actor.slideBlend * 0.9) : 0;
    if (c > 0.01) {
      B.hips.position.y -= c * 0.4;
      for (const s of ['L', 'R']) {
        B[`thigh.${s}`].rotateX(-c * 1.15);
        B[`shin.${s}`].rotateX(c * 1.9);
        B[`foot.${s}`].rotateX(-c * 0.75);
      }
      B.spine.rotateX(-c * 0.25);
    }
    if (actor.alive && actor.slideBlend > 0.05) {
      // slide: lean back, one leg forward
      const k = actor.slideBlend;
      B.spine.rotateX(0.5 * k);
      B['thigh.L'].rotateX(1.0 * k);
      B['shin.L'].rotateX(-1.2 * k);
    }
    if (actor.alive && actor.mantle) {
      // full-body vault / climb pose: hands reach to the ledge, knees tuck, torso leans in
      const m = actor.mantle;
      const k = Math.sin(Math.min(1, m.t / m.dur) * Math.PI);
      for (const s of ['L', 'R']) {
        B[`upperArm.${s}`].rotateX(-1.6 * k);   // (only bones that the mixer rewrites every frame are posed here)
        B[`thigh.${s}`].rotateX((s === 'L' ? 1.3 : 0.6) * k);
        B[`shin.${s}`].rotateX(-1.5 * k);
      }
      B.spine.rotateX(-0.45 * k);
      B.hips.position.y += 0.08 * k;
    }
    this.shield.visible = actor.shielded(time);
    if (this.shield.visible) this.shield.material.opacity = 0.1 + 0.06 * Math.sin(time * 6);

    // stuck paint follows the bones
    if (actor.alive && actor.splats.length === 0 && this.blobs.length && this._wasDead) this.clearSplats();
    this._wasDead = !actor.alive;
    if (this.blobs.length) {
      this.root.updateMatrixWorld(true);
      for (let i = 0; i < this.blobs.length; i++) {
        const b = this.blobs[i];
        this._m.multiplyMatrices(b.bone.matrixWorld, b.local);
        this.paint.setMatrixAt(i, this._m);
        this.paint.setColorAt(i, b.color);
      }
      this.paint.count = this.blobs.length;
      this.paint.instanceMatrix.needsUpdate = true;
      if (this.paint.instanceColor) this.paint.instanceColor.needsUpdate = true;
    } else this.paint.count = 0;
  }

  dispose(scene) {
    scene.remove(this.root);
    scene.remove(this.paint);
    // free the GPU buffers of everything this view built (a new match builds new views)
    const geos = new Set();
    for (const o of [this.root, this.paint]) o.traverse((n) => { if (n.geometry && !n.geometry.userData.shared) geos.add(n.geometry); });
    for (const g of geos) g.dispose();
    this.root.traverse((n) => { if (n.name === 'wandTip' || n.name === 'bladeGlow') n.material.dispose(); });
    this.character.mesh.material.dispose();
    this.character.mesh.skeleton?.dispose();     // the bone texture
    this.paint.material.dispose();
    this.shield.material.dispose();
    this.paint.dispose();
  }
}
