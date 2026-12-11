// Headless benchmark / balance report: bot-vs-bot matches over several seeds.
// Usage: npm run bench [-- minutes] [--team=6] [--bots=3] [--map=cove] [--seeds=4]
//   --team=n: n against n bots (6 = 12 bots in play); --bots=n: the classic 1 bot + n; --map: any map id.
import { Sim } from '../../src/core/Sim.js';
import { TICK_DT } from '../../src/core/Loop.js';

const opt = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const minutes = Number(process.argv.slice(2).find((a) => !a.startsWith('--')) || 3);
const seeds = [1, 2, 3, 4, 5, 6, 7, 8].slice(0, Number(opt('seeds', 8)));
const config = { teamSize: Number(opt('team', 0)), bots: Number(opt('bots', 1)), map: opt('map', 'yard') };
let botsInPlay = 0, shots = 0, hits = 0, rounds = 0, violations = 0, flanks = 0, cover = 0, ms = 0, ticks = 0;
for (const seed of seeds) {
  const sim = new Sim({ seed, botVsBot: true, ...config });
  const t0 = performance.now();
  sim.run(minutes * 60 * 60, TICK_DT);
  ms += performance.now() - t0;
  ticks += sim.tick;
  const r = sim.report();
  botsInPlay = sim.ai.length;
  shots += r.shots[0] + r.shots[1]; hits += r.hits[0] + r.hits[1]; rounds += r.round - 1;
  violations += r.auditViolations;
  for (const b of r.bots) { flanks += b.flanks; cover += b.coverReached; }
}
const out = {
  seeds: seeds.length, minutesEach: minutes, ...config, botsInPlay,
  shots, hits, hitRate: Number((hits / Math.max(1, shots)).toFixed(3)),
  roundsPlayed: rounds, avgRoundSeconds: Number(((seeds.length * minutes * 60) / Math.max(1, rounds)).toFixed(1)),
  flanks, coverReached: cover, wallShotViolations: violations,
  simMsPerTick: Number((ms / ticks).toFixed(4)),
};
console.log(JSON.stringify(out, null, 2));
