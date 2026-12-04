import { BEN_SONG_LANDING, BEN_SONG_SOUTH_WALK, BEN_SONG_WALK_FLANKS, hasBenSongConnector } from "../../citymap/cityBenSongConnector";
import { lttPerimeterPavementBounds } from "../../citymap/cityLttPerimeterLink";
import { BINH_TAY } from "../../testbus/openworld/world/binhTaySite";
import type { City, CityRect } from "../../citymap/cityGen";
import { CITY_SURFACE_CELL_METERS, type CitySurface, type SurfacePoint } from "../../citymap/citySurface";
import { RESIDENCE_POOL, RESIDENCE_POOL_ISLANDS, residenceDriveFootprints } from "../../citymap/cityResidenceAmenitiesPlan";
import { RESIDENCE_TOWERS, TOWER_HALF } from "../../citymap/cityResidencePlan";
import { VINFAST_BUILDING } from "../../citymap/vinfastShowroomSite";
import { coreWorldBuildingFootprints } from "../../citymap/coreWorldFootprints";
import type { NavGraph, NavPoint, WalkingSurvey } from "./saigonRoutePlanner";
import { createSaigonThdWalk } from "./saigonThdWalk";
import { authoredLttPavement } from "./saigonAuthoredPavement";
import { SAIGON_ROADS } from "./saigonRoads";

type Polygon = readonly SurfacePoint[];
export type MinimapLayer = "water" | "park" | "island" | "sidewalk" | "road" | "building";
type Layer = MinimapLayer;
type Neighborhood = Readonly<Record<Layer, ReadonlySet<Polygon>>>;
export const MINIMAP_LAYERS = ["park", "water", "island", "sidewalk", "road", "building"] as const;
const CELL = CITY_SURFACE_CELL_METERS;
const cell = (v: number) => Math.floor(v / CELL);
const tileKey = (x: number, z: number) => `${x}:${z}`;
const quad = ({x0,x1,z0,z1}: CityRect): Polygon => [[x0,z0],[x1,z0],[x1,z1],[x0,z1]];
const towerRect = ({ x, z }: { x: number; z: number }): CityRect =>
  ({x0:x-TOWER_HALF.x,x1:x+TOWER_HALF.x,z0:z-TOWER_HALF.z,z1:z+TOWER_HALF.z});

/** Audited original streets fill the spaces reserved for the hand-authored Chapter 1 district. */
const authoredRoadPolys = SAIGON_ROADS.map(({x0,z0,x1,z1,widthM,pedestrian}) => {
  const dx=x1-x0,dz=z1-z0,half=widthM/2/Math.hypot(dx,dz),nx=-dz*half,nz=dx*half;
  const benSongSouthWalk = pedestrian && x0===BEN_SONG_SOUTH_WALK.x0 && x1===BEN_SONG_SOUTH_WALK.x1 &&
    z0===(BEN_SONG_SOUTH_WALK.z0+BEN_SONG_SOUTH_WALK.z1)*.5;
  return { benSongSouthWalk, layer:pedestrian?"sidewalk" as const:"road" as const, poly: [[x0-nx,z0-nz],[x1-nx,z1-nz],[x1+nx,z1+nz],[x0+nx,z0+nz]] as Polygon,
    rect: {x0:Math.min(x0,x1)-Math.abs(nx),x1:Math.max(x0,x1)+Math.abs(nx),
      z0:Math.min(z0,z1)-Math.abs(nz),z1:Math.max(z0,z1)+Math.abs(nz)} };
});

export type AreaKey="residence"|"market"|"landmark"|"showroom"|"boarding";
export type MapAreaLabel={key:AreaKey;x:number;z:number};
const areaLabel=(key:AreaKey,r:CityRect):MapAreaLabel=>({key,x:(r.x0+r.x1)/2,z:(r.z0+r.z1)/2});

export interface SaigonMinimapMap {
  readonly areaLabels?: readonly MapAreaLabel[];
  readonly graph?: NavGraph;
  readonly walkSurvey?: WalkingSurvey;
  readonly findRenderedStreet?: (p:NavPoint)=>string|undefined;
  readonly frame?: CityRect;
  /** Reuse the same local geometry until moving into a different cells window. */
  neighborhood(x: number, z: number, radiusM: number): Neighborhood;
}

/**
 * Index geometry already selected by the live map. Generated roads use the exact clipped rendered
 * asphalt polygons, not centerline strokes over buildings, water, or blocked alley ends.
 */
export function createSaigonMinimapMap(
  city: Pick<City, "buildings" | "water" | "core" | "apartmentClearance"> & Partial<Pick<City, "frame" | "streets">> | undefined,
  surface: (Pick<CitySurface, "tiles"> & Partial<Pick<CitySurface, "onSurface">>) | null,
  authoredBuildings: readonly CityRect[],
  hasVinfastShowroom = false,
  graph?: NavGraph,
  nativeThdMouths = false,
): SaigonMinimapMap {
  const areaLabels:MapAreaLabel[]=city ? [
    areaLabel("market",BINH_TAY),
    {key:"boarding",x:22,z:-16.8}, // Phòng 6.07 in the boarding-house frontage
    {key:"landmark",x:26,z:-356},
  ] : [];
  const tiles = new Map<string, Record<Layer, Polygon[]>>();
  const get = (key: string) => {
    let tile = tiles.get(key);
    if (!tile) { tile={water:[],park:[],island:[],sidewalk:[],road:[],building:[]};tiles.set(key,tile); }
    return tile;
  };
  const add = (rect: CityRect, layer: Layer, poly = quad(rect)) => {
    if (rect.x0 >= rect.x1 || rect.z0 >= rect.z1) return;
    for (let x=cell(rect.x0);x<=cell(rect.x1);x++)
      for (let z=cell(rect.z0);z<=cell(rect.z1);z++)
        get(tileKey(x,z))[layer].push(poly);
  };
  const benSongOpen=!!surface && hasBenSongConnector(city?.streets??[]);
  for (const { rect, poly, layer, benSongSouthWalk } of authoredRoadPolys)
    if(!benSongOpen||!benSongSouthWalk)add(rect,layer,poly);
  if(benSongOpen){
    for(const r of BEN_SONG_WALK_FLANKS)add(r,"sidewalk");
    add(BEN_SONG_LANDING,"road");
  }
  for (const piece of authoredLttPavement(!!(nativeThdMouths&&city&&surface?.onSurface)))
    add(piece.rect,piece.layer,piece.polygon);
  for (const rect of authoredBuildings) add(rect, "building");
  if (city) {
    for (const water of city.water) add(water, "water");
    for (const building of city.buildings) add(building, building.walkable ? "park" : "building");
    if (city.core.streetId) {
      for (const building of coreWorldBuildingFootprints(city.core.x,city.core.z)) add(building,"building");
      add({x0:city.core.x0,x1:city.core.x1,z0:city.core.z-5,z1:city.core.z+5},"road");
    }
    if (hasVinfastShowroom) {
      add(VINFAST_BUILDING,"building");areaLabels.push(areaLabel("showroom",VINFAST_BUILDING));
    }
    if (city.apartmentClearance) {
      const {parcel}=city.apartmentClearance;
      add(parcel,"park");
      areaLabels.push(areaLabel("residence",parcel));
      for (const drive of residenceDriveFootprints(parcel)) add(drive,"road");
      for (const tower of RESIDENCE_TOWERS) add(towerRect(tower),"building");
      for (const pool of [RESIDENCE_POOL.main,RESIDENCE_POOL.kids]) add(pool,"water",pool.points);
      for (const {x,z,radius} of RESIDENCE_POOL_ISLANDS) {
        add({x0:x-radius,x1:x+radius,z0:z-radius,z1:z+radius},"island",
          Array.from({length:12},(_,i) => [x+Math.cos(i*Math.PI/6)*radius,z+Math.sin(i*Math.PI/6)*radius] as const));
      }
    }
  }
  for (const [key,tile] of surface?.tiles ?? []) {
    const mapTile=get(key);
    for (const asphalt of tile.asphalt) mapTile.road.push(asphalt);
    for (const sidewalk of tile.sidewalk) mapTile.sidewalk.push(sidewalk);
  }

  // Some rendered streets intentionally have no vehicle lane. Use their actual asphalt
  // for the location caption, but never add them to the navigation graph.
  const findRenderedStreet=(p:NavPoint):string|undefined=>{
    let best=Infinity,name:string|undefined;
    for(const street of city?.streets??[]) {
      for(let i=1;i<street.points.length;i++) {
        const [x,z]=street.points[i-1],[bx,bz]=street.points[i];
        const dx=bx-x,dz=bz-z;
        const at=Math.max(0,Math.min(1,((p.x-x)*dx+(p.z-z)*dz)/(dx*dx+dz*dz||1)));
        const sx=x+at*dx,sz=z+at*dz;
        const d=Math.hypot(p.x-sx,p.z-sz);
        if(d>=best || d>=street.widthM*.5+4)continue;
        const matchesSurface=street.pedestrianOnly
          ? d<street.widthM*.5 && surface?.onSurface?.(p.x,p.z,"sidewalk")
          : surface?.onSurface?.(sx,sz);
        if(matchesSurface) {
          best=d;name=street.name;
        }
      }
    }
    return name;
  };
  const walkSurvey = nativeThdMouths && city && surface?.onSurface
    ? createSaigonThdWalk(city.streets ?? [], surface.onSurface, nativeThdMouths,
      [...authoredBuildings, ...city.buildings.filter(building=>!building.walkable)], city.water)
    : undefined;
  const perimeter = surface && city?.frame && city.streets
    ? lttPerimeterPavementBounds({frame:city.frame,streets:city.streets}) : undefined;
  let lastKey = "";
  let lastView: Neighborhood;
  return {
    graph,walkSurvey,areaLabels,findRenderedStreet,
    frame: perimeter && city?.frame ? {...city.frame,z1:perimeter.z1} : city?.frame,
    neighborhood(x,z,radiusM) {
      const ax=cell(x-radiusM),az=cell(z-radiusM),bx=cell(x+radiusM),bz=cell(z+radiusM);
      const key=`${ax}:${az}:${bx}:${bz}`;
      if (key === lastKey) return lastView;
      const view = {water:new Set<Polygon>(),park:new Set<Polygon>(),island:new Set<Polygon>(),sidewalk:new Set<Polygon>(),
        road:new Set<Polygon>(),building:new Set<Polygon>()};
      for (let ix=ax;ix<=bx;ix++) for (let iz=az;iz<=bz;iz++) {
        const tile=tiles.get(tileKey(ix,iz));
        if (tile) for (const layer of MINIMAP_LAYERS) for (const poly of tile[layer]) view[layer].add(poly);
      }
      lastKey=key;
      lastView=view;
      return view;
    },
  };
}
