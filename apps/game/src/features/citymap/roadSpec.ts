import { BEN_SONG_CONNECTOR_ID, BEN_SONG_CONNECTOR_WALK } from "./cityBenSongConnector";
import { BUI_THI_XUAN_BANK_WALK, isBuiThiXuanBank } from "./cityBuiThiXuan";
import type { CityStreet } from "./cityGen";
import { ROAD_WIDTH } from "../testbus/openworld/simulation/boarding";

/**
 * KHỔ ĐƯỜNG CỦA THÀNH PHỐ = KHỔ ĐƯỜNG CỦA MAP CHUẨN.
 *
 * `/saigon` chạy trên chính runtime của `/testbus`, nên chỗ hai bên gặp nhau phải cùng một khổ
 * đường thì mới nối liền: cùng bề rộng lòng đường, cùng chiều dày bó vỉa, cùng cao độ hè, và cùng
 * ô vân nhựa (12,8 m — xem `simulation/street.ts: repeat(1, L / W)`).
 *
 * Số ở đây **không chép tay**: `ROAD_WIDTH` là hằng của map chuẩn (`simulation/boarding.ts:58`),
 * `AVENUE_CORRIDOR` là bề rộng hành lang Đại lộ 3/2 đọc từ `openWorldBounds.json` — cùng file mà
 * `isWithinOpenWorld` dùng, nên nếu ai đổi đường bên map chuẩn thì thành phố đổi theo.
 */
export const CITY_STREET_WIDTH = ROAD_WIDTH;
export const CITY_MINOR_WIDTH = 7.2;
/** Hành lang Đại lộ 3/2 trong `openWorldBounds.json`: z −86,6 … −65,4. */
export const CITY_AVENUE_WIDTH = 21.2;
/** Raised island reserved inside the avenue corridor; the total 21.2 m road specification is unchanged. */
export const CITY_AVENUE_MEDIAN_WIDTH_M = 1.2;
/** Keep median noses clear of junction mouths and map-boundary tapers. */
export const CITY_MEDIAN_END_CLEARANCE_M = 8;
/** Extra nose setback where an avenue span meets the hand-built map or its access throat. */
export const CITY_MEDIAN_REAL_WORLD_END_CLEARANCE_M = 18;
export const CITY_MEDIAN_MIN_SPAN_M = 40;
export const CITY_RING_WIDTH = ROAD_WIDTH;
/** Ô vân mặt nhựa, mét — bằng `ROAD_WIDTH` của map chuẩn. */
export const CITY_ROAD_TILE_M = ROAD_WIDTH;
/** Shared seam extension for the polygon road compositor and lot clearance. */
export const CITY_STREET_SURFACE_CAP_M = 0.075;

/** The authored 3/2 survey asphalt and its sidewalks end at x=128, four metres inside
 *  the walkable boundary. Keep the original turnaround at x=122 and connect beyond it. */
export const D32_EAST_LINK_ID = "d32-east-expansion-link";
export const D32_EAST_ROAD_END_X = 128;
export const D32_EAST_CENTER_Z = -76;
export const D32_EAST_WIDTH_M = 12;
export const D32_PED_CROSSING_X = 169;
export const D32_PED_CROSSING_ID = "CTY_J_D32_PED";
export const D32_EAST_SIDEWALK_M = 4.4;

export type UrbanRoadTier="boulevard"|"arterial"|"neighborhood"|"access"|"alley";
interface UrbanRoadProfile {
  tier:UrbanRoadTier;
  sidewalkM:number;
  speedKmh:number;
  lanesPerDirection:0|1|2;
  marking:"four-lane"|"center"|"none";
  designTurnM:number;
  motorAccess:"all"|"cars-and-motos"|"motos-and-pedestrians"|"pedestrians";
  signals:"eligible"|"junction-only"|"none";
}
const ROAD_PROFILES:Record<UrbanRoadTier,UrbanRoadProfile>={
  boulevard:{tier:"boulevard",sidewalkM:2.8,speedKmh:45,lanesPerDirection:2,marking:"four-lane",designTurnM:7,motorAccess:"all",signals:"eligible"},
  arterial:{tier:"arterial",sidewalkM:1.6,speedKmh:40,lanesPerDirection:1,marking:"center",designTurnM:6,motorAccess:"all",signals:"eligible"},
  neighborhood:{tier:"neighborhood",sidewalkM:1.6,speedKmh:30,lanesPerDirection:1,marking:"center",designTurnM:4.1,motorAccess:"cars-and-motos",signals:"junction-only"},
  access:{tier:"access",sidewalkM:1.05,speedKmh:20,lanesPerDirection:1,marking:"none",designTurnM:3,motorAccess:"cars-and-motos",signals:"none"},
  alley:{tier:"alley",sidewalkM:.45,speedKmh:12,lanesPerDirection:0,marking:"none",designTurnM:1.65,motorAccess:"motos-and-pedestrians",signals:"none"},
};
export function urbanRoadProfile(street:Pick<CityStreet,"id"|"klass"|"widthM"|"insideBlock"|"pedestrianOnly">):UrbanRoadProfile {
  if(street.id===BEN_SONG_CONNECTOR_ID)return {...ROAD_PROFILES.neighborhood,sidewalkM:BEN_SONG_CONNECTOR_WALK,speedKmh:20};
  if(street.id===D32_EAST_LINK_ID)return {...ROAD_PROFILES.arterial,sidewalkM:D32_EAST_SIDEWALK_M,lanesPerDirection:2,marking:"four-lane"};
  if(street.pedestrianOnly)return {...ROAD_PROFILES.alley,sidewalkM:0,motorAccess:"pedestrians"};
  if(street.klass==="alley")return ROAD_PROFILES.alley;
  if(street.klass==="avenue" && street.widthM>=CITY_AVENUE_WIDTH-.01)return ROAD_PROFILES.boulevard;
  if(street.klass==="bridge" || street.klass==="avenue" || street.widthM>=10)return ROAD_PROFILES.arterial;
  if(street.widthM>=6.2&&!street.insideBlock)return ROAD_PROFILES.neighborhood;
  return ROAD_PROFILES.access;
}
export const sidewalkWidthOf = (street: CityStreet):number => isBuiThiXuanBank(street)?BUI_THI_XUAN_BANK_WALK:urbanRoadProfile(street).sidewalkM;
