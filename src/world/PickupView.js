// Power-ups on the map: a glowing ring on the ground at every spot and, while it is ready, a small
// floating, turning model of the power-up (a broom instead of the jetpack on the wizard map).
// A ring that is waiting for its next power-up shows how long it still takes as a filling arc.
import * as THREE from 'three';
import { POWER } from '../core/Pickups.js';
import { POWER_UI } from '../ui/HUD.js';

const mat = (color, emissive = 0.35, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.25, emissive: color, emissiveIntensity: emissive, ...extra });

function icon(kind) {
  const g = new THREE.Group();
  const add = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = true; g.add(o); return o; };
  const c = new THREE.Color(POWER_UI[kind].color);
  if (kind === 'jetpack') {
    const body = mat(0x9aa3ad, 0.05, { metalness: 0.7, roughness: 0.3 }), trim = mat(c, 0.4);
    for (const x of [-0.11, 0.11]) {
      add(new THREE.CylinderGeometry(0.085, 0.085, 0.42, 14), body, x, 0, 0);
      add(new THREE.SphereGeometry(0.085, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), body, x, 0.21, 0);
      add(new THREE.CylinderGeometry(0.06, 0.09, 0.08, 12), trim, x, -0.25, 0);
      add(new THREE.ConeGeometry(0.06, 0.2, 10), mat(0xffb347, 1.6, { transparent: true, opacity: 0.85 }), x, -0.39, 0, Math.PI);
    }
    add(new THREE.BoxGeometry(0.12, 0.3, 0.08), trim, 0, 0.02, -0.03);
  } else if (kind === 'broom') {
    const wood = mat(0x8a5a2b, 0.05, { metalness: 0 }), straw = mat(0xd9b45a, 0.1, { metalness: 0 });
    add(new THREE.CylinderGeometry(0.025, 0.03, 1.1, 8), wood, 0, 0, 0, 0, 0, Math.PI / 2 - 0.25);
    add(new THREE.ConeGeometry(0.13, 0.42, 14, 1, true), straw, -0.62, -0.16, 0, 0, 0, Math.PI / 2 - 0.25);
    add(new THREE.TorusGeometry(0.035, 0.012, 6, 12), mat(c, 0.6), -0.43, -0.11, 0, 0, Math.PI / 2, 0);
  } else if (kind === 'shield') {
    add(new THREE.SphereGeometry(0.3, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), mat(c, 0.7, { transparent: true, opacity: 0.55, side: THREE.DoubleSide }), 0, -0.12, 0);
    add(new THREE.TorusGeometry(0.3, 0.03, 8, 32), mat(c, 0.9), 0, -0.12, 0, Math.PI / 2);
  } else if (kind === 'speed') {
    const m = mat(c, 0.7);
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.26, 0.07, 0.07), m, -0.14 + i * 0.16 + 0.06, s * 0.08, 0, 0, 0, s * 0.85);
  } else if (kind === 'rapid') {
    const brass = mat(0xd8a640, 0.2, { metalness: 0.8, roughness: 0.25 }), tip = mat(c, 0.8);
    for (const x of [-0.13, 0, 0.13]) {
      add(new THREE.CylinderGeometry(0.045, 0.045, 0.26, 12), brass, x, -0.04, 0);
      add(new THREE.SphereGeometry(0.045, 12, 8), tip, x, 0.09, 0);
    }
  } else if (kind === 'armor') {
    const plate = mat(c, 0.3, { metalness: 0.6 });
    const s = new THREE.Shape();
    s.moveTo(-0.22, 0.2); s.lineTo(0.22, 0.2); s.lineTo(0.2, -0.08); s.quadraticCurveTo(0.12, -0.24, 0, -0.3); s.quadraticCurveTo(-0.12, -0.24, -0.2, -0.08); s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 });
    geo.translate(0, 0, -0.03);
    add(geo, plate);
    add(new THREE.BoxGeometry(0.06, 0.3, 0.02), mat(0xffffff, 0.6), 0, -0.02, 0.06);
  } else {   // supply crate
    add(new THREE.BoxGeometry(0.4, 0.3, 0.3), mat(0x6b7a3a, 0.08, { metalness: 0.1 }));
    const band = mat(c, 0.6);
    add(new THREE.BoxGeometry(0.42, 0.05, 0.32), band, 0, 0.05, 0);
    add(new THREE.BoxGeometry(0.08, 0.32, 0.32), band, 0, 0, 0);
  }
  return g;
}

function ringTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 30, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.72, 'rgba(255,255,255,0.15)');
  gr.addColorStop(0.86, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class PickupView {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'pickups';
    scene.add(this.root);
    this.ringTex = ringTexture();
    this.icons = {};
    this.spots = [];
    this.style = 'gun';
  }

  iconFor(kind) {
    if (!this.icons[kind]) this.icons[kind] = icon(kind);
    return this.icons[kind].clone();
  }

  setStyle(style) {
    if (style === this.style) return;
    this.style = style;
    for (const s of this.spots) { if (s.icon) this.root.remove(s.icon); s.icon = null; s.kind = null; }
  }

  clear() {
    for (const s of this.spots) { this.root.remove(s.group); s.ring.material.dispose(); s.arc.geometry.dispose(); }
    this.spots = [];
  }

  build(list) {
    this.clear();
    for (const p of list) {
      const group = new THREE.Group();
      group.position.copy(p.pos);
      const ring = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.9), new THREE.MeshBasicMaterial({ map: this.ringTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffffff }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; ring.renderOrder = 2;
      const arc = new THREE.Mesh(new THREE.RingGeometry(0.78, 0.86, 40, 1, 0, 0.01), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide }));
      arc.rotation.x = -Math.PI / 2; arc.position.y = 0.04;
      group.add(ring, arc);
      this.root.add(group);
      this.spots.push({ id: p.id, group, ring, arc, icon: null, kind: null, frac: -1, flash: 0 });
    }
  }

  flash(id) { const s = this.spots.find((q) => q.id === id); if (s) s.flash = 1; }

  // list: sim.pickups.list (positions, kinds, readyAt); ready(p, time)
  update(pickups, time, dt) {
    const list = pickups?.list || [];
    if (list.length !== this.spots.length || list.some((p, i) => p.pos.distanceToSquared(this.spots[i].group.position) > 0.01)) this.build(list);
    this.root.visible = !!pickups?.enabled && list.length > 0;
    if (!this.root.visible) return;
    list.forEach((p, i) => {
      const s = this.spots[i];
      const ready = pickups.ready(p, time);
      const kind = p.type === 'jetpack' && this.style === 'wand' ? 'broom' : p.type;
      const col = kind ? POWER_UI[kind].color : '#ffffff';
      if (ready && s.kind !== kind) {
        if (s.icon) s.group.remove(s.icon);
        s.icon = this.iconFor(kind); s.kind = kind;
        s.group.add(s.icon);
        s.ring.material.color.set(col); s.arc.material.color.set(col);
      }
      if (s.icon) s.icon.visible = ready;
      if (ready) {
        s.icon.position.y = 1.0 + Math.sin(time * 2.2 + i) * 0.09;
        s.icon.rotation.y = time * 1.6 + i;
      }
      s.ring.material.opacity = ready ? 0.75 + Math.sin(time * 4 + i) * 0.2 : 0.22;
      // waiting: an arc fills up until the next one appears
      const left = ready ? 0 : Math.max(0, p.readyAt - time);
      const frac = ready ? 1 : 1 - Math.min(1, left / POWER.respawn);
      if (Math.abs(frac - s.frac) > 0.01) {
        s.frac = frac;
        s.arc.geometry.dispose();
        s.arc.geometry = new THREE.RingGeometry(0.78, 0.86, 40, 1, Math.PI / 2, Math.max(0.01, frac * Math.PI * 2));
      }
      s.arc.visible = !ready;
      if (s.flash > 0) {
        s.flash = Math.max(0, s.flash - dt * 2.5);
        s.ring.scale.setScalar(1 + (1 - s.flash) * 1.2);
        s.ring.material.opacity = Math.max(s.ring.material.opacity, s.flash);
      } else s.ring.scale.setScalar(1);
    });
  }

  dispose() { this.clear(); this.scene.remove(this.root); }
}
