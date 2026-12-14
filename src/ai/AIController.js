// Bot controller: perception -> behavior tree (+ utility) -> skills -> command (same format as a human).
import * as THREE from 'three';
import { Blackboard } from './Blackboard.js';
import { Perception } from './Perception.js';
import { UtilityAI } from './UtilityAI.js';
import { buildBotTree } from './BehaviorTree.js';
import { AimSkill, chooseCover, isProtected, leadAim, peekOptions, steerTo } from './Skills.js';
import { ACTOR } from '../actor/Actor.js';
import { clamp, DEG, yawTo, segmentAABB, wrapAngle } from '../core/math.js';
import { GRAVITY as G } from '../weapon/Guns.js';
import { NADES } from '../weapon/Grenades.js';
import { isDarkMap } from '../world/Arena.js';

const THINK_DT = 0.1;
const ZERO = new THREE.Vector3();

export class AIController {
  constructor(sim, self, enemies, rng, opts = {}) {
    this.sim = sim;
    this.self = self;
    // enemies are used ONLY through perception.canSee (geometric test); `enemy` is the current target
    this.enemies = Array.isArray(enemies) ? enemies : [enemies];
    this.enemy = this.enemies[0];
    this.rng = rng;
    this.stuckT = 0;
    this.preciseUntil = 0;
    this.throwPlan = null;
    this.lastThrow = -99;
    this.evading = null;
    this.bb = new Blackboard();
    this.perception = new Perception(self, this.bb, sim.occ, rng, opts.perception);
    this.perception.smoke = sim.grenades;   // smoke clouds block the bot's sight
    this.volleyRng = rng.fork(419);
    this.volley = null;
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
    // human habits: ducking between bursts behind low cover, a few more shots where the target
    // just vanished, glancing around while waiting, errands (power-ups, reviving a teammate)
    this.duckUntil = 0;
    this.sprayUntil = 0;
    this.glance = 0; this.glanceAt = 0;
    this.flyUntil = 0;
    this.errand = null; this.errandPath = null; this.errandIdx = 0; this.errandPlanned = -10;
    this.secretAt = 0; this.secretShot = null;   // a switch the bot is about to shoot (see chooseSecret)
    this.cmd = { moveX: 0, moveY: 0, yaw: self.yaw, pitch: 0, fire: false, aim: false, crouch: false, jump: false, reload: false, weaponSlot: -1, nextWeapon: false, fly: false, leanL: false, leanR: false };
  }

  get nav() { return this.sim.nav; }
  get occ() { return this.sim.occ; }

  reset() {
    const keep = { flankCount: this.bb.flankCount, coverReached: this.bb.coverReached, weaponSwitches: this.bb.weaponSwitches, events: this.bb.events };
    this.bb = Object.assign(new Blackboard(), keep);
    this.perception.bb = this.bb;
    this.thinkTimer = 0;
    this.peeking = 0;
    this.throwPlan = null;
    this.evading = null;
    this.stuckT = 0;
    this.preciseUntil = 0;
    this.lastThrow = -99;
    this.errand = null; this.errandPath = null; this.secretShot = null;
    this.volley = null;
    this.duckUntil = 0; this.sprayUntil = 0; this.flyUntil = 0;
  }

  // ---------- errands: power-ups lying near by, a downed teammate to revive ----------
  // Only when no enemy is in sight; a teammate goes first, a power-up only if it is close.
  chooseErrand() {
    const self = this.self, bb = this.bb, sim = this.sim;
    if (bb.targetVisible || this.evading || bb.intent === 'retreat' || (bb.intent === 'takeCover' && bb.pressure > 0.3)) { this.errand = null; return; }
    let best = null, bd = Infinity;
    if (!sim.ffa) {
      for (const p of sim.players) {
        if (!p || p === self || !p.downed || p.team !== self.team || p.left) continue;
        const d = Math.hypot(p.pos.x - self.pos.x, p.pos.z - self.pos.z);
        if (d < 22 && d < bd && p.downUntil - sim.time > d / ACTOR.runSpeed + 3.2) { bd = d; best = { kind: 'revive', who: p, pos: p.pos }; }
      }
    }
    if (!best && sim.pickups?.enabled) {
      for (const k of sim.pickups.list) {
        if (!sim.pickups.ready(k, sim.time)) continue;
        if (k.type === 'supply' && self.ammo.reserve > self.gun.magSize * 2 && self.nades.splat > 0) continue;
        const d = Math.hypot(k.pos.x - self.pos.x, k.pos.z - self.pos.z);
        const reach = this.threatPos ? 9 : 16;
        if (d < reach && d < bd) { bd = d; best = { kind: 'pickup', spot: k, pos: k.pos }; }
      }
    }
    if (!best) { this.errand = null; return; }
    const same = this.errand && this.errand.kind === best.kind && (this.errand.who === best.who && this.errand.spot === best.spot);
    if (!same) { this.errand = best; this.errandPlanned = -10; bb.log(best.kind === 'revive' ? 'goRevive' : 'goPickup', { d: Number(bd.toFixed(1)) }); }
    if (bb.time - this.errandPlanned > 1) {
      const res = this.nav.findPath(self.pos, new THREE.Vector3(best.pos.x, 0, best.pos.z), this.dangerCost(this.threatPos));
      this.errandPath = res ? res.points : [new THREE.Vector3(best.pos.x, 0, best.pos.z)];
      this.errandIdx = this.errandPath.length > 1 ? 1 : 0;
      this.errandPlanned = bb.time;
    }
  }

  // Walks the errand path; at a downed teammate it stays (close enough to revive) and crouches.
  runErrand(dt) {
    const self = this.self, cmd = this.cmd, e = this.errand;
    const d = Math.hypot(e.pos.x - self.pos.x, e.pos.z - self.pos.z);
    if (e.kind === 'revive' && d < 1.1) { cmd.crouch = true; return; }
    const path = this.errandPath;
    while (path && this.errandIdx < path.length - 1 && Math.hypot(path[this.errandIdx].x - self.pos.x, path[this.errandIdx].z - self.pos.z) < 0.6) this.errandIdx++;
    const wp = path && this.errandIdx < path.length ? path[this.errandIdx] : e.pos;
    const s = steerTo(self, this.errandIdx >= (path?.length ?? 0) - 1 ? e.pos : wp, 0.2);
    cmd.moveX = s.moveX; cmd.moveY = s.moveY;
    cmd.crouch = false;
    cmd.sprint = d > 6 && !this.threatPos;
    const sp = Math.hypot(self.vel.x, self.vel.z);
    if (Math.hypot(cmd.moveX, cmd.moveY) > 0.5 && sp < 0.6) this.stuckT += dt; else this.stuckT = 0;
    if (this.stuckT > 0.25 && self.mantleProbe) { cmd.jump = true; this.stuckT = 0; }
  }

  // ---------- secrets (world/Secrets.js) ----------
  // Now and then a bot shoots a switch it can see: to spring a trap under an enemy it sees standing
  // in it, or to open a passage that leads towards where it wants to go.
  chooseSecret() {
    const sim = this.sim, sec = sim.secrets, self = this.self, bb = this.bb;
    if (!sec || !sec.switches.length) return;
    if (this.secretShot && (bb.time > this.secretShot.until || !sec.ready(this.secretShot.sw, sim.time))) this.secretShot = null;
    if (this.secretShot || !self.alive || self.gun.melee || bb.time < this.secretAt || this.throwPlan || this.evading) return;
    this.secretAt = bb.time + 1.5 + this.rng.next();
    const eye = self.eye();
    for (const sw of sec.switches) {
      if (!sec.ready(sw, sim.time)) continue;
      const c = sw.box.min.clone().add(sw.box.max).multiplyScalar(0.5);
      if (eye.distanceTo(c) > 16 || this.occ.raycast(eye, c)?.box !== sw.box) continue;
      if (sw.targets.some((a) => sec.ready(a, sim.time) && this.secretWorthIt(a))) { this.secretShot = { sw, at: c, until: bb.time + 1.5 }; bb.log('shootSwitch', { id: sw.id }); return; }
    }
  }

  secretWorthIt(a) {
    const bb = this.bb, self = this.self;
    if (a.type === 'trap') {
      if (a.kind === 'pit') return false;   // a hole in the floor is no reason to give the position away
      const near = a.kind === 'fall' ? (e) => this.sim.secrets.inArea(a, e) : (e) => Math.hypot(e.pos.x - a.pos.x, e.pos.z - a.pos.z) < 3.5;
      return this.enemies.some((e) => e.alive && near(e) && this.perception.canSee(e));
    }
    if (!bb.moveTarget || !['search', 'flank', 'reposition'].includes(bb.intent)) return false;
    const mid = a.box.min.clone().add(a.box.max).multiplyScalar(0.5);
    // the passage is a short cut: its middle is a good bit closer to the goal than the bot is
    return Math.hypot(mid.x - bb.moveTarget.x, mid.z - bb.moveTarget.z) < Math.hypot(self.pos.x - bb.moveTarget.x, self.pos.z - bb.moveTarget.z) - 6 && this.rng.chance(0.5);
  }

  // Target selection through perception only: nearest enemy that is visible right now,
  // otherwise keep the current one (memory) unless it is out.
  pickTarget() {
    if (this.enemies.length === 1) { this.enemy = this.enemies[0]; return; }
    // nobody within 30 m: looking for a new target every third tick is plenty (staggered per bot);
    // with 6 enemies each tested from 3 points this scan is the biggest cost of a 12 bot match
    let near = false;
    for (const e of this.enemies) if (e.alive && e.pos.distanceToSquared(this.self.pos) < 900) { near = true; break; }
    if (!near && (this.sim.tick + this.self.id) % 3) return;
    let best = null, bd = Infinity;
    for (const e of this.enemies) {
      if (!e.alive || !this.perception.canSee(e)) continue;
      const game = this.sim.caseGame;
      const suspect = game && game.talk.score(this.self,e)>=45;
      const d = e.pos.distanceToSquared(this.self.pos) - (suspect ? 1e5 : 0);
      if (d < bd) { bd = d; best = e; }
    }
    if (best) this.enemy = best;
    else if (!this.enemy.alive) this.enemy = this.enemies.find((e) => e.alive) || this.enemy;
  }

  // Straight route over exactly one climbable piece of cover (vault/climb) when the walk around is long.
  mantleRoute(target) {
    const a = this.self.pos;
    const d = Math.hypot(target.x - a.x, target.z - a.z);
    if (d > 14 || d < 1.5) return false;
    const p0 = new THREE.Vector3(a.x, 0.5, a.z), p1 = new THREE.Vector3(target.x, 0.5, target.z);
    let blockers = 0;
    for (const b of this.occ.boxes) {
      if (b.off) continue;
      const t = segmentAABB(p0, p1, b.min, b.max);
      if (t < 0 || t > 1) continue;
      if (b.kind === 'net' || b.kind === 'can' || b.max.y > 1.65) return false;
      blockers++;
    }
    return blockers === 1;
  }

  // Solve a grenade throw (same launch model as Actor: 13 m/s along the view + 2.5 m/s up).
  solveThrow(target) {
    const eye = this.self.eye();
    const dx = target.x - eye.x, dz = target.z - eye.z;
    const d = Math.hypot(dx, dz);
    let best = null;
    for (let p = 0.3; p <= 1.1; p += 0.02) {
      const vh = 13 * Math.cos(p), vy = 13 * Math.sin(p) + 2.5;
      const dy = eye.y - 0.2;
      const t = (vy + Math.sqrt(vy * vy + 2 * G * dy)) / G;
      const err = Math.abs(vh * t - d);
      if (!best || err < best.err) best = { err, pitch: p };
    }
    if (!best || best.err > 1.2) return null;
    return { yaw: yawTo(this.self.pos, target), pitch: best.pitch };
  }

  // Hidden enemy recently seen: paint grenade onto them; without paint grenades a freeze or flash grenade
  // goes there first. Under heavy fire with the enemy in sight, a smoke grenade between the two.
  maybeThrowGrenade() {
    const bb = this.bb, self = this.self;
    if (this.throwPlan || !bb.lastKnownPos || bb.time - this.lastThrow < 8) return;
    const d = Math.hypot(bb.lastKnownPos.x - self.pos.x, bb.lastKnownPos.z - self.pos.z);
    if (bb.targetVisible) {
      if (self.nades.smoke <= 0 || bb.pressure < 0.75 || d < 8 || !this.rng.chance(0.02)) return;
      const k = 4.5 / d, at = new THREE.Vector3(self.pos.x + (bb.lastKnownPos.x - self.pos.x) * k, 0, self.pos.z + (bb.lastKnownPos.z - self.pos.z) * k);
      const sol = this.solveThrow(at);
      if (sol) this.throwPlan = { ...sol, kind: 'smoke', until: bb.time + 1.0 };
      return;
    }
    const kind = ['splat', 'freeze', 'flash'].find((k) => self.nades[k] > 0);
    if (!kind) return;
    if (bb.time - bb.lastSeenTime > 5 || !this.inCover) return;
    if (d < 7 || d > 21) return;
    if (!this.rng.chance(0.08)) return;
    const sol = this.solveThrow(bb.lastKnownPos);
    if (!sol) return;
    this.throwPlan = { ...sol, kind, until: bb.time + 1.4 };
  }

  // A visible enemy grenade close by -> get away from it.
  checkGrenades() {
    this.evading = null;
    const eye = this.self.eye();
    for (const trap of this.sim.secrets?.traps || []) {
      if (!(trap.warnUntil > 0) || trap.kind === 'cloud' || !this.sim.secrets.inArea(trap,this.self)) continue;
      if (trap.kind !== 'pit' && trap.by?.team === this.self.team) continue;
      this.evading = trap;
      return;
    }
    for (const e of this.sim.streaks?.effects || []) {
      if (e.team === this.self.team || (e.kind !== 'rain' && e.kind !== 'drone')) continue;
      if (this.self.pos.distanceToSquared(e.pos) < 30 && this.occ.lineOfSight(eye, e.pos)) {
        this.evading = e;
        return;
      }
    }
    for (const g of this.sim.grenades.list) {
      if (!g.alive || g.owner.team === this.self.team || g.type === 'smoke' || g.type === 'flash') continue;
      const d = Math.hypot(g.pos.x - this.self.pos.x, g.pos.z - this.self.pos.z);
      if (d > 6.5 || !this.occ.lineOfSight(eye, g.pos)) continue;
      this.evading = g;
      if (this.bb.lastEvade !== g.id) { this.bb.lastEvade = g.id; this.bb.log('evadeGrenade', { d: Number(d.toFixed(1)) }); }
      return;
    }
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
      const [lo, hi] = this.self.gunFor(id).preferredRange;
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

  // Low cover within reach. Asked every tick: only the low boxes are walked (a list made once).
  lowCoverHere() {
    const p = this.self.pos;
    this.lowBoxes ??= this.occ.boxes.filter((b) => b.kind !== 'net' && b.max.y <= 1.35);
    for (const b of this.lowBoxes) {
      if (b.off) continue;
      const dx = Math.max(b.min.x - p.x, 0, p.x - b.max.x);
      const dz = Math.max(b.min.z - p.z, 0, p.z - b.max.z);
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
    // goals can come from extrapolated enemy positions: keep them on the field
    const bd = this.occ.bounds;
    target = new THREE.Vector3(clamp(target.x, bd.minX + 0.6, bd.maxX - 0.6), 0, clamp(target.z, bd.minZ + 0.6, bd.maxZ - 0.6));
    const res = this.nav.findPath(this.self.pos, target, danger);
    // no route: go straight only when nothing stands in the way (in a maze that would mean
    // walking into a wall); otherwise wait for the next plan
    const open = !res && this.occ.lineOfSight(new THREE.Vector3(this.self.pos.x, 0.9, this.self.pos.z), new THREE.Vector3(target.x, 0.9, target.z));
    this.bb.path = res ? res.points : open ? [target.clone()] : null;
    this.bb.pathIndex = res && res.points.length > 1 ? 1 : 0;
    // long detour around a low obstacle -> go straight and vault/climb it (not when seeking cover)
    if (res && ['flank', 'reposition', 'search'].includes(this.bb.intent)) {
      let len = 0;
      for (let i = 1; i < res.points.length; i++) len += res.points[i].distanceTo(res.points[i - 1]);
      const direct = Math.hypot(target.x - this.self.pos.x, target.z - this.self.pos.z);
      if (len > direct * 1.7 && this.mantleRoute(target)) {
        this.bb.path = [new THREE.Vector3(target.x, 0, target.z)];
        this.bb.pathIndex = 0;
        this.bb.log('mantleRoute');
      }
    }
    this.bb.moveTarget = new THREE.Vector3(target.x, 0, target.z);
    this.lastRepath = this.bb.time;
  }

  preferredRange() {
    const [lo, hi] = this.self.gun.preferredRange;
    return this.self.gun.melee ? 2 : clamp((lo + hi) / 2, 10, 35);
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
    const c = covers.length ? covers[Math.floor(this.rng.next() * covers.length)] : { x: 0, z: 0 };
    return new THREE.Vector3(c.x * 0.6, 0, c.z * 0.6);
  }

  chooseWeapon() {
    const threat = this.threatPos;
    if (!threat) return;
    const d = threat.distanceTo(this.self.pos);
    const cur = this.self.weaponId;
    let want = d > 34 ? 'spring' : d > 24 ? 'pump' : 'auto';
    // hysteresis
    if (cur === 'spring' && d > 26) want = 'spring';
    if (cur === 'auto' && d < 27) want = 'auto';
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
    cmd.grenade = false; cmd.nadeType = -1; cmd.sprint = false; cmd.slide = false;
    cmd.fly = false; cmd.leanL = false; cmd.leanR = false;
    // lamps on dark maps (the weapon light, every second bot also a head lamp); bots never use the laser
    const dark = this.dark ??= isDarkMap(this.sim.map);
    cmd.flash = dark; cmd.head = dark && self.id % 2 === 1; cmd.laser = false;
    this.pickTarget();
    if (!self.alive) { this.perception.update(this.enemy, dt, time); return cmd; }

    this.perception.update(this.enemy, dt, time);
    this.checkGrenades();
    if (bb.targetVisible && !this.wasVisible) {
      this.volley = null;
      this.aim.acquire(bb.lastKnownPos.distanceTo(self.pos), wrapAngle(yawTo(self.pos, bb.lastKnownPos) - self.yaw));
      this.errand = null;
      bb.log('spotted', { d: Number(bb.lastKnownPos.distanceTo(self.pos).toFixed(1)) });
    }
    if (!bb.targetVisible && this.wasVisible) {
      bb.log('lostSight');
      // keep pulling the trigger a moment where the target went behind cover (automatic weapons)
      if (self.weaponId === 'auto' && bb.intent === 'engage' && this.rng.chance(0.55)) this.sprayUntil = time + 0.15 + this.rng.next() * 0.35;
    }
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
      this.maybeThrowGrenade();
      this.chooseErrand();
      this.chooseSecret();
      // quiet moment with a half-empty magazine: reload now rather than in the next fight
      if (!bb.targetVisible && time - bb.lastSeenTime > 2.5 && !self.ammo.isReloading && self.ammo.mag < self.gun.magSize * 0.55 && self.ammo.reserve > 0 && this.rng.chance(0.08)) { self.reload(); bb.log('tacticalReload'); }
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

    if (this.evading) {
      const g = this.evading;
      let ax = self.pos.x - g.pos.x, az = self.pos.z - g.pos.z;
      if (Math.abs(ax)+Math.abs(az)<0.001) ax=1;
      const l = Math.hypot(ax, az);
      ax /= l; az /= l;
      // pick the free escape direction closest to "away"
      for (const rot of [0, 0.6, -0.6, 1.2, -1.2]) {
        const c = Math.cos(rot), s = Math.sin(rot);
        const tx = self.pos.x + (ax * c - az * s) * 4, tz = self.pos.z + (ax * s + az * c) * 4;
        if (!this.occ.blocked(tx, tz, 0.5) && this.occ.lineOfSight(self.eye(), new THREE.Vector3(tx,self.pos.y+1,tz))) {
          const st = steerTo(self, new THREE.Vector3(tx, 0, tz), 0.2);
          cmd.moveX = st.moveX; cmd.moveY = st.moveY;
          break;
        }
      }
      cmd.crouch = false;
      cmd.sprint = true;
      return;
    }

    if (this.errand && !bb.targetVisible) { this.runErrand(dt); return; }

    // jetpack / broom: hop up now and then in a fight, glide down
    if (self.powered('jetpack', bb.time) && bb.intent === 'engage' && bb.time > this.flyUntil + 1.5 && this.rng.chance(dt * 0.35)) this.flyUntil = bb.time + 0.4 + this.rng.next() * 0.7;
    cmd.fly = bb.time < this.flyUntil;
    if (cmd.fly && self.onGround) cmd.jump = true;

    if (bb.intent === 'engage') {
      // strafe while fighting (not with the sniper)
      if (self.weaponId !== 'spring' && !this.inCover) {
        this.strafeTimer -= dt;
        if (this.strafeTimer <= 0) { this.strafeDir = this.rng.chance(0.5) ? 1 : -1; this.strafeTimer = 0.35 + this.rng.next() * 0.7; }
        cmd.moveX = this.strafeDir * 0.8;
      }
      // behind low cover a crouched head is hidden, so nothing can be seen from down there:
      // stand up to shoot, duck to reload, after a near miss and now and then between bursts
      if (this.lowCoverHere()) {
        const t = bb.time;
        if (t > this.duckUntil + 0.6) {
          if (bb.lastNearMiss > t - 0.12 && this.rng.chance(0.5)) this.duckUntil = t + 0.45 + this.rng.next() * 0.6;
          else if (!bb.targetVisible && this.rng.chance(dt * 1.2)) this.duckUntil = t + 0.6 + this.rng.next() * 0.9;
          else if (self.ammo.cooldown > 0.25 && this.rng.chance(0.2)) this.duckUntil = t + Math.min(self.ammo.cooldown, 0.8);
        }
        cmd.crouch = self.ammo.isReloading || t < this.duckUntil;
      } else cmd.crouch = false;
      return;
    }

    // follow path
    if (bb.path && bb.pathIndex < bb.path.length) {
      const wp = bb.path[bb.pathIndex];
      const precise = this.preciseUntil > bb.time;
      const s = steerTo(self, wp, precise ? 0.1 : bb.pathIndex === bb.path.length - 1 ? 0.3 : 0.6);
      if (s.arrived) {
        bb.pathIndex++;
        if (bb.pathIndex >= bb.path.length && bb.cover && Math.hypot(bb.cover.x - self.pos.x, bb.cover.z - self.pos.z) < 1) {
          bb.coverReached++;
          bb.log('coverReached', { x: bb.cover.x, z: bb.cover.z, intent: bb.intent });
        }
      } else { cmd.moveX = s.moveX; cmd.moveY = s.moveY; }
      cmd.crouch = false;
      // blocking-aware auto-mantle: walking into climbable cover -> vault / climb it
      const sp = Math.hypot(self.vel.x, self.vel.z);
      if (Math.hypot(cmd.moveX, cmd.moveY) > 0.5 && sp < 0.6) this.stuckT += dt; else this.stuckT = 0;
      if (this.stuckT > 0.25 && self.mantleProbe) { cmd.jump = true; this.stuckT = 0; bb.log('mantle', { kind: self.mantleProbe.kind }); }
      // A rounded turn can cut the last half metre around a hedge. Recover via
      // the first free grid centre, then follow the corners more closely.
      else if (this.stuckT > 0.42 && !self.mantle && self.onGround) {
        this.stuckT = 0;
        this.preciseUntil = bb.time + 3;
        const route = this.nav.findPath(self.pos,bb.moveTarget || wp);
        if (route) { bb.path = route.points; bb.pathIndex = 0; }
      }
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
          // over low cover: stand up; at the edge of tall cover: lean out toward the side of the peek
          cmd.crouch = false;
          if (!coverLow) {
            const side = -Math.sin(wrapAngle(yawTo(self.pos, this.peekSpot) - self.yaw));
            const k = Math.hypot(this.peekSpot.x - self.pos.x, this.peekSpot.z - self.pos.z);
            if (k > 0.15) { cmd.leanR = side > 0.35; cmd.leanL = side < -0.35; }
          }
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

  // Where the target was `trackDelay` ago and how it was moving then (averaged over 0.15 s, the
  // way people judge motion). The aim follows this, not the live position.
  delayedView(time) {
    const tr = this.bb.track;
    const at = (t) => {
      if (!tr.length) return this.bb.lastKnownPos.clone();
      if (t <= tr[0].t) return new THREE.Vector3(tr[0].x, tr[0].y, tr[0].z);
      for (let i = tr.length - 1; i > 0; i--) {
        const a = tr[i - 1], b = tr[i];
        if (a.t <= t) {
          const k = b.t > a.t ? Math.min(1, (t - a.t) / (b.t - a.t)) : 1;
          return new THREE.Vector3(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k);
        }
      }
      return new THREE.Vector3(tr[0].x, tr[0].y, tr[0].z);
    };
    const t = time - this.aim.trackDelay;
    const pos = at(t);
    const span = tr.length ? Math.min(0.15, t - tr[0].t) : 0;
    const vel = span > 0.04 ? pos.clone().sub(at(t - span)).divideScalar(span).setY(0) : new THREE.Vector3();
    return { pos, vel };
  }

  // A committed volley follows a slightly misjudged line, then corrects
  // across the target. Each bot has an independent, replayable rhythm.
  volleyAim(desired, time, distance) {
    const auto = this.self.weaponId === 'auto', random = this.volleyRng;
    let v = this.volley;
    if (!v || v.target !== this.enemy.id || v.weapon !== this.self.weaponId || time >= v.next) {
      const close = auto && distance < 10;
      const duration = close ? random.range(.68,1.26) : random.range(.38,.76);
      const side = random.chance(.5) ? 1 : -1;
      const width = random.range(.32,1.01) * (1.36 - .65*this.aim.skill);
      v = this.volley = { target:this.enemy.id, weapon:this.self.weaponId, start:time,
        end:time+duration, next:time+duration+(auto ? random.range(.06,.16) : 0),
        offset:side*width, vertical:random.gauss()*.21, phase:random.next()*6.28 };
    }
    const progress = Math.min(1,(time-v.start)/(v.end-v.start));
    const sweep = auto ? 1-1.6*progress : .78;
    desired.yaw += clamp((v.offset*sweep + .13*Math.sin(time*14+v.phase))/Math.max(3,distance),-.23,.23);
    desired.pitch += (v.vertical + .085*Math.sin(time*11+v.phase))/Math.max(3,distance);
  }

  executeAim(dt, time) {
    const self = this.self, bb = this.bb, cmd = this.cmd;
    const eye = self.eye();
    let desired = null;
    let moving = Math.hypot(self.vel.x, self.vel.z) > 0.5;
    const switchAim = this.secretShot ? leadAim(eye, this.secretShot.at, ZERO, self.gun.muzzleVel) : null;   // the ball drops on the way

    if (this.throwPlan) {
      desired = { yaw: this.throwPlan.yaw, pitch: this.throwPlan.pitch };
    } else if (switchAim) {
      desired = switchAim;
    } else if (bb.targetVisible && bb.lastKnownPos) {
      // chest/head point we saw, as perceived a reaction time ago, led by the motion we judged
      const view = this.delayedView(bb.time);
      const aimPt = bb.lastSeenEye.clone().sub(bb.lastKnownPos).add(view.pos);
      aimPt.y = Math.min(aimPt.y, view.pos.y + 1.25);
      desired = leadAim(eye, aimPt, view.vel.multiplyScalar(this.aim.leadScale), self.gun.muzzleVel);
      if (desired && !self.gun.melee && bb.targetConfirmed) this.volleyAim(desired,time,eye.distanceTo(aimPt));
    } else if (this.errand && !(this.errand.kind === 'revive' && this.threatPos && Math.hypot(this.errand.pos.x - self.pos.x, this.errand.pos.z - self.pos.z) < 1.1)) {
      const wp = this.errandPath && this.errandIdx < this.errandPath.length ? this.errandPath[this.errandIdx] : this.errand.pos;
      desired = { yaw: yawTo(self.pos, wp), pitch: -0.08 };
    } else if (this.threatPos && (bb.intent === 'holdAngle' || bb.intent === 'takeCover' || bb.intent === 'reload' || !bb.path || this.errand)) {
      const p = this.threatPos.clone(); p.y = ACTOR.eyeStand * 0.8;
      // waiting without news: the eyes wander a little to the sides of where the enemy should be
      if (!bb.targetVisible && time - bb.lastSeenTime > 1.5) {
        if (time > this.glanceAt) { this.glance = this.glance ? 0 : this.rng.gauss() * 0.45; this.glanceAt = time + (this.glance ? 0.5 + this.rng.next() * 0.6 : 1.4 + this.rng.next() * 2.2); }
      } else this.glance = 0;
      desired = { yaw: yawTo(self.pos, p) + this.glance, pitch: Math.atan2(p.y - eye.y, Math.hypot(p.x - eye.x, p.z - eye.z)) };
    } else if (bb.path && bb.pathIndex < bb.path.length) {
      const wp = bb.path[bb.pathIndex];
      // look where we go, but glance towards the threat side when known
      desired = { yaw: yawTo(self.pos, wp), pitch: 0 };
    }

    if (desired) {
      const r = this.aim.update(self, desired, dt, moving, { pressure: bb.pressure, ads: self.ads });
      cmd.yaw = r.yaw; cmd.pitch = r.pitch;
      this.aimError = r.error;
    } else { cmd.yaw = self.yaw; cmd.pitch = self.pitch * 0.9; this.aimError = 1; }

    if (this.throwPlan) {
      if (this.aimError < 0.06) {
        cmd.grenade = true;
        cmd.nadeType = NADES.indexOf(this.throwPlan.kind || 'splat');
        this.lastThrow = bb.time;
        bb.log('throwGrenade', { kind: this.throwPlan.kind });
        this.throwPlan = null;
      } else if (bb.time > this.throwPlan.until) this.throwPlan = null;
      return;
    }

    // ADS: sniper always when engaging/holding, others at range
    const dist = bb.lastKnownPos ? bb.lastKnownPos.distanceTo(self.pos) : 30;
    const melee = !!self.gun.melee;
    const wantAds = melee ? bb.targetVisible && dist > self.gun.range + 0.5   // blade up while closing in
      : (bb.targetVisible || bb.intent === 'holdAngle') && (self.weaponId === 'spring' || (self.weaponId === 'pump' && dist > 12) || (self.weaponId === 'auto' && dist > 18));
    cmd.aim = wantAds && !bb.path;
    if (bb.intent === 'engage') cmd.aim = wantAds;

    // fire decision: confirmed target, actually visible right now, barrel on target
    // a visible spawn shield (5 s protection) makes shooting pointless -> hold fire; when it drops,
    // react with a human delay instead of firing on the exact frame
    if (this.enemy.shielded(time)) this.shieldReadyAt = this.enemy.shieldUntil + this.perception.cfg.reactionTime * (0.4 + this.rng.next());
    const shieldOk = !this.enemy.shielded(time) && time >= (this.shieldReadyAt ?? 0);
    const pressing = self.weaponId === 'auto' && dist < 21 && !self.sprinting && !this.secretShot;
    if ((bb.intent === 'engage' || pressing) && bb.targetConfirmed && bb.targetVisible && self.ammo.canFire() && shieldOk) {
      // fires once the barrel is roughly on target (humans pull the trigger before perfect alignment)
      // (less skilled shooters pull it earlier and miss more, skilled ones wait for a cleaner picture)
      const automatic = self.weaponId === 'auto';
      const tol = clamp((automatic ? 1.95 : 1.24) / Math.max(dist,1),.018,automatic ? .34 : .18)
        * (1.34 - .5*this.aim.skill);
      const sniperReady = self.weaponId !== 'spring' || self.ads > 0.85;
      if (melee) { if (dist <= self.gun.range + 0.2 && this.aimError < 0.5) cmd.fire = true; }
      else if (this.aimError < tol && sniperReady && (!automatic || time < this.volley?.end)) cmd.fire = true;
    }
    // the last few shots at the spot where the target just disappeared
    if (!bb.targetVisible && time < this.sprayUntil && self.ammo.canFire() && shieldOk && this.aimError < 0.08) cmd.fire = true;
    if (this.secretShot && self.ammo.canFire() && this.aimError < 0.03) cmd.fire = true;
  }
}
