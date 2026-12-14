// Scoring. Co-op (humans vs bots): +100 per elimination, +50 head bonus, rounds won per team
// (team 0 = humans, team 1 = bots). FFA: every elimination is one kill; first to `target` wins.
// Kill feed entries carry ids for colouring.
export const POINTS = { hit: 100, headshotBonus: 50, grenade: 75, roundWin: 1 };

export class Points {
  constructor(nPlayers = 2, { mode = 'coop', target = 20 } = {}) {
    this.mode = mode;
    this.target = target;
    this.score = new Array(nPlayers).fill(0);
    this.kills = new Array(nPlayers).fill(0);
    this.rounds = [0, 0];
    this.round = 1;
    this.winner = -1;
    this.feed = []; // { t, shooter, target, zone, text }
  }

  addPlayer() { this.score.push(0); this.kills.push(0); }

  onHit(shooterId, zone, t, text, targetId = -1) {
    if (shooterId !== targetId) {
      this.score[shooterId] += zone === 'grenade' ? POINTS.grenade : POINTS.hit + (zone === 'head' ? POINTS.headshotBonus : 0);
      this.kills[shooterId]++;
    }
    this.feed.push({ t, shooter: shooterId, target: targetId, zone, text });
    if (this.feed.length > 6) this.feed.shift();
  }

  onRoundWin(team) { if (team === 0 || team === 1) this.rounds[team] += POINTS.roundWin; this.round++; }

  // FFA: next match (scores back to zero)
  newMatch() {
    this.score.fill(0); this.kills.fill(0);
    this.winner = -1; this.round++; this.feed.length = 0;
  }
}
