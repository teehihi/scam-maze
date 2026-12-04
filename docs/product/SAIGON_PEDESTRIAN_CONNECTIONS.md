# Saigon: three short pedestrian connections

The shared city layout now places three 2.1 m walking links where they fit without moving lots, sites, courtyard reservations, waterfronts, or the existing vehicle system:

| Connection | Surveyed centerline (x, z) | Relation to the street |
| --- | --- | --- |
| Nguyễn Huệ north → Hẻm 216 | (459.80, −139.5) → (473.80, −139.5) | Uses the existing public east shoulder. The more direct centerline apron was rejected because it hits a reserved court; the end is not a new driving junction. |
| Nguyễn Huệ south → Hẻm 385 | (452, 60) → (458.23, 60) | Finishes the small edge seam and meets the existing alley pavement. |
| Hẻm 415 → south-bank Thị Nghè collector | (209.97, −275) → (209.97, −279) → (266.69, −279) | Walk-only corridor on dry existing land, ending at the collector approach. No second bridge or new car turn. |

New links cannot be placed through water, buildings, native footprints, or a venue. A changed site rejects only the particular incompatible link. One generated prop on the walking band is cleared without moving any landmark. Legacy disconnected roads are not silently reopened through private lots or water.

Map M and the minimap use the same clipped polygons as the game floor. A passage is shown as sidewalk, not roadway, and no new route line is synthesized. The existing vehicle routing graph, intersections/yield rules, signal approach coordinates, crosswalks, and Bus 06 are unchanged. This pass does not add new turn-by-turn pedestrian directions through every alley.

From `apps/game`:

```sh
SCAMMAZE_WALK_LINKS_EXPORT=/tmp/footways.json pnpm exec vitest run \
  src/features/citymap/cityShortPedestrianLinks.test.ts --maxWorkers=1
```

The exported viewport pairs describe real game polygons, not gameplay screenshots.

## Landmark / west end of the Thi Nghe canal

In the current native district the Vinhomes entrance runs from x=0 to 96 at
z=-306. Map M now shows the real 12 m asphalt and both pavement strips, and
classifies the Landmark promenade as pedestrian. This change does not alter the
traffic graph or redraw the physical street. The driving turn from Lý Thái Tổ
exists on the old layout.

East of x=96 there is no connection to Bùi Thị Xuân: world-ray samples to x=109
found base ground, not asphalt. At x=120 the canal clips the east half of Bùi
Thị Xuân over z=-312..-288; the native vehicle network does not admit that
street at this crossing. Do not infer a new connection from a centerline or from
the concept image.

A westward bend can fit an 8.8 m total band in the following surveyed envelope:
(120, -336) → (114.4, -314) → (114.4, -286) → (120, -266). This is an
unimplemented candidate, not an approved design or routing change. A standard
10.4 m envelope fails the arena/water check. Before extending the road, verify
continuous native pavement, both-direction swept turns, river clearance and the
separate protected Bitexco frontage gaps. Do not move Landmark 81, the arena,
or other named sites just to create a straight line.
