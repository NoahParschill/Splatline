// Honest frame-budget analysis against a target refresh rate (default 144 Hz = 6.94 ms).
export const TARGET_HZ = 144;

export function budgetMs(hz = TARGET_HZ) { return 1000 / hz; }

// stats: output of Perf.stats(); displayHz: measured refresh interval of this display (if known).
export function analyzeBudget(stats, { hz = TARGET_HZ, displayHz = null } = {}) {
  const budget = budgetMs(hz);
  const vsyncCapped = displayHz && displayHz < hz - 2;
  const meets = stats.p95 <= budget * 1.05;
  const cpuHeadroom = budget - stats.cpuP95;
  let verdict;
  if (!stats.n) verdict = 'no samples';
  else if (meets) verdict = `meets ${hz} Hz budget (p95 ${stats.p95.toFixed(2)} ms <= ${budget.toFixed(2)} ms)`;
  else if (vsyncCapped && stats.cpuP95 < budget) verdict = `display refresh is ${displayHz.toFixed(0)} Hz — frames are vsync-capped; CPU work p95 ${stats.cpuP95.toFixed(2)} ms fits the ${hz} Hz budget, but ${hz} FPS cannot be shown on this display`;
  else verdict = `misses ${hz} Hz budget (p95 ${stats.p95.toFixed(2)} ms > ${budget.toFixed(2)} ms)`;
  return {
    targetHz: hz, budgetMs: Number(budget.toFixed(3)),
    fps: Number(stats.fps.toFixed(1)), avgMs: Number(stats.avgMs.toFixed(3)),
    p50: Number(stats.p50.toFixed(3)), p95: Number(stats.p95.toFixed(3)), p99: Number(stats.p99.toFixed(3)),
    cpuAvg: Number(stats.cpuAvg.toFixed(3)), cpuP95: Number(stats.cpuP95.toFixed(3)),
    cpuHeadroomMs: Number(cpuHeadroom.toFixed(3)),
    drawCalls: stats.drawCalls, triangles: stats.triangles,
    displayHz: displayHz ? Number(displayHz.toFixed(1)) : null,
    meets, verdict,
  };
}

// Estimate display refresh rate from rAF intervals (browser only).
export function measureDisplayHz(frames = 90) {
  return new Promise((resolve) => {
    const ts = [];
    const f = (t) => { ts.push(t); if (ts.length < frames) requestAnimationFrame(f); else {
      const d = ts.slice(1).map((v, i) => v - ts[i]).sort((a, b) => a - b);
      resolve(1000 / d[Math.floor(d.length / 2)]);
    } };
    requestAnimationFrame(f);
  });
}
