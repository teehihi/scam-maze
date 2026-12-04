import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";
import type { City, CityRect } from "./cityGen";
import type { CitySurface } from "./citySurface";
import { REAL_WORLD_RECTS } from "./realWorldFootprint";
import { hoardingMaterial, hoardingPanelMesh } from "./cityExtraLots";
import type { RoadEdge } from "../testbus/openworld/traffic/types";
import { SHOWROOM_LOT } from "./cityAuthoredSiteBounds";

export interface CityDeadEndCap { id: string; bounds: CityRect; signX?: number; returnBounds?: CityRect }

/** A change to the canal alignment far to the north cannot open this spur. */
function buiThiXuanStraightAt(city: Pick<City,"streets">, zMin: number, zMax: number) {
  return city.streets.find(s=>s.id==="st-x-120" && s.points.some(([x,z],i)=>{
    if(i===0)return false;
    const [px,pz]=s.points[i-1];
    return Math.abs(x-120)<.05 && Math.abs(px-120)<.05 &&
      Math.min(pz,z)<=zMin && Math.max(pz,z)>=zMax;
  }));
}

/** Verified blocked spurs only. A road with a usable connection should be joined
 * in cityGen instead; don't fence it merely because an endpoint isn't in the graph. */
export function planCityDeadEndCaps(city: Pick<City,"streets"> & { buildings?: readonly CityRect[] }, surface: Pick<CitySurface,"onSurface">,
  solids: readonly CityRect[]): CityDeadEndCap[] {
  const road=buiThiXuanStraightAt(city,-65,-15);
  if(!road) return [];
  const x=120;
  // The south spur off 3/2 visually runs into the original Highlands building.
  // Guard against future edits: if the building is removed or the street is
  // successfully rerouted, this no longer qualifies to receive the barrier.
  const wall=solids.find(r=>r.x0<x-4 && r.x1>x+3 && r.z0>=-38 && r.z0<=-34 && r.z1>-21);
  if(!wall) return [];
  const frontage=REAL_WORLD_RECTS.find(r=>r.id==="dai-lo-1");
  if(!frontage || x<frontage.x0 || x>frontage.x1) return [];
  // Sit just behind the 3/2 sidewalk, leaving the entire pavement width open.
  const z=frontage.z1+.62, half=road.widthM/2;
  if(![-.86,0,.86].every(lane=>surface.onSurface(x+lane*half,z+.32))) return [];
  if(surface.onSurface(x,wall.z0+.5)) return [];
  const endX=x+half+1.6;
  // Close the exposed east end along the construction line, up to the first
  // flank wall. Do not bridge across a public lane or cut the continuous 3/2 sidewalk.
  const rearZ=z+SCREEN_OFFSET;
  const flank=[...solids,...(city.buildings??[])]
    .filter(r=>r.x0>endX && r.x0<=endX+26 && r.z0<=z+.45 && r.z1>=rearZ+2)
    .sort((a,b)=>a.x0-b.x0)[0];
  // The adjacent VF display lot deliberately leaves its street-facing side open.
  // Never extend a solid construction screen or a collision cap across that mouth.
  const frontageOfDisplayLot=z>=SHOWROOM_LOT.z0-.45 && z<=SHOWROOM_LOT.z0+1.5 && endX<SHOWROOM_LOT.x0;
  const limit=Math.min(flank?.x0??149.8,frontageOfDisplayLot?SHOWROOM_LOT.x0-.30:Infinity);
  const isClear=(px:number,pz:number)=>!surface.onSurface(px,pz)&&!surface.onSurface(px,pz,"sidewalk");
  // The first 25 cm is the existing fence end at the curb joint.
  const clearGap=Array.from({length:Math.max(0,Math.ceil((limit-endX-.25)*2))},(_,i)=>endX+.25+i*.5)
    .every(px=>[z-.12,z,rearZ,rearZ+.12].every(pz=>isClear(px,pz)));
  const capEnd=clearGap?limit+.035:endX;
  // Turn the end in toward the site, on the construction side of the display lot's
  // own side fence. Stop at the first exposed public corridor, never at a road mouth.
  const cornerX=clearGap?limit:endX;
  let returnLength=0;
  if(frontageOfDisplayLot || clearGap&&!flank){
    for(let d=.25;d<=9;d+=.25){
      if(![cornerX-.13,cornerX,cornerX+.13,cornerX-SCREEN_OFFSET].every(px=>isClear(px,z+d)))break;
      returnLength=d;
    }
  }
  const returnBounds=returnLength>=1.5?{x0:cornerX-.11,x1:cornerX+.11,z0:z-.11,z1:z+returnLength}:undefined;
  return [{id:"long-q9-highlands-spur",signX:x,returnBounds,
    bounds:{x0:x-half-1.6,x1:capEnd,z0:z-.11,z1:z+.11}}];
}

export const constructionFenceURL=new URL("./assets/chulong-user-fence.glb",import.meta.url).href;
const FENCE_HEIGHT=1.98;
const FENCE_DEPTH=.22;
const boardURL=new URL("./assets/chulong-construction-reference.png",import.meta.url).href;
const SIGN_WIDTH=2.06;
const SCREEN_HEIGHT=3.31;
const SCREEN_OFFSET=.65;
const ground=.016;

export function mountConstructionNotices(root:T.Object3D,positions:readonly number[],z:number,width=SIGN_WIDTH,height=2.65) {
  // Map the face of the supplied board, not its legs. The mask retains the
  // original metal rails and lets the backing show through the open spaces.
  const crop={x0:90,x1:819,y0:126,y1:570};
  const c=document.createElement("canvas");
  c.width=crop.x1-crop.x0;c.height=crop.y1-crop.y0;
  const ctx=c.getContext("2d");
  if(!ctx)return;
  ctx.fillStyle="#fff";
  const mask=(points:readonly (readonly [number,number])[])=>{
    ctx.beginPath();
    for(const [i,[px,py]] of points.entries()){
      if(i===0)ctx.moveTo(px-crop.x0,py-crop.y0);else ctx.lineTo(px-crop.x0,py-crop.y0);
    }
    ctx.closePath();ctx.fill();
  };
  mask([[90,126],[819,144],[815,244],[93,231]]);
  mask([[96,468],[804,475],[799,569],[96,567]]);
  mask([[93,226],[108,226],[112,476],[96,476]]);
  mask([[801,237],[814,237],[803,478],[791,478]]);
  mask([[225,226],[237,227],[237,476],[225,476]]);
  mask([[453,231],[463,231],[462,476],[452,476]]);
  mask([[119,438],[212,271],[221,258],[231,253],[241,258],[249,269],[344,432],
    [347,442],[343,451],[334,456],[129,450],[121,447]]);
  mask([[347,441],[438,277],[447,264],[457,258],[468,265],[476,277],[561,438],
    [566,448],[562,456],[550,460],[360,457],[351,453]]);
  ctx.beginPath();ctx.ellipse(679.4-crop.x0,358.3-crop.y0,117.7,117,0,0,Math.PI*2);ctx.fill();
  // Alpha maps read the green channel; fill formerly transparent margins black.
  ctx.globalCompositeOperation="destination-over";
  ctx.fillStyle="#000";ctx.fillRect(0,0,c.width,c.height);
  const alphaMap=new T.CanvasTexture(c);
  const map=new T.TextureLoader().load(boardURL);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const material=new T.MeshStandardMaterial({map,alphaMap,alphaTest:.35,metalness:.08,roughness:.69});
  const geo=new T.PlaneGeometry(width,width*c.height/c.width);
  const uv=geo.getAttribute("uv");
  // The source photo is square; preserve the precise artwork and its original proportions.
  const cropMap=(u:number,v:number)=>[(crop.x0+u*c.width)/900,1-(crop.y0+(1-v)*c.height)/900] as const;
  for(let i=0;i<uv.count;i++)uv.setXY(i,...cropMap(uv.getX(i),uv.getY(i)));
  // The mask occupies the cropped UV space; equivalent to an inverse crop for its map.
  alphaMap.repeat.set(900/c.width,900/c.height);
  alphaMap.offset.set(-crop.x0/c.width,-(900-crop.y1)/c.height);
  for (const x of positions) {
    const sign=new T.Mesh(geo,material);
    sign.name="long-q9-construction-notice";
    sign.position.set(x,ground+height,z-.024);
    sign.rotation.y=Math.PI;
    root.add(sign);
  }
}

export function instanceClosedRoadFence(scene:T.Group, bounds:CityRect,software:boolean, height = FENCE_HEIGHT) {
  const size=new T.Box3().setFromObject(scene).getSize(new T.Vector3());
  if (size.x<.2||size.y<.2||size.z<.002)return null;
  const model = scene.children.find((el):el is T.Mesh=>el instanceof T.Mesh);
  if(!model)return null;
  const dx=bounds.x1-bounds.x0, dz=bounds.z1-bounds.z0;
  const crosswise=dz>dx;
  const length=crosswise?dz:dx;
  const count=Math.ceil(length/(size.x*height/size.y));
  const width=length/count;
  const mesh=new T.InstancedMesh(model.geometry,model.material,count);
  mesh.name="long-q9-model-fence";
  mesh.receiveShadow=mesh.castShadow=!software;
  const matrix=new T.Matrix4();
  const pivot=(bounds.z0+bounds.z1)/2;
  const rotate=new T.Matrix4().makeRotationY(-Math.PI/2);
  for(let i=0;i<count;i++){
    matrix.makeScale((width+.009)/size.x,height/size.y,FENCE_DEPTH/size.z);
    if(crosswise){
      matrix.premultiply(rotate);
      matrix.setPosition((bounds.x0+bounds.x1)/2,ground,bounds.z0+width*(i+.5));
    }else matrix.setPosition(bounds.x0+width*(i+.5),ground,pivot);
    mesh.setMatrixAt(i,matrix);
  }
  mesh.computeBoundingSphere();
  return mesh;
}

export function mountCityDeadEndCaps(parent:T.Object3D, caps:readonly CityDeadEndCap[], software:boolean, register:(r:CityRect)=>void) {
  if(caps.length===0)return;
  const root=new T.Group();root.name="saigon-closed-road-spurs";parent.add(root);
  const mat=hoardingMaterial(software);
  const pending=caps.flatMap(({id,bounds,signX,returnBounds})=>{
    register(bounds);
    const {x0,x1,z0,z1}=bounds,z=(z0+z1)*.5;
    const rearZ=z+SCREEN_OFFSET;
    register({x0,x1,z0:rearZ-.077,z1:rearZ+.077});
    const sheet=new T.Mesh(hoardingPanelMesh(x1-x0,SCREEN_HEIGHT),mat);
    sheet.name=id+"-rear-hoarding";sheet.position.set(x0,ground,rearZ);
    sheet.castShadow=sheet.receiveShadow=!software;
    root.add(sheet);
    const notices=[signX??(x0+x1)/2];
    // Keep both notices on the road-facing board span, even when the end turns
    // away from the display lot instead of running straight across its entrance.
    if(id==="long-q9-highlands-spur" && x1-(signX??(x0+x1)/2)>=5) notices.push(x1-2.05);
    mountConstructionNotices(root,notices,rearZ);
    if(!returnBounds)return [bounds];
    register(returnBounds);
    const cornerX=(returnBounds.x0+returnBounds.x1)/2;
    register({x0:cornerX-SCREEN_OFFSET-.077,x1:cornerX-SCREEN_OFFSET+.077,z0:rearZ,z1:returnBounds.z1});
    const returnSheet=new T.Mesh(hoardingPanelMesh(returnBounds.z1-rearZ,SCREEN_HEIGHT),mat);
    returnSheet.name=id+"-east-return";
    returnSheet.position.set(cornerX-SCREEN_OFFSET,ground,rearZ);
    returnSheet.rotation.y=-Math.PI/2;
    returnSheet.castShadow=returnSheet.receiveShadow=!software;
    root.add(returnSheet);
    return [bounds,returnBounds];
  });
  void new GLTFLoader().loadAsync(constructionFenceURL).then(({scene})=>{
    if(!root.parent){disposeScene(scene);return;}
    for(const bounds of pending){
      const fence=instanceClosedRoadFence(scene,bounds,software);
      if(fence)root.add(fence);
      else {disposeScene(scene);return;}
    }
  }).catch(error=>console.warn("[saigon] Fence model unavailable; using rear hoarding",error));
}


// Separate from the old worksite: this is the short, inaccessible mouth
// behind the continuous 3/2 curb in front of the VF display lot.
export function planVinfastCurbHoarding(city: Pick<City,"streets">, surface: Pick<CitySurface,"onSurface">,
  edges: Iterable<RoadEdge>): CityRect | null {
  const frontage=REAL_WORLD_RECTS.find(r=>r.id==="dai-lo-1");
  if(!frontage)return null;
  const y=frontage.z1+.75;
  const spur=buiThiXuanStraightAt(city,y-.1,y+.2);
  if(!spur)return null;
  if(Math.abs(frontage.z1-SHOWROOM_LOT.z0)>.15)return null;
  const half=spur.widthM*.5;
  const bounds={x0:120-half+.04,x1:120+half-.04,z0:y-.09,z1:y+.09};
  if (![-.85,0,.85].every(r=>surface.onSurface(120+half*r,y+.2)&&
      !surface.onSurface(120+half*r,y,"sidewalk"))) return null;
  // Never post a solid barrier over a segment with live traffic access,
  // even if a future map change keeps the same street name.
  for (const e of edges) if (Math.min(e.start.x,e.end.x)-e.width*.5<bounds.x1 &&
    Math.max(e.start.x,e.end.x)+e.width*.5>bounds.x0 && Math.min(e.start.z,e.end.z)-e.width*.5<bounds.z1 &&
    Math.max(e.start.z,e.end.z)+e.width*.5>bounds.z0) return null;
  return bounds;
}

export function mountVinfastCurbHoarding(parent:T.Object3D, bounds:CityRect, software:boolean) {
  const group=new T.Group();group.name="long-q9-vinfast-curb-hoarding";parent.add(group);
  const y0=(bounds.z0+bounds.z1)/2, height=1.98;
  const sheet=new T.Mesh(hoardingPanelMesh(bounds.x1-bounds.x0,height),hoardingMaterial(software));
  sheet.position.set(bounds.x0,ground,y0);
  sheet.castShadow=sheet.receiveShadow=!software;
  group.add(sheet);
  const frame=new T.MeshStandardMaterial({color:0x535d59,roughness:.71,metalness:.25});
  const postGeo=new T.BoxGeometry(.085,height+.035,.10);
  for (let i=0;i<=5;i++) {
    const post=new T.Mesh(postGeo,frame);
    post.position.set(T.MathUtils.lerp(bounds.x0+.05,bounds.x1-.05,i/5),ground+height/2,y0-.068);
    post.castShadow=!software;group.add(post);
  }
  mountConstructionNotices(group,[bounds.x1-1.3],y0-.092,1.55,1.38);
}
