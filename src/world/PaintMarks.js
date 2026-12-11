// Paint on walls and cover: decals in one InstancedMesh ring buffer = one draw call. (The floor has
// its own never-fading paint layer, see PaintLayer.) Splats persist for the whole match; only when
// the per-preset cap is reached the oldest is reused. Each decal is clipped to the box it hit, so
// big splats and drips end at the edges instead of hanging in the air.
import * as THREE from 'three';
import { paintAtlas } from './PaintLayer.js';

const FAR = 1e5;

export class PaintMarks {
  constructor(max = 1600) {
    this.max = max;
    this.count = 0;
    this.next = 0;
    const geo = new THREE.PlaneGeometry(1, 1);
    this.aCell = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2).setUsage(THREE.DynamicDrawUsage);
    this.aBoxMin = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aBoxMax = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aCell', this.aCell);
    geo.setAttribute('aBoxMin', this.aBoxMin);
    geo.setAttribute('aBoxMax', this.aBoxMax);
    const mat = new THREE.MeshStandardMaterial({
      alphaMap: paintAtlas(), transparent: true, depthWrite: false, roughness: 0.18, metalness: 0,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this.ambient = { value: 1 };     // dark maps: wall paint takes less of the hemisphere light
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.decalAmbient = this.ambient;
      sh.vertexShader = 'attribute vec2 aCell;\nattribute vec3 aBoxMin;\nattribute vec3 aBoxMax;\nvarying vec3 vDecalW;\nvarying vec3 vBoxMin;\nvarying vec3 vBoxMax;\nvarying vec3 vDecalT;\nvarying vec3 vDecalB;\n' + sh.vertexShader
        .replace('#include <uv_vertex>', '#include <uv_vertex>\n  vAlphaMapUv = vAlphaMapUv * 0.5 + aCell;')
        .replace('#include <project_vertex>', `#include <project_vertex>
  vDecalW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  vBoxMin = aBoxMin; vBoxMax = aBoxMax;
  vDecalT = normalize((modelViewMatrix * instanceMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
  vDecalB = normalize((modelViewMatrix * instanceMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);`);
      sh.fragmentShader = 'uniform float decalAmbient;\nvarying vec3 vDecalW;\nvarying vec3 vBoxMin;\nvarying vec3 vBoxMax;\nvarying vec3 vDecalT;\nvarying vec3 vDecalB;\n' + sh.fragmentShader
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  if (any(lessThan(vDecalW, vBoxMin - 0.02)) || any(greaterThan(vDecalW, vBoxMax + 0.02))) discard;`)
        // crisp, anti-aliased edge from the blob field (instead of a hard alpha test)
        .replace('#include <alphatest_fragment>', `float dEdge = max(fwidth(diffuseColor.a) * 0.75, 0.002);
  diffuseColor.a = smoothstep(0.5 - dEdge, 0.5 + dEdge, diffuseColor.a);
  if (diffuseColor.a <= 0.0) discard;`)
        // raised rim: height = field just above the cut, slope from two neighbour samples each way
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  { float e = 2.0 / 512.0;
    float hx = smoothstep(0.45, 0.7, texture2D(alphaMap, vAlphaMapUv + vec2(e, 0.0)).g) - smoothstep(0.45, 0.7, texture2D(alphaMap, vAlphaMapUv - vec2(e, 0.0)).g);
    float hy = smoothstep(0.45, 0.7, texture2D(alphaMap, vAlphaMapUv + vec2(0.0, e)).g) - smoothstep(0.45, 0.7, texture2D(alphaMap, vAlphaMapUv - vec2(0.0, e)).g);
    normal = normalize(normal - (vDecalT * hx + vDecalB * hy) * 0.8); }`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * 0.07 * decalAmbient;')
        .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n  irradiance *= decalAmbient;');
    };
    mat.customProgramCacheKey = () => 'paintDecal3';
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color());
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.name = 'paintMarks';
    this.mesh.renderOrder = 1;
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._s = new THREE.Vector3();
    this._p = new THREE.Vector3();
    this._z = new THREE.Vector3(0, 0, 1);
    this._c = new THREE.Color();
    this._spin = new THREE.Quaternion();
    this._x = new THREE.Vector3(); this._y = new THREE.Vector3(); this._n = new THREE.Vector3();
  }

  setMax(max) {
    // keep existing buffer; just limit visible count (quality option)
    this.limit = Math.min(max, this.max);
    if (this.next >= this.limit) this.next = 0;
    if (this.count > this.limit) { this.count = this.limit; this.mesh.count = this.count; }
  }

  _slot() {
    const i = this.next;
    this.next = (this.next + 1) % (this.limit || this.max);
    this.count = Math.min(this.count + 1, this.limit || this.max);
    return i;
  }

  _write(i, color, cell, box) {
    this.mesh.setMatrixAt(i, this._m);
    this.mesh.setColorAt(i, this._c.set(color));
    this.aCell.setXY(i, (cell % 2) * 0.5, (1 - Math.floor(cell / 2)) * 0.5);   // canvas row 0 = top = v 0.5..1
    if (box) { this.aBoxMin.setXYZ(i, box.min.x, box.min.y, box.min.z); this.aBoxMax.setXYZ(i, box.max.x, box.max.y, box.max.z); }
    else { this.aBoxMin.setXYZ(i, -FAR, -FAR, -FAR); this.aBoxMax.setXYZ(i, FAR, FAR, FAR); }
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
    this.aCell.needsUpdate = this.aBoxMin.needsUpdate = this.aBoxMax.needsUpdate = true;
  }

  // A splat lying on the surface (normal), rotated by spin. cell: 0-2 splat shapes.
  add(point, normal, color, size = 0.5, spin = 0, { box = null, cell = 0, sy = size } = {}) {
    const i = this._slot();
    this._q.setFromUnitVectors(this._z, normal);
    this._spin.setFromAxisAngle(this._z, spin);
    this._q.multiply(this._spin);
    this._p.copy(point).addScaledVector(normal, 0.012);
    this._s.set(size, sy, 1);
    this._m.compose(this._p, this._q, this._s);
    this._write(i, color, cell, box);
  }

  // A drip running down a wall from `point` (top of the drip at the point).
  drip(point, normal, color, width, length, box = null) {
    const i = this._slot();
    const n = this._n.copy(normal).normalize();
    const y = this._y.set(0, 1, 0).addScaledVector(n, -n.y).normalize();
    const x = this._x.crossVectors(y, n);
    this._m.makeBasis(x, y, n);
    this._q.setFromRotationMatrix(this._m);
    // the drip cell has its top blob ~0.32 of the cell above the centre
    this._p.copy(point).addScaledVector(n, 0.013).addScaledVector(y, -length * 0.32);
    this._s.set(width, length, 1);
    this._m.compose(this._p, this._q, this._s);
    this._write(i, color, 3, box);
  }

  setAmbient(k) { this.ambient.value = k; }

  clear() { this.count = 0; this.next = 0; this.mesh.count = 0; }
}
