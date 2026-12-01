import * as T from "three";
import { SUITE_LAYOUT } from "./cityResidencePlan";

type Footprint = {x:number;z:number;w:number;d:number};
const nearFloor = [
  SUITE_LAYOUT.sofa,SUITE_LAYOUT.table,SUITE_LAYOUT.dining,SUITE_LAYOUT.armchair,
  SUITE_LAYOUT.console,SUITE_LAYOUT.kitchenLeft,SUITE_LAYOUT.kitchenRight,
  SUITE_LAYOUT.shoeBench,SUITE_LAYOUT.plant,...SUITE_LAYOUT.chairs,
];

let suiteContactsPixels:Uint8Array<ArrayBuffer>|undefined;
function buildSuiteContactsPixels(w:number,h:number) {
  const data=new Uint8Array(w*h);
  const xs=Float64Array.from({length:w},(_,i)=>5.62+(i+.5)/w*9.65);
  const zs=Float64Array.from({length:h},(_,j)=>4.83+(j+.5)/h*10.68);
  const axisDistance=(coord:number,center:number,extent:number)=>Math.max(0,Math.abs(coord-center)-extent);
  const distances=nearFloor.map((p:Footprint)=>({
    dx:xs.map(x=>axisDistance(x,p.x,p.w*.47)),dz:zs.map(z=>axisDistance(z,p.z,p.d*.45)),
    solid:p===SUITE_LAYOUT.sofa||p===SUITE_LAYOUT.kitchenLeft||p===SUITE_LAYOUT.kitchenRight||p===SUITE_LAYOUT.console,
  }));
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const x=xs[i],z=zs[j],edges=Math.min(x-5.73,15.17-x,z-4.92);
    const wall=.23*Math.exp(-Math.max(0,edges)*9);
    let nearestSolid=Infinity,nearestLight=Infinity;
    let solidX=0,solidZ=0,lightX=0,lightZ=0;
    // Both falloff curves decrease with distance. Their maximum can only come
    // from the nearest footprint in each group, not every expensive exp/hypot.
    for(const {dx,dz,solid} of distances){
      const a=dx[i],b=dz[j],value=a*a+b*b;
      if(solid){if(value<nearestSolid){nearestSolid=value;solidX=a;solidZ=b;}}
      else if(value<nearestLight){nearestLight=value;lightX=a;lightZ=b;}
    }
    const ds=Math.hypot(solidX,solidZ),dl=Math.hypot(lightX,lightZ);
    const strong=.31*Math.exp(-ds*11)+.17*Math.exp(-ds*4);
    const light=.17*Math.exp(-dl*16)+.12*Math.exp(-dl*4);
    data[j*w+i]=Math.round((1-wall)*(1-Math.max(strong,light))*255);
  }
  return data;
}

// Shared apartment-local occlusion. A wide soft falloff catches overhangs while the
// shorter falloff anchors the plinths/feet, including the sofa on top of the rug.
export function suiteFloorContacts() {
  const w=192,h=208,data=suiteContactsPixels ??= buildSuiteContactsPixels(w,h);
  const map=new T.DataTexture(data,w,h,T.RedFormat);
  map.name="residence-suite-contact-occlusion";
  map.magFilter=map.minFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

// A 4x4 atlas holds 16 cropped scans. The seam is in world metres, not an
// enlarged border in the photo, so repeats and mortar width don't drift.
export const SUITE_TILE_SIZE=.60;
export const SUITE_TILE_JOINT=.004;
const layoutShader=`
  vec2 sxGrid=(suiteTileXZ-vec2(5.73,4.90)) / ${SUITE_TILE_SIZE.toFixed(2)};
  vec2 sxCell=floor(sxGrid);
  vec2 sxTile=fract(sxGrid);
  float sxNumber=mod(sxCell.x*5.+sxCell.y*3.+mod(sxCell.x*sxCell.y,7.)*7.,16.);
  vec2 sxSlot=vec2(mod(sxNumber,4.),floor(sxNumber/4.));
  vec2 sxFlip=vec2(mod(sxCell.x+sxCell.y,2.),mod(sxCell.y+floor(sxCell.x/2.),2.))*2.-1.;
  vec2 sxAtlas=(sxSlot+.5+(sxTile-.5)*sxFlip*.94)*.25;
  vec2 sxDx=dFdx(sxGrid)*sxFlip*.235;
  vec2 sxDy=dFdy(sxGrid)*sxFlip*.235;
  vec2 sxEdge=min(sxTile,1.-sxTile);
  vec2 sxAA=max(fwidth(sxGrid)*.58,vec2(.00065));
  float sxHalfJoint=${(SUITE_TILE_JOINT/SUITE_TILE_SIZE/2).toFixed(6)};
  vec2 sxInside=smoothstep(max(vec2(0.),vec2(sxHalfJoint)-sxAA),sxHalfJoint+sxAA,sxEdge);
  float sxMask=sxInside.x*sxInside.y;
`;
export function finishSuiteCommonFloor(material:T.MeshStandardMaterial,contacts:T.DataTexture,stone:boolean) {
  material.customProgramCacheKey=()=>stone?"residence-suite-ceramic-floor-v4":"residence-suite-textile-occlusion-v1";
  material.onBeforeCompile=shader=>{
    shader.uniforms.suiteContacts={value:contacts};
    shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nvarying vec2 suiteTileXZ;")
      .replace("#include <project_vertex>",`#include <project_vertex>
      vec4 sxPosition=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        sxPosition=instanceMatrix*sxPosition;
      #endif
      suiteTileXZ=sxPosition.xz;`);
    shader.fragmentShader=shader.fragmentShader.replace("#include <common>","#include <common>\nvarying vec2 suiteTileXZ;uniform sampler2D suiteContacts;")
      .replace("#include <color_fragment>",`#include <color_fragment>
        float sxContacts=texture2D(suiteContacts,(suiteTileXZ-vec2(5.62,4.83))/vec2(9.65,10.68)).r;
        diffuseColor.rgb*=sxContacts;`);
    if(!stone)return;
    shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>",`${layoutShader}
      #ifdef USE_MAP
        vec3 sxVein=textureGrad(map,sxAtlas,sxDx,sxDy).rgb;
        float sxMottle=.98+.045*fract(sin(dot(sxCell,vec2(12.9898,78.233)))*43758.5453);
        diffuseColor.rgb*=mix(vec3(.157,.143,.129),sxVein*sxMottle,sxMask);
      #endif`)
      .replace("#include <roughnessmap_fragment>",`
        float roughnessFactor=mix(.90,.69,sxMask);
        #ifdef USE_ROUGHNESSMAP
          float sxGrain=textureGrad(roughnessMap,sxAtlas,sxDx,sxDy).g;
          roughnessFactor=mix(.90,.60+sxGrain*.19,sxMask);
        #endif`)
      .replace("#include <normal_fragment_maps>",`
        #ifdef USE_NORMALMAP_TANGENTSPACE
          vec3 sxNormal=textureGrad(normalMap,sxAtlas,sxDx,sxDy).xyz*2.-1.;
          vec2 sxBevel=(1.-smoothstep(vec2(sxHalfJoint),vec2(.014),sxEdge))*sign(.5-sxTile);
          // Horizontal top face has increasing V toward negative suite Z.
          sxNormal.xy=sxNormal.xy*sxFlip*vec2(1.,-1.)*normalScale*sxMask
            +sxBevel*vec2(-.12,.12)*(1.-smoothstep(vec2(.004),vec2(.035),sxAA));
          normal=normalize(tbn*sxNormal);
        #endif`);
  };
}
