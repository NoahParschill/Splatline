import * as THREE from 'three';
import { POWERUPS } from '../core/Pickups.js';

// Draw only the current arena's effects with the same lights, fog and output
// formats used by the world, scope and reflection probe. No simulation events.
export function warmEffects(game) {
  const { renderer: r, camera: cam, scene, pickupView, grenadeView, rewardView } = game;
  const batch = new THREE.Group();
  for (const kind of POWERUPS) {
    batch.add(pickupView.iconFor(kind === 'jetpack' && pickupView.style === 'wand' ? 'broom' : kind));
  }
  batch.add(...grenadeView.prepare(), ...rewardView.prepare(game));
  // Use the real geometry and materials without reparenting animated bones.
  const seen = new Set();
  for (const view of game.views) {
    if (!view) continue;
    for (const group of [...Object.values(view.guns), view.jet, view.shield]) {
      group.traverse(o => {
        if (!o.isMesh || seen.has(o.geometry)) return;
        seen.add(o.geometry);
        batch.add(new THREE.Mesh(o.geometry, o.material));
      });
    }
  }
  for (const lamp of game.lampRig.preload) {
    const copy = lamp.clone();
    copy.visible = true;
    batch.add(copy);
  }
  batch.position.z = -4;
  const layer = 30, masks = [], culled = [];
  const viewport = r.getViewport(new THREE.Vector4());
  const background = scene.background, env = scene.environment, shadows = r.shadowMap.autoUpdate;
  const mask = cam.layers.mask, target = r.getRenderTarget();
  const scratch = new THREE.WebGLRenderTarget(4, 4);
  try {
    scene.traverseVisible(o => {
      if (o.isLight && o.layers.isEnabled(0)) {
        masks.push([o, o.layers.mask]);
        o.layers.enable(layer);
      }
    });
    batch.traverse(o => {
      masks.push([o, o.layers.mask]);
      o.layers.set(layer);
      culled.push([o, o.frustumCulled]);
      o.frustumCulled = false;
    });
    cam.add(batch);
    cam.layers.set(layer);
    scene.background = null;
    r.shadowMap.autoUpdate = false;
    r.setViewport(0, 0, 4, 4);
    r.render(scene, cam);
    r.setRenderTarget(scratch);
    r.render(scene, cam);
    if (env && game.envProbe.size) {
      scene.environment = null;
      r.render(scene, cam);
    }
  } finally {
    batch.removeFromParent();
    batch.clear();
    for (const [o, value] of masks) o.layers.mask = value;
    for (const [o, value] of culled) o.frustumCulled = value;
    cam.layers.mask = mask;
    scene.background = background;
    scene.environment = env;
    r.shadowMap.autoUpdate = shadows;
    r.setRenderTarget(target);
    r.setViewport(viewport);
    scratch.dispose();
  }
}
