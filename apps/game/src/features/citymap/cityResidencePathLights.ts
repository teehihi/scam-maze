import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { CityRect } from "./cityGen";
import { RESIDENCE_TOWERS } from "./cityResidencePlan";

type Row = readonly [x:number,z:number,dx:number,dz:number,kind:"post"|"bollard"];
export type ResidencePathLamp = {
  x:number;z:number;dx:number;dz:number;kind:Row[4];wing:"A"|"B"|"entry";
};

const apA:readonly Row[]=[
  [143.2,76.95,0,-1,"post"],[153.4,77.38,0,-1,"post"],[163.4,77.10,0,-1,"post"],[169.87,75.9,-1,0,"bollard"],
  [136.22,42.7,-1,0,"bollard"],[136.17,54.2,-1,0,"post"],[136.16,65.6,-1,0,"bollard"],
  [143.8,33.23,0,1,"post"],[154.1,33.19,0,1,"bollard"],[164.1,33.20,0,1,"post"],
  [170.24,41.8,-1,0,"bollard"],[170.24,54.2,-1,0,"post"],[170.24,63.8,-1,0,"bollard"],
];
const apB:readonly Row[]=[
  [229.7,138.68,0,-1,"post"],[238.9,138.68,0,-1,"post"],[248.2,138.68,0,-1,"post"],
  [252.5,135.6,-1,0,"bollard"],[225.45,118.5,0,1,"bollard"],[225.47,126.33,0,1,"bollard"],
  [232.5,93.06,0,1,"post"],[242.0,93.15,0,1,"bollard"],[252.2,93.16,0,1,"post"],
  [258.65,102.4,1,0,"bollard"],[258.68,123.1,1,0,"bollard"],
];
const entrance:readonly Row[]=[
  [190.15,32.2,1,0,"post"],[198.30,39.2,-1,0,"post"],[190.15,46.4,1,0,"bollard"],
  [205.0,47.1,-1,0,"bollard"],[195.55,134.0,1,0,"bollard"],[204.0,135.6,-1,0,"post"],
];

export function planResidencePathLamps(parcel:CityRect):ResidencePathLamp[]{
  return ([["A",apA],["B",apB],["entry",entrance]] as const).flatMap(([wing,rows])=>rows.flatMap(([x,z,dx,dz,kind])=>{
    if(x<parcel.x0+1.28||x>parcel.x1-1.28||z<parcel.z0+1.28||z>parcel.z1-1.28)return [];
    if(x>=171&&x<=225&&z>=49&&z<=127)return []; // central park owns its own illumination
    if(RESIDENCE_TOWERS.some(t=>Math.abs(t.x-x)<16.19&&Math.abs(t.z-z)<17.69))return [];
    return [{x,z,dx,dz,kind,wing}];
  }));
}

export function residencePathIrradianceAt(x:number,z:number,parcel:CityRect,lamps:readonly ResidencePathLamp[]){
  if(x<=parcel.x0||x>=parcel.x1||z<=parcel.z0||z>=parcel.z1)return 0;
  const boundary=Math.min(x-parcel.x0,parcel.x1-x,z-parcel.z0,parcel.z1-z);
  const fade=T.MathUtils.smoothstep(boundary,.25,2.2);
  let flux=0;
  for(const lamp of lamps){
    const post=lamp.kind==="post";
    const a=x-lamp.x,b=z-lamp.z;
    const forward=a*lamp.dx+b*lamp.dz;
    const across=a*lamp.dz-b*lamp.dx;
    const a2=((forward-(post?2.1:1.12))/(post?3.05:1.60))**2;
    const b2=(across/(post?3.43:1.76))**2;
    if(a2+b2>6)continue;
    const front=T.MathUtils.smoothstep(forward,post?-2.2:-.9,post?.3:.17);
    flux+=Math.exp(-(a2+b2))*front*(post?.88:.56);
  }
  // The row of canopy spots makes the actual doorway and its apron read
  // separately from the path fixtures.
  for(const tower of RESIDENCE_TOWERS){
    const a=(x-tower.x)/3.85,b=(z-tower.z-19.35)/2.18;
    if(a*a+b*b<6) flux+=.96*Math.exp(-(a*a+b*b));
  }
  return (1-Math.exp(-flux))*fade;
}

function makeField(parcel:CityRect,lamps:readonly ResidencePathLamp[],software:boolean){
  const width=software?128:216,height=software?144:228,bytes=new Uint8Array(width*height*4);
  const dx=(parcel.x1-parcel.x0)/width,dz=(parcel.z1-parcel.z0)/height;
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const y=Math.round(residencePathIrradianceAt(parcel.x0+(i+.5)*dx,parcel.z0+(j+.5)*dz,parcel,lamps)*255);
    const q=(j*width+i)*4;bytes[q]=bytes[q+1]=bytes[q+2]=y;bytes[q+3]=255;
  }
  const map=new T.DataTexture(bytes,width,height);map.name="song-xanh-residential-path-lightfield";
  map.magFilter=map.minFilter=T.LinearFilter;map.needsUpdate=true;
  return map;
}

export function mountResidencePathLights(parent:T.Object3D,parcel:CityRect,software:boolean,register?:(r:CityRect)=>void) {
  const lamps=planResidencePathLamps(parcel);
  const field=makeField(parcel,lamps,software),night={value:0};
  const fieldBounds=new T.Vector4(parcel.x0,parcel.z0,1/(parcel.x1-parcel.x0),1/(parcel.z1-parcel.z0));
  const localTint=new T.Color("#fff0ce");
  const parentGroup=new T.Group();parentGroup.name="residence-apartment-exterior-lighting";parent.add(parentGroup);
  const shades:T.BufferGeometry[]=[],covers:T.BufferGeometry[]=[],lenses:T.BufferGeometry[]=[];
  const n=software?7:12;
  const dark=new T.MeshStandardMaterial({color:"#272b29",roughness:.66,metalness:.31});
  const shield=new T.MeshStandardMaterial({color:"#5a5e54",roughness:.69,metalness:.24});
  const luminous=new T.MeshStandardMaterial({color:"#dfcda9",emissive:"#ffe5b5",emissiveIntensity:0,roughness:.53,toneMapped:false});
  const geom=(list:T.BufferGeometry[],g:T.BufferGeometry,x:number,y:number,z:number,ry=0)=>{
    g.rotateY(ry).translate(x,y,z);list.push(g);
  };
  const halos:number[]=[];
  for(const {x,z,dx,dz,kind} of lamps){
    const isPost=kind==="post",y=isPost?3.29:.805;
    const angle=Math.atan2(dx,dz),base=.083;
    geom(shades,new T.CylinderGeometry(isPost?.077:.103,isPost?.108:.112,.081,n),x,base+.032,z);
    geom(shades,new T.CylinderGeometry(isPost?.035:.067,isPost?.056:.081,y-.16,n),x,base+(y-.16)/2,z);
    if(isPost){
      const brace=new T.CylinderGeometry(.024,.032,.39,n);
      brace.rotateX(Math.PI*.22).rotateY(angle);
      geom(shades,brace,x+dx*.116,y-.148,z+dz*.116);
      geom(shades,new T.CylinderGeometry(.060,.091,.15,n),x,.867,z);
    }
    const offset=isPost?.16:.053;
    const hx=x+dx*offset,hz=z+dz*offset;
    geom(covers,isPost?new T.CylinderGeometry(.12,.245,.10,n):new T.CylinderGeometry(.066,.108,.051,n),hx,y+.026,hz,angle);
    geom(lenses,isPost?new T.CylinderGeometry(.211,.161,.048,n):new T.CylinderGeometry(.086,.069,.031,n),hx,y-.030,hz,angle);
    if(isPost)halos.push(hx+dx*.093,y-.047,hz+dz*.093);
    register?.({x0:x-.105,x1:x+.105,z0:z-.105,z1:z+.105});
  }
  for(const [name,meshes,mat] of [
    ["residence-perimeter-posts",shades,dark],
    ["residence-perimeter-shielded-heads",covers,shield],
    ["residence-perimeter-weather-sealed-lenses",lenses,luminous],
  ] as const){
    if(!meshes.length)continue;
    const g=mergeGeometries(meshes);meshes.forEach(mesh=>mesh.dispose());
    if(!g)continue;
    const mesh=new T.Mesh(g,mat);mesh.name=name;parentGroup.add(mesh);
  }
  const size=32,rgba=new Uint8Array(size*size*4);
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const radius=Math.hypot((i+.5)/size*2-1,(j+.5)/size*2-1),k=(j*size+i)*4;
    rgba[k]=rgba[k+1]=rgba[k+2]=255;
    rgba[k+3]=Math.round(255*(.34*Math.max(0,1-radius)**2+.66*Math.max(0,1-radius/.35)**1.5));
  }
  const flare=new T.DataTexture(rgba,size,size);flare.magFilter=flare.minFilter=T.LinearFilter;flare.needsUpdate=true;
  const flareMaterial=new T.PointsMaterial({color:"#fce5bb",map:flare,size:.89,transparent:true,
    opacity:0,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false});
  const points=new T.Points(new T.BufferGeometry().setAttribute("position",new T.Float32BufferAttribute(halos,3)),flareMaterial);
  points.name="residence-perimeter-subtle-halos";points.visible=false;points.renderOrder=5;parentGroup.add(points);

  return {
    shadeGround(original:T.MeshStandardMaterial,response:number, preserveBaseShader=false) {
      // Outdoor surfaces get local downward irradiance only; tower interiors and shared originals do not.
      const mat=original.clone();
      mat.customProgramCacheKey=()=>`song-xanh-ground-path-irradiance-${response}-${preserveBaseShader?original.customProgramCacheKey():"base"}`;
      mat.onBeforeCompile=(shader,renderer)=>{
        if(preserveBaseShader)original.onBeforeCompile(shader,renderer);
        shader.uniforms.sxResidenceField={value:field};
        shader.uniforms.sxResidenceBounds={value:fieldBounds};
        shader.uniforms.sxResidenceWarm={value:localTint};
        shader.uniforms.sxResidenceNight=night;
        shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nvarying vec2 sxResidenceWorld;")
          .replace("#include <project_vertex>",`#include <project_vertex>
            vec4 sxLocal=vec4(transformed,1.0);
            #ifdef USE_INSTANCING
              sxLocal=instanceMatrix*sxLocal;
            #endif
            sxResidenceWorld=(modelMatrix*sxLocal).xz;`);
        shader.fragmentShader=shader.fragmentShader.replace("#include <common>",`#include <common>
          varying vec2 sxResidenceWorld;
          uniform sampler2D sxResidenceField;
          uniform vec4 sxResidenceBounds;
          uniform vec3 sxResidenceWarm;
          uniform float sxResidenceNight;`)
          .replace("#include <opaque_fragment>",`
          vec2 sxPathUv=(sxResidenceWorld-sxResidenceBounds.xy)*sxResidenceBounds.zw;
          float sxFixture=texture2D(sxResidenceField,sxPathUv).r;
          vec3 sxReflects=diffuseColor.rgb*(1.73+0.18*sxFixture)+vec3(.065)*sqrt(max(diffuseColor.rgb,vec3(0.0)));
          outgoingLight+=sxReflects*sxResidenceWarm*sxFixture*sxResidenceNight*${response.toFixed(2)};
          #include <opaque_fragment>`);
      };
      return mat;
    },
    update(nightFactor:number) {
      night.value=T.MathUtils.smoothstep(nightFactor,.20,.81);
      luminous.emissiveIntensity=night.value*3.35;
      points.visible=night.value>.015;
      flareMaterial.opacity=night.value*.86;
    },
  };
}
