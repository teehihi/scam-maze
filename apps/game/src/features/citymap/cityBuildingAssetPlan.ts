import type { CityBuilding, CityRect } from "./cityGen";
import type { CitySurface } from "./citySurface";
import { AUTHORED_LOT_RESERVATIONS, Q10_POCKET_PARK } from "./cityAuthoredSiteBounds";

export type CityBuildingAssetId = "saigon-loggia" | "saigon-limestone-office" | "modern-villa";

// Optical swaps only: the VinFast/petrol corridor, the public side of
// Sông Xanh. Match reviewed
// coordinates instead of grabbing an arbitrary nearby lot after a map edit.
export const MISSION_HOUSE_SITES = [
  { street: "Đường 3/2 · nối dài về phía đông", lots: [
    { asset: "modern-villa", x: 154.442, z: -93.393, facing: "s", kind: "room", height: 11 },
    { asset: "saigon-loggia", x: 198.647, z: -58.599, facing: "n", kind: "kho", height: 13.2 },
  ] },
  { street: "Đường 3/2 · nối dài về phía đông", lots: [
    { asset: "modern-villa", x: 228.130, z: -58.601, facing: "n", kind: "house", height: 11 },
    { asset: "modern-villa", x: 236.312, z: -58.723, facing: "n", kind: "house", height: 11 },
  ] },
  { street: "Calmette", lots: [
    { asset: "saigon-limestone-office", x: 203.044, z: -2.766, facing: "s", kind: "room", height: 18 },
    { asset: "saigon-limestone-office", x: 202.414, z: -2.945, facing: "s", kind: "kho", height: 18 },
  ] },
] as const;

export type CityBuildingAssetSlot = {
  asset: CityBuildingAssetId;
  building: CityBuilding;
  width: number;
  depth: number;
  maxHeight: number;
  yaw: number;
  baseY?: number;
  addition?: boolean;
};

const YAW = { e: Math.PI / 2, w: -Math.PI / 2, n: Math.PI, s: 0 };
const overlaps = (a: CityRect, b: CityRect) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;

export function selectMissionHouseSlots(
  buildings: readonly CityBuilding[],
  surface: Pick<CitySurface, "intersectsReservation">,
  additionalReserved: readonly CityRect[] = [],
): CityBuildingAssetSlot[] {
  const reserved = [...AUTHORED_LOT_RESERVATIONS, Q10_POCKET_PARK, ...additionalReserved];
  return MISSION_HOUSE_SITES.flatMap(({ street, lots }) => {
    for (const site of lots) {
      const matches = buildings.filter(b =>
        !b.walkable && !b.anchor && !b.poi && !b.shuttered && b.on === "street" &&
        b.kind === site.kind && b.facing === site.facing && b.street === street &&
        Math.abs((b.x0 + b.x1) / 2 - site.x) < .08 && Math.abs((b.z0 + b.z1) / 2 - site.z) < .08 &&
        !surface.intersectsReservation(b) && !reserved.some(r => overlaps(b, r)),
      );
      if (matches.length !== 1) continue;
      const building = matches[0];
      const w = building.x1 - building.x0, d = building.z1 - building.z0;
      const alongX = building.facing === "n" || building.facing === "s";
      return [{ asset: site.asset, building, width: alongX ? w : d, depth: alongX ? d : w,
        maxHeight: Math.min(site.height, building.heightM), yaw: YAW[building.facing] }];
    }
    return [];
  });
}

// Only the anonymous east curb opposite Bình Tây's approach; never the hall,
// forecourt, stop or a surveyed storefront. Preserve the entire original AABB.
export function planNativeMarketHouse(z: number, side: number, footprint: CityRect, height: number): CityBuildingAssetSlot | undefined {
  if (side !== 1 || Math.abs(z + 129.57) > .05 || height < 10.24) return;
  const building: CityBuilding = { ...footprint, id: `native-market-house:${z.toFixed(2)}`, district: "native-market-approach",
    kind: "house", on: "street", street: "Lý Thái Tổ · Bus 06", facing: "w", heightM: height, floors: Math.round(height / 3.3) };
  return { asset: "saigon-loggia", building, width: footprint.z1-footprint.z0, depth: footprint.x1-footprint.x0,
    maxHeight: height, yaw: -Math.PI/2, baseY: .15 };
}

// Behind both rescue bikes, between the existing Phở 24 and GS36 towers.
// The entire board is more than eight metres inland from the work spot.
export const LONG_Q9_BACKFILL = { x0:87.25, x1:92.65, z0:-59.2, z1:-50.1 } as const;
export function planLongQ9Backfill(
  surface: Pick<CitySurface,"onSurface">,
  blockers: readonly CityRect[],
): CityBuildingAssetSlot | undefined {
  const rect = LONG_Q9_BACKFILL;
  // Regular spacing includes both edges; reject rather than pinch a path
  // if later urban changes introduce road, pavement, or another footprint.
  if (blockers.some(r => overlaps(rect,r))) return;
  const xs = Math.ceil((rect.x1-rect.x0)*2), zs = Math.ceil((rect.z1-rect.z0)*2);
  for (let i=0;i<=xs;i++) for (let j=0;j<=zs;j++) {
    const x = rect.x0 + (rect.x1-rect.x0)*i/xs, z = rect.z0 + (rect.z1-rect.z0)*j/zs;
    if (surface.onSurface(x,z) || surface.onSurface(x,z,"sidewalk")) return;
  }
  const building: CityBuilding = { ...rect, id: "long-q9-rescue-backdrop", district: "native-d32-frontage",
    kind:"house", on:"street", street:"Đường 3/2", facing:"n", heightM:12, floors:3 };
  return { asset:"saigon-loggia", building, width:rect.x1-rect.x0, depth:rect.z1-rect.z0,
    maxHeight:building.heightM, yaw:Math.PI, addition:true };
}
