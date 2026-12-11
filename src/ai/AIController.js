// Bot controller: perception -> behavior tree (+ utility) -> skills -> command (same format as a human).
import * as THREE from 'three';
import { Blackboard } from './Blackboard.js';
import { Perception } from './Perception.js';
import { UtilityAI } from './UtilityAI.js';
import { buildBotTree } from './BehaviorTree.js';
import { AimSkill, chooseCover, isProtected, leadAim, peekOptions, steerTo } from './Skills.js';
import { ACTOR } from '../actor/Actor.js';
import { GUNS } from '../weapon/Guns.js';
import { clamp, DEG, yawTo } from '../core/math.js';

const THINK_DT = 0.1;

export class AIController {
  constructor(sim, self, enemy, rng, opts = {}) {
    this.sim = sim;
    this.self = self;
    this.enemy = enemy;       // used ONLY through perception.canSee (geometric test)
    this.rng = rng;
    this.bb = new Blackboard();
    this.perception = new Perception(self, this.bb, sim.occ, rng, opts.perception);
    this.aim = new AimSkill(rng, opts.skill ?? 0.72);
    this.utility = new UtilityAI();
    this.tree = buildBotTree(this.utility);
    this.thinkTimer = 0;
    this.strafeTimer = 0;
    this.strafeDir = 1;
    this.peekTimer = 2;
    this.peeking = 0;
    this.peekSpot = null;
    this.wasVisible = false;
    this.lastRepath = -10;
    this.trace = [];
    this.cmd = { moveX: 0, moveY: 0, yaw: self.yaw, pitch: 0, fire: false, aim: false, crouch: false, jump: false, reload: false, weaponSlot: -1, nextWeapon: false };
  }

  get nav() { return this.sim.nav; }
  get occ() { return this.sim.occ; }

  reset() {
    const keep = { flankCount: this.bb.flankCount, coverReached: this.bb.coverReached, weaponSwitches: this.bb.weaponSwitches, events: this.bb.events };
    this.bb = Object.assign(new Blackboard(), keep);
    this.perception.bb = this.bb;
    this.thinkTimer = 0;
    this.peeking = 0;
  }

  // ---------- context helpers used by tree / utility ----------
  setIntent(name) {
    const bb = this.bb;
    if (bb.intent === name) return;
    bb.log('intent', { from: bb.intent, to: name });
    bb.intent = name;
    bb.intentSince = bb.time;
    bb.path = null;
    bb.moveTarget = null;
    this.planFor(name);
  }

  betterLoadedWeapon() {
    const dist = this.threatPos ? this.threatPos.distanceTo(this.self.pos) : 20;
    for (const [id, a] of Object.entries(this.self.weapons)) {
      if (id === this.self.weaponId || a.mag === 0) continue;
      const [lo, hi] = GUNS[id].preferredRange;
      if (dist >= lo - 6 && dist <= hi + 10) return id;
    }
    return null;
  }

  get threatPos() { return this.bb.bestGuessPos(); }

  inCoverFrom(pos) {
    if (!pos) return false;
    const eye = new THREE.Vector3(pos.x, ACTOR.eyeStand, pos.z);
    return isProtected(this.occ, this.self.pos, eye, this.self.crouch > 0.5 || this.lowCoverHere());
  }

  lowCoverHere() {
    for (const b of this.occ.boxes) {
      if (b.kind === 'net' || b.max.y > 1.35) continue;
      const dx = Math.max(b.min.x - this.self.pos.x, 0, this.self.pos.x - b.max.x);
      const dz = Math.max(b.min.z - this.self.pos.z, 0, this.self.pos.z - b.max.z);
      if (Math.hypot(dx, dz) < 0.9) return true;
    }
    return false;
  }

  // ---------- planning ----------
  dangerCost(threat) {
    if (!threat) return null;
    const eye = new THREE.Vector3(threat.x, ACTOR.eyeStand, threat.z);
    const p = new THREE.Vector3();
    return (x, z) => { p.set(x, 1.1, z); return this.occ.lineOfSight(eye, p) ? 5 : 0; };
  }

  pathTo(target, danger = null) {
    const res = this.nav.findPath(this.self.pos, target, danger);
    this.bb.path = res ? res.points : [new THREE.Vector3(target.x, 0, target.z)];
    this.bb.pathIndex = res && res.points.length > 1 ? 1 : 0;
    this.bb.moveTarget = new THREE.Vector3(target.x, 0, target.z);
    this.lastRepath = this.bb.time;
  }

  preferredRange() {
    const [lo, hi] = this.self.gun.preferredRange;
    return clamp((lo + hi) / 2, 10, 35);
  }

  planFor(intent) {
    const bb = this.bb, self = this.self, threat = this.threatPos;
    switch (intent) {
      case 'takeCover': {
        if (!threat) return;
        const c = chooseCover(this.nav, this.occ, threat, self.pos, { minDist: 6, preferRange: this.preferredRange(), maxTravel: 14 });
        if (c) { bb.cover = c; this.pathTo(c, this.dangerCost(threat)); bb.log('seekCover', { x: c.x, z: c.z }); }
        break;
      }
      case 'retreat': {
        if (!threat) return;
        const d = threat.distanceTo(self.pos);
        const c = chooseCover(this.nav, this.occ, threat, self.pos, { minDist: d + 3, retreat: true, maxTravel: 18 });
        if (c) { bb.cover = c; this.pathTo(c, this.dangerCost(threat)); bb.log('retreat', { x: c.x, z: c.z }); }
        break;
      }
      case 'flank': {
        if (!threat) return;
        const c = chooseCover(this.nav, this.occ, threat, self.pos, {
          minDist: 7, maxDist: 30, bearingFrom: self.pos, minBearing: 50 * DEG, needPeek: true, maxTravel: 34,
          preferRange: this.preferredRange(), exclude: bb.cover,
        });
        if (c) {
          bb.cover = c; this.pathTo(c, this.dangerCost(threat));
          bb.flankCount++;
          bb.log('flank', { x: c.x, z: c.z, from: [Number(self.pos.x.toFixed(1)), Number(self.pos.z.toFixed(1))] });
        }
        bb.stalemate = 0;
        break;
      }
      case 'holdAngle': {
        if (!threat) return;
        if (!this.inCoverFrom(threat)) {
          const c = chooseCover(this.nav, this.occ, threat, self.pos, { minDist: 6, needPeek: true, maxTravel: 10, preferRange: this.preferredRange() });
          if (c) { bb.cover = c; this.pathTo(c, this.dangerCost(threat)); }
        }
        this.peekTimer = 1.5 + this.rng.next() * 2;
        break;
      }
      case 'reposition': {
        if (!threat) return;
        const c = chooseCover(this.nav, this.occ, threat, self.pos, { minDist: 5, maxDist: 22, needPeek: true, maxTravel: 30, preferRange: 14, exclude: bb.cover });
        if (c) { bb.cover = c; this.pathTo(c, this.dangerCost(threat)); bb.log('reposition', { x: c.x, z: c.z }); }
        else this.pathTo(threat);
        break;
      }
      case 'reload': {
        self.reload();
        if (threat && !this.inCoverFrom(threat)) {
          const c = chooseCover(this.nav, this.occ, threat, self.pos, { minDist: 6, maxTravel: 10 });
          if (c) { bb.cover = c; this.pathTo(c, this.dangerCost(threat)); }
        }
        break;
      }
      case 'search': {
        const t = bb.heardPos || this.searchPoint();
        this.pathTo(t);
        break;
      }
      default: break;
    }
  }

  searchPoint() {
    // patrol towards the middle / enemy half, deterministic via rng
    const covers = this.nav.covers;
    const c = covers[Math.floor(this.rng.next() * covers.length)];
    return new THREE.Vector3(c.x * 0.6, 0, c.z * 0.6);
  }

  chooseWeapon() {
    const threat = this.threatPos;
    if (!threat) return;
    const d = threat.distanceTo(this.self.pos);
    const cur = this.self.weaponId;
    let want = d > 30 ? 'spring' : d > 13 ? 'pump' : 'auto';
    // hysteresis
    if (cur === 'spring' && d > 26) want = 'spring';
    if (cur === 'auto' && d < 16) want = 'auto';
    // tactical: if empty and target visible, switch rather than reload
    if (this.self.ammo.mag === 0) { const alt = this.betterLoadedWeapon(); if (alt) want = alt; }
    if (this.self.weapons[want].mag === 0 && this.self.weapons[cur].mag > 0) want = cur;
    if (want !== cur && !(this.bb.targetVisible && this.self.ammo.mag > 0 && this.self.ammo.cooldown > 0)) {
      if (this.self.selectWeapon(want)) {
        this.bb.weaponSwitches++;
        this.bb.log('switchWeapon', { to: want, d: Number(d.toFixed(1)) });
      }
    }
  }

  // ---------- per tick ----------
  update(dt, time) {
    const self = this.self, bb = this.bb, cmd = this.cmd;
    cmd.fire = false; cmd.reload = false; cmd.jump = false; cmd.weaponSlot = -1; cmd.nextWeapon = false;
    if (!self.alive) { this.perception.update(this.enemy, dt, time); return cmd; }

    this.perception.update(this.enemy, dt, time);
    if (bb.targetVisible && !this.wasVisible) {
      this.aim.acquire(bb.lastKnownPos.distanceTo(self.pos));
      bb.log('spotted', { d: Number(bb.lastKnownPos.distanceTo(self.pos).toFixed(1)) });
    }
    if (!bb.targetVisible && this.wasVisible) bb.log('lostSight');
    this.wasVisible = bb.targetVisible;
    if (!bb.targetVisible && this.threatPos) bb.stalemate += dt;

    this.thinkTimer -= dt;
    if (this.thinkTimer <= 0) {
      this.thinkTimer = THINK_DT;
      this.inCover = this.inCoverFrom(this.threatPos);
      const ctx = this.makeCtx();
      this.trace = [];
      ctx.trace = this.trace;
      this.tree.tick(ctx);
      this.chooseWeapon();
      // replan if path ended without reaching anything useful
      if (bb.path && bb.pathIndex >= bb.path.length && bb.time - this.lastRepath > 3 && ['search', 'reposition'].includes(bb.intent)) this.planFor(bb.intent);
      if (!bb.path && ['search', 'reposition', 'flank'].includes(bb.intent) && bb.time - this.lastRepath > 1.5) this.planFor(bb.intent);
    }

    this.executeMovement(dt);
    this.executeAim(dt, time);
    return cmd;
  }

  makeCtx() {
    const threat = this.threatPos;
    return {
      self: this.self, bb: this.bb, inCover: this.inCover,
      threatPos: threat, threatDist: threat ? threat.distanceTo(this.self.pos) : Infinity,
      setIntent: (n) => this.setIntent(n),
      betterLoadedWeapon: () => this.betterLoadedWeapon(),
    };
  }

  executeMovement(dt) {
    const self = this.self, bb = this.bb, cmd = this.cmd;
    cmd.moveX = 0; cmd.moveY = 0;
    const threat = this.threatPos;
    const coverLow = bb.cover && bb.cover.height < 1.35;

    if (bb.intent === 'engage') {
      // strafe while fighting (not with the sniper), crouch behind low cover
      if (self.weaponId !== 'spring' && !this.inCover) {
        this.strafeTimer -= dt;
        if (this.strafeTimer <= 0) { this.strafeDir = this.rng.chance(0.5) ? 1 : -1; this.strafeTimer = 0.35 + this.rng.next() * 0.7; }
        cmd.moveX = this.strafeDir * 0.8;
      }
      cmd.crouch = this.lowCoverHere();
      return;
    }

    // follow path
    if (bb.path && bb.pathIndex < bb.path.length) {
      const wp = bb.path[bb.pathIndex];
      const s = steerTo(self, wp, bb.pathIndex === bb.path.length - 1 ? 0.3 : 0.6);
      if (s.arrived) {
        bb.pathIndex++;
        if (bb.pathIndex >= bb.path.length && bb.cover && Math.hypot(bb.cover.x - self.pos.x, bb.cover.z - self.pos.z) < 1) {
          bb.coverReached++;
          bb.log('coverReached', { x: bb.cover.x, z: bb.cover.z, intent: bb.intent });
        }
      } else { cmd.moveX = s.moveX; cmd.moveY = s.moveY; }
      cmd.crouch = false;
      return;
    }

    // stationary behaviours at cover
    cmd.crouch = coverLow || bb.intent === 'reload' || bb.intent === 'takeCover';
    if (bb.intent === 'holdAngle' && threat && bb.cover) {
      if (this.peeking > 0) {
        this.peeking -= dt;
        if (this.peekSpot) {
          const s = steerTo(self, this.peekSpot, 0.2);
          if (!s.arrived) { cmd.moveX = s.moveX; cmd.moveY = s.moveY; }
          cmd.crouch = !this.peekSpot.stand && coverLow;
          if (this.peekSpot.stand) cmd.crouch = false;
        }
        if (this.peeking <= 0) this.peekTimer = 1.8 + this.rng.next() * 2.4;
      } else {
        this.peekTimer -= dt;
        if (this.bb.cover && Math.hypot(bb.cover.x - self.pos.x, bb.cover.z - self.pos.z) > 0.4) {
          const s = steerTo(self, bb.cover, 0.25);
          cmd.moveX = s.moveX; cmd.moveY = s.moveY;
        }
        if (this.peekTimer <= 0) {
          const opts = peekOptions(this.occ, bb.cover, threat, this.nav);
          this.peekSpot = opts.length ? opts[Math.floor(this.rng.next() * opts.length)] : null;
          this.peeking = 1.1 + this.rng.next() * 0.8;
          if (this.peekSpot) bb.log('peek');
        }
      }
    }
    if (bb.intent === 'reload' && !self.ammo.isReloading) self.reload();
  }

  executeAim(dt, time) {
    const self = this.self, bb = this.bb, cmd = this.cmd;
    const eye = self.eye();
    let desired = null;
    let moving = Math.hypot(self.vel.x, self.vel.z) > 0.5;

    if (bb.targetVisible && bb.lastKnownPos) {
      // chest/head point we actually saw, led by the observed velocity
      const aimPt = bb.lastSeenEye.clone();
      aimPt.y = Math.min(aimPt.y, bb.lastKnownPos.y + 1.25);
      desired = leadAim(eye, aimPt, bb.lastKnownVel, self.gun.muzzleVel);
    } else if (this.threatPos && (bb.intent === 'holdAngle' || bb.intent === 'takeCover' || bb.intent === 'reload' || !bb.path)) {
      const p = this.threatPos.clone(); p.y = ACTOR.eyeStand * 0.8;
      desired = { yaw: yawTo(self.pos, p), pitch: Math.atan2(p.y - eye.y, Math.hypot(p.x - eye.x, p.z - eye.z)) };
    } else if (bb.path && bb.pathIndex < bb.path.length) {
      const wp = bb.path[bb.pathIndex];
      // look where we go, but glance towards the threat side when known
      desired = { yaw: yawTo(self.pos, wp), pitch: 0 };
    }

    if (desired) {
      const r = this.aim.update(self, desired, dt, moving);
      cmd.yaw = r.yaw; cmd.pitch = r.pitch;
      this.aimError = r.error;
    } else { cmd.yaw = self.yaw; cmd.pitch = self.pitch * 0.9; this.aimError = 1; }

    // ADS: sniper always when engaging/holding, others at range
    const dist = bb.lastKnownPos ? bb.lastKnownPos.distanceTo(self.pos) : 30;
    const wantAds = (bb.targetVisible || bb.intent === 'holdAngle') && (self.weaponId === 'spring' || (self.weaponId === 'pump' && dist > 12) || (self.weaponId === 'auto' && dist > 18));
    cmd.aim = wantAds && !bb.path;
    if (bb.intent === 'engage') cmd.aim = wantAds;

    // fire decision: confirmed target, actually visible right now, barrel on target
    if (bb.intent === 'engage' && bb.targetConfirmed && bb.targetVisible && self.ammo.canFire()) {
      // fires once the barrel is roughly on target (humans pull the trigger before perfect alignment)
      const tol = clamp(0.42 / Math.max(dist, 1), 0.006, 0.1) * (self.weaponId === 'auto' ? 1.8 : 1);
      const sniperReady = self.weaponId !== 'spring' || self.ads > 0.85;
      if (this.aimError < tol && sniperReady) cmd.fire = true;
    }
  }
}
