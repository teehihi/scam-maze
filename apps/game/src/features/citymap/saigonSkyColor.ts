import * as T from "three";

const LUT_SIZE = 256;

function agxCurve(x: number) {
  const x2 = x * x, x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x +
    .4298 * x2 + .1191 * x - .00232;
}

/** Inverse of the preview's AgX contrast curve, packed to 16 bits in RG. */
export function createSaigonSkyColorLut() {
  const bytes = new Uint8Array(LUT_SIZE * 4);
  for (let i = 0; i < LUT_SIZE; i++) {
    let lo = 0, hi = 1;
    for (let step = 0; step < 17; step++) {
      const mid = (lo + hi) / 2;
      if (agxCurve(mid) < i / (LUT_SIZE - 1)) lo = mid;
      else hi = mid;
    }
    const code = Math.round((lo + hi) * .5 * 65_535);
    bytes[4*i] = code >> 8;
    bytes[4*i+1] = code & 255;
    bytes[4*i+3] = 255;
  }
  const lut = new T.DataTexture(bytes, LUT_SIZE, 1);
  lut.minFilter = lut.magFilter = T.LinearFilter;
  lut.needsUpdate = true;
  return lut;
}

export const skyColorShader = /* glsl */ `
  uniform sampler2D uSaigonSkyColorLut;
  uniform float uSaigonSkyPresentation;
  uniform float uSaigonSkyExposure;
  const vec3 saigonSkyLuma = vec3(.2126, .7152, .0722);

  float saigonInverseAgxCurve(float v) {
    vec2 rg = texture2D(uSaigonSkyColorLut, vec2((clamp(v, 0.0, 1.0) * 255.0 + .5) / 256.0, .5)).rg;
    return dot(rg, vec2(65280.0, 255.0)) / 65535.0;
  }

  vec3 saigonPreviewSkyInput(vec3 color) {
    // Undo the outdoor preview's post grade, before the AgX transform.
    vec3 x = color;
    for (int i = 0; i < 4; i++) {
      float lum = dot(x, saigonSkyLuma);
      vec3 contrast = mix(x, smoothstep(vec3(.02), vec3(.98), x), .16);
      vec3 tint = vec3(-.004, .001, .008) * (1.0 - smoothstep(0.0, .34, lum));
      x = clamp(x + color - mix(vec3(lum), contrast + tint, .89), .001, .995);
    }
    const mat3 agxInput = mat3(
      .84247906, .04232824, .04237566, .07843360, .87846864, .07843360, .07922375, .07916613, .87914297);
    const mat3 agxInputInverse = mat3(
      1.19687901, -.05289685, -.05297164, -.09802088, 1.15190313, -.09804345, -.09902974, -.09896118, 1.15107367);
    vec3 v = agxInput * x;
    vec3 logLight = vec3(saigonInverseAgxCurve(v.r), saigonInverseAgxCurve(v.g), saigonInverseAgxCurve(v.b));
    return max(vec3(0.0), agxInputInverse * exp2(logLight * 16.5 - 12.47393)) / uSaigonSkyExposure;
  }

  vec3 saigonChapterSkyInput(vec3 color) {
    // The room composites its HDR street and then applies Three's ACES and the sRGB transfer.
    vec3 linear = mix(color / 12.92, pow((color + .055) / 1.055, vec3(2.4)), step(vec3(.04045), color));
    const mat3 outputInverse = mat3(
      .64303825, .05926869, .00596190, .31118675, .93143649, .06392902, .04577546, .00929492, .93011838);
    const mat3 inputInverse = mat3(
      1.76474097, -.14702785, -.03633683, -.67577768, 1.16025151, -.16243644, -.08896329, -.01322366, 1.19877327);
    vec3 v = min(outputInverse * linear, vec3(.975));
    vec3 a = 1.0 - .983729 * v;
    vec3 b = .0245786 - .4329510 * v;
    vec3 d = .000090537 + .238081 * v;
    return max(vec3(0.0), inputInverse * ((sqrt(b*b + 4.0*a*d) - b) / (2.0*a))) * (.6 / uSaigonSkyExposure);
  }
`;
