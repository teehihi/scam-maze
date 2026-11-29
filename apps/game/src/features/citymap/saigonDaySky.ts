import * as THREE from "three";

export const SAIGON_DAY_SKY_URL = "/assets/saigon/textures/hcm-day-sky.webp";

const dayTextureShader = /* glsl */ `
  float photoDay = (1.0 - smoothstep(0.09, 0.4, uNight)) * smoothstep(0.06, 0.36, uSunDir.y);
  if (photoDay > 0.001 && d.y > -0.035) {
    float panoU = atan(d.z, d.x) / 6.2831853 + 0.32 + uTime * 0.000016;
    float panoV = clamp(0.615 + asin(clamp(d.y, 0.0, 1.0)) * 0.276, 0.002, 0.998);
    vec3 humidSky = texture2D(uSaigonDaySky, vec2(panoU, panoV)).rgb;
    float lum=dot(humidSky,vec3(.2126,.7152,.0722));
    vec3 clearer=vec3(lum)+(humidSky-vec3(lum))*1.30;
    clearer=clamp((clearer-0.48)*1.12+0.50,0.0,1.0);
    humidSky = mix(clearer, humidSky * vec3(0.68, 0.72, 0.77), uRain * 0.73);
    float horizonBlend = smoothstep(-0.035, 0.078, d.y);
    float sunClear = 1.0 - smoothstep(0.991, 0.9988, sunDot);
    col = mix(col, humidSky, photoDay * horizonBlend * sunClear * uSaigonDaySkyReady * 0.95);
  }
`;

/** Only dress the visible Saigon dome. The original atmosphere, PMREM and night uniforms
 * remain owned by the shared engine, and /testbus never installs this texture. */
export function installSaigonDaySky(skyMesh: THREE.Mesh, loader = new THREE.TextureLoader()): () => void {
  const original = skyMesh.material;
  if (!(original instanceof THREE.ShaderMaterial)) return () => {};
  const output = "gl_FragColor = vec4(col, 1.0);";
  if (!original.fragmentShader.includes(output)) return () => {};

  const sky = original.clone();
  const ready = { value: 0 };
  let disposed = false;
  const image = loader.load(SAIGON_DAY_SKY_URL, () => {
    if (!disposed) ready.value = 1;
  }, undefined, () => { ready.value = 0; });
  // The original dome writes display colour directly; keep the baked photographic values.
  image.colorSpace = THREE.NoColorSpace;
  image.wrapS = THREE.RepeatWrapping;
  sky.uniforms = {
    ...original.uniforms, // retain references to live sun, weather and night states
    uSaigonDaySky: { value: image }, uSaigonDaySkyReady: ready,
  };
  sky.fragmentShader = "uniform sampler2D uSaigonDaySky;\nuniform float uSaigonDaySkyReady;\n" +
    original.fragmentShader.replace(output, dayTextureShader + output);
  skyMesh.material = sky;

  return () => {
    disposed = true;
    if (skyMesh.material === sky) skyMesh.material = original;
    sky.dispose();
    image.dispose();
  };
}
