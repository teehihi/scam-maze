import type { CityRect } from "../../citymap/cityGen";
import { LTT_SOUTH_FRONTAGE, lttSouthCurbX, lttSouthWalkBackX } from "../../testbus/openworld/simulation/lttSouthFrontage";

type Polygon = readonly (readonly [number,number])[];
export type AuthoredPavedArea = { layer:"road"|"sidewalk"; rect:CityRect; polygon?:Polygon };

const WORLD_EDGE_Z=48, ROAD_X0=-12.8, WALK=6.8;
const flat=(layer:AuthoredPavedArea["layer"],x0:number,x1:number,z0:number,z1:number):AuthoredPavedArea=>
  ({layer,rect:{x0,x1,z0,z1}});

const fixedFootways=[
  // street.ts native curb extents, clipped to the gameplay area exposed before the expansion.
  flat("sidewalk",ROAD_X0-WALK,ROAD_X0,-153,WORLD_EDGE_Z),
  flat("sidewalk",0,WALK,-141,-82),
  flat("sidewalk",0,WALK,-70,47),
];

function traced(layer:AuthoredPavedArea["layer"],start:number,end:number,
  left:(z:number)=>number,right:(z:number)=>number):AuthoredPavedArea {
  const steps=Math.ceil((end-start)*2);
  const zs=Array.from({length:steps+1},(_,i)=>start+(end-start)*i/steps);
  const polygon:Polygon=[...zs.map(z=>[right(z),z] as const),...zs.toReversed().map(z=>[left(z),z] as const)];
  return {layer,polygon,rect:{x0:Math.min(...polygon.map(p=>p[0])),x1:Math.max(...polygon.map(p=>p[0])),z0:start,z1:end}};
}

/** Map M/minimap paint for the actual native Lý Thái Tổ apron. Headless
 * footprint audit remains limited to the genuinely walkable standalone area. */
export function authoredLttPavement(nativeSouthTail:boolean): readonly AuthoredPavedArea[] {
  if(!nativeSouthTail) return [...fixedFootways,flat("sidewalk",0,WALK,47,WORLD_EDGE_Z)];
  const {taperStartZ,endZ}=LTT_SOUTH_FRONTAGE;
  // Use the same 0.5m samples as the rendering mesh taper. The surveyed native
  // plane and shoulder really exist to Z 99; generated roads join over them.
  return [
    ...fixedFootways,
    flat("road",ROAD_X0,0,WORLD_EDGE_Z,endZ),
    flat("sidewalk",ROAD_X0-WALK,ROAD_X0,WORLD_EDGE_Z,endZ),
    traced("road",taperStartZ,endZ,()=>0,lttSouthCurbX),
    traced("sidewalk",taperStartZ,endZ,lttSouthCurbX,lttSouthWalkBackX),
  ];
}
