import test from 'node:test';
import assert from 'node:assert/strict';
import { Rng } from '../../src/core/Rng.js';
import { Sim } from '../../src/core/Sim.js';
import { TICK_DT } from '../../src/core/Loop.js';

test('Rng: same seed -> same sequence, different seed -> different sequence', () => {
  const a = new Rng(42), b = new Rng(42), c = new Rng(43);
  const sa = Array.from({ length: 50 }, () => a.next());
  const sb = Array.from({ length: 50 }, () => b.next());
  const sc = Array.from({ length: 50 }, () => c.next());
  assert.deepEqual(sa, sb);
  assert.notDeepEqual(sa, sc);
  assert.ok(sa.every((v) => v >= 0 && v < 1));
});

test('Sim: identical seed + fixed dt gives bit-identical outcomes (bot vs bot, 90 s)', () => {
  const run = (seed) => { const s = new Sim({ seed, botVsBot: true }); s.run(90 * 60, TICK_DT); return s.report(); };
  const r1 = run(777), r2 = run(777), r3 = run(778);
  assert.deepEqual(r1, r2);
  assert.notDeepEqual(r1.positions, r3.positions);
  assert.ok(r1.shots[0] + r1.shots[1] > 0, 'bots should have fired');
});

test('gameplay code does not use Math.random()', async () => {
  const { readdir, readFile } = await import('node:fs/promises');
  const path = await import('node:path');
  const root = new URL('../../src/', import.meta.url);
  const files = [];
  const walk = async (dir) => {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) await walk(p); else if (p.endsWith('.js')) files.push(p);
    }
  };
  await walk(root.pathname.replace(/^\/([A-Za-z]:)/, '$1'));
  for (const f of files) {
    const src = await readFile(f, 'utf8');
    assert.ok(!/Math\.random\s*\(/.test(src), `${f} uses Math.random()`);
  }
});
