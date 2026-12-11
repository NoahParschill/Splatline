// Simulation-side player/bot: movement (run, sprint, crouch, slide, jump, mantle), collision,
// weapons, grenades, spawn protection and hit volumes. No rendering here.
import * as THREE from 'three';
import { Ammo } from '../weapon/Ammo.js';
import { GUNS, GUN_ORDER, KITS, ADS_SPREAD_MUL, CROUCH_SPREAD_MUL } from '../weapon/Guns.js';
import { ActorStates, STATE } from './States.js';
import { NADES } from '../weapon/Grenades.js';
import { clamp, DEG, dirFromYawPitch, segmentAABB } from '../core/math.js';

export const ACTOR = {
  radius: 0.36,
  height: 1.8,
  crouchHeight: 1.25,
  slideHeight: 1.1,
  eyeStand: 1.62,
  eyeCrouch: 1.12,
  eyeSlide: 0.92,
  runSpeed: 5.2,
  sprintSpeed: 7.6,
  crouchSpeed: 2.3,
  adsSpeedMul: 0.6,
  accel: 38,
  airAccel: 9,
  jumpVel: 4.6,
  gravity: 14,
  coyoteTime: 0.12,      // jump still allowed this long after walking off an edge
  jumpBuffer: 0.15,      // a jump pressed this long before landing still happens
  slideSpeed: 9.2,
  slideTime: 0.8,
  slideDecel: 5.5,
  slideCooldown: 0.6,
  slideBuffer: 0.18,     // s a slide request stays valid
  slideSpreadMul: 0.5,   // movement spread while sliding (slide-shooting is a stable platform)
  mantleMin: 0.5,        // ledge height range (above the feet) that can be vaulted / climbed
  mantleMax: 1.7,
  mantleReach: 0.6,
  climbTime: 0.55,
  vaultTime: 0.62,
  shieldTime: 5,         // spawn protection
  grenades: 2,           // of every kind (splat, smoke, flash, freeze)
  frozenSpeedMul: 0.35,  // hit by a freeze grenade: move speed and ...
  frozenJumpMul: 0.6,    // ... jump strength
  grenadeCooldown: 1.0,
  throwSpeed: 13,
  throwUp: 2.5,
};

const smoothstep = (t) => t * t * (3 - 2 * t);

// Turns the unit vector `dir` by the angle r (rad) toward the side given by `ang` (around dir).
const _UP = new THREE.Vector3(0, 1, 0), _right = new THREE.Vector3(), _realUp = new THREE.Vector3();
function tilt(dir, ang, r) {
  _right.crossVectors(dir, _UP).normalize();
  _realUp.crossVectors(_right, dir).normalize();
  return dir.addScaledVector(_right, Math.cos(ang) * Math.tan(r)).addScaledVector(_realUp, Math.sin(ang) * Math.tan(r)).normalize();
}

export class Actor {
  constructor({ id, team, name, color, rng, kit = null }) {
    this.id = id;
    this.team = team;
    this.name = name;
    this.color = color;
    this.rng = rng;
    this.pos = new THREE.Vector3();
    this.prevPos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.prevYaw = 0;
    this.crouch = 0;       // 0..1 blend
    this.wantCrouch = false;
    this.slideBlend = 0;   // 0..1 (lowers eye/body during a slide)
    this.slide = null;     // { t, dir: {x,z} }
    this.slideCd = 0;
    this.sprinting = false;
    this.ads = 0;          // 0..1 aim-down-sights blend
    this.wantAds = false;
    this.onGround = true;
    this.coyote = 0;
    this.jumpBuf = 0;
    this.mantle = null;    // { kind: 'climb'|'vault', t, dur, from, to, top }
    this.mantleProbe = null;
    this.landImpact = 0;   // 0..1, set on landing (render: camera kick)
    this.lastLandTime = -10;
    this.lastJumpTime = -10;
    this.alive = true;
    this.setKit(kit);
    this.weaponId = 'auto';
    this.switchTimer = 0;
    this.states = new ActorStates();
    this.recoil = 0;       // visual pitch kick
    this.lastShotTime = -10;
    this.lastHitTime = -10;
    this.shieldUntil = -1;
    this.nades = Object.fromEntries(NADES.map((k) => [k, ACTOR.grenades]));
    this.nadeType = 'splat';
    this.grenadeCd = 0;
    this.throwRequest = null;
    this.blindUntil = -1; this.blindDur = 1; this.blindK = 0;   // flash grenade
    this.slowUntil = -1;                                         // freeze grenade
    this.lastSpawn = -1;
    this.time = 0;
    this.splats = [];      // paint on this character: { local: Vector3, color, zone }
    this.stats = { shots: 0, hits: 0, eliminations: 0, deaths: 0, mantles: 0, slides: 0, grenades: 0 };
    this._v = new THREE.Vector3();
  }

  // The map's weapon kit decides which gun sits in each slot (see Guns.KITS).
  setKit(name) {
    this.kitName = name || null;
    this.kit = KITS[name] || {};
    this.weapons = Object.fromEntries(GUN_ORDER.map((g) => [g, new Ammo(this.kit[g] || g)]));
  }
  gunFor(id) { return GUNS[this.kit[id] || id]; }
  get gun() { return this.gunFor(this.weaponId); }
  // energy blade held up (right mouse button), not in the middle of a swing
  get blocking() { const g = this.gun; return this.alive && !!g.melee && this.ads > 0.5 && this.ammo.cooldown < g.interval - 0.3; }
  // grenades left of the selected kind
  get grenades() { return this.nades[this.nadeType]; }
  set grenades(v) { this.nades[this.nadeType] = v; }
  get frozen() { return this.time < this.slowUntil; }
  get ammo() { return this.weapons[this.weaponId]; }
  get eyeHeight() {
    const e = ACTOR.eyeStand + (ACTOR.eyeCrouch - ACTOR.eyeStand) * this.crouch;
    return e + (Math.min(e, ACTOR.eyeSlide) - e) * this.slideBlend;
  }
  get bodyHeight() {
    const h = ACTOR.height + (ACTOR.crouchHeight - ACTOR.height) * this.crouch;
    return h + (Math.min(h, ACTOR.slideHeight) - h) * this.slideBlend;
  }
  shielded(time = this.time) { return this.alive && time < this.shieldUntil; }

  eye(out = new THREE.Vector3()) { return out.set(this.pos.x, this.pos.y + this.eyeHeight, this.pos.z); }
  forward(out = new THREE.Vector3()) { return dirFromYawPitch(this.yaw, this.pitch, out); }

  spawn(sp, time = 0) {
    this.pos.copy(sp.pos); this.prevPos.copy(sp.pos);
    this.vel.set(0, 0, 0);
    this.yaw = sp.yaw; this.prevYaw = sp.yaw; this.pitch = 0;
    this.alive = true;
    this.crouch = 0; this.ads = 0; this.wantAds = false; this.wantCrouch = false;
    this.slide = null; this.slideBlend = 0; this.slideCd = 0; this.slideBuf = 0; this.sprinting = false;
    this.mantle = null; this.onGround = true; this.coyote = 0; this.jumpBuf = 0;
    // the marker used at the moment of elimination is kept (weaponId is not reset); magazines refill
    for (const a of Object.values(this.weapons)) a.reset();
    this.switchTimer = 0;
    for (const k of NADES) this.nades[k] = ACTOR.grenades;
    this.grenadeCd = 0; this.throwRequest = null; this.blindUntil = -1; this.slowUntil = -1;
    this.shieldUntil = time + ACTOR.shieldTime;
    this.lastSpawn = sp.index ?? -1;
    this.states.state = STATE.IDLE;
    this.splats.length = 0;
    this.time = time;
  }

  hitVolumes() {
    const h = this.bodyHeight;
    return {
      head: { c: new THREE.Vector3(this.pos.x, this.pos.y + h - 0.14, this.pos.z), r: 0.14 },
      body: { x: this.pos.x, z: this.pos.z, y0: this.pos.y + 0.25, y1: this.pos.y + h - 0.42, r: 0.27 },
    };
  }

  selectWeapon(id) {
    if (!GUNS[id] || id === this.weaponId || !this.alive) return false;
    this.ammo.cancelReload();
    this.weaponId = id;
    this.switchTimer = this.kitName === 'pulse' ? 0.2 : 0.45;   // the pulse pistol only changes its mode
    if (this.states.state === STATE.RELOAD) this.states.set(this.states.locomotion);
    return true;
  }

  reload() {
    if (!this.alive) return false;
    if (this.ammo.startReload()) { this.states.set(STATE.RELOAD); return true; }
    return false;
  }

  // Current cone half-angle in radians.
  spreadRad() {
    const g = this.gun;
    const horiz = Math.hypot(this.vel.x, this.vel.z) / ACTOR.runSpeed;
    const slideK = 1 - (1 - ACTOR.slideSpreadMul) * this.slideBlend;
    let deg = g.spread + g.moveSpread * clamp(horiz, 0, 1.3) * slideK + this.ammo.bloom;
    if (!this.onGround) deg += 3;
    deg *= 1 - (1 - ADS_SPREAD_MUL) * this.ads;
    deg *= 1 - (1 - CROUCH_SPREAD_MUL) * Math.max(this.crouch, this.slideBlend);
    return deg * DEG;
  }

  // Is there a ledge in front that can be vaulted or climbed? Returns a mantle plan or null.
  // `dirYaw`: direction to probe (movement direction when moving, otherwise the view direction).
  probeMantle(occ, dirYaw = this.yaw) {
    if (!this.alive || this.mantle) return null;
    const R = ACTOR.radius;
    const fx = -Math.sin(dirYaw), fz = -Math.cos(dirYaw);
    const y = this.pos.y + 0.35;
    const p0 = new THREE.Vector3(this.pos.x, y, this.pos.z);
    const p1 = new THREE.Vector3(this.pos.x + fx * (R + ACTOR.mantleReach), y, this.pos.z + fz * (R + ACTOR.mantleReach));
    let best = null;
    for (const b of occ.boxes) {
      if (b.kind === 'net' || b.kind === 'can') continue;
      const rise = b.max.y - this.pos.y;
      if (rise < ACTOR.mantleMin || rise > ACTOR.mantleMax) continue;
      const t = segmentAABB(p0, p1, b.min, b.max);
      if (t < 0) continue;
      if (!best || t < best.t) best = { t, box: b };
    }
    if (!best) return null;
    const b = best.box, top = b.max.y;
    const ex = p0.x + (p1.x - p0.x) * best.t, ez = p0.z + (p1.z - p0.z) * best.t;
    // distance the forward ray travels inside the box (slab exit)
    let inside = Infinity;
    if (Math.abs(fx) > 1e-6) inside = Math.min(inside, ((fx > 0 ? b.max.x : b.min.x) - ex) / fx);
    if (Math.abs(fz) > 1e-6) inside = Math.min(inside, ((fz > 0 ? b.max.z : b.min.z) - ez) / fz);
    if (inside > 2 * R + 0.1) {
      // deep enough to stand on: climb on top
      const tx = ex + fx * (R + 0.08), tz = ez + fz * (R + 0.08);
      if (!occ.clearAt(tx, top, tz, R * 0.9, ACTOR.height)) return null;
      return { kind: 'climb', box: b, top, to: new THREE.Vector3(tx, top, tz) };
    }
    // thin cover: vault over it
    const tx = ex + fx * (inside + R + 0.18), tz = ez + fz * (inside + R + 0.18);
    const ty = occ.supportHeight(tx, tz, R * 0.6, top);
    if (!occ.clearAt(tx, ty, tz, R, ACTOR.height)) return null;
    return { kind: 'vault', box: b, top, to: new THREE.Vector3(tx, ty, tz) };
  }

  // Command: { moveX, moveY, yaw, pitch, fire, aim, crouch, sprint, slide, jump, reload, grenade, nadeType, weaponSlot, nextWeapon }
  // Returns fire request { origin, dir } or null. Actual projectile is spawned by the Sim.
  // A grenade throw is left in this.throwRequest for the Sim.
  tick(cmd, dt, occ, time) {
    this.prevPos.copy(this.pos);
    this.prevYaw = this.yaw;
    this.time = time;
    this.throwRequest = null;
    if (!this.alive) { this.vel.set(0, 0, 0); return null; }

    this.yaw = cmd.yaw;
    this.pitch = clamp(cmd.pitch, -1.45, 1.45);
    const prevWantCrouch = this.wantCrouch;
    this.wantCrouch = !!cmd.crouch;

    let mx = cmd.moveX || 0, mz = cmd.moveY || 0;
    const ml = Math.hypot(mx, mz);
    if (ml > 1) { mx /= ml; mz /= ml; }
    const horizSpeed = Math.hypot(this.vel.x, this.vel.z);

    // --- sprint (forward only, not while aiming/crouching/sliding/firing)
    this.sprinting = !!cmd.sprint && mz > 0.3 && this.crouch < 0.5 && !this.slide && !this.mantle && !cmd.fire && !cmd.aim && !this.frozen;
    this.wantAds = !!cmd.aim && this.switchTimer <= 0 && !this.sprinting && !this.mantle && !this.slide;

    // --- slide: crouch pressed (or slide tapped) while running/sprinting on the ground. The request is
    // buffered briefly, so pressing it a moment early (e.g. just before landing) still slides.
    this.slideCd = Math.max(0, this.slideCd - dt);
    if ((this.wantCrouch && !prevWantCrouch) || !!cmd.slide) this.slideBuf = ACTOR.slideBuffer;
    else this.slideBuf = Math.max(0, (this.slideBuf || 0) - dt);
    if (this.slideBuf > 0 && !this.slide && !this.mantle && this.onGround && this.slideCd <= 0 && horizSpeed > ACTOR.runSpeed * 0.7 && !this.frozen) {
      this.slideBuf = 0;
      const inv = 1 / Math.max(horizSpeed, 1e-6);
      this.slide = { t: 0, dir: { x: this.vel.x * inv, z: this.vel.z * inv } };
      const sp = Math.max(horizSpeed, ACTOR.slideSpeed);
      this.vel.x = this.slide.dir.x * sp; this.vel.z = this.slide.dir.z * sp;
      this.stats.slides++;
      this.sprinting = false;
    }
    this.crouch += clamp((this.wantCrouch && !this.slide ? 1 : 0) - this.crouch, -dt * 6, dt * 6);
    this.slideBlend += clamp((this.slide ? 1 : 0) - this.slideBlend, -dt * 7, dt * 12);
    const adsRate = 1 / this.gun.adsTime;
    this.ads += clamp((this.wantAds && !this.ammo.isReloading ? 1 : 0) - this.ads, -dt * adsRate * 1.5, dt * adsRate);

    if (cmd.weaponSlot >= 0) this.selectWeapon(GUN_ORDER[cmd.weaponSlot]);
    if (cmd.nextWeapon) this.selectWeapon(GUN_ORDER[(GUN_ORDER.indexOf(this.weaponId) + 1) % 3]);
    if (cmd.reload) this.reload();

    // --- jump buffer / coyote time / mantle
    if (cmd.jump) this.jumpBuf = ACTOR.jumpBuffer;
    else this.jumpBuf = Math.max(0, this.jumpBuf - dt);
    this.coyote = this.onGround ? ACTOR.coyoteTime : Math.max(0, this.coyote - dt);
    let probeYaw = this.yaw;
    if (Math.hypot(mx, mz) > 0.3) probeYaw = this.yaw + Math.atan2(-mx, mz); // world direction of the wish move
    this.mantleProbe = this.probeMantle(occ, probeYaw);
    if (this.jumpBuf > 0 && this.mantleProbe && !this.mantle) {
      const m = this.mantleProbe;
      this.mantle = { kind: m.kind, t: 0, dur: m.kind === 'climb' ? ACTOR.climbTime : ACTOR.vaultTime, from: this.pos.clone(), to: m.to.clone(), top: m.top };
      this.jumpBuf = 0; this.slide = null; this.ads = Math.min(this.ads, 0.3);
      this.stats.mantles++;
    }

    if (this.mantle) {
      this.tickMantle(dt);
    } else {
      this.tickMove(cmd, mx, mz, dt, occ, time);
    }

    // --- local velocity for animation
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const lx = this.vel.x * cos - this.vel.z * sin;
    const lz = -(this.vel.x * sin + this.vel.z * cos);
    this.localVel = { x: lx, z: lz };
    this.states.updateLocomotion(lx, lz, dt);

    // --- weapons
    if (this.switchTimer > 0) this.switchTimer -= dt;
    for (const w of Object.values(this.weapons)) {
      if (w === this.ammo) {
        if (w.update(dt) === 'reloaded' && this.states.state === STATE.RELOAD) this.states.set(this.states.locomotion);
      } else if (w.cooldown > 0) w.cooldown -= dt;
    }
    if (this.ammo.mag === 0 && !this.ammo.isReloading && this.autoReload !== false) this.reload();
    this.recoil = Math.max(0, this.recoil - dt * 0.35);

    // --- grenade
    this.grenadeCd = Math.max(0, this.grenadeCd - dt);
    if (cmd.nadeType >= 0 && NADES[cmd.nadeType]) this.nadeType = NADES[cmd.nadeType];
    if (cmd.grenade && this.grenades > 0 && this.grenadeCd <= 0 && !this.mantle) {
      const f = this.forward(new THREE.Vector3());
      const origin = this.eye().addScaledVector(f, 0.35);
      const vel = f.multiplyScalar(ACTOR.throwSpeed).add(new THREE.Vector3(this.vel.x * 0.5, ACTOR.throwUp, this.vel.z * 0.5));
      this.throwRequest = { origin, vel, type: this.nadeType };
      this.grenades--; this.grenadeCd = ACTOR.grenadeCooldown;
      this.stats.grenades++;
      this.shieldUntil = Math.min(this.shieldUntil, time);
    }

    if (cmd.fire && this.gun.melee) {   // energy blade: a swing, no ammo
      if (this.switchTimer > 0 || this.mantle || this.ammo.cooldown > 0) return null;
      this.ammo.cooldown = this.gun.interval;
      this.lastShotTime = time;
      this.stats.shots++;
      this.shieldUntil = Math.min(this.shieldUntil, time);
      return { melee: true, origin: this.eye(), dir: this.forward(this._v.clone()) };
    }
    if (cmd.fire && this.switchTimer <= 0 && !this.mantle && this.ammo.canFire()) {
      this.ammo.consume();
      this.lastShotTime = time;
      this.stats.shots++;
      this.recoil += this.gun.recoil;
      this.shieldUntil = Math.min(this.shieldUntil, time); // shooting ends spawn protection
      const dir = this.forward(this._v.clone());
      // random cone (deterministic RNG)
      const s = this.spreadRad();
      if (s > 0) tilt(dir, this.rng.next() * Math.PI * 2, Math.sqrt(this.rng.next()) * s);
      const shot = { origin: this.eye(), dir, speed: this.gun.muzzleVel };
      // pellet shotgun: the other balls of the shell in a ring pattern around the first one
      const n = this.gun.pellets || 1;
      if (n > 1) {
        const ps = this.gun.pelletSpread * DEG * (1 - 0.25 * this.ads), rot = this.rng.next() * Math.PI * 2;
        shot.pellets = [];
        for (let i = 1; i < n; i++) {
          const a = rot + (i / (n - 1)) * Math.PI * 2 + (this.rng.next() - 0.5) * 0.5;
          shot.pellets.push(tilt(dir.clone(), a, ps * (0.45 + 0.55 * this.rng.next())));
        }
      }
      return shot;
    }
    return null;
  }

  tickMove(cmd, mx, mz, dt, occ, time) {
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    if (this.slide) {
      // slide: momentum along the slide direction decays; little steering
      const s = this.slide;
      s.t += dt;
      const sp = Math.max(0, Math.hypot(this.vel.x, this.vel.z) - ACTOR.slideDecel * dt);
      this.vel.x = s.dir.x * sp; this.vel.z = s.dir.z * sp;
      if (s.t >= ACTOR.slideTime || sp < 3) { this.slide = null; this.slideCd = ACTOR.slideCooldown; }
    } else {
      const base = this.crouch > 0.5 ? ACTOR.crouchSpeed : this.sprinting ? ACTOR.sprintSpeed : ACTOR.runSpeed;
      const speed = base * (1 - (1 - ACTOR.adsSpeedMul) * this.ads) * (this.frozen ? ACTOR.frozenSpeedMul : 1);
      // forward = (-sin, -cos), right = (cos, -sin)
      const wx = (-sin * mz + cos * mx) * speed;
      const wz = (-cos * mz - sin * mx) * speed;
      const a = (this.onGround ? ACTOR.accel : ACTOR.airAccel) * dt;
      this.vel.x += clamp(wx - this.vel.x, -a, a);
      this.vel.z += clamp(wz - this.vel.z, -a, a);
    }
    if (this.jumpBuf > 0 && (this.onGround || this.coyote > 0) && this.crouch < 0.3) {
      this.vel.y = ACTOR.jumpVel * (this.frozen ? ACTOR.frozenJumpMul : 1);
      this.onGround = false; this.coyote = 0; this.jumpBuf = 0;
      this.lastJumpTime = time;
      if (this.slide) { this.slide = null; this.slideCd = ACTOR.slideCooldown; } // slide-jump keeps momentum
    }
    this.vel.y -= ACTOR.gravity * dt;
    const prevY = this.pos.y;
    this.pos.addScaledVector(this.vel, dt);
    const support = occ.supportHeight(this.pos.x, this.pos.z, ACTOR.radius * 0.6, prevY);
    if (this.pos.y <= support) {
      if (!this.onGround && this.vel.y < -1.5) { this.landImpact = clamp(-this.vel.y / 9, 0, 1); this.lastLandTime = time; }
      this.pos.y = support; this.vel.y = 0; this.onGround = true;
    } else this.onGround = false;
    occ.collideCylinder(this.pos, ACTOR.radius, this.bodyHeight);
    // real displacement after collision -> velocity (prevents sliding speed build-up into walls)
    this.vel.x = (this.pos.x - this.prevPos.x) / dt;
    this.vel.z = (this.pos.z - this.prevPos.z) / dt;
  }

  tickMantle(dt) {
    const m = this.mantle;
    m.t += dt;
    const k = clamp(m.t / m.dur, 0, 1);
    const f = m.from, to = m.to;
    let h, y;
    if (m.kind === 'climb') {
      const up = smoothstep(Math.min(1, k / 0.55));
      h = 0.22 * up + 0.78 * smoothstep(clamp((k - 0.45) / 0.55, 0, 1));
      y = f.y + (m.top + 0.04 - f.y) * up;
      if (k >= 1) y = m.top;
    } else {
      h = smoothstep(k);
      const hump = m.top + 0.16 - (f.y + to.y) / 2;
      y = f.y + (to.y - f.y) * k + hump * 4 * k * (1 - k);
    }
    this.pos.set(f.x + (to.x - f.x) * h, y, f.z + (to.z - f.z) * h);
    this.vel.set((this.pos.x - this.prevPos.x) / dt, (this.pos.y - this.prevPos.y) / dt, (this.pos.z - this.prevPos.z) / dt);
    this.onGround = false;
    if (k >= 1) {
      this.mantle = null;
      this.pos.y = to.y;
      const d = Math.hypot(to.x - f.x, to.z - f.z) || 1;
      this.vel.set(((to.x - f.x) / d) * 2.2, 0, ((to.z - f.z) / d) * 2.2);
      this.onGround = true;
      this.lastLandTime = this.time; this.landImpact = 0.25;
    }
  }

  // Out of play without being painted (joined mid-round, or left the match).
  bench(time) {
    this.alive = false;
    this.lastHitTime = time;
    this.states.state = STATE.DEAD;
    this.mantle = null; this.slide = null;
  }

  eliminate(time) {
    this.alive = false;
    this.lastHitTime = time;
    this.states.state = STATE.DEAD;
    this.states.time = 0;
    this.stats.deaths++;
    this.mantle = null; this.slide = null;
  }
}
