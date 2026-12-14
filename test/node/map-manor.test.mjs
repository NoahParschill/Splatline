// BLACKWOOD MANOR: a point-symmetric 110 x 88 m estate round a two-storey, walkable mansion.
// Spawns are free, fair and mutually hidden, every lane connects, the interior (ground floor,
// gallery, cellar) is really walkable, the secret passages and traps fire, the storm flashes and
// bots play a match on it. The map is registered locally here so Sim can build it.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createManor, buildManorView, MANOR_META } from '../../src/world/Manor.js';
import { registerMap, createArena } from '../../src/world/Arena.js';
import { Sim } from '../../src/core/Sim.js';
import { TICK_DT } from '../../src/core/Loop.js';

registerMap(MANOR_META, createManor, buildManorView);

const arena = createArena('manor');
const sim = new Sim({ map: 'manor', seed: 5 });
const occ = sim.occ;
const nav = sim.nav;
// A column probe that ignores floor/ceiling slabs pressed into a passage box: only geometry
// overlapping the given walk-through band counts.
const solidAt = (o, x, z, y0, y1) => o.boxes.some((b) => !b.off && x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z && b.max.y > y0 && b.min.y < y1);

// A true walking test: a pedestrian occupies the band 0.35..1.85 m over the floor, so only
// geometry that actually crosses that band blocks the way. The bots' nav grid is a 2D slice and
// cannot cross storeys, so the interior is verified here at human height instead.
function reaches(o, a, b, y0, y1, step = 0.5) {
  const key = (i, j) => i + ',' + j;
  const si = Math.round(a[0] / step), sj = Math.round(a[1] / step);
  const ti = Math.round(b[0] / step), tj = Math.round(b[1] / step);
  const free = (i, j) => {
    const x = i * step, z = j * step;
    return x > -54.5 && x < 54.5 && z > -43.5 && z < 43.5 && !solidAt(o, x, z, y0, y1);
  };
  const seen = new Set([key(si, sj)]);
  const q = [[si, sj]];
  while (q.length) {
    const [i, j] = q.shift();
    if (i === ti && j === tj) return true;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di, nj = j + dj, k = key(ni, nj);
      if (!seen.has(k) && free(ni, nj)) { seen.add(k); q.push([ni, nj]); }
    }
  }
  return false;
}

// A few rooms of the house and the estate, as (x, z) points that must be walkable.
const ROOMS = {
  hall: [0, 4.5],
  library: [-12, 9.5],
  kitchen: [-9.2, 2.2],
  dining: [11.5, 4.0],
  conservatory: [19.5, 6.0],
  cellar: [-11.5, 8.0],
  forecourt: [0, -20],
  maze: [18, 30],
  graveyard: [-44, -26],
  remise: [38.4, 21.6],
  pavilion: [0, -39.4],
};

test('manor: meta, field and spawns', () => {
  assert.equal(MANOR_META.id, 'manor');
  assert.equal(MANOR_META.name, 'BLACKWOOD MANOR');
  assert.equal(MANOR_META.dark, true);
  assert.equal(arena.field.halfX, 55);
  assert.equal(arena.field.halfZ, 44);
  const { spawns, field } = arena;
  assert.equal(spawns.length, 16);
  for (const t of [0, 1]) assert.ok(spawns.filter((s) => s.team === t).length >= 7, `team ${t} spawns`);
  // free for all gets twelve slots on a large map (Arena tags it LARGE, 8-12 players)
  assert.equal(MANOR_META.large, true, 'a large map');
  for (const s of spawns) {
    assert.ok(Math.abs(s.pos.x) < field.halfX && Math.abs(s.pos.z) < field.halfZ, `spawn ${s.index} inside`);
    assert.ok(!occ.blocked(s.pos.x, s.pos.z, 0.5), `spawn ${s.index} is free`);
    const m = spawns.find((o) => o.team !== s.team && Math.abs(o.pos.x + s.pos.x) < 0.001 && Math.abs(o.pos.z + s.pos.z) < 0.001);
    assert.ok(m, `spawn ${s.index} has a point mirror`);
  }
  // no spawn commands an unbroken sightline over the other team
  const a = spawns.filter((s) => s.team === 0), b = spawns.filter((s) => s.team === 1);
  for (const p of a) for (const q of b) {
    let clear = true;
    const n = Math.ceil(Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) / 0.5);
    for (let i = 1; i < n; i++) {
      const x = p.pos.x + (q.pos.x - p.pos.x) * i / n, z = p.pos.z + (q.pos.z - p.pos.z) * i / n;
      if (occ.blocked(x, z, 0.12, 1.75)) { clear = false; break; }
    }
    assert.ok(!clear, `spawn ${p.index} -> ${q.index} is not a clear sightline`);
  }
});

test('manor: every spawn reaches every other and all lanes connect', () => {
  const { spawns } = arena;
  for (const s of spawns) assert.ok(!occ.blocked(s.pos.x, s.pos.z, 0.5), `spawn ${s.index} free`);
  const a = spawns.filter((s) => s.team === 0), b = spawns.filter((s) => s.team === 1);
  for (const p of a) for (const q of b) {
    const path = nav.findPath(p.pos, q.pos);
    assert.ok(path, `path ${p.index} -> ${q.index}`);
    assert.ok(path.points.length >= 3, `path ${p.index} -> ${q.index} is a real route (${path.points.length})`);
  }
  // flank routes: the east and west lanes work, not just the middle
  for (const [x, z] of [[-46, 0], [46, 0], [0, -34], [0, 34]]) {
    assert.ok(nav.findPath(arena.spawns[0].pos, new THREE.Vector3(x, 0, z)), `flank at ${x},${z}`);
  }
});

test('manor: the ground floor rooms are reachable', () => {
  // walk in through the front door: every room of the house must be reachable on foot
  const rooms = ['hall', 'library', 'kitchen', 'dining', 'conservatory'];
  for (const name of rooms) {
    const [x, z] = ROOMS[name];
    assert.ok(reaches(occ, [0, 14], [x, z], 0.35, 1.85), `${name} walkable from the front door at ${x},${z}`);
  }
  // the gallery deck, at first-floor height, is a real walkable ring round the atrium
  assert.ok(reaches(occ, [5.6, 9.2], [0, 10.2], 4.4, 5.9), 'gallery walkable from the stair head');
  assert.ok(reaches(occ, [5.6, 9.2], [-12, 11.3], 4.4, 5.9), 'west gallery walkable');
  assert.ok(reaches(occ, [5.6, 9.2], [12, 10.2], 4.4, 5.9), 'east gallery walkable');
  // the cellar: a level floor below the hall, reached by the kitchen stair
  assert.equal(occ.supportHeight(-11.5, 8.0, 0.3, -0.5), -2.4, 'cellar floor');
  assert.equal(occ.supportHeight(0, 13.5, 0.3, -0.5), -2.4, 'tunnel floor');
  assert.ok(reaches(occ, [-11.5, 7.5], [-9.0, 8.0], -2.0, -0.6), 'cellar walkable from the stair foot');
  assert.ok(reaches(occ, [-11.5, 7.5], [11.0, 8.0], -2.0, -0.6), 'cellar runs under the whole house');
  assert.ok(solidAt(occ,0,9.95,-2,-.7), 'tunnel mouth guarded by its door');
});

test('manor: the two floors are walkable', () => {
  assert.equal(occ.supportHeight(0, 5, 0.3, 3), 0, 'hall floor');
  assert.equal(occ.supportHeight(0, 10.2, 0.3, 6), 4.3, 'gallery deck');
  const p = sim.players[0];
  const walk = (from, yaw, secs, jump = false) => {
    p.spawn({ pos: new THREE.Vector3(from[0], from[1], from[2]), yaw }, 0);
    for (let i = 0; i < secs / TICK_DT; i++) {
      p.tick({ moveX: 0, moveY: 1, yaw, jump, pitch: 0 }, TICK_DT, occ, i * TICK_DT);
    }
    return p.pos;
  };
  // up the grand staircase: eight 0.54 m steps, mantled with a jump
  const up = walk([5.6, 0, 0.4], Math.PI, 9, true);
  assert.ok(up.y > 4.1, `climbed to the gallery (y ${up.y.toFixed(2)})`);
  assert.ok(up.z > 8.6, `walked onto the gallery (z ${up.z.toFixed(2)})`);
  // down the kitchen stair into the cellar
  const down = walk([-11.5, 0.2, 0.3], Math.PI, 7);
  assert.ok(down.y < -2.2, `descended into the cellar (y ${down.y.toFixed(2)})`);
});

test('manor: every secret passage opens and closes', () => {
  const s = new Sim({ map: 'manor', seed: 11 });
  const sec = s.secrets;
  const by = s.players[0];
  assert.ok(sec, 'map has secrets');
  assert.ok(sec.passages.length >= 4, `passages (${sec.passages.length})`);
  sec._link();
  for (const p of sec.passages) {
    const sw = sec.switches.find((x) => x.targets.includes(p));
    assert.ok(sw, `passage ${p.id} has a switch`);
    const c = new THREE.Vector3().addVectors(p.box.min, p.box.max).multiplyScalar(0.5);
    const y0 = p.box.min.y + 0.3, y1 = p.box.max.y - 0.3;
    assert.ok(solidAt(s.occ, c.x, c.z, y0, y1), `passage ${p.id} starts closed`);
    let opened = 0;
    s.events.on('secretOpen', () => opened++);
    assert.ok(sec.trigger(sw, by, s), `switch ${sw.id} triggers`);
    assert.ok(p.open, `passage ${p.id} open`);
    assert.equal(opened >= 1, true, 'secretOpen event');
    assert.ok(!solidAt(s.occ, c.x, c.z, y0, y1), `passage ${p.id} is walkable when open`);
    // nobody inside: it closes again on its own
    for (const other of s.players) other.pos.set(30, 0, 30 * (1 + p.id.length));
    s.time = p.until + 2;
    sec.step(s);
    assert.ok(!p.open, `passage ${p.id} closes again`);
    assert.ok(solidAt(s.occ, c.x, c.z, y0, y1), `passage ${p.id} blocks again`);
  }
});

test('manor: both traps warn and fire', () => {
  const s = new Sim({ map: 'manor', seed: 13 });
  const sec = s.secrets;
  sec._link();
  const kinds = new Set();
  for (const t of sec.traps) {
    kinds.add(t.kind);
    const sw = sec.switches.find((x) => x.targets.includes(t));
    assert.ok(sw, `trap ${t.id} has a switch`);
    const shooter = s.players.find((p) => p.team === 0);
    const victim = s.players.find((p) => p.team !== shooter.team);
    victim.alive = true;
    victim.pos.set((t.min.x + t.max.x) / 2, t.min.y + 0.1, (t.min.z + t.max.z) / 2);
    let warned = 0, fired = 0;
    s.events.on('trapWarn', () => warned++);
    s.events.on('trapFire', (e) => { if (e.trap === t) fired++; });
    s.time = 200;
    assert.ok(sec.trigger(sw, shooter, s), `switch ${sw.id} arms ${t.id}`);
    assert.ok(t.warnUntil > 0, `trap ${t.id} warns`);
    assert.equal(warned >= 1, true, 'trapWarn event');
    s.time = t.warnUntil + 0.01;
    sec.step(s);
    assert.equal(fired, 1, `trap ${t.id} fires`);
    assert.ok(t.cdUntil > s.time, `trap ${t.id} goes on cooldown`);
    if (t.kind === 'fall') assert.ok(!victim.alive, 'fall trap eliminates');
  }
  assert.ok(kinds.has('fall') && kinds.has('burst'), `trap kinds (${[...kinds]})`);
});

test('manor: the storm flashes, the view is one merged group and cheap to draw', () => {
  const group = buildManorView(arena);
  assert.ok(group.isGroup, 'returns a THREE.Group');
  const ud = group.userData;
  const knights=group.children.filter(o=>o.name==='knight');
  assert.equal(knights.length,2);
  assert.ok(knights[0].position.distanceTo(knights[1].position)>12);
  for(const knight of knights){
    const [body,head]=knight.children;
    const base=new THREE.Box3().setFromObject(body), helmet=new THREE.Box3().setFromObject(head);
    assert.ok(helmet.min.y<=base.max.y+.04,'helmet rests on collar');
  }
  const pianos=group.children.filter(o=>o.name==='piano');
  assert.equal(pianos.length,2);
  for(const piano of pianos)assert.equal(piano.children.find(m=>m.isInstancedMesh).count,28);
  for (const k of ['env', 'sunDir', 'sky', 'field', 'paintable', 'update', 'secretsView']) assert.ok(ud[k], `userData.${k}`);
  assert.equal(MANOR_META.dark, true);
  assert.ok(ud.env.fog && ud.env.fog.far >= 90, 'fog for 110 x 88');
  assert.ok(ud.env.lamps.length >= 20, `environment lamps (${ud.env.lamps.length})`);
  let meshes = 0;
  group.traverse((o) => { if (o.isMesh) meshes++; });
  assert.ok(meshes < 200, `draw calls stay low (${meshes} meshes)`);
  for (const p of arena.secrets.passages) assert.ok(ud.secretsView.passages.has(p.id), p.id);
  for (const t of arena.secrets.traps) assert.ok(ud.secretsView.traps.has(t.id), t.id);
  for (const sw of arena.secrets.switches) assert.ok(ud.secretsView.glows.has(sw.id), sw.id);
  const L = ud.lightning;
  assert.ok(L && L.light && L.sky, 'lightning rig');
  const skyBase = L.sky.color.clone();
  ud.update(0.016, 1.0, null, sim);
  const quiet = L.light.intensity;
  ud.update(0.016, 2.6, null, sim);
  const flash = L.light.intensity;
  assert.ok(quiet < flash && flash > 1.5, `lightning lights the scene (${quiet} -> ${flash})`);
  assert.ok(skyBase.getHex() !== L.sky.color.getHex(), 'the sky brightens with the flash');
  assert.ok(L.rain, 'rain is drawn');
  assert.ok(ud.paintable.length >= 1, 'paintable surfaces');
});

test('manor: matching glass, doors and sloped roofs on both sides', () => {
  for (const s of [-1, 1]) {
    const v = (x,y,z) => new THREE.Vector3(s*x,y,s*z);
    for(const [x,z] of [[30,2],[30,10],[24,4],[38,8],[19,2],[19,11],[23,4]]) {
      const alongX = [24,38,23].includes(x);
      const a = v(x-(alongX ? .5:0),1.5,z-(alongX?0:.5));
      const b = v(x+(alongX ? .5:0),1.5,z+(alongX?0:.5));
      assert.ok(occ.raycast(a,b) && occ.raycast(b,a));
      assert.ok(!occ.lineOfSight(a,b));
      assert.ok(!occ.clearAt(s*x,0,s*z,.3,1.8));
    }
    for (const x of [23,24,38]) {
      assert.ok(occ.clearAt(s*x,0,s*6.2,.3,1.8));
      assert.equal(occ.raycast(v(x-1,1.6,6.2),v(x+1,1.6,6.2)),null);
    }
    for(const [x,z,y] of [[29,4,4.2],[32,8,4.2],[21,6.5,5.6],[0,2,13.5],[11.6,5,10]]) {
      const hit = occ.raycast(v(x,17,z),v(x,1,z));
      assert.ok(hit && Math.abs(hit.point.y-y)<.001, 'roof '+[x,z,hit?.point.y]);
    }
    assert.ok(occ.raycast(v(39,4,6),v(36,4,6)), 'glass gable');
    assert.ok(!occ.raycast(v(39,4.7,3),v(36,4.7,3)), 'free above slope');
    for (const x of [-3,3]) assert.ok(occ.raycast(v(x,-1,18),v(x,-1,15)));
  }
});

test('manor: switches are exposed and alcoves cannot lock a player inside', () => {
  const local = new Sim({ map:'manor',seed:7 });
  const actor = local.players[0];
  const sec = local.secrets;
  for (const sw of sec.switches) {
    const s = sw.id.endsWith('-s') ? -1 : 1;
    const target = sw.box.min.clone().lerp(sw.box.max,.5);
    const start = target.clone();
    if (sw.id.startsWith('candle') || sw.id.startsWith('spigot')) start.x += 1.5*s;
    else start.z -= 1.5*s;
    assert.equal(local.occ.raycast(start,target)?.box?.id,sw.box.id,sw.id);
  }
  for(const s of [-1,1]) for(const [id,x,y,z] of [['candle',-17.35,0,9.5],['lion',2.2,4.3,14]]) {
    const sw = sec.get(id+(s<0?'-s':''));
    assert.ok(sec.trigger(sw,actor,local));
    const door = sw.targets[0];
    actor.pos.set(s*x,y,s*z);
    local.time = door.until+.01;
    sec.step(local);
    assert.ok(door.open);
    actor.pos.set(32,0,32);
    local.time = door.until+.01;
    sec.step(local);
    assert.ok(!door.open);
  }
});

test('manor: bots play a match without falling apart', () => {
  for (const [seed, mode] of [[21, 'coop'], [22, 'ffa']]) {
    const s = new Sim({ seed, map: 'manor', bots: 3, botVsBot: true, mode });
    const start = s.ai.map((c) => ({ x: c.self.pos.x, z: c.self.pos.z }));
    for (let i = 0; i < 30 / TICK_DT; i++) {
      s.step(TICK_DT);
      for (const p of s.players) {
        assert.ok(Number.isFinite(p.pos.x) && Number.isFinite(p.pos.y) && Number.isFinite(p.pos.z), 'finite position');
        assert.ok(Math.abs(p.pos.x) <= 56 && Math.abs(p.pos.z) <= 45, `stays on the estate (${p.pos.x.toFixed(1)}, ${p.pos.z.toFixed(1)})`);
      }
    }
    const moved = s.ai.some((c, i) => Math.hypot(c.self.pos.x - start[i].x, c.self.pos.z - start[i].z) > 2);
    assert.ok(moved, `bots move (${seed}, ${mode})`);
    assert.ok(s.time > 29, 'sim time advanced');
  }
});

test('manor: jumping into the cellar ceiling never pushes the player sideways or upstairs',()=>{
  const p=sim.players[0];
  for(const s of [-1,1]) for(const [x,z] of [[0,2],[2,6],[10,7],[-4,3],[0,13],[0,10.95],[-13.35,.2]]){
    for (const duck of [false,true]) {
      p.spawn({pos:new THREE.Vector3(s*x,-2.4,s*z),yaw:0},0);
      let apex=-2.4;
      for(let i=0;i<100;i++){
        const k=i%45;
        p.tick({moveY:0,moveX:0,yaw:0,pitch:0,jump:k===0,crouch:duck&&k>0&&k<10},TICK_DT,occ,i*TICK_DT);
        apex=Math.max(apex,p.pos.y);
        assert.ok(Math.hypot(p.pos.x-s*x,p.pos.z-s*z)<.001,'drift '+p.pos.toArray());
        assert.ok(p.pos.y+p.bodyHeight<=-.22+1e-6,'head through ceiling '+p.pos.toArray());
      }
      assert.ok(apex>-2.25);
    }
  }
});

test('manor: releasing crouch during a jump cannot auto-climb through the cellar roof',()=>{
  const p=sim.players[0];
  for(const s of [-1,1]){
    const yaw=23*1.345+(s<0?Math.PI:0);
    p.spawn({pos:new THREE.Vector3(-3*s,-2.4,-9*s),yaw},0);
    for(let i=0;i<60;i++){
      p.tick({yaw,pitch:0,jump:i===0,moveX:0,moveY:1,crouch:i>=2&&i<12,autoClimb:true},TICK_DT,occ,i*TICK_DT);
      assert.equal(p.mantle,null);
      assert.ok(p.pos.y+p.bodyHeight<=-.22+1e-6);
      assert.ok(p.pos.distanceTo(p.prevPos)<.2);
    }
    assert.ok(p.onGround);
  }
});

test('manor: mirrored secret routes connect to the garden, cellar and lookout',()=>{
  const sim=new Sim({map:'manor',seed:7}), actor=sim.players[0];
  for(const s of [-1,1]){
    const point=(x,y,z)=>new THREE.Vector3(x*s,y,z*s);
    const open=id=>assert.ok(sim.secrets.trigger(sim.secrets.get(id+(s<0?'-s':'')),actor,sim),id);
    const walk=(x,y,z,yaw,stop)=>{
      yaw+=s<0?Math.PI:0;
      actor.spawn({pos:point(x,y,z),yaw},0);
      for(let i=0;i<300&&!stop(actor.pos.z*s);i++)
        actor.tick({moveY:1,moveX:0,yaw,pitch:0,jump:false},TICK_DT,sim.occ,i*TICK_DT);
      assert.ok(stop(actor.pos.z*s),'stuck at '+actor.pos.toArray());
      return actor.pos.y;
    };
    open('latch');
    assert.ok(sim.occ.lineOfSight(point(-14.6,1.3,9.5),point(-17.35,1.3,9.5)));
    walk(-17.35,0,9.5,0,z=>z<7);
    walk(-17.35,0,9.5,Math.PI,z=>z>17.15);
    open('pull');
    assert.ok(walk(-13.35,0,8.9,0,z=>z<.5)<-2.2);
    assert.ok(walk(-13.35,-2.4,.4,Math.PI,z=>z>7.5)>-.05);
    open('sluice');
    walk(0,-2.4,16,0,z=>z<9);
    // The garden stairs allow a second, independent approach to the gallery.
    const climbYaw=Math.PI/2+(s<0?Math.PI:0);
    actor.spawn({pos:point(13.3,0,13.68),yaw:climbYaw},0);
    for(let i=0;i<270 && actor.pos.x*s>2.42;i++)
      actor.tick({moveY:1,moveX:0,yaw:climbYaw,pitch:0,jump:false},TICK_DT,sim.occ,i*TICK_DT);
    assert.ok(actor.pos.x*s<2.5 && actor.pos.y>4.2,'garden stairs '+actor.pos.toArray());
    open('moon');
    walk(1,4.3,13.8,0,z=>z<11.2);
    assert.ok(walk(5.6,0,.4,Math.PI,z=>z>9)>4.1);
    walk(1,4.3,10,Math.PI,z=>z>13.5);
    assert.ok(sim.occ.lineOfSight(point(1.6,5.9,14),point(1.6,4.8,20)));
    assert.ok(!sim.occ.lineOfSight(point(1.6,5,14),point(1.6,5,20)));
  }
});

test('manor: open doors have clear visible and walkable thresholds on both halves',()=>{
  const sim=new Sim({map:'manor',seed:7}), player=sim.players[0];
  const view=buildManorView(sim.arena);
  view.updateMatrixWorld(true);
  const solidMeshes=[];
  view.traverse(m=>{if(m.isMesh && !m.material.transparent)solidMeshes.push(m);});
  const paths=[
    [-6.25,3.1,-8.55,3.1],[-6.25,10.1,-8.55,10.1],[6.25,9.9,8.55,9.9],
    [-9.6,5,-9.6,7.4],[-17.7,2,-15,2],[0,11,0,15.5],[0,37,0,42]
  ];
  for(const s of [-1,1]) for(const [x,z,u,v] of paths) for(const reverse of [false,true]){
    const a=new THREE.Vector3(s*x,0,s*z), b=new THREE.Vector3(s*u,0,s*v);
    const [from,to]=reverse?[b,a]:[a,b];
    const dir=to.clone().sub(from).normalize(),yaw=Math.atan2(-dir.x,-dir.z);
    const eye=from.clone().setY(1.6);
    const name=from.toArray()+' to '+to.toArray();
    const ray=new THREE.Raycaster(eye,dir,.01,from.distanceTo(to));
    assert.ok(!ray.intersectObjects(solidMeshes,false).length,'visible obstruction '+name);
    assert.ok(sim.occ.lineOfSight(eye,to.clone().setY(1.6)),'blocked sight '+name);
    player.spawn({pos:from.clone(),yaw},0);
    for(let i=0;i<130 && player.pos.distanceTo(to)>.12;i++){
      player.tick({moveY:1,moveX:0,yaw,pitch:0,jump:false},TICK_DT,sim.occ,i*TICK_DT);
    }
    assert.ok(player.pos.distanceTo(to)<.13,'stuck '+name+' at '+player.pos.toArray());
  }
});
