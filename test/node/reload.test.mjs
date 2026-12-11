// Online reloads: emptying a marker reloads it exactly once. The client predicts its own
// magazine; the server's snapshots must never talk it back down to 0 right after a reload
// (a reload timer of a few femtoseconds used to be sent as "0", i.e. "not reloading").
import test from 'node:test';
import assert from 'node:assert/strict';
import { Rooms } from '../../src/net/Rooms.js';
import { NetSim } from '../../src/net/NetSim.js';
import { TICK_DT } from '../../src/core/Loop.js';
import { GUNS } from '../../src/weapon/Guns.js';

function session({ latency = 45, jitter = 30, seed = 5 } = {}) {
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
  const c = {
    inbox: [], listeners: new Map(), open: true, up: {}, down: {}, last: null,
    on(t, f) { if (!this.listeners.has(t)) this.listeners.set(t, new Set()); this.listeners.get(t).add(f); },
    emit(t, m) { for (const f of this.listeners.get(t) || []) f(m); },
    send(obj) { const raw = JSON.stringify(obj); later(() => rooms.handle(conn, raw), c.up); },
    close() { rooms.disconnect(conn); },
  };
  const conn = { send(str) { const m = JSON.parse(str); if (m.t === 'welcome' && !c.last) { c.last = m; return; } later(() => { if (m.t === 'snap') c.inbox.push(m); c.emit(m.t, m); }, c.down); } };
  rooms.handle(conn, JSON.stringify({ t: 'create', name: 'A', mode: 'ffa' }));
  const net = new NetSim(c, c.last);
  const sim = rooms.rooms.get(net.code).sim;
  for (const b of sim.ai) { b.frozen = true; b.self.bench(sim.time); b.self.respawnAt = 0; }
  const step = () => {
    now += TICK_DT;
    net.step(TICK_DT);
    rooms.step(TICK_DT);
    pending.sort((x, y) => x.at - y.at || x.n - y.n);
    while (pending.length && pending[0].at <= now) pending.shift().fn();
  };
  return { net, server: sim.players[net.meId], step };
}

for (const [slot, id] of [[2, 'auto'], [1, 'pump'], [0, 'sniper']]) {
  test(`online: emptying the ${id} reloads it once, and the full magazine stays full`, () => {
    const { net, server, step } = session({ seed: 5 + slot });
    const gun = GUNS[id];
    for (let i = 0; i < 150; i++) step();          // FFA entry delay
    net.humanCmd.weaponSlot = slot;
    for (let i = 0; i < 40; i++) step();
    const me = net.me;
    assert.ok(me.alive && me.weaponId === id, `playing with the ${id}`);
    let reloads = 0, wasReloading = false, drops = 0;
    for (let round = 0; round < 6; round++) {
      // hold the trigger until the magazine is empty, then let go
      let guard = 0;
      while (me.ammo.mag > 0 && guard++ < 1200) {
        net.humanCmd.fire = true; net.humanCmd.yaw = Math.PI; net.humanCmd.pitch = 0.05;
        step();
        if (me.ammo.isReloading && !wasReloading) reloads++;
        wasReloading = me.ammo.isReloading;
      }
      net.humanCmd.fire = false;
      // wait for the reload and a while longer, without shooting
      for (let i = 0; i < Math.ceil((gun.reloadTime + 1.5) / TICK_DT); i++) {
        const before = me.ammo.mag;
        step();
        if (me.ammo.isReloading && !wasReloading) reloads++;
        if (me.ammo.mag < before) drops++;
        wasReloading = me.ammo.isReloading;
      }
      assert.equal(me.ammo.mag, gun.magSize, `round ${round + 1}: magazine full after the reload`);
    }
    assert.equal(drops, 0, `the magazine never drops while nobody shoots (${drops} drops)`);
    assert.equal(reloads, 6, `one reload per empty magazine (${reloads} for 6)`);
    assert.equal(server.ammo.mag, gun.magSize, 'the server agrees: full');
    assert.equal(server.ammo.reserve, me.ammo.reserve, 'and on the reserve');
  });
}
