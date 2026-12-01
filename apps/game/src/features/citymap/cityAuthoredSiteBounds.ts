import type { CityRect } from "./cityGen";
import { VINFAST_LOT } from "./vinfastShowroomSite";

// Same bounds consumed by the real, authored lot mounts. These are not
// procedural plot proposals: no new road, footprint or prop owns them.
export const PETROLIMEX_LOT: CityRect = { x0:133.25, x1:149.65, z0:-103.55, z1:-86.43 };
export const PECHONIMEX_CHARGING_STRIP = { x0:128.68, x1:133.23, z0:-103.38, z1:-86.72 } as const;
export const SHOWROOM_LOT = { x0:131.2, x1:149.85, z0:-65.35, z1:-46.92 } as const;
// The detailed pocket park overlays walkable Tao Đàn lots. Reserve it against
// generated solids, not against the turf/paths that support it.
export const Q10_POCKET_PARK = { x0: 182.5, x1: 244.5, z0: -111.2, z1: -86.4 } as const;
export const SAIGON_GROVE_PLAZA = { x0:272, x1:295, z0:-82, z1:-69 } as const;
export const SAIGON_WORK_SITE = { x0:354.25, x1:374.25, z0:-52, z1:-38.25 } as const;
export const AUTHORED_LOT_RESERVATIONS = [PETROLIMEX_LOT,PECHONIMEX_CHARGING_STRIP,SHOWROOM_LOT,
  VINFAST_LOT,SAIGON_GROVE_PLAZA,SAIGON_WORK_SITE] as const;
