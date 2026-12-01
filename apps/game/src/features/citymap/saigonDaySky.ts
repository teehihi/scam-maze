import * as THREE from "three";
import { createSaigonSkyColorLut, skyColorShader } from "./saigonSkyColor";

export const SAIGON_DAY_SKY_URL = "/assets/saigon/textures/hcm-day-sky-photographic.webp";
/** Layer altitudes and horizontal winds in scene meters, using real elapsed seconds. */
export const SAIGON_FAR_CLOUD_HEIGHT_M = 2150;
export const SAIGON_NEAR_CLOUD_HEIGHT_M = 740;
const AZIMUTH_OVERLAP = .105;

/** A soft local sky grade for the illuminated Sông Xanh district, never the whole city. */
export function songXanhNightSkyWeight(x:number,z:number) {
  const distance=Math.hypot((x-198.4)*.99,(z-87.1)*.83);
  return 1-THREE.MathUtils.smoothstep(distance,31,115);
}

const photoSkySampler = /* glsl */ `
  uniform sampler2D uSaigonDaySky;
  uniform float uSaigonDaySkyReady;
  uniform float uSaigonSkyHeight;
  uniform float uSongXanhNightSky;

  // Clear-sky colors sampled from open blue patches of the approved reference.
  // They vary by altitude only, so blowing clouds cannot drag the blue gradient.
  vec3 saigonClearBlue(float height) {
    vec3 humidHorizon = vec3(0.480, 0.602, 0.740);
    vec3 openBlue = vec3(0.289, 0.455, 0.655);
    vec3 overhead = vec3(0.206, 0.350, 0.536);
    if (height < 0.50) return mix(humidHorizon, openBlue, height * 2.0);
    return mix(openBlue, overhead, (height - 0.50) * 2.0);
  }

  // Separate the photo's luminance and color detail from the open blue. Matte feathering
  // keeps wispy edges and the gray undersides, without carrying rectangular blue patches.
  vec4 saigonCloudMatte(float x, float v, float nearLayer) {
    vec3 reference = texture2D(uSaigonDaySky, vec2(x, v)).rgb;
    vec3 clear = saigonClearBlue(v);
    float relativeBlue = clamp((reference.b - reference.r) / max(0.12, reference.b), 0.0, 1.0);
    float openBlue = (clear.b - clear.r) / clear.b;
    float opacity = 1.0 - smoothstep(openBlue * 0.37, openBlue * 0.86, relativeBlue);
    // The large upper-left mass and a few large puffs belong closer than the low wisps.
    float mainMass = (1.0 - smoothstep(0.12, 0.30, abs(x - 0.10))) * smoothstep(0.40, 0.71, v);
    float separatePuffs = (1.0 - smoothstep(0.04, 0.23, abs(x - 0.77)))
      * smoothstep(0.39, 0.61, v) * (1.0 - smoothstep(0.69, 0.94, v));
    float closer = max(mainMass, 0.53 * separatePuffs);
    float part = opacity * mix(1.0 - closer, closer, nearLayer);
    return vec4((reference - clear) * part, part);
  }

  vec4 sampleSaigonCloudLayer(float azimuth, float v, float nearLayer) {
    const float overlap = ${AZIMUTH_OVERLAP};
    const float period = 1.0 - overlap;
    float x = fract(azimuth) * period;
    vec4 incoming = saigonCloudMatte(x, v, nearLayer);
    if (x >= overlap) return incoming;
    vec4 outgoing = saigonCloudMatte(x + period, v, nearLayer);
    return mix(outgoing, incoming, smoothstep(0.0, overlap, x));
  }

  // Intersect the camera ray with a horizontal cloud layer, then trace the sampled
  // point back against that layer's wind. Clouds pass across the sky in world space;
  // the panorama is only a lookup for appearance, not a rotating coordinate system.
  vec2 saigonWindProjectedCloudUV(vec3 direction, float height, vec2 wind, float elapsed, float shearMeters) {
    vec2 point = direction.xz * (height / max(direction.y, 0.002));
    vec2 advected = point - wind * elapsed;
    vec2 flowPhase = advected / 410.0;
    // Gentle horizontal shear in the field, not an oscillation of the whole cloud bank.
    advected += shearMeters * (
      sin(flowPhase.yx * vec2(1.29, 0.91) + elapsed * vec2(0.017, -0.023))
      - sin(flowPhase.yx * vec2(1.29, 0.91)));
    vec3 sampleDirection = normalize(vec3(advected.x, height, advected.y));
    float u = atan(sampleDirection.z, sampleDirection.x) / 6.2831853 + 0.43;
    float v = 0.035 + 0.93 * asin(clamp(sampleDirection.y, 0.0, 1.0)) / 1.5707963;
    return vec2(u, v);
  }
`;

const dayTextureShader = /* glsl */ `
  float photoDay = (1.0 - smoothstep(0.09, 0.4, uNight))
    * smoothstep(0.12, 0.42, uSunDir.y)
    * (1.0 - smoothstep(0.0, 0.17, uRain))
    * (1.0 - smoothstep(0.44, 0.68, uCloudCover));
  // From the upper floors, humid air still shows just below the optical horizon.
  // Blend only the low-angle palette: directional clouds, sunset and storms are unchanged.
  float heightView = smoothstep(20.0, 80.0, uSaigonSkyHeight);
  float hazeStart = mix(-0.02, -0.22, heightView);
  if (photoDay * uSaigonDaySkyReady > 0.001 && d.y > hazeStart) {
    float altitude = asin(clamp(d.y, 0.0, 1.0)) / 1.5707963;
    float panoV = 0.035 + 0.93 * altitude;
    vec2 farUV = saigonWindProjectedCloudUV(d, ${SAIGON_FAR_CLOUD_HEIGHT_M.toFixed(1)}, vec2(2.7, 0.94), uTime, 10.0);
    vec2 nearUV = saigonWindProjectedCloudUV(d, ${SAIGON_NEAR_CLOUD_HEIGHT_M.toFixed(1)}, vec2(1.9, 0.88), uTime, 16.0);
    vec4 farCloud = sampleSaigonCloudLayer(farUV.x, farUV.y, 0.0);
    vec4 nearCloud = sampleSaigonCloudLayer(nearUV.x, nearUV.y, 1.0);
    float overlapCloud = max(0.0, farCloud.a + nearCloud.a - 1.0);
    vec3 blue = saigonClearBlue(panoV);
    vec3 photoSky = clamp(blue + farCloud.rgb * (1.0 - overlapCloud) + nearCloud.rgb, 0.0, 1.0);
    // Keep the photo's cloud luminance and humid horizon; restore depth only in
    // open blue on clear, high-sun days, before each route's display transform.
    float clearPatch = 1.0 - smoothstep(0.10, 0.70, farCloud.a + nearCloud.a);
    float midday = smoothstep(0.58, 0.86, uSunDir.y);
    float blueWeight = smoothstep(0.043, 0.30, d.y) * clearPatch * midday;
    vec3 depthGrade = vec3(-0.091, -0.047, 0.012);
    photoSky = clamp(photoSky + depthGrade * blueWeight, 0.0, 1.0);
    blue = clamp(blue + depthGrade * midday * smoothstep(0.043, 0.30, d.y), 0.0, 1.0);
    // The dome's projection pinches at the very top. Fade just the clouds into continuous blue.
    photoSky = mix(photoSky, blue, smoothstep(0.982, 0.9999, d.y));
    float horizonBlend = smoothstep(hazeStart, mix(0.065, 0.018, heightView), d.y);
    // Negative rays blend the humid base only; don't paste low clouds below the horizon.
    photoSky = mix(blue, photoSky, smoothstep(-0.009, 0.028, d.y));
    // Keep the approved plate's palette only where that photographic layer is visible.
    // Direct rendering (including the original reference capture) already shows the right colors.
    if (uSaigonSkyPresentation > 1.5) photoSky = saigonChapterSkyInput(photoSky);
    else if (uSaigonSkyPresentation > 0.5) photoSky = saigonPreviewSkyInput(photoSky);
    col = mix(col, photoSky, photoDay * horizonBlend * uSaigonDaySkyReady);
  }
  // Grade the existing nighttime dome locally, preserving the original weather and stars.
  float sxNightMix=smoothstep(.55,.94,uNight)*uSongXanhNightSky*
     smoothstep(-.08,.025,d.y)*(1.0-.78*smoothstep(.08,.54,uRain));
  float sxAltitude=smoothstep(0.0,.64,d.y);
  vec3 sxUrbanBlue=mix(vec3(.061,.120,.188),vec3(.018,.044,.082),sxAltitude);
  col=mix(col,max(col,sxUrbanBlue),sxNightMix*.88);
`;

/** Only dress the visible Saigon dome. The original atmosphere, PMREM and night uniforms
 * remain owned by the shared engine, and /testbus never installs this texture. */
export function installSaigonDaySky(
  skyMesh: THREE.Mesh,
  loader = new THREE.TextureLoader(),
  presentation: "preview" | "chapter" = "preview",
): () => void {
  const original = skyMesh.material;
  if (!(original instanceof THREE.ShaderMaterial)) return () => {};
  const output = "gl_FragColor = vec4(col, 1.0);";
  if (!original.fragmentShader.includes(output)) return () => {};

  const sky = original.clone();
  const ready = { value: 0 };
  const colorLut = createSaigonSkyColorLut();
  const mode = { value: 0 };
  const height = { value: 0 };
  const exposure = { value: 1 };
  const nightGrade = { value: 0 };
  let disposed = false;
  const image = loader.load(SAIGON_DAY_SKY_URL, () => {
    if (!disposed) ready.value = 1;
  }, undefined, () => { ready.value = 0; });
  // The original dome writes display colour directly; keep the baked photographic values.
  image.colorSpace = THREE.NoColorSpace;
  image.wrapS = THREE.ClampToEdgeWrapping;
  // Avoid inaccurate mip derivatives where yaw wraps across 0/360°.
  image.generateMipmaps = false;
  image.minFilter = THREE.LinearFilter;
  sky.uniforms = {
    ...original.uniforms, // retain references to live sun, weather and night states
    uSaigonDaySky: { value: image }, uSaigonDaySkyReady: ready, uSaigonSkyHeight: height, uSongXanhNightSky:nightGrade,
    uSaigonSkyColorLut: { value: colorLut }, uSaigonSkyPresentation: mode, uSaigonSkyExposure: exposure,
  };
  const nightMoon="float moonDisc = smoothstep(0.9988, 0.9996, moonDot) * uNight * (1.0 - uCloudCover * 0.75);";
  const nightMoonLocal=`
    float sxMoonBase=smoothstep(0.9988,0.9996,moonDot);
    float sxMoonSmall=smoothstep(0.99982,0.99994,moonDot);
    float moonDisc=mix(sxMoonBase,sxMoonSmall,uSongXanhNightSky)*uNight*(1.0-uCloudCover*.75);
    float sxMoonAir=exp((min(moonDot,1.0)-1.0)*1320.0);
    col+=vec3(0.41,.53,.73)*sxMoonAir*.13*uSongXanhNightSky*uNight*(1.0-uCloudCover);`;
  sky.fragmentShader = photoSkySampler + skyColorShader +
    original.fragmentShader.replace(nightMoon,nightMoonLocal).replace(output, dayTextureShader + output);
  const previousRender = skyMesh.onBeforeRender;
  skyMesh.onBeforeRender = function (renderer, scene, camera, ...args) {
    previousRender.call(this, renderer, scene, camera, ...args);
    height.value = camera.matrixWorld.elements[13];
    nightGrade.value=songXanhNightSkyWeight(camera.matrixWorld.elements[12],camera.matrixWorld.elements[14]);
    const target = renderer.getRenderTarget();
    // Offscreen reflections / direct software rendering don't run the full-screen color grade.
    const gameplayPass = target?.texture.type === THREE.HalfFloatType && target.depthTexture !== null;
    mode.value = gameplayPass ? presentation === "chapter" ? 2 : 1 : 0;
    // Chapter 1 already normalizes the backdrop exposure against the room's camera.
    exposure.value = Math.max(.05, presentation === "chapter" ? 1.26 : renderer.toneMappingExposure);
  };
  skyMesh.material = sky;

  return () => {
    disposed = true;
    if (skyMesh.material === sky) {
      skyMesh.material = original;
      skyMesh.onBeforeRender = previousRender;
    }
    colorLut.dispose();
    sky.dispose();
    image.dispose();
  };
}
