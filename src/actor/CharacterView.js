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
import { GUN_ORDER, GUNS, oneHanded } from '../weapon/Guns.js';
import { buildVest, setVest, vestColor, buildGunKit, mountGunKit, setKit, buildHeadLamp, setHeadLamp } from './Lamps.js';

const ARM = ['shoulder', 'upperArm', 'foreArm', 'hand', 'fingers', 'thumb'];

const MAX_PAINT = 28;
const ACTOR_FALL_GLIDE = 4.2;     // falling slower than this with the jetpack on: still thrusting / gliding
const _q = new THREE.Quaternion();
const TUNE = { sp: 0.75, ch: 0.65, nk: 0.75 };
const clamp01 = (v) => Math.max(0, Math.min(1, v));

function flame() {
  const f = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.32, 10), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
  f.geometry.rotateX(Math.PI);          // tip down ...
  f.geometry.translate(0, -0.16, 0);    // ... base at the nozzle (scaling stretches it downward)
  return f;
}

// Twin-tank jetpack, sitting on the back of the chest bone (+z), nozzles down.
function buildJetpack() {
  const g = new THREE.Group();
  g.name = 'jetpack';
  const metal = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.75, roughness: 0.3 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2e35, metalness: 0.4, roughness: 0.5 });
  const flames = [];
  for (const x of [-0.08, 0.08]) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.32, 14), metal); t.position.set(x, 0.06, 0.2); t.castShadow = true;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), metal); cap.position.set(x, 0.22, 0.2);
    const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.055, 0.06, 12), dark); noz.position.set(x, -0.13, 0.2);
    const f = flame(); f.position.set(x, -0.16, 0.2); f.visible = false;
    g.add(t, cap, noz, f);
    flames.push(f);
  }
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.3, 0.04), dark); plate.position.set(0, 0.06, 0.15);
  g.add(plate);
  g.userData.flames = flames;
  return g;
}

// A broom along the body's forward axis (-z), bristles behind.
function buildBroom() {
  const g = new THREE.Group();
  g.name = 'broom';
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a4e26, roughness: 0.7 });
  const straw = new THREE.MeshStandardMaterial({ color: 0xd4ad55, roughness: 0.9 });
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 1.6, 8), wood);
  stick.rotation.x = Math.PI / 2; stick.position.z = -0.15; stick.castShadow = true;
  const brush = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.55, 14, 1, true), straw);
  brush.rotation.x = -Math.PI / 2; brush.position.z = 0.82; brush.castShadow = true;
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.012, 6, 12), new THREE.MeshStandardMaterial({ color: 0xc9a045, metalness: 0.8, roughness: 0.3 }));
  band.position.z = 0.56;
  const sparks = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.4, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
  sparks.geometry.translate(0, -0.2, 0); sparks.rotation.x = -Math.PI / 2; sparks.position.z = 1.08;
  sparks.visible = false;
  g.add(stick, brush, band, sparks);
  g.userData.flames = [sparks];
  return g;
}

export class CharacterView {
  constructor(actor, mats, style = 'gun', { ffa = false } = {}) {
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
      if (g.userData.sight?.type !== 'blade') g.userData.kit = mountGunKit(g, buildGunKit());   // light + laser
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
    this.style = style;
    // bones the mixer rewrites every frame (only those can be posed on top without piling up)
    this.animated = new Set(Object.values(this.character.clips).flatMap((c) => c.tracks.map((t) => t.name.split('.').slice(0, -1).join('.'))));
    this.armSwap = ARM.filter((n) => this.animated.has(`${n}.L`) && this.animated.has(`${n}.R`));
    this.handL = this.character.bones['hand.L'];
    this.handR = hand;
    // jetpack on the back (chest bone, +z is the back) or, on the wizard map, a broom to sit on
    this.jet = style === 'wand' ? buildBroom() : buildJetpack();
    this.jet.visible = false;
    if (style === 'wand') this.root.add(this.jet); else this.character.bones.chest.add(this.jet);
    // LED vest (team colour, or own colour in free for all) and the head lamp
    this.vest = buildVest(vestColor(actor, ffa));
    this.character.bones.chest.add(this.vest);
    for (const e of this.vest.userData.extras) this.character.bones[e.bone].add(e.obj);   // shoulders, hips
    this.headLamp = buildHeadLamp();
    this.character.bones.head.add(this.headLamp);
    this.current = null;
    this.spawnCount = -1;
    this._p = new THREE.Vector3();
    this._m = new THREE.Matrix4();
  }

  get splats() { return this.blobs; }
  get kit() { return this.current ? this.guns[this.current].userData.kit || null : null; }
  // world points of the lamps / laser of this character (LampRig)
  emitters() { const k = this.kit; return { flash: k?.userData.lampAt || null, laser: k?.userData.laserAt || null, head: this.headLamp.userData.at }; }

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
    const lefty = actor.leftHand && oneHanded(GUNS[actor.weaponId], this.style);
    if (actor.weaponId !== this.current || lefty !== this.lefty) {
      if (this.current) this.guns[this.current].visible = false;
      this.current = actor.weaponId;
      this.lefty = lefty;
      const g = this.guns[this.current];
      (lefty ? this.handL : this.handR).add(g);
      g.visible = true;
    }
    this._p.lerpVectors(actor.prevPos, actor.pos, alpha);
    this.root.position.copy(this._p);
    setVest(this.vest, !actor.alive ? (actor.downed ? 'blink' : 'off') : actor.shielded(time) ? 'blink' : 'on', time);
    const kit = this.kit;
    if (kit) setKit(kit, actor.alive && actor.flashOn, actor.alive && actor.laserOn);
    setHeadLamp(this.headLamp, actor.alive && actor.headOn);
    this.anim.update(actor, dt, time, actor.yaw);
    this.root.rotation.y = this.anim.bodyYaw;
    const B = this.character.bones;
    // weapon in the left hand: the arms swap their poses, mirrored left to right
    if (lefty) {
      for (const n of this.armSwap) {
        const l = B[`${n}.L`], r = B[`${n}.R`];
        _q.copy(l.quaternion);
        l.quaternion.set(r.quaternion.x, -r.quaternion.y, -r.quaternion.z, r.quaternion.w);
        r.quaternion.set(_q.x, -_q.y, -_q.z, _q.w);
      }
    }
    // crouch / slide: lower the hips and bend the legs (deeper the lower the crouch: behind low
    // cover the whole head stays under the top, see Actor.coverCrouch)
    const c = actor.alive ? Math.max(actor.crouch, actor.slideBlend * 0.9) : 0;
    if (c > 0.01) {
      // 0 = the old crouch (1.25 m), 1 = the lowest (ACTOR.crouchMin): hunched over, head down
      const deep = actor.slideBlend > 0.3 ? 0 : Math.sqrt(clamp01((1.25 - (actor.crouchH ?? 1.25)) / 0.51)) * actor.crouch;
      B.hips.position.y -= c * 0.4 + deep * 0.3;
      B.hips.position.z -= deep * 0.08;
      for (const s of ['L', 'R']) {
        B[`thigh.${s}`].rotateX(-c * 1.15 - deep * 0.55);
        B[`shin.${s}`].rotateX(c * 1.9 + deep * 0.5);
        B[`foot.${s}`].rotateX(-c * 0.75 - deep * 0.1);
      }
      B.spine.rotateX(-c * 0.25 - deep * TUNE.sp);
      B.chest.rotateX(-deep * TUNE.ch);
      if (this.animated.has('neck')) B.neck.rotateX(deep * TUNE.nk);
      // keep the weapon up instead of letting it point at the floor
      for (const s of ['L', 'R']) B[`upperArm.${s}`].rotateX(-deep * 0.75);
    }
    // Q / E lean: the upper body tilts sideways toward where the eye went
    if (actor.alive && Math.abs(actor.lean) > 0.01) {
      const yaw = this.root.rotation.y;
      const side = (actor.leanX * Math.cos(yaw) - actor.leanZ * Math.sin(yaw));   // local +x component
      const a = Math.atan2(side, 0.75) * 0.55;
      B.spine.rotateZ(-a);
      B.chest.rotateZ(-a);
      if (this.animated.has('neck')) B.neck.rotateZ(a * 0.4);
    }
    // jetpack / broom
    const jet = actor.alive && actor.powered?.('jetpack', time);
    this.jet.visible = !!jet;
    if (jet) {
      const air = !actor.onGround || actor.vel.y > 0.2;
      const thrust = air && actor.vel.y > -ACTOR_FALL_GLIDE;
      const fl = this.jet.userData.flames;
      if (fl) for (const f of fl) { f.visible = air; f.scale.set(1, (thrust ? 1 : 0.45) * (0.8 + 0.4 * Math.abs(Math.sin(time * 53 + f.id))), 1); }
      if (this.style === 'wand') {
        // sit on the broom while flying, carry it at the side on the ground
        const k = this._ride = THREE.MathUtils.damp(this._ride || 0, air ? 1 : 0, 8, dt);
        this.jet.position.set(0.22 * (1 - k), 0.62 + 0.1 * (1 - k), 0.05);
        this.jet.rotation.set(0, 0, (1 - k) * 1.35);
        if (k > 0.02) {
          for (const s of ['L', 'R']) {
            B[`thigh.${s}`].rotateX(-1.2 * k);
            B[`thigh.${s}`].rotateZ((s === 'L' ? -0.28 : 0.28) * k);
            B[`shin.${s}`].rotateX(1.45 * k);
          }
          B.hips.position.y -= 0.1 * k;
          B.spine.rotateX(-0.22 * k);
        }
      }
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
    this.jet.traverse((n) => { if (n.material) n.material.dispose(); });
    for (const k of ['hot', 'led', 'screen', 'housing']) this.vest.userData[k].dispose();
    for (const s of this.vest.userData.glows) s.material.dispose();
    this.paint.dispose();
  }
}
