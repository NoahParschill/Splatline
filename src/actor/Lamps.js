// LED vests, weapon lights, head lamps and lasers (looks only: the sim just carries flashOn /
// headOn / laserOn per player).
//  - vest: a big lit plate in the middle of the torso front and back, an LED on each shoulder and
//    one low at the front, each with a soft glow. Team games: the team's
//    colour for everybody in it; free for all: the player's own paint colour.
//  - weapon kit: a small light and a laser module on the side of every marker (L / F)
//  - head lamp on the mask (H)
//  - LampRig (Game): a fixed pool of spot lights (own weapon light, own head lamp and the nearest
//    few lamps of the others; a fixed count, so no shader recompiles when lamps switch), light
//    cones on dark maps, laser lines with a dot where they hit.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { isDarkMap } from '../world/Arena.js';

export const VEST_TEAM = [0x1fd3ff, 0xff3b3b];   // ALPHA cyan, BRAVO red
export const vestColor = (actor, ffa) => (ffa ? actor.color : VEST_TEAM[actor.team] ?? actor.color);

let _glowTex = null;
function glowTexture() {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  _glowTex = new THREE.CanvasTexture(c);
  return _glowTex;
}
const hasDom = () => typeof document !== 'undefined';

// One mesh per material for everything under root (sprites and empty nodes stay): a vest is
// ~45 little boxes, and with 12 players each box as its own draw call adds up to hundreds.
function mergeByMaterial(root) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), by = new Map(), done = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    if (!by.has(o.material)) by.set(o.material, []);
    by.get(o.material).push(g);
    done.push(o);
  });
  for (const o of done) { o.parent.remove(o); o.geometry.dispose(); }
  for (const [mat, list] of by) {
    const m = new THREE.Mesh(mergeGeometries(list), mat);
    m.castShadow = false;
    root.add(m);
    for (const g of list) g.dispose();
  }
  return root;
}

// LED vest, like a laser-tag vest: a big lit plate in the middle of the torso front and back
// (a screen framed by LED bars), an LED pod on each shoulder and one low at the front of the hips.
// Returns the chest part; userData.extras lists the parts for other bones ({ bone, obj }).
// Bone-local: -z is the front. In the bind pose the chest bone is at y 1.30, the torso surface at
// y 1.22 is at z -0.135 (front) / +0.118 (back); the shoulder bones are at x +-0.17, y 1.48.
function ledBox(parent, mat, w, h, d, x, y, z, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.rotation.z = rz;
  parent.add(m);
  return m;
}
export function buildVest(color) {
  const base = new THREE.Color(color);
  const housing = new THREE.MeshStandardMaterial({ color: 0x121419, roughness: 0.45, metalness: 0.35 });
  const hot = new THREE.MeshBasicMaterial({ toneMapped: false });      // bright core of the LED bars (nearly white)
  const led = new THREE.MeshBasicMaterial({ toneMapped: false });      // coloured edge of the LEDs
  const screen = new THREE.MeshBasicMaterial({ toneMapped: false });   // the display, dimly lit
  const glows = [];
  const glow = (parent, w, h, x, y, z, op) => {
    if (!hasDom()) return;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    s.scale.set(w, h, 1); s.position.set(x, y, z);
    s.userData.op = op;
    parent.add(s); glows.push(s);
  };

  const g = new THREE.Group();
  g.name = 'ledVest';
  const Y = -0.08;   // middle of the torso (world y 1.22)
  for (const side of [-1, 1]) {   // -1 front, +1 back
    const plate = new THREE.Group();
    plate.position.set(0, Y, side < 0 ? -0.135 : 0.118);
    if (side > 0) plate.rotation.y = Math.PI;   // plate-local -z faces out
    g.add(plate);
    const f = -0.042;                            // outer face of the housing
    ledBox(plate, housing, 0.29, 0.25, 0.05, 0, 0, -0.017);         // reaches into the torso: no gap
    ledBox(plate, screen, 0.15, 0.12, 0.006, 0, 0.014, f);          // display
    ledBox(plate, hot, 0.11, 0.014, 0.007, 0, 0.03, f - 0.001);     // logo lines on it
    ledBox(plate, hot, 0.07, 0.01, 0.007, 0, 0.0, f - 0.001);
    for (const sx of [-1, 1]) {
      ledBox(plate, led, 0.044, 0.22, 0.01, sx * 0.117, 0, f);      // side bars
      ledBox(plate, hot, 0.026, 0.2, 0.012, sx * 0.117, 0, f - 0.002);
      ledBox(plate, led, 0.09, 0.028, 0.01, sx * 0.043, -0.084, f, sx * 0.3);   // chevron below the display
      ledBox(plate, hot, 0.078, 0.013, 0.012, sx * 0.043, -0.084, f - 0.002, sx * 0.3);
    }
    ledBox(plate, led, 0.18, 0.02, 0.01, 0, 0.094, f);              // top bar
    ledBox(plate, hot, 0.16, 0.009, 0.012, 0, 0.094, f - 0.002);
    glow(plate, 0.95, 0.8, 0, 0, f - 0.06, 1);
    glow(plate, 0.42, 0.38, 0, 0, f - 0.04, 0.9);
  }

  const extras = [];
  for (const [bone, sx] of [['shoulder.L', -1], ['shoulder.R', 1]]) {
    const p = new THREE.Group();
    p.position.set(sx * 0.035, 0.072, 0);   // on top of the shoulder (world y ~1.55)
    ledBox(p, housing, 0.075, 0.026, 0.11, 0, 0, 0);
    ledBox(p, led, 0.055, 0.012, 0.085, 0, 0.016, 0);
    ledBox(p, hot, 0.035, 0.014, 0.065, 0, 0.017, 0);
    for (const z of [-0.056, 0.056]) ledBox(p, led, 0.055, 0.016, 0.008, 0, 0.002, z);   // front / back edge
    glow(p, 0.38, 0.3, 0, 0.03, 0, 1);
    extras.push({ bone, obj: p });
  }
  {
    const p = new THREE.Group();
    p.position.set(0, -0.115, -0.138);   // low at the front of the hips (world y ~0.865)
    ledBox(p, housing, 0.085, 0.06, 0.025, 0, 0, 0);
    ledBox(p, led, 0.06, 0.036, 0.008, 0, 0, -0.014);
    ledBox(p, hot, 0.04, 0.018, 0.01, 0, 0, -0.016);
    glow(p, 0.34, 0.26, 0, 0, -0.05, 1);
    extras.push({ bone: 'hips', obj: p });
  }

  for (const o of [g, ...extras.map((e) => e.obj)]) mergeByMaterial(o);
  g.userData = { hot, led, screen, glows, extras, base, housing };
  setVest(g, 'on', 0);
  return g;
}

// on: lit; off: dark (out); blink: downed or spawn-protected
const _white = new THREE.Color(0xffffff), _navy = new THREE.Color(0x0a1220);
export function setVest(vest, state, time) {
  const u = vest.userData;
  const k = state === 'off' ? 0.1 : state === 'blink' ? (Math.sin(time * 14) > 0 ? 1 : 0.18) : 1;
  if (u.k === k) return;
  u.k = k;
  u.led.color.copy(u.base).multiplyScalar(k);
  u.hot.color.copy(u.base).lerp(_white, 0.6).multiplyScalar(k);
  u.screen.color.copy(u.base).multiplyScalar(0.3 * k).lerp(_navy, 0.4);
  for (const s of u.glows) s.material.opacity = s.userData.op * (k < 0.5 ? k * 0.4 : k);
}

// Lens of a lamp: dark glass when off; on, a warm white face with a hot core inside a metal bezel.
const LENS_OFF = 0x34373c, LENS_ON = 0xfff3dc;
function lampHead(parent, r, z, body, bezelMat) {
  const lens = new THREE.MeshBasicMaterial({ color: LENS_OFF, toneMapped: false });
  const core = new THREE.MeshBasicMaterial({ color: 0x1c1d20, toneMapped: false });
  const bezel = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.28, r * 1.18, 0.014, 18, 1, true).rotateX(Math.PI / 2), bezelMat);
  bezel.position.z = z - 0.003;
  const back = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.18, r * 1.05, 0.02, 18).rotateX(Math.PI / 2), body);
  back.position.z = z + 0.013;
  const face = new THREE.Mesh(new THREE.CircleGeometry(r, 18), lens);
  face.position.z = z; face.rotation.y = Math.PI;
  const hot = new THREE.Mesh(new THREE.CircleGeometry(r * 0.45, 14), core);
  hot.position.z = z - 0.0005; hot.rotation.y = Math.PI;
  parent.add(bezel, back, face, hot);
  return { lens, core };
}
function setLens(u, on) {
  u.lens.color.setHex(on ? LENS_ON : LENS_OFF);
  u.core.color.setHex(on ? 0xffffff : 0x1c1d20);
}

// Light + laser module for the side of a weapon (gun-local: -z forward).
export function buildGunKit() {
  const g = new THREE.Group();
  g.name = 'gunKit';
  const body = new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.45, metalness: 0.6 });
  const bezel = new THREE.MeshStandardMaterial({ color: 0x8a9099, roughness: 0.3, metalness: 0.9 });
  const laserLens = new THREE.MeshBasicMaterial({ color: 0x401010, toneMapped: false });
  const torch = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.085, 14).rotateX(Math.PI / 2), body);
  torch.position.z = 0.005;
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.012, 10).rotateX(Math.PI / 2), bezel);
  tail.position.z = 0.052;
  for (const z of [0.0, 0.02]) {   // grip rings
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.0168, 0.0168, 0.004, 14).rotateX(Math.PI / 2), bezel);
    r.position.z = z; g.add(r);
  }
  const lamp = lampHead(g, 0.015, -0.0535, body, bezel);
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.02, 0.06), body);
  box.position.set(0, -0.03, 0.01);
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.005, 8), laserLens);
  dot.position.set(0, -0.03, -0.0205); dot.rotation.y = Math.PI;
  const lampAt = new THREE.Object3D(); lampAt.position.z = -0.06;
  const laserAt = new THREE.Object3D(); laserAt.position.set(0, -0.03, -0.025);
  g.add(torch, tail, box, dot, lampAt, laserAt);
  mergeByMaterial(g);
  g.userData = { ...lamp, laserLens, lampAt, laserAt };
  return g;
}

// Mounts a kit on the right side of a weapon model, towards its front.
export function mountGunKit(gun, kit) {
  const m = gun.matrix.clone(), p = gun.parent;
  if (p) p.remove(gun);
  gun.position.set(0, 0, 0); gun.quaternion.identity(); gun.scale.set(1, 1, 1); gun.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(gun);
  m.decompose(gun.position, gun.quaternion, gun.scale);
  if (p) p.add(gun);
  const len = bb.max.z - bb.min.z;
  kit.position.set(Math.min(0.06, bb.max.x + 0.012), (bb.min.y + bb.max.y) / 2 + 0.01, bb.min.z + Math.min(0.2, len * 0.3));
  gun.add(kit);
  return kit;
}

export function setKit(kit, flash, laser) {
  const u = kit.userData;
  setLens(u, flash);
  u.laserLens.color.setHex(laser ? 0xff2a2a : 0x401010);
}

// Head lamp on the helmet (head-bone local: the face is at -z): a housing with a big round lens on
// a clip, side knobs to tilt it.
export function buildHeadLamp() {
  const g = new THREE.Group();
  g.name = 'headLamp';
  const body = new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.5, metalness: 0.3 });
  const bezel = new THREE.MeshStandardMaterial({ color: 0x8a9099, roughness: 0.3, metalness: 0.9 });
  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.042, 0.03), body);
  housing.position.z = 0.002;
  const clip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.04), body);
  clip.position.set(0, -0.024, 0.01);
  for (const sx of [-1, 1]) {
    const k = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.008, 10).rotateZ(Math.PI / 2), bezel);
    k.position.x = sx * 0.036; g.add(k);
  }
  const lamp = lampHead(g, 0.016, -0.026, body, bezel);
  const at = new THREE.Object3D(); at.position.z = -0.035;
  g.add(housing, clip, at);
  mergeByMaterial(g);
  g.position.set(0, 0.19, -0.128);   // on the helmet, above the visor brim
  g.userData = { ...lamp, at };
  return g;
}
export function setHeadLamp(h, on) { setLens(h.userData, on); }

// ------------------------------------------------------------------ Game side
const BEAM_LEN = 6;
function beamGeometry(radius) {
  // open cone, tip at the origin, opening along -z; uv.y 0 at the tip
  const g = new THREE.CylinderGeometry(radius, 0.03, BEAM_LEN, 28, 1, true);
  g.translate(0, BEAM_LEN / 2, 0).rotateX(-Math.PI / 2);
  return g;
}
// Light cone: brightest along its axis (soft edges where the view grazes the cone wall) and near
// the lamp, fading out along its length.
function beamMaterial(opacity) {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(0xfff1d8) }, opacity: { value: opacity } },
    vertexShader: `varying float vT; varying vec3 vN; varying vec3 vV;
      void main() {
        vT = uv.y;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 color; uniform float opacity; varying float vT; varying vec3 vN; varying vec3 vV;
      void main() {
        float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
        float along = smoothstep(0.0, 0.03, vT) * pow(1.0 - vT, 1.7) * (1.0 + 1.5 * exp(-vT * 14.0));
        gl_FragColor = vec4(color, opacity * edge * along);
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  });
}

// Spot lights (candela, decay 2 like the map lamps): the weapon light reaches ~20 m, the head lamp
// lights the near surroundings.
const LAMP = { flash: { intensity: 70, dist: 22 }, head: { intensity: 20, dist: 12 } };

export class LampRig {
  constructor(scene, { others = 3 } = {}) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'lamps';
    scene.add(this.group);
    const spot = (angle, penumbra, dist, intensity) => {
      const s = new THREE.SpotLight(0xfff1dc, 0, dist, angle, penumbra, 2);   // real falloff: bright up close, gone in the distance
      s.userData.full = intensity;
      s.castShadow = false;
      this.group.add(s, s.target);
      return s;
    };
    // weapon light: a tight bright throw; head lamp: a wide soft flood
    this.ownFlash = spot(0.3, 0.7, LAMP.flash.dist, LAMP.flash.intensity);
    this.ownHead = spot(0.55, 0.95, LAMP.head.dist, LAMP.head.intensity);
    for (const s of [this.ownFlash, this.ownHead]) s.userData.noViewModel = true;   // would burn out the own weapon
    this.pool = Array.from({ length: others }, () => spot(0.3, 0.7, LAMP.flash.dist, LAMP.flash.intensity));
    this.beamGeo = { flash: beamGeometry(1.05), head: beamGeometry(1.9) };
    this.beamMat = hasDom() ? { flash: beamMaterial(0.2), head: beamMaterial(0.11) } : { flash: new THREE.MeshBasicMaterial(), head: new THREE.MeshBasicMaterial() };
    this.beams = [];      // reusable cone meshes
    this.flares = [];     // reusable lens glows of the others' lamps
    this.lasers = [];     // reusable { line, dot }
    this.laserMat = new THREE.LineBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.85, toneMapped: false });
    this.dotMat = hasDom() ? new THREE.SpriteMaterial({ map: glowTexture(), color: 0xff3030, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }) : null;
    this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._d = new THREE.Vector3(); this._e = new THREE.Vector3();
    const { line, dot } = this.laser(0);
    this.preload = [this.beam(0, 'flash'), this.beam(1, 'head'), this.flare(0), line, dot];
    for (const o of this.preload) o.visible = false;
  }

  beam(i, kind) {
    let b = this.beams[i];
    if (!b) { b = new THREE.Mesh(this.beamGeo.flash, this.beamMat.flash); b.frustumCulled = false; this.group.add(b); this.beams[i] = b; }
    b.geometry = this.beamGeo[kind]; b.material = this.beamMat[kind];
    b.visible = true;
    return b;
  }

  flare(i) {
    let f = this.flares[i];
    if (!f) {
      f = hasDom() ? new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xfff1dc, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })) : new THREE.Object3D();
      f.frustumCulled = false;
      this.group.add(f); this.flares[i] = f;
    }
    f.visible = true;
    return f;
  }

  laser(i) {
    let l = this.lasers[i];
    if (!l) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const line = new THREE.Line(g, this.laserMat); line.frustumCulled = false;
      const dot = this.dotMat ? new THREE.Sprite(this.dotMat) : new THREE.Object3D();
      dot.scale.setScalar(0.09);
      this.group.add(line, dot);
      l = this.lasers[i] = { line, dot };
    }
    l.line.visible = true; l.dot.visible = true;
    return l;
  }

  static aim(s, from, dir) {
    s.position.copy(from);
    s.target.position.copy(from).addScaledVector(dir, 10);
    s.target.updateMatrixWorld();
  }

  // emitters: [{ actor, me, flash: Object3D|null, head: Object3D|null, laser: Object3D|null }]
  update({ map, occ, camera, emitters }) {
    const dark = isDarkMap(map);
    for (const b of this.beams) b.visible = false;
    for (const f of this.flares) f.visible = false;
    for (const l of this.lasers) { l.line.visible = false; l.dot.visible = false; }
    this.ownFlash.intensity = 0; this.ownHead.intensity = 0;
    for (const s of this.pool) s.intensity = 0;
    const cam = camera.getWorldPosition(this._e);
    const others = [];
    let nb = 0, nl = 0, nf = 0;
    for (const em of emitters) {
      const a = em.actor;
      const dir = a.forward(this._d.clone());
      if (em.me) {
        if (a.flashOn && em.flash) LampRig.aim(this.ownFlash, em.flash.getWorldPosition(this._a), dir), (this.ownFlash.intensity = this.ownFlash.userData.full);
        if (a.headOn) LampRig.aim(this.ownHead, this._a.copy(cam).addScaledVector(dir, 0.1).add(new THREE.Vector3(0, 0.08, 0)), dir), (this.ownHead.intensity = this.ownHead.userData.full);
      } else {
        for (const kind of ['flash', 'head']) {
          if (!(kind === 'flash' ? a.flashOn : a.headOn) || !em[kind]) continue;
          const p = em[kind].getWorldPosition(new THREE.Vector3());
          const toCam = this._b.copy(cam).sub(p);
          const dist = toCam.length();
          others.push({ p, dir: dir.clone(), d: dist * dist, kind });
          // lens glow: small from the side, dazzling when the lamp points at the camera
          const facing = Math.max(0, dir.dot(toCam) / Math.max(dist, 1e-3));
          const f = this.flare(nf++);
          f.position.copy(p).addScaledVector(toCam, 0.06 / Math.max(dist, 0.06));
          const s = (kind === 'flash' ? 0.15 : 0.18) * (1 + 3 * facing ** 12) * (dark ? 1.3 : 1) * Math.max(1, dist / 25);
          f.scale.set(s, s, 1);
          if (f.material) f.material.opacity = 0.55 + 0.45 * facing * facing;
          if (dark) {
            const b = this.beam(nb++, kind);
            b.position.copy(p);
            b.lookAt(this._b.copy(p).sub(dir));   // lookAt points +z at the target: the cone opens along -z
          }
        }
      }
      if (a.laserOn && em.laser) {
        const from = em.laser.getWorldPosition(new THREE.Vector3());
        const eye = a.eye(new THREE.Vector3());
        const far = this._b.copy(eye).addScaledVector(dir, 80);
        const hit = occ.raycast(eye, far);
        const end = hit ? hit.point : far;
        const l = this.laser(nl++);
        const arr = l.line.geometry.attributes.position.array;
        arr[0] = from.x; arr[1] = from.y; arr[2] = from.z; arr[3] = end.x; arr[4] = end.y; arr[5] = end.z;
        l.line.geometry.attributes.position.needsUpdate = true;
        l.dot.position.copy(end);
        l.dot.visible = !!hit;
      }
    }
    // the nearest lamps of the others light the scene for real
    others.sort((x, y) => x.d - y.d);
    this.pool.forEach((s, i) => {
      const o = others[i];
      if (!o) return;
      LampRig.aim(s, o.p, o.dir);
      const k = LAMP[o.kind];
      s.angle = o.kind === 'head' ? 0.55 : 0.3;
      s.penumbra = o.kind === 'head' ? 0.95 : 0.7;
      s.distance = k.dist;
      s.intensity = k.intensity;
    });
  }

  dispose() { this.scene.remove(this.group); }
}
