// This Vite development entry is not part of the production game renderer.
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { RESIDENCE_POOL, RESIDENCE_POOL_ISLANDS, RESIDENCE_POOL_SURFACE_Y } from "../../src/features/citymap/cityResidenceAmenitiesPlan";
import { growPoolOutline, poolGroundGeometry, poolOutlineRing, poolOutlineShape, roundPoolPlanter } from "../../src/features/citymap/cityResidencePoolShape";
import { frameStats } from "./metrics.mjs";

const base=import.meta.env.BASE_URL+"assets/saigon/";
const params=new URLSearchParams(location.search);
const requested=params.get("renderer")==="webgpu"?"webgpu":"webgl";
const status=document.getElementById("status")!;
const button=document.getElementById("run") as HTMLButtonElement;
const output=document.getElementById("result")!;
const started=performance.now();
const scene=new T.Scene();
scene.background=new T.Color("#a5c4da");
scene.fog=new T.Fog("#a5c4da",55,128);
const camera=new T.PerspectiveCamera(57,1,.12,160);
const pivot=new T.Vector3(235,1,58);
const sun = new T.DirectionalLight("#fff3db",3.1);
sun.position.set(256,35,38);sun.target.position.set(235,0,59);
sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
Object.assign(sun.shadow.camera,{left:-25,right:25,bottom:-26,top:26,near:2,far:74});
sun.shadow.camera.updateProjectionMatrix(); sun.shadow.normalBias=.025;
scene.add(sun,sun.target,new T.HemisphereLight("#d8ecff","#776b54",.90));

const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), tex=new T.TextureLoader();
const ownedTextures=new Set<T.Texture>();
async function tile(url:string,data=false){
  const map=await tex.loadAsync(base+url);ownedTextures.add(map);
  map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=4;
  map.colorSpace=data?T.NoColorSpace:T.SRGBColorSpace;
  return map;
}
function surface(geo:T.BufferGeometry,mat:T.Material,y:number){
  const mesh=new T.Mesh(geo,mat);mesh.position.y=y;mesh.receiveShadow=true;scene.add(mesh);
}
function repeated(asset:T.Object3D,points:number[][],height:number){
  // Share source buffers and textures. One instance batch per material primitive.
  asset.updateMatrixWorld(true);
  const b=new T.Box3().setFromObject(asset),c=b.getCenter(new T.Vector3());
  const scale=height/Math.max(.001,b.max.y-b.min.y);
  const shift=new T.Matrix4().makeTranslation(-c.x,-b.min.y,-c.z);
  asset.traverse(o=>{
    if(!(o instanceof T.Mesh))return;
    const base=shift.clone().multiply(o.matrixWorld);
    const batch=new T.InstancedMesh(o.geometry,o.material,points.length);
    const up=new T.Vector3(0,1,0),spin=new T.Quaternion(),p=new T.Vector3(),s=new T.Vector3(scale,scale,scale);
    const m=new T.Matrix4();
    points.forEach(([x,z,yaw],i)=>{p.set(x,.28,z);spin.setFromAxisAngle(up,yaw);batch.setMatrixAt(i,m.compose(p,spin,s).multiply(base));});
    batch.computeBoundingBox();batch.computeBoundingSphere();
    batch.castShadow=true;batch.receiveShadow=true;scene.add(batch);
  });
}

async function setup(){
 let identity:string|null=null;
 let renderer: T.WebGLRenderer|InstanceType<typeof import("three/webgpu")["WebGPURenderer"]>;
 let fallbackAdapter:boolean|null=null;
 let releaseDevice=()=>{};
 if(requested==="webgpu"){
   const adapter=await navigator.gpu?.requestAdapter({powerPreference:"high-performance"});
   if(!adapter)throw Error("No WebGPU adapter. Choose WebGL; this run is not a WebGPU sample.");
   const info=adapter.info;
   fallbackAdapter=info.isFallbackAdapter;
   identity=[info.vendor,info.architecture,info.device,info.description].filter(Boolean).join(" ")||null;
   // Pass this exact device to Three so the identity belongs to the renderer.
   const device=await adapter.requestDevice();
   releaseDevice=()=>device.destroy();
   const {WebGPURenderer}=await import("three/webgpu");
   const native=new WebGPURenderer({device,antialias:true});
   try{
     await native.init();
     if(!(native.backend as {isWebGPUBackend?:boolean}).isWebGPUBackend)throw Error("Three fell back to WebGL; refusing a mislabeled sample.");
   }catch(e){releaseDevice();throw e;}
   renderer=native;
   void device.lost.then(({reason})=>{if(reason!=="destroyed"){alive=false;button.disabled=true;status.textContent="WebGPU device lost. Reload or choose WebGL."; }});
 }else{
   const gl=new T.WebGLRenderer({antialias:true, powerPreference:"high-performance"});
   const context=gl.getContext(), ext=context.getExtension("WEBGL_debug_renderer_info");
   identity=ext?gl.getContext().getParameter(ext.UNMASKED_RENDERER_WEBGL):null;
   renderer=gl;
 }
 let alive=true, handle=0, disposed=false;
 let cancelSweep:(()=>void)|undefined;
 const dispose=()=>{
  if(disposed)return;
  disposed=true;alive=false;cancelAnimationFrame(handle);
  cancelSweep?.();
  const geos=new Set<T.BufferGeometry>(),mats=new Set<T.Material>();
  scene.traverse(o=>{
   if(!(o instanceof T.Mesh))return;
   geos.add(o.geometry);
   for(const m of [o.material].flat()){
    mats.add(m);for(const v of Object.values(m))if(v instanceof T.Texture)ownedTextures.add(v);
   }
   if(o instanceof T.InstancedMesh)o.dispose();
  });
  for(const g of geos)g.dispose();for(const m of mats)m.dispose();for(const t of ownedTextures)t.dispose();
  sun.shadow.dispose();renderer.dispose();releaseDevice();
 };
 addEventListener("pagehide",dispose,{once:true});
 const [normal,pavers,paverNormal,paverRough,palm,lounge,parasol]=await Promise.all([
   tile("residences/pool/water-surface-normal.webp",true),tile("park/garden-pavers-color.webp"),
   tile("park/garden-pavers-normal.webp",true),tile("park/garden-pavers-roughness.webp",true),
   ...["short-date-palms","sun-lounger","white-pool-parasol"].map(file=>loader.loadAsync(base+"residences/pool/"+file+".glb").then(r=>r.scene)),
 ] as const);
 if(!alive)return;
 const p=RESIDENCE_POOL.deck;
 const deck={...p,radius:.25};
 const main=RESIDENCE_POOL.main;
 const finish=new T.MeshStandardMaterial({map:pavers,normalMap:paverNormal,roughnessMap:paverRough,roughness:1});
 surface(poolGroundGeometry(poolOutlineRing(deck,growPoolOutline(main,.47)),2),finish,.264);
 surface(poolGroundGeometry(poolOutlineRing(growPoolOutline(main,.485),main),1),
   new T.MeshStandardMaterial({color:"#b99972",roughness:.76}),.351);
 const holes=RESIDENCE_POOL_ISLANDS.map(a=>roundPoolPlanter(a.x,a.z,a.radius-.03));
 const poolMaterial=new T.MeshPhysicalMaterial({color:"#4197ae",roughness:.24,metalness:0,
   normalMap:normal,normalScale:new T.Vector2(.34,.34),clearcoat:.48,clearcoatRoughness:.28});
 surface(poolGroundGeometry(poolOutlineShape(main,holes),2.8),poolMaterial,RESIDENCE_POOL_SURFACE_Y);
 const grass=new T.Mesh(new T.PlaneGeometry(160,135),new T.MeshStandardMaterial({color:"#44553b",roughness:1}));
 grass.rotation.x=-Math.PI/2;grass.position.set(235,.06,58);grass.receiveShadow=true;scene.add(grass);
 for (const island of RESIDENCE_POOL_ISLANDS){
  surface(poolGroundGeometry(poolOutlineShape(roundPoolPlanter(island.x,island.z,island.radius))),
    new T.MeshStandardMaterial({color:"#59613c",roughness:.86}),.53);
 }
 repeated(palm,RESIDENCE_POOL_ISLANDS.map(({x,z,yaw})=>[x,z,yaw]),3.8);
 repeated(lounge,[43,48,53,58,63,68,73].map(z=>[245.35,z,-1.57]),.73);
 repeated(parasol,[45.5,55.5,65.5,74].map(z=>[246.65,z,0]),2.4);

 renderer.setPixelRatio(1);
 renderer.shadowMap.enabled=true;
 // Every caster, its light and the shadow camera stay fixed during the sweep.
 // The two Three backends use different shadow invalidation owners.
 if(renderer instanceof T.WebGLRenderer){
  renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
 }else{
  sun.shadow.autoUpdate=false;sun.shadow.needsUpdate=true;
 }
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1;
 document.body.append(renderer.domElement);
 function size(){const w=innerWidth,h=Math.max(innerHeight,1);camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);}
 size();
 function draw(t:number){
  camera.position.set(246.8+3*Math.sin(t*.45),3.15+.68*Math.sin(t*.42),71.5-t*.92);
  camera.lookAt(pivot);
  normal.offset.set((t*.022)%1,(t*.011)%1);
  renderer.render(scene,camera);
 }
 function preview(){if(alive){size();draw(0);}}
 addEventListener("resize",preview);
 addEventListener("pagehide",()=>removeEventListener("resize",preview),{once:true});
 draw(0);
 await new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())));
 const isSoftware=fallbackAdapter===true || /swiftshader|llvmpipe|software|microsoft basic/i.test(identity??"");
 const verifiedHardware=!!identity&&!isSoftware && (requested!=="webgpu"||fallbackAdapter===false);
 const data={requested,active:requested,identity,fallbackAdapter,verifiedHardware,
   width:renderer.domElement.width,height:renderer.domElement.height,readyMs:performance.now()-started,selectedProps:3};
 status.textContent=requested.toUpperCase()+" | "+(identity??"adapter unidentified")+(isSoftware?" (software)":"");
 function measure(seconds=12){
   if(button.disabled||!alive||document.hidden)return Promise.reject(Error("The visible renderer must be ready and idle."));
   if(!Number.isFinite(seconds)||seconds<1||seconds>20)return Promise.reject(Error("Use a duration from 1 to 20 seconds."));
   button.disabled=true;
   const intervals:number[]=[];
   let begin:number|undefined, previous:number|undefined;
   // No frame loop while idle. RAF scheduling during the sweep is the metric.
   const startWidth=innerWidth,startHeight=innerHeight;
   return new Promise((resolve,reject)=>{
     const stop=(reason:string)=>{
      cancelAnimationFrame(handle);cancelSweep=undefined;
      button.disabled=!alive;reject(Error(reason));
     };
     cancelSweep=()=>stop("Sample stopped: page closed.");
     const tick=(now:number)=>{
      if(!alive||document.hidden||innerWidth!==startWidth||innerHeight!==startHeight){stop("Sample stopped: page hidden, resized or renderer lost.");return;}
      if(begin===undefined)begin=now;
      const elapsed=(now-begin)/1000;
      if(previous!==undefined && elapsed>.7)intervals.push(now-previous);
      previous=now;
      if(elapsed>=seconds){cancelSweep=undefined;button.disabled=false;resolve({...data,seconds,frameIntervalsMs:frameStats(intervals)});return;}
      try{draw(elapsed);}catch(e){stop(String(e));return;}
      handle=requestAnimationFrame(tick);
     };
     handle=requestAnimationFrame(tick);
   });
 }
 button.disabled=false;
 button.onclick=()=>{void measure().then(r=>output.textContent=JSON.stringify(r,null,2)).catch(e=>output.textContent=String(e));};
 Object.assign(window,{songXanhPilot:{...data,measure}});
 if(params.get("capture")==="1")document.querySelector("aside")!.hidden=true;
}
void setup().catch(error=>{status.textContent=String(error);console.error(error);Object.assign(window,{songXanhPilot:{requested,error:String(error)}});});
