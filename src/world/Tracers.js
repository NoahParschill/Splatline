// Paintball tracers: bright instanced ball cores + short fading streaks in the shooter's paint colour.
// Streaks are clipped to stay outside a small sphere around the camera so they never fill the view,
// and a point-blank shot that resolves within one simulation tick still leaves a visible streak.
import * as THREE from 'three';

const MAX_CORES = 96;
const MAX_STREAKS = 128;
const NEAR_CLIP = 0.9;      // m around the camera
const STREAK_LEN = 2.2;     // m behind a flying ball
const FADE = 0.16;          // s for the after-impact streak

export class Tracers {
  constructor(scene) {
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.cores = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), coreMat, MAX_CORES);
    this.cores.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cores.count = 0;
    this.cores.frustumCulled = false;
    this.cores.name = 'tracerCores';
    // unit streak: a thin box from z=0 to z=1, scaled per instance
    const sg = new THREE.BoxGeometry(1, 1, 1); sg.translate(0, 0, 0.5);
    const streakMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
    this.streaks = new THREE.InstancedMesh(sg, streakMat, MAX_STREAKS);
    this.streaks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.streaks.count = 0;
    this.streaks.frustumCulled = false;
    this.streaks.name = 'tracerStreaks';
    this.streaks.renderOrder = 2;
    scene.add(this.cores, this.streaks);
    // init instance colours
    this.cores.setColorAt(0, new THREE.Color()); this.streaks.setColorAt(0, new THREE.Color());
    this.fading = [];   // { a, b, color, life }
    this.setStyle('gun');
    this.stats = { coresDrawn: 0, streaksDrawn: 0, fadingCreated: 0 };
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._c = new THREE.Color();
    this._z = new THREE.Vector3(0, 0, 1); this._d = new THREE.Vector3(); this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._p = new THREE.Vector3();
  }

  // 'gun': paintballs; 'spell': bigger glowing bolts with longer, wider trails (wizard map);
  // 'laser': long thin bolts (sci-fi maps)
  setStyle(style) {
    this.style = style;
    const [core, w, len] = { spell: [0.045, 0.032, 3.4], laser: [0.028, 0.024, 4.6] }[style] || [0.022, 0.012, STREAK_LEN];
    this.coreSize = core; this.streakW = w; this.streakLen = len;
  }

  // Ball finished (hit / splat). If it never got rendered in flight, draw its whole path once.
  onImpact(ball, point) {
    const from = ball.renderedOnce ? ball.lastDrawn || ball.origin : ball.origin;
    this.fading.push({ a: from.clone(), b: point.clone(), color: ball.color, life: FADE });
    this.stats.fadingCreated++;
  }

  // Clip segment a->b against a sphere around the camera (keep the part outside).
  clip(a, b, cam) {
    const ab = this._d.subVectors(b, a);
    const len = ab.length();
    if (len < 1e-4) return false;
    const da = a.distanceTo(cam), db = b.distanceTo(cam);
    if (da >= NEAR_CLIP && db >= NEAR_CLIP) return true;
    if (da < NEAR_CLIP && db < NEAR_CLIP) return false;
    // move the inside end out to the sphere surface (bisection is plenty here)
    let lo = 0, hi = 1;
    const inA = da < NEAR_CLIP;
    for (let i = 0; i < 12; i++) {
      const m = (lo + hi) / 2;
      const p = this._p.copy(a).addScaledVector(ab, m);
      const inside = p.distanceTo(cam) < NEAR_CLIP;
      if (inside === inA) lo = m; else hi = m;
    }
    const t = (lo + hi) / 2;
    if (inA) a.addScaledVector(ab, t); else b.copy(a).addScaledVector(ab, t);
    return true;
  }

  setStreak(i, a, b, color, width) {
    const d = this._d.subVectors(b, a);
    const len = d.length();
    this._q.setFromUnitVectors(this._z, d.divideScalar(len));
    this._s.set(width, width, len);
    this._m.compose(a, this._q, this._s);
    this.streaks.setMatrixAt(i, this._m);
    this.streaks.setColorAt(i, this._c.set(color));
  }

  update(balls, alpha, dt, cam) {
    let nc = 0, ns = 0;
    for (const b of balls) {
      if (!b.alive || nc >= MAX_CORES) continue;
      b.origin ??= b.prev.clone();
      const p = this._a.lerpVectors(b.prev, b.pos, alpha);
      // core (slightly larger than a real 17 mm ball so it reads on screen)
      if (p.distanceTo(cam) > 0.6) {
        this._m.compose(p, this._q.identity(), this._s.setScalar(this.coreSize));
        this.cores.setMatrixAt(nc, this._m);
        this.cores.setColorAt(nc, this._c.set(b.color).multiplyScalar(1.6));
        nc++;
      }
      // streak behind the ball, never longer than the distance travelled
      const speed = b.vel.length();
      const back = Math.min(this.streakLen, speed * 0.03 * (this.streakLen / STREAK_LEN), p.distanceTo(b.origin));
      const a = this._b.copy(b.vel).normalize().multiplyScalar(-back).add(p);
      const bEnd = p.clone();
      if (ns < MAX_STREAKS && back > 0.05 && this.clip(a, bEnd, cam)) this.setStreak(ns++, a, bEnd, b.color, this.streakW);
      b.renderedOnce = true;
      b.lastDrawn = p.clone();
    }
    for (const f of this.fading) {
      f.life -= dt;
      if (f.life <= 0 || ns >= MAX_STREAKS) continue;
      const k = f.life / FADE;
      const a = f.a.clone(), b = f.b.clone();
      // the streak shrinks toward the impact point while it fades
      a.lerp(b, 1 - k);
      if (this.clip(a, b, cam) && a.distanceToSquared(b) > 1e-4) this.setStreak(ns++, a, b, f.color, this.streakW * (0.4 + 0.6 * k));
    }
    this.fading = this.fading.filter((f) => f.life > 0);
    this.cores.count = nc; this.streaks.count = ns;
    this.cores.instanceMatrix.needsUpdate = true; this.streaks.instanceMatrix.needsUpdate = true;
    if (this.cores.instanceColor) this.cores.instanceColor.needsUpdate = true;
    if (this.streaks.instanceColor) this.streaks.instanceColor.needsUpdate = true;
    this.stats.coresDrawn = nc; this.stats.streaksDrawn = ns;
  }

  clear() { this.fading.length = 0; this.cores.count = 0; this.streaks.count = 0; }
}
