import * as T from "three";
import type { CityRect } from "./cityGen";

export const SAIGON_RIVER_ID = "saigon-river";
export const SAIGON_RIVER_Y = -.13;
const DAY = new T.Color("#606e64");
const NIGHT = new T.Color("#172329");
const SKY = new T.Color("#8baab4");

/** Cheap opaque water for the far river: one plane and no reflection capture. */
export function mountCityRiverView(root: T.Object3D, bounds: CityRect, software = false) {
  const uniforms = T.UniformsUtils.merge([T.UniformsLib.fog, {
    dayWater: { value: DAY }, nightWater: { value: NIGHT }, skyTone: { value: SKY },
    riverTime: { value: 0 }, riverNight: { value: 0 },
  }]);
  const material = new T.ShaderMaterial({
    fog: true,
    uniforms,
    defines: software ? { STATIC_RIVER: 1 } : {},
    vertexShader: /* glsl */ `
      varying vec3 worldWater;
      #include <fog_pars_vertex>
      void main() {
        vec4 world = modelMatrix * vec4(position,1.0);
        vec4 mvPosition = viewMatrix * world;
        worldWater = world.xyz;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
        #ifdef USE_FOG
          vFogDepth *= .76;
        #endif
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 worldWater;
      uniform vec3 dayWater, nightWater, skyTone;
      uniform float riverTime, riverNight;
      #include <fog_pars_fragment>
      void main() {
        vec3 viewRay = cameraPosition - worldWater;
        float distanceToEye = length(viewRay);
        float elevation = abs(viewRay.y) / max(distanceToEye,.01);
        float skyReflection = .045 + .15 * pow(1. - clamp(elevation,0.,1.), 4.);
        vec3 water = mix(dayWater, nightWater, riverNight);
        vec3 outgoing = mix(water, mix(skyTone,nightWater,riverNight), skyReflection);
        #ifndef STATIC_RIVER
          vec2 p = worldWater.xz;
          float phase = dot(p,vec2(.21,.075));
          float keep = (1. - smoothstep(.18,.95,fwidth(phase))) * (1. - smoothstep(120.,570.,distanceToEye));
          // World-space gentle chop fades with distance and pixel footprint; no tiled blue streaks.
          float current = sin(phase-riverTime*.42) * sin(dot(p,vec2(-.027,.13))+riverTime*.23);
          outgoing *= 1.0 + .026 * current * keep * (1.0-riverNight*.65);
        #endif
        gl_FragColor = vec4(outgoing,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
  material.name = "saigon-river-alluvial-distance";
  const mesh = new T.Mesh(new T.PlaneGeometry(bounds.x1 - bounds.x0, bounds.z1 - bounds.z0), material);
  mesh.name = "saigon-river-distant-surface";
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set((bounds.x0+bounds.x1)/2, SAIGON_RIVER_Y, (bounds.z0+bounds.z1)/2);
  if (!software) mesh.onBeforeRender = () => { uniforms.riverTime.value = performance.now() * .001; };
  root.add(mesh);
  return { mesh, setNight(value:number) { uniforms.riverNight.value = T.MathUtils.clamp(value,0,1); } };
}
