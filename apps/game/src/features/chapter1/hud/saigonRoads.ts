// The street network the minimap draws, kept as data in its own module so the world audit
// (`scripts/audit-world.mjs`) and `openWorldBounds.test.ts` can check every line against the
// walkable footprint without importing React or Three.
//
// Coordinates are world metres, identical to `OpenWorldEngine` / `saigonDistricts`.
// X grows east, Z grows south. A segment is a centreline plus `widthM` of paint.
export interface RoadSegment {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  widthM: number;
  kind: "avenue" | "alley" | "boulevard";
  pedestrian?: true;
}

// Architectural Saigon street layout matching `OpenWorldEngine`, `boardingHouse`, and
// `saigonDistricts`. A segment may only be drawn where there is ground under it: the audit fails
// the build on any drawn road that leaves the walkable footprint for more than 3 m.
export const SAIGON_ROADS: readonly RoadSegment[] = [
  // Lý Thái Tổ & Northern Riverside Avenue. Stops where the asphalt stops (-312); north of that is
  // the Landmark 81 park, which has no street through it.
  { x0: -6.4, z0: 48, x1: -6.4, z1: -312, widthM: 12.8, kind: "avenue" },
  // Actual 2.52m tiled mouth and ground-floor courtyard, not a vehicle alley or a branch into the house.
  { x0: 4.8, z0: -11.25, x1: 13.5, z1: -11.25, widthM: 2.52, kind: "alley", pedestrian: true },
  { x0: 13.5, z0: -11.25, x1: 23, z1: -11.25, widthM: 2.52, kind: "alley", pedestrian: true },
  // East Boulevards (3/2 & District 1 approach)
  // End and width match D32_EAST_ROAD_END_X / D32_EAST_WIDTH_M (roadSpec);
  // these remain numeric literals for scripts/audit-world.mjs.
  { x0: 0, z0: -76, x1: 128, z1: -76, widthM: 12, kind: "boulevard" },
  { x0: 0, z0: -147, x1: 132, z1: -147, widthM: 12, kind: "boulevard" },
  // Exact native Hải Triều asphalt in saigonDistricts.ts: X [50,62], Z [-236,-65.6].
  // The old 9.5 m map-only width left a 1.25 m gap at the surveyed Trần Hưng Đạo
  // seam (the generated clipped asphalt ends at X=50). Keep numeric literals for the world audit.
  { x0: 56, z0: -65.6, x1: 56, z1: -236, widthM: 12, kind: "boulevard" },
  { x0: 56, z0: -186, x1: 118, z1: -186, widthM: 8.5, kind: "boulevard" },
  // Native Vinhomes entrance asphalt [0,96] × [-312,-300] and its two sidewalk strips.
  // Expansion opens a separate south-side connector; the native east end stays in place.
  { x0: 0, z0: -306, x1: 96, z1: -306, widthM: 12, kind: "boulevard" },
  { x0: 5.2, z0: -297.8, x1: 96, z1: -297.8, widthM: 4.4, kind: "alley", pedestrian: true },
  { x0: -18, z0: -314.2, x1: 96, z1: -314.2, widthM: 4.4, kind: "alley", pedestrian: true },
  // Landmark 81 forecourt: the 8.6 m paved approach from the riverside up to the tower slab. The old
  // at z = -348 ran straight through the tower base (a 64 x 62 m paver slab at 26, -356).
  { x0: 26, z0: -316.4, x1: 26, z1: -325, widthM: 8.6, kind: "alley", pedestrian: true },
];
