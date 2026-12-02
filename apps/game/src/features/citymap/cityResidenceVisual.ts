import { applyResidenceLawnFinish, makeResidenceApproachGeometry, makeResidenceDrivewayGeometry, residenceStreetMaterial } from "./cityResidenceAccess";
import * as T from "three";
import { finishSuiteCommonFloor, suiteFloorContacts } from "./cityResidenceSuiteFinishes";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RESIDENCE_LEVELS, RESIDENCE_UNITS, STOREFRONTS, SUITE_LAYOUT, UNIT_LAMP, BATHROOM_DOOR, LIFT_COP, AUTHORED_LIFT_COP, LOGGIA_DOOR, LOGGIA_FURNITURE, residenceDeckOutsideShaft, type ResidenceUnit, type ResidenceUnitId } from "./cityResidencePlan";
import type { CityRect } from "./cityGen";
import type { PlaceResidencePlant } from "./cityResidencePlants";
import { LOBBY_PENDANTS, pendantRotation, polishLobbyFloor, type RegisterResidenceLobby } from "./cityResidenceLobby";
import { addResidenceFacade } from "./cityResidenceFacade";
import { mountResidencePathLights } from "./cityResidencePathLights";
import { RESIDENCE_GARAGE } from "./cityResidenceAmenitiesPlan";
import { residenceRectOutsideHole } from "./cityResidencePlan";
import type { PopulateResidenceSuite, ResidenceLivingFallback } from "./cityResidenceSuiteAssets";
import type { ResidenceFixtureAssets } from "./cityResidenceFixtureAssets";

export interface InteriorView {
  floor: T.Group; landingLeft: T.Group; landingRight: T.Group;
  setDoor: (normalized:number)=>void;
  units?: Map<ResidenceUnitId,SuiteView>;
  shops?: Map<string,T.Group>;
}
export interface SuiteView {
  group:T.Group; entry:T.Group; door:T.Group; balcony:T.Group; lamp:T.PointLight; lampShade:T.MeshStandardMaterial;
  furnish:()=>void; prepareEntryAppearance:()=>void;
  bathDoor:T.Group; prepareBathroom:()=>void;
}
export interface TowerView {
  group: T.Group;
  car: T.Group; carLeft: T.Group; carRight: T.Group;
  interior: Map<number,InteriorView>; ensureLevel:(id:number)=>InteriorView; prepareLevelSlice:(id:number)=>boolean; roofLamps: T.MeshStandardMaterial;
  elevatorText: (text: string)=>void;
  setCarDoor: (normalized:number)=>void;
  hasAuthoredLift: ()=>boolean;
  prepareElevatorAppearance: () => void;
  elevatorAppearanceSettled: (boarding?:boolean) => boolean;
  updateNight:(night:number)=>void;
}

function texture(path:string, repeats=1, color=true) {
  // Leave the GPU allocation to the actual decoded image. Uploading a 1px canvas
  // on this same source first leaves an immutable store too small for the WebP.
  const t=new T.TextureLoader().load(`${import.meta.env.BASE_URL}assets/${path}`);
  t.name=path;t.colorSpace=color?T.SRGBColorSpace:T.NoColorSpace;
  t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(repeats,repeats);t.anisotropy=4;
  return t;
}

/** Keep photographic texel density continuous across differently sized wall sections. */
function scaleWallFinish(material:T.MeshStandardMaterial) {
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace("#include <uv_vertex>",`#include <uv_vertex>
      vec4 wallPoint=vec4(position,1.0);
      #ifdef USE_INSTANCING
        wallPoint=instanceMatrix*wallPoint;
      #endif
      wallPoint=modelMatrix*wallPoint;
      vec2 physicalWallUv=(abs(normal.x)>abs(normal.z)?wallPoint.zy:wallPoint.xy)/2.65;
      #ifdef USE_MAP
        vMapUv=physicalWallUv;
      #endif
      #ifdef USE_NORMALMAP
        vNormalMapUv=physicalWallUv;
      #endif
      #ifdef USE_ROUGHNESSMAP
        vRoughnessMapUv=physicalWallUv;
      #endif`);
  };
  material.customProgramCacheKey=()=>"sx-photographic-wall-world-uv";
  return material;
}

export function residenceMaterials(software:boolean) {
  const plaster=texture("testbus/ow/images/q1/painted_plaster_wall-map.webp");
  const grey=texture("testbus/ow/images/q1/grey_plaster_02-map.webp");
  const paving=texture("testbus/ow/images/drive-look/slab-map.webp",3);
  const lawn=texture("saigon/park/lawn-color.webp",24);
  const standard=(color:string,roughness=.76,metalness=0,map:T.Texture|null=null) =>
    new T.MeshStandardMaterial({color,roughness,metalness,map});
  // Independent 512 px material maps: preserve real scale with repeated UVs, not photo backdrops.
  const oak=texture("saigon/residences/natural-oak.webp");
  oak.repeat.set(6.1,2.3);
  const stone=texture("saigon/residences/honed-marble.webp",2.0);
  const limestone=texture("saigon/residences/warm-limestone.webp",1.65);
  const linenMap=texture("saigon/residences/woven-linen.webp",2.6);
  const bronze=standard("#877263",.37,.60);
  const glass=new T.MeshStandardMaterial({color:"#8ea7ad",metalness:.37,roughness:.25});
  const clear=new T.MeshPhysicalMaterial({color:"#a5c7ce",roughness:.26,transparent:true,opacity:.23,metalness:.21,depthWrite:false});
  const road=standard("#696968",.94,0,grey);
  const facade=standard("#e8e3d8",.86,0,plaster);
  const mortar=standard("#b6afa4",.81,0,limestone);
  const porcelain=standard("#d1c3ad",.37,.09,stone);
  const timber=standard("#b5a391",.52,0,oak);
  const door=standard("#8e6b51",.61,0,oak);
  const softWhite=standard("#e1d9cc",.86);
  // Neutral warm-white water-based paint, not the coarse outdoor limestone.
  const chalk=standard("#efdfcd",.84,0,plaster);
  const trim=standard("#eae4d9",.57);
  const balconyPaint=standard("#e2dfd7",.78);
  balconyPaint.emissive.set("#e2dfd7");balconyPaint.emissiveIntensity=.085;
  const loggiaRail=clear.clone();loggiaRail.opacity=.19;loggiaRail.roughness=.27;loggiaRail.metalness=0;
  const privacyGlass=clear.clone();
  privacyGlass.color.set("#d9e0de");privacyGlass.roughness=.62;
  privacyGlass.opacity=.30;privacyGlass.metalness=0;
  // Local reflection card: soft rectangular ceiling diffuser + three wall strips.
  // Tiny studio probe, shared in both elevators, not a per-frame mirror render.
  const probeW=128,probeH=64,probe=new Float32Array(probeW*probeH*4);
  for(let y=0;y<probeH;y++)for(let x=0;x<probeW;x++){
    const v=y/probeH,u=x/probeW;
    const panels=[.12,.40,.66,.88].reduce((a,k)=>a+Math.exp(-(((u-k)/.048)**2)),0);
    const ceiling=1-T.MathUtils.smoothstep(v,.09,.33);
    const strip=panels*2.28*T.MathUtils.smoothstep(v,.18,.28)*(1-T.MathUtils.smoothstep(v,.67,.82));
    const q=(y*probeW+x)*4, base=.19+ceiling*2.2+strip;
    probe[q]=base;probe[q+1]=base*.94;probe[q+2]=base*.85;probe[q+3]=1;
  }
  const liftProbe=new T.DataTexture(probe,probeW,probeH,T.RGBAFormat,T.FloatType);
  liftProbe.name="song-xanh-cab-studio-reflection";
  liftProbe.mapping=T.EquirectangularReflectionMapping;
  liftProbe.magFilter=liftProbe.minFilter=T.LinearFilter;liftProbe.needsUpdate=true;
  // Hairline grain stays at material scale (vertical brushed stainless), not large noise.
  const grain=new Uint8Array(64*64*4);
  for(let i=0;i<64*64;i++){
    const x=i%64,y=Math.floor(i/64), val=166+Math.sin(x*4.53)*19+Math.sin(x*2.77+y*.16)*8;
    grain.set([val,val,val,255],i*4);
  }
  const brushed=new T.DataTexture(grain,64,64);brushed.wrapS=brushed.wrapT=T.RepeatWrapping;
  brushed.repeat.set(5,1);brushed.magFilter=brushed.minFilter=T.LinearFilter;brushed.needsUpdate=true;
  const steel=(color:string,roughness:number,envMapIntensity:number)=>new T.MeshPhysicalMaterial({
    color,roughness,metalness:.76,envMap:liftProbe,envMapIntensity,roughnessMap:brushed,
    anisotropy:software?0:.31,clearcoat:.21,clearcoatRoughness:.24,
  });
  const elevatorMetal=steel("#c7b7a0",.62,.75);
  const elevatorTrim=steel("#d9c5a7",.37,.64);
  const cabinWood=standard("#8a634b",.59,0,oak);
  const cabinGlass=new T.MeshPhysicalMaterial({color:"#8b9397",roughness:.14,metalness:.88,clearcoat:.38,envMap:liftProbe,envMapIntensity:.64});
  const cabinLed=new T.MeshStandardMaterial({color:"#f9efde",emissive:"#ffdeb8",emissiveIntensity:.66,roughness:.36});
  const cabinPhone=standard("#303938",.47, .27);
  const photo=(file:string,u=1,v=u,isColor=true)=>{
    const t=texture(`saigon/residences/lobby/${file}.webp`,1,isColor);
    t.repeat.set(u,v);t.anisotropy=software?2:8;
    return t;
  };
  // Reuse the licensed architectural paint scans already shipped for the city. The old
  // skim-coat image contains panel scoring; stretching that across apartment walls made
  // the score lines appear as arbitrary vertical construction joints.
  const wallScan=plaster;
  const wallNormal=texture("testbus/ow/images/q1/painted_plaster_wall-normal.webp",1,false);
  const wallRough=texture("testbus/ow/images/q1/painted_plaster_wall-rough.webp",1,false);
  const photoWall=(color:string,grain:number)=>{
    const m=standard(color,.84,0,wallScan);
    if(!software){m.normalMap=wallNormal;m.normalScale.setScalar(grain);m.roughnessMap=wallRough;}
    return scaleWallFinish(m);
  };
  chalk.map=wallScan;
  if(!software){chalk.normalMap=wallNormal;chalk.normalScale.setScalar(.18);chalk.roughnessMap=wallRough;}
  scaleWallFinish(chalk);
  const cabWallMap=photo("elevator-satin");
  cabWallMap.flipY=false; // source glTF UV orientation
  const cabWall=standard("#e8e3da",.55,.06,cabWallMap);
  cabWall.envMapIntensity=.55;
  const scannedWalls=photo("plaster-scan",2.05,1.36);
  const lobbyIvory=photoWall("#e8ddce",.22);
  // Preserve the originally approved warm landing frontage, independent of the general lobby.
  const lobbyLiftFacade=standard("#e0cdb7",.61,0,scannedWalls);
  lobbyLiftFacade.emissive.set("#e4cfb9");lobbyLiftFacade.emissiveIntensity=.030;
  const suiteMap=(name:string,u:number,v=u,normal=false)=>{
    const map=texture(`saigon/residences/suites/${name}.webp`,1,!normal);
    map.repeat.set(u,v);map.anisotropy=software?2:8;
    return map;
  };
  const suitePlaster=photoWall("#f7eee2",.16);
  const suiteCeiling=standard("#fffcf6",.89);
  suiteCeiling.emissive.set("#f9f0e2");suiteCeiling.emissiveIntensity=.19;
  const suiteAccent=photoWall("#dfcbb3",.19);
  const cabinetSage=standard("#9f9e8b",.47,0,scannedWalls);
  const cabinetTop=standard("#e6dfd2",.44,0,scannedWalls);
  const suiteFloor=standard("#cfc5b8",.69,0,suiteMap("porcelain",1));
  suiteFloor.envMapIntensity=.58;
  const bedroomFloor=standard("#c5a789",.59,0,suiteMap("white-oak",4.8,2.3));
  const suiteOak=standard("#cdb19a",.52,0,suiteMap("white-oak",1.4,1.18));
  const suiteFabric=standard("#d1c5b3",.94,0,suiteMap("herringbone",2.6,2.6));
  const suiteRug=standard("#d8cabc",.98,0,suiteMap("herringbone",5.6,6.2));
  const contacts=suiteFloorContacts();
  finishSuiteCommonFloor(suiteFloor,contacts,true);
  finishSuiteCommonFloor(suiteRug,contacts,false);
  suiteFloor.addEventListener("dispose",()=>contacts.dispose());
  if(!software){
    suiteFloor.normalMap=suiteMap("porcelain-normal",1,1,true);suiteFloor.normalScale.setScalar(.72);
    suiteFloor.roughnessMap=suiteMap("porcelain-rough",1,1,true);
    bedroomFloor.normalMap=suiteMap("white-oak-normal",4.8,2.3,true);bedroomFloor.normalScale.setScalar(.12);
    suiteFabric.normalMap=suiteMap("herringbone-normal",2.6,2.6,true);suiteFabric.normalScale.setScalar(.16);
    suiteRug.normalMap=suiteMap("herringbone-normal",5.6,6.2,true);suiteRug.normalScale.setScalar(.16);
  }
  const worktop=standard("#eee4d7",.34,.025,stone);
  const backsplash=standard("#e4dbcc",.54,.01,limestone);
  const lobbyCeiling=standard("#f9f2e4",.88,0,scannedWalls);
  lobbyCeiling.emissive.set("#f0e5d6");lobbyCeiling.emissiveIntensity=.13;
  const polished=(color:string,roughness:number,map:T.Texture)=>new T.MeshPhysicalMaterial({
    color,roughness,map,clearcoat:.45,clearcoatRoughness:.19,envMapIntensity:.32,ior:1.52,
  });
  const lobbyGray=polished("#bcb5ad",.27,photo("polished-marble",6.2,4.5));
  const lobbyWalk=polished("#eadcc5",.22,photo("polished-marble",1.45,3.6));
  const lobbyDarkMarble=polished("#b2a8a0",.24,photo("cartago-stone",1.18,1.33));
  if(!software){
    lobbyGray.normalMap=photo("polished-normal",6.2,4.5,false);
    lobbyGray.normalScale.set(.13,.13);
    lobbyWalk.normalMap=photo("polished-normal",1.45,3.6,false);
    lobbyWalk.normalScale.set(.09,.09);
    lobbyDarkMarble.normalMap=photo("cartago-normal",1.18,1.33,false);
    lobbyDarkMarble.normalScale.set(.35,.35);
  }
  // Same scanned stone as the lobby, at its physical scale, with a matte cabin finish.
  const cabFloorMap=lobbyGray.map!.clone();
  cabFloorMap.flipY=false; // source glTF UV orientation
  cabFloorMap.repeat.set(.76,.87);
  const cabFloor=standard("#c8c1b4",.63,0,cabFloorMap);
  if(lobbyGray.normalMap){
    cabFloor.normalMap=lobbyGray.normalMap.clone();
    cabFloor.normalMap.flipY=false;
    cabFloor.normalMap.repeat.copy(cabFloorMap.repeat);
    cabFloor.normalScale.setScalar(.10);
  }
  const lobbyLattice=new T.MeshPhysicalMaterial({color:"#e3c79b",map:photo("woven-metal",2.2,2.2),roughness:.33,metalness:.39,anisotropy:.18,clearcoat:.25,envMapIntensity:.77});
  const lobbyWalnut=standard("#e4c2a2",.55,0,photo("walnut-veneer",1.35,1.06));
  const duskOak=standard("#9a795f",.48,0,oak);
  const greyLinen=standard("#9e9285",.88,0,linenMap);
  const enamel=standard("#edf0ea",.22,.05);
  const leather=standard("#74624c",.80);
  const glassDark=standard("#292b2d",.28,.44);
  const warmPelmet=standard("#d5bea0",.56,.14);
  const dark=standard("#333c43",.6,.17);
  const linen=standard("#c7b9a6",.88,0,linenMap);
  const green=standard("#4a5a3c",.93);
  const turf=standard("#8c9c70",.97,0,lawn);
  const rugMap=linenMap.clone();rugMap.needsUpdate=true;rugMap.repeat.set(7.2,6.8);
  const rug=standard("#a78e72",.92,0,rugMap);
  const tile=standard("#c2b8a5",.84,0,paving);
  const pool=new T.MeshPhysicalMaterial({color:"#479eac",metalness:.45,roughness:.19,clearcoat:.75,clearcoatRoughness:.16,envMapIntensity:software?.35:.65});
  const standardShelf=[["#897365","#d3c2a8","#788766"],["#a9b8b2","#b48c69","#becad0"]].map(row=>row.map(c=>standard(c,.84)));
  const glow=new T.MeshStandardMaterial({color:"#fff1d4",emissive:"#ffdeb4",emissiveIntensity:.7,roughness:.6});
  // Preserve a readable sign on a cold join; swap to the original artwork as its
  // own texture, so the GPU does not reuse a placeholder allocation for this wide strip.
  const gs36Fallback=residenceSign("GS36",1,1,"#f8fbfc","#174481");
  const gs36Sign=gs36Fallback.mesh.material as T.MeshBasicMaterial;
  gs36Fallback.mesh.geometry.dispose();
  gs36Sign.toneMapped=false;
  new T.TextureLoader().load(`${import.meta.env.BASE_URL}assets/testbus/ow/images/signs/gs36.webp`,loaded=>{
    loaded.colorSpace=T.SRGBColorSpace;
    loaded.anisotropy=8;
    gs36Sign.map?.dispose();gs36Sign.map=loaded;gs36Sign.needsUpdate=true;
  });
  return { facade,mortar,glass,clear,bronze,porcelain,timber,door,softWhite,trim,balconyPaint,privacyGlass,loggiaRail,elevatorMetal,elevatorTrim,cabinWood,cabinGlass,cabinLed,cabinPhone,cabWall,cabFloor,lobbyIvory,lobbyLiftFacade,lobbyCeiling,lobbyGray,lobbyWalk,lobbyDarkMarble,lobbyLattice,lobbyWalnut,dark,linen,green,turf,tile,pool,glow,road,warmPelmet,rug,chalk,duskOak,greyLinen,enamel,leather,glassDark,standardShelf,gs36Sign,standard,suitePlaster,suiteCeiling,suiteAccent,cabinetSage,cabinetTop,suiteFloor,bedroomFloor,suiteOak,suiteFabric,suiteRug,worktop,backsplash };
}
type M = ReturnType<typeof residenceMaterials>;
const cube = new T.BoxGeometry(1,1,1);
function block(parent:T.Object3D,m:T.Material,x:number,y:number,z:number,sx:number,sy:number,sz:number) {
  const b=new T.Mesh(cube,m);b.position.set(x,y,z);b.scale.set(sx,sy,sz);parent.add(b);return b;
}
class Batch {
  private bins=new Map<T.Material,number[][]>();
  put(m:T.Material,x:number,y:number,z:number,sx:number,sy:number,sz:number) {
    const found=this.bins.get(m)??[];found.push([x,y,z,sx,sy,sz]);this.bins.set(m,found);
  }
  flush(target:T.Object3D, cast:boolean, prefix:string) {
    const d=new T.Object3D();
    for(const [m,parts] of this.bins) {
      const mesh=new T.InstancedMesh(cube,m,parts.length);mesh.name=prefix;
      parts.forEach(([x,y,z,a,b,c],i)=>{d.position.set(x,y,z);d.scale.set(a,b,c);d.updateMatrix();mesh.setMatrixAt(i,d.matrix);});
      mesh.instanceMatrix.needsUpdate=true;
      mesh.receiveShadow=cast;mesh.castShadow=cast&&m.colorWrite&&m!==undefined;
      target.add(mesh);
    }
  }
}

function deckOutsideShaft(b:Batch,m:T.Material,x:number,y:number,z:number,w:number,h:number,d:number){
  for (const r of residenceDeckOutsideShaft(x,z,w,d))
    b.put(m,(r.x0+r.x1)/2,y,(r.z0+r.z1)/2,r.x1-r.x0,h,r.z1-r.z0);
}

interface Label {
  mesh:T.Mesh;
  set(text:string):void;
}
export function residenceSign(text:string,w:number,h:number,color="#eacb9b",bg="#252425"):Label {
  const c=document.createElement("canvas");c.width=512;c.height=128;
  const p=c.getContext("2d")!;
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
  const mat=new T.MeshBasicMaterial({map:tex});
  const mesh=new T.Mesh(new T.PlaneGeometry(w,h),mat);
  function set(value:string){p.fillStyle=bg;p.fillRect(0,0,512,128);p.font="600 66px sans-serif";p.textAlign="center";p.textBaseline="middle";
    p.fillStyle=color;p.fillText(value,256,65,474);tex.needsUpdate=true;}
  set(text);return{mesh,set};
}
function label(parent:T.Object3D,text:string,w:number,h:number,x:number,y:number,z:number,yaw=0) {
  const a=residenceSign(text,w,h);a.mesh.position.set(x,y,z);a.mesh.rotation.y=yaw;parent.add(a.mesh);return a;
}

function makeLeaf(parent:T.Object3D,m:M,x:number,y:number,z:number,side:number) {
  const g=new T.Group();g.position.set(x,y,z);
  block(g,m.elevatorMetal,side*.67,1.32,0,1.326,2.64,.073);
  for(const face of [-1,1]){
    block(g,m.elevatorTrim,side*.16,1.32,face*.05,.065,2.56,.015);
    block(g,m.elevatorMetal,side*.91,1.30,face*.044,.61,2.42,.011);
  }
  block(g,m.dark,side*.08,1.32,.039,.020,2.53,.015);
  parent.add(g);return g;
}

function lobby(b:Batch,m:M) {
  b.put(m.lobbyGray,0,.073,8.89,23.7,.16,17.4);
  b.put(m.softWhite,0,6.70,8.85,23.8,.13,17.6);
  b.put(m.lobbyCeiling,0,6.47,8.68,17.2,.15,15.24);
  for(const side of [-1,1]){
    b.put(m.lobbyWalnut,side*8.79,6.39,8.66,.72,.19,14.98);
    b.put(m.cabinLed,side*8.37,6.372,8.63,.026,.034,14.70);
    b.put(m.lobbyIvory,side*11.73,3.43,5.8,.23,6.58,11.58);
    b.put(m.lobbyLiftFacade,side*6.75,3.43,-.05,10.37,6.58,.23);
    b.put(m.lobbyDarkMarble,side*2.92,3.39,.087,1.14,6.47,.094);
    for(const x of [3.56,6.65,10.72])
      b.put(m.elevatorTrim,side*x,3.44,.089,.035,6.36,.10);
    for(const z of [5.4,8.6,11.8,15.0])b.put(m.cabinLed,side*4.4,6.371,z,.126,.035,.124);
    b.put(m.mortar,side*4.64,3.51,17.45,3.41,6.67,.29);
    b.put(m.lobbyIvory,side*6.31,3.43,14.53,.19,6.56,5.70);
    b.put(m.porcelain,side*9.05,3.48,11.68,5.63,6.57,.20);
    b.put(m.elevatorTrim,side*2.75,1.45,17.46,.16,2.61,.18);
  }
  b.put(m.lobbyIvory,0,4.66,17.46,5.7,3.28,.24);
  b.put(m.lobbyDarkMarble,0,4.62,.116,2.72,3.41,.23);
  b.put(m.lobbyWalnut,0,4.61,.263,1.97,3.18,.083);
  b.put(m.cabinLed,0,5.86,.311,1.74,.024,.023);
  b.put(m.cabinLed,0,3.16,.311,1.74,.024,.023);
}

function residentialCorridor(b:Batch,m:M) {
  // Two wings and a wrap-around circulation core, not a lineup of dummy doors.
  deckOutsideShaft(b,m.porcelain,0,-.067,0,22.36,.134,9.58);
  deckOutsideShaft(b,m.softWhite,0,2.74,0,22.38,.14,9.6);
  b.put(m.chalk,-11.12,1.34,0,.19,2.68,9.5);
  b.put(m.chalk,11.12,1.34,0,.19,2.68,9.50);
  for(const direction of [-1,1]){
    const z=direction*4.78;
    b.put(m.chalk,0,1.34,z,15.38,2.68,.17);
    for(const sign of [-1,1]){
      const x=sign*10.16;
      b.put(m.chalk,x,1.34,z,1.94,2.68,.17);
      b.put(m.duskOak,x,1.02,z-direction*.125,1.77,2.03,.09);
      b.put(m.chalk,sign*8.44,2.56,z,1.71,.26,.17);
      b.put(m.dark,sign*5.98,1.07,z-direction*.112,.032,2.16,.017);
    }
    b.put(m.dark,0,.008,z-direction*.62,20.4,.010,.052);
    b.put(m.warmPelmet,0,2.665,direction*2.92,20.10,.045,.16);
    b.put(m.glow,0,2.633,direction*2.92,19.97,.026,.029);
  }
  for(const side of [-1,1]){
    b.put(m.porcelain,side*1.68,1.33,-1.72,.23,2.68,3.42);
    b.put(m.bronze,side*1.53,1.31,.10,.22,2.63,.27);
  }
  b.put(m.dark,0,1.34,-3.52,3.1,2.68,.21);
  for(const x of [-8.7,-5.6,5.6,8.7]){
    b.put(m.warmPelmet,x,2.58,0,.22,.16,.13);
    b.put(m.glow,x,2.49,0,.091,.040,.059);
  }
}

const rounded=new RoundedBoxGeometry(1,1,1,2,.13);
function cushion(parent:T.Object3D,m:T.Material,x:number,y:number,z:number,w:number,h:number,d:number,yaw=0){
  const o=new T.Mesh(rounded,m);o.position.set(x,y,z);o.scale.set(w,h,d);o.rotation.y=yaw;parent.add(o);return o;
}

function curtains(g:T.Object3D,m:M,x0:number,x1:number,sheer=false){
  const pts:number[]=[],uv:number[]=[],indices:number[]=[];
  const n=38,rows=12;
  for(let j=0;j<=rows;j++)for(let i=0;i<=n;i++){
    const u=i/n,v=j/rows,x=x0+(x1-x0)*u;
    const fold=Math.cos(i*(sheer?.88:.66))*((sheer?.031:.095)+.012*Math.sin(v*3));
    pts.push(x,.039+2.533*v,(sheer?15.34:15.22)+fold+.017*Math.sin(v*3.4+u*4));
    uv.push(u,v);
  }
  for(let j=0;j<rows;j++)for(let i=0;i<n;i++){ const ix=j*(n+1)+i;indices.push(ix,ix+1,ix+n+2,ix,ix+n+2,ix+n+1);}
  const geo=new T.BufferGeometry();geo.setAttribute("position",new T.Float32BufferAttribute(pts,3));
  geo.setAttribute("uv",new T.Float32BufferAttribute(uv,2));geo.setIndex(indices);geo.computeVertexNormals();
  const textile=(sheer?m.linen:m.suiteFabric).clone();textile.side=T.DoubleSide;
  textile.color.set(sheer?"#f9f1e5":"#c2b5a5");
  if(sheer){textile.transparent=true;textile.opacity=.43;textile.depthWrite=false;textile.normalMap=null;}
  const obj=new T.Mesh(geo,textile);obj.name=sheer?"residence-suite-sheer-voile":"residence-suite-folded-drapery";
  g.add(obj);
}

function clusteredChairs(parent:T.Object3D,m:M){
  for(const {x,z} of SUITE_LAYOUT.chairs){
    const o=new T.Group();o.position.set(x,0,z);
    o.rotation.y=z<SUITE_LAYOUT.dining.z?0:Math.PI;parent.add(o);
    cushion(o,m.suiteFabric,0,.44,0,.44,.078,.465);
    cushion(o,m.suiteOak,0,.70,-.208,.448,.25,.059);
    for(const xx of [-.178,.178])for(const zz of [-.171,.171]) {
      const leg=block(o,m.duskOak,xx,.233,zz,.035,.416,.035);
      leg.rotation.x=zz*.15;leg.rotation.z=xx*.19;
    }
  }
}

function suiteArchitecture(b:Batch,m:M) {
  b.put(m.suiteFloor,10.45,-.071,10.17,9.65,.142,10.68);
  b.put(m.bedroomFloor,7.91,-.018,13.889,4.41,.041,3.39);
  b.put(m.suiteCeiling,10.45,2.71,10.38,9.75,.13,11.10);
  b.put(m.suiteCeiling,10.44,2.584,5.78,9.40,.13,1.73); // kitchen/entry dropped service soffit
  b.put(m.trim,10.44,2.511,6.657,9.36,.016,.035);
  b.put(m.suiteAccent,5.62,1.34,10.18,.18,2.68,10.64);
  // Satin-painted TV wall with bookmatched stone and asymmetric vertical walnut.
  b.put(m.backsplash,15.146,1.38,9.91,.032,2.48,3.81);
  b.put(m.suitePlaster,15.27,1.34,10.18,.18,2.68,10.64);
  b.put(m.suitePlaster,6.64,1.34,4.815,2.17,2.68,.16);
  b.put(m.suitePlaster,12.27,1.34,4.815,6.14,2.68,.16);
  b.put(m.suitePlaster,8.45,2.53,4.815,1.60,.31,.15);

  // Thin satin skirting silhouettes follow solid walls; keep all thresholds clear.
  for(const x of [5.723,15.168]) b.put(m.trim,x,.041,10.17,.026,.080,10.54);
  for(const [x,w] of [[6.62,2.11],[12.27,6.04]]) b.put(m.trim,x,.041,4.906,w,.080,.026);
  b.put(m.trim,7.12,.041,12.096,2.92,.080,.026);
  b.put(m.trim,10.095,.041,13.80,.022,.080,3.16);

  // Bedroom wall and opening.
  b.put(m.suitePlaster,7.12,1.34,12.19,2.94,2.68,.16);
  b.put(m.suitePlaster,9.95,1.34,12.19,.68,2.68,.16);
  b.put(m.suitePlaster,9.10,2.52,12.20,1.12,.32,.17);
  b.put(m.duskOak,8.53,1.15,12.19,.086,2.30,.208);
  b.put(m.duskOak,9.65,1.15,12.19,.086,2.30,.208);
  b.put(m.duskOak,9.09,2.28,12.19,1.20,.085,.208);
  b.put(m.suitePlaster,10.19,1.34,13.83,.154,2.68,3.29);
  // Bathroom walls with a proper opening off the kitchen; different floor material and threshold.
  b.put(m.porcelain,13.89,.004,6.48,2.63,.027,3.29);
  b.put(m.suitePlaster,13.88,1.34,8.16,2.63,2.68,.155);
  b.put(m.suitePlaster,12.57,1.34,5.65,.175,2.68,1.64);
  b.put(m.suitePlaster,12.57,1.34,7.86,.175,2.68,.54);
  b.put(m.suitePlaster,12.57,2.55,7.02,.17,.27,1.08);
  b.put(m.porcelain,15.17,1.34,6.47,.075,2.67,3.37);
  b.put(m.backsplash,13.91,1.32,8.073,2.52,2.60,.025);
  for(const z of [6.487,7.577]) b.put(m.trim,12.57,1.19,z,.212,2.38,.044);
  b.put(m.trim,12.57,2.369,7.032,.21,.064,1.13);
  b.put(m.elevatorTrim,12.57,.016,7.033,.19,.006,1.077);

  // Non-slip porcelain, unbroken inner tread, drain channel and a separate steel-and-glass guard.
  b.put(m.mortar,10.45,-.045,16.34,8.91,.124,1.84);
  for(let i=0;i<18;i++) b.put(m.dark,6.15+i*.501,.0175,16.324,.009,.003,1.642);
  for(const z of [15.832,16.33,16.827]) b.put(m.dark,10.45,.0175,z,8.60,.003,.008);
  b.put(m.dark,10.42,.022,16.975,8.48,.009,.053);
  for(let i=0;i<85;i++) b.put(m.bronze,6.245+i*.099,.028,16.979,.028,.009,.047);
  const railing=m.loggiaRail;
  const posts=[6.075,7.52,9.0,10.46,11.93,13.39,14.86];
  for(const x of posts) {
    b.put(m.dark,x,.565,17.10,.039,1.10,.049);
    b.put(m.bronze,x,.044,17.10,.075,.046,.087);
  }
  for(let i=1;i<posts.length;i++) b.put(railing,(posts[i-1]+posts[i])/2,.536,17.106,posts[i]-posts[i-1]-.065,.992,.024);
  b.put(m.dark,10.46,1.115,17.105,8.84,.058,.072);
  // Keep the privacy returns and their footprint without boxing in the outlook.
  for(const xx of [5.99,14.96]) {
    b.put(m.balconyPaint,xx,1.32,15.80,.15,2.64,.70);
    b.put(m.balconyPaint,xx,.52,16.69,.14,1.04,1.08);
    b.put(m.privacyGlass,xx,1.47,16.64,.035,.82,1.0);
    b.put(m.dark,xx,1.89,16.64,.042,.032,1.01);
    b.put(m.dark,xx,1.47,17.145,.042,.854,.037);
  }
  b.put(m.suitePlaster,10.46,2.55,15.49,9.67,.33,.185);
  b.put(m.clear,7.995,1.21,15.49,4.52,2.37,.029);
  b.put(m.clear,10.88,1.21,15.49,1.28,2.37,.029);
  b.put(m.clear,14.19,1.21,15.49,1.92,2.37,.029);
  for(const xx of [5.73,8.02,10.23,LOGGIA_DOOR.left,LOGGIA_DOOR.right,15.17]) b.put(m.dark,xx,1.22,15.50,.041,2.43,.083);
  b.put(m.dark,13.34,.039,15.51,3.73,.06,.16);
  b.put(m.dark,13.34,2.411,15.51,3.73,.062,.15);
  for(const z of [15.457,15.523]) b.put(m.bronze,13.33,.069,z,3.67,.012,.020);
  b.put(m.duskOak,10.45,2.57,15.26,9.41,.094,.20);
  b.put(m.suiteRug,12.44,.013,10.10,3.19,.016,2.84);
  // A built-in tall fridge and pantry flank the entrance; the right run
  // contains the open sink basin, the induction hob and oven. All are inside
  // the original cabinet collision envelopes.
  const left=SUITE_LAYOUT.kitchenLeft,right=SUITE_LAYOUT.kitchenRight;
  const fridge=m.cabinPhone.clone();fridge.color.set("#a3a5a1");fridge.roughness=.31;
  b.put(m.suiteOak,6.58,1.099,5.148,1.72,2.19,.45);
  b.put(fridge,6.14,1.13,5.262,.785,2.065,.548);
  b.put(m.dark,6.14,.716,5.542,.778,.023,.017);
  b.put(m.dark,5.814,1.170,5.552,.026,.48,.032);
  b.put(m.dark,5.814,.540,5.552,.026,.22,.032);
  b.put(m.cabinetTop,7.075,1.098,5.407,.816,2.183,.243);
  b.put(m.dark,6.757,1.11,5.533,.017,.40,.020);
  b.put(m.dark,left.x,.051,5.22,left.w-.055,.095,.51);

  const {x,w:width}=right;
  b.put(m.dark,x,.060,5.19,width-.07,.100,.505);
  b.put(m.cabinetSage,x,.436,5.205,width,.667,.52);
  b.put(m.dark,x,.767,5.459,width-.025,.032,.12);
  const well={x0:9.886,x1:10.328,z0:5.057,z1:5.403};
  const topBox=(x0:number,x1:number,z0:number,z1:number)=>b.put(m.worktop,(x0+x1)/2,.861,(z0+z1)/2,x1-x0,.064,z1-z0);
  topBox(9.615,well.x0,4.890,5.577);topBox(well.x1,12.267,4.890,5.577);
  topBox(well.x0,well.x1,4.890,well.z0);topBox(well.x0,well.x1,well.z1,5.577);
  b.put(m.cabinPhone,10.107,.751,5.230,.453,.042,.352);
  for(const xx of [well.x0,well.x1])b.put(fridge,xx,.812,5.230,.016,.148,.354);
  for(const zz of [well.z0,well.z1])b.put(fridge,10.107,.811,zz,.452,.149,.019);
  b.put(m.bronze,10.09,.780,5.22,.064,.010,.056);

  b.put(m.backsplash,x,1.170,4.910,width+.03,.55,.052);
  for(const y of [1.044,1.242])b.put(m.trim,x,y,4.939,width+.025,.006,.009);
  for(let i=0;i<14;i++)b.put(m.trim,9.69+i*.182,1.16+(i%2?.103:-.093),4.939,.004,.194,.009);
  b.put(m.cabinetTop,x,1.79,5.078,width,.625,.358);
  b.put(m.dark,x,1.475,5.158,width-.04,.022,.233);
  b.put(m.glow,x,1.456,5.122,width*.94,.010,.033);
  b.put(m.suiteOak,x,2.106,5.08,width+.029,.043,.38);
  for(let i=0;i<5;i++){
    const wx=x-width/2+(i+.5)*width/5;
    b.put(m.cabinetSage,wx,.435,5.491,width/5-.014,.615,.037);
    b.put(m.cabinetTop,wx,1.794,5.268,width/5-.014,.572,.031);
    b.put(m.bronze,wx,1.538,5.301,width/5*.54,.016,.019);
  }
  b.put(m.glassDark,11.62,.902,5.226,.667,.021,.406);
  b.put(m.dark,11.62,1.429,5.171,.671,.065,.298); // slim built-in extractor
  b.put(m.bronze,11.62,1.398,5.155,.454,.014,.039);
  b.put(fridge,11.61,.400,5.528,.587,.593,.060);
  b.put(m.glassDark,11.61,.385,5.565,.471,.371,.035);
  b.put(m.dark,11.61,.638,5.589,.462,.026,.053);
  b.put(m.cabinPhone,11.61,.663,5.570,.575,.060,.032);
  b.put(m.glow,11.62,.661,5.594,.085,.013,.018);

  b.put(m.suiteOak,6.04,.443,7.33,.58,.058,1.26);
  b.put(m.suiteOak,5.970,.19,7.33,.43,.32,1.20);
  b.put(m.dark,5.971,.05,7.33,.396,.071,1.15);
  b.put(m.duskOak,15.105,1.41,8.56,.101,2.54,.56);
  for(let i=0;i<9;i++) b.put(m.door,15.035,1.40,8.339+i*.052,.054,2.52,.025);
  // Ceiling over the dining space and the quieter indirect light near the glazing.
  const downlights: [number,number,number][] = [[8.0,2.505,6.1],[11.03,2.505,6.1],[7.26,2.641,9.60],[11.36,2.641,9.60],[14.06,2.641,11.03],[11.26,2.641,13.7],[14.06,2.641,13.7]];
  for(const [x,y,z] of downlights){
    b.put(m.warmPelmet,x,y,z,.105,.023,.105);
    b.put(m.glow,x,y-.013,z,.073,.014,.073);
  }
  b.put(m.warmPelmet,10.42,2.61,14.83,8.83,.085,.16);
  b.put(m.glow,10.42,2.559,14.87,8.53,.035,.033);
}

function suiteFallbacks(parent:T.Group,m:M){
  const sofa=new T.Group(),tables=new T.Group(),dining=new T.Group(),chair=new T.Group(),console=new T.Group(),armchair=new T.Group();
  const {x:sx,z:sz}=SUITE_LAYOUT.sofa,{x:tx,z:tz}=SUITE_LAYOUT.table,{x:dx,z:dz}=SUITE_LAYOUT.dining;
  sofa.name="residence-suite-modular-fabric-sofa";dining.name="residence-suite-oak-dining";
  parent.add(sofa,tables,dining,chair,console,armchair);
  // Modular apartment sofa: brass/steel feet, grounded plinth, boxed cushions
  // with actual gaps, separate back cushions, upholstered arms and a folded throw.
  const shell=m.suiteFabric.clone();shell.color.set("#aaa596");
  const body=m.suiteFabric, piped=m.suiteFabric.clone();piped.color.set("#ebe0ce");
  const clay=body.clone();clay.color.set("#a57864");
  const grey=body.clone();grey.color.set("#78857b");
  cushion(sofa,shell,sx,.234,sz,.925,.211,2.39);
  for(const z of [-.995,.995])for(const x of [-.355,.355]) {
    const foot=new T.Mesh(new T.CylinderGeometry(.038,.027,.14,12),m.dark);
    foot.position.set(sx+x,.071,sz+z);sofa.add(foot);
  }
  cushion(sofa,shell,sx-.375,.575,sz,.185,.545,2.31);
  for(const z of [-.699,0,.699]){
    const back=cushion(sofa,body,sx-.264,.667,sz+z,.245,.443,.694);
    back.rotation.z=.13;
    cushion(sofa,body,sx+.075,.427,sz+z,.731,.183,.687);
    cushion(sofa,piped,sx+.427,.427,sz+z,.023,.160,.656);
  }
  for(const z of [-1.116,1.116]){
    cushion(sofa,body,sx-.003,.526,sz+z,.92,.324,.159);
    cushion(sofa,piped,sx+.015,.693,sz+z,.852,.019,.144);
  }
  for(const [z,mat,yaw] of [[-.69,clay,.26],[.70,grey,-.39]] as const){
    const pillow=cushion(sofa,mat,sx-.100,.66,sz+z,.14,.339,.403,yaw);
    pillow.rotation.z=.25;
  }
  cushion(sofa,m.linen,sx+.23,.547,sz+.944,.31,.072,.418,.13);

  const {x:ax,z:az}=SUITE_LAYOUT.armchair;
  cushion(armchair,m.suiteOak,ax,.272,az,.744,.078,.702,.34);
  cushion(armchair,body,ax,.398,az,.673,.169,.612,.34);
  cushion(armchair,body,ax-.088,.638,az-.246,.63,.48,.20,.34);
  for(const x of [-.257,.257])for(const z of [-.257,.257])block(armchair,m.duskOak,ax+x,.146,az+z,.047,.291,.047);

  const oval=new T.Mesh(new T.CylinderGeometry(1,1,.054,36),m.worktop);
  oval.scale.set(.355,1,.355);oval.position.set(tx,.427,tz);tables.add(oval);
  const stem=new T.Mesh(new T.CylinderGeometry(.162,.201,.386,25),m.suiteOak);
  stem.position.set(tx,.199,tz-.048);tables.add(stem);
  const plate=new T.Mesh(new T.CylinderGeometry(.228,.228,.019,24),m.dark);
  plate.position.set(tx,.018,tz-.048);tables.add(plate);
  const tray=new T.Mesh(new T.CylinderGeometry(.138,.108,.021,22),m.bronze);
  tray.position.set(tx+.040,.465,tz-.204);tables.add(tray);
  for(const [x,z,yaw,tint] of [[tx-.075,tz+.239,.08,"#b79677"],[tx-.075,tz+.239,.16,"#687977"]] as const){
    const label=m.suiteFabric.clone();label.color.set(tint);
    cushion(tables,label,x,.462+(yaw>.1?.021:0),z,.164,.022,.226,yaw);
  }

  // Thin rounded wooden top with an apron and slightly splayed legs instead of exposed oversized boxes.
  cushion(dining,m.suiteOak,dx,.753,dz,1.58,.077,.84);
  cushion(dining,m.duskOak,dx,.702,dz,1.36,.062,.695);
  for(const x of [-.645,.645])for(const z of [-.291,.291]){
    const leg=new T.Mesh(new T.CylinderGeometry(.034,.026,.676,10),m.suiteOak);
    leg.position.set(dx+x,.338,dz+z);leg.rotation.z=-(x*.09);leg.rotation.x=z*.14;dining.add(leg);
  }
  clusteredChairs(chair,m);
  block(console,m.suiteOak,14.925,.255,SUITE_LAYOUT.console.z,.45,.32,2.38);
  block(console,m.worktop,14.925,.436,SUITE_LAYOUT.console.z,.46,.035,2.39);
  block(console,m.dark,14.70,.239,SUITE_LAYOUT.console.z,.020,.240,2.26);
  for(const dz of [-.75,0,.75])block(console,m.suiteOak,14.682,.238,SUITE_LAYOUT.console.z+dz,.033,.229,.727);
  // An unbranded 77-inch OLED remains available in production and offline.
  const tv=new T.Group();tv.name="residence-suite-wall-oled";parent.add(tv);
  const z=SUITE_LAYOUT.console.z;
  const screen=new T.MeshStandardMaterial({color:"#202529",metalness:.28,roughness:.25,envMapIntensity:.34});
  block(tv,m.elevatorMetal,15.082,1.424,z,.044,.988,1.722);
  block(tv,m.dark,15.058,1.424,z,.015,.969,1.702);
  block(tv,screen,15.048,1.424,z,.008,.954,1.689);
  block(tv,m.bronze,15.041,.938,z+.614,.006,.005,.016);
  return {sofa,table:tables,dining,chair,console,armchair,tv};
}
function realisticFurniture(g:T.Object3D,m:M) {
  const faded=m.suiteAccent.clone();faded.color.set("#cbb9a0");
  const flatArt=new T.Mesh(new T.PlaneGeometry(1.14,.71),faded);
  flatArt.rotation.y=Math.PI/2;flatArt.position.set(5.735,1.508,10.112);g.add(flatArt);
  const art=m.worktop.clone();art.color.set("#878675");
  for(const [z,y,w,h] of [[9.86,1.42,.25,.32],[10.18,1.52,.22,.48],[10.47,1.51,.18,.54]]){
    const disc=new T.Mesh(new T.CircleGeometry(.5,24),art);disc.scale.set(w,h,1);
    disc.rotation.y=Math.PI/2;disc.position.set(5.742,y,z);g.add(disc);
  }
  for(const z of [9.531,10.692])block(g,m.duskOak,5.727,1.509,z,.051,.76,.041);
  for(const y of [1.127,1.891])block(g,m.duskOak,5.727,y,10.112,.051,.037,1.18);
  const tapCurve=new T.CatmullRomCurve3([new T.Vector3(10.08,.886,5.014),
    new T.Vector3(10.08,1.092,5.014),new T.Vector3(10.08,1.172,5.096),
    new T.Vector3(10.08,1.164,5.181),new T.Vector3(10.08,1.118,5.231)]);
  g.add(new T.Mesh(new T.TubeGeometry(tapCurve,22,.018,8,false),m.elevatorTrim));
  // Thin etched rings and controls are molded into the black induction glass.
  const ringMat=m.cabinPhone.clone();ringMat.color.set("#a1a3a0");ringMat.roughness=.53;
  for(const [x,z,r] of [[11.45,5.167,.091],[11.79,5.248,.112],[11.51,5.342,.046]]){
    const ring=new T.Mesh(new T.RingGeometry(r,r+.0024,32).rotateX(-Math.PI/2),ringMat);
    ring.position.set(x,.914,z);g.add(ring);
  }
  for(let k=0;k<6;k++)block(g,ringMat,11.52+k*.049,.914,5.396,.019,.001,.005);
  const board=cushion(g,m.suiteOak,10.648,.908,5.30,.294,.019,.208,-.11);
  board.name="residence-suite-cutting-board";
  const crock=new T.Mesh(new T.CylinderGeometry(.054,.049,.121,15,1,true),m.enamel);
  crock.position.set(10.66,.965,4.995);g.add(crock);
  for(let i=0;i<3;i++){
    const spoon=new T.Mesh(new T.CylinderGeometry(.008,.010,.16,7),m.duskOak);
    spoon.position.set(10.638+i*.020,1.066,4.989);spoon.rotation.z=(i-1)*.17;g.add(spoon);
  }
  const kettleProfile=[[.043,0],[.069,.008],[.079,.056],[.069,.125],[.045,.150]].map(([x,y])=>new T.Vector2(x,y));
  const kettle=new T.Mesh(new T.LatheGeometry(kettleProfile,18),m.enamel);
  kettle.position.set(12.051,.897,5.324);g.add(kettle);
  const handle=new T.Mesh(new T.TorusGeometry(.050,.008,7,20,Math.PI*1.5),m.dark);
  handle.position.set(12.105,.978,5.323);handle.rotation.z=-.73;g.add(handle);

  // Everyday use: four place settings, ceramic, hand towel and an entry intercom.
  for(const [x,z] of [[9.45,6.94],[10.22,6.94],[9.45,7.32],[10.22,7.32]]){
    const plate=new T.Mesh(new T.CylinderGeometry(.102,.091,.016,22),m.enamel);
    plate.position.set(x,.806,z);g.add(plate);
    cushion(g,m.linen,x,.796,z,.231,.007,.223);
    const glass=new T.Mesh(new T.CylinderGeometry(.031,.022,.078,12,1,true),m.clear);
    glass.position.set(x+.155,.843,z+.026);g.add(glass);
  }
  cushion(g,m.linen,11.78,.747,5.628,.164,.031,.089);
  block(g,m.enamel,7.39,1.382,4.914,.126,.222,.034);
  block(g,m.dark,7.389,1.417,4.934,.091,.098,.007);
  for(let i=0;i<4;i++)block(g,m.dark,7.349+i*.023,1.311,4.936,.010,.009,.005);
  const pendantRod=new T.Mesh(new T.CylinderGeometry(.009,.013,.51,8),m.dark);
  pendantRod.position.set(9.87,2.42,7.15);g.add(pendantRod);
  const pendantCover=new T.Mesh(new T.CylinderGeometry(.09,.30,.154,24,1,true),m.warmPelmet);
  pendantCover.position.set(9.87,2.108,7.15);g.add(pendantCover);
  const pendantLight=new T.Mesh(new T.CircleGeometry(.266,24).rotateX(Math.PI/2),m.cabinLed);
  pendantLight.position.set(9.87,2.035,7.15);g.add(pendantLight);
  const vase=new T.Mesh(new T.LatheGeometry([new T.Vector2(.026,0),new T.Vector2(.076,.013),new T.Vector2(.071,.108),new T.Vector2(.031,.170),new T.Vector2(.041,.191),new T.Vector2(.034,.195)],18),m.enamel);
  vase.position.set(9.84,.799,7.13);g.add(vase);
  const stems=[[-.033,.417,-.038],[.021,.391,.057],[.052,.334,-.037]] as const;
  for(const [dx,tip,dz] of stems){
    const curve=new T.LineCurve3(new T.Vector3(9.84,.970,7.13),new T.Vector3(9.84+dx,.799+tip,7.13+dz));
    g.add(new T.Mesh(new T.TubeGeometry(curve,3,.004,5,false),m.green));
    const bract=new T.Mesh(new T.SphereGeometry(.021,8,5),m.suiteFabric);
    bract.scale.set(.7,.76,1.32);bract.position.set(9.84+dx,.805+tip,7.13+dz);g.add(bract);
  }
  // Real occupied room proportions: framed bed, mattress, rolled duvet and two pillow cases.
  cushion(g,m.duskOak,7.26,.21,14.15,2.28,.29,2.13);
  cushion(g,m.greyLinen,7.25,.78,15.12,2.31,.93,.158);
  cushion(g,m.enamel,7.25,.43,14.12,2.14,.25,1.96);
  cushion(g,m.linen,7.25,.588,13.83,2.18,.18,1.45);
  cushion(g,m.greyLinen,7.25,.69,13.26,2.20,.06,.39);
  for(const x of [6.75,7.74]) cushion(g,m.softWhite,x,.69,14.68,.83,.135,.48);
  cushion(g,m.duskOak,8.87,.32,14.82,.66,.46,.54);
  const stem=new T.Mesh(new T.CylinderGeometry(.02,.027,.99,12),m.bronze);stem.position.set(UNIT_LAMP.x,.55,UNIT_LAMP.z);g.add(stem);
  const base=new T.Mesh(new T.CylinderGeometry(.205,.21,.038,20),m.bronze);base.position.set(UNIT_LAMP.x,.035,UNIT_LAMP.z);g.add(base);
  // Keep a small timber perch and a planter away from the door passage.
  const {bistro}=LOGGIA_FURNITURE;
  const bx=(bistro.x0+bistro.x1)/2, bz=(bistro.z0+bistro.z1)/2;
  const top=new T.Mesh(new T.CylinderGeometry(.39,.39,.048,24),m.duskOak);
  top.position.set(bx,.66,bz);g.add(top);
  const foot=new T.Mesh(new T.CylinderGeometry(.055,.18,.63,16),m.dark);
  foot.position.set(bx,.329,bz);g.add(foot);
  for(const x of [bx-.381,bx+.381]) {
    cushion(g,m.duskOak,x,.37,bz+.26,.23,.054,.30);
    for(const dx of [-.078,.078])for(const dz of [-.095,.095]) block(g,m.dark,x+dx,.202,bz+.26+dz,.025,.36,.025);
  }
  for(const cut of [[6.03,6.97],[9.46,10.1],[13.95,14.94]]) curtains(g,m,cut[0],cut[1]);
  // Visible inner voile on fixed glass only; never cover the moving balcony door.
  for(const cut of [[6.14,7.44],[13.58,14.88]]) curtains(g,m,cut[0],cut[1],true);
}

type FurnitureBatch = { geometry:T.BufferGeometry; material:T.Material };
const sharedSuiteFurniture = new WeakMap<M,FurnitureBatch[]>();
const sharedSuiteFallbacks = new WeakMap<M,ResidenceLivingFallback>();
function furnitureBatches(m:M) {
  const reusable=sharedSuiteFurniture.get(m);
  if(reusable) return reusable;
  const staging=new T.Group();realisticFurniture(staging,m);
  const {armchair,console,sofa,table,tv}=suiteFallbacks(staging,m);
  const fallback={armchair,console,sofa,table,tv};
  for(const piece of Object.values(fallback))piece.removeFromParent();
  sharedSuiteFallbacks.set(m,fallback);
  staging.updateMatrixWorld(true);
  const categories=new Map<T.Material,T.BufferGeometry[]>();
  staging.traverse((object)=>{
    if(!(object instanceof T.Mesh)||Array.isArray(object.material)) return;
    const source=object.geometry as T.BufferGeometry;
    const geom=source.index?source.toNonIndexed():source.clone();
    geom.applyMatrix4(object.matrixWorld);
    geom.clearGroups();
    const list=categories.get(object.material)??[];list.push(geom);categories.set(object.material,list);
  });
  const result:FurnitureBatch[]=[];
  for(const [material,sections] of categories) {
    const geometry=mergeGeometries(sections);
    if(geometry) result.push({geometry,material});
    for(const g of sections) g.dispose();
  }
  sharedSuiteFurniture.set(m,result);
  return result;
}

function mountSuite(floor:T.Object3D,m:M,u:ResidenceUnit, labelId:string, sharedLamp:T.PointLight, plant:PlaceResidencePlant,populate:PopulateResidenceSuite,fixtures?:ResidenceFixtureAssets):SuiteView {
  const group=new T.Group();group.name=`residence-unit-${labelId}`;group.scale.set(u.side,1,u.bank);floor.add(group);
  const indoorPlant=SUITE_LAYOUT.plant;
  plant(group,"potted_01",indoorPlant.x,0,indoorPlant.z,1.24,.58,-.52);
  const pot=LOGGIA_FURNITURE.plant;
  plant(group,"potted_02",(pot.x0+pot.x1)/2,.028,(pot.z0+pot.z1)/2,.83,.62,u.bank*.44+u.side*.31);
  const b=new Batch();
  suiteArchitecture(b,m);
  const bathStyle=u.side===u.bank?"warm":"modern";
  if(bathStyle==="modern"){
    b.put(m.porcelain,14.56,.047,7.52,1.08,.065,1.07);
    b.put(m.elevatorTrim,14.99,.086,7.75,.112,.009,.112);
    // This source's mirror was baked into an excluded shell wall. Mount a separate flush mirror.
    b.put(m.elevatorTrim,15.115,1.428,5.50,.039,.65,.735);
    b.put(m.cabinGlass,15.091,1.428,5.50,.014,.61,.693);
  }
  b.flush(group,false,"residence-suite-static");
  for(const piece of furnitureBatches(m)) group.add(new T.Mesh(piece.geometry,piece.material));
  const source=sharedSuiteFallbacks.get(m)!; // built with the packed room furniture above
  const fallback={
    console:source.console.clone(true),armchair:source.armchair.clone(true),
    sofa:source.sofa.clone(true),table:source.table.clone(true),tv:source.tv.clone(true),
  };
  group.add(...Object.values(fallback));
  group.visible=false;
  let started=false;
  const furnish=()=>{if(!started){started=true;populate(group,fallback,u.side!==u.bank);}};
  // The closed entrance remains visible in the corridor without rendering the entire suite.
  const entry=new T.Group();entry.name=`residence-unit-entry-${labelId}`;
  entry.scale.copy(group.scale);floor.add(entry);
  const door=new T.Group();door.position.set(7.73,0,4.795);entry.add(door);
  const fallbackDoor=new T.Group();fallbackDoor.name="residence-procedural-entry-leaf";door.add(fallbackDoor);
  block(fallbackDoor,m.duskOak,.737,1.126,0,1.472,2.23,.081);
  block(fallbackDoor,m.dark,.059,1.12,-.049,.032,2.10,.018);
  block(fallbackDoor,m.bronze,1.272,1.03,-.072,.205,.043,.086);
  block(entry,m.bronze,7.70,1.15,4.791,.054,2.28,.146);
  block(entry,m.bronze,9.24,1.15,4.791,.054,2.28,.146);
  block(entry,m.bronze,8.46,2.248,4.79,1.59,.05,.146);
  let entryRequested=false;
  const prepareEntryAppearance=()=>{
    if(entryRequested||!fixtures)return;
    entryRequested=true;
    fixtures.entryDoor(door,1.472,2.23,fallbackDoor);
  };
  label(floor,labelId,.64,.195,8.48*u.side,2.37,4.666*u.bank,u.bank===1?Math.PI:0);
  const bathDoor=new T.Group();
  bathDoor.name="residence-bathroom-door";
  const bath=BATHROOM_DOOR;
  bathDoor.position.set(bath.x,.019,bath.z);group.add(bathDoor);
  block(bathDoor,m.suiteAccent,0,bath.height/2,bath.width/2,.051,bath.height-.041,bath.width-.017);
  for(const side of [-1,1]){
    block(bathDoor,m.elevatorTrim,side*.033,1.01,bath.width-.112,.011,.134,.044);
    const lever=block(bathDoor,m.elevatorTrim,side*.061,1.026,bath.width-.155,.047,.026,.14);
    lever.name="residence-bathroom-lever";
  }
  const bathFallback=new T.Group();bathFallback.name="residence-bathroom-fallback";group.add(bathFallback);
  block(bathFallback,m.duskOak,14.81,.49,5.50,.58,.58,.96);
  block(bathFallback,m.enamel,14.79,.82,5.50,.62,.081,.97);
  block(bathFallback,m.enamel,14.98,.56,6.43,.24,.58,.39);
  const bathBowl=new T.Mesh(new T.SphereGeometry(.25,12,8),m.enamel);
  bathBowl.position.set(14.65,.37,6.42);bathBowl.scale.set(1.17,.69,.85);bathFallback.add(bathBowl);
  block(bathFallback,m.clear,14.06,1.05,7.79,.019,1.98,.47);
  let bathRequested=false;
  const prepareBathroom=()=>{
    if(bathRequested)return;
    bathRequested=true;populate.bathroom?.(group,bathStyle,bathFallback);
  };
  const balcony=new T.Group();balcony.name="residence-loggia-sliding-panel";
  balcony.position.set(LOGGIA_DOOR.center,0,LOGGIA_DOOR.z-.048);group.add(balcony);
  const width=LOGGIA_DOOR.right-LOGGIA_DOOR.left;
  block(balcony,m.clear,0,1.22,0,width-.07,2.26,.028);
  for(const p of [-width/2+.027,width/2-.027]) block(balcony,m.dark,p,1.22,0,.043,2.31,.061);
  for(const y of [.079,2.364]) block(balcony,m.dark,0,y,0,width,.040,.057);
  for(const dz of [-.051,.051]) {
    for(const y of [1.021,1.227]) block(balcony,m.bronze,-width/2+.123,y,dz,.027,.026,.058);
    block(balcony,m.bronze,-width/2+.123,1.124,dz*1.4,.029,.223,.030);
  }
  const lampShade=m.glow.clone();lampShade.color.set("#dfcbb0");lampShade.emissive.set("#ffc995");
  const shade=new T.Mesh(new T.CylinderGeometry(.205,.307,.283,24,1,true),lampShade);
  shade.position.set(UNIT_LAMP.x,1.13,UNIT_LAMP.z);group.add(shade);
  return {group,entry,door,balcony,lamp:sharedLamp,lampShade,furnish,prepareEntryAppearance,bathDoor,prepareBathroom};
}

function cabinControls(car:T.Group,m:M){
  const plate=block(car,m.elevatorMetal,1.0,1.27,-3.293,.39,1.76,.038);
  plate.name="residence-elevator-control-panel";
  block(car,m.dark,1.0,1.91,-3.267,.312,.255,.019);
  const screen=label(car,"G",.28,.14,1.0,1.918,-3.251);
  const rimGeo=new T.CylinderGeometry(.082,.082,.016,24).rotateX(Math.PI/2);
  const buttonGeo=new T.CylinderGeometry(.066,.066,.017,24).rotateX(Math.PI/2);
  const ledOff="#524e45", rings=new Map<string,T.MeshStandardMaterial>();
  for (const c of LIFT_COP){
    const ring=new T.MeshStandardMaterial({color:ledOff,metalness:.20,roughness:.4,emissive:"#edca88",emissiveIntensity:0});
    const outer=new T.Mesh(rimGeo,m.elevatorTrim),inner=new T.Mesh(buttonGeo,ring);
    outer.position.set(c.x,c.y,c.z-.005);inner.position.set(c.x,c.y,c.z+.006);
    car.add(outer,inner);rings.set(c.label,ring);
    const cap=label(car,c.label,.115,.041,c.x,c.y,c.z+.016);
    const capMaterial=cap.mesh.material as T.MeshBasicMaterial;
    capMaterial.toneMapped=false;
    for(let j=0;j<3;j++)block(car,m.elevatorTrim,c.x-.127+(j%2)*.015,c.y+.012-Math.floor(j/2)*.018,c.z-.022,.009,.009,.012);
  }
  // Fine speaker grille in the lower part of the one-piece panel.
  for(let j=0;j<4;j++)for(let k=0;k<5;k++)block(car,m.dark,.956+k*.021,.565+j*.014,-3.270,.008,.006,.010);
  return (number:string)=>{
    screen.set(number);
    for(const [floor,mat] of rings) {
      const active=floor===number;
      mat.color.set(active?"#a77e43":ledOff);mat.emissiveIntensity=active?.72:0;
    }
  };
}

function mountLiftCab(car:T.Group,m:M){
  const shell=new T.Group();shell.name="residence-procedural-elevator-shell";car.add(shell);
  const steel=m.elevatorMetal, trim=m.elevatorTrim;
  block(shell,m.porcelain,0,-.013,-1.76,3.08,.073,3.43);
  for(const x of [-1.39,1.39])block(shell,trim,x,.028,-1.76,.033,.012,3.36);
  for(const z of [-3.35,-.20])block(shell,trim,0,.028,z,2.75,.012,.028);
  block(shell,m.cabinWood,0,1.36,-3.438,3.04,2.70,.092);

  block(shell,trim,-.34,1.73,-3.373,1.60,1.61,.051);
  block(shell,m.cabinGlass,-.34,1.73,-3.341,1.515,1.52,.024);
  block(shell,m.cabinPhone,-.34,.43,-3.382,1.61,.85,.051);
  // Laminated oak with narrow routed reveals in the rear and stainless kick plates.
  const detail=new Batch();
  for(let k=0;k<17;k++){
    const x=-1.408+k*.124;
    detail.put(m.cabinWood,x,.462,-3.345,.103,.75,.040);
  }
  detail.put(trim,0,.084,-3.305,2.91,.132,.047);
  detail.put(m.cabinPhone,0,2.49,-3.289,2.92,.055,.044);
  // Flush control panel side pockets hide the two sliding leaves when the cab opens.
  for(const side of [-1,1]){
    detail.put(steel,side*1.397,1.347,-.157,.212,2.68,.121);
    detail.put(trim,side*1.282,1.352,-.194,.048,2.66,.077);
    detail.put(m.cabinPhone,side*1.476,1.365,-.15,.045,2.66,.155);
  }
  detail.put(steel,0,2.607,-.169,2.95,.211,.13);
  detail.put(trim,0,.017,-.106,2.97,.041,.172);
  detail.flush(shell,false,"residence-lift-trim");
  for(const x of [-1.489,1.489]){
    for(const z of [-.71,-1.82,-2.87]){
      block(shell,steel,x,1.39,z,.095,2.58,1.037);
      block(shell,trim,x*.975,1.39,z+.503,.045,2.55,.023);
    }
    block(shell,trim,x*.977,.10,-1.75,.075,.17,3.39);
    block(shell,trim,x*.904,.90,-1.81,.071,.051,2.41);
    for(const z of [-2.97,-.67])block(shell,trim,x*.942,.90,z,.165,.047,.052);
  }
  block(shell,trim,-.34,.89,-3.24,1.55,.046,.073);
  for(const x of [-1.06,.39])block(shell,trim,x,.89,-3.29,.051,.045,.16);
  block(shell,m.softWhite,0,2.68,-1.76,3.05,.109,3.44);
  block(shell,steel,0,2.613,-1.78,2.53,.061,2.68);
  block(shell,m.cabinPhone,0,2.565,-1.77,2.25,.049,2.43);
  block(shell,m.cabinLed,0,2.535,-1.77,1.68,.018,2.10);
  for(const x of [-1.39,1.39])block(shell,m.cabinLed,x,2.575,-1.82,.030,.023,2.95);
  for(const z of [-.67,-1.25,-1.83,-2.41,-2.99]){
    block(shell,trim,-1.06,2.531,z,.188,.026,.080);
    block(shell,trim,1.06,2.531,z,.188,.026,.080);
  }
  // Keep the game-owned controls and backing anchored to the rear wall of either shell.
  block(car,steel,1.00,1.36,-3.399,.51,1.96,.170);
  return {shell,elevatorText:cabinControls(shell,m)};
}

/** Only the active game keys are relabelled, flush to the original circular faces.
 * The source station has no usable separate digital display in the cab. Its real
 * physical cab keys highlight the active floor. */
function authoredCabControls(car:T.Group,kit:T.Group,m:M) {
  const sides=kit.getObjectByName("Object_11") as T.Mesh|undefined;
  if(sides)sides.material=m.cabWall; // keep the supplied wall geometry and soften its finish
  const deck=kit.getObjectByName("Object_10") as T.Mesh|undefined;
  if(deck)deck.material=m.cabFloor; // original deck mesh only; retain the track and sill
  const stickers=new Map<string,{mesh:T.Mesh<T.PlaneGeometry,T.MeshBasicMaterial>,color:T.Color}>();
  for(const c of AUTHORED_LIFT_COP){
    const canvas=document.createElement("canvas");canvas.width=160;canvas.height=96;
    const ctx=canvas.getContext("2d")!;
    const gradient=ctx.createLinearGradient(0,0,0,96);
    gradient.addColorStop(0,"#a7a8a8");gradient.addColorStop(.34,"#e5e4df");gradient.addColorStop(1,"#c0bfba");
    ctx.fillStyle=gradient;ctx.beginPath();ctx.ellipse(80,48,76,43,0,0,Math.PI*2);ctx.fill();
    ctx.textAlign="center";ctx.textBaseline="middle";ctx.font="500 59px sans-serif";
    ctx.fillStyle="#282929";ctx.fillText(c.label,80,51);
    const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
    const mesh=new T.Mesh(new T.PlaneGeometry(.087,.054),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false}));
    mesh.name="residence-native-elevator-key-label";
    mesh.position.set(c.x,c.y,c.z);mesh.rotation.y=Math.PI/2;car.add(mesh);
    stickers.set(c.label,{mesh,color:mesh.material.color});
  }
  return {
    set(number:string){for(const [key,sticker] of stickers)sticker.color.set(key===number?"#ffe6a6":"#ffffff");},
    dispose(){
      for(const {mesh} of stickers.values()){
        mesh.removeFromParent();mesh.geometry.dispose();mesh.material.map!.dispose();mesh.material.dispose();
      }
    },
  };
}

function landingLiftFinish(floor:T.Group,m:M,id:number) {
  // These static opaque parts share a floor and material; keep the call button,
  // its labels and both animated door leaves separate.
  const trim=new Batch();
  // Polished portals and narrow ribbed bronze header from the hall reference.
  for(const side of [-1,1]){
    trim.put(m.porcelain,side*1.63,1.43,.125,.34,2.79,.25);
    trim.put(m.elevatorTrim,side*1.438,1.37,.265,.050,2.70,.044);
  }
  trim.put(m.elevatorMetal,0,2.74,.245,2.88,.203,.09);
  for(let i=0;i<34;i++)trim.put(m.elevatorTrim,-1.379+i*.0836,2.754,.30,.023,.168,.023);
  // Small marker is all the call station needs; gameplay continues to use [E].
  const station=new T.Group();station.name="residence-elevator-compact-call";
  station.position.set(1.93,1.29,.286);station.scale.setScalar(.60);floor.add(station);
  block(station,m.elevatorMetal,0,.09,0,.23,.56,.059);
  label(station,id===1?"G":id===25?"R":String(id),.143,.090,0,.26,.033);
  const callGeo=new T.CylinderGeometry(.053,.053,.022,24).rotateX(Math.PI/2);
  const call=new T.Mesh(callGeo,m.elevatorTrim);call.position.set(0,0,.043);station.add(call);
  label(station,"↑",.080,.040,0,-.001,.056);
  trim.put(m.elevatorTrim,0,.011,.19,2.66,.032,.24);
  trim.flush(floor,false,"residence-elevator-landing-trim");
}

function swimmingRoof(b:Batch,m:M) {
  deckOutsideShaft(b,m.tile,0,.01,0,31.92,.18,34.93);
  for(const s of [-1,1]) {
    b.put(m.clear,s*15.61,.49,0,.08,.87,34.5);
    b.put(m.bronze,s*15.61,.94,0,.10,.06,34.7);
    b.put(m.clear,0,.49,s*17.22,31.33,.87,.075);
    b.put(m.bronze,0,.94,s*17.22,31.42,.059,.10);
  }
  b.put(m.porcelain,-4.58,.245,-11.02,17.6,.34,6.06);
  b.put(m.pool,-4.58,.432,-11.03,17.13,.024,5.45);
  b.put(m.pool,-4.58,.20,-13.77,17.13,.40,.032);
  for(const z of [-12.3,-10.38]) b.put(m.glow,-4.58,.444,z,16.8,.010,.023);
  for(const x of [-11,-7.5,-4,0,3.5,7]) {
    b.put(m.door,x,.32,-5.2,1.01,.28,1.94);
    b.put(m.linen,x,.49,-5.07,.91,.17,1.71);
    b.put(m.linen,x,.68,-5.85,.92,.41,.17);
  }
  for(const x of [-9.5,10.0]){
    for(const z of [5.5,12.8]) b.put(m.bronze,x,1.63,z,.083,3.1,.083);
    for(let j=0;j<8;j++) b.put(m.door,x+(j-3.5)*.45,3.16,9.2,.10,.17,7.55);
  }
}

function lobbyFinishes(parent:T.Object3D,m:M,plant:PlaceResidencePlant,towerId:string,registerLobby:RegisterResidenceLobby) {
  const group=new T.Group();group.name="residence-glory-lobby";parent.add(group);
  const gold=new T.MeshPhysicalMaterial({color:"#c59b59",metalness:.72,roughness:.25,clearcoat:.28,envMapIntensity:1.05});
  const light=new T.MeshBasicMaterial({color:"#ffe4b6"});
  const edge=new T.MeshStandardMaterial({color:"#46392e",metalness:.37,roughness:.31,envMapIntensity:.7});
  const pale=m.lobbyWalk;
  const walnut=m.lobbyWalnut;
  const b=new Batch();

  // Real slab pattern: the circulation spine stays wide and dry; the waiting lounge
  // and reception are separate places, not furniture scattered into an empty hall.
  const stoneBand=(x:number,z:number,w:number,d:number,r:number,material:T.Material,y:number)=>{
    const shape=new T.Shape(),a=w/2,c=d/2;
    shape.moveTo(-a+r,-c);shape.lineTo(a-r,-c);shape.quadraticCurveTo(a,-c,a,-c+r);
    shape.lineTo(a,c-r);shape.quadraticCurveTo(a,c,a-r,c);
    shape.lineTo(-a+r,c);shape.quadraticCurveTo(-a,c,-a,c-r);
    shape.lineTo(-a,-c+r);shape.quadraticCurveTo(-a,-c,-a+r,-c);
    const geo=new T.ShapeGeometry(shape,10), uv=geo.attributes.uv, pos=geo.attributes.position;
    for(let i=0;i<uv.count;i++)uv.setXY(i,(pos.getX(i)+a)/Math.max(1,w),(pos.getY(i)+c)/Math.max(1,d));
    geo.rotateX(-Math.PI/2);
    const slab=new T.Mesh(geo,material);slab.position.set(x,y,z);group.add(slab);
  };
  stoneBand(0,9.0,5.60,14.25,.96,edge,.161);
  stoneBand(0,9.0,5.42,14.07,.88,gold,.164);
  stoneBand(0,9.0,5.27,13.92,.81,pale,.167);
  stoneBand(-6.95,8.80,6.48,5.93,1.1,edge,.161);
  stoneBand(-6.95,8.80,6.30,5.75,1.02,gold,.165);
  stoneBand(-6.95,8.80,6.07,5.51,.91,m.lobbyDarkMarble,.169);


  // Travertine feature wall, warm timber pilasters, recessed brass arch.
  const wallX=7.36, wallZ=3.95;
  b.put(m.lobbyIvory,wallX,2.96,wallZ,6.35,5.85,.16);
  for(const side of [-1,1]){
    b.put(walnut,wallX+side*2.98,2.94,wallZ+.13,.67,5.82,.21);
    for(let i=0;i<14;i++) b.put(m.lobbyWalnut,wallX+side*2.98+(i-6.5)*.046,2.95,wallZ+.248,.024,5.80,.066);
    b.put(gold,wallX+side*2.45,3.11,wallZ+.18,.056,1.27,.12);
    b.put(light,wallX+side*2.45,3.11,wallZ+.252,.039,1.07,.041);
  }
  function archShape(radius:number,bottom:number,spring:number) {
    const s=new T.Shape();
    s.moveTo(-radius,bottom);s.lineTo(radius,bottom);s.lineTo(radius,spring);
    s.absarc(0,spring,radius,0,Math.PI,false);s.lineTo(-radius,bottom);s.closePath();
    return s;
  }
  const archGeo=new T.ShapeGeometry(archShape(1.77,.27,3.48),36), uv=archGeo.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*.46+.81,uv.getY(i)*.46);
  const backing=new T.Mesh(archGeo,m.lobbyLattice);
  backing.position.set(wallX,0,wallZ+.104);group.add(backing);
  const arc=(r:number,thickness:number,mat:T.Material,z:number)=>{
    const pts=[new T.Vector3(-r,.28,0),new T.Vector3(-r,3.48,0)];
    for(let i=1;i<=44;i++){const a=Math.PI-i*Math.PI/44;pts.push(new T.Vector3(r*Math.cos(a),3.48+r*Math.sin(a),0));}
    pts.push(new T.Vector3(r,.28,0));
    const curves=new T.CurvePath<T.Vector3>();
    for(let i=1;i<pts.length;i++)curves.add(new T.LineCurve3(pts[i-1],pts[i]));
    const rail=new T.Mesh(new T.TubeGeometry(curves,92,thickness,8,false),mat);
    rail.position.set(wallX,0,z);group.add(rail);
  };
  arc(1.79,.055,gold,wallZ+.197);arc(1.72,.014,light,wallZ+.230);
  const wash=new T.PointLight("#ffe8c7",32,8.6,2);
  wash.position.set(wallX,4.65,wallZ+2.02);group.add(wash);
  const medallion=new T.Mesh(new T.CylinderGeometry(.84,.84,.055,64).rotateX(Math.PI/2),gold);
  medallion.position.set(wallX,3.54,wallZ+.250);group.add(medallion);
  const disk=new T.Mesh(new T.CylinderGeometry(.78,.78,.061,64).rotateX(Math.PI/2),walnut);
  disk.position.set(wallX,3.54,wallZ+.278);group.add(disk);
  let plaque:T.Mesh | undefined;
  const brand=new T.TextureLoader().load(`${import.meta.env.BASE_URL}assets/saigon/residences/song-xanh-wordmark.svg`,()=>{
    if(plaque) plaque.visible=true;
  });
  brand.colorSpace=T.SRGBColorSpace;
  plaque=new T.Mesh(new T.PlaneGeometry(1.39,.289),new T.MeshBasicMaterial({map:brand,transparent:true,alphaTest:.12,toneMapped:false}));
  plaque.position.set(wallX,3.57,wallZ+.318);plaque.visible=false;group.add(plaque);
  // Only show the transparent artwork after the image has arrived. Load its local URL once.
  label(group,`SẢNH ${towerId}`,.54,.14,wallX,3.16,wallZ+.321);

  // Cream stone counter with a warm recessed frame and a narrow polished charcoal cap.
  cushion(group,edge,7.35,.218,6.11,3.84,.12,1.06);
  cushion(group,walnut,7.35,.664,6.05,3.91,.89,1.10);
  const creamCounter=new T.MeshPhysicalMaterial({map:m.lobbyWalk.map,color:"#e8c997",roughness:.32,clearcoat:.26,envMapIntensity:.42});
  cushion(group,creamCounter,7.35,.679,6.588,3.80,.77,.096);
  for(const x of [5.67,6.78,7.92,9.01])b.put(gold,x,.679,6.642,.035,.73,.031);
  const cap=new T.MeshPhysicalMaterial({map:m.lobbyDarkMarble.map,color:"#393330",roughness:.20,clearcoat:.58,clearcoatRoughness:.16,envMapIntensity:.8});
  registerLobby(group,[gold,edge,m.lobbyGray,m.lobbyWalk,m.lobbyDarkMarble,m.lobbyLattice,m.elevatorTrim,creamCounter,cap]);
  cushion(group,cap,7.35,1.15,6.05,4.07,.11,1.22);
  b.put(gold,7.35,1.079,6.637,3.75,.036,.036);
  for(const side of [-1,1]) {
    // Skirting and bronze reveals keep the limestone wall from reading as an empty box.
    b.put(m.lobbyDarkMarble,side*11.585,.237,6.0,.060,.17,11.3);
    b.put(m.lobbyDarkMarble,side*6.79,.237,.115,10.23,.17,.061);
    for(const px of [3.9,7.15,10.15])b.put(gold,px*side,3.1,.109,.023,5.65,.032);
  }
  b.put(m.dark,7.20,1.224,5.91,.30,.055,.15);
  b.put(m.warmPelmet,7.20,1.38,5.89,.45,.27,.036);
  b.put(m.glassDark,7.20,1.38,5.867,.419,.237,.008);
  b.put(m.dark,7.18,1.213,5.66,.31,.025,.118);
  b.put(m.porcelain,7.87,1.235,6.14,.18,.05,.13);
  b.put(m.porcelain,8.47,1.232,6.18,.26,.044,.16);
  plant(group,"potted_02",4.39,.164,5.50,1.80,.96,1.8);
  plant(group,"potted_02",10.39,.164,5.50,1.86,.96,-.6);
  plant(group,"potted_02",-9.96,.164,5.22,1.05,.68,.31);

  // Flush wall finishes keep the waiting area detailed without taking walking space.
  const loungeStone=m.standard("#d6c3ad",.43,0,pale.map);
  const deepWood=walnut.clone();deepWood.color.set("#c1a184");
  b.put(deepWood,-11.553,2.612,8.42,.16,4.86,5.45);
  b.put(loungeStone,-11.442,2.643,8.42,.095,4.64,3.09);
  for(const s of [-1,1]){
    b.put(gold,-11.382,2.644,8.42+s*1.546,.027,4.64,.024);
    b.put(gold,-11.378,2.644+s*2.322,8.42,.028,.033,3.14);
    for(let i=0;i<11;i++)b.put(i%4===0?walnut:deepWood,-11.421,2.615,8.42+s*(1.64+i*.074),.098,4.76,.032);
    const zSconce=8.42+s*2.34;
    b.put(gold,-11.299,2.75,zSconce,.16,1.28,.081);
    b.put(light,-11.204,2.75,zSconce,.038,1.11,.047);
  }
  const picture=new T.Group();picture.position.set(-11.359,2.91,8.42);picture.rotation.y=Math.PI/2;group.add(picture);
  const art=new T.Shape();
  art.moveTo(-.90,-.24);art.bezierCurveTo(-.59,-.12,-.50,.18,-.16,.10);
  art.bezierCurveTo(.25,0,.52,.24,.90,.32);art.lineTo(.9,-.42);art.lineTo(-.9,-.42);art.closePath();
  const relief=new T.Mesh(new T.ShapeGeometry(art,14),m.standard("#424b3b",.66,0,pale.map));
  relief.position.z=.027;picture.add(relief);
  const sun=new T.Mesh(new T.CircleGeometry(.202,36),gold);sun.position.set(.33,.15,.027);picture.add(sun);
  block(picture,loungeStone,0,0,0,1.94,1.02,.044);
  for(const s of [-1,1]){
    block(picture,gold,0,s*.512,.031,2.015,.033,.032);
    block(picture,gold,s*.973,0,.031,.032,1.04,.032);
  }

  // Imported upholstered furniture fits the same navigation footprints; no box stand-ins.
  b.put(walnut,-6.24,.728,8.54,.24,.028,.32);
  b.put(m.porcelain,-6.59,.728,8.74,.26,.038,.17);
  plant(group,"potted_02",-9.77,.164,11.45,1.23,.66,-.47);

  // Sculptural ring pendant instead of scattered bare globes; brass carrier and lit underside.
  for(const [x,y,z,diameter,tilt] of LOBBY_PENDANTS){
    const g=new T.Group();g.position.set(x,y,z);g.rotation.copy(pendantRotation(tilt));group.add(g);
    g.add(new T.Mesh(new T.TorusGeometry(diameter,.033,9,52),gold));
    const emitter=new T.Mesh(new T.TorusGeometry(diameter-.011,.014,7,52),light);emitter.position.z=.024;g.add(emitter);
    for(const s of [-1,1])b.put(gold,x+s*diameter*.57,(y+6.53)/2,z,.011,6.53-y,.011);
  }
  b.flush(group,false,"residence-glory-lobby-details");
}

function mountRetailPodium(floor:T.Object3D,m:M):Map<string,T.Group> {
  const shapes=new Batch();
  const portals=new Map<string,T.Group>();
  const glass=m.clear.clone();glass.side=T.DoubleSide;glass.opacity=.27;
  const steel=m.dark.clone();steel.color.set("#2a2c2b");steel.roughness=.55;
  const shopPalette=["#492d24","#16365f","#2e3e56","#483637"];
  const accent=shopPalette.map(c=>m.standard(c,.72));
  const lightOak=m.standard("#bda586",.60,0,m.timber.map);
  const retailNeutral=m.standard("#e3d3ba",.67);
  const signCopy={
    coffee:["HIÊN CÀ PHÊ","COFFEE & BAKES","#e6bf91"],
    pharmacy:["NHÀ THUỐC AN TÂM","PHARMACY","#cbdff5"],
    florist:["TIỆM HOA MỘC","FLORIST","#f3cdbd"],
  } as const;
  const frames=[6.34,10.98,15.92];
  for(const side of [-1,1]){
    for(const x of frames) shapes.put(m.porcelain,side*x,2.91,17.50,.25,5.82,.54);
    shapes.put(m.porcelain,side*11.10,5.78,17.44,9.45,.45,.53);
    shapes.put(m.mortar,side*11.08,3.55,17.53,9.40,.24,.66);
    shapes.put(m.bronze,side*11.08,2.82,17.834,9.51,.039,.32);
    // A narrow rain canopy with tension rods, and glazing turning the outside corners.
    for(const x of [6.68,8.18,9.68,11.15,12.65,14.15,15.64]) {
      shapes.put(steel,side*x,2.85,18.40,.075,.155,1.94);
      shapes.put(m.bronze,side*x,3.18,17.85,.04,.04,.80);
    }
    shapes.put(glass,side*11.07,2.893,18.41,9.28,.034,1.92);
    shapes.put(steel,side*11.08,2.848,19.34,9.41,.088,.11);
    for(const z of [11.72,13.64,15.56,17.45]) shapes.put(m.porcelain,side*15.96,2.74,z,.31,5.48,.22);
    shapes.put(steel,side*15.98,3.29,14.57,.21,.17,5.82);
  }
  STOREFRONTS.forEach((store,index)=>{
    const {center,half,side,id}=store, x=center*side, w=half*2, front=17.48;
    // Full-depth retail interior behind the shopfront. No pasted storefront imagery.
    shapes.put(m.porcelain,x,-.047,14.54,w+.085,.095,5.89);
    shapes.put(m.porcelain,x,2.985,14.49,w+.086,.13,6.00);
    shapes.put(accent[index],x,1.52,11.66,w+.06,3.03,.14);
    shapes.put(retailNeutral,x,4.42,14.22,w+.07,2.75,.15);
    shapes.put(m.porcelain,x,5.63,14.48,w,.17,5.96);
    shapes.put(retailNeutral,side*(center+half),1.46,14.47,.13,2.93,6.12);
    shapes.put(steel,x,2.66,front,w,.095,.14);
    shapes.put(steel,x,.085,front,w,.115,.132);
    for(const xOff of [-half+.11,-.61,.61,half-.11]) shapes.put(steel,x+xOff,1.37,front,.055,2.67,.095);
    for(const s of [-1,1]){
      const width=half-.705;
      shapes.put(glass,x+s*(width/2+.64),1.39,front+.035,width-.03,2.57,.046);
      shapes.put(steel,x+s*(width/2+.64),1.05,front+.057,width-.03,.046,.075);
    }
    // Upper shop band reads as real mezzanine glass with back wall and vertical mullions.
    shapes.put(steel,x,4.36,front-.075,w-.04,1.92,.115);
    shapes.put(glass,x,4.35,front+.011,w-.17,1.77,.051);
    for(const k of [-half+.06,-.57,.55,half-.06])shapes.put(m.bronze,x+k,4.37,front+.065,.059,1.85,.053);
    shapes.put(m.bronze,x,4.34,front+.06,w-.10,.051,.060);
    shapes.put(m.glow,x,5.26,front-.24,w*.72,.032,.057);
    shapes.put(m.glow,x,2.87,front-1.07,w*.77,.038,.057);
    shapes.put(m.glow,x,2.85,front-3.97,w*.77,.035,.054);
    shapes.put(steel,x,3.12,front+.105,w-.15,.607,.098);
    if(id==="market") {
      // Existing GS36 artwork is 1459 × 198; leave clearance above the canopy and below the stone band.
      const width=w-.96;
      const sign=new T.Mesh(new T.PlaneGeometry(width,width*198/1459),m.gs36Sign);
      sign.name="residence-store-sign-gs36";
      sign.position.set(x,3.169,front+.223);floor.add(sign);
    } else {
      const [title,tag,ink]=signCopy[id];
      const main=residenceSign(title,w-.39,.374,ink,shopPalette[index]);
      main.mesh.position.set(x,3.147,front+.223);floor.add(main.mesh);
      const subtitle=residenceSign(tag,Math.min(1.68,w*.47),.146,"#ded5c6",shopPalette[index]);
      subtitle.mesh.position.set(x,2.923,front+.232);floor.add(subtitle.mesh);
    }
    const door=new T.Group();door.name=`residence-store-door-${id}`;door.position.set(x,0,front+.08);floor.add(door);
    // Thin framing members conceal no retail floor behind them.
    block(door,glass,0,1.37,.026,1.10,2.48,.041);
    for(const dx of [-.56,.56])block(door,steel,dx,1.37,0,.048,2.54,.10);
    block(door,steel,0,2.62,0,1.19,.075,.083);
    block(door,steel,0,.095,0,1.19,.071,.083);
    block(door,m.bronze,-.095,1.19,.061,.043,.29,.072);
    portals.set(id,door);
    const isOuter=index%2===1;
    if(isOuter) {
      shapes.put(glass,side*15.99,1.38,14.61,.055,2.55,5.39);
      shapes.put(glass,side*15.97,4.37,14.61,.055,1.73,5.36);
      shapes.put(steel,side*16.01,2.66,14.59,.117,.10,5.47);
      shapes.put(lightOak,side*15.75,.52,12.75,.32,.38,1.68);
    }
    shapes.put(lightOak,x,.53,12.67,w*.75,.87,.75);
    shapes.put(m.porcelain,x,.99,12.67,w*.76,.08,.82);
    shapes.put(m.glassDark,x+.81,1.08,12.78,.43,.106,.30);
    if(index===0||index===3) {
      for(const a of [-.95,1.04]) {
        shapes.put(m.duskOak,x+a,.724,15.16,.61,.067,.57);
        shapes.put(steel,x+a,.37,15.15,.061,.69,.062);
        shapes.put(accent[index],x+a-.42,.49,15.42,.32,.10,.33);
        shapes.put(accent[index],x+a+.42,.49,15.42,.32,.10,.33);
      }
    } else {
      for(const p of [-1,1]) for(let shelf=0;shelf<3;shelf++) {
        shapes.put(lightOak,x+p*1.32,.43+shelf*.46,13.97,.63,.066,1.05);
        for(let k=0;k<5;k++) shapes.put(m.standardShelf[index % 2][k%3],x+p*1.32,.53+shelf*.46,13.59+k*.181,.31,.155,.126);
      }
    }
  });
  shapes.flush(floor,false,"residence-retail-podium");
  return portals;
}

export function mountTower(parent:T.Object3D,coordinate:{id:string;x:number;z:number},m:M,software:boolean,plant:PlaceResidencePlant,registerLobby:RegisterResidenceLobby,populate:PopulateResidenceSuite,fixtures?:ResidenceFixtureAssets):TowerView {
  const g=new T.Group();g.name=`residence-tower-${coordinate.id}`;g.position.set(coordinate.x,0,coordinate.z);parent.add(g);
  const exterior=new Batch();
  // Recessed slate glazing, alternating structural frames and projecting balcony edges.
  deckOutsideShaft(exterior,m.mortar,0,.077,0,32.2,.154,35.2);
  // Open the actual shaft bay at Ground. The old rear solid drew across the
  // moving cab even with both doors open, although the player could walk in.
  for(const side of [-1,1]) exterior.put(m.mortar,side*8.90,3.42,-8.89,14.20,6.7,17.20);
  exterior.put(m.mortar,0,3.42,-10.599,3.60,6.7,13.782);
  for(const s of [-1,1]) exterior.put(m.mortar,13.94*s,3.42,5.67,4.16,6.7,11.38);
  deckOutsideShaft(exterior,m.dark,0,6.93,0,32.32,.22,35.3);
  exterior.put(m.porcelain,0,3.25,17.95,7.1,.33,2.35);
  exterior.put(m.bronze,0,3.05,18.86,6.92,.087,.10);
  const updateFacade=addResidenceFacade(g,m,software,coordinate.id);
  deckOutsideShaft(exterior,m.facade,0,76.30,0,32.18,.32,35.18);
  exterior.flush(g,!software,"residence-architecture-batch");
  label(g,`S Ô N G   X A N H   /   ${coordinate.id}`,5.2,.38,0,3.53,18.83);
  const entryFixture=new T.MeshStandardMaterial({color:"#b4a18d",emissive:"#ffcf98",emissiveIntensity:0,roughness:.53});
  const pinspots=new T.MeshStandardMaterial({color:"#eee9de",emissive:"#e8eeff",emissiveIntensity:0,roughness:.49,toneMapped:false});
  const soffit=new Batch();
  for (const x of [-2.64,-1.32,0,1.32,2.64]) {
    soffit.put(m.dark,x,3.067,18.54,.255,.064,.225);
    soffit.put(pinspots,x,3.030,18.54,.145,.018,.13);
  }
  for(const x of [-2.70,2.70]){
    soffit.put(m.bronze,x,2.64,17.86,.148,.44,.102);
    soffit.put(entryFixture,x,2.64,17.93,.082,.35,.054);
  }
  soffit.flush(g,false,"residence-entry-soffit-and-sconces");
  const updateNight=(night:number)=>{
    updateFacade(night);
    const dawn=T.MathUtils.smoothstep(night,.16,.79);
    entryFixture.emissiveIntensity=dawn*1.92;
    pinspots.emissiveIntensity=dawn*3.05;
  };
  const interior=new Map<number,InteriorView>();
  let currentFloor:string=RESIDENCE_LEVELS[0].label;
  const pendingLevels = new Map<number, Generator<void, InteriorView>>();
  function* buildLevel(id:number):Generator<void,InteriorView>{
    const level=RESIDENCE_LEVELS.find(a=>a.id===id);
    if(!level)throw new RangeError(`Unknown residence floor ${id}`);
    const floor=new T.Group();floor.name=`residence-floor-${level.id}`;floor.position.y=level.y;
    floor.visible=level.id===25;g.add(floor);
    const b=new Batch();
    const interiorMaterials=level.id===1?{...m,
      lobbyGray:polishLobbyFloor(m.lobbyGray,coordinate.x,level.y,coordinate.z),
      lobbyWalk:polishLobbyFloor(m.lobbyWalk,coordinate.x,level.y,coordinate.z),
    }:m;
    if(level.id===1) lobby(b,interiorMaterials);
    else if(level.id===25) {
      swimmingRoof(b,m);
      for(const x of [-12.3,11.8]) for(const z of [9,14.1])
        plant(floor,z<10?"potted_01":"potted_02",x,.10,z,z<10?1.42:1.07,1.05,x+z);
      b.put(m.lobbyIvory,0,1.53,-3.765,3.86,2.94,.24);
      for(const side of [-1,1]){
        b.put(m.lobbyIvory,side*1.76,1.47,-1.79,.30,2.87,3.81);
        b.put(m.lobbyDarkMarble,side*1.927,.31,-1.81,.039,.47,3.91);
        b.put(m.porcelain,side*1.75,1.485,.064,.34,2.83,.271);
        for(const z of [-.97,-2.52])b.put(m.bronze,side*1.93,2.49,z,.07,.075,1.45);
        b.put(m.cabinPhone,side*1.913,2.32,-1.97,.045,.28,2.52);
        for(let j=0;j<12;j++)b.put(m.elevatorMetal,side*1.942,2.32,-3.13+j*.211,.043,.258,.035);
      }
      b.put(m.porcelain,0,3.08,-1.82,3.94,.20,3.95);
      b.put(m.bronze,0,3.18,-1.77,4.06,.071,4.15);
      b.put(m.dark,0,2.96,.621,3.94,.212,1.67);
      b.put(m.elevatorTrim,0,2.864,1.413,3.9,.080,.063);
      b.put(m.cabinLed,0,2.846,1.35,3.67,.033,.034);
      b.put(m.tile,0,.105,1.21,3.86,.043,2.11);
    } else residentialCorridor(b,m);
    // Finish the fixed building sill up to the cab deck; no geometry runs into the shaft.
    b.put(level.id===1?interiorMaterials.lobbyGray:m.porcelain,0,-.025,.025,2.88,.050,.32);
    b.put(m.porcelain,0,2.86,-.012,3.24,.38,.23);

    b.flush(floor,false,`residence-interior-batch-${level.id}`);
    const finish=new T.Group();finish.name="residence-landing-fallback";floor.add(finish);
    const left=makeLeaf(finish,m,0,0,.059,-1),right=makeLeaf(finish,m,0,0,.06,1);
    landingLiftFinish(finish,m,level.id);
    // Keep the approved outside doors. The native cabin's distinct doors open
    // concurrently inside the shaft using the same normalized simulation fraction.
    const v:InteriorView={floor,landingLeft:left,landingRight:right,
      setDoor(open){
        left.position.x=-open*1.30;right.position.x=open*1.30;
      },
    };
    if(level.id===1) { v.shops=mountRetailPodium(floor,m); lobbyFinishes(floor,interiorMaterials,plant,coordinate.id,registerLobby); }
    if(level.id===25) label(floor,"SÂN THƯỢNG  ·  R",2.54,.227,0,2.69,.385);
    if(level.id===12||level.id===24){
      v.units=new Map();
      // One proximity lamp per floor handles active-unit illumination with no per-unit light count.
      const light=new T.PointLight("#ffd1a3",0,7,2);light.visible=false;floor.add(light);
      // Pause between the landing and each unit. A cabin can ride four frames rather than
      // synchronously generating an entire furnished storey in one update.
      for(const u of RESIDENCE_UNITS) {
        yield;
        v.units.set(u.id,mountSuite(floor,m,u,`${coordinate.id}${level.id}${u.id}`,light,plant,populate,fixtures));
      }
    }
    return v;
  }
  function prepareLevelSlice(id:number):boolean {
    if(interior.has(id))return true;
    let job=pendingLevels.get(id);
    if(!job){job=buildLevel(id);pendingLevels.set(id,job);}
    const next=job.next();
    if(!next.done)return false;
    pendingLevels.delete(id);
    interior.set(id,next.value);
    return true;
  }
  function ensureLevel(id:number):InteriorView {
    // Preserve debug and save-resume paths that can place a player on a floor
    // without any elevator journey in which to prepare it.
    while (!prepareLevelSlice(id)) { /* finish this visible floor */ }
    return interior.get(id)!;
  }
  ensureLevel(25);
  // The visible cab is physically translated; the player travels on its floor.
  const car=new T.Group();car.name="residence-elevator-cab";g.add(car);
  car.position.y=RESIDENCE_LEVELS[0].y;
  car.visible=false;
  const fallback=new T.Group();fallback.name="residence-car-fallback";fallback.visible=!fixtures;car.add(fallback);
  let {elevatorText}=mountLiftCab(fallback,m);
  const carLeft=makeLeaf(fallback,m,0,0,-.12,-1),carRight=makeLeaf(fallback,m,0,0,-.12,1);
  let skin:ReturnType<ResidenceFixtureAssets["elevator"]>|undefined;
  let doorAmount=0;
  const prepareElevatorAppearance=()=>{
    if(skin||!fixtures)return;
    skin=fixtures.elevator(car,fallback,false,()=>car.visible,kit=>{
      const controls=authoredCabControls(car,kit,m);
      elevatorText=controls.set;
      elevatorText(currentFloor);
      return controls.dispose;
    });
    skin.updateDoor(doorAmount);
  };
  return {group:g,car,carLeft,carRight,interior,ensureLevel,prepareLevelSlice,roofLamps:m.glow,
    elevatorText(text){currentFloor=text;elevatorText(text);},
    setCarDoor(open){
      doorAmount=open;
      carLeft.position.x=-open*1.30;carRight.position.x=open*1.30;
      skin?.updateDoor(open);
    },
    hasAuthoredLift:()=>skin?.isReady()??false,
    elevatorAppearanceSettled: (boarding=false) => {
      if(boarding)prepareElevatorAppearance();
      return !fixtures||(skin?.isSettled(boarding)??false);
    },
    prepareElevatorAppearance,updateNight};
}

export function mountResidenceGround(parent:T.Object3D,parcel:CityRect,m:M,software:boolean,register?:(r:CityRect)=>void) {
  const b=new Batch();
  const lights=mountResidencePathLights(parent,parcel,software,register);
  const turf=lights.shadeGround(m.turf,.79);
  applyResidenceLawnFinish(turf);
  const asphalt=residenceStreetMaterial(software);
  const road=lights.shadeGround(asphalt,1.15,true);
  asphalt.dispose(); // the shaded copy shares the city's existing texture objects
  const roadDeck=new T.Mesh(makeResidenceDrivewayGeometry(parcel),road);
  roadDeck.name="residence-driveway-photographic-saigon-asphalt";roadDeck.receiveShadow=!software;
  parent.add(roadDeck);
  const tile=lights.shadeGround(m.tile,1.22);
  const cover=(r:CityRect,m0:T.Material,y=.041)=>b.put(m0,(r.x0+r.x1)/2,y,(r.z0+r.z1)/2,r.x1-r.x0,.028,r.z1-r.z0);
  for(const r of residenceRectOutsideHole(parcel,RESIDENCE_GARAGE.ramp)) cover(r,turf);
  const pavers=new T.Mesh(makeResidenceApproachGeometry(parcel),tile);
  pavers.name="residence-approach-continuous-paving";
  pavers.receiveShadow=!software;parent.add(pavers);
  const approach=new T.Group();approach.name="residence-textured-ground";
  b.flush(approach,false,"residence-approach-batch");
  for(const surface of approach.children)surface.receiveShadow=!software;
  parent.add(approach);
  return lights;
}
