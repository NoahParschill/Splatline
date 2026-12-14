// Entry point. Normal mode starts the WebGL game; ?headless=1&seed=1234&ticks=N&bots=1..3 runs the
// simulation only (bot vs bot, no rendering) and publishes metrics to window.__testReport.
// ?autostart=1 skips the start screen (tests).
import { Sim } from './core/Sim.js';
import { TICK_DT } from './core/Loop.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || (params.has('headless') ? 1234 : Date.now() >>> 0));

if (params.get('headless') === '1') {
  const ticks = Number(params.get('ticks') || 3600);
  const bots = Number(params.get('bots') || 1);
  const sim = new Sim({ seed, botVsBot: true, bots, map: params.get('map') || 'yard' });
  const t0 = performance.now();
  // run in chunks so the page stays responsive
  let done = 0;
  const chunk = () => {
    const n = Math.min(2000, ticks - done);
    sim.run(n, TICK_DT);
    done += n;
    if (done < ticks) setTimeout(chunk, 0);
    else {
      const ms = performance.now() - t0;
      window.__testReport = { ...sim.report(), simMs: Number(ms.toFixed(1)), msPerTick: Number((ms / ticks).toFixed(4)) };
      document.body.dataset.ready = '1';
      document.getElementById('status').textContent = JSON.stringify(window.__testReport, null, 2);
    }
  };
  window.__game = { sim, arena: sim.arena, ai: sim.ai, players: sim.players, perf: null, api: { report: () => sim.report() } };
  document.body.classList.add('headless');
  chunk();
} else {
  // Blender-built models (weapons, props); missing ones fall back to the procedural builders
  const { loadModelLib } = await import('./world/ModelLib.js');
  await loadModelLib(['assets/models/weapons.glb', 'assets/models/hangar.glb', 'assets/models/props.glb', 'assets/models/cove.glb', 'assets/models/starship.glb', 'assets/models/shrine.glb', 'assets/models/frost.glb', 'assets/models/market.glb', 'assets/models/stadium.glb', 'assets/models/forest.glb', 'assets/models/museum.glb', 'assets/models/playroom.glb', 'assets/models/drain.glb', 'assets/models/yard.glb', 'assets/models/player.glb','assets/models/sweden.glb', 'assets/models/details.glb','assets/models/manor_extras.glb','assets/models/manor_switches.glb']);
  const { Game } = await import('./Game.js');
  const game = new Game(document.getElementById('app'), {
    seed, quality: params.get('quality') || undefined, autostart: params.get('autostart') === '1',
  });
  // getters: a new match (bot count change) replaces the Sim
  window.__game = {
    get sim() { return game.sim; },
    get arena() { return game.sim.arena; },
    get ai() { return game.sim.ai; },
    get players() { return game.sim.players; },
    perf: game.perf, api: game.api, game,
  };
  game.start();
  document.body.dataset.ready = '1';
}
