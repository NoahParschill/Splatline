// Visual paint effects: world decals (via PaintMarks), splats stuck to characters, burst particles.
import * as THREE from 'three';

export class PaintSplat {
  constructor(scene, paintMarks, rng) {
    this.scene = scene;
    this.marks = paintMarks;
    this.rng = rng; // render-only RNG (does not affect the simulation)
    this.bursts = [];
    const geo = new THREE.SphereGeometry(1, 6, 4);
    this.burstGeo = geo;
    this.splatGeo = new THREE.SphereGeometry(1, 10, 6);
  }

  world(point, normal, color) {
    this.marks.add(point, normal, color, 0.35 + this.rng.next() * 0.35, this.rng.next() * Math.PI * 2);
    this.burst(point, normal, color);
  }

  // Stick a flattened blob of paint to the closest bone of the character view.
  character(view, point, color) {
    let best = null, bd = Infinity;
    const wp = new THREE.Vector3();
    for (const b of Object.values(view.character.bones)) {
      b.getWorldPosition(wp);
      const d = wp.distanceToSquared(point);
      if (d < bd) { bd = d; best = b; }
    }
    if (!best) return;
    const blob = new THREE.Mesh(this.splatGeo, new THREE.MeshStandardMaterial({ color, roughness: 0.2 }));
    blob.scale.set(0.085, 0.07, 0.085);
    best.worldToLocal(blob.position.copy(point));
    best.add(blob);
    view.splats.push(blob);
    this.burst(point, new THREE.Vector3(0, 1, 0), color, 1.6);
  }

  burst(point, normal, color, scale = 1) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 });
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Mesh(this.burstGeo, mat);
      p.scale.setScalar(0.025 * scale);
      p.position.copy(point);
      const v = normal.clone().multiplyScalar(1.5 + this.rng.next() * 2)
        .add(new THREE.Vector3(this.rng.next() - 0.5, this.rng.next() * 0.8, this.rng.next() - 0.5).multiplyScalar(3));
      this.scene.add(p);
      this.bursts.push({ mesh: p, vel: v, life: 0.35 + this.rng.next() * 0.2 });
    }
  }

  update(dt) {
    for (const b of this.bursts) {
      b.life -= dt;
      b.vel.y -= 9.81 * dt;
      b.mesh.position.addScaledVector(b.vel, dt);
      b.mesh.material.opacity = Math.max(0, b.life * 2.5);
      if (b.life <= 0) { this.scene.remove(b.mesh); }
    }
    this.bursts = this.bursts.filter((b) => b.life > 0);
  }
}
