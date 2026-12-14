import * as THREE from 'three';

// The sun and haze follow each arena's authored palette. Work in the existing
// material pass so the HUD, glowing signs and first-person camera stay crisp.
export class Atmosphere {
  constructor() {
    this.patched = new WeakSet();
    this.key = { value: new THREE.Vector3() };
    this.haze = { value: new THREE.Color() };
    this.strength = { value: 0 };
  }

  apply(group) {
    const { env, map } = group.userData;
    const daylight = ['yard', 'sweden', 'shrine', 'stadium', 'cove', 'frost', 'playroom'].includes(map);
    this.key.value.copy(env.sun.dir).normalize();
    this.haze.value.set(env.sun.color).lerp(new THREE.Color(env.fog?.color ?? env.background), daylight ? 0.3 : 0.62);
    this.strength.value = daylight ? 1 : 0.55;
    group.traverse(o => {
      if (!o.isMesh) return;
      const m = o.material;
      if (!m?.isMeshStandardMaterial || m.transparent || !m.fog || this.patched.has(m)) return;
      this.patched.add(m);
      const compile = m.onBeforeCompile, key = m.customProgramCacheKey;
      m.onBeforeCompile = (sh, r) => {
        compile.call(m, sh, r);
        sh.uniforms.skyKey = this.key;
        sh.uniforms.hazeTint = this.haze;
        sh.uniforms.hazeStrength = this.strength;
        sh.fragmentShader = `uniform vec3 skyKey, hazeTint;
uniform float hazeStrength;
` + sh.fragmentShader.replace('#include <opaque_fragment>', `
  // Cool sky fill in shadow and a narrow sheen on surfaces seen edge-on.
  float skyFacing = saturate(dot(normal, viewMatrix[1].xyz) * 0.5 + 0.5);
  float edgeLight = pow4(1.0 - saturate(dot(normal, geometryViewDir)));
  outgoingLight *= mix(vec3(0.94, 0.97, 1.055), vec3(1.045, 1.018, 0.986), skyFacing);
  outgoingLight += (0.012 + diffuseColor.rgb * 0.09) * edgeLight * skyFacing;
  #if defined(USE_FOG) && !defined(FOG_EXP2)
    // Forward scattering is confined to the middle distance. Keep the
    // horizon at the map's original fog colour and the foreground clear.
    float sunward = saturate(dot(-geometryViewDir, mat3(viewMatrix) * skyKey));
    float layer = smoothstep(3.0, max(14.0, fogFar * 0.42), vFogDepth);
    float scatter = layer * hazeStrength * (0.022 + 0.135 * pow4(sunward));
    outgoingLight = mix(outgoingLight, hazeTint, scatter);
  #endif
  #include <opaque_fragment>`);
      };
      m.customProgramCacheKey = () => 'atmosphere1|' + key.call(m);
      m.needsUpdate = true;
    });
  }
}
