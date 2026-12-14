// Power-ups on the map: a glowing ring on the ground at every spot and, while it is ready, a small
// floating, turning model of the power-up (a broom instead of the jetpack on the wizard map).
// A ring that is waiting for its next power-up shows how long it still takes as a filling arc.
import * as THREE from 'three';
import { itemModel, animateItem } from './ItemModels.js';
import { POWER } from '../core/Pickups.js';
import { POWER_UI } from '../ui/HUD.js';

const mat = (color, emissive = 0.35, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.25, emissive: color, emissiveIntensity: emissive, ...extra });

function icon(kind,map) {
  if(kind!=='broom')return itemModel(map,kind);
  const g=new THREE.Group();
  const add=(geo,m,x,y,z,rx,ry,rz)=>{
    const mesh=new THREE.Mesh(geo,m);
    mesh.position.set(x,y,z);mesh.rotation.set(rx,ry,rz);
    g.add(mesh);
  };
  const angle=Math.PI/2-.25;
  add(new THREE.CylinderGeometry(.025,.03,1.1,8),mat(0x935125),0,0,0,0,0,-angle);
  add(new THREE.ConeGeometry(.13,.42,14),mat(0xd9b45a),-.62,-.16,0,0,0,-angle);
  add(new THREE.TorusGeometry(.045,.013,6,12),mat(0xffcd57),-.46,-.12,0,0,Math.PI/2,0);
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
    if (!this.icons[kind]) this.icons[kind] = icon(kind,this.map);
    return this.icons[kind].clone();
  }

  resetModels() {
    for(const model of Object.values(this.icons)){
      model.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();}});
    }
    this.icons={};
  }

  setMap(map) {
    if(this.map===map)return;
    this.clear();
    this.resetModels();
    this.map=map;
  }

  setStyle(style) {
    if (style === this.style) return;
    this.style = style;
    for (const s of this.spots) { if (s.icon) s.group.remove(s.icon); s.icon = null; s.kind = null; }
  }

  clear() {
    for (const s of this.spots) { this.root.remove(s.group); s.ring.material.dispose(); s.ring.geometry.dispose(); s.arc.geometry.dispose(); s.arc.material.dispose(); }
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
        animateItem(s.icon,time);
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

  dispose() { this.clear(); this.resetModels(); this.ringTex?.dispose(); this.scene.remove(this.root); }
}
