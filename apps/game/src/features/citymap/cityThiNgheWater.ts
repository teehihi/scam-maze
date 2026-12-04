import * as T from "three";
import type { CityRect } from "./cityGen";

export const THI_NGHE_WATER_ID = "thi-nghe";
// Between the city ground (-.12) and every bridge driving surface (>= 0).
export const THI_NGHE_WATER_Y = -.10;

/** Opaque, alluvial canal water. One plane, no textures, mirror render or depth read. */
export function mountThiNgheWater(root: T.Object3D, bounds: CityRect) {
  const uniforms = T.UniformsUtils.merge([T.UniformsLib.fog, {
    bankZ: { value: new T.Vector2(bounds.z0,bounds.z1) },
    clock: { value: 0 }, night: { value: 0 }, rain: { value: 0 },
    sun: { value: new T.Vector3(.4,.7,-.6).normalize() },
  }]);
  const material = new T.ShaderMaterial({
    name:"thi-nghe-alluvial-water",
    uniforms, fog:true,
    vertexShader: /* glsl */ `
      varying vec3 worldWater;
      #include <fog_pars_vertex>
      void main() {
        vec4 world = modelMatrix * vec4(position,1.0);
        vec4 mvPosition = viewMatrix * world;
        worldWater = world.xyz;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 worldWater;
      uniform vec2 bankZ;
      uniform vec3 sun;
      uniform float clock, night, rain;
      #include <fog_pars_fragment>

      float slope(float phase) {
        return cos(phase) * (1. - smoothstep(.55, 2.2, fwidth(phase)));
      }

      void main() {
        vec2 p = worldWater.xz;
        vec3 eye = cameraPosition - worldWater;
        float dist = length(eye);
        vec3 V = eye / max(dist,.01);
        float nearDetail = 1. - smoothstep(24.,135.,dist);
        float fromBank = min(p.y-bankZ.x,bankZ.y-p.y);
        float sheltered = smoothstep(.06,2.9,fromBank);
        float a = dot(p,vec2(.87,.49))-clock*.88;
        float b = dot(p,vec2(-.53,1.93))+clock*1.63;
        vec2 tilt = vec2(.060,.021)*slope(a) + vec2(-.026,.077)*slope(b);
        {
          float c = dot(p,vec2(3.8,-5.1))-clock*3.4;
          float d = dot(p,vec2(1.9,9.7))+clock*4.2;
          tilt += nearDetail*(vec2(.029,-.039)*slope(c)+vec2(.015,.046)*slope(d)*(1.+rain*.72));
        }
        vec3 N = normalize(vec3(tilt.x,1.,tilt.y));
        vec3 R = reflect(-V,N);
        float fresnel = .0204+.9796*pow(1.-clamp(dot(V,N),0.,1.),5.);
        float altitude = smoothstep(-.14,.66,R.y);
        float silt = .94+.06*sin(p.x*.113+p.y*.21+clock*.035);
        vec3 day = vec3(.093,.108,.059)*silt;
        vec3 dark = vec3(.010,.018,.016);
        vec3 sky = mix(vec3(.28,.36,.39),vec3(.084,.19,.28),altitude);
        sky = mix(sky,vec3(.17,.21,.215),rain*.76);
        sky = mix(sky,mix(vec3(.046,.062,.081),vec3(.013,.022,.042),altitude),night);
        float glint = pow(max(dot(normalize(sun+V),N),0.),mix(76.,36.,rain));
        glint *= smoothstep(.01,.22,sun.y)*(1.-night)*(1.-rain*.85);
        vec3 body = mix(day*(1.-rain*.27),dark,night);
        vec3 outgoing = mix(body,sky,clamp(.07+fresnel*.80,0.,1.));
        outgoing *= mix(.53,1.,sheltered);
        outgoing += vec3(1.,.89,.70)*glint*.38*sheltered;
        gl_FragColor = vec4(outgoing,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
  const mesh = new T.Mesh(new T.PlaneGeometry(bounds.x1-bounds.x0,bounds.z1-bounds.z0),material);
  mesh.name = "thi-nghe-canal-surface";
  mesh.rotation.x = -Math.PI/2;
  mesh.position.set((bounds.x0+bounds.x1)/2,THI_NGHE_WATER_Y,(bounds.z0+bounds.z1)/2);
  root.add(mesh);
  return {
    mesh,
    update(time:number, night:number, rain:number, sun?:T.Vector3) {
      uniforms.clock.value=time;
      uniforms.night.value=T.MathUtils.clamp(night,0,1);
      uniforms.rain.value=T.MathUtils.clamp(rain,0,1);
      if(sun) uniforms.sun.value.copy(sun);
    },
  };
}
