// Humanoid: bone hierarchy + one SkinnedMesh per character (one draw call) and procedurally
// authored animation clips. The mesh is the Blender model 'player' (tools/blender/player.py), modelled
// in the bind pose (all bones unrotated) and skinned here along the bone chains its material names
// give, with smooth blends at the joints. Without the model (Node tests, a failed load) rigidly
// skinned boxes and capsules stand in.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { modelParts } from '../world/ModelLib.js';

// name, parent, offset from parent (rest pose)
const BONES = [
  ['hips', null, [0, 0.98, 0]],
  ['spine', 'hips', [0, 0.12, 0]],
  ['chest', 'spine', [0, 0.2, 0]],
  ['neck', 'chest', [0, 0.24, 0]],
  ['head', 'neck', [0, 0.1, 0]],
  ['shoulder.L', 'chest', [-0.17, 0.18, 0]],
  ['upperArm.L', 'shoulder.L', [-0.06, 0, 0]],
  ['foreArm.L', 'upperArm.L', [0, -0.28, 0]],
  ['hand.L', 'foreArm.L', [0, -0.26, 0]],
  ['shoulder.R', 'chest', [0.17, 0.18, 0]],
  ['upperArm.R', 'shoulder.R', [0.06, 0, 0]],
  ['foreArm.R', 'upperArm.R', [0, -0.28, 0]],
  ['hand.R', 'foreArm.R', [0, -0.26, 0]],
  ['thigh.L', 'hips', [-0.1, -0.04, 0]],
  ['shin.L', 'thigh.L', [0, -0.44, 0]],
  ['foot.L', 'shin.L', [0, -0.43, 0]],
  ['thigh.R', 'hips', [0.1, -0.04, 0]],
  ['shin.R', 'thigh.R', [0, -0.44, 0]],
  ['foot.R', 'shin.R', [0, -0.43, 0]],
  ['fingers.L', 'hand.L', [0, -0.09, 0]],
  ['thumb.L', 'hand.L', [0, -0.03, -0.035]],
  ['fingers.R', 'hand.R', [0, -0.09, 0]],
  ['thumb.R', 'hand.R', [0, -0.03, -0.035]],
  ['toe.L', 'foot.L', [0, -0.045, -0.11]],
  ['toe.R', 'foot.R', [0, -0.045, -0.11]],
];
// where a chain's last bone ends (bind pose offset from its head)
const TAIL = {
  head: [0, 0.22, 0], neck: [0, 0.1, 0], 'hand.L': [0, -0.09, 0], 'hand.R': [0, -0.09, 0],
  'fingers.L': [0, -0.08, 0], 'fingers.R': [0, -0.08, 0], 'thumb.L': [0, -0.04, -0.03], 'thumb.R': [0, -0.04, -0.03],
  'toe.L': [0, 0, -0.08], 'toe.R': [0, 0, -0.08], 'foot.L': [0, -0.045, -0.11], 'foot.R': [0, -0.045, -0.11],
  hips: [0, 0.12, 0], 'foreArm.L': [0, -0.26, 0], 'foreArm.R': [0, -0.26, 0], 'shin.L': [0, -0.43, 0], 'shin.R': [0, -0.43, 0],
};

// Rest pose: rifle-ready stance (arms forward). Character faces -Z (same as camera forward).
const REST_ROT = {
  'upperArm.L': [1.1, 0, 0.45],
  'foreArm.L': [0.9, 0, 0],
  'upperArm.R': [1.0, 0, -0.25],
  'foreArm.R': [0.6, 0, 0],
  // gloved hands close around the grips (palms face the body in the bind pose)
  'fingers.L': [0, 0, 1.25],
  'fingers.R': [0, 0, -1.35],
  'thumb.L': [-0.5, 0, 0.6],
  'thumb.R': [-0.5, 0, -0.6],
};

export const BONE_NAMES = BONES.map((b) => b[0]);

function part(geo, boneIndex, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.attributes.position.count;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), col = new Float32Array(n * 3);
  const c = new THREE.Color(color);
  for (let i = 0; i < n; i++) { si[i * 4] = boneIndex; sw[i * 4] = 1; col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  return g;
}

// Colours of the model's roles; team colours come from the paint colour.
function roleColors(paint) {
  const P = (k, w = 0) => paint.clone().multiplyScalar(k).lerp(new THREE.Color(0xffffff), w);
  return {
    jersey: P(0.55), trim: P(1, 0.08), pants: new THREE.Color(0x2b2f36), pad: new THREE.Color(0x1a1d22),
    skin: new THREE.Color(0xd9a47a), mask: new THREE.Color(0x15171b), lens: P(0.85, 0.12), glove: new THREE.Color(0x232427),
    boot: new THREE.Color(0x1d1d1f), sole: new THREE.Color(0x56585c), strap: new THREE.Color(0x111214), pod: P(1, 0.25),
    metal: new THREE.Color(0x9aa0a8),
  };
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Skin weights of a part along bone chains ('a>b>c', several separated by ','): each vertex is
// projected onto the nearest chain; along it, bone k takes over from bone k-1 within +-r of its head.
function chainSkin(geo, spec, radius, boneIndex, heads) {
  const chains = spec.split(',').map((c) => {
    const names = c.split('>');
    const pts = names.map((n) => heads[n].clone());
    const last = names[names.length - 1];
    pts.push(pts[pts.length - 1].clone().add(new THREE.Vector3(...(TAIL[last] || [0, -0.05, 0]))));
    const U = [0];
    for (let k = 1; k < pts.length; k++) U.push(U[k - 1] + pts[k].distanceTo(pts[k - 1]));
    return { idx: names.map((n) => boneIndex[n]), pts, U };
  });
  const pos = geo.attributes.position, n = pos.count;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const v = new THREE.Vector3(), seg = new THREE.Vector3(), rel = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i);
    let best = null, bd = Infinity, bu = 0;
    for (const ch of chains) {
      for (let k = 0; k < ch.pts.length - 1; k++) {
        seg.subVectors(ch.pts[k + 1], ch.pts[k]);
        const L2 = seg.lengthSq();
        rel.subVectors(v, ch.pts[k]);
        const t = L2 > 0 ? Math.min(1, Math.max(0, rel.dot(seg) / L2)) : 0;
        const d = rel.addScaledVector(seg, -t).lengthSq();
        if (d < bd - 1e-9) { bd = d; best = ch; bu = ch.U[k] + t * Math.sqrt(L2); }
      }
    }
    // s_k: share of bones k.. (s_0 = 1), monotonic; w_k = s_k - s_(k+1)
    const m = best.idx.length, w = new Array(m);
    let prev = 1;
    const s = [1];
    for (let k = 1; k < m; k++) {
      const r = Math.min(radius, 0.45 * (best.U[k + 1] - best.U[k]));
      prev = Math.min(prev, smooth(best.U[k] - r, best.U[k] + r, bu));
      s.push(prev);
    }
    for (let k = 0; k < m; k++) w[k] = s[k] - (k + 1 < m ? s[k + 1] : 0);
    const order = [...w.keys()].sort((a, b) => w[b] - w[a]).slice(0, 4);
    let sum = 0;
    for (const k of order) sum += w[k];
    order.forEach((k, j) => { si[i * 4 + j] = best.idx[k]; sw[i * 4 + j] = w[k] / sum; });
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
}

let MODEL_GEO = null;   // skinned bind-pose geometry of the Blender model, shared by every character
function modelGeometry(parts, bones, byName) {
  if (MODEL_GEO) return MODEL_GEO;
  const boneIndex = {}, heads = {};
  bones.forEach((b, i) => { boneIndex[b.name] = i; heads[b.name] = new THREE.Vector3().setFromMatrixPosition(b.matrixWorld); });
  const list = [], roles = [];
  for (const [name, g0] of parts) {
    const [role, spec, r] = name.split('|');
    if (!spec || spec.split(/[>,]/).some((b) => !byName[b])) continue;
    const g = g0.clone();
    chainSkin(g, spec, r ? Number(r) : 0.06, boneIndex, heads);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    list.push(g);
    roles.push([role, g.attributes.position.count]);
  }
  const geo = mergeGeometries(list);
  geo.userData.roles = roles;
  geo.computeBoundingSphere();
  MODEL_GEO = geo;
  return geo;
}

export function buildCharacter({ team = 0, color = null, material } = {}) {
  // jersey in a darker shade of the character's paint colour, goggle lens in the paint colour
  const paint = new THREE.Color(color ?? (team === 0 ? 0x2a5bd7 : 0xd02a4f));
  const bones = [];
  const byName = {};
  for (const [name, parent, off] of BONES) {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(...off);
    if (parent) byName[parent].add(b);
    bones.push(b);
    byName[name] = b;
  }
  const root = bones[0];
  const restPose = () => { for (const b of bones) if (REST_ROT[b.name]) b.rotation.set(...REST_ROT[b.name]); root.updateMatrixWorld(true); };
  const parts = modelParts('player');
  let geo;
  if (parts) {
    // bind pose = unrotated bones (the pose the model is built in), then the rifle-ready rest pose
    root.updateMatrixWorld(true);
    const base = modelGeometry(parts, bones, byName);
    geo = base.clone();
    geo.userData.shared = false;
    const cols = roleColors(paint), col = new Float32Array(base.attributes.position.count * 3);
    let o = 0;
    for (const [role, count] of base.userData.roles) {
      const c = cols[role] || cols.pad;
      for (let i = 0; i < count; i++, o++) { col[o * 3] = c.r; col[o * 3 + 1] = c.g; col[o * 3 + 2] = c.b; }
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  } else {
    restPose();
    geo = proceduralGeometry(paint, bones, byName);
  }
  const inverses = bones.map((b) => b.matrixWorld.clone().invert());
  if (parts) restPose();

  const mat = material || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 });
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.add(root);
  const skeleton = new THREE.Skeleton(bones, inverses);
  mesh.bind(skeleton, new THREE.Matrix4());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.name = `character_${team}`;

  const clips = buildClips(byName);
  return { mesh, skeleton, bones: byName, clips };
}

// Fallback body: boxes and capsules, each rigidly skinned to one bone (built in the rest pose).
function proceduralGeometry(paint, bones, byName) {
  const vest = paint.clone().multiplyScalar(0.62).getHex();
  const pants = 0x2b2f36, skin = 0xd9a47a, mask = 0x111318, lens = paint.clone().lerp(new THREE.Color(0xffffff), 0.35).getHex(), boots = 0x1b1b1b;
  const parts = [];
  const add = (boneName, geo, color, local = [0, 0, 0], rot = null) => {
    const bone = byName[boneName];
    const m = new THREE.Matrix4().makeTranslation(...local);
    if (rot) m.premultiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot))).setPosition(...local);
    geo.applyMatrix4(m);
    geo.applyMatrix4(bone.matrixWorld);
    parts.push(part(geo, bones.indexOf(bone), color));
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 3, 8);

  add('hips', box(0.34, 0.2, 0.22), pants, [0, -0.02, 0]);
  add('spine', box(0.36, 0.22, 0.24), vest, [0, 0.1, 0]);
  add('chest', box(0.42, 0.3, 0.27), vest, [0, 0.1, 0]);
  add('chest', box(0.3, 0.12, 0.06), 0x15181d, [0, 0.05, -0.15]);     // pod pack front
  add('neck', cap(0.06, 0.06), skin, [0, 0.04, 0]);
  add('head', box(0.22, 0.25, 0.24), skin, [0, 0.11, 0]);
  add('head', box(0.25, 0.2, 0.12), mask, [0, 0.1, -0.08]);              // paintball mask
  add('head', box(0.2, 0.07, 0.03), lens, [0, 0.14, -0.145]);            // goggle lens
  add('head', box(0.26, 0.07, 0.27), mask, [0, 0.24, 0]);                // visor / cap
  for (const s of ['L', 'R']) {
    add(`shoulder.${s}`, box(0.14, 0.12, 0.16), vest, [s === 'L' ? 0.03 : -0.03, 0, 0]);
    add(`upperArm.${s}`, cap(0.06, 0.18), vest, [0, -0.14, 0]);
    add(`foreArm.${s}`, cap(0.052, 0.17), 0x2b2f36, [0, -0.13, 0]);
    add(`hand.${s}`, box(0.08, 0.1, 0.06), 0x222222, [0, -0.04, 0]);       // gloves
    add(`thigh.${s}`, cap(0.085, 0.26), pants, [0, -0.22, 0]);
    add(`shin.${s}`, cap(0.07, 0.27), pants, [0, -0.22, 0]);
    add(`foot.${s}`, box(0.11, 0.08, 0.24), boots, [0, -0.02, -0.05]);
  }
  return mergeGeometries(parts);
}

// ---------- procedural animation clips ----------
const q = new THREE.Quaternion();
const e = new THREE.Euler();

function quatTrack(bone, times, eulers) {
  const values = [];
  for (const r of eulers) {
    e.set(bone.rotation.x + r[0], bone.rotation.y + r[1], bone.rotation.z + r[2]);
    q.setFromEuler(e);
    values.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, times, values);
}

function posTrack(bone, times, offsets) {
  const values = [];
  for (const o of offsets) values.push(bone.position.x + o[0], bone.position.y + o[1], bone.position.z + o[2]);
  return new THREE.VectorKeyframeTrack(`${bone.name}.position`, times, values);
}

function cycle(n, fn) { // n samples over one loop, last == first
  const t = [], v = [];
  for (let i = 0; i <= n; i++) { const p = i / n; t.push(p); v.push(fn(p * Math.PI * 2)); }
  return [t, v];
}

export function buildClips(B) {
  const clips = {};
  const S = Math.sin;

  // idle: breathing, slight weight shift
  {
    const [t, chest] = cycle(8, (a) => [S(a) * 0.025, 0, 0]);
    const [, hips] = cycle(8, (a) => [0, S(a) * 0.006, 0]);
    const [, head] = cycle(8, (a) => [S(a + 1) * 0.02, S(a * 0.5) * 0.03, 0]);
    clips.idle = new THREE.AnimationClip('idle', 3, [
      quatTrack(B.chest, t.map((x) => x * 3), chest), posTrack(B.hips, t.map((x) => x * 3), hips), quatTrack(B.neck, t.map((x) => x * 3), head),
    ]);
  }
  // run: leg cycle, hips bob, torso counter-rotation (lower body only + slight spine)
  {
    const T = 0.66;
    const [t, thL] = cycle(12, (a) => [S(a) * 0.75, 0, 0]);
    const [, thR] = cycle(12, (a) => [S(a + Math.PI) * 0.75, 0, 0]);
    const [, shL] = cycle(12, (a) => [Math.max(0, -S(a - 0.6)) * 1.25 + 0.1, 0, 0]);
    const [, shR] = cycle(12, (a) => [Math.max(0, -S(a + Math.PI - 0.6)) * 1.25 + 0.1, 0, 0]);
    const [, ftL] = cycle(12, (a) => [S(a + 0.5) * -0.35, 0, 0]);
    const [, ftR] = cycle(12, (a) => [S(a + Math.PI + 0.5) * -0.35, 0, 0]);
    const [, toL] = cycle(12, (a) => [Math.max(0, -S(a + 0.3)) * 0.6, 0, 0]);         // toes bend at push-off
    const [, toR] = cycle(12, (a) => [Math.max(0, -S(a + Math.PI + 0.3)) * 0.6, 0, 0]);
    const [, hp] = cycle(12, (a) => [0, Math.abs(S(a)) * 0.06 - 0.03, 0]);
    const [, hr] = cycle(12, (a) => [-0.12, S(a) * 0.12, 0]);
    const [, sp] = cycle(12, (a) => [0.05, -S(a) * 0.1, 0]);
    const tt = t.map((x) => x * T);
    clips.run = new THREE.AnimationClip('run', T, [
      quatTrack(B['thigh.L'], tt, thL), quatTrack(B['thigh.R'], tt, thR),
      quatTrack(B['shin.L'], tt, shL), quatTrack(B['shin.R'], tt, shR),
      quatTrack(B['foot.L'], tt, ftL), quatTrack(B['foot.R'], tt, ftR),
      quatTrack(B['toe.L'], tt, toL), quatTrack(B['toe.R'], tt, toR),
      posTrack(B.hips, tt, hp), quatTrack(B.hips, tt, hr), quatTrack(B.spine, tt, sp),
    ]);
  }
  // strafe: side steps (legs swing sideways around Z)
  {
    const T = 0.6;
    const [t, thL] = cycle(12, (a) => [0.1, 0, S(a) * 0.38 + 0.05]);
    const [, thR] = cycle(12, (a) => [0.1, 0, S(a) * 0.38 - 0.05]);
    const [, shL] = cycle(12, (a) => [Math.max(0, S(a + 1.2)) * 0.6 + 0.1, 0, 0]);
    const [, shR] = cycle(12, (a) => [Math.max(0, S(a + Math.PI + 1.2)) * 0.6 + 0.1, 0, 0]);
    const [, hp] = cycle(12, (a) => [S(a) * 0.04, Math.abs(S(a)) * 0.035 - 0.05, 0]);
    const tt = t.map((x) => x * T);
    clips.strafe = new THREE.AnimationClip('strafe', T, [
      quatTrack(B['thigh.L'], tt, thL), quatTrack(B['thigh.R'], tt, thR),
      quatTrack(B['shin.L'], tt, shL), quatTrack(B['shin.R'], tt, shR), posTrack(B.hips, tt, hp),
    ]);
  }
  // aim poses for the 1D upper-body blend (pitch): up / down; neutral = rest pose
  const aimPose = (name, k) => new THREE.AnimationClip(name, 1, [
    quatTrack(B.spine, [0, 1], [[k * 0.25, 0, 0], [k * 0.25, 0, 0]]),
    quatTrack(B.chest, [0, 1], [[k * 0.35, 0, 0], [k * 0.35, 0, 0]]),
    quatTrack(B.neck, [0, 1], [[k * 0.3, 0, 0], [k * 0.3, 0, 0]]),
    quatTrack(B['upperArm.L'], [0, 1], [[k * 0.35, 0, 0], [k * 0.35, 0, 0]]),
    quatTrack(B['upperArm.R'], [0, 1], [[k * 0.35, 0, 0], [k * 0.35, 0, 0]]),
  ]);
  clips.aimUp = aimPose('aimUp', 1);
  clips.aimDown = aimPose('aimDown', -1);
  // shoot recoil: short kick of chest and arms (played additively)
  clips.shoot = new THREE.AnimationClip('shoot', 0.18, [
    quatTrack(B.chest, [0, 0.04, 0.18], [[0, 0, 0], [0.09, 0.02, 0], [0, 0, 0]]),
    quatTrack(B['upperArm.R'], [0, 0.04, 0.18], [[0, 0, 0], [0.12, 0, 0], [0, 0, 0]]),
    quatTrack(B['upperArm.L'], [0, 0.04, 0.18], [[0, 0, 0], [0.1, 0, 0], [0, 0, 0]]),
    quatTrack(B.head, [0, 0.05, 0.18], [[0, 0, 0], [0.05, 0, 0], [0, 0, 0]]),
  ]);
  // reload: lower the marker, left hand to hopper/pod and back
  clips.reload = new THREE.AnimationClip('reload', 1, [
    quatTrack(B['upperArm.L'], [0, 0.2, 0.45, 0.7, 1], [[0, 0, 0], [0.6, 0, 0.4], [0.9, 0.3, 0.6], [0.5, 0, 0.3], [0, 0, 0]]),
    quatTrack(B['foreArm.L'], [0, 0.2, 0.45, 0.7, 1], [[0, 0, 0], [-0.8, 0, 0], [-1.2, 0, 0], [-0.6, 0, 0], [0, 0, 0]]),
    quatTrack(B['upperArm.R'], [0, 0.25, 0.75, 1], [[0, 0, 0], [-0.45, 0, 0.1], [-0.45, 0, 0.1], [0, 0, 0]]),
    quatTrack(B.chest, [0, 0.3, 0.7, 1], [[0, 0, 0], [0.12, 0.25, 0], [0.12, 0.25, 0], [0, 0, 0]]),
    quatTrack(B.neck, [0, 0.3, 0.7, 1], [[0, 0, 0], [0.3, 0.2, 0], [0.3, 0.2, 0], [0, 0, 0]]),
  ]);
  // hit reaction: flinch backwards (additive)
  clips.hit = new THREE.AnimationClip('hit', 0.4, [
    quatTrack(B.chest, [0, 0.08, 0.4], [[0, 0, 0], [0.35, 0.2, 0.1], [0, 0, 0]]),
    quatTrack(B.head, [0, 0.08, 0.4], [[0, 0, 0], [0.4, -0.2, 0], [0, 0, 0]]),
    quatTrack(B.spine, [0, 0.1, 0.4], [[0, 0, 0], [0.15, 0, 0], [0, 0, 0]]),
  ]);
  // death ("I'm out"): knees buckle, fall to the side, arms drop
  clips.death = new THREE.AnimationClip('death', 1.2, [
    posTrack(B.hips, [0, 0.35, 0.8, 1.2], [[0, 0, 0], [0, -0.3, 0.05], [0.15, -0.75, 0.2], [0.2, -0.82, 0.25]]),
    quatTrack(B.hips, [0, 0.35, 0.8, 1.2], [[0, 0, 0], [0.2, 0, 0.1], [-1.2, 0.2, 0.6], [-1.45, 0.2, 0.7]]),
    quatTrack(B['thigh.L'], [0, 0.35, 1.2], [[0, 0, 0], [-1.1, 0, 0], [-0.6, 0, 0.2]]),
    quatTrack(B['thigh.R'], [0, 0.35, 1.2], [[0, 0, 0], [-1.2, 0, 0], [-0.9, 0, -0.1]]),
    quatTrack(B['shin.L'], [0, 0.35, 1.2], [[0, 0, 0], [1.6, 0, 0], [0.8, 0, 0]]),
    quatTrack(B['shin.R'], [0, 0.35, 1.2], [[0, 0, 0], [1.7, 0, 0], [1.2, 0, 0]]),
    quatTrack(B['upperArm.L'], [0, 0.5, 1.2], [[0, 0, 0], [0.8, 0, 0.3], [1.1, 0, 0.6]]),
    quatTrack(B['upperArm.R'], [0, 0.5, 1.2], [[0, 0, 0], [0.9, 0, -0.4], [1.0, 0, -0.8]]),
    quatTrack(B.neck, [0, 0.6, 1.2], [[0, 0, 0], [0.4, 0.3, 0], [0.5, 0.5, 0.2]]),
    // the hands go slack, the toes point
    quatTrack(B['fingers.L'], [0, 0.4, 1.2], [[0, 0, 0], [0, 0, -0.8], [0, 0, -0.9]]),
    quatTrack(B['fingers.R'], [0, 0.4, 1.2], [[0, 0, 0], [0, 0, 0.9], [0, 0, 1.0]]),
    quatTrack(B['toe.L'], [0, 1.2], [[0, 0, 0], [-0.3, 0, 0]]),
    quatTrack(B['toe.R'], [0, 1.2], [[0, 0, 0], [-0.25, 0, 0]]),
  ]);
  return clips;
}
