// Runs a server room and two clients in one process with simulated latency/jitter on every
// message, and measures how smooth the local player's motion is. Used by the tests and by hand:
//   node test/net/lag-harness.mjs [latencyMs] [jitterMs] [seconds]
import { Rooms } from '../../src/net/Rooms.js';
import { NetSim } from '../../src/net/NetSim.js';
import { TICK_DT } from '../../src/core/Loop.js';

export function lagRun({ latency = 40, jitter = 60, seconds = 12, seed = 7, mode = 'ffa', stalls = true } = {}) {
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const rooms = new Rooms({ random: rnd, cull: false });
  let now = 0;
  const pending = [];  // { at, fn }
  // TCP keeps the order per connection and direction: a late message holds up the ones after it
  const later = (fn, ch) => {
    let d = latency + rnd() * jitter;
    if (stalls && rnd() < 0.002) d += 250;     // occasional tunnel hiccup
    const at = Math.max(now + d / 1000, ch.last || 0);
    ch.last = at;
    pending.push({ at, fn, n: pending.n = (pending.n || 0) + 1 });
  };
  function client() {
    const c = {
      inbox: [], listeners: new Map(), open: true, up: {}, down: {},
      on(t, f) { if (!this.listeners.has(t)) this.listeners.set(t, new Set()); this.listeners.get(t).add(f); },
      emit(t, m) { for (const f of this.listeners.get(t) || []) f(m); },
      send(obj) { const raw = JSON.stringify(obj); later(() => rooms.handle(conn, raw), c.up); },
      close() { rooms.disconnect(conn); },
      direct(obj) { rooms.handle(conn, JSON.stringify(obj)); },
      last: null,
    };
    const conn = { send(str) { const m = JSON.parse(str); if (m.t === 'welcome' && !c.last) { c.last = m; return; } later(() => { if (m.t === 'snap') c.inbox.push(m); c.emit(m.t, m); }, c.down); } };
    return c;
  }
  const A = client(), B = client();
  A.direct({ t: 'create', name: 'A', mode });
  const simA = new NetSim(A, A.last);
  B.direct({ t: 'join', code: simA.code, name: 'B' });
  const simB = new NetSim(B, B.last);
  const room = rooms.rooms.get(simA.code);
  for (const c of room.sim.ai) c.frozen = true;
  for (const p of room.sim.players) p.shieldUntil = 1e9;   // nobody dies, we only test motion

  const st = { maxJump: 0, jumps: 0, corrections: 0, maxErr: 0, remoteMaxJump: 0 };
  let serverStep = 0;
  const N = Math.round(seconds / TICK_DT);
  for (let i = 0; i < N; i++) {
    now += TICK_DT;
    // a client frame: occasionally the client loop catches up two ticks at once (frame drop)
    const h = simA.humanCmd, t = i * TICK_DT;
    h.moveY = Math.sin(t * 0.7) > -0.3 ? 1 : -1;
    h.moveX = Math.sin(t * 1.9) > 0.4 ? 1 : Math.sin(t * 1.9) < -0.4 ? -1 : 0;
    h.sprint = Math.sin(t * 0.45) > 0;
    h.yaw += 0.01 * Math.sin(t * 0.3);
    if (i % 97 === 0) h.jump = true;
    if (i % 151 === 0) h.slide = true;
    h.crouch = i % 400 > 370;
    const me = simA.me;
    const before = me.pos.clone();
    simA.step(TICK_DT);
    const moved = me.pos.distanceTo(before);
    if (me.alive && i > 60) {
      // more than ~1.6x sprint speed in one tick = a visible teleport
      if (moved > 0.2) { st.jumps++; }
      st.maxJump = Math.max(st.maxJump, moved);
    }
    const rb = simB.players[simA.meId], rbBefore = rb.pos.clone();
    simB.step(TICK_DT);
    const rj = rb.pos.distanceTo(rbBefore);
    if (rb.alive && i > 60) {
      if (rj > 0.2) { st.remoteJumps = (st.remoteJumps || 0) + 1; if (process.env.NETDEBUG) console.log('remote jump', i, rj.toFixed(3), 'view', (simB.time + rb.netView).toFixed(3), 'buf', rb.netBuf.map((b) => b.t.toFixed(3)).join(','), 'jit', rb.netJit.toFixed(3)); }
      st.remoteMaxJump = Math.max(st.remoteMaxJump, rj);
    }
    // deliver messages that are due, then the server ticks (its own 4 ms loop, ~real time)
    pending.sort((a, b) => a.at - b.at || a.n - b.n);
    while (pending.length && pending[0].at <= now) pending.shift().fn();
    serverStep += TICK_DT;
    rooms.step(TICK_DT);
  }
  st.corrections = simA.stats.corrections;
  st.maxErr = simA.stats.maxErr ?? null;
  const server = room.sim.players[simA.meId];
  st.finalErr = server.pos.distanceTo(simA.me.pos);
  return st;
}

if (process.argv[1] && process.argv[1].endsWith('lag-harness.mjs')) {
  const [lat = 40, jit = 60, sec = 12] = process.argv.slice(2).map(Number);
  console.log(lagRun({ latency: lat, jitter: jit, seconds: sec }));
}
