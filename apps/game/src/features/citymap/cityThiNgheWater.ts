import * as T from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import type { CityRect } from "./cityGen";

export const THI_NGHE_WATER_ID = "thi-nghe";
// Between the city ground (-.12) and every bridge driving surface (>= 0).
export const THI_NGHE_WATER_Y = -.10;

const REFLECTION_INTERVAL_MS = 125;
const REFLECTION_RANGE_M = 85;

export function canalReflectionInRange(bounds: CityRect, eye: T.Vector3) {
  const dx = Math.max(bounds.x0-eye.x, 0, eye.x-bounds.x1);
  const dz = Math.max(bounds.z0-eye.z, 0, eye.z-bounds.z1);
  return eye.y > THI_NGHE_WATER_Y+.10 && eye.y < 25 && dx*dx+dz*dz <= REFLECTION_RANGE_M**2;
}

/** Opaque canal surface. Close High-tier views can sample one small throttled mirror. */
export function mountThiNgheWater(root: T.Object3D, bounds: CityRect, canReflect?: () => boolean) {
  const uniforms = T.UniformsUtils.merge([T.UniformsLib.fog, {
    bankZ: { value: new T.Vector2(bounds.z0,bounds.z1) },
    reflectionMap: { value: null }, reflectionMatrix: { value: new T.Matrix4() }, reflectionReady: { value: 0 },
    clock: { value: 0 }, night: { value: 0 }, rain: { value: 0 },
    sun: { value: new T.Vector3(.4,.7,-.6).normalize() },
  }]);
  const material = new T.ShaderMaterial({
    name:"thi-nghe-alluvial-water",
    uniforms, fog:true,
    vertexShader: /* glsl */ `
      varying vec3 worldWater;
      varying vec4 reflectionUV;
      uniform mat4 reflectionMatrix;
      #include <fog_pars_vertex>
      void main() {
        vec4 world = modelMatrix * vec4(position,1.0);
        vec4 mvPosition = viewMatrix * world;
        worldWater = world.xyz;
        reflectionUV = reflectionMatrix * vec4(position,1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 worldWater;
      varying vec4 reflectionUV;
      uniform vec2 bankZ;
      uniform vec3 sun;
      uniform sampler2D reflectionMap;
      uniform float reflectionReady;
      uniform float clock, night, rain;
      #include <fog_pars_fragment>

      float rippleHash(vec2 p) {
        vec3 q = fract(p.xyx * vec3(.1031,.11369,.13787));
        q += dot(q,q.yzx + 19.19);
        return fract((q.x+q.y)*q.z);
      }
      // Analytic slope of a smooth value-noise heightfield, four samples
      // instead of recomputing the entire ripple function at offset points.
      vec2 rippleSlope(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 t = f*f*f*(f*(f*6.-15.)+10.);
        vec2 dt = 30.*f*f*(f-1.)*(f-1.);
        float a = rippleHash(i);
        float b = rippleHash(i+vec2(1.,0.));
        float c = rippleHash(i+vec2(0.,1.));
        float d = rippleHash(i+vec2(1.,1.));
        return dt*vec2(mix(b-a,d-c,t.y),mix(c-a,d-b,t.x));
      }

      void main() {
        vec2 p = worldWater.xz;
        vec3 eye = cameraPosition - worldWater;
        float dist = length(eye);
        vec3 V = eye / max(dist,.01);
        float nearDetail = 1. - smoothstep(20.,112.,dist);
        float fromBank = min(p.y-bankZ.x,bankZ.y-p.y);
        float openWater = smoothstep(.15,3.4,fromBank);
        // Advect irregular patches downstream, like the Mekong current.
        // Rotate the second scale so the layers never align into long bands.
        mat2 turn = mat2(.80,.60,-.60,.80);
        vec2 flow = p - vec2(.41,.08)*clock;
        float footprint = length(fwidth(p));
        float baseKeep = 1.-smoothstep(.46,2.7,footprint);
        vec2 tilt = rippleSlope(flow*vec2(.96,1.48))*.087*baseKeep;
        float detailKeep = nearDetail*(1.-smoothstep(.13,.62,footprint));
        if(detailKeep > .001) {
          vec2 detail = turn * (flow*3.4) + vec2(.25,-.34)*clock;
          tilt += (transpose(turn)*rippleSlope(detail))*.055*detailKeep*(1.+rain*.52);
        }
        tilt *= mix(.50,1.,openWater);
        vec3 N = normalize(vec3(tilt.x,1.,tilt.y));
        vec3 R = reflect(-V,N);
        float fresnel = .0204+.9796*pow(1.-clamp(dot(V,N),0.,1.),5.);
        float altitude = smoothstep(-.12,.63,R.y);
        float dusk = (1.-smoothstep(.02,.29,sun.y))*(1.-night);
        float silt = .98+.02*sin(dot(flow,vec2(.28,.13)));
        vec3 day = mix(vec3(.111,.111,.061),vec3(.080,.093,.065),openWater)*silt;
        vec3 dark = vec3(.013,.025,.022);
        vec3 horizon = mix(vec3(.30,.37,.40),vec3(.31,.25,.20),dusk*.76);
        vec3 zenith = vec3(.088,.204,.288);
        vec3 sky = mix(horizon,zenith,altitude);
        sky = mix(sky,vec3(.155,.196,.201),rain*.72);
        sky = mix(sky,mix(vec3(.056,.075,.086),vec3(.016,.030,.051),altitude),night);
        float glint = pow(max(dot(normalize(sun+V),N),0.),mix(97.,42.,rain));
        glint *= smoothstep(.01,.20,sun.y)*(1.-night)*(1.-rain*.88);
        vec3 body = mix(day*(1.-rain*.25),dark,night);
        if (reflectionReady > .5 && reflectionUV.w > .001) {
          vec2 uv = reflectionUV.xy/reflectionUV.w;
          uv += N.xz*vec2(.020,.025);
          vec2 border = min(uv,1.-uv);
          float edges = smoothstep(.005,.065,min(border.x,border.y));
          vec3 reflected = texture2D(reflectionMap,clamp(uv,.002,.998)).rgb;
          sky = mix(sky,reflected,.90*edges);
        }
        vec3 outgoing = mix(body,sky,.08+fresnel*.82);
        // Tighter bank shadow than the wide, uniform band on the original surface.
        outgoing *= mix(.58,1.,smoothstep(.03,1.65,fromBank));
        outgoing += mix(vec3(1.,.91,.73),vec3(1.,.71,.44),dusk)*glint*.30*openWater;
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
  let mirror: Reflector | undefined;
  let lastCapture = -Infinity;
  let failed = false;
  const eye = new T.Vector3();
  mesh.onBeforeRender = (renderer, scene, camera, geometry, _material, group) => {
    const perspective = camera as T.PerspectiveCamera;
    eye.setFromMatrixPosition(camera.matrixWorld);
    if (failed || !canReflect?.() || !perspective.isPerspectiveCamera || !canalReflectionInRange(bounds,eye)) {
      uniforms.reflectionReady.value=0;
      lastCapture=-Infinity;
      return;
    }
    const now = performance.now();
    if (now-lastCapture < REFLECTION_INTERVAL_MS) return;
    // Lazily allocate only after the canal has entered the player's frustum at High.
    mirror ??= new Reflector(mesh.geometry,{textureWidth:512,textureHeight:288,multisample:0,clipBias:.001});
    mirror.matrixWorld.copy(mesh.matrixWorld);
    const oldTarget=renderer.getRenderTarget(), oldFace=renderer.getActiveCubeFace(), oldMip=renderer.getActiveMipmapLevel();
    const oldShadowAuto=renderer.shadowMap.autoUpdate, oldShadowDirty=renderer.shadowMap.needsUpdate;
    const oldXr=renderer.xr.enabled, oldVisibility=mesh.visible;
    try {
      mesh.visible=false; // Avoid recursion; buildings and skinned pedestrians stay visible.
      renderer.shadowMap.needsUpdate=false;
      const mirrorMaterial = mirror.material as T.ShaderMaterial;
      mirror.onBeforeRender(renderer,scene,camera,geometry,mirrorMaterial,group);
      uniforms.reflectionMap.value=mirror.getRenderTarget().texture;
      uniforms.reflectionMatrix.value.copy(mirrorMaterial.uniforms.textureMatrix.value);
      uniforms.reflectionReady.value=1;
      lastCapture=now;
    } catch (error) {
      failed=true;
      uniforms.reflectionReady.value=0;
      console.warn("[saigon] Canal reflection skipped",error);
    } finally {
      mesh.visible=oldVisibility;
      renderer.xr.enabled=oldXr;
      renderer.shadowMap.autoUpdate=oldShadowAuto;
      renderer.shadowMap.needsUpdate=oldShadowDirty;
      renderer.setRenderTarget(oldTarget,oldFace,oldMip);
      if(perspective.viewport) renderer.state.viewport(perspective.viewport);
    }
  };
  return {
    mesh,
    disposeReflection() {
      mesh.onBeforeRender=()=>{};
      mirror?.dispose();
      mirror=undefined;
      uniforms.reflectionMap.value=null;
      uniforms.reflectionReady.value=0;
    },
    update(time:number, night:number, rain:number, sun?:T.Vector3) {
      uniforms.clock.value=time;
      uniforms.night.value=T.MathUtils.clamp(night,0,1);
      uniforms.rain.value=T.MathUtils.clamp(rain,0,1);
      if(sun) uniforms.sun.value.copy(sun);
    },
  };
}
