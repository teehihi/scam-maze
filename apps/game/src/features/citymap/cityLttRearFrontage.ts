import type { CityBuilding, CityPoi, CityRect } from "./cityGen";

/** Match the surveyed duplicate frontage. IDs are seed-dependent; anchors and venues are not infill. */
export function retireLttRearFrontage(buildings: CityBuilding[], pois: CityPoi[]) {
  const poiById=new Map(pois.map(p=>[p.id,p]));
  const retiredPoiIds=new Set<string>();
  const remaining=buildings.filter(b=>{
    if(b.district!=="vuon-lai" || b.street!=="Lý Thái Tổ" || b.facing!=="w" || b.on!=="street" ||
      b.walkable || b.anchor || b.x0<13.5 || b.x1>27.7 || b.z0<66 || b.z1>101.7) return true;
    const poi=b.poi && poiById.get(b.poi);
    if(poi && (poi.tier==="venue" || poi.story || poi.anchor || poi.beat))return true;
    if(b.poi)retiredPoiIds.add(b.poi);
    return false;
  });
  return {buildings:remaining,pois:retiredPoiIds.size?pois.filter(p=>!retiredPoiIds.has(p.id)):pois};
}

// Southeast corner of Pasteur x Lý Thái Tổ. Keep the marked crossing landing
// open, including the extra space beyond the base curb up to the shopfronts.
export const PASTEUR_CORNER_WALK: CityRect={x0:12.65,x1:15.52,z0:117.18,z1:126.92};
const CORNER_FRONT_X=15.60;
const intersects=(a:CityRect,b:CityRect)=>a.x0<b.x1&&a.x1>b.x0&&a.z0<b.z1&&a.z1>b.z0;
export function setBackPasteurCorner(buildings: CityBuilding[], protectedSolids: readonly CityRect[]) {
  return buildings.map((b): CityBuilding=>{
    if(b.district!=="vuon-lai" || b.street!=="Lý Thái Tổ" || b.facing!=="w" || b.on!=="street" ||
      b.walkable || b.anchor || b.poi || b.x0<13.4 || b.x0>=CORNER_FRONT_X ||
      b.z0<118.3 || b.z1>127.15 || !intersects(b,PASTEUR_CORNER_WALK))return b;
    const delta=CORNER_FRONT_X-b.x0;
    const moved={...b,x0:CORNER_FRONT_X,x1:b.x1+delta};
    return protectedSolids.some(q=>intersects(moved,q)) ||
      buildings.some(q=>q!==b&&!q.walkable&&intersects(moved,q)) ? b : moved;
  });
}
