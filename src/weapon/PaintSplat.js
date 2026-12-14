// Visual paint effects: floor paint (PaintLayer), wall decals with drips (PaintMarks), splats stuck to
// characters, burst particles whose droplets also land as small dots on the floor.
// Sizes are deliberately bigger than real paintball splats: the yard is meant to get colourful.
import * as THREE from 'three';

const MAX_PARTS = 320;
const UP = new THREE.Vector3(0,1,0);
const TAU = Math.PI * 2;

export class PaintSplat {
  constructor(scene, paintMarks, rng, paintLayer = null) {
    this.scene = scene;
    this.marks = paintMarks;
    this.layer = paintLayer;
    this._trail = new WeakMap();
    this.rng = rng; // render-only RNG (does not affect the simulation)
    this.parts = [];
    // A small sky reflection stays readable even when the drop is only a
    // few pixels across. All drops still share one draw, including on mobile.
    const coating = new THREE.MeshMatcapMaterial();
    coating.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        vec2 spot = uv - vec2(0.35, 0.72);
        float glint = max(0.0, 1.0 - dot(spot, spot) * 29.0);
        float rim = pow4(1.0 - saturate(dot(normal, viewDir)));
        outgoingLight = diffuseColor.rgb * (0.54 + 0.76 * uv.y)
          + vec3(0.91, 0.97, 1.0) * (1.45 * glint * glint + 0.18 * rim);
        #include <opaque_fragment>`);
    };
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 5), coating, MAX_PARTS);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, new THREE.Color());
    this.mesh.name = 'paintDroplets';
    scene.add(this.mesh);
    this._m = new THREE.Matrix4(); this._dir = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3();
  }

  // e: the splat event ({ ball, box, grenade }) for travel direction and the surface that was hit
  world(point, normal, color, e = {}) {
    const rng = this.rng, grenade = !!e.grenade;
    if (this.layer && !e.box && normal.y > 0.9 && point.y < 0.05) {
      // floor: a big splat stretched along the ball's travel, plus droplets thrown forward
      let ang = rng.next() * TAU, stretch = 1;
      const v = e.ball?.vel;
      if (v) {
        const hs = Math.hypot(v.x, v.z);
        if (hs > 1e-3) { ang = Math.atan2(v.z, v.x); stretch = 1 + Math.min(0.9, (hs / (Math.abs(v.y) + 1e-3)) * 0.12); }
      }
      const size = grenade ? 1.7 + rng.next() * 1.0 : 1.25 + rng.next() * 0.75;
      this.layer.stamp(point.x, point.z, color, size * stretch, size, ang, Math.floor(rng.next() * 3));
      const drops = grenade ? 3 : 4 + Math.floor(rng.next() * 4);
      for (let i = 0; i < drops; i++) {
        const a = ang + (rng.next() - 0.5) * (v ? 1.1 : TAU);
        const d = size * (0.5 + rng.next() * 0.8) * (v ? stretch : 1);
        const s = 0.07 + rng.next() * 0.18;
        this.layer.stamp(point.x + Math.cos(a) * d, point.z + Math.sin(a) * d, color, s * 1.5, s, a, Math.floor(rng.next() * 3));
      }
    } else {
      // wall / cover / net: decal clipped to the box, drips on vertical faces
      const can = e.box?.kind === 'can';
      const size = (grenade ? 1.3 + rng.next() * 0.7 : 0.85 + rng.next() * 0.5) * (can ? 0.7 : 1);
      this.marks.add(point, normal, color, size, rng.next() * TAU, { box: e.box, cell: Math.floor(rng.next() * 3) });
      if (Math.abs(normal.y) < 0.3 && !can && rng.chance(0.75)) {
        const off = (rng.next() - 0.5) * size * 0.4;
        const side = new THREE.Vector3(-normal.z, 0, normal.x).normalize();
        const top = point.clone().addScaledVector(side, off);
        top.y -= size * 0.1;
        this.marks.drip(top, normal, color, size * (0.35 + rng.next() * 0.2), size * (0.9 + rng.next() * 1.1), e.box);
      }
    }
    this.burst(point, normal, color, grenade ? 1.4 : 1);
  }

  // Paintballs shed droplets in flight: every ~1.6 m a small dot lands on the floor below.
  trail(balls) {
    if (!this.layer) return;
    const rng = this.rng;
    for (const b of balls) {
      if (!b.alive || b.pos.y > 4) continue;
      let t = this._trail.get(b);
      if (!t) { t = { x: b.pos.x, z: b.pos.z, next: 1 + rng.next() * 1.5 }; this._trail.set(b, t); continue; }
      const d = Math.hypot(b.pos.x - t.x, b.pos.z - t.z);
      if (d < t.next) continue;
      t.x = b.pos.x; t.z = b.pos.z; t.next = 1.1 + rng.next() * 1.0;
      const s = 0.1 + rng.next() * 0.17;
      const a = Math.atan2(b.vel.z, b.vel.x);
      this.layer.stamp(b.pos.x + (rng.next() - 0.5) * 0.3, b.pos.z + (rng.next() - 0.5) * 0.3, b.color, s * 1.6, s, a, Math.floor(rng.next() * 3));
    }
  }

  // Grenade burst close to the floor: a large pool of paint under it.
  pool(pos, color, radius) {
    if (!this.layer || pos.y > 1.6) return;
    const rng = this.rng, r = radius * (1 - pos.y / 2.4);
    this.layer.stamp(pos.x, pos.z, color, r * 2, r * 2, rng.next() * TAU, Math.floor(rng.next() * 3));
    for (let i = 0; i < 6; i++) {
      const a = rng.next() * TAU, d = r * (0.8 + rng.next() * 0.5), s = r * (0.3 + rng.next() * 0.3);
      this.layer.stamp(pos.x + Math.cos(a) * d, pos.z + Math.sin(a) * d, color, s, s, rng.next() * TAU, Math.floor(rng.next() * 3));
    }
  }

  // Paint on a character sticks to its animated rig (see CharacterView.addPaint).
  character(view, point, color, { scale = 1, blobs = 3, burst = true } = {}) {
    for (let i = 0; i < blobs; i++) {
      const p = point.clone().add(new THREE.Vector3(this.rng.next() - 0.5, this.rng.next() - 0.5, this.rng.next() - 0.5).multiplyScalar(0.16 * scale));
      view.addPaint(p, color, this.rng, i === 0 ? 1.25 * scale : 0.7 * scale);
    }
    if (burst) this.burst(point, new THREE.Vector3(0, 1, 0), color, 1.6);
  }

  // Droplets: one instanced mesh for all bursts (shrink out instead of per-particle opacity).
  burst(point, normal, color, scale = 1) {
    for (let i = 0; i < 7; i++) {
      if (this.parts.length >= MAX_PARTS) this.parts.shift();
      const v = normal.clone().multiplyScalar(1.5 + this.rng.next() * 2)
        .add(new THREE.Vector3(this.rng.next() - 0.5, this.rng.next() * 0.8, this.rng.next() - 0.5).multiplyScalar(3));
      const life = 0.3 + this.rng.next() * 0.25;
      this.parts.push({ pos: point.clone(), vel: v, life, max: life, size: (0.018 + this.rng.next() * 0.018) * scale, color: new THREE.Color(color) });
    }
  }

  update(dt) {
    if (!this.parts.length) return;
    let n = 0;
    for (const p of this.parts) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vel.y -= 9.81 * dt;
      p.pos.addScaledVector(p.vel, dt);
      if (p.pos.y < 0.01) {
        p.pos.y = 0.01; p.vel.set(0, 0, 0);
        if (!p.landed && this.layer) {
          // droplets leave small dots where they land
          p.landed = true;
          const s = p.size * (4 + this.rng.next() * 3);
          this.layer.stamp(p.pos.x, p.pos.z, p.color, s, s, this.rng.next() * TAU, Math.floor(this.rng.next() * 3));
        }
      }
      const size=p.size*Math.min(1,p.life/p.max*1.6);
      if (p.landed) {
        this._q.identity();
        this._s.set(size*1.45,size*0.26,size*1.45);
      } else {
        const stretch=1+Math.min(1.15,p.vel.length()*0.16);
        this._s.set(size*.87,size*stretch,size*.87);
        this._q.setFromUnitVectors(UP,this._dir.copy(p.vel).normalize());
      }
      this._m.compose(p.pos, this._q, this._s);
      this.mesh.setMatrixAt(n, this._m);
      this.mesh.setColorAt(n, p.color);
      this.parts[n++] = p;
    }
    this.parts.length = n;
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  clear() { this.parts.length = 0; this.mesh.count = 0; }
}
