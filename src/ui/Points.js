// Scoring: +100 per elimination (one broken ball = out in paintball), +50 head bonus,
// rounds are won per team (team 0 = you, team 1 = bots). Kill feed entries carry ids for colouring.
export const POINTS = { hit: 100, headshotBonus: 50, grenade: 75, roundWin: 1 };

export class Points {
  constructor(nPlayers = 2) {
    this.score = new Array(nPlayers).fill(0);
    this.rounds = [0, 0];
    this.round = 1;
    this.feed = []; // { t, shooter, target, zone, text }
  }

  onHit(shooterId, zone, t, text, targetId = -1) {
    this.score[shooterId] += zone === 'grenade' ? POINTS.grenade : POINTS.hit + (zone === 'head' ? POINTS.headshotBonus : 0);
    this.feed.push({ t, shooter: shooterId, target: targetId, zone, text });
    if (this.feed.length > 6) this.feed.shift();
  }

  onRoundWin(team) { if (team === 0 || team === 1) this.rounds[team] += POINTS.roundWin; this.round++; }
}
