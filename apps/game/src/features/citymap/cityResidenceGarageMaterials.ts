import * as T from "three";
import { RESIDENCE_GARAGE as G } from "./cityResidenceAmenitiesPlan";

const ASSET=`${import.meta.env.BASE_URL}assets/`;
export const GARAGE_STRIP_COLUMNS=[143.60,151.34,159.4,166.28] as const;
export const GARAGE_STRIP_ROWS=Array.from({length:8},(_,i)=>86.5+i*4.25);

/** A room-local illumination field. Fixture centers also drive the actual ceiling meshes. */
export function garageIrradiance(x:number,z:number){
  let across=0,along=0,highlightX=0,highlightZ=0;
  for(const a of GARAGE_STRIP_COLUMNS){
    across+=Math.exp(-(((x-a)/2.76)**2));
    highlightX+=Math.exp(-(((x-a)/1.18)**2));
  }
  for(const b of GARAGE_STRIP_ROWS){
    along+=Math.exp(-(((z-b)/1.89)**2));
    highlightZ+=Math.exp(-(((z-b)/.74)**2));
  }
  return {
    zone:T.MathUtils.clamp(.17+across*along*.68,0,1),
    strip:T.MathUtils.clamp(highlightX*highlightZ,0,1),
  };
}

function bakeField(software:boolean){
  const w=software?32:64,h=software?40:80,data=new Uint8Array(w*h*4),{box}=G;
  for(let row=0;row<h;row++)for(let col=0;col<w;col++){
    const x=box.x0+(col+.5)/w*(box.x1-box.x0),z=box.z0+(row+.5)/h*(box.z1-box.z0);
    const {zone,strip}=garageIrradiance(x,z),i=(row*w+col)*4;
    data[i]=Math.round(zone*255);data[i+1]=Math.round(strip*255);data[i+3]=255;
  }
  const texture=new T.DataTexture(data,w,h);
  texture.name="song-xanh-b1-baked-strip-light-field";
  texture.magFilter=texture.minFilter=T.LinearFilter;texture.needsUpdate=true;
  return texture;
}

function read(loader:T.TextureLoader,asset:string,name:string,srgb:boolean,software:boolean){
  const t=loader.load(ASSET+asset);t.name=name;
  t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=software?1:4;
  t.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace;
  return t;
}

type Finish={color:string;roughness:number;mode:"floor"|"shell"|"paint";coating?:boolean;concrete?:boolean};

export function garageFinishes(software:boolean){
  const loader=new T.TextureLoader(),field=bakeField(software);
  const floorPath="saigon/residences/garage/epoxy",wallPath="testbus/ow/images/q1/concrete_wall_007";
  const maps={
    floor:read(loader,floorPath+"-color.webp","b1-coated-concrete-color",true,software),
    floorNormal:software?null:read(loader,floorPath+"-normal.webp","b1-coated-concrete-normal",false,software),
    floorRough:software?null:read(loader,floorPath+"-roughness.webp","b1-coated-concrete-roughness",false,software),
    wall:read(loader,wallPath+"-map.webp","b1-boarded-concrete-color",true,software),
    wallNormal:software?null:read(loader,wallPath+"-normal.webp","b1-boarded-concrete-normal",false,software),
  };
  const bounds=new T.Vector4(G.box.x0,G.box.z0,1/(G.box.x1-G.box.x0),1/(G.box.z1-G.box.z0));
  function indoor({color,roughness,mode,coating,concrete}:Finish){
    const map=coating?maps.floor:concrete?maps.wall:null;
    const normalMap=coating?maps.floorNormal:concrete?maps.wallNormal:null;
    const mat=new T.MeshStandardMaterial({
      color,map,normalMap,normalScale:new T.Vector2(.28,.28),
      roughness,roughnessMap:coating?maps.floorRough:null,metalness:0,
    });
    // A single static field replaces an eye-following spotlight and does not
    // add point-light loops or another shadow pass to the city shaders.
    mat.customProgramCacheKey=()=>`song-xanh-b1-fixture-bake-${mode==="floor"?"floor":"solid"}`;
    mat.onBeforeCompile=shader=>{
      shader.uniforms.sxGarageField={value:field};shader.uniforms.sxGarageBounds={value:bounds};
      shader.vertexShader=shader.vertexShader.replace("#include <common>","#include <common>\nvarying vec3 sxGarageWorld;")
        .replace("#include <project_vertex>",`
          vec4 sxGaragePosition=vec4(transformed,1.0);
          #ifdef USE_INSTANCING
            sxGaragePosition=instanceMatrix*sxGaragePosition;
          #endif
          sxGarageWorld=(modelMatrix*sxGaragePosition).xyz;
          #include <project_vertex>`);
      shader.fragmentShader=shader.fragmentShader.replace("#include <common>",`
          #include <common>
          varying vec3 sxGarageWorld;
          uniform sampler2D sxGarageField;
          uniform vec4 sxGarageBounds;`)
        .replace("#include <opaque_fragment>",`
          vec2 sxGarageUv=(sxGarageWorld.xz-sxGarageBounds.xy)*sxGarageBounds.zw;
          vec2 sxBaked=texture2D(sxGarageField,sxGarageUv).rg;
          vec3 sxWorldNormal=inverseTransformDirection(normal,viewMatrix);
          float sxNormalVariation=.90+.10*abs(sxWorldNormal.y);
          float sxHeight=clamp((sxGarageWorld.y+2.75)/2.5,0.0,1.0);
          vec3 sxAmbient=vec3(.36,.40,.43)+vec3(.92,.92,.88)*sxBaked.x;
          outgoingLight=outgoingLight*.16+diffuseColor.rgb*sxAmbient*sxNormalVariation*(.92+.12*sxHeight);
          ${mode==="floor"?`
          // The restrained lobe reads as soft sheen from a long diffuser,
          // not as a mirror surface. Coil/scuff roughness breaks up its edge.
          float sxGlance=pow(1.0-max(0.0,dot(normal,normalize(vViewPosition))),2.0);
          outgoingLight+=vec3(.44,.47,.46)*sxBaked.y*sxGlance*(1.0-roughnessFactor)*.37;
          `:""}
          #include <opaque_fragment>`);
    };
    return mat;
  }
  const ramp=new T.MeshStandardMaterial({
    color:"#929391",map:maps.floor,normalMap:maps.floorNormal,
    normalScale:new T.Vector2(.45,.42),roughness:.93,
  });
  ramp.customProgramCacheKey=()=>"song-xanh-b1-tined-concrete";
  ramp.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace("#include <color_fragment>",`
      #include <color_fragment>
      #ifdef USE_MAP
        float z=vMapUv.y*32.0;
        float groove=1.0-smoothstep(.045,.23,abs(fract(z)-.5));
        diffuseColor.rgb*=1.0-groove*.24*(1.0-smoothstep(.18,.72,fwidth(z)));
      #endif
    `);
  };
  const floor=indoor({color:"#888b8c",coating:true,roughness:.68,mode:"floor"});
  // Generic scene cleanup sees normal material maps but not this shared uniform.
  floor.addEventListener("dispose",()=>field.dispose());
  return {
    floor,
    bay:indoor({color:"#788c89",coating:true,roughness:.76,mode:"floor"}),
    structure:indoor({color:"#d8d9d3",concrete:true,roughness:.93,mode:"shell"}),
    postPaint:indoor({color:"#e4e4d9",concrete:true,roughness:.86,mode:"shell"}),
    wallBand:indoor({color:"#40918a",concrete:true,roughness:.9,mode:"shell"}),
    whiteLine:indoor({color:"#d4d7cc",roughness:.85,mode:"paint"}),
    stripe:indoor({color:"#d5a445",roughness:.82,mode:"paint"}),
    joint:indoor({color:"#525857",roughness:.93,mode:"paint"}),
    duct:indoor({color:"#909992",roughness:.61,mode:"shell"}),
    sprinkler:indoor({color:"#893e36",roughness:.76,mode:"paint"}),
    ramp,
    retaining:new T.MeshStandardMaterial({color:"#bebeb6",map:maps.wall,normalMap:maps.wallNormal,
      normalScale:new T.Vector2(.42,.42),roughness:.94}),
  };
}
