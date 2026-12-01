import { ShaderChunk } from "three";

const originalSun = "getShadow( directionalShadowMap[ i ],";
const filteredLights = ShaderChunk.lights_fragment_begin.replace(originalSun, "sxPoolSunShadow( directionalShadowMap[ i ],");

// Bounded PCSS-style approximation for an orthographic sun shadow. Only the
// pool pavers opt in, and the existing shadow texture is reused.
const filterSource = /* glsl */ `
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  #if defined(SHADOWMAP_TYPE_PCF) || defined(SHADOWMAP_TYPE_PCF_SOFT)
    uniform float sxPoolShadowSoftness;

    void sxPoolProbe(sampler2D depths, vec2 uv, float compare, inout vec2 blockers) {
      float depth = unpackRGBAToDepth(texture2D(depths, uv));
      float hit = 1.0 - step(compare - 0.00016, depth);
      blockers += vec2(depth, 1.0) * hit;
    }
  #endif

  float sxPoolSunShadow(sampler2D depths, vec2 size, float intensity, float bias, float radius, vec4 coord) {
    #if defined(SHADOWMAP_TYPE_PCF) || defined(SHADOWMAP_TYPE_PCF_SOFT)
      if (sxPoolShadowSoftness > 0.0) {
        vec3 uvz = coord.xyz / coord.w;
        uvz.z += bias;
        vec2 texel = 1.0 / size;
        // Preserve the stock shadow at the atlas edge instead of sampling beyond it.
        vec2 border = 5.0 * texel;
        if (uvz.z >= 0.0 && uvz.z <= 1.0 &&
            all(greaterThan(uvz.xy, border)) && all(lessThan(uvz.xy, 1.0 - border))) {
          vec2 axis = texel * 3.7;
          float centerDepth = unpackRGBAToDepth(texture2D(depths, uvz.xy));
          float centerHit = 1.0 - step(uvz.z - 0.00016, centerDepth);
          vec2 blockers = vec2(centerDepth, 1.0) * centerHit;
          sxPoolProbe(depths, uvz.xy + vec2(axis.x, 0.0), uvz.z, blockers);
          sxPoolProbe(depths, uvz.xy - vec2(axis.x, 0.0), uvz.z, blockers);
          sxPoolProbe(depths, uvz.xy + vec2(0.0, axis.y), uvz.z, blockers);
          sxPoolProbe(depths, uvz.xy - vec2(0.0, axis.y), uvz.z, blockers);
          // Keep exact stock comparison for the center even when the blocker
          // search rejects tiny depth differences to avoid false penumbras.
          float center = step(uvz.z, centerDepth);
          if (blockers.y < 0.5 && center > 0.5) return 1.0;
          float gap = max(0.0, uvz.z - blockers.x / max(1.0, blockers.y)) * step(0.5, blockers.y);
          // Orthographic depth is linear. Convert the gap to a small kernel,
          // tight at contact and broader under raised canopies and greenery.
          vec2 spread = texel * clamp(0.87 + gap * 123.0 * sxPoolShadowSoftness, 0.87, 4.6);
          float filtered = center +
            texture2DCompare(depths, uvz.xy + spread * vec2( 0.88, 0.38), uvz.z) +
            texture2DCompare(depths, uvz.xy - spread * vec2( 0.88, 0.38), uvz.z) +
            texture2DCompare(depths, uvz.xy + spread * vec2(-0.38, 0.88), uvz.z) +
            texture2DCompare(depths, uvz.xy - spread * vec2(-0.38, 0.88), uvz.z) +
            texture2DCompare(depths, uvz.xy + spread * vec2( 0.39,-0.40), uvz.z) +
            texture2DCompare(depths, uvz.xy - spread * vec2( 0.39,-0.40), uvz.z) +
            texture2DCompare(depths, uvz.xy + spread * vec2( 0.40, 0.39), uvz.z) +
            texture2DCompare(depths, uvz.xy - spread * vec2( 0.40, 0.39), uvz.z);
          return mix(1.0, filtered / 9.0, intensity);
        }
      }
    #endif
    return getShadow(depths, size, intensity, bias, radius, coord);
  }
#endif
`;

export function poolContactShadowFragment(fragment: string) {
  if (filteredLights === ShaderChunk.lights_fragment_begin ||
      !fragment.includes("#include <shadowmap_pars_fragment>") ||
      !fragment.includes("#include <lights_fragment_begin>")) return fragment;
  return fragment
    .replace("#include <shadowmap_pars_fragment>", "#include <shadowmap_pars_fragment>\n" + filterSource)
    .replace("#include <lights_fragment_begin>", filteredLights);
}
