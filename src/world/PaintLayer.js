// Ground paint: one render target over the whole yard floor that every splat is stamped into.
// Paint never fades and is never recycled, so the yard fills up with colour over a match.
// Stamps are drawn on the GPU (one instanced draw per frame with new paint); the ground, the floor
// markings and floor signs read the target in their shaders (see apply()), with a glossy finish
// and a slightly raised edge.
import * as THREE from 'three';
import { groundShade } from './GroundShade.js';

const BATCH = 512;

// 2x2 atlas of soft blob fields (green channel), cut at 0.5 by the shaders for crisp, organic
// edges at any size: cells 0-2 are splats, cell 3 is a drip that runs down (canvas top = up).
let atlas = null;
export function paintAtlas() {
  if (atlas) return atlas;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S * 2;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, S * 2, S * 2);
  g.globalCompositeOperation = 'lighter';
  let seed = 0x2f6e2b1;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  // linear cone: peak at the centre, 0 at radius r -> the 0.5 contour sits at r * (1 - 0.5 / peak)
  const blob = (ox, oy, x, y, r, peak = 1) => {
    const gr = g.createRadialGradient(ox + x, oy + y, 0, ox + x, oy + y, r);
    const v = Math.round(255 * Math.min(1, peak));
    gr.addColorStop(0, `rgb(${v},${v},${v})`);
    gr.addColorStop(1, 'rgb(0,0,0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(ox + x, oy + y, r, 0, Math.PI * 2); g.fill();
  };
  for (let cell = 0; cell < 3; cell++) {
    const ox = (cell % 2) * S, oy = Math.floor(cell / 2) * S, cx = S / 2, cy = S / 2;
    blob(ox, oy, cx, cy, 92, 1);
    const lobes = 7 + cell * 2;
    for (let i = 0; i < lobes; i++) {
      const a = (i / lobes) * Math.PI * 2 + rnd() * 0.5, d = 30 + rnd() * 26;
      blob(ox, oy, cx + Math.cos(a) * d, cy + Math.sin(a) * d, 34 + rnd() * 20, 0.85);
    }
    // tapered streaks that end in droplets
    const spikes = 5 + cell;
    for (let i = 0; i < spikes; i++) {
      const a = rnd() * Math.PI * 2;
      let d = 52, r = 16 + rnd() * 6;
      while (d < 96 && r > 5) { blob(ox, oy, cx + Math.cos(a) * d, cy + Math.sin(a) * d, r, 1); d += r * 0.55; r *= 0.86; }
      blob(ox, oy, cx + Math.cos(a) * (d + 8), cy + Math.sin(a) * (d + 8), 7 + rnd() * 5, 1);
    }
    for (let i = 0; i < 6; i++) {
      const a = rnd() * Math.PI * 2, d = 92 + rnd() * 16;
      blob(ox, oy, cx + Math.cos(a) * d, cy + Math.sin(a) * d, 6 + rnd() * 8, 1);
    }
  }
  {
    const ox = S, oy = S, cx = S / 2;
    blob(ox, oy, cx, 46, 44, 1);
    for (let y = 60; y < 206; y += 9) blob(ox, oy, cx + Math.sin(y * 0.05) * 3, y, 17 - (y - 60) * 0.035, 1);
    blob(ox, oy, cx + 2, 214, 22, 1);
    blob(ox, oy, cx - 30, 62, 18, 1);
    for (let y = 70; y < 140; y += 9) blob(ox, oy, cx - 31, y, 12, 1);
    blob(ox, oy, cx - 31, 146, 15, 1);
  }
  atlas = new THREE.CanvasTexture(c);
  atlas.colorSpace = THREE.NoColorSpace;          // data, not colour
  atlas.wrapS = atlas.wrapT = THREE.ClampToEdgeWrapping;
  atlas.anisotropy = 4;
  atlas.needsUpdate = true;
  return atlas;
}

const STAMP_VS = /* glsl */`
attribute vec4 aXform;   // centre x, centre z, angle, atlas cell
attribute vec2 aSize;    // metres along the stamp's local x / y
attribute vec3 aColor;
uniform vec4 uRect;      // minX, minZ, 1/width, 1/depth
varying vec2 vUv;
varying vec3 vColor;
void main() {
  vec2 l = position.xy * aSize;
  float c = cos(aXform.z), s = sin(aXform.z);
  vec2 w = aXform.xy + vec2(l.x * c - l.y * s, l.x * s + l.y * c);
  vec2 uv = (w - uRect.xy) * uRect.zw;
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
  vec2 cell = vec2(mod(aXform.w, 2.0), 1.0 - floor(aXform.w / 2.0));   // canvas row 0 = top = v 0.5..1
  vUv = ((position.xy + 0.5) + cell) * 0.5;
  vColor = aColor;
}`;
const STAMP_FS = /* glsl */`
uniform sampler2D uAtlas;
varying vec2 vUv;
varying vec3 vColor;
void main() {
  float f = texture2D(uAtlas, vUv).g;
  float w = max(fwidth(f) * 0.75, 0.002);
  float a = smoothstep(0.5 - w, 0.5 + w, f);
  if (a <= 0.0) discard;
  gl_FragColor = vec4(vColor, a);
}`;
const COPY_VS = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const COPY_FS = 'uniform sampler2D uSrc; varying vec2 vUv; void main() { gl_FragColor = texture2D(uSrc, vUv); }';

export class PaintLayer {
  // rect: { minX, maxX, minZ, maxZ } in metres; res: texels along the longer side
  constructor(renderer, rect, res = 2048) {
    this.renderer = renderer;
    this.rect = rect;
    this.stamps = 0;              // total stamps since the last clear (tests / HUD)
    this.queue = [];
    this.needsClear = true;
    const w = rect.maxX - rect.minX, d = rect.maxZ - rect.minZ;
    this.uniforms = {
      paintMap: { value: null },
      groundShade: { value: null },
      paintRect: { value: new THREE.Vector4(rect.minX, rect.minZ, 1 / w, 1 / d) },
      paintTexel: { value: new THREE.Vector2() },
    };
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const base = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.setAttribute('position', base.attributes.position);
    this.aXform = new THREE.InstancedBufferAttribute(new Float32Array(BATCH * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.InstancedBufferAttribute(new Float32Array(BATCH * 2), 2).setUsage(THREE.DynamicDrawUsage);
    this.aColor = new THREE.InstancedBufferAttribute(new Float32Array(BATCH * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aXform', this.aXform);
    geo.setAttribute('aSize', this.aSize);
    geo.setAttribute('aColor', this.aColor);
    geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      vertexShader: STAMP_VS, fragmentShader: STAMP_FS,
      uniforms: { uAtlas: { value: paintAtlas() }, uRect: this.uniforms.paintRect },
      transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.stampMesh = new THREE.Mesh(geo, mat);
    this.stampMesh.frustumCulled = false;
    this.stampScene = new THREE.Scene();
    this.stampScene.add(this.stampMesh);

    this.copyMat = new THREE.ShaderMaterial({ vertexShader: COPY_VS, fragmentShader: COPY_FS, uniforms: { uSrc: { value: null } }, depthTest: false, depthWrite: false });
    this.copyScene = new THREE.Scene();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.copyMat);
    quad.frustumCulled = false;
    this.copyScene.add(quad);
    this._c = new THREE.Color();
    this.setResolution(res);
  }

  _target(res) {
    const w = this.rect.maxX - this.rect.minX, d = this.rect.maxZ - this.rect.minZ;
    const tw = w >= d ? res : Math.round(res * w / d), th = w >= d ? Math.round(res * d / w) : res;
    const rt = new THREE.WebGLRenderTarget(tw, th, {
      depthBuffer: false, stencilBuffer: false, generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
      colorSpace: THREE.SRGBColorSpace,       // 8 bit per channel, stored like a colour texture
    });
    rt.texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    return rt;
  }

  // Quality change: a new target, the paint so far is copied over.
  setResolution(res) {
    if (this.rt && this.res === res) return;
    const old = this.rt;
    this.res = res;
    this.rt = this._target(res);
    this.uniforms.paintMap.value = this.rt.texture;
    this.uniforms.paintTexel.value.set(1 / this.rt.width, 1 / this.rt.height);
    if (old) {
      this.copyMat.uniforms.uSrc.value = old.texture;
      this._draw(this.rt, this.copyScene, true);
      old.dispose();
    } else this.needsClear = true;
  }

  // Another map: the paint covers a new floor rectangle (and starts empty).
  setRect(rect, boxes = []) {
    // Maps of equal size share the paint target, but their footprints always differ.
    const shade = this.uniforms.groundShade;
    shade.value?.dispose();
    shade.value = groundShade(rect, boxes);
    const r = this.rect;
    if (r.minX === rect.minX && r.maxX === rect.maxX && r.minZ === rect.minZ && r.maxZ === rect.maxZ) { this.clear(); return; }
    this.rect = rect;
    const w = rect.maxX - rect.minX, d = rect.maxZ - rect.minZ;
    this.uniforms.paintRect.value.set(rect.minX, rect.minZ, 1 / w, 1 / d);
    const old = this.rt;
    this.rt = this._target(this.res);
    this.uniforms.paintMap.value = this.rt.texture;
    this.uniforms.paintTexel.value.set(1 / this.rt.width, 1 / this.rt.height);
    old?.dispose();
    this.clear();
  }

  // Queue a stamp. sx along `angle` (x/z plane, radians from +x towards +z), sz across it.
  stamp(x, z, color, sx, sz = sx, angle = 0, cell = 0) {
    const r = this.rect;
    if (x < r.minX - sx || x > r.maxX + sx || z < r.minZ - sx || z > r.maxZ + sx) return;
    this.queue.push(x, z, angle, cell, sx, sz, color);
    this.stamps++;
  }

  clear() { this.queue.length = 0; this.stamps = 0; this.needsClear = true; }

  _draw(target, scene, clear) {
    const r = this.renderer;
    const prevTarget = r.getRenderTarget(), prevAuto = r.autoClear, prevAlpha = r.getClearAlpha();
    const prevColor = r.getClearColor(this._c.clone());
    const prevShadow = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    r.setRenderTarget(target);
    r.autoClear = false;
    if (clear) { r.setClearColor(0x000000, 0); r.clear(true, false, false); }
    r.render(scene, this.cam);
    r.setRenderTarget(prevTarget);
    r.autoClear = prevAuto;
    r.setClearColor(prevColor, prevAlpha);
    r.shadowMap.autoUpdate = prevShadow;
  }

  // Draw everything queued since the last frame (call once per frame before the main render).
  flush() {
    if (this.needsClear) {
      this.needsClear = false;
      // Upload the atlas and prepare the stamp shader with a zero-area instance.
      this.aSize.array.fill(0, 0, 2);
      this.aSize.needsUpdate = true;
      this.stampMesh.geometry.instanceCount = 1;
      this._draw(this.rt, this.stampScene, true);
    }
    const q = this.queue;
    for (let start = 0; start < q.length; start += BATCH * 7) {
      const n = Math.min(BATCH, (q.length - start) / 7);
      const xf = this.aXform.array, sz = this.aSize.array, col = this.aColor.array;
      for (let i = 0; i < n; i++) {
        const o = start + i * 7;
        xf[i * 4] = q[o]; xf[i * 4 + 1] = q[o + 1]; xf[i * 4 + 2] = q[o + 2]; xf[i * 4 + 3] = q[o + 3];
        sz[i * 2] = q[o + 4]; sz[i * 2 + 1] = q[o + 5];
        const c = this._c.set(q[o + 6]);
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      this.aXform.needsUpdate = this.aSize.needsUpdate = this.aColor.needsUpdate = true;
      this.stampMesh.geometry.instanceCount = n;
      this._draw(this.rt, this.stampScene, false);
    }
    q.length = 0;
  }

  // Share of the yard covered by paint, 0..1, and per colour (hex -> share). Reads back a small
  // copy of the target; meant for tests and debugging, not for every frame.
  coverage(colors = []) {
    const W = 128, H = Math.max(1, Math.round(128 * this.rt.height / this.rt.width));
    const small = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, colorSpace: THREE.SRGBColorSpace });
    this.copyMat.uniforms.uSrc.value = this.rt.texture;
    this._draw(small, this.copyScene, true);
    const px = new Uint8Array(W * H * 4);
    this.renderer.readRenderTargetPixels(small, 0, 0, W, H, px);
    small.dispose();
    const ref = colors.map((h) => { const c = new THREE.Color(h); c.convertLinearToSRGB(); return [c.r * 255, c.g * 255, c.b * 255, 0, h]; });
    let total = 0;
    for (let i = 0; i < W * H; i++) {
      const a = px[i * 4 + 3];
      if (a < 128) continue;
      total++;
      let best = null, bd = Infinity;
      for (const r of ref) { const d = (px[i * 4] - r[0]) ** 2 + (px[i * 4 + 1] - r[1]) ** 2 + (px[i * 4 + 2] - r[2]) ** 2; if (d < bd) { bd = d; best = r; } }
      if (best) best[3]++;
    }
    const byColor = {};
    for (const r of ref) byColor[r[4]] = r[3] / (W * H);
    return { covered: total / (W * H), byColor };
  }

  // Make a floor material show the paint: colour, gloss and a slightly raised edge. Only fragments
  // at floor height (y < 6 cm) are painted, so the same material can also be used elsewhere.
  apply(material) {
    if (material.userData.paintLayer === this) return;
    material.userData.paintLayer = this;
    const u = this.uniforms;
    const prev = material.onBeforeCompile, prevKey = material.customProgramCacheKey;
    material.onBeforeCompile = (sh, r) => {
      prev.call(material, sh, r);
      sh.uniforms.paintMap = u.paintMap;
      sh.uniforms.groundShade = u.groundShade;
      sh.uniforms.paintRect = u.paintRect;
      sh.uniforms.paintTexel = u.paintTexel;
      sh.vertexShader = 'varying vec3 vPaintW;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  { vec4 pw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    pw = instanceMatrix * pw;
  #endif
    vPaintW = (modelMatrix * pw).xyz; }`);
      sh.fragmentShader = 'uniform sampler2D paintMap, groundShade;\nuniform vec4 paintRect;\nuniform vec2 paintTexel;\nvarying vec3 vPaintW;\n' + sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
  vec2 pUv = (vPaintW.xz - paintRect.xy) * paintRect.zw;
  float pIn = step(0.0, pUv.x) * step(pUv.x, 1.0) * step(0.0, pUv.y) * step(pUv.y, 1.0) * (1.0 - step(0.06, vPaintW.y));
  vec4 pTex = texture2D(paintMap, pUv) * pIn;
  vec2 paintDx = dFdx(pUv), paintDy = dFdy(pUv);
  vec2 slope = vec2(0.0);
  if (pTex.a > 0.002) {
    vec2 dx = vec2(paintTexel.x, 0.0), dz = vec2(0.0, paintTexel.y);
    slope.x = textureGrad(paintMap, pUv + dx, paintDx, paintDy).a - textureGrad(paintMap, pUv - dx, paintDx, paintDy).a;
    slope.y = textureGrad(paintMap, pUv + dz, paintDx, paintDy).a - textureGrad(paintMap, pUv - dz, paintDx, paintDy).a;
  }
  diffuseColor.rgb = diffuseColor.rgb * (1.0 - pTex.a) + pTex.rgb;
  float contact = pIn * (1.0 - smoothstep(0.03, 0.06, abs(vPaintW.y)));
  diffuseColor.rgb *= mix(1.0, texture2D(groundShade, pUv).r, contact);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = mix(roughnessFactor, 0.21 - 0.08 * min(1.0, dot(slope, slope)), pTex.a);`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
  metalnessFactor *= 1.0 - pTex.a;`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  normal = normalize(normal + (viewMatrix * vec4(-slope.x, 0.0, -slope.y, 0.0)).xyz * 0.66);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  totalEmissiveRadiance += pTex.rgb * 0.095;`);
    };
    material.customProgramCacheKey = () => `groundPaint1|${prevKey.call(material)}`;
    material.needsUpdate = true;
  }
}
