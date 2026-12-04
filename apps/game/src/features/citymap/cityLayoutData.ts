import { generateCity, type City, type CityRect } from "./cityGen";
import { buildUrbanStreetPlan } from "./cityUrbanNetwork";
import { REAL_WORLD_RECTS } from "./realWorldFootprint";

export type CityLayoutData = Omit<City, "urbanRoadPlan">;
export type CityLayoutPhases = Record<string, number>;
export type CityLayoutSuccess = { data: CityLayoutData; computeMs: number; phases: CityLayoutPhases };
export type CityLayoutReply = CityLayoutSuccess | { error: string };

export const SAIGON_GAMEPLAY_LAYOUT_OPTIONS = {
  realWorld: true, apartmentClearance: true, reserveVinfastShowroom: true,
  urbanStandardization: true, lttSouthSetback: true, waterfrontPilot: true,
  lttPerimeterLink: true, thiNgheBridgeCleanup: true, thiNgheSouthCollector: true,
  thiNgheNorthCollector: true, shortPedestrianLinks: true, lttLandmarkBypass: true,
  buiThiXuanBank: true,
} as const;

export function buildSaigonLayout(protectedSolidRects: readonly CityRect[], onPhase?: (label: string, elapsedMs: number) => void): City {
  return generateCity(undefined, { ...SAIGON_GAMEPLAY_LAYOUT_OPTIONS, protectedSolidRects, onPhase });
}

/** Only plain data crosses the worker boundary. The spatial query closes over its local index. */
export function restoreCityLayout(data: CityLayoutData): City {
  return { ...data, urbanRoadPlan: buildUrbanStreetPlan(data.streets, { frame: data.frame, authored: REAL_WORLD_RECTS }) };
}
