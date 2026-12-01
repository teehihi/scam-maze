import { poolContactShadowFragment } from "./poolContactShadow";
import * as T from "three";
import type { CityRect } from "./cityGen";
import type { StageCityAsset } from "./cityAssetReveal";
import { mountPoolPathLampModel } from "./cityResidencePoolLamp";
import { createSaigonAsphaltPBR } from "../testbus/openworld/world/pbrTextures";
import { CITY_ASPHALT_TILE_METERS } from "./citySurface";
import { unionResidencePaving } from "./cityResidencePaving";
import { planResidenceDriveway, RESIDENCE_GARAGE, garageRampY, residenceDriveFootprints, residenceGateApron, RESIDENCE_POOL } from "./cityResidenceAmenitiesPlan";

export { residenceDriveFootprints };

export const DRIVE_SURFACE = .088;
export const POOL_WALK = [
  [225,112],[225.00,109],[224.99,101],[225.16,91],[225.42,83.2],[225.82,81.0],[227.18,79.3],[229.88,78.7],
] as const;
export const POOL_LAMP_LENS_Y = 3.14;
export const POOL_POSTS = [
  [247.16,39.9], [247.16,49.3], [247.16,58.7], [247.16,67.9], [247.16,77.2],
  [226.95,45.7], [226.95,67.1], [226.88,85.0], [223.55,97.8], [223.55,108],
] as const;

/** Shared by actual landscaping, water reflections and the collision trunks. */
export const RESIDENCE_POOL_GARDEN = [
  [231.8,32.9,3.36,1.86], [242.2,32.9,3.08,1.69],
  [233.1,84.55,2.71,1.55], [242.1,85.05,3.38,1.88],
  [224.05,53.25,1.54,1.81], [224.12,72.8,1.62,1.84],
] as const;

/** The asphalt is one non-overlapping road mesh, with UVs phased to the city's road surface. */
export function makeResidenceDrivewayGeometry(parcel:CityRect) {
  const roads=residenceDriveFootprints(parcel);
  const ramp=RESIDENCE_GARAGE.ramp, lipEnd=ramp.z1+.39;
  const apron=residenceGateApron(parcel);
  const xs=[...new Set(roads.flatMap(r=>[r.x0,r.x1]))].sort((a,b)=>a-b);
  const zs=[...new Set([...roads.flatMap(r=>[r.z0,r.z1]),lipEnd])].sort((a,b)=>a-b);
  const points:number[]=[], uv:number[]=[];
  for(let i=0;i<xs.length-1;i++)for(let j=0;j<zs.length-1;j++){
    const [x0,x1,z0,z1]=[xs[i],xs[i+1],zs[j],zs[j+1]];
    const x=(x0+x1)/2,z=(z0+z1)/2;
    if(!roads.some(r=>x>r.x0&&x<r.x1&&z>r.z0&&z<r.z1))continue;
    const join=x>ramp.x0&&x<ramp.x1&&z<lipEnd&&z>=ramp.z1;
    for(const [px,pz] of [[x0,z0],[x0,z1],[x1,z0],[x1,z0],[x0,z1],[x1,z1]]){
      const h=join?T.MathUtils.lerp(garageRampY(ramp.z1)-.008,DRIVE_SURFACE,(pz-ramp.z1)/.39)
        : pz<apron.z1?T.MathUtils.lerp(.001,DRIVE_SURFACE,(pz-apron.z0)/(apron.z1-apron.z0)):DRIVE_SURFACE;
      points.push(px,h,pz); uv.push(px/CITY_ASPHALT_TILE_METERS,pz/CITY_ASPHALT_TILE_METERS);
    }
  }
  const g=new T.BufferGeometry().setAttribute("position",new T.Float32BufferAttribute(points,3))
    .setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  g.computeVertexNormals();return g;
}

/** One tiled surface at the lobby and garden approaches; no overlapping slab faces. */
export function makeResidenceApproachGeometry(parcel:CityRect) {
  const roads = planResidenceDriveway(parcel);
  const rects: CityRect[] = [
    {x0:146.4,x1:roads.park.x0,z0:70,z1:76.3},
    {x0:224.2,x1:251,z0:129.9,z1:137.8},
    {x0:233.9,x1:249.5,z0:127.0,z1:135.9},
    {x0:192.3,x1:198.55,z0:roads.north.z1,z1:49},
    {x0:197.82,x1:204.5,z0:42.5,z1:49},
    {x0:196.3,x1:203,z0:127,z1:138},
    {x0:223.9,x1:231.8,z0:112,z1:132},
  ];
  const faces = unionResidencePaving(rects.map(({x0,x1,z0,z1})=>[[x0,z0],[x1,z0],[x1,z1],[x0,z1]]));
  const position:number[]=[], uv:number[]=[];
  for(const q of faces)for(let i=1;i<q.length-1;i++)for(const [x,z] of [q[0],q[i+1],q[i]]) {
    position.push(x,.104,z); uv.push(x/9,z/9);
  }
  const g=new T.BufferGeometry().setAttribute("position",new T.Float32BufferAttribute(position,3))
    .setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  g.computeVertexNormals();
  return g;
}

export function residenceStreetMaterial(software:boolean) {
  const m=createSaigonAsphaltPBR(1,1);
  if(software){m.normalMap=null;m.roughnessMap=null;}
  return m;
}

type WalkVertex=readonly [x:number,y:number,z:number];
function clipWalkTriangle(vertices:WalkVertex[], distance:(p:WalkVertex)=>number) {
  const result: WalkVertex[]=[];
  for(const [i,a] of vertices.entries()){
    const b=vertices[(i+1)%vertices.length], da=distance(a), db=distance(b);
    if(da>=0)result.push(a);
    if((da>=0)!==(db>=0)){
      const t=da/(da-db);
      result.push([T.MathUtils.lerp(a[0],b[0],t),T.MathUtils.lerp(a[1],b[1],t),T.MathUtils.lerp(a[2],b[2],t)]);
    }
  }
  return result;
}

const POOL_STONE_TILE_M=5.7;
export function makePoolWalkGeometry(halfWidth=1.23,levelShift=0){
  const curve=new T.CatmullRomCurve3(POOL_WALK.map(([x,z])=>new T.Vector3(x,0,z)));
  const points:number[]=[], uv:number[]=[];
  const first=new T.Vector3(), last=new T.Vector3(), tangent=new T.Vector3();
  let prior:Array<[number,number,number]>|undefined;
  for(let k=0;k<=40;k++){
    const p=curve.getPointAt(k/40,first);
    curve.getTangentAt(k/40,tangent);
    last.set(-tangent.z,0,tangent.x).multiplyScalar(halfWidth);
    const y=T.MathUtils.lerp(.104,.19,T.MathUtils.smoothstep((112-p.z)/33.3,.54,.92))+levelShift;
    const next:Array<[number,number,number]>=[[p.x-last.x,y,p.z-last.z],[p.x+last.x,y,p.z+last.z]];
    if(prior){
      const deck=RESIDENCE_POOL.deck;
      // Only the southwest deck corner meets this ribbon. Leave the inside to the
      // actual deck mesh, retaining both its UV phase and edging around the outside.
      for(const tri of [[prior[0],prior[1],next[0]],[next[0],prior[1],next[1]]]){
        const noDeck = [
          clipWalkTriangle(tri,([x])=>deck.x0-x),
          clipWalkTriangle(clipWalkTriangle(tri,([x])=>x-deck.x0),([,,z])=>z-deck.z1),
        ];
        for(const poly of noDeck)for(let i=1;i<poly.length-1;i++)for(const q of [poly[0],poly[i],poly[i+1]]){
          points.push(...q);uv.push(q[0]/POOL_STONE_TILE_M,-q[2]/POOL_STONE_TILE_M);
        }
      }
    }
    prior=next;
  }
  const g=new T.BufferGeometry().setAttribute("position",new T.Float32BufferAttribute(points,3))
    .setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  g.computeVertexNormals();
  if(g.getAttribute("normal").array.some((value,i)=>i%3===1&&value<-.1)) {
    // The ribbon is parameterized in travel order; keep the face visible from above.
    const a=g.getAttribute("position"),b=g.getAttribute("uv");
    for(let i=0;i<a.count;i+=3){
      const q=[a.getX(i),a.getY(i),a.getZ(i)] as const;const u=[b.getX(i),b.getY(i)] as const;
      a.setXYZ(i,a.getX(i+1),a.getY(i+1),a.getZ(i+1));a.setXYZ(i+1,...q);
      b.setXY(i,b.getX(i+1),b.getY(i+1));b.setXY(i+1,...u);
    }
    g.computeVertexNormals();
  }
  return g;
}

export function mountPoolWalk(root:T.Group,paving:T.Material,edging:T.Material){
  const path=new T.Mesh(makePoolWalkGeometry(),paving);path.name="residence-pool-connected-footpath";
  const seam=new T.Mesh(makePoolWalkGeometry(1.35,-.005),edging);seam.name="residence-pool-connected-footpath-edge";
  path.receiveShadow=seam.receiveShadow=true;root.add(seam,path);
}

const poolLightBounds=new T.Vector4(221,35,1/31,1/81);
function poolLampField(){
  const w=96,h=192,data=new Uint8Array(w*h);
  for(let z=0;z<h;z++) for(let x=0;x<w;x++){
    const wx=poolLightBounds.x+(x+.5)/w/poolLightBounds.z;
    const wz=poolLightBounds.y+(z+.5)/h/poolLightBounds.w;
    let light=0;
    for(const [lx,lz] of POOL_POSTS){
      const inward=lx>240 ? lx-1.25 : lx<224 ? lx+1.22 : lx-.6;
      const dist=((wx-inward)/2.85)**2+((wz-lz)/3.30)**2;
      if(dist<4.8)light+=Math.exp(-dist*1.3)*.97;
    }
    data[z*w+x]=Math.round(Math.min(1,light)*255);
  }
  const map=new T.DataTexture(data,w,h,T.RedFormat);
  map.name="residence-pool-and-walk-lamp-irradiance";
  map.minFilter=map.magFilter=T.LinearFilter;map.needsUpdate=true;
  return map;
}

export function poolLanternAmount(night:number,sunY:number){
  // Overcast is still daytime. The fittings only light once the sun is below the horizon.
  return (1-T.MathUtils.smoothstep(sunY,-.18,0))*T.MathUtils.smoothstep(night,0,.65);
}

export function mountPoolApproachLights(root:T.Group,ground:T.MeshStandardMaterial,software:boolean,register:(r:CityRect)=>void,stage?:StageCityAsset){
  const model=mountPoolPathLampModel(root,POOL_POSTS,POOL_LAMP_LENS_Y,stage);
  const field=poolLampField(), lamps={value:0}, skyBounce={value:0}, shadowSoftness={value:0};
  const disposeField=()=>{ground.removeEventListener("dispose",disposeField);field.dispose();model.dispose();};
  ground.addEventListener("dispose",disposeField);
  ground.customProgramCacheKey=()=>software?"sx-pool-path-and-deck-light-v5":"sx-pool-path-and-deck-light-v5-contact";
  ground.onBeforeCompile=shader=>{
    shader.uniforms.poolWalkLightMap={value:field};
    shader.uniforms.poolWalkLightBounds={value:poolLightBounds};
    shader.uniforms.poolWalkLamps=lamps;
    shader.uniforms.poolSkyBounce=skyBounce;
    if (!software) {
      shader.uniforms.sxPoolShadowSoftness=shadowSoftness;
      shader.fragmentShader=poolContactShadowFragment(shader.fragmentShader);
    }
    shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nvarying vec2 vPoolWalkXZ;")
      .replace("#include <project_vertex>","#include <project_vertex>\nvPoolWalkXZ=(modelMatrix*vec4(transformed,1.0)).xz;");
    shader.fragmentShader=shader.fragmentShader.replace("#include <common>",`#include <common>
          varying vec2 vPoolWalkXZ;
          uniform sampler2D poolWalkLightMap;
          uniform vec4 poolWalkLightBounds;
          uniform float poolWalkLamps, poolSkyBounce;
          float sxPaverHash(vec2 p) {
            vec3 v=fract(vec3(p.xyx)*.1031);
            v+=dot(v,v.yzx+33.33);
            return fract((v.x+v.y)*v.z);
          }`)
      .replace("#include <map_fragment>",`#include <map_fragment>
          // Staggered limestone joints in meters, unchanged at a deck/path join.
          float sxCourse=floor(vPoolWalkXZ.y/.57);
          vec2 sxStone=fract(vec2(vPoolWalkXZ.x/.84+mod(sxCourse,2.0)*.5,vPoolWalkXZ.y/.57));
          vec2 sxEdge=min(sxStone,1.0-sxStone)*vec2(.84,.57);
          float sxSeam=min(sxEdge.x,sxEdge.y);
          float sxAA=max(fwidth(sxSeam),.002);
          float sxBlock=.99+.035*fract(sin(dot(floor(vec2(vPoolWalkXZ.x/.84+mod(sxCourse,2.0)*.5,sxCourse)),vec2(15.27,31.93)))*19917.16);
          diffuseColor.rgb*=mix(.72,sxBlock,smoothstep(.003-sxAA,.007+sxAA,sxSeam));`)
      .replace("#include <roughnessmap_fragment>",`#include <roughnessmap_fragment>
          // Variation aligned to the metre-scale scan; do not introduce noisy specular glitter.
          vec2 sxStoneCell=floor(vec2(vPoolWalkXZ.x/.84+mod(floor(vPoolWalkXZ.y/.57),2.0)*.5,vPoolWalkXZ.y/.57));
          roughnessFactor=clamp(roughnessFactor*mix(.88,1.15,sxPaverHash(sxStoneCell)),.48,.98);`)
      .replace("#include <opaque_fragment>",`
          vec2 sxPoolUv=(vPoolWalkXZ-poolWalkLightBounds.xy)*poolWalkLightBounds.zw;
          if(all(greaterThanEqual(sxPoolUv,vec2(0.0)))&&all(lessThanEqual(sxPoolUv,vec2(1.0)))) {
            float sxPoolIrr=texture2D(poolWalkLightMap,sxPoolUv).r;
            outgoingLight+=diffuseColor.rgb*vec3(1.0,.85,.68)*sxPoolIrr*poolWalkLamps*1.21;
            // Broad muted bounce from the open pool, strongest on the coping side of the east deck.
            float sxDeckEdge=smoothstep(1.2,3.9,abs(vPoolWalkXZ.x-242.5));
            float sxNearWater=smoothstep(38.,42.,vPoolWalkXZ.y)*(1.-smoothstep(75.,80.,vPoolWalkXZ.y));
            outgoingLight+=diffuseColor.rgb*vec3(.72,.87,.91)*(1.-.58*sxDeckEdge)*sxNearWater*poolSkyBounce;
          }
          #include <opaque_fragment>`);
  };
  for(const [x,z] of POOL_POSTS)register({x0:x-.25,x1:x+.25,z0:z-.25,z1:z+.25});
  return {prefetch:model.prefetch,dispose:model.dispose,update(night:number, sunY=1, cloud=.0){
    lamps.value=poolLanternAmount(night,sunY);
    skyBounce.value=(1-night)*(.027+.065*T.MathUtils.clamp(cloud,0,1));
    shadowSoftness.value=(1-T.MathUtils.smoothstep(night,.08,.52))*
      T.MathUtils.smoothstep(sunY,.01,.22)*T.MathUtils.lerp(1,1.36,T.MathUtils.clamp(cloud,0,1));
    model.update(lamps.value);
  }};
}

/** Lawn keeps the photo scan but breaks the single vivid green look at human scale. */
export function applyResidenceLawnFinish(mat:T.MeshStandardMaterial){
  mat.color.multiply(new T.Color("#cbd3b7"));
  const baseCompile=mat.onBeforeCompile,baseKey=mat.customProgramCacheKey;
  mat.customProgramCacheKey=()=>baseKey.call(mat)+"-living-lawn-v1";
  mat.onBeforeCompile=(shader,renderer)=>{
    baseCompile.call(mat,shader,renderer);
    shader.fragmentShader=shader.fragmentShader.replace("#include <common>",`#include <common>
      float sxGrassHash(vec2 p) {
        p=fract(p*vec2(.1031,.11369));
        p+=dot(p,p.yx+31.32);
        return fract(p.x*p.y);
      }
      float sxGrassNoise(vec2 p) {
        vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(sxGrassHash(i),sxGrassHash(i+vec2(1.,0.)),f.x),
          mix(sxGrassHash(i+vec2(0.,1.)),sxGrassHash(i+vec2(1.)),f.x),f.y);
      }`)
      .replace("#include <map_fragment>",`#include <map_fragment>
        float sxDry=sxGrassNoise(sxResidenceWorld*.21);
        float sxPatch=sxGrassNoise(sxResidenceWorld*.86+17.0);
        diffuseColor.rgb*=mix(vec3(.79,.83,.80),vec3(1.13,1.02,.82),sxDry)
          *mix(.88,1.07,sxPatch);`);
  };
}
