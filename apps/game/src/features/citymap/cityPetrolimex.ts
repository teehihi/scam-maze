import { PETROLIMEX_LOT } from "./cityAuthoredSiteBounds";
export { PETROLIMEX_LOT } from "./cityAuthoredSiteBounds";
import { isPcxPumpSocket } from "./cityPcxStation";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { City, CityRect } from "./cityGen";
import type { CitySurface } from "./citySurface";
import { mountPechonimexCharging } from "./cityPechonimexCharging";
import { mountPechonimexFuel } from "./cityPechonimexFuel";
import type { FuelDepartureHost } from "./cityFuelDeparture";
import { FUEL_DISPENSER_WIDTH, fuelHosePath, fuelPumpOutlet, isActivePumpSocket, makeFuelHose, makeFuelPistol, stowedFuelPistol } from "./cityFuelNozzle";
import { rectHitsRealWorld } from "./realWorldFootprint";
import { FUEL_ISLAND_LAYERS, FUEL_ISLAND_X, FUEL_ISLAND_Z } from "./cityFuelIsland";

/** The first vacant north-side parcel past the authored Đại lộ 3/2 handoff. */
export const PETROLIMEX_ISLAND_X = FUEL_ISLAND_X;
export const PETROLIMEX_PUMP_ROWS = [-1.22, 1.22] as const;
const overlap = (a:CityRect,b:CityRect) => a.x0<b.x1 && a.x1>b.x0 && a.z0<b.z1 && a.z1>b.z0;

export function petrolimexLotClear(city: Pick<City,"buildings"|"water">, surface: Pick<CitySurface,"onSurface">, protectedSolids: readonly CityRect[] = []) {
  const lot=PETROLIMEX_LOT;
  if (rectHitsRealWorld(lot,0) || [...city.buildings,...city.water,...protectedSolids].some(r=>overlap(lot,r))) return false;
  for(let x=lot.x0+.18;x<lot.x1;x+=.75) for(let z=lot.z0+.18;z<lot.z1;z+=.75) {
    if(surface.onSurface(x,z,"asphalt") || surface.onSurface(x,z,"sidewalk")) return false;
  }
  return true;
}

const BRAND="PECHONIMEX", BLUE="#12579f", NAVY="#174577", ORANGE="#ef792a";
function brandTexture(kind:"canopy"|"pylon"|"pump"|"office"|"warning") {
  const c=document.createElement("canvas");
  c.width=kind==="canopy"?1024:kind==="pylon"?384:512;
  c.height=kind==="canopy"?128:kind==="pylon"?768:256;
  const p=c.getContext("2d")!;
  const w=c.width,h=c.height;
  const text=(s:string,x:number,y:number,n:number,color:string,weight=700,maxWidth?:number)=>{
    p.font=`${s===BRAND?"italic ":""}${weight} ${n}px Arial, sans-serif`; p.fillStyle=color; p.textBaseline="middle";p.fillText(s,x,y,maxWidth);
  };
  const mark=(x:number,y:number,scale:number)=>{
    p.save(); p.translate(x,y);p.scale(scale,scale);
    // Approved rounded P with a fuel-drop counter; identical to the preview artwork.
    const emblem = new Path2D("M18 122 39 25 Q41 16 50 16 H95 C123 16 138 30 134 53 C130 75 111 89 87 89 H54 L48 114 Q47 121 40 122 Z M87 29 C84 38 74 44 73 54 C72 63 78 69 86 69 C94 69 101 62 101 54 C101 46 94 37 87 29 Z");
    p.scale(.56,.56);
    p.fillStyle=ORANGE;
    p.fill(emblem,"evenodd");
    p.restore();
  };
  if(kind==="canopy"){
    p.fillStyle=BLUE;p.fillRect(0,0,w,h);
    p.fillStyle=ORANGE;p.fillRect(0,h-19,w,19);
    mark(198,23,.98);text(BRAND,284,58,61,"#fff",800);
  } else if(kind==="pylon"){
    p.fillStyle=NAVY;p.fillRect(0,0,w,h);
    p.fillStyle="#f1f2ed";p.fillRect(0,0,w,360);
    mark(128,44,1.72);text(BRAND,37,195,44,BLUE,800,310);
    text("CỬA HÀNG XĂNG DẦU",32,274,25,BLUE);
    p.fillStyle=ORANGE;p.fillRect(0,344,w,22);
    ["E10 RON 95-III","E5 RON 92-II","DẦU DO"].forEach((s,i)=>{
      p.fillStyle="#17344d";p.fillRect(29,402+103*i,326,75);text(s,50,440+103*i,34,"#fcfdf8",700,284);
    });
  } else if(kind==="pump"){
    p.fillStyle="#e7eae7";p.fillRect(0,0,w,h);
    p.fillStyle="#1f282c";p.fillRect(28,22,456,100);
    p.fillStyle="#a8be98";p.fillRect(72,48,368,53);
    text("LÍT      0.00",108,78,34,"#183122");
    mark(28,130,1.13);text(BRAND,112,172,45,BLUE,800,376);
    p.fillStyle=ORANGE;p.fillRect(0,225,w,31);
  } else if(kind==="office"){
    p.fillStyle="#eef1ec";p.fillRect(0,0,w,h);mark(26,39,1.1);
    text("CỬA HÀNG XĂNG DẦU",113,116,33,BLUE,800);
    text(BRAND,112,178,31,BLUE);
  }else{
    p.fillStyle="#fbf5df";p.fillRect(0,0,w,h);p.fillStyle="#b53b2d";p.fillRect(5,5,w-10,64);
    text("AN TOÀN PCCC",83,41,45,"#fff");text("TẮT MÁY KHI TIẾP NHIÊN LIỆU",28,124,29,"#362621");
    text("KHÔNG HÚT THUỐC",83,194,33,"#b53b2d");
  }
  const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;return texture;
}
function concreteTexture(){
  const c=document.createElement("canvas");c.width=c.height=512;
  const p=c.getContext("2d")!;const d=p.createImageData(512,512);let seed=9127;
  const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  for(let y=0;y<512;y++)for(let x=0;x<512;x++){
    const i=(y*512+x)*4,grain=(rng()-.5)*23+Math.sin(x*.08+Math.sin(y*.06))*2.6;
    const seam=(x<2||y<2||x>509||y>509)?-15:0;
    d.data.set([159+grain+seam,157+grain+seam,148+grain+seam,255],i);
  }
  p.putImageData(d,0,0);
  for(let i=0;i<48;i++){const x=rng()*512,y=rng()*512,r=3+rng()*44;
    const g=p.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,"rgba(53,47,38,.11)");g.addColorStop(1,"rgba(53,47,38,0)");
    p.fillStyle=g;p.fillRect(x-r,y-r,2*r,2*r);
  }
  const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(7,7);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;
}

export function mountCityPetrolimex(parent:T.Object3D, city:City, surface:CitySurface, software:boolean, protectedSolids:readonly CityRect[], register:(solid:CityRect)=>void|(()=>void), departure?:FuelDepartureHost) {
  if(!petrolimexLotClear(city,surface,protectedSolids)) return null;
  const lot=PETROLIMEX_LOT,cx=(lot.x0+lot.x1)/2,cz=(lot.z0+lot.z1)/2;
  const g=new T.Group();g.name="saigon-petrolimex-d32";g.position.set(cx,.148,cz);
  const batch=new Map<T.Material,T.BufferGeometry[]>();
  const mat=(color:string,roughness=.84,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness});
  const blue=mat(BLUE,.54), darkBlue=mat(NAVY,.69), orange=mat(ORANGE,.68), white=mat("#e2e4df"), alloy=mat("#a5aaab",.55,.17);
  const dark=mat("#262b2a",.82), rubber=mat("#1b2020"), wall=mat("#c5bca7"), plinth=mat("#aaa69a");
  const stripe=mat("#dbac42"), red=mat("#a53025"), glass=mat("#294350",.30,.08), interior=mat("#5c6661");
  const fixtures=new T.MeshStandardMaterial({color:"#fff2d3",emissive:"#fff2d3",emissiveIntensity:.30,roughness:.62});
  const label=(kind:Parameters<typeof brandTexture>[0])=>{const map=brandTexture(kind);return new T.MeshStandardMaterial({map,roughness:.72,...(kind==="canopy"||kind==="pylon"?{emissiveMap:map,emissive:"#e5e5e5",emissiveIntensity:.22}:{})});};
  const canopySign=label("canopy"),pumpSign=label("pump"),pylonSign=label("pylon"),officeSign=label("office"),warning=label("warning");
  const add=(geo:T.BufferGeometry,m:T.Material,x:number,y:number,z:number,rx=0,ry=0,rz=0)=>{
    geo.rotateX(rx);geo.rotateY(ry);geo.rotateZ(rz);geo.translate(x,y,z);
    const copy=geo.index?geo.toNonIndexed():geo;if(copy!==geo)geo.dispose();
    const arr=batch.get(m);if(arr)arr.push(copy);else batch.set(m,[copy]);
  };
  const box=(m:T.Material,x:number,y:number,z:number,w:number,h:number,d:number)=>add(new T.BoxGeometry(w,h,d),m,x,y,z);
  const face=(m:T.Material,x:number,y:number,z:number,w:number,h:number,ry=0,rx=0)=>add(new T.PlaneGeometry(w,h),m,x,y,z,rx,ry);
  const cyl=(m:T.Material,x:number,y:number,z:number,r:number,h:number)=>add(new T.CylinderGeometry(r,r,h,software?8:12),m,x,y,z);
  const solid=(x:number,z:number,w:number,d:number)=>register({x0:cx+x-w/2,x1:cx+x+w/2,z0:cz+z-d/2,z1:cz+z+d/2});

  const pavement=new T.MeshStandardMaterial({map:concreteTexture(),roughness:.96});
  face(pavement,0,0,0,lot.x1-lot.x0,lot.z1-lot.z0,0,-Math.PI/2);
  for(const x of [-6.48,-4.21,0,4.21,6.48]) box(plinth,x,.001,1.35,.022,.005,13.9);
  for(const z of [-3.3,0,3.4,6.1]) box(plinth,0,.002,z,16.32,.005,.023);
  // Motorbike-scale forecourt with clear entrance and exit, not a wall across the sidewalk.
  for(const side of [-1,1]){
    const x=side*4.96;
    box(stripe,x,.008,6.5,.10,.009,1.08);
    add(new T.BoxGeometry(.10,.012,.51),stripe,x-.17,.009,6.92,0,-.73*side);
    add(new T.BoxGeometry(.10,.012,.51),stripe,x+.17,.009,6.92,0,.73*side);
    box(dark,side*5.25,.01,7.65,4.25,.021,.14);
    for(let i=0;i<14;i++)box(alloy,side*5.25+(i-6.5)*.29,.024,7.65,.05,.008,.154);
  }
  box(plinth,0,.052,-8.42,16.2,.105,.20);
  for(const x of [-8.02,8.02])box(plinth,x,.048,-1.15,.20,.10,13.9);

  // Cantilevered eaves, a blue face with orange underline, ribbed soffit.
  box(white,0,4.69,-.77,14.65,.11,8.63);
  box(alloy,0,4.37,-.77,14.53,.11,8.51);
  for(const z of [-5.025,3.485]){
    box(blue,0,4.56,z,14.65,.51,.093);box(orange,0,4.30,z,14.65,.10,.106);
  }
  for(const x of [-7.28,7.28]){
    box(blue,x,4.56,-.77,.10,.51,8.63);box(orange,x,4.30,-.77,.108,.10,8.63);
    face(canopySign,x+Math.sign(x)*.057,4.55,-.77,6.1,.49,Math.sign(x)*Math.PI/2);
  }
  face(canopySign,0,4.558,3.539,10.6,.54);
  for(const z of [-4.61,-3.86,-3.11,-2.36,-1.61,-.86,-.11,.64,1.39,2.14,2.89])box(white,0,4.302,z,14.31,.019,.035);
  for(const x of [-4.8,0,4.8])for(const z of [-3.2,1.65])box(fixtures,x,4.287,z,1.44,.031,.26);

  const stowedPistol=makeFuelPistol();
  const nozzleRed=mat("#bc302a",.41,.04);
  g.userData.pumpCount = PETROLIMEX_ISLAND_X.length * PETROLIMEX_PUMP_ROWS.length;
  for(const x of PETROLIMEX_ISLAND_X){
    const z=FUEL_ISLAND_Z;
    FUEL_ISLAND_LAYERS.forEach(({ y,height,width,depth },i) =>
      box([plinth,stripe,white][i],x,y,z,width,height,depth));
    cyl(blue,x,2.35,z,.20,3.92);box(darkBlue,x,.52,z,.46,.66,.49);
    box(alloy,x,4.26,z,.63,.10,.63);
    solid(x,z,.46,.49);
    // Dispensers: chamfered housing, screen, logo, recessed sides and hanging hoses.
    for(const row of PETROLIMEX_PUMP_ROWS){
      const zz=z+row;
      box(darkBlue,x,.57,zz,1.04,.73,.56);
      box(white,x,1.35,zz,1.07,.87,.590);
      box(orange,x,1.79,zz,FUEL_DISPENSER_WIDTH,.08,.62);
      face(pumpSign,x,1.374,zz+.298,1.01,.71);
      face(pumpSign,x,1.374,zz-.299,1.01,.71,Math.PI);
      box(dark,x,.829,zz,1.04,.046,.598);
      solid(x,zz,FUEL_DISPENSER_WIDTH,.63);
      for(const s of [-1,1] as const){
        box(dark,x+s*.543,1.27,zz,.021,.56,.28);
        const outlet=fuelPumpOutlet(x,zz,s);
        add(new T.CylinderGeometry(.028,.028,.036,8),alloy,outlet.x,outlet.y,outlet.z,0,0,Math.PI/2);
        if(isActivePumpSocket(x,zz,s)||isPcxPumpSocket(x,zz,s)) continue;
        const pistol=stowedFuelPistol(x,zz,s);
        add(stowedPistol.red.clone().applyMatrix4(pistol.matrix),nozzleRed,0,0,0);
        add(stowedPistol.steel.clone().applyMatrix4(pistol.matrix),alloy,0,0,0);
        add(stowedPistol.black.clone().applyMatrix4(pistol.matrix),rubber,0,0,0);
        add(makeFuelHose(fuelHosePath(outlet,pistol,new T.Vector3(s,0,0),false),software),rubber,0,0,0);
      }
    }
    for(const d of [-1.98,1.98]){
      cyl(stripe,x,.55,z+d,.087,.71);cyl(dark,x,.67,z+d,.09,.14);cyl(alloy,x,.924,z+d,.09,.04);
      solid(x,z+d,.18,.18);
    }
  }

  Object.values(stowedPistol).forEach(geometry=>geometry.dispose());

  // Back office, lit service windows and sliding glass door. It is scenic, not an enterable store.
  box(wall,1.15,1.37,-6.69,11.85,2.73,3.43);solid(1.15,-6.69,11.85,3.43);
  box(blue,1.15,2.82,-6.66,12.13,.29,3.70);
  box(white,1.15,2.995,-6.66,12.21,.09,3.71);
  box(orange,1.15,2.66,-4.77,12.13,.065,.045);
  const officeZ=-4.94;
  for(const x of [-3.08,-1.42,.24,1.90,3.56]){
    box(darkBlue,x,1.25,officeZ,1.56,1.84,.105);
    box(glass,x,1.28,officeZ+.06,1.36,1.64,.023);
    box(interior,x,1.57,officeZ+.078,1.24,.08,.02);
    box(alloy,x+.66,1.25,officeZ+.088,.043,1.71,.025);
    box(alloy,x-.64,.61,officeZ+.094,.10,.32,.025);
  }
  face(officeSign,4.96,1.66,officeZ+.09,2.07,1.01);
  face(warning,-5.77,1.52,-4.8,1.42,.71);
  box(red,-5.77,.56,-4.51,1.01,.85,.25);solid(-5.77,-4.51,1.01,.25);
  for(const x of [-6.06,-5.65]){
    cyl(red,x,.71,-4.30,.103,.52);cyl(dark,x,1.0,-4.30,.078,.055);
  }

  const signX=6.93,signZ=5.54;
  box(plinth,signX,.125,signZ,1.52,.248,.74);solid(signX,signZ,1.52,.74);
  box(darkBlue,signX,1.76,signZ,1.36,3.27,.265);
  face(pylonSign,signX,1.87,signZ+.135,1.21,2.90);
  face(pylonSign,signX,1.87,signZ-.136,1.21,2.90,Math.PI);

  for(const [m,geos] of batch){
    const joined=mergeGeometries(geos,false);geos.forEach(v=>v.dispose());if(!joined)continue;
    joined.computeBoundingSphere();
    const mesh=new T.Mesh(joined,m);
    mesh.receiveShadow=!software&&m!==fixtures;
    mesh.castShadow=!software&&m!==pavement&&m!==fixtures;
    g.add(mesh);
  }
  parent.add(g);
  const charging = mountPechonimexCharging(parent, city, surface, software, protectedSolids, register);
  const fuel = mountPechonimexFuel(g, software, register, departure);
  return {
    root:g,
    update:(night:number,cameraX?:number,cameraZ?:number,dt?:number)=>{
      fuel.update(night,cameraX,cameraZ,dt);
      charging?.update(night);
      fixtures.emissiveIntensity=.30+night*1.85;
      canopySign.emissiveIntensity=.22+night*.72;
      pylonSign.emissiveIntensity=.22+night*.55;
    },
    dispose:()=>{
      fuel.dispose();
      charging?.dispose();
      for(const o of g.children){if(o instanceof T.Mesh)o.geometry.dispose();}
      for(const m of batch.keys()){
        if(m instanceof T.MeshStandardMaterial){m.map?.dispose();}
        m.dispose();
      }
      g.removeFromParent();
    },
  };
}
