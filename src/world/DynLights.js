// Dynamic light and reflections (looks only):
//  - FlashLights: a fixed pool of point lights for short flashes: muzzle flashes, paint hits,
//    grenade bursts. Each flash takes a free light (or the one closest to fading out) and decays.
//  - VestLights: on dark maps the nearest lit LED vests throw their colour on the floor and walls.
//  - EnvProbe: a cube map rendered around the camera, one face per frame, that the scene uses as
//    its environment: metal, wet floors and lenses reflect the map as it is right now (lamps,
//    muzzle flashes, paint), and surfaces pick up the colour of what is around them.
// Every pool has a fixed size and its lights stay in the scene (intensity 0 when idle): switching
// them never changes the light count, so no shader recompiles mid-game.
import * as THREE from 'three';

export class FlashLights {
  constructor(scene, count = 4) {
    this.slots = Array.from({ length: count }, () => {
      const l = new THREE.PointLight(0xffffff, 0, 1, 2);
      l.castShadow = false;
      scene.add(l);
      return { light: l, t: 0, life: 0, peak: 0 };
    });
    this.enabled = count > 0;
  }

  setCount(n) {
    this.slots.forEach((s, i) => { s.light.visible = i < n; if (i >= n) s.life = 0; });
    this.enabled = n > 0;
    this.active = n;
  }

  // pos, colour, peak intensity (cd), reach (m), life (s)
  flash(pos, color, peak, dist, life) {
    if (!this.enabled) return;
    const n = this.active ?? this.slots.length;
    let best = null, bestLeft = Infinity;
    for (let i = 0; i < n; i++) {
      const s = this.slots[i];
      const left = s.life > 0 ? (1 - s.t / s.life) * s.peak : -1;   // what is left of the flash in it
      if (left < bestLeft) { bestLeft = left; best = s; }
    }
    if (!best || bestLeft > peak) return;   // every light shows something brighter
    best.light.position.copy(pos);
    best.light.color.set(color);
    best.light.distance = dist;
    best.t = 0; best.life = life; best.peak = peak;
    best.light.intensity = peak;
  }

  update(dt) {
    for (const s of this.slots) {
      if (s.life <= 0) continue;
      s.t += dt;
      const k = Math.max(0, 1 - s.t / s.life);
      s.light.intensity = s.peak * k * k;
      if (k <= 0) { s.life = 0; s.light.intensity = 0; }
    }
  }

  clear() { for (const s of this.slots) { s.life = 0; s.light.intensity = 0; } }
}

export class VestLights {
  constructor(scene, count = 2) {
    this.lights = Array.from({ length: count }, () => {
      const l = new THREE.PointLight(0xffffff, 0, 4.5, 2);
      l.castShadow = false;
      scene.add(l);
      return l;
    });
    this.count = count;
    this._p = new THREE.Vector3(); this._f = new THREE.Vector3();
  }

  setCount(n) { this.count = n; this.lights.forEach((l, i) => { l.visible = i < n; }); }

  // vests: [{ vest: Object3D (the chest part), lit: 0..1 }]
  update(vests, cam, dark) {
    for (const l of this.lights) l.intensity = 0;
    if (!dark || !this.count) return;
    const list = [];
    for (const v of vests) {
      if (v.lit <= 0.05) continue;
      const p = v.vest.getWorldPosition(new THREE.Vector3());
      list.push({ v, p, d: p.distanceToSquared(cam) });
    }
    list.sort((a, b) => a.d - b.d);
    for (let i = 0; i < Math.min(this.count, list.length); i++) {
      const { v, p } = list[i], l = this.lights[i];
      // a little in front of the chest plate: it lights the floor and what the player faces
      const f = this._f.set(0, 0, -1).transformDirection(v.vest.matrixWorld).setY(0).normalize();
      l.position.copy(p).addScaledVector(f, 0.45).setY(p.y - 0.25);
      l.color.copy(v.vest.userData.base);
      l.intensity = 2.2 * v.lit;
    }
  }
}

export class EnvProbe {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    this.size = 0;
    this.face = 0;
    this.every = 1;
    this.frame = 0;
    this.intensity = 0.55;
    this.previous = { value: null };
    this.mix = { value: 1 };
    this.patched = new WeakSet();
    this.captureEvery = 1;
  }

  // Blend linear, roughness-filtered samples, never partially captured faces.
  // Limit the extra sampler to floor materials and leave explicit env maps alone.
  smooth(material) {
    if (!material.isMeshStandardMaterial || material.envMap || this.patched.has(material)) return;
    this.patched.add(material);
    const compile = material.onBeforeCompile, key = material.customProgramCacheKey;
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer);
      shader.uniforms.previousProbe = this.previous;
      shader.uniforms.probeMix = this.mix;
      const ibl = THREE.ShaderChunk.envmap_physical_pars_fragment
        .replaceAll('textureLod( envMap,', 'sampleProbe(');
      shader.fragmentShader = shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>', `
        #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
          uniform samplerCube previousProbe;
          uniform float probeMix;
          vec4 sampleProbe(vec3 dir, float lod) {
            return mix(textureLod(previousProbe, dir, lod), textureLod(envMap, dir, lod), probeMix);
          }
        #endif
        ${ibl}
      `);
    };
    material.customProgramCacheKey = () => 'smoothProbe|' + key.call(material);
    material.needsUpdate = true;
  }

  // size 0: no probe (no reflections); every: render a face every n-th frame
  setSize(size, every = 1) {
    this.every = Math.max(1, every);
    if (size === this.size) return;
    this.dispose();
    this.size = size;
    if (!size) return;
    // 8-bit sRGB, not half float: a half-float face could overflow to Inf on a very bright pixel
    // (a flash grenade or a flare against a wall), PMREM turned that into NaN and every lit
    // surface went black. 8 bit clamps; the reflections are dim (intensity 0.55) anyway.
    this.rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.UnsignedByteType, colorSpace: THREE.SRGBColorSpace });
    this.rt.texture.name = 'envProbe';
    this.filter = new THREE.PMREMGenerator(this.renderer);
    // Include the complete sky dome (180 m, up to 440 m on the large maps).
    // A clipped dome gives the reflected sky dark patches around the cube face centres.
    this.cam = new THREE.CubeCamera(0.2, 480, this.rt);
    this.cam.coordinateSystem = this.renderer.coordinateSystem;
    this.cam.updateCoordinateSystem();
    this.face = 0;
    this.primed = false;
  }

  // Renders one face (all six on the first call) at the camera position.
  update(pos, movingInterval = 0) {
    if (!this.size) return;
    if (!this.primed) {
      this.face = this.frame = 0;
      this.captureEvery = Math.max(movingInterval, this.every);
      this.mix.value = 1;
    } else {
      // A turn in place changes the sampling direction, not the capture origin.
      // Refresh moving scenery more slowly until the player starts walking.
      if (movingInterval) {
        const moving = this.cam.position.distanceToSquared(pos) > 0.0004;
        if (moving) this.captureEvery = Math.max(movingInterval, this.every);
        else if (!this.face) this.captureEvery = Math.max(3, movingInterval * 2, this.every);
      }
      // Finish the blend exactly at the swap, even on a change of cadence.
      const remaining = Math.max(1, (6 - this.face) * this.captureEvery - this.frame - 1);
      this.mix.value += (1 - this.mix.value) / remaining;
      if (++this.frame < this.captureEvery) return;
      this.frame = 0;
    }
    const r = this.renderer, scene = this.scene;
    const target = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
    const shadows = r.shadowMap.autoUpdate, env = scene.environment;
    r.shadowMap.autoUpdate = false;   // the main view's shadow map is good enough here
    // no feedback: the probe must not see its own reflections, or one bad frame stays forever
    scene.environment = null;
    const n = this.primed ? 1 : 6;
    for (let k = 0; k < n; k++) {
      if (this.face === 0) { this.cam.position.copy(pos); this.cam.updateMatrixWorld(true); }
      r.setRenderTarget(this.rt, this.face);
      r.render(scene, this.cam.children[this.face]);
      this.face = (this.face + 1) % 6;
    }
    r.setRenderTarget(target, face, mip);
    r.shadowMap.autoUpdate = shadows;
    scene.environment = env;
    if (this.face !== 0) return;

    // Reuse two targets. The old one stays readable until the last blend frame.
    const old = this.current;
    this.current = this.filter.fromCubemap(this.rt.texture, this.spare);
    this.spare = old;
    scene.environment = this.current.texture;
    scene.environmentIntensity = this.intensity;
    this.previous.value = this.primed ? old.texture : this.current.texture;
    this.mix.value = this.primed ? 1 / (6 * this.captureEvery) : 1;
    this.primed = true;
  }

  dispose() {
    if (this.rt) {
      if (this.scene.environment === this.current?.texture) this.scene.environment = null;
      this.previous.value = null;
      this.current?.dispose();
      this.spare?.dispose();
      this.current = this.spare = null;
      this.filter.dispose();
      this.filter = null;
      this.rt.dispose();
    }
    this.rt = null; this.cam = null; this.size = 0;
  }
}
