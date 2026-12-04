# Saigon road remake: staged survey and validation

## Layout rules

A divided arterial can be continuous without forcing a uniform city grid.
Preserve angled or offset local streets, narrower alleys and intentional
local dead ends. Use current gameplay coordinates for protected destinations:
Room 6.07 at No. 59, Bus 06, Bình Tây Market, Pechonimex, Hòa Hưng, the
Long Q9 stops and Sông Xanh. Keep the Bitexco and Landmark 81 skyline references.
Road reserves are measured before any later change to house positions.

## Local checkpoints

| Location | Actual behavior changed | Remains unchanged |
| --- | --- | --- |
| Riverbank link | 202.46 m local road parallel to the water, a real alley T, connections at both existing limits | Protected lots and fixed Bus 06 route |
| Hải Triều and Trần Hưng Đạo | Map M uses the actual 12 m road band; validated north sidewalk joins the pedestrian network | Vehicle direction, native Bus 06, retained western cap |
| Lý Thái Tổ south | Existing 21.2 m avenue extends to a real T at Triệu Quang Phục | Houses and landmarks, other approaches and canals |
| Cầu Thị Nghè | Deck supports both existing sidewalks across the canal; northern support terminates before neighboring lots | Existing road length, vehicle graph and turning arcs |
| South bank of Thị Nghè | 393.31 m of new dry pavement parallels the canal. Three existing public roads and three local alleys connect to the collector; the existing bridge remains the canal crossing | All named venues, anchors and original Bus 06 path; 16 ordinary generated footprints in the combined road and junction reservation were released; no other lot moved |
| North bank of Thị Nghè | 238.35 m of new dry pavement connects Nguyễn Văn Linh and Hẻm 142 to the existing bridge; cars have two-way turns, and both sidewalks are paved | Canal, bridge support and northern sidewalk cap, Bus 06 and named venues; nine ordinary generated footprints in the combined reservation were released |
| No. 59 / Bus 06 approach | Map M and minimap show the tiled 2.52 m pedestrian entrance and the actual south road and taper | House, shelter and existing walked approach |
| Lý Thái Tổ midblock crossing | Both landings have a 1.65 m ramp, one tree is moved clear, directional paint matches the two registered stop lines | Existing lane and crossing coordinates, signal logic, original route |

These are specific validated local changes, not acceptance of the entire map.
Reports from map polygons are not screenshots of driving or walking.
The native-surface survey changed 25 unresolved end flags to 17 overall, with
one connected audited vehicle component, and no sampled lanes missing asphalt.
This scoped survey is not an all-pedestrian clearance certificate: 284 review
notes remain, mostly blocked pedestrian approach envelopes and protected
overlap reports. Those are triage inputs, not 284 established road defects.
The targeted Bus 06 loop test covers two complete laps per seed with traffic
and signals. The software cloud environment has not verified a full live 3D ride.

The remaining end reviews are both ends of the modeled Nguyễn Huệ corridor
and 15 alley ends. The current Nguyễn Huệ roadway is still modeled as an
avenue, not an implemented pedestrian promenade. Straight extensions from
its ends would cross occupied parcels (roughly 44 m north and 55 m south
to the first crossing). Redesign its pedestrian connections instead of
painting through those blocks. Keep ordinary narrow dead ends when there
is no clear legal connection; measure and finish their sidewalk or signed
closure rather than counting them as newly connected roads.

## Acceptance sequence

1. Measure authoritative asphalt, sidewalk and floor footprints around the
   player path; document any seam where the map and walking floor disagree.
2. Test ordinary walking and the directed vehicle graph separately. Road paint
   and minimap fill do not prove that there is a legal turn or collision-free
   pedestrian path.
3. Check approach signals, stop lines, and crossings against the actual curves
   and lane polygons. Preserve authored routes. Distinguish real network gaps
   from intentionally terminated fishing / water edges, service driveways, or
   alley ends.
4. Widen or connect only where existing reserves, pedestrian paths and protected
   parcels allow it. Avoid opening shoreline streets into water.
5. Finish mission access and first-entry movement tests before placing new
   buildings. Keep hand-authored venues and allow gaps where the street needs
   water, utilities, or a properly scaled corner.

Example focused checks (from `apps/game`):

```sh
pnpm exec vitest run src/features/citymap/cityLttNearCore.test.ts \
  src/features/citymap/cityThiNgheBridge.test.ts \
  src/features/citymap/cityLttPerimeterLink.test.ts \
  src/features/citymap/cityWaterfrontPilot.test.ts \
  src/features/citymap/cityThiNgheSouthCollector.test.ts \
  src/features/citymap/cityThiNgheNorthCollector.test.ts
```
