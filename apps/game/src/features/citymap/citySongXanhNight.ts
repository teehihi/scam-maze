import * as T from "three";

/** Lighting district, not a global exposure change. The same mask controls nearby shop windows. */
export const SONG_XANH_NIGHT_CENTER = {x:198,z:78} as const;
export function songXanhStreetLightWeight(x:number,z:number) {
  return 1-T.MathUtils.smoothstep(Math.hypot((x-SONG_XANH_NIGHT_CENTER.x)*1.14,(z-SONG_XANH_NIGHT_CENTER.z)*.91),53,142);
}

// World space preserves the illuminated band when the city changes chunk or detail level.
export function addSongXanhFacadeBounce(material:T.MeshStandardMaterial|T.MeshLambertMaterial,night:T.IUniform<number>) {
  const previous=material.onBeforeCompile.bind(material);
  const key=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>key+"-song-xanh-facade-v2";
  material.onBeforeCompile=(shader,renderer)=>{
    previous(shader,renderer);
    shader.uniforms.uSongXanhFacadeNight=night;
    shader.vertexShader=shader.vertexShader
      .replace("#include <common>","#include <common>\nvarying vec3 vSongXanhFacade;")
      .replace("#include <project_vertex>",`
        #include <project_vertex>
        vec4 sxFacade=vec4(transformed,1.0);
        #ifdef USE_INSTANCING
          sxFacade=instanceMatrix*sxFacade;
        #endif
        vSongXanhFacade=(modelMatrix*sxFacade).xyz;
      `);
    shader.fragmentShader=shader.fragmentShader
      .replace("#include <common>","#include <common>\nvarying vec3 vSongXanhFacade;\nuniform float uSongXanhFacadeNight;")
      .replace("#include <opaque_fragment>",`
        vec2 sxPlace=vSongXanhFacade.xz-vec2(${SONG_XANH_NIGHT_CENTER.x}.0,${SONG_XANH_NIGHT_CENTER.z}.0);
        float sxWeight=1.0-smoothstep(53.0,142.0,length(sxPlace*vec2(1.14,.91)));
        float sxUp=1.0-smoothstep(.85,20.0,vSongXanhFacade.y);
        // A continuous layer of traversal light, with brighter bands below existing fixtures.
        float sxBand=.28+.72*pow(.5+.5*cos((sxPlace.x*.84+sxPlace.y*.38)*.155),2.0);
        vec3 sxAmbient=vec3(.19,.23,.29)*(.84+.16*sxUp);
        vec3 sxWarm=vec3(.48,.34,.22)*sxUp*sxBand;
        outgoingLight+=diffuseColor.rgb*(sxAmbient+sxWarm)*uSongXanhFacadeNight*sxWeight;
        #include <opaque_fragment>`);
  };
  return material;
}

export type ResidenceWindowLight="dark"|"honey"|"white";
export function residenceWindowLight(tower:string,axis:"x"|"z",face:number,floor:number,bay:number):ResidenceWindowLight {
  // Rooms that can be visited never get fictional lit panels across their openings.
  if(floor===12||floor===24)return "dark";
  const seed=(tower==="B"?127:41)+floor*173+Math.round((bay+26)*13.3)+face*67+(axis==="x"?227:13);
  const r=Math.sin(seed*83.41)*43758.5453;
  const chance=r-Math.floor(r);
  return chance>.68?"honey":chance>.49?"white":"dark";
}
