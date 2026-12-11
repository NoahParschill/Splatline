// Online lag compensation: a ball hits what its shooter saw. Two clients play over a network
// with latency and jitter (order kept, like TCP); B strafes, A aims at the B it is shown (with
// lead) and holds the trigger. With lag compensation the server agrees with A's aim far more
// often than when it tests against B's current position.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Rooms } from '../../src/net/Rooms.js';
import { NetSim } from '../../src/net/NetSim.js';
import { TICK_DT } from '../../src/core/Loop.js';
import { GUNS, GRAVITY } from '../../src/weapon/Guns.js';

function duel({ lagComp, latency = 60, jitter = 40, seconds = 10, seed = 11 }) {
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const rooms = new Rooms({ random: rnd });
  let now = 0;
  const pending = [];
  const later = (fn, ch) => {
    const at = Math.max(now + (latency + rnd() * jitter) / 1000, ch.last || 0);
    ch.last = at;
    pending.push({ at, fn, n: (pending.n = (pending.n || 0) + 1) });
  };
  function client() {
    const c = {
      inbox: [], listeners: new Map(), open: true, up: {}, down: {}, last: null,
      on(t, f) { if (!this.listeners.has(t)) this.listeners.set(t, new Set()); this.listeners.get(t).add(f); },
      emit(t, m) { for (const f of this.listeners.get(t) || []) f(m); },
      send(obj) { const raw = JSON.stringify(obj); later(() => rooms.handle(conn, raw), c.up); },
      close() { rooms.disconnect(conn); },
      direct(obj) { rooms.handle(conn, JSON.stringify(obj)); },
    };
    const conn = { send(str) { const m = JSON.parse(str); if (m.t === 'welcome' && !c.last) { c.last = m; return; } later(() => { if (m.t === 'snap') c.inbox.push(m); c.emit(m.t, m); }, c.down); } };
    return c;
  }
  const A = client(), B = client();
  A.direct({ t: 'create', name: 'A', mode: 'ffa' });
  const simA = new NetSim(A, A.last);
  B.direct({ t: 'join', code: simA.code, name: 'B' });
  const simB = new NetSim(B, B.last);
  const room = rooms.rooms.get(simA.code);
  const sim = room.sim;
  if (!lagComp) { sim.lagHist = null; sim.ballistics.volumesAt = null; }
  for (const c of sim.ai) { c.frozen = true; c.self.bench(sim.time); c.self.respawnAt = 0; }
  const a = sim.players[simA.meId], b = sim.players[simB.meId];
  a.pos.set(27.5, 0, 10); a.prevPos.copy(a.pos); a.yaw = 0;
  b.pos.set(27.5, 0, -5); b.prevPos.copy(b.pos); b.yaw = Math.PI;
  b.shieldUntil = 1e9;                 // B is never eliminated: every ball that reaches B is blocked
  let blocked = 0;
  sim.events.on('shieldBlock', (e) => { if (e.target === b && e.shooter === a) blocked++; });

  const gun = GUNS.auto;
  let strafe = 1;
  const N = Math.round(seconds / TICK_DT);
  let shotsAtStart = 0;
  for (let i = 0; i < N; i++) {
    now += TICK_DT;
    const measuring = i >= 90;         // first 1.5 s: everybody settles into position
    if (i === 90) shotsAtStart = a.stats.shots;
    // B strafes left/right inside the clear lane x = 25.5 .. 29.5
    const mb = simB.me;
    if (mb.pos.x > 29 && mb.vel.x > 0.5) strafe = -strafe;
    if (mb.pos.x < 26 && mb.vel.x < -0.5) strafe = -strafe;
    simB.humanCmd.yaw = Math.PI; simB.humanCmd.pitch = 0;
    simB.humanCmd.moveX = strafe; simB.humanCmd.moveY = 0;
    // A aims at the B it is shown, leading by the shown velocity, compensating the drop
    const ma = simA.me, seen = simA.players[simB.meId];
    const eye = ma.eye();
    const target = new THREE.Vector3(seen.pos.x, seen.pos.y + 1.1, seen.pos.z);
    const tFlight = eye.distanceTo(target) / gun.muzzleVel;
    target.addScaledVector(new THREE.Vector3(seen.vel.x, 0, seen.vel.z), tFlight);
    const dist = eye.distanceTo(target);
    const dir = target.clone().sub(eye).normalize();
    dir.y += (0.5 * GRAVITY * tFlight * tFlight) / dist;
    dir.normalize();
    simA.humanCmd.yaw = Math.atan2(-dir.x, -dir.z);
    simA.humanCmd.pitch = Math.asin(dir.y);
    simA.humanCmd.weaponSlot = 2;
    simA.humanCmd.fire = measuring && ma.weaponId === 'auto';
    simA.step(TICK_DT); simB.step(TICK_DT);
    rooms.step(TICK_DT);
    pending.sort((x, y) => x.at - y.at || x.n - y.n);
    while (pending.length && pending[0].at <= now) pending.shift().fn();
  }
  for (let i = 0; i < 60; i++) { now += TICK_DT; rooms.step(TICK_DT); }   // let the last balls land
  const shots = a.stats.shots - shotsAtStart;
  return { shots, blocked, ratio: blocked / Math.max(1, shots) };
}

test('lag compensation: balls hit the strafing player the shooter was aiming at', () => {
  const on = duel({ lagComp: true });
  const off = duel({ lagComp: false });
  assert.ok(on.shots > 40 && off.shots > 40, `enough shots: ${on.shots} / ${off.shots}`);
  assert.ok(on.ratio > 0.7, `with lag compensation ${(on.ratio * 100).toFixed(0)} % of ${on.shots} shots hit`);
  assert.ok(on.ratio > off.ratio + 0.25,
    `with ${(on.ratio * 100).toFixed(0)} % vs without ${(off.ratio * 100).toFixed(0)} %`);
});

test('lag compensation never reaches further back than 0.3 s', () => {
  // a client claiming it shows a 5 s old state gets at most the cap
  const rooms = new Rooms({ random: () => 0.5 });
  const conn = { send() {} };
  rooms.handle(conn, JSON.stringify({ t: 'create', name: 'A', mode: 'ffa' }));
  const sim = [...rooms.rooms.values()][0].sim;
  for (let i = 0; i < 120; i++) rooms.step(TICK_DT);
  const lag = sim.rewindFor(new Map([[1, sim.time - 5]]));
  assert.ok(lag.get(1) <= 18, `rewind ${lag.get(1)} ticks`);
  assert.equal(sim.rewindFor(new Map([[1, sim.time + 1]])).get(1), undefined, 'newer than the server: no rewind');
});
