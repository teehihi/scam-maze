import type { StageCityAsset } from "./cityAssetReveal";
import { mountPoolApproachLights, mountPoolWalk } from "./cityResidenceAccess";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";
import type { CityRect } from "./cityGen";
import { garageRampY, RESIDENCE_GARAGE as G, RESIDENCE_GARAGE_CARS, RESIDENCE_POOL as P, RESIDENCE_POOL_ENTRY as ENTRY, RESIDENCE_POOL_SOLIDS, planResidenceDriveway } from "./cityResidenceAmenitiesPlan";
import { VEHICLES } from "./cityShowroom";
import { GARAGE_STRIP_COLUMNS, GARAGE_STRIP_ROWS, garageFinishes } from "./cityResidenceGarageMaterials";
import { residenceSign, type residenceMaterials } from "./cityResidenceVisual";
import type { PlaceResidencePlant } from "./cityResidencePlants";
import { growPoolOutline, poolEntryStairs, poolGroundGeometry, poolOutlineShape, poolWestOpenRing } from "./cityResidencePoolShape";
import { mountPoolSplash } from "./cityResidencePoolSplash";
import { mountPoolIslands } from "./cityResidencePoolIslands";
import { mountResidencePoolWater } from "./cityResidencePoolWater";
import { mountResidencePoolFurnishing } from "./cityResidencePoolFurnishing";

type Materials=ReturnType<typeof residenceMaterials>;
type Piece=[x:number,y:number,z:number,w:number,h:number,d:number,yaw?:number];
const mark=(color:string)=>new T.MeshBasicMaterial({color});
const ASSET=`${import.meta.env.BASE_URL}assets/`;
const unitBox=new T.BoxGeometry();
const center=(r:CityRect)=>[(r.x0+r.x1)/2,(r.z0+r.z1)/2] as const;
function batch(root:T.Object3D,name:string,material:T.Material,pieces:Piece[],geo:T.BufferGeometry=unitBox) {
  if(!pieces.length)return;
  const mesh=new T.InstancedMesh(geo,material,pieces.length),obj=new T.Object3D();
  for(const [i,[x,y,z,w,h,d,yaw=0]] of pieces.entries()){
    obj.position.set(x,y,z);obj.scale.set(w,h,d);obj.rotation.y=yaw;
    obj.updateMatrix();mesh.setMatrixAt(i,obj.matrix);
  }
  mesh.computeBoundingSphere();mesh.name=name;root.add(mesh);
}
function sign(root:T.Object3D,message:string,x:number,y:number,z:number,w:number,h:number,yaw=0,ink="#eadccb") {
  const label=residenceSign(message,w,h,ink,"#222d2a");
  label.mesh.position.set(x,y,z);label.mesh.rotation.y=yaw;root.add(label.mesh);
}
function flat(root:T.Object3D,name:string,rect:CityRect,y:number,material:T.Material,meters=0){
  const [x,z]=center(rect),w=rect.x1-rect.x0,d=rect.z1-rect.z0;
  const geo=new T.PlaneGeometry(w,d).rotateX(-Math.PI/2),uv=geo.getAttribute("uv");
  if(meters>0)for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*w/meters,uv.getY(i)*d/meters);
  const obj=new T.Mesh(geo,material);
  obj.position.set(x,y,z);obj.name=name;root.add(obj);
  return obj;
}
function steelLadder(root:T.Object3D,x:number,z:number,m:T.Material,yaw=0){
  const group=new T.Group();group.position.set(x,.16,z);group.rotation.y=yaw;root.add(group);
  const rails:T.BufferGeometry[]=[];
  for(const lx of [-.27,.27]){
    const c=new T.CatmullRomCurve3([
      new T.Vector3(lx,-.35,-.14),new T.Vector3(lx,.28,-.14),new T.Vector3(lx,.66,-.02),
      new T.Vector3(lx,.66,.27),new T.Vector3(lx,.27,.48),new T.Vector3(lx,.04,.48),
    ]);
    rails.push(new T.TubeGeometry(c,16,.027,6,false));
  }
  for(let i=0;i<3;i++)rails.push(new T.CylinderGeometry(.022,.022,.55,8).rotateZ(Math.PI/2).translate(0,-.27+i*.20,-.14));
  const merged=mergeGeometries(rails);rails.forEach(g=>g.dispose());
  if(merged)group.add(new T.Mesh(merged,m));
}

function* prepareGroundPool(parent:T.Object3D,m:Materials,software:boolean,register:(r:CityRect)=>void,stage?:StageCityAsset,lowPoolDetail=false){
  const root=new T.Group();root.name="residence-malibu-ground-pools";parent.add(root);
  const {deck,main,kids}=P;
  const cheaperPool = software || lowPoolDetail;
  const shell=m.lobbyWalk.clone();shell.color.set("#f0e9da");
  shell.envMapIntensity=.29;shell.roughness=.71;shell.clearcoat=.07;
  const paver=m.mortar.clone();paver.color.set("#dedad0");paver.roughness=.74;
  const poolPosts=mountPoolApproachLights(root,paver,cheaperPool,register,stage);
  let complete=false;
  try {
  mountPoolWalk(root,paver,shell);
  const deckShape=poolOutlineShape({...deck,radius:0},[main]);
  const terrace=new T.Mesh(poolGroundGeometry(deckShape,5.7),paver);
  terrace.position.y=.19;terrace.name="residence-pool-limestone-deck";
  terrace.receiveShadow=!software;root.add(terrace);
  yield;
  const fascia=m.lobbyDarkMarble.clone();fascia.color.set("#91ada6");fascia.roughness=.59;fascia.clearcoat=.08;
  // Local spill on the submerged ceramic only; exterior limestone/walks keep their own material.
  const poolWallBounce={value:0};
  fascia.customProgramCacheKey=()=>"residence-pool-inner-wall-bounce-v1";
  fascia.onBeforeCompile=shader=>{
    shader.uniforms.sxWaterWallBounce=poolWallBounce;
    shader.vertexShader=shader.vertexShader
      .replace("#include <common>","#include <common>\nvarying float sxPoolWallY;")
      .replace("#include <project_vertex>","#include <project_vertex>\nsxPoolWallY=(modelMatrix*vec4(transformed,1.0)).y;");
    shader.fragmentShader=shader.fragmentShader
      .replace("#include <common>","#include <common>\nvarying float sxPoolWallY; uniform float sxWaterWallBounce;")
      .replace("#include <opaque_fragment>",`
        float sxWaterEdge=smoothstep(.17,.31,sxPoolWallY)*(1.0-smoothstep(.345,.432,sxPoolWallY));
        outgoingLight+=diffuseColor.rgb*vec3(.27,.79,1.0)*sxWaterEdge*sxWaterWallBounce;
        #include <opaque_fragment>`);
  };
  const updateWater=mountResidencePoolWater(root,[main,kids],cheaperPool);
  const ladderSteel=new T.MeshStandardMaterial({color:"#c5cdd0",metalness:.68,roughness:.28,envMapIntensity:.85});
  const ring=(r:typeof main,outer:number,inner:number,h:number,y:number,bevel=0)=>{
    const o=growPoolOutline(r,outer),i=growPoolOutline(r,inner);
    const profile=poolWestOpenRing(o,i,ENTRY.z-ENTRY.halfWidth,ENTRY.z+ENTRY.halfWidth);
    const g=new T.ExtrudeGeometry(profile,{
      depth:h,bevelEnabled:bevel>0,bevelThickness:bevel,bevelSize:bevel,bevelSegments:2,curveSegments:7,
    }).rotateX(-Math.PI/2).translate(0,y,0);
    // Pale finish keeps a physical scale on the horizontal coping.
    const pos=g.getAttribute("position"),uv=g.getAttribute("uv"),normal=g.getAttribute("normal");
    for(let i=0;i<uv.count;i++){
      const vertical=Math.abs(normal.getY(i))<.7;
      uv.setXY(i,(vertical?(Math.abs(normal.getX(i))>.55?pos.getZ(i):pos.getX(i)):pos.getX(i))*.61,
        (vertical?pos.getY(i):pos.getZ(i))*.61);
    }
    return g;
  };
  const rims=[
    ring(main,.238,.002,.23,.18,.017),
    ring(main,.275,-.021,.074,.377,.024),
  ];
  const walls=[ring(main,.003,-.035,.338,.035)];
  const shelfRim=[ring(kids,.235,-.018,.169,.193,.018)];
  const grates=[poolGroundGeometry(poolWestOpenRing(growPoolOutline(main,.402),growPoolOutline(main,.349),
    ENTRY.z-ENTRY.halfWidth,ENTRY.z+ENTRY.halfWidth)).translate(0,.201,0)];
  for(const [geometries,name,material] of [
    [rims,"residence-pool-coping",shell],[walls,"residence-pool-ceramic-edge",fascia],
    [shelfRim,"residence-pool-sun-shelf-coping",shell],[grates,"residence-pool-overflow-drain",m.dark],
  ] as const){
    const geometry=mergeGeometries(geometries);
    geometries.forEach(g=>g.dispose());
    if(geometry){const edge=new T.Mesh(geometry,material);edge.name=name;edge.receiveShadow=!software;root.add(edge);}
  }
  yield;
  const stepTrim=fascia.clone();stepTrim.color.set("#688e88");stepTrim.roughness=.66;
  const entry=new T.Mesh(poolEntryStairs(main,kids,ENTRY),[paver,stepTrim]);
  entry.name="residence-pool-shelf-entry";entry.receiveShadow=!software;root.add(entry);
  steelLadder(root,242.68,61.87,ladderSteel,-Math.PI/2);
  mountPoolIslands(root,shell,software);
  const updateSplash=mountPoolSplash(root,software);
  const updateFurnishing=mountResidencePoolFurnishing(root,register,software,stage,cheaperPool);
  sign(root,"HỒ BƠI  ·  SÔNG XANH",237.1,1.30,40.6,4.35,.50,0);
  batch(root,"residence-pool-plinth",shell,[[237.1,.66,40.87,4.66,1.32,.33]]);
  for(const s of RESIDENCE_POOL_SOLIDS)register(s);
  complete=true;
  return {root,dispose:poolPosts.dispose,prefetch(distance:number,height:number){poolPosts.prefetch(distance,height);updateFurnishing(distance,height);},update(t:number,dark:number,distance:number,sun?:T.Vector3,cloud?:number){updateWater(t,dark,sun,cloud);poolWallBounce.value=.072*(1-dark)+.023;poolPosts.update(dark,sun?.y,cloud);updateSplash(t,dark,distance);}};
  } finally { if(!complete)poolPosts.dispose(); }
}

function* prepareGarage(parent:T.Object3D,m:Materials,software:boolean,stage?:StageCityAsset){
  const area=new T.Group();area.name="residence-basement-portal";parent.add(area);
  const root=new T.Group();root.name="residence-basement-b1";area.add(root);
  const {box,ramp,y}=G;
  const [cx,cz]=center(box),[tx,tz]=center(ramp), width=ramp.x1-ramp.x0;
  const finish=garageFinishes(software);
  const cement=finish.retaining;
  const rampMaterial=finish.ramp;
  // Preserve authored clearances and every collision rectangle. The blue-green
  // coatings identify only parking bays, with dark concrete in the vehicle aisle.
  flat(root,"residence-b1-ground",box,y,finish.floor,2.46);
  flat(root,"residence-b1-west-coated-bays",{x0:box.x0+.46,x1:145.45,z0:box.z0+.47,z1:box.z1-.46},y+.003,finish.bay,2.46);
  flat(root,"residence-b1-east-coated-bays",{x0:161.75,x1:box.x1-.46,z0:box.z0+.47,z1:box.z1-.46},y+.003,finish.bay,2.46);
  // Keep tile scale in world metres even on a 35 m long cast wall. Baking
  // transformed boxes prevents the photoscan stretching around instanced slabs.
  const masonry=(dst:T.Object3D,name:string,material:T.Material,rows:Piece[],pitch=2.45)=>{
    const geometry=rows.map(([x,py,z,w,h,d])=>{
      const g=new T.BoxGeometry(w,h,d).translate(x,py,z),pos=g.getAttribute("position");
      const normal=g.getAttribute("normal"),uv=g.getAttribute("uv");
      for(let i=0;i<uv.count;i++){
        const nx=normal.getX(i),ny=normal.getY(i);
        const u=Math.abs(nx)>.5?-Math.sign(nx)*pos.getZ(i):pos.getX(i);
        const v=Math.abs(ny)>.5?-Math.sign(ny)*pos.getZ(i):pos.getY(i);
        uv.setXY(i,u/pitch,v/pitch);
      }
      return g;
    });
    const merged=mergeGeometries(geometry);geometry.forEach(g=>g.dispose());
    if(!merged)return;
    const out=new T.Mesh(merged,material);out.name=name;dst.add(out);
  };
  masonry(root,"residence-b1-architectural-concrete",finish.structure,[
    [cx,-.17,cz,box.x1-box.x0,.17,box.z1-box.z0],
    [box.x0+.24,-1.41,cz,.47,2.75,box.z1-box.z0],[box.x1-.24,-1.41,cz,.47,2.75,box.z1-box.z0],
    [cx,-1.41,box.z0+.24,box.x1-box.x0,2.75,.47],
    [(box.x0+ramp.x0)/2,-1.41,box.z1-.22,ramp.x0-box.x0,2.75,.44],
    [(box.x1+ramp.x1)/2,-1.41,box.z1-.22,box.x1-ramp.x1,2.75,.44],
    ...[145.52,160.31].map(x=>[x,-.285,cz,.71,.17,box.z1-box.z0-.93] as Piece),
  ],2.9);
  masonry(root,"residence-b1-painted-supports",finish.postPaint,[91.9,103.2,113.6].flatMap(z=>
    [145.52,160.31].map(x=>[x,-1.39,z,.60,2.70,.80] as Piece)),1.45);
  const ribbon:Piece[]=[
    [box.x0+.48,y+.35,cz,.019,.70,box.z1-box.z0-.71],
    [box.x1-.48,y+.35,cz,.019,.70,box.z1-box.z0-.71],
    [cx,y+.35,box.z0+.48,box.x1-box.x0-.72,.70,.019],
  ];
  masonry(root,"residence-b1-painted-wall-ribbon",finish.wallBand,ribbon,2.75);
  batch(root,"residence-b1-wall-traffic-keyline",finish.whiteLine,ribbon.map(([x,_py,z,w,_h,d])=>[x,y+.72,z,w,.035,d]));
  yield;
  // Long precast/steel services stay on the bay side, outside the headroom over
  // the main lane. Expansion joints and tie spacing break up the planar ceiling.
  const ducts:Piece[]=[],ductJoints:Piece[]=[],pipes:Piece[]=[],clips:Piece[]=[],slabJoints:Piece[]=[];
  const run=box.z1-box.z0-.96;
  for(const x of [143.12,164.64]){
    ducts.push([x,-.294,cz,.67,.14,run]);
    pipes.push([x+.52,-.34,cz,.049,.049,run]);
    for(let z=box.z0+2;z<box.z1-1;z+=3.1){
      ductJoints.push([x,-.303,z,.686,.162,.022]);
      clips.push([x+.52,-.306,z,.071,.118,.024]);
    }
  }
  for(let z=box.z0+3;z<box.z1-.7;z+=4.7){
    slabJoints.push([cx,-.256,z,box.x1-box.x0-.96,.007,.021]);
  }
  batch(root,"residence-b1-galvanized-ventilation-runs",finish.duct,ducts);
  batch(root,"residence-b1-duct-flanges",finish.joint,ductJoints);
  const services=new T.CylinderGeometry(.5,.5,1,software?6:10).rotateX(Math.PI/2);
  batch(root,"residence-b1-fire-sprinkler-runs",finish.sprinkler,pipes,services);
  batch(root,"residence-b1-service-suspension",finish.duct,clips);
  batch(root,"residence-b1-ceiling-panel-joints",finish.joint,slabJoints);
  // Profiled concrete ramp and integral slabs use the same analytic heights as the physics.
  const rp:number[]=[],uv:number[]=[];
  for(let i=0;i<36;i++){
    const za=ramp.z0+(ramp.z1-ramp.z0)*i/36,zb=ramp.z0+(ramp.z1-ramp.z0)*(i+1)/36;
    for(const [x,z] of [[ramp.x0,za],[ramp.x0,zb],[ramp.x1,zb],[ramp.x0,za],[ramp.x1,zb],[ramp.x1,za]]){
      rp.push(x,garageRampY(z)-.008,z);uv.push(x/2.46,z/2.46);
    }
  }
  const rg=new T.BufferGeometry();
  rg.setAttribute("position",new T.Float32BufferAttribute(rp,3));rg.setAttribute("uv",new T.Float32BufferAttribute(uv,2));rg.computeVertexNormals();
  const incline=new T.Mesh(rg,rampMaterial);incline.name="residence-garage-concrete-ramp";area.add(incline);
  const railing:T.BufferGeometry[]=[];
  for(const q of [-1,1]){
    const x=tx+q*(width/2+.20),z=ramp.z1-2.25,yWall=.335;
    masonry(area,"residence-garage-ramp-retaining-walls",cement,[[x,-1.30,tz,.39,3.17,ramp.z1-ramp.z0]],2.9);
    batch(area,"residence-garage-ramp-safety-kerb",m.bronze,[[x,.443,tz,.39,.18,ramp.z1-ramp.z0]]);
    for(let zz=ramp.z0+.22;zz<ramp.z1;zz+=2.2)railing.push(new T.CylinderGeometry(.019,.031,.55,8).translate(x,.773,zz));
    railing.push(new T.CylinderGeometry(.027,.027,ramp.z1-ramp.z0,8).rotateX(Math.PI/2).translate(x,1.038,tz));
    sign(area,q<0?"LỐI VÀO B1":"CHIỀU CAO 2,45 M",x,yWall+1.20,z,2.08,.26);
  }
  const railGeo=mergeGeometries(railing);railing.forEach(g=>g.dispose());
  if(railGeo)area.add(new T.Mesh(railGeo,m.elevatorTrim));
  const lamp=m.cabinLed.clone();lamp.color.set("#e5eced");lamp.emissive.set("#e6f6ff");lamp.emissiveIntensity=2.24;
  const fixtures:Piece[]=[],stripes:Piece[]=[],headers:Piece[]=[],stops:Piece[]=[];
  for(const x of GARAGE_STRIP_COLUMNS)for(const z of GARAGE_STRIP_ROWS){
    fixtures.push([x,-.275,z,1.94,.036,.103]);headers.push([x,-.252,z,2.00,.047,.144]);
  }
  const dashPosition:number[]=[],dashUV:number[]=[];
  for(let i=2;i<18;i++){
    const z=ramp.z0+i*1.065,gx=tx-.02,za=z-.27,zb=z+.27,l=gx-.047,r=gx+.047;
    for(const [mx,mz] of [[l,za],[l,zb],[r,zb],[l,za],[r,zb],[r,za]]){
      dashPosition.push(mx,garageRampY(mz)+.004,mz);dashUV.push(mx,mz);
    }
  }
  const rampPaintGeo=new T.BufferGeometry();
  rampPaintGeo.setAttribute("position",new T.Float32BufferAttribute(dashPosition,3));
  rampPaintGeo.setAttribute("uv",new T.Float32BufferAttribute(dashUV,2));rampPaintGeo.computeVertexNormals();
  const rampPaint=new T.Mesh(rampPaintGeo,new T.MeshStandardMaterial({color:"#e0b252",roughness:.86}));
  rampPaint.name="residence-b1-ramp-paint";area.add(rampPaint);
  const joints:Piece[]=[],dashes:Piece[]=[],crosswalk:Piece[]=[];
  for(let i=0;i<14;i++){
    const z=84.9+i*2.42;
    for(const side of [-1,1]){
      stripes.push([side<0?143.24:166.21,y+.014,z,4.48,.009,.058]);
      stops.push([side<0?141.8:167.7,y+.052,z+1.19,.143,.096,1.27]);
    }
  }
  for(let z=86.5;z<=117;z+=3.4)dashes.push([tx,y+.012,z,.071,.007,1.31]);
  for(let z=86.9;z<117;z+=5.7)joints.push([cx,y+.007,z,box.x1-box.x0-.96,.004,.019]);
  for(const x of [145.53,161.72])joints.push([x,y+.007,cz,.024,.004,box.z1-box.z0-.96]);
  for(let x=146.6;x<155.4;x+=.56)crosswalk.push([x,y+.015,115.83,.26,.008,1.05]);
  for(const z of [92.7,105.1])for(const dx of [-1,1]){
    dashes.push([tx+dx*1.91,y+.013,z,.122,.008,.87],[tx+dx*1.91-.145,y+.013,z+.47*dx,.092,.008,.38,Math.PI*.28*dx],
      [tx+dx*1.91+.145,y+.013,z+.47*dx,.092,.008,.38,-Math.PI*.28*dx]);
  }
  batch(root,"residence-b1-fixture-housing",m.dark,headers);
  batch(root,"residence-b1-warm-ceiling-lights",lamp,fixtures);
  batch(root,"residence-b1-parking-bays",finish.whiteLine,stripes);
  batch(root,"residence-b1-wheel-stops",m.dark,stops);
  batch(root,"residence-b1-slab-expansion-joints",finish.joint,joints);
  batch(root,"residence-b1-pedestrian-crossing",finish.whiteLine,crosswalk);
  batch(root,"residence-b1-lane-centre",finish.stripe,dashes);
  yield;
  const columnPaint:Piece[]=[],guards:Piece[]=[],reflectors:Piece[]=[];
  for(const [row,z] of [91.9,103.2,113.6].entries())for(const [bank,x] of [145.52,160.31].entries()){
    columnPaint.push([x,y+.60,z,.608,1.19,.807]);
    for(const a of [-1,1])for(const b of [-1,1]){
      guards.push([x+a*.296,y+.31,z+b*.367,.024,.613,.085],[x+a*.266,y+.31,z+b*.398,.077,.613,.024]);
      for(const h of [.23,.48]){
        reflectors.push([x+a*.308,y+h,z+b*.367,.008,.054,.065],[x+a*.266,y+h,z+b*.411,.063,.054,.008]);
      }
    }
    const id=`B1 · ${bank===0?"A":"B"}0${row+1}`;
    sign(root,id,x,y+1.46,z+.404,.53,.215);
    sign(root,id,x,y+1.46,z-.404,.53,.215,Math.PI);
  }
  masonry(root,"residence-b1-pillar-bands",finish.wallBand,columnPaint,1.45);
  batch(root,"residence-b1-pillar-corner-protectors",finish.joint,guards);
  batch(root,"residence-b1-pillar-high-vis",finish.stripe,reflectors);
  // Channel drain is flush with the ramp throat, not a lip in the car path.
  const drainZ=ramp.z1-.32,drainY=garageRampY(drainZ);
  batch(area,"residence-b1-throat-drain",m.dark,[[tx,drainY+.003,drainZ,width-.20,.009,.115]]);
  batch(area,"residence-b1-throat-drain-slots",cement,Array.from({length:71},(_,i)=>[tx-3.85+i*.11,drainY+.009,drainZ,.019,.005,.074]));
  sign(root,"B1  ·  KHU ĐỖ XE",tx,-.94,box.z0+.49,4.40,.60);
  sign(root,"LỐI RA  ↑",tx,-.85,box.z1-.48,2.38,.42,Math.PI);
  sign(root,"B1  /  DÃY A",box.x0+.489,-1.64,96.8,3.33,.45,Math.PI/2);
  sign(root,"B1  /  DÃY B",box.x1-.489,-1.64,106.8,3.33,.45,-Math.PI/2);
  sign(area,"HẦM XE B1",tx,2.712,ramp.z1-1.883,5.27,.315);
  batch(area,"residence-garage-clearance-portal",m.dark,[
    [ramp.x0-.20,1.47,ramp.z1-2.08,.29,2.60,.28],
    [ramp.x1+.20,1.47,ramp.z1-2.08,.29,2.60,.28],
    [tx,2.74,ramp.z1-2.08,8.79,.298,.37],
  ]);
  // One anchored room light for moving GLTF materials; structural light is baked.
  const pl=new T.PointLight("#e6eeed",48,20,2);root.add(pl);pl.visible=false;
  pl.position.set(151.34,-.286,103.50);
  let requested=false;
  function bringCars(){
    requested=true;
    const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    for(const [key,indices] of [["vf5",[0,5]],["vf3-white",[1,3]],["vf3-red",[2,4]]] as const){
      const model=VEHICLES[key],file=model.file;
      void loader.loadAsync(`${ASSET}saigon/showroom/${file}`).then(({scene})=>{
        if(!area.parent?.parent){disposeScene(scene);return;}
        // Match the hand-authored alignment and real scale used by the showroom.
        if(key==="vf3-white")scene.rotation.set(-Math.PI/2,-Math.PI/2,0,"YXZ");
        const bounds=new T.Box3().setFromObject(scene,true),size=bounds.getSize(new T.Vector3()),c=bounds.getCenter(new T.Vector3());
        if(Math.min(size.x,size.y,size.z)<.001){disposeScene(scene);return;}
        const normal=new T.Group();
        normal.scale.set(model.width/size.x,model.height/size.y,model.length/size.z);
        normal.position.set(-c.x*normal.scale.x,-bounds.min.y*normal.scale.y,-c.z*normal.scale.z);
        normal.add(scene);
        const fleet = new T.Group();
        for(const i of indices){
          const [x,z]=RESIDENCE_GARAGE_CARS[i];
          const car=new T.Group();car.name="residence-b1-resident-vehicle";car.position.set(x,y+.012,z);
          car.rotation.y=x<tx?Math.PI/2:-Math.PI/2;
          car.add(normal.clone(true));fleet.add(car);
        }
        const discard = () => disposeScene(fleet);
        const publish = () => area.parent?.parent ? root.add(fleet) : discard();
        if (stage) stage(fleet, publish, discard);
        else publish();
      }).catch(error=>console.warn("[residence] Garage vehicle unavailable",file,error));
    }
  }
  return {root:area,update(_night:number,camera:T.Vector3){
    const dx=Math.max(box.x0-camera.x,0,camera.x-box.x1),dz=Math.max(box.z0-camera.z,0,camera.z-ramp.z1);
    area.visible=Math.hypot(dx,dz)<(software?67:108);
    root.visible=area.visible&&camera.y<4.3&&Math.hypot(dx,dz)<24;
    pl.visible=root.visible&&camera.y<1.22;
    const approachingRamp=camera.y<5&&camera.z>=ramp.z0-12&&camera.z<=ramp.z1+28
      &&camera.x>=ramp.x0-16&&camera.x<=ramp.x1+16;
    if(!requested&&(approachingRamp||root.visible&&camera.y<.50&&dx===0&&dz===0))bringCars();
  }};
}

function mountResidenceDriveMarkings(parent:T.Object3D,parcel:CityRect){
  const group=new T.Group();group.name="residence-driveway-paint";parent.add(group);
  const dashes:Piece[]=[],crossing:Piece[]=[];
  const paint=mark("#d7c7a2");
  const roads=planResidenceDriveway(parcel);
  const mid=(a:number,b:number)=>(a+b)/2;
  const parkCrossingZ=72.6;
  const horizontal=(min:number,max:number,z:number,skip?:readonly [number,number])=>{
    for(let x=min+1.1;x+1.1<max;x+=4.1) {
      if(skip && x+1.3>skip[0] && x-1.3<skip[1])continue;
      dashes.push([x,.091,z,2.18,.005,.07]);
    }
  };
  horizontal(roads.west.x1,roads.park.x0,mid(roads.north.z0,roads.north.z1));
  horizontal(roads.park.x1,roads.gate.x0,mid(roads.north.z0,roads.north.z1));
  horizontal(roads.west.x1,roads.park.x0,mid(roads.south.z0,roads.south.z1),[roads.garage.x0,roads.garage.x1]);
  for(const leg of [roads.west,roads.park]) {
    for(let z=roads.north.z1+1.8;z<roads.south.z0-1.4;z+=4.1) {
      if(leg===roads.park && Math.abs(z-parkCrossingZ)<2.4)continue;
      dashes.push([mid(leg.x0,leg.x1),.091,z,.071,.005,2.28]);
    }
  }
  for(let z=parcel.z0+5.6;z<roads.north.z0-.7;z+=2.3)dashes.push([mid(roads.gate.x0,roads.gate.x1),.095,z,.085,.005,1.05]);
  for(let x=roads.park.x0+.44;x<roads.park.x1-.21;x+=.67)crossing.push([x,.101,parkCrossingZ,.40,.006,1.86]);
  for(let x=roads.garage.x0+.80;x<roads.garage.x1-.5;x+=.69)crossing.push([x,.101,139.44,.41,.006,1.08]);
  batch(group,"residence-driveway-centerlines",paint,dashes);
  batch(group,"residence-driveway-crosswalk-safety",mark("#d9d8cc"),crossing);
}

export function mountResidenceAmenities(parent:T.Object3D,parcel:CityRect,m:Materials,software:boolean,plant:PlaceResidencePlant,register:(r:CityRect)=>void,stage?:StageCityAsset,lowPoolDetail=false) {
  const work=prepareResidenceAmenities(parent,parcel,m,software,plant,register,stage,lowPoolDetail);
  for(;;){const next=work.next();if(next.done)return next.value;}
}

export function* prepareResidenceAmenities(parent:T.Object3D,parcel:CityRect,m:Materials,software:boolean,_plant:PlaceResidencePlant,register:(r:CityRect)=>void,stage?:StageCityAsset,lowPoolDetail=false) {
  const pool=yield* prepareGroundPool(parent,m,software,register,stage,lowPoolDetail);
  let complete=false;
  try {
  yield;
  const garage=yield* prepareGarage(parent,m,software,stage);
  yield;
  mountResidenceDriveMarkings(parent,parcel);
  let elapsed=0;
  const {deck}=P;
  const poolDistance=(camera:T.Vector3)=>Math.hypot(
    Math.max(deck.x0-camera.x,0,camera.x-deck.x1),
    Math.max(deck.z0-camera.z,0,camera.z-deck.z1),
  );
  complete=true;
  return {
    dispose:pool.dispose,
    prefetchPool(camera:T.Vector3) { pool.prefetch(poolDistance(camera), camera.y); },
    update(dt:number,night:number,camera:T.Vector3,sun?:T.Vector3,cloud?:number) {
    const distance=poolDistance(camera);
    pool.root.visible=distance<(software?58:112);
    if(pool.root.visible){elapsed=(elapsed+dt)%1800;pool.update(elapsed,night,distance,sun,cloud);}
    garage.update(night,camera);
  }};
  } finally { if(!complete)pool.dispose(); }
}
