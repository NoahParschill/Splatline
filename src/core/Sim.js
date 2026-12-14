import { Kayak } from '../world/Kayak.js';
// Renderer-free, deterministic game simulation (fixed dt + seeded RNG).
// Runs identically in the browser, in headless mode and in Node tests.
// Teams: team 0 = 1..4 humans (or a bot in botVsBot mode), team 1 = 1..6 bots. With teamSize n (1..6)
// team 1 is n bots and team 0 the humans plus bot teammates up to n (6 against 6 = 12 players).
// Humans can join and leave a running match (multiplayer rooms): a joiner enters play at the next
// round start. The map's secrets (switches, passages, traps) are stepped here too (world/Secrets.js).
import { Undercover, slotsFor } from './Undercover.js';
import * as THREE from 'three';
import { Events } from './Events.js';
import { Rng } from './Rng.js';
import { createArena } from '../world/Arena.js';
import { Actor, ACTOR } from '../actor/Actor.js';
import { Ballistics } from '../weapon/Ballistics.js';
import { Grenades, GRENADE, applyNadeEffects } from '../weapon/Grenades.js';
import { NavGrid } from '../ai/Skills.js';
import { AIController } from '../ai/AIController.js';
import { Squad } from '../ai/Squad.js';
import { Points } from '../ui/Points.js';
import { Streaks } from './Streaks.js';

function tags(seed) {
  const names = [...BOT_NAMES, 'vanta','moin','puddle','nixie','Nebel','Toast','fika','Pixxel','SubLime','Mikael','Nori','Lynx','Runa','Wolke','Kyro','Alva','ElCap','Sisu','timo','Fuchs','cherry','flux','tilt','Jelly','Koala','Kivi','Gizmo','Koda'];
  let x=seed|0;
  const rand=n=>((x=(Math.imul(x,1664525)+1013904223)>>>0)>>>8)%n;
  const result=[];
  while(names.length) {
    const tag=names.splice(rand(names.length),1)[0], n=rand(99)+1;
    result.push([tag,tag+n,tag+'_'+n,'[PX]'+tag,tag.toLowerCase()+n,'x'+tag+'x',tag+'.gg','[FI]'+tag][rand(8)].slice(0,12));
  }
  return result;
}
import { PAINT_COLORS, BOT_NAMES, MAX_HUMANS, MAX_BOTS } from '../world/Materials.js';
import { BOUNCE_CHANCE, BLOCK_CHANCE, HEAD_MUL, GRENADE_DAMAGE } from '../weapon/Guns.js';
import { Pickups, POWER } from './Pickups.js';
import { TICK_DT } from './Loop.js';

// Lag compensation: how far back hit volumes are kept, and the most a hit may be rewound.
// 0.5 s covers the adaptive interpolation delay (up to 0.4 s on a jittery link) plus latency;
// much more would let players be hit long after they reached cover.
const LAG_HIST_TICKS = 36;
const LAG_MAX_TICKS = 30;

export const ROUND_RESTART_DELAY = 3;
// Team mode: a teammate standing next to a downed player for REVIVE.time brings them back;
// after REVIVE.bleed s nobody came and they are out for the round.
const NET_CATCHUP = 30;   // online: commands a player may catch up after a hiccup (0.5 s)
export const REVIVE = { time: 3, bleed: 15, reach: 1.7 };
export const ROUND_TIME_LIMIT = 180;
// Free-for-all: 4 slots, 12 on large maps (humans first, bots fill the rest), first to 20 eliminations wins.
export const FFA = { players: 4, largePlayers: 12, target: 20, respawn: 3, joinDelay: 1.5, matchRestart: 6 };
export const ffaSlots = (large) => (large ? FFA.largePlayers : FFA.players);
export const DIFFICULTY = {
  easy: { skill: 0.42, reaction: 0.45 },
  normal: { skill: 0.6, reaction: 0.33 },
  hard: { skill: 0.8, reaction: 0.24 },
};

export function emptyCmd(yaw = 0, pitch = 0) {
  return { moveX: 0, moveY: 0, yaw, pitch, fire: false, aim: false, crouch: false, sprint: false, slide: false, jump: false, reload: false, grenade: false, nadeType: -1, weaponSlot: -1, nextWeapon: false, fly: false, leanL: false, leanR: false, lefty: false, flash: false, head: false, laser: false };
}

export class Sim {
  constructor({ seed = 1234, tagSeed = seed, botVsBot = false, difficulty = 'normal', bots = 1, teamSize = 0, humans = null, mode = 'coop', caseSize = 6, ffaTarget = FFA.target, map = 'yard', hitMode = 'one', powerups = true, revives = true } = {}) {
    const aiSkill = DIFFICULTY[difficulty].skill;
    this.aiSkill = aiSkill;
    this.mode = ['ffa','undercover'].includes(mode) ? mode : 'coop';
    this.caseGame = this.mode === 'undercover' ? new Undercover(this) : null;
    const ffa = this.mode !== 'coop'; // independent spawn slots and public colours
    this.seed = seed;
    this.streaks = new Streaks();
    this.tags = tags(tagSeed);
    this.rng = new Rng(seed);
    this.events = new Events();
    this.arena = createArena(map);
    this.map = this.arena.map;
    this.kayak = this.map === 'sweden' ? new Kayak() : null;
    this.occ = this.arena.occluders;
    this.nav = new NavGrid(this.occ);
    this.secrets = this.arena.secrets ?? null;
    if (this.secrets) this.secrets.onGate = (p, closed) => this.nav.setGate(p.box, closed);
    this.ballistics = new Ballistics(this.occ, this.events);
    if (this.kayak) this.ballistics.onSceneryHit = (a,b,limit) => this.kayak.tryHit(a,b,limit,this.time);
    this.grenades = new Grenades(this.occ, this.events, this.rng.fork(11));
    this.spawnRng = this.rng.fork(12);
    this.time = 0;
    this.tick = 0;
    this.roundOverAt = -1;
    this.matchOverAt = -1;
    this.roundStartTime = 0;
    this.audit = [];          // every bot shot: was the target really visible from the muzzle?
    this.bounceChance = BOUNCE_CHANCE;
    this.bounceRng = this.rng.fork(9);
    this.blockRng = this.rng.fork(11);
    this.splats = 0;
    this.revives = !this.caseGame && revives !== false;
    this.hitMode = hitMode === 'hp' ? 'hp' : 'one';     // one broken ball = out, or 100 HP
    this.pickups = new Pickups(this.arena, this.ffaSpots(), this.rng.fork(13));
    this.pickups.enabled = !this.caseGame && powerups !== false;

    // co-op: humans = team 0 vs bots = team 1. FFA: every player is its own team (team = id).
    // teamSize n (1-6): BRAVO is n bots, ALPHA the humans plus bot teammates up to n; 0 = classic (the
    // humans against `bots` bots). Enemy bots come first in the player list, teammates after them.
    this.slots = this.caseGame ? slotsFor(caseSize) : ffaSlots(this.arena.large);
    const humanList = (humans && humans.length ? humans : [{ name: 'You' }]).slice(0, ffa ? this.slots : MAX_HUMANS);
    this.teamSize = ffa ? 0 : Math.max(0, Math.min(6, teamSize | 0));
    const foes = this.teamSize || Math.max(1, Math.min(MAX_BOTS, bots | 0));
    const mates = this.teamSize ? Math.max(0, this.teamSize - humanList.length) : 0;
    this.botCount = ffa ? this.slots - humanList.length : Math.min(MAX_BOTS, foes + mates);
    this.players = [];
    humanList.forEach((h, i) => {
      const a = new Actor({ id: i, team: ffa ? i : 0, name: h.name || `Player ${i + 1}`, color: this.freeColor(true), kit: this.arena.kit, rng: this.rng.fork(i === 0 ? 1 : 40 + i) });
      a.human = true;
      this.players.push(a);
    });
    this.tags = this.tags.filter(n => !this.players.some(p=>p.name===n));
    const nh = this.players.length;
    for (let i = 0; i < this.botCount; i++) {
      const team = ffa ? nh + i : i < foes ? 1 : 0;
      this.players.push(new Actor({ id: nh + i, team, name: this.tags[i], color: this.freeColor(false), kit: this.arena.kit, rng: this.rng.fork(i === 0 ? 2 : 20 + i) }));
    }
    this.points = new Points(this.players.length, { mode: this.mode, target: ffaTarget });
    const enemiesOf = (actor) => this.players.filter((p) => p.team !== actor.team);
    this.ai = this.players.slice(nh).map((b, i) => new AIController(this, b, enemiesOf(b), this.rng.fork(i === 0 ? 3 : 30 + i), { skill: aiSkill }));
    if (botVsBot) {
      this.ai.unshift(new AIController(this, this.players[0], enemiesOf(this.players[0]), this.rng.fork(4), { skill: aiSkill }));
      this.players[0].human = false;
    }
    this.squads = [];
    for (const c of this.ai) this.squadFor(c.self.team).add(c);
    this.cmds = new Map();    // human id -> latest command
    for (const p of this.players) if (p.human) this.cmds.set(p.id, emptyCmd());
    if (!this.cmds.has(0)) this.cmds.set(0, emptyCmd());
    this.humanCmd = this.cmds.get(0);
    this.netInputs = null;     // Map id -> queued commands, set by the server (Rooms)
    this.acks = new Map();     // id -> seq of the last command simulated
    this.lagHist = null;       // online: recent hit volumes per tick (lag compensation)
    this._frozenCmd = emptyCmd();

    for (const p of this.players) p.ceiling = this.arena.ceiling ?? 14;
    this.setDifficulty(difficulty);
    this.events.on('hit', (e) => this.onHit(e));
    this.ballistics.deflect = (b, a, point) => this.tryDeflect(b, a, point);
    this.events.on('splat', (e) => { this.splats++; if (e.ball) { this.notifyNear(e.point, e.ball); this.secrets?.onSplat(this, e); } });
    // a passage opened: bots on their way somewhere plan again (the way may be shorter now)
    this.events.on('secretOpen', () => { for (const c of this.ai) c.bb.path = null; });
    this.startRound();
  }

  controllerFor(actor) { return this.ai.find((c) => c.self === actor); }

  get ffa() { return this.mode === 'ffa'; }
  get humans() { return this.players.filter((p) => p.human && !p.left); }
  get active() { return this.players.filter((p) => !p.left); }
  // most humans this match takes: all slots in free for all, else the team size (or 4)
  get humanCap() { return (this.ffa || this.caseGame) ? this.slots : this.teamSize ? Math.min(MAX_HUMANS, this.teamSize) : MAX_HUMANS; }

  // A paint colour nobody uses yet: humans take the human palette first, bots the bot palette
  // (past the 4 human colours, free for all with 12 slots, they borrow bot colours).
  freeColor(human) {
    const used = new Set(this.players.filter((p) => !p.left).map((p) => p.color));
    for (const pool of human ? [PAINT_COLORS.humans, PAINT_COLORS.bots] : [PAINT_COLORS.bots, PAINT_COLORS.humans]) {
      const c = pool.find((x) => !used.has(x));
      if (c !== undefined) return c;
    }
    return PAINT_COLORS.bots[0];
  }

  squadFor(team) {
    let s = this.squads.find((q) => q.team === team);
    if (!s) { s = new Squad(team); this.squads.push(s); }
    return s;
  }

  // Adds an actor mid-match (benched until it enters play) and introduces it to every bot.
  _join(a) {
    a.ceiling = this.arena.ceiling ?? 14;
    a.bench(this.time);
    a.joining = true;
    const sp = this.arena.spawns.find((s) => s.team === (this.ffa || this.caseGame ? 0 : a.team));
    a.pos.copy(sp.pos); a.prevPos.copy(sp.pos); a.yaw = sp.yaw;
    this.players.push(a);
    this.points.addPlayer();
    for (const c of this.ai) if (c.self.team !== a.team) c.enemies.push(a);
    if (this.ffa) a.respawnAt = this.time + FFA.joinDelay;   // FFA: straight in; co-op: next round
  }

  // A human joins a running match; returns null when full. A bot makes room for them: in FFA
  // any bot, with a team size a bot teammate.
  addHuman(name) {
    const humans = this.humans;
    if (humans.length >= this.humanCap) return null;
    const full = (this.ffa || this.caseGame) ? this.active.length >= this.slots : this.teamSize && this.active.filter((p) => p.team === 0).length >= this.teamSize;
    if (full) {
      const bots = this.active.filter((p) => !p.human && (this.ffa || this.caseGame || p.team === 0));
      this.removeBot(bots.find((b) => !b.alive) || bots[bots.length - 1]);
    }
    const color = this.freeColor(true);
    const id = this.players.length;
    const a = new Actor({ id, team: this.ffa || this.caseGame ? id : 0, name: name || `Player ${humans.length + 1}`, color, kit: this.arena.kit, rng: this.rng.fork(60 + id) });
    a.human = true;
    this._join(a);
    this.cmds.set(id, emptyCmd(a.yaw));
    this.events.emit('playerJoin', { actor: a });
    if(this.caseGame && this.time-this.roundStartTime<25 && this.roundOverAt<0) this.startRound();
    return a;
  }

  // A human leaves: benched for good, its slot (id) stays so ids never shift. A bot takes over
  // (in FFA, or as a teammate when the match has a team size).
  removeHuman(id) {
    const a = this.players[id];
    if (!a || a.left) return;
    a.left = true;
    a.joining = false;
    if (a.alive) a.bench(this.time);
    this.cmds.delete(id);
    this.roundCheckPending = true;
    this.events.emit('playerLeave', { actor: a });
    if (this.humans.length === 0) return;
    if ((this.ffa || this.caseGame) ? this.active.length < this.slots : this.teamSize && this.active.filter((p) => p.team === 0).length < this.teamSize) this.addBot(0);
  }

  // team: the side of a new bot in team mode (1 = BRAVO, the default; 0 = a teammate of the humans)
  addBot(team = 1) {
    const taken = new Set(this.active.map((p) => p.name));
    const i = Math.max(0, this.tags.findIndex((n) => !taken.has(n)));
    const id = this.players.length;
    const a = new Actor({ id, team: this.ffa || this.caseGame ? id : team, name: this.tags[i], color: this.freeColor(false), kit: this.arena.kit, rng: this.rng.fork(80 + id) });
    this._join(a);
    const enemies = this.players.filter((p) => p !== a && p.team !== a.team);
    const c = new AIController(this, a, enemies, this.rng.fork(90 + id), { skill: this.aiSkill });
    this.ai.push(c);
    this.squadFor(a.team).add(c);
    this.setDifficulty(this.difficulty);
    this.events.emit('playerJoin', { actor: a });
    return a;
  }

  removeBot(a) {
    if (!a || a.left) return;
    a.left = true;
    if (a.alive) a.bench(this.time);
    const c = this.controllerFor(a);
    this.ai = this.ai.filter((x) => x !== c);
    for (const s of this.squads) if (s.members) s.members = s.members.filter((m) => m !== c);
    this.roundCheckPending = true;
    this.events.emit('playerLeave', { actor: a });
  }

  // FFA spawn: free spot, out of sight of everybody alive, as far from them as possible
  // (a little seeded variety among the best three).
  pickFfaSpawn(p, used = new Set()) {
    const eyeAt = (v) => new THREE.Vector3(v.x, ACTOR.eyeStand, v.z);
    const others = this.players.filter((q) => q !== p && q.alive);
    const scored = [...this.arena.spawns, ...this.ffaSpots()]
      .filter((s) => !used.has(s.index) && !this.occ.blocked(s.pos.x, s.pos.z, ACTOR.radius))
      .map((s) => {
        let d = 99, seen = false;
        for (const q of others) {
          d = Math.min(d, Math.hypot(q.pos.x - s.pos.x, q.pos.z - s.pos.z));
          if (!seen && this.occ.lineOfSight(eyeAt(q.pos), eyeAt(s.pos))) seen = true;
        }
        return { s, seen, score: Math.min(d, 20) - (s.index === p.lastSpawn ? 15 : 0) };
      })
      .sort((a, b) => b.score - a.score);
    const hidden = scored.filter((c) => !c.seen);
    const pool = hidden.length ? hidden : scored;
    const pick = pool[Math.floor(this.spawnRng.next() * Math.min(3, pool.length))].s;
    return { pos: pick.pos, yaw: Math.atan2(pick.pos.x, pick.pos.z), index: pick.index };
  }
  // Extra FFA spawn spots all over the field (the base-line spawns are in sight of each other):
  // free ground on a 3 m grid, computed once.
  ffaSpots() {
    if (this._ffaSpots) return this._ffaSpots;
    const out = [];
    const { halfX, halfZ } = this.arena.field;
    for (let x = -halfX + 3; x <= halfX - 3; x += 3) {
      for (let z = -halfZ + 3; z <= halfZ - 3; z += 3) {
        if (this.occ.blocked(x, z, ACTOR.radius + 0.4)) continue;
        out.push({ pos: new THREE.Vector3(x, 0, z), yaw: 0, index: 100 + out.length });
      }
    }
    return (this._ffaSpots = out);
  }
  get human() { return this.players[0]; }

  setDifficulty(level) {
    const d = DIFFICULTY[level];
    if (!d) return;
    this.difficulty = level;
    for (const c of this.ai) {
      c.aim.setSkill(d.skill);
      c.perception.cfg.reactionTime = d.reaction;
    }
  }

  // Seeded random spawn per actor: free spot, not the one used last time, and (if possible)
  // not in the line of sight of an enemy that has already been placed.
  pickSpawns() {
    const used = new Set();
    if (this.ffa || this.caseGame) {
      const out = new Map();
      for (const p of this.active) { const sp = this.pickFfaSpawn(p, used); used.add(sp.index); out.set(p, sp); }
      return out;
    }
    const placed = [];
    const eyeAt = (p) => new THREE.Vector3(p.x, ACTOR.eyeStand, p.z);
    const out = new Map();
    for (const team of [0, 1]) {
      for (const p of this.players.filter((q) => q.team === team && !q.left)) {
        const all = this.arena.spawns.filter((s) => s.team === team);
        const free = all.filter((s) => !used.has(s.index) && !this.occ.blocked(s.pos.x, s.pos.z, ACTOR.radius));
        const cands = free.filter((s) => s.index !== p.lastSpawn);
        const safe = cands.filter((s) => placed.every((q) => q.team === team || !this.occ.lineOfSight(eyeAt(q.pos), eyeAt(s.pos))));
        const pool = safe.length ? safe : cands.length ? cands : free.length ? free : all;
        const sp = pool[Math.floor(this.spawnRng.next() * pool.length)];
        used.add(sp.index);
        placed.push({ team, pos: sp.pos });
        out.set(p, sp);
      }
    }
    return out;
  }

  startRound() {
    const spawns = this.pickSpawns();
    for (const p of this.players) {
      if (p.left) continue;
      p.spawn(spawns.get(p), this.time);
      p.joining = false;
      p.respawnAt = 0;
    }
    this.ballistics.clear();
    this.grenades.clear();
    this.streaks.reset(this.players, this.ffa || !this.tick);
    this.secrets?.reset();
    this.pickups.reset(this.time);
    this.caseGame?.start();
    for (const c of this.ai) c.reset();
    this.roundOverAt = -1;
    this.roundStartTime = this.time;
    for (const [id, c] of this.cmds) { c.yaw = this.players[id].yaw; c.pitch = 0; }
    this.matchOverAt = -1;
    this.events.emit('roundStart', { round: this.points.round, spawns: this.players.map((p) => p.lastSpawn) });
  }

  aliveCount(team) { let n = 0; for (const p of this.players) if (p.team === team && p.alive) n++; return n; }

  onHit({ target, shooter, zone, point, dir, ball }) {
    if (!target.alive) return;
    if (target.shielded(this.time)) {
      this.events.emit('shieldBlock', { target, shooter, point });
      if (ball) this.notifyNear(point, ball);
      return;
    }
    if (this.hitMode === 'hp' || target.armor > 0) {
      if (!this.damage(target, shooter, zone, point, dir, ball)) return;
    } else if (zone === 'body' && this.bounceRng.chance(this.bounceChance)) {
      // ball bounced without breaking: no elimination, but the target noticed it
      shooter.stats.bounces = (shooter.stats.bounces || 0) + 1;
      this.events.emit('bounce', { target, shooter, point });
      this.notifyNear(point, ball);
      return;
    }
    this.eliminate(target, shooter, zone, point, dir);
  }

  // Armour and the 100 HP mode. Returns true when the hit takes the target out.
  damage(target, shooter, zone, point, dir, ball) {
    const g = ball?.gun || shooter.gunFor(shooter.weaponId);
    let amount = zone === 'grenade' ? GRENADE_DAMAGE : (g?.damage ?? 100) * (zone === 'head' ? HEAD_MUL : 1);
    if (this.hitMode === 'one') {          // armour stops one whole hit
      target.armor = 0;
      this.events.emit('armorBreak', { target, shooter, point });
      if (ball) this.notifyNear(point, ball);
      return false;
    }
    const soak = Math.min(target.armor, amount);
    target.armor -= soak; amount -= soak;
    target.hp -= amount;
    target.lastDamage = this.time;
    if (shooter !== target) shooter.stats.damage = (shooter.stats.damage || 0) + amount + soak;
    if (target.hp > 0.5) {
      this.events.emit('damage', { target, shooter, zone, point, amount: Math.round(amount + soak), hp: Math.round(target.hp), armor: Math.round(target.armor) });
      if (ball) this.notifyNear(point, ball);
      const c = this.controllerFor(target);
      if (c) c.perception.onIncoming(point, dir || new THREE.Vector3(), this.time);
      return false;
    }
    target.hp = 0;
    return true;
  }

  // Power-up taken (see Pickups).
  givePower(a, type, spot) {
    const t = this.time;
    if (type === 'armor') a.armor = POWER.armor;
    else if (type === 'supply') {
      for (const w of Object.values(a.weapons)) w.reset();
      for (const k of Object.keys(a.nades)) a.nades[k] = Math.max(a.nades[k], 2);
      a.hp = Math.max(a.hp, Math.min(100, a.hp + 50));
    } else a.power[type] = t + POWER[type];
    this.events.emit('pickup', { actor: a, type, spot: spot.id });
  }

  // Team mode: downed players next to a teammate come back; the others bleed out.
  stepRevives(dt) {
    for (const p of this.players) {
      if (!p.downed || p.left) continue;
      if (this.time >= p.downUntil || this.roundOverAt >= 0) { p.downed = false; p.reviveT = 0; this.events.emit('bleedOut', { actor: p }); continue; }
      let helper = null;
      for (const q of this.players) {
        if (q === p || !q.alive || q.team !== p.team) continue;
        if (Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) < REVIVE.reach && Math.abs(q.pos.y - p.pos.y) < 1.2) { helper = q; break; }
      }
      p.reviver = helper ? helper.id : -1;
      if (helper) p.reviveT += dt; else p.reviveT = Math.max(0, p.reviveT - dt * 2);
      if (p.reviveT >= REVIVE.time) {
        p.revive(this.time);
        helper.stats.revives = (helper.stats.revives || 0) + 1;
        const c = this.controllerFor(p); if (c) c.reset();
        const cmd = this.cmds.get(p.id); if (cmd) { cmd.yaw = p.yaw; cmd.pitch = 0; }
        this.events.emit('revive', { actor: p, by: helper });
      }
    }
  }

  eliminate(target, shooter, zone, point, dir) {
    const friendly=this.caseGame?.friendly(target,shooter);
    this.caseGame?.witness(target, shooter, zone);
    this.streaks.score(target,shooter,this);
    target.eliminate(this.time);
    if (this.revives && !this.ffa && this.aliveCount(target.team) > 0) { target.downed = true; target.downUntil = this.time + REVIVE.bleed; target.reviveT = 0; }
    if (shooter !== target && !friendly) {
      if (zone !== 'trap') shooter.stats.hits++;
      shooter.stats.eliminations++;
    }
    target.splats.push({ point: point.clone(), local: point.clone().sub(target.pos), color: shooter.color, zone });
    const how = zone === 'head' ? ' (head)' : zone === 'grenade' ? ' (grenade)' : zone === 'trap' ? ' (trap)' : '';
    if(!friendly) this.points.onHit(shooter.id, zone, this.time, `${shooter.name} ✹ ${target.name}${how}`, target.id);
    this.events.emit('elimination', { target, shooter, zone, point, dir, friendly });
    if(friendly)this.caseGame.penalty(shooter,target);
    if (this.ffa) {
      target.respawnAt = this.time + FFA.respawn;
      if (this.matchOverAt < 0 && this.points.kills[shooter.id] >= this.points.target) {
        this.matchOverAt = this.time + FFA.matchRestart;
        this.points.winner = shooter.id;
        for (const p of this.players) if (p.alive) p.bench(this.time);
        this.events.emit('matchEnd', { winner: shooter, kills: [...this.points.kills] });
      }
      return;
    }
    // decided at the end of the tick: hits in the same tick are simultaneous (a trade = both out)
    this.roundCheckPending = true;
  }

  // FFA: bring eliminated (or newly joined) players back in after their delay.
  respawnDue() {
    if (this.matchOverAt >= 0) return;
    for (const p of this.players) {
      if (p.alive || p.left || !(p.respawnAt > 0) || this.time < p.respawnAt) continue;
      p.spawn(this.pickFfaSpawn(p), this.time);
      p.respawnAt = 0;
      p.joining = false;
      const c = this.controllerFor(p);
      if (c) c.reset();
      const cmd = this.cmds.get(p.id);
      if (cmd) { cmd.yaw = p.yaw; cmd.pitch = 0; }
      this.events.emit('respawn', { actor: p });
    }
  }

  checkRoundEnd() {
    if (this.ffa || this.caseGame || this.roundOverAt >= 0) return;
    const a0 = this.aliveCount(0), a1 = this.aliveCount(1);
    if (a0 > 0 && a1 > 0) return;
    const winner = a0 > 0 ? 0 : a1 > 0 ? 1 : -1;
    this.roundOverAt = this.time + ROUND_RESTART_DELAY;
    this.points.onRoundWin(winner);
    this.events.emit('roundEnd', { winner });
  }

  // A trap (world/Secrets.js) takes a player out, credited to whoever hit its switch. False when a
  // shield saved them.
  trapKill(target, shooter, point) {
    if (target.shielded(this.time)) { this.events.emit('shieldBlock', { target, shooter, point }); return false; }
    this.eliminate(target, shooter, 'trap', point, new THREE.Vector3(0, -1, 0));
    return true;
  }

  // A burst / cloud trap goes off like a splat / smoke grenade of the one who hit its switch.
  trapBurst(trap, shooter) {
    const g = { id: this.grenades.nextId++, owner: shooter, type: trap.kind === 'cloud' ? 'smoke' : 'splat', color: shooter.color, pos: trap.pos.clone() };
    this.grenades.burst(g, this.players, (ev) => this.onBurst(ev));
  }

  // Enemy paint passing close to a bot raises its pressure (observable information).
  notifyNear(pos, ball) {
    for (const c of this.ai) {
      if (ball.owner === c.self || ball.owner.team === c.self.team || !c.self.alive) continue;
      if (pos.distanceTo(c.self.eye()) < 2.6) c.perception.onIncoming(pos, ball.vel, this.time);
    }
  }

  onBurst(ev) {
    for (const s of ev.splats) this.events.emit('splat', { ball: null, point: s.point, normal: s.normal, box: s.box, color: ev.color, grenade: true });
    for (const c of this.ai) if (c.self.team !== ev.owner.team) c.perception.onSound(ev.pos, GRENADE.loudness, this.time);
    applyNadeEffects(ev, this.time);
    for (const { actor, point } of ev.affected) {
      if (!actor.alive) continue;
      if (actor.shielded(this.time)) { this.events.emit('shieldBlock', { target: actor, shooter: ev.owner, point }); continue; }
      const dir = point.clone().sub(ev.pos).normalize();
      if ((this.hitMode === 'hp' || actor.armor > 0) && !this.damage(actor, ev.owner, 'grenade', point, dir, null)) continue;
      this.eliminate(actor, ev.owner, 'grenade', point, dir);
    }
  }

  step(dt) {
    this.time += dt;
    this.kayak?.tick(this.time);
    this.tick++;
    if (this.occ.doors.length) this.occ.updateDoors(this.players);

    if(this.caseGame && this.roundOverAt>=0){
      if(this.time>=this.roundOverAt)this.startRound();
      return;
    }
    // 1. commands
    const cmds = this.players.map((p) => {
      const c = this.controllerFor(p);
      if (c && c.frozen) { const f = (c.frozenCmd ??= emptyCmd()); f.yaw = p.yaw; f.pitch = p.pitch; return f; }   // one per bot: each keeps its own view
      return c ? c.update(dt, this.time) : (this.cmds.get(p.id) || this._frozenCmd);
    });

    // 2. actors (online humans run their own queued commands, see tickQueued)
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      if (this.netInputs && p.human) { this.tickQueued(p, dt); continue; }
      this.tickActor(p, cmds[i], dt);
    }
    for (const h of this.cmds.values()) { h.scan = h.drone = h.rain = h.intercept = false; h.jump = false; h.reload = false; h.nextWeapon = false; h.weaponSlot = -1; h.grenade = false; h.nadeType = -1; h.slide = false; }

    // 3. projectiles and grenades
    if (this.lagHist) this._recordLagHistory();
    this.ballistics.step(dt, this.players);
    for (const b of this.ballistics.balls) {
      if (!b.alive) continue;
      for (const c of this.ai) {
        if (b.owner.team === c.self.team || !c.self.alive) continue;
        b.warned ??= new Set();
        if (!b.warned.has(c.self.id) && b.pos.distanceTo(c.self.eye()) < 2.2) { b.warned.add(c.self.id); c.perception.onIncoming(b.pos, b.vel, this.time); }
      }
    }
    this.grenades.step(dt, this.players, (ev) => this.onBurst(ev));
    this.streaks.step(this,dt);
    this.secrets?.step(this);
    this.pickups.step(this.time, this.players, (a, type, spot) => this.givePower(a, type, spot));
    if (this.revives && !this.ffa) this.stepRevives(dt);
    for (const s of this.squads) s.share(this.time);
    if (this.roundCheckPending) { this.roundCheckPending = false; this.checkRoundEnd(); }

    if (this.caseGame) { this.caseGame.tick(); return; }
    // 4. FFA: respawns, match restart after a win
    if (this.ffa) {
      this.respawnDue();
      if (this.matchOverAt > 0 && this.time >= this.matchOverAt) { this.points.newMatch(); this.startRound(); }
      return;
    }
    // 4. rounds (team wiped -> 3 s -> new round; stalemate -> time limit)
    if (this.roundOverAt < 0 && this.time - this.roundStartTime > ROUND_TIME_LIMIT) {
      this.roundOverAt = this.time + ROUND_RESTART_DELAY;
      this.points.onRoundWin(-1);
      this.events.emit('roundEnd', { winner: -1, timeout: true });
    }
    if (this.roundOverAt > 0 && this.time >= this.roundOverAt) this.startRound();
  }

  fire(actor, shot) {
    const ctrl = this.controllerFor(actor);
    if (ctrl && !ctrl.secretShot && !ctrl.perception.canSee(ctrl.enemy)) {   // (a bot shooting at a switch has no enemy in sight)
      // trigger-pull re-check from the bot's current eye: target slipped out of sight this tick -> hold fire
      actor.ammo.mag++; actor.ammo.cooldown = 0; actor.stats.shots--;
      return;
    }
    if (shot.melee) { this.swing(actor, shot); return; }
    const rewind = actor.netView && this.lagHist ? this.rewindFor(actor.netView) : null;
    const spawn = (dir) => { const b = this.ballistics.spawn(actor, shot.origin, dir, shot.speed, actor.color); if (rewind) b.rewind = rewind; return b; };
    const ball = spawn(shot.dir);
    const extra = shot.pellets ? shot.pellets.map((dir) => ({ dir, ball: spawn(dir) })) : null;   // pellet shotgun
    this.caseGame?.talk.observeShot(actor,shot.dir);
    this.events.emit('shot', { actor, origin: shot.origin, dir: shot.dir, ball, extra });
    // sound for the other side's bots
    for (const c of this.ai) if (c.self.team !== actor.team) c.perception.onSound(actor.pos, actor.gun.sound, this.time);
    // independent audit of bot shots: is the line from the muzzle to any target probe point clear?
    if (ctrl && !ctrl.secretShot) {
      const target = ctrl.enemy;
      const h = target.bodyHeight;
      let clear = false;
      for (const y of [h - 0.14, h * 0.62, h * 0.3]) {
        if (this.occ.lineOfSight(shot.origin, new THREE.Vector3(target.pos.x, target.pos.y + y, target.pos.z))) { clear = true; break; }
      }
      this.audit.push({ t: Number(this.time.toFixed(3)), shooter: actor.id, weapon: actor.weaponId, losClear: clear, targetAlive: target.alive });
      if (this.audit.length > 5000) this.audit.shift();
    }
  }

  // ---- energy blade --------------------------------------------------------------------------
  // A swing hits the nearest enemy in front (range / arc of the blade) that is in plain view.
  swing(actor, shot) {
    const g = actor.gun, cosArc = Math.cos(g.arc * Math.PI / 180), c = new THREE.Vector3(), to = new THREE.Vector3();
    let best = null, bestD = Infinity;
    for (const t of this.players) {
      if (t === actor || !t.alive || t.team === actor.team) continue;
      c.set(t.pos.x, t.pos.y + t.bodyHeight * 0.6, t.pos.z);
      const d = c.distanceTo(shot.origin);
      if (d > g.range + 0.35 || d >= bestD) continue;
      to.copy(c).sub(shot.origin).normalize();
      if (to.dot(shot.dir) < cosArc && d > 0.9) continue;
      if (!this.occ.lineOfSight(shot.origin, c)) continue;
      best = t; bestD = d;
    }
    let hit = false, blocked = false;
    if (best) {
      const point = new THREE.Vector3(best.pos.x, best.pos.y + best.bodyHeight * 0.6, best.pos.z);
      if (this.blocks(best, shot.dir)) {
        blocked = true;
        this.events.emit('deflect', { actor: best, point, dir: shot.dir.clone().negate(), speed: 0, clash: true });
      } else {
        hit = true;
        this.onHit({ target: best, shooter: actor, zone: 'melee', point, dir: shot.dir.clone(), ball: null });
      }
    }
    this.events.emit('swing', { actor, hit, blocked });
    for (const ctl of this.ai) if (ctl.self.team !== actor.team) ctl.perception.onSound(actor.pos, g.sound, this.time);
  }

  // Does `target` block something coming along `dir`? Blade up, facing it, and BLOCK_CHANCE.
  blocks(target, dir) {
    if (!target.blocking) return false;
    if (dir.dot(target.forward(new THREE.Vector3())) > -0.3) return false;
    return this.blockRng.chance(BLOCK_CHANCE);
  }

  // Ballistics hook: a ball reaching a blocking actor flies off again (owned by the blocker).
  tryDeflect(b, a, point) {
    const dir = b.vel.clone().normalize();
    if (!this.blocks(a, dir)) return false;
    const out = dir.negate().lerp(a.forward(new THREE.Vector3()), 0.35);
    out.x += (this.blockRng.next() - 0.5) * 0.5; out.y += (this.blockRng.next() - 0.3) * 0.25; out.z += (this.blockRng.next() - 0.5) * 0.5;
    out.normalize();
    const speed = b.vel.length() * 0.85;
    b.vel.copy(out).multiplyScalar(speed);
    b.pos.copy(point).addScaledVector(out, 0.2);
    b.owner = a; b.rewind = null; b.color = a.color; b.life = 0;
    this.events.emit('deflect', { actor: a, point: point.clone(), dir: out.clone(), speed, ball: b });
    return true;
  }

  // ---- lag compensation (online) ------------------------------------------------------------
  // Remote players are shown 100-400 ms in the past on every client. So that a ball hits what
  // its shooter actually saw, the server keeps every actor's hit volumes for the last ticks, and
  // a ball fired by an online human is tested against each target as that human was showing it
  // (at most LAG_MAX_TICKS = 0.5 s back, so nobody gets hit long after reaching cover).
  enableLagCompensation() {
    this.lagHist = { size: LAG_HIST_TICKS, ring: new Array(LAG_HIST_TICKS).fill(null) };
    this.ballistics.volumesAt = (actor, lag) => this.volumesAt(actor, lag);
  }

  // State of every actor at the end of this tick, on the same timeline as the snapshot 'ts'.
  _recordLagHistory() {
    const rows = new Map();
    for (const p of this.players) {
      if (p.left) continue;
      const ack = p.human && this.acks.has(p.id) ? this.acks.get(p.id) : undefined;
      rows.set(p.id, { ts: ack !== undefined ? ack * TICK_DT : this.time, alive: p.alive, hv: p.hitVolumes() });
    }
    this.lagHist.ring[this.tick % this.lagHist.size] = { tick: this.tick, rows };
  }

  // view: Map target id -> the time (on that target's own timeline) the shooter was showing.
  // Returns Map target id -> how many ticks to look back for that target.
  rewindFor(view) {
    const h = this.lagHist, out = new Map();
    for (const [id, vts] of view) {
      // walk back from the newest recorded tick to the state whose time is closest to vts
      let lag = 0, newerTs = Infinity;
      for (let back = 1; back <= LAG_MAX_TICKS; back++) {
        const e = h.ring[(((this.tick - back) % h.size) + h.size) % h.size];
        if (!e || e.tick !== this.tick - back) break;
        const row = e.rows.get(id);
        if (!row) break;
        if (newerTs === Infinity) newerTs = row.ts + TICK_DT;   // the current tick, not recorded yet
        if (row.ts <= vts + 1e-6) { lag = newerTs - vts < vts - row.ts ? back - 1 : back; break; }
        lag = back;
        newerTs = row.ts;
      }
      if (lag > 0) out.set(id, lag);
    }
    return out;
  }

  // Hit volumes of `actor` `lag` ticks ago; null = use the current ones, false = it was out then.
  volumesAt(actor, lag) {
    const h = this.lagHist;
    if (!h || !(lag > 0)) return null;
    const t = this.tick - lag;
    const e = h.ring[((t % h.size) + h.size) % h.size];
    if (!e || e.tick !== t) return null;
    const row = e.rows.get(actor.id);
    if (!row) return null;
    return row.alive ? row.hv : false;
  }

  tickActor(p, cmd, dt) {
    if(this.caseGame) cmd=this.caseGame.command(p,cmd);
    const shot = p.tick(cmd, dt, this.occ, this.time);
    this.streaks.use(this,p,cmd);
    if (shot) this.fire(p, shot);
    if (p.throwRequest) {
      // second line of defence (online): never more throws than the cooldown allows
      if (this.netInputs && p.human) {
        const t = this.time;
        p.acThrows = (p.acThrows || []).filter((x) => t - x < 10);
        if (p.acThrows.length >= 9) { p.throwRequest = null; this.events.emit('cheat', { actor: p, reason: 'grenade rate', weight: 2 }); return; }
        p.acThrows.push(t);
      }
      this.grenades.spawn(p, p.throwRequest.origin, p.throwRequest.vel, p.throwRequest.type);
      for (const c of this.ai) if (c.self.team !== p.team) c.perception.onSound(p.pos, 18, this.time);
    }
  }

  // Online play: every command a client sends is simulated exactly once, in order, with the same
  // dt the client predicted it with — so the server position after command N is exactly what the
  // client predicted for N, however bursty the network is. Normally one command per tick; when a
  // backlog builds up (a network hiccup delivered several at once) up to 3, to catch up quickly
  // without a visible jump. No command queued = the player waits (nothing is invented).
  // Anti-cheat: a time budget (one tick of credit per server tick, at most NET_CATCHUP saved up)
  // makes sure nobody is simulated faster than real time, however many commands they send.
  tickQueued(p, dt) {
    p.netBudget = Math.min(NET_CATCHUP, (p.netBudget ?? 1) + 1);
    const q = this.netInputs.get(p.id);
    if (!q || !q.length) return;
    if (q.length > 90) q.splice(0, q.length - 30);   // client far ahead (tab was frozen): drop
    const n = Math.min(Math.floor(p.netBudget), q.length > 8 ? 3 : q.length > 3 ? 2 : 1);
    for (let k = 0; k < n && q.length; k++) {
      p.netBudget--;
      const { s, cmd, v } = q.shift();
      this.acks.set(p.id, s);
      p.netView = v || null;        // what this player was showing of the others (lag comp)
      this.tickActor(p, cmd, dt);
      p.netView = null;
    }
  }

  run(ticks, dt) { for (let i = 0; i < ticks; i++) this.step(dt); }

  report() {
    const bots = this.ai.map((c) => ({
      id: c.self.id,
      intent: c.bb.intent,
      flanks: c.bb.flankCount,
      coverReached: c.bb.coverReached,
      weaponSwitches: c.bb.weaponSwitches,
      mantles: c.self.stats.mantles,
      grenades: c.self.stats.grenades,
      intents: [...new Set(c.bb.events.filter((e) => e.type === 'intent').map((e) => e.to))],
    }));
    return {
      seed: this.seed, ticks: this.tick, time: Number(this.time.toFixed(2)),
      score: this.points.score, rounds: this.points.rounds, round: this.points.round,
      shots: this.players.map((p) => p.stats.shots), hits: this.players.map((p) => p.stats.hits),
      splats: this.splats,
      auditShots: this.audit.length, auditViolations: this.audit.filter((a) => !a.losClear).length,
      bots,
      positions: this.players.map((p) => [Number(p.pos.x.toFixed(3)), Number(p.pos.z.toFixed(3))]),
    };
  }
}
