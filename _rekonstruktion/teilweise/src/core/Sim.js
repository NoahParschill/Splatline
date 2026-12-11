/* >>> LUECKE: Zeilen 1-28 fehlen <<< */
}

export class Sim {
  constructor({ seed = 1234, botVsBot = false, difficulty = 'normal', bots = 1, humans = null } = {}) {
    const aiSkill = DIFFICULTY[difficulty].skill;
    this.seed = seed;
    this.rng = new Rng(seed);
    this.events = new Events();
    this.arena = createArena();
    this.occ = this.arena.occluders;
    this.nav = new NavGrid(this.occ);
    this.ballistics = new Ballistics(this.occ, this.events);
    this.grenades = new Grenades(this.occ, this.events, this.rng.fork(11));
    this.spawnRng = this.rng.fork(12);
    this.time = 0;
    this.tick = 0;
    this.botCount = Math.max(1, Math.min(MAX_BOTS, bots | 0));
    this.roundOverAt = -1;
    this.roundStartTime = 0;
    this.audit = [];          // every bot shot: was the target really visible from the muzzle?
    this.bounceChance = BOUNCE_CHANCE;
    this.bounceRng = this.rng.fork(9);
    this.splats = 0;

    const humanList = (humans && humans.length ? humans : [{ name: 'You' }]).slice(0, MAX_HUMANS);
    this.players = humanList.map((h, i) => new Actor({ id: i, team: 0, name: h.name || `Player ${i + 1}`, color: PAINT_COLORS.humans[i], rng: this.rng.fork(i === 0 ? 1 : 40 + i) }));
    const nh = this.players.length;
    for (let i = 0; i < this.botCount; i++) {
      this.players.push(new Actor({ id: nh + i, team: 1, name: BOT_NAMES[i], color: PAINT_COLORS.bots[i], rng: this.rng.fork(i === 0 ? 2 : 20 + i) }));
    }
    this.points = new Points(this.players.length);
    const enemiesOf = (team) => this.players.filter((p) => p.team !== team);
    this.ai = this.players.slice(nh).map((b, i) => new AIController(this, b, enemiesOf(1), this.rng.fork(i === 0 ? 3 : 30 + i), { skill: aiSkill }));
    if (botVsBot) this.ai.unshift(new AIController(this, this.players[0], enemiesOf(0), this.rng.fork(4), { skill: aiSkill }));
    this.squads = [new Squad(0), new Squad(1)];
    for (const c of this.ai) this.squads[c.self.team].add(c);
    this.cmds = new Map();    // human id -> latest command
    for (const p of this.players) if (p.team === 0) this.cmds.set(p.id, emptyCmd());
    this.humanCmd = this.cmds.get(0);
    this._frozenCmd = emptyCmd();

    this.setDifficulty(difficulty);
    this.events.on('hit', (e) => this.onHit(e));
    this.events.on('splat', (e) => { this.splats++; if (e.ball) this.notifyNear(e.point, e.ball); });
    this.startRound();
  }

  controllerFor(actor) { return this.ai.find((c) => c.self === actor); }

  get humans() { return this.players.filter((p) => p.team === 0 && !p.left && !this.controllerFor(p)); }

  // A human joins a running match. Benched until the next round start; returns null when full.
  addHuman(name) {
    const active = this.humans;
    if (active.length >= MAX_HUMANS) return null;
    const used = new Set(active.map((p) => p.color));
    const color = PAINT_COLORS.humans.find((c) => !used.has(c));
    const id = this.players.length;
    const a = new Actor({ id, team: 0, name: name || `Player ${active.length + 1}`, color, rng: this.rng.fork(60 + id) });
    a.bench(this.time);
    a.joining = true;
    const sp = this.arena.spawns.find((s) => s.team === 0);
    a.pos.copy(sp.pos); a.prevPos.copy(sp.pos); a.yaw = sp.yaw;
    this.players.push(a);
    this.points.score.push(0);
    this.cmds.set(id, emptyCmd(a.yaw));
    for (const c of this.ai) if (c.self.team !== a.team) c.enemies.push(a);
    this.events.emit('playerJoin', { actor: a });
    return a;
  }

  // A human leaves: benched for good, its slot (id) stays so ids never shift.
  removeHuman(id) {
    const a = this.players[id];
    if (!a || a.left) return;
    a.left = true;
    a.joining = false;
    if (a.alive) a.bench(this.time);
    this.cmds.delete(id);
    this.roundCheckPending = true;
    this.events.emit('playerLeave', { actor: a });
  }
  get human() { return this.players[0]; }

  setDifficulty(level) {
    const d = DIFFICULTY[level];
    if (!d) return;
    this.difficulty = level;
    for (const c of this.ai) {
      c.aim.skill = d.skill;
      c.aim.turnRate = (240 + 160 * d.skill) * Math.PI / 180;
      c.perception.cfg.reactionTime = d.reaction;
    }
  }

  // Seeded random spawn per actor: free spot, not the one used last time, and (if possible)
  // not in the line of sight of an enemy that has already been placed.
  pickSpawns() {
    const used = new Set();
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
    }
    this.ballistics.clear();
    this.grenades.clear();
    for (const c of this.ai) c.reset();
    this.roundOverAt = -1;
    this.roundStartTime = this.time;
    this.humanCmd.yaw = this.players[0].yaw; this.humanCmd.pitch = 0;
    this.events.emit('roundStart', { round: this.points.round, spawns: this.players.map((p) => p.lastSpawn) });
  }

  aliveCount(team) { let n = 0; for (const p of this.players) if (p.team === team && p.alive) n++; return n; }

  onHit({ target, shooter, zone, point, dir, ball }) {
    if (!target.alive) return;
    if (target.shielded(this.time)) {
      this.events.emit('shieldBlock', { target, shooter, point });
      this.notifyNear(point, ball);
      return;
    }
    if (zone === 'body' && this.bounceRng.chance(this.bounceChance)) {
      // ball bounced without breaking: no elimination, but the target noticed it
      shooter.stats.bounces = (shooter.stats.bounces || 0) + 1;
      this.events.emit('bounce', { target, shooter, point });
      this.notifyNear(point, ball);
      return;
    }
    this.eliminate(target, shooter, zone, point, dir);
  }

  eliminate(target, shooter, zone, point, dir) {
    target.eliminate(this.time);
    shooter.stats.hits++;
    shooter.stats.eliminations++;
    target.splats.push({ point: point.clone(), local: point.clone().sub(target.pos), color: shooter.color, zone });
    const how = zone === 'head' ? ' (head)' : zone === 'grenade' ? ' (grenade)' : '';
    this.points.onHit(shooter.id, zone, this.time, `${shooter.name} ✹ ${target.name}${how}`, target.id);
    this.events.emit('elimination', { target, shooter, zone, point, dir });
    // decided at the end of the tick: hits in the same tick are simultaneous (a trade = both out)
    this.roundCheckPending = true;
  }

  checkRoundEnd() {
    if (this.roundOverAt >= 0) return;
    const a0 = this.aliveCount(0), a1 = this.aliveCount(1);
    if (a0 > 0 && a1 > 0) return;
    const winner = a0 > 0 ? 0 : a1 > 0 ? 1 : -1;
    this.roundOverAt = this.time + ROUND_RESTART_DELAY;
    this.points.onRoundWin(winner);
    this.events.emit('roundEnd', { winner });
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
    for (const { actor, point } of ev.affected) {
      if (!actor.alive) continue;
      if (actor.shielded(this.time)) { this.events.emit('shieldBlock', { target: actor, shooter: ev.owner, point }); continue; }
      this.eliminate(actor, ev.owner, 'grenade', point, point.clone().sub(ev.pos).normalize());
    }
  }

  step(dt) {
    this.time += dt;
    this.tick++;

    // 1. commands
    const cmds = this.players.map((p) => {
      const c = this.controllerFor(p);
/* >>> LUECKE: Zeilen 229-316 fehlen <<< */