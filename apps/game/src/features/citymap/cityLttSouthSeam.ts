import { ROAD_WIDTH } from "../testbus/openworld/simulation/boarding";
import { CITY_AVENUE_WIDTH } from "./roadSpec";

/** Actual asphalt and median limits of the hand-built Lý Thái Tổ tail in buildStreet. */
export const LTT_TAIL_ASPHALT_END_Z = 99;
export const LTT_TAIL_MERGE_BEGIN_Z = 46;
export const LTT_SOUTH_SEAM_APPROACH_ID = "st-x-0-bus06-approach";
export const LTT_SOUTH_SEAM_OUT = "CTY_BUS06_LTT_CITY";
export const LTT_SOUTH_SEAM_IN = "CTY_BUS06_CITY_LTT";

export function isLttSurveyTailAsphalt(x: number, z: number): boolean {
  return z >= LTT_TAIL_MERGE_BEGIN_Z && z <= LTT_TAIL_ASPHALT_END_Z && x >= -ROAD_WIDTH && x <= 0;
}

/** Use the overlap of legacy west carriageway and generated pavement, not the east sidewalk. */
export const LTT_SEAM_LANE_WIDTH = 3.3;
export const LTT_SEAM_SOUTHBOUND_X = -CITY_AVENUE_WIDTH / 2 + LTT_SEAM_LANE_WIDTH / 2 + .10;
export const LTT_SEAM_NORTHBOUND_X = -ROAD_WIDTH / 4;
