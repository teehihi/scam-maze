import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RESIDENCE_LEVELS, RESIDENCE_UNITS, STOREFRONTS, UNIT_LAMP, LIFT_COP, LOGGIA_DOOR, LOGGIA_FURNITURE, type ResidenceUnit, type ResidenceUnitId } from "./cityResidencePlan";
import type { CityRect } from "./cityGen";
import type { PlaceResidencePlant } from "./cityResidencePlants";
import { LOBBY_PENDANTS, pendantRotation, polishLobbyFloor, type RegisterResidenceLobby } from "./cityResidenceLobby";
import { addResidenceFacade } from "./cityResidenceFacade";
import { mountResidencePathLights } from "./cityResidencePathLights";

export interface InteriorView {
  landingLeft: T.Group; landingRight: T.Group;
  units?: Map<ResidenceUnitId,SuiteView>;
  shops?: Map<string,T.Group>;
}
export interface SuiteView {
  group:T.Group; door:T.Group; balcony:T.Group; lamp:T.PointLight; lampShade:T.MeshStandardMaterial;
}
export interface TowerView {
  group: T.Group;
  car: T.Group; carLeft: T.Group; carRight: T.Group;
  interior: Map<number,InteriorView>; roofLamps: T.MeshStandardMaterial;
  elevatorText: (text: string)=>void;
  updateNight:(night:number)=>void;
}

function texture(path:string, repeats = 1, color = true) {
  const t=new T.TextureLoader().load(`${import.meta.env.BASE_URL}assets/${path}`);
  // Upload a neutral texel until the real map arrives; entering a unit on a cold load
  // should show base materials, not black furniture. TextureLoader replaces it in place.
  const fallback=document.createElement("canvas");
  const pixels=path.includes("/q1/")?1024:512;
  fallback.width=fallback.height=pixels;
  const context=fallback.getContext("2d")!;
  context.fillStyle=color?"#ffffff":"#8080ff";context.fillRect(0,0,fallback.width,fallback.height);
  t.image=fallback;t.needsUpdate=true;t.name=path;
  t.colorSpace=color?T.SRGBColorSpace:T.NoColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(repeats,repeats);t.anisotropy=4;
  return t;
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
  const chalk=standard("#f3efe7",.88);
  chalk.emissive.set("#ede5d9");chalk.emissiveIntensity=.045;
  const trim=standard("#eae4d9",.57);
  const balconyPaint=standard("#e2dfd7",.78);
  balconyPaint.emissive.set("#e2dfd7");balconyPaint.emissiveIntensity=.085;
  const privacyGlass=clear.clone();
  privacyGlass.color.set("#d9e0de");privacyGlass.roughness=.62;
  privacyGlass.opacity=.30;privacyGlass.metalness=0;
  const elevatorMetal=standard("#b58e70",.43,.63);
  const elevatorTrim=standard("#cdb296",.29,.71);
  const cabinWood=standard("#9c735b",.63,0,oak);
  const cabinGlass=new T.MeshPhysicalMaterial({color:"#738285",roughness:.22,metalness:.62,clearcoat:.32,envMapIntensity:.83});
  const cabinLed=new T.MeshStandardMaterial({color:"#f9efde",emissive:"#ffdeb8",emissiveIntensity:.66,roughness:.36});
  const cabinPhone=standard("#253330",.5, .21);
  const photo=(file:string,u=1,v=u,isColor=true)=>{
    const t=texture(`saigon/residences/lobby/${file}.webp`,1,isColor);
    t.repeat.set(u,v);t.anisotropy=software?2:8;
    return t;
  };
  const scannedWalls=photo("plaster-scan",2.05,1.36);
  const lobbyIvory=standard("#e0cdb7",.61,0,scannedWalls);
  lobbyIvory.emissive.set("#e4cfb9");lobbyIvory.emissiveIntensity=.030;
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
  return { facade,mortar,glass,clear,bronze,porcelain,timber,door,softWhite,trim,balconyPaint,privacyGlass,elevatorMetal,elevatorTrim,cabinWood,cabinGlass,cabinLed,cabinPhone,lobbyIvory,lobbyCeiling,lobbyGray,lobbyWalk,lobbyDarkMarble,lobbyLattice,lobbyWalnut,dark,linen,green,turf,tile,pool,glow,road,warmPelmet,rug,chalk,duskOak,greyLinen,enamel,leather,glassDark,standardShelf,gs36Sign,standard };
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
    b.put(m.lobbyIvory,side*6.75,3.43,-.05,10.37,6.58,.23);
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
  b.put(m.porcelain,0,-.067,0,22.36,.134,9.58);
  b.put(m.softWhite,0,2.74,0,22.38,.14,9.6);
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

function curtains(g:T.Object3D,m:M,x0:number,x1:number){
  const pts:number[]=[],uv:number[]=[],indices:number[]=[];
  const n=38,rows=12;
  for(let j=0;j<=rows;j++)for(let i=0;i<=n;i++){
    const u=i/n,v=j/rows,x=x0+(x1-x0)*u;
    const fold=Math.cos(i*.66)*(.125+.018*Math.sin(v*3));
    pts.push(x,.16+2.53*v,15.25+fold+.035*Math.sin(v*3.4+u*4));
    uv.push(u,v);
  }
  for(let j=0;j<rows;j++)for(let i=0;i<n;i++){ const ix=j*(n+1)+i;indices.push(ix,ix+1,ix+n+2,ix,ix+n+2,ix+n+1);}
  const geo=new T.BufferGeometry();geo.setAttribute("position",new T.Float32BufferAttribute(pts,3));
  geo.setAttribute("uv",new T.Float32BufferAttribute(uv,2));geo.setIndex(indices);geo.computeVertexNormals();
  const textile=m.greyLinen.clone();textile.side=T.DoubleSide;
  g.add(new T.Mesh(geo,textile));
}

function clusteredChairs(parent:T.Object3D,m:M){
  const chair=(x:number,z:number,yaw:number)=>{
    const o=new T.Group();o.position.set(x,0,z);o.rotation.y=yaw;parent.add(o);
    cushion(o,m.leather,0,.44,0,.51,.10,.53);
    cushion(o,m.duskOak,0,.78,.23,.48,.45,.056);
    for(const xx of [-.19,.19])for(const zz of [-.19,.19]) block(o,m.dark,xx,.23,zz,.045,.42,.045);
  };
  chair(9.84,6.45,0);chair(9.84,7.84,Math.PI);
}

function suiteArchitecture(b:Batch,m:M) {
  b.put(m.timber,10.45,-.071,10.17,9.65,.142,10.68);
  b.put(m.chalk,10.45,2.71,10.38,9.75,.13,11.10);
  b.put(m.chalk,5.62,1.34,10.18,.18,2.68,10.64);
  b.put(m.chalk,15.27,1.34,10.18,.18,2.68,10.64);
  b.put(m.chalk,6.64,1.34,4.815,2.17,2.68,.16);
  b.put(m.chalk,12.27,1.34,4.815,6.14,2.68,.16);
  b.put(m.chalk,8.45,2.53,4.815,1.60,.31,.15);

  // Thin satin skirting silhouettes follow solid walls; keep all thresholds clear.
  for(const x of [5.723,15.168]) b.put(m.trim,x,.041,10.17,.026,.080,10.54);
  for(const [x,w] of [[6.62,2.11],[12.27,6.04]]) b.put(m.trim,x,.041,4.906,w,.080,.026);
  b.put(m.trim,7.12,.041,12.096,2.92,.080,.026);
  b.put(m.trim,10.095,.041,13.80,.022,.080,3.16);

  // Bedroom wall and opening.
  b.put(m.chalk,7.12,1.34,12.19,2.94,2.68,.16);
  b.put(m.chalk,9.95,1.34,12.19,.68,2.68,.16);
  b.put(m.chalk,9.10,2.52,12.20,1.12,.32,.17);
  b.put(m.duskOak,8.53,1.15,12.19,.086,2.30,.208);
  b.put(m.duskOak,9.65,1.15,12.19,.086,2.30,.208);
  b.put(m.duskOak,9.09,2.28,12.19,1.20,.085,.208);
  b.put(m.chalk,10.19,1.34,13.83,.154,2.68,3.29);
  // Bathroom walls with a proper opening off the kitchen; different floor material and threshold.
  b.put(m.porcelain,13.89,.004,6.48,2.63,.027,3.29);
  b.put(m.chalk,13.88,1.34,8.16,2.63,2.68,.155);
  b.put(m.chalk,12.57,1.34,5.65,.175,2.68,1.64);
  b.put(m.chalk,12.57,1.34,7.86,.175,2.68,.54);
  b.put(m.chalk,12.57,2.55,7.02,.17,.27,1.08);
  b.put(m.porcelain,15.17,1.34,6.47,.075,2.67,3.37);
  b.put(m.enamel,14.42,.72,5.52,1.41,.13,.91);
  b.put(m.duskOak,14.43,.40,5.53,1.38,.48,.87);
  b.put(m.clear,14.42,1.47,4.987,1.2,.78,.032);
  b.put(m.bronze,14.42,1.87,5.03,1.19,.04,.05);
  b.put(m.enamel,14.87,.82,7.48,.34,.47,.55);

  // Non-slip porcelain, unbroken inner tread, drain channel and a separate steel-and-glass guard.
  b.put(m.mortar,10.45,-.045,16.34,8.91,.124,1.84);
  for(let i=0;i<18;i++) b.put(m.dark,6.15+i*.501,.0175,16.324,.009,.003,1.642);
  for(const z of [15.832,16.33,16.827]) b.put(m.dark,10.45,.0175,z,8.60,.003,.008);
  b.put(m.dark,10.42,.022,16.975,8.48,.009,.053);
  for(let i=0;i<85;i++) b.put(m.bronze,6.245+i*.099,.028,16.979,.028,.009,.047);
  const railing=m.clear.clone();railing.opacity=.19;railing.roughness=.27;railing.metalness=0;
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
  b.put(m.chalk,10.46,2.55,15.49,9.67,.33,.185);
  b.put(m.clear,7.995,1.21,15.49,4.52,2.37,.029);
  b.put(m.clear,10.88,1.21,15.49,1.28,2.37,.029);
  b.put(m.clear,14.19,1.21,15.49,1.92,2.37,.029);
  for(const xx of [5.73,8.02,10.23,LOGGIA_DOOR.left,LOGGIA_DOOR.right,15.17]) b.put(m.dark,xx,1.22,15.50,.041,2.43,.083);
  b.put(m.dark,13.34,.039,15.51,3.73,.06,.16);
  b.put(m.dark,13.34,2.411,15.51,3.73,.062,.15);
  for(const z of [15.457,15.523]) b.put(m.bronze,13.33,.069,z,3.67,.012,.020);
  b.put(m.duskOak,10.45,2.57,15.26,9.41,.094,.20);
  b.put(m.rug,10.1,.016,10.45,5.54,.012,3.86);
  // Four kitchen bays with panel shadow gaps, integrated countertop & backsplash, range and kick board.
  for(const [x,width] of [[6.57,1.8],[10.93,2.60]]){
    b.put(m.dark,x,.047,5.09,width-.05,.10,.48);
    b.put(m.duskOak,x,.46,5.18,width,.70,.60);
    b.put(m.porcelain,x,.87,5.18,width+.053,.09,.63);
    b.put(m.porcelain,x,1.15,4.90,width+.03,.51,.052);
    b.put(m.duskOak,x,1.76,5.07,width,.61,.37);
    b.put(m.glow,x,1.444,5.20,width*.88,.023,.039);
    for(let i=1;i<Math.round(width/.53);i++){
      const wx=x-width/2+i*width/Math.round(width/.53);
      b.put(m.dark,wx,.51,5.492,.017,.56,.025);
    }
  }
  b.put(m.glassDark,11.66,.928,5.16,.67,.028,.39);
  b.put(m.dark,10.25,.929,5.22,.48,.048,.36);
  b.put(m.bronze,10.30,1.076,5.08,.045,.31,.069);
  // Television reveal, layered oak backing and floating equipment console.
  b.put(m.duskOak,15.17,1.41,10.23,.13,2.57,3.09);
  for(let i=0;i<22;i++) b.put(m.door,15.076,1.40,8.74+i*.139,.055,2.54,.046);
  b.put(m.glassDark,15.008,1.385,10.36,.046,.98,1.79);
  b.put(m.dark,14.974,1.386,10.36,.018,.900,1.69);
  b.put(m.duskOak,14.98,.36,10.36,.45,.32,2.54);
  b.put(m.porcelain,14.98,.528,10.36,.49,.045,2.59);
  b.put(m.glow,14.963,.19,10.34,.019,.029,2.36);
  // Ceiling over the dining space and the quieter indirect light near the glazing.
  for(const x of [6.7,10.5,13.9])b.put(m.glow,x,2.627,9.84,.095,.024,.095);
  b.put(m.warmPelmet,10.42,2.61,14.83,8.83,.085,.16);
  b.put(m.glow,10.42,2.559,14.87,8.53,.035,.033);
}

function realisticFurniture(g:T.Object3D,m:M) {
  // Modular rounded upholstery; seams and separate pillows are visible at close view.
  cushion(g,m.duskOak,6.63,.15,9.89,.88,.22,2.52);
  cushion(g,m.greyLinen,6.66,.38,9.89,1.02,.32,2.52);
  cushion(g,m.greyLinen,6.21,.64,9.89,.23,.63,2.57);
  for(const z of [8.98,9.87,10.77]){
    cushion(g,m.linen,6.75,.57,z,.79,.17,.83);
    cushion(g,m.greyLinen,6.34,.82,z,.28,.36,.81);
  }
  cushion(g,m.greyLinen,6.69,.67,8.69,.96,.34,.18);
  cushion(g,m.greyLinen,6.69,.67,11.08,.96,.34,.18);
  cushion(g,m.leather,6.52,.81,9.21,.23,.34,.42,-.29);
  cushion(g,m.softWhite,6.52,.84,10.41,.23,.37,.39,.18);
  const table=new T.Mesh(new T.CylinderGeometry(.76,.76,.061,32),m.porcelain);
  table.position.set(9.81,.458,9.68);table.scale.z=.57;g.add(table);
  const tableBase=new T.Mesh(new T.CylinderGeometry(.17,.27,.42,20),m.bronze);
  tableBase.position.set(9.81,.22,9.68);g.add(tableBase);
  const dining=cushion(g,m.duskOak,9.86,.78,7.15,1.66,.075,.83);
  dining.receiveShadow=true;
  for(const x of [9.22,10.49])for(const z of [6.86,7.48])block(g,m.dark,x,.38,z,.044,.71,.048);
  clusteredChairs(g,m);
  const vase=new T.Mesh(new T.LatheGeometry([new T.Vector2(.03,0),new T.Vector2(.113,.016),new T.Vector2(.104,.15),new T.Vector2(.049,.21),new T.Vector2(.07,.25),new T.Vector2(.055,.253)],18),m.enamel);
  vase.position.set(10.15,.823,7.22);g.add(vase);
  const bowl=new T.Mesh(new T.SphereGeometry(.115,14,8,0,Math.PI*2,Math.PI/2,Math.PI/2),m.bronze);
  bowl.position.set(9.69,.55,9.68);bowl.scale.y=.44;g.add(bowl);
  // Real occupied room proportions: framed bed, mattress, rolled duvet and two pillow cases.
  cushion(g,m.duskOak,7.26,.21,14.15,2.28,.29,2.13);
  cushion(g,m.greyLinen,7.25,.78,15.12,2.31,.93,.158);
  cushion(g,m.enamel,7.25,.43,14.12,2.14,.25,1.96);
  cushion(g,m.linen,7.25,.588,13.83,2.18,.18,1.45);
  cushion(g,m.greyLinen,7.25,.69,13.26,2.20,.06,.39);
  for(const x of [6.75,7.74]) cushion(g,m.softWhite,x,.69,14.68,.83,.135,.48);
  cushion(g,m.duskOak,8.87,.32,14.82,.66,.46,.54);
  const toilet=new T.Mesh(new T.SphereGeometry(.30,16,10),m.enamel);
  toilet.scale.set(.87,.74,1.19);toilet.position.set(14.45,.37,7.53);g.add(toilet);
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
  for(const cut of [[6.03,6.86],[9.45,10.1],[13.95,14.94]]) curtains(g,m,cut[0],cut[1]);
}

type FurnitureBatch = { geometry:T.BufferGeometry; material:T.Material };
const sharedSuiteFurniture = new WeakMap<M,FurnitureBatch[]>();
function furnitureBatches(m:M) {
  const reusable=sharedSuiteFurniture.get(m);
  if(reusable) return reusable;
  const staging=new T.Group();realisticFurniture(staging,m);staging.updateMatrixWorld(true);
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

function mountSuite(floor:T.Object3D,m:M,u:ResidenceUnit, labelId:string, sharedLamp:T.PointLight, plant:PlaceResidencePlant):SuiteView {
  const group=new T.Group();group.name=`residence-unit-${labelId}`;group.scale.set(u.side,1,u.bank);floor.add(group);
  const pot=LOGGIA_FURNITURE.plant;
  plant(group,"potted_02",(pot.x0+pot.x1)/2,.028,(pot.z0+pot.z1)/2,.83,.62,u.bank*.44+u.side*.31);
  const b=new Batch();
  suiteArchitecture(b,m);
  b.flush(group,false,"residence-suite-static");
  for(const piece of furnitureBatches(m)) group.add(new T.Mesh(piece.geometry,piece.material));
  const door=new T.Group();door.position.set(7.73,0,4.795);group.add(door);
  block(door,m.duskOak,.737,1.126,0,1.472,2.23,.081);
  block(door,m.dark,.059,1.12,-.049,.032,2.10,.018);
  block(door,m.bronze,1.272,1.03,-.072,.205,.043,.086);
  block(group,m.bronze,7.70,1.15,4.791,.054,2.28,.146);
  block(group,m.bronze,9.24,1.15,4.791,.054,2.28,.146);
  block(group,m.bronze,8.46,2.248,4.79,1.59,.05,.146);
  label(floor,labelId,.64,.195,8.48*u.side,2.37,4.666*u.bank,u.bank===1?Math.PI:0);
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
  return {group,door,balcony,lamp:sharedLamp,lampShade};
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
  const steel=m.elevatorMetal, trim=m.elevatorTrim;
  block(car,m.porcelain,0,-.013,-1.76,3.08,.073,3.43);
  for(const x of [-1.39,1.39])block(car,trim,x,.028,-1.76,.033,.012,3.36);
  for(const z of [-3.35,-.20])block(car,trim,0,.028,z,2.75,.012,.028);
  block(car,m.cabinWood,0,1.36,-3.438,3.04,2.70,.092);
  block(car,steel,1.00,1.36,-3.350,.62,2.67,.082);
  block(car,trim,-.34,1.73,-3.373,1.60,1.61,.051);
  block(car,m.cabinGlass,-.34,1.73,-3.341,1.515,1.52,.024);
  block(car,m.cabinPhone,-.34,.43,-3.382,1.61,.85,.051);
  for(const x of [-1.489,1.489]){
    for(const z of [-.71,-1.82,-2.87]){
      block(car,steel,x,1.39,z,.095,2.58,1.037);
      block(car,trim,x*.975,1.39,z+.503,.045,2.55,.023);
    }
    block(car,trim,x*.977,.10,-1.75,.075,.17,3.39);
    block(car,trim,x*.904,.90,-1.81,.071,.051,2.41);
    for(const z of [-2.97,-.67])block(car,trim,x*.942,.90,z,.165,.047,.052);
  }
  block(car,trim,-.34,.89,-3.24,1.55,.046,.073);
  for(const x of [-1.06,.39])block(car,trim,x,.89,-3.29,.051,.045,.16);
  block(car,m.softWhite,0,2.68,-1.76,3.05,.109,3.44);
  block(car,steel,0,2.613,-1.78,2.53,.061,2.68);
  block(car,m.cabinLed,0,2.575,-1.78,2.26,.019,2.45);
  for(const x of [-1.39,1.39])block(car,m.cabinLed,x,2.575,-1.82,.030,.023,2.95);
  return cabinControls(car,m);
}

function landingLiftFinish(floor:T.Group,m:M,id:number) {
  // Polished portals and narrow ribbed bronze header from the hall reference.
  for(const side of [-1,1]){
    block(floor,m.porcelain,side*1.63,1.43,.125,.34,2.79,.25);
    block(floor,m.elevatorTrim,side*1.438,1.37,.265,.050,2.70,.044);
  }
  block(floor,m.elevatorMetal,0,2.74,.245,2.88,.203,.09);
  for(let i=0;i<34;i++)block(floor,m.elevatorTrim,-1.379+i*.0836,2.754,.30,.023,.168,.023);
  block(floor,m.elevatorMetal,1.93,1.38,.286,.23,.56,.059);
  label(floor,id===1?"G":id===25?"R":String(id),.143,.090,1.93,1.55,.319);
  const callGeo=new T.CylinderGeometry(.053,.053,.022,24).rotateX(Math.PI/2);
  const call=new T.Mesh(callGeo,m.elevatorTrim);call.position.set(1.93,1.29,.329);floor.add(call);
  label(floor,"↑",.080,.040,1.93,1.289,.342);
  block(floor,m.elevatorTrim,0,.011,.19,2.66,.032,.24);
}

function swimmingRoof(b:Batch,m:M) {
  b.put(m.tile,0,.01,0,31.92,.18,34.93);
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

export function mountTower(parent:T.Object3D,coordinate:{id:string;x:number;z:number},m:M,software:boolean,plant:PlaceResidencePlant,registerLobby:RegisterResidenceLobby):TowerView {
  const g=new T.Group();g.name=`residence-tower-${coordinate.id}`;g.position.set(coordinate.x,0,coordinate.z);parent.add(g);
  const exterior=new Batch();
  // Recessed slate glazing, alternating structural frames and projecting balcony edges.
  exterior.put(m.mortar,0,.077,0,32.2,.154,35.2);
  // Open the actual shaft bay at Ground. The old rear solid drew across the
  // moving cab even with both doors open, although the player could walk in.
  for(const side of [-1,1]) exterior.put(m.mortar,side*8.90,3.42,-8.89,14.20,6.7,17.20);
  exterior.put(m.mortar,0,3.42,-10.599,3.60,6.7,13.782);
  exterior.put(m.mortar,0,4.88,-1.998,3.60,3.78,3.43);
  for(const s of [-1,1]) exterior.put(m.mortar,13.94*s,3.42,5.67,4.16,6.7,11.38);
  exterior.put(m.dark,0,6.93,0,32.32,.22,35.3);
  exterior.put(m.porcelain,0,3.25,17.95,7.1,.33,2.35);
  exterior.put(m.bronze,0,3.05,18.86,6.92,.087,.10);
  const updateFacade=addResidenceFacade(g,m,software,coordinate.id);
  exterior.put(m.facade,0,76.30,0,32.18,.32,35.18);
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
  for(const level of RESIDENCE_LEVELS) {
    const floor=new T.Group();floor.name=`residence-floor-${level.id}`;floor.position.y=level.y;g.add(floor);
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
      b.put(m.porcelain,0,1.44,-3.71,3.72,2.83,.24);
      b.put(m.porcelain,1.67,1.45,-1.78,.30,2.85,3.67);
      b.put(m.porcelain,-1.67,1.45,-1.78,.30,2.85,3.67);
      b.put(m.porcelain,0,2.94,-1.79,3.67,.19,3.82);
    } else residentialCorridor(b,m);
    b.put(m.porcelain,0,2.86,-.012,3.24,.38,.23);

    b.flush(floor,false,`residence-interior-batch-${level.id}`);
    const left=makeLeaf(floor,m,0,0,.059,-1), right=makeLeaf(floor,m,0,0,.06,1);
    landingLiftFinish(floor,m,level.id);
    const v:InteriorView={landingLeft:left,landingRight:right};
    if(level.id===1) { v.shops=mountRetailPodium(floor,m); lobbyFinishes(floor,interiorMaterials,plant,coordinate.id,registerLobby); }
    if(level.id===25) label(floor,"SKY TERRACE",3.2,.39,0,2.95,0.19);
    if(level.id===12||level.id===24){
      v.units=new Map();
      // One proximity lamp per floor handles active-unit illumination with no per-unit light count.
      const light=new T.PointLight("#ffd1a3",0,7,2);floor.add(light);
      for(const u of RESIDENCE_UNITS) v.units.set(u.id,mountSuite(floor,m,u,`${coordinate.id}${level.id}${u.id}`,light,plant));
    }
    interior.set(level.id,v);
  }
  // The visible cab is physically translated; the player travels on its floor.
  const car=new T.Group();car.name="residence-elevator-cab";g.add(car);
  car.position.y=RESIDENCE_LEVELS[0].y;
  const elevatorText=mountLiftCab(car,m);
  const carLeft=makeLeaf(car,m,0,0,-.12,-1),carRight=makeLeaf(car,m,0,0,-.12,1);
  return {group:g,car,carLeft,carRight,interior,roofLamps:m.glow,elevatorText,updateNight};
}

export function mountResidenceGround(parent:T.Object3D,parcel:CityRect,m:M,software:boolean,register?:(r:CityRect)=>void) {
  const b=new Batch();
  const lights=mountResidencePathLights(parent,parcel,software,register);
  const turf=lights.shadeGround(m.turf,.79);
  const road=lights.shadeGround(m.road,1.15);
  const tile=lights.shadeGround(m.tile,1.22);
  const cover=(r:CityRect,m0:T.Material,y=.041)=>b.put(m0,(r.x0+r.x1)/2,y,(r.z0+r.z1)/2,r.x1-r.x0,.028,r.z1-r.z0);
  cover(parcel,turf);
  for(const r of [
    {x0:190.68,x1:197.82,z0:parcel.z0,z1:47.7},
    {x0:parcel.x0+4,x1:parcel.x0+10,z0:26,z1:141},
    {x0:parcel.x1-10,x1:parcel.x1-4,z0:26,z1:141},
    {x0:parcel.x0+4,x1:parcel.x1-4,z0:24,z1:30},
    {x0:parcel.x0+4,x1:parcel.x1-4,z0:138,z1:144},
  ]) cover(r,road,.074);
  for(const r of [
    {x0:146.4,x1:171.8,z0:70,z1:76.3},
    {x0:224.2,x1:251,z0:129.9,z1:137.8},
    {x0:233.9,x1:249.5,z0:127.0,z1:135.9},
    {x0:192.3,x1:204.5,z0:42.5,z1:49.9},
    {x0:196.3,x1:203,z0:125.5,z1:138},
    {x0:223.9,x1:231.8,z0:111,z1:132},
  ]) cover(r,tile,.09);
  b.flush(parent,false,"residence-approach-batch");
  return lights;
}
