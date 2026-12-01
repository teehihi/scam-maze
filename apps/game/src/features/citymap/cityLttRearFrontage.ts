import type { CityBuilding, CityPoi } from "./cityGen";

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
