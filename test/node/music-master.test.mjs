import test from 'node:test';
import assert from 'node:assert/strict';
import { drumKit, impulse } from '../../src/core/MusicMaster.js';

// a stand-in for the audio context: only buffers are needed to render the kit and the room
const ctx = {
  sampleRate: 44100,
  createBuffer(channels, length, sampleRate) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { length, sampleRate, numberOfChannels: channels, getChannelData: (i) => data[i] };
  },
};
// share of a signal's energy above a frequency (a one-pole split: rough, but tells low from high)
function highShare(d, f, sr = ctx.sampleRate) {
  const a = Math.exp(-2 * Math.PI * f / sr);
  let low = 0, all = 0, hi = 0;
  for (const x of d) { low = (1 - a) * x + a * low; hi += (x - low) ** 2; all += x * x; }
  return hi / all;
}

test('music master: the drum kit is normalised, the kick sits low and the hats high', () => {
  const kit = drumKit(ctx);
  for (const [name, buf] of Object.entries(kit)) {
    const d = buf.getChannelData(0);
    const peak = d.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    assert.ok(Math.abs(peak - 1) < 1e-6, `${name} peak ${peak}`);
    assert.ok(d.every(Number.isFinite), name);
  }
  assert.ok(highShare(kit.kick.getChannelData(0), 400) < 0.1, 'kick energy is low');
  assert.ok(highShare(kit.hat.getChannelData(0), 1000) > 0.8, 'hat energy is high');
  assert.ok(highShare(kit.snare.getChannelData(0), 1000) > 0.25, 'snare has its wires');
  // the closed hat dies away fast, the open one rings
  const tail = (d) => d.subarray(Math.floor(0.08 * ctx.sampleRate)).reduce((s, v) => s + v * v, 0);
  assert.ok(tail(kit.open.getChannelData(0)) > 20 * tail(kit.hat.getChannelData(0)));
});

test('music master: the room is stereo, decorrelated, of unit energy and decays', () => {
  const ir = impulse(ctx, 2);
  assert.equal(ir.numberOfChannels, 2);
  assert.equal(ir.length, 2 * ctx.sampleRate);
  const L = ir.getChannelData(0), R = ir.getChannelData(1);
  let ll = 0, rr = 0, lr = 0;
  for (let i = 0; i < L.length; i++) { ll += L[i] * L[i]; rr += R[i] * R[i]; lr += L[i] * R[i]; }
  assert.ok(Math.abs(ll - 1) < 1e-3 && Math.abs(rr - 1) < 1e-3, `energy ${ll} ${rr}`);
  assert.ok(Math.abs(lr) < 0.2, `correlation ${lr}`);
  const part = (a, b) => L.subarray(a * ctx.sampleRate, b * ctx.sampleRate).reduce((s, v) => s + v * v, 0);
  assert.ok(part(0, 0.2) > 30 * part(1.2, 1.4), 'the tail falls off');
  assert.equal(L[0], 0, 'a short pre-delay');
});
