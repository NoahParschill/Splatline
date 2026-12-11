// Bot aim benchmark: one bot hunts a human who either stands still or strafes (random direction
// changes, like a real player dodging). Hits are counted without eliminating the human, so the
// numbers cover the whole run. Usage: node test/bench/botaim.mjs [difficulty] [seconds] [seeds]
import { Sim } from '../../src/core/Sim.js';
import { TICK_DT } from '../../src/core/Loop.js';
import { Rng } from '../../src/core/Rng.js';

export function botAim({ difficulty = 'normal', seconds = 60, seed = 1, strafe = true } = {}) {
  const sim = new Sim({ seed, difficulty, bots: 1, mode: 'coop' });
  const human = sim.players.find((p) => p.human);
  const bot = sim.players.find((p) => !p.human);
  const rng = new Rng(seed * 7 + 3);
  let hits = 0, firstHitAfterSeen = null, seenAt = null;
  const shotsAt0 = bot.stats.shots;
  // count hits on the human without ending the round
  sim.onHit = ({ target }) => { if (target === human) { hits++; if (firstHitAfterSeen === null && seenAt !== null) firstHitAfterSeen = sim.time - seenAt; } };
  // the human dodges inside an open band of the yard
  human.pos.set(27.5, 0, 10); human.prevPos.copy(human.pos);
  human.shieldUntil = 0;
  const cmd = sim.humanCmd;
  let dir = 1, nextFlip = 0;
  const ctrl = sim.ai[0];
  const N = Math.round(seconds / TICK_DT);
  for (let i = 0; i < N; i++) {
    if (seenAt === null && ctrl.bb.targetVisible) seenAt = sim.time;
    cmd.yaw = Math.PI; cmd.pitch = 0; cmd.moveY = 0;
    if (strafe) {
      if (sim.time >= nextFlip || human.pos.x > 29.2 || human.pos.x < 25.8) {
        dir = human.pos.x > 29.2 ? 1 : human.pos.x < 25.8 ? -1 : -dir;
        nextFlip = sim.time + 0.35 + rng.next() * 0.9;
      }
      cmd.moveX = dir;
    } else cmd.moveX = 0;
    human.shieldUntil = 0;
    sim.step(TICK_DT);
  }
  const shots = bot.stats.shots - shotsAt0;
  return { shots, hits, perShot: hits / Math.max(1, shots), perMin: hits / (seconds / 60), firstHit: firstHitAfterSeen };
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  const difficulty = process.argv[2] || 'normal';
  const seconds = Number(process.argv[3] || 60);
  const seeds = Number(process.argv[4] || 6);
  for (const strafe of [false, true]) {
    let shots = 0, hits = 0, first = [];
    for (let s = 1; s <= seeds; s++) {
      const r = botAim({ difficulty, seconds, seed: s, strafe });
      shots += r.shots; hits += r.hits; if (r.firstHit !== null) first.push(r.firstHit);
    }
    first.sort((a, b) => a - b);
    console.log(`${difficulty} ${strafe ? 'strafing' : 'standing'}: ${hits}/${shots} = ${(100 * hits / Math.max(1, shots)).toFixed(0)} % per shot, ${(hits / (seeds * seconds / 60)).toFixed(1)} hits/min, first hit after spotting median ${first.length ? first[Math.floor(first.length / 2)].toFixed(2) : '-'} s`);
  }
}
