# Trần Hưng Đạo frontage correction

The generated east–west segment `st-z--176` was drawn as one road on survey maps. Its line
crossed the authored Lý Thái Tổ blocks, including buildings with real colliders. The
compositor clipped some of the asphalt, but that produced a disconnected patch west of
Hải Triều. The physical commercial towers at (34, −172) and (34, −204) also ruled out
continuing that alignment or treating the adjacent rectangle as a clear villa site.

## Road and parcel order

1. Preserve the generated west branch through x = −28, end before the rear houses, and
   wrap the pavement over the actual edge. Do not draw the old orphan eastern leg.
2. Use the measured open strip between the commercial towers: z = −188, x = 0…50,
   7.2 m of asphalt, 1.6 m pavement each side. The reservation is 10.4 m wide; neither
   tower crosses it. The previous boundary x = 46 was an authored-planning reserve,
   not the actual Hải Triều asphalt edge at x = 50.
3. Open the native raised pavements at the seam; leave the Lý Thái Tổ centre barrier
   and Bus 06 graph in place. The Lý Thái Tổ opening serves the near carriageway only.
   This change provides a physical player route, not new NPC route-selection logic.
4. Exclude only the east-side non-surveyed shells that intersect the measured corridor,
   including facade clearance. Keep the RNG draw sequence for the retained houses,
   the west frontage and the mission-scoped exteriors. Move the conflicting utility
   cabinet to the Hải Triều pavement; clear mouth trees, lamps, grates and parking as
   appropriate. The parent avenues and authored district footprints remain unchanged.

Scoped to Saigon expansion; ordinary standalone TestBus geometry keeps its older layout.
The former villa shortlist was based on the native street and generated city only, so it
missed the second source of solids. Do not treat the earlier 20 × 18 m rectangle as a
buildable parcel. Include district colliders in any new site survey.

Regression: `pnpm --filter @scammaze/game exec vitest run --maxWorkers=1 src/features/citymap/cityThdLink.test.ts src/features/citymap/cityLttFrontage.test.ts src/features/citymap/cityTraffic.test.ts src/features/citymap/citySurface.test.ts`.
The new test constructs both authored geometry layers and the actual generated layout.
It measures both shoulders, the middle, the pavement seam, and the retained Bus 06 edges.

## Generated streetscape pass

After road and parcel placement, the renderer runs one indexed clearance pass.
It checks actual pavement and crossings, visible model envelopes, neighbouring
buildings, water, props and protected parcels. Bases and overhanging heads/blades
are checked separately where applicable. Streetlight heads face the paved
carriageway, parked bikes face along the curb, and bins and stalls face the
accessible part of the pavement. Street-tree meshes fit their canopy to the
available space without changing their height; sites without a usable envelope
are not planted. Native, curated park, median and hero boulevard trees retain
their own placement paths.

In an isolated CPU-only check over a saved 9,511-slot layout, the original
surface filter had a warm median of 24.5 ms versus 50.0 ms with the added checks.
This runs once per mount and is not a claim about gameplay FPS or Mac startup.
Fixtures exercised real asphalt/sidewalk clipping and simulated collision
envelopes; the matched review images are static renders, not a player drive.

## Existing-span repair beyond the Trần Hưng Đạo junction

The clearance pass also checks the interior of generated straight streets. Actual
building solids trigger review; an authored reservation alone does not. It trims
against the full asphalt and pavement section plus room to close the curb. It keeps
a surviving segment only if it still reaches an unaffected public junction. When an
existing road cannot keep a usable fragment, its street entry and attached generated
props are retired together. Bridge, alley, explicit connectors, core street and pinned
authored approaches are not automatically replaced.

In the sampled mounted-layout fixture, the blocked segments were Nguyễn Du
(`st-z--330`, 176.0 m removed) and Tôn Thất Tùng (`st-z--29`, 149.5 m removed).
Each retained one useful end. The 4,729 generated building records and 1,994 POIs
are exactly identical with and without the cleanup. Surface polygons, planned
street reservations, traffic, lane/curb/sidewalk ownership and prop remapping then
consume the same final street list. This is not a blanket guarantee about every
handmade street.

## Measured road-surface loading optimization

Fast-reject the compositor's non-intersecting polygon cutters against a tile
part's fixed bounds, and stop processing after nothing remains. On 12 warm
alternating builds on the Linux worker, using the same final streets and stage
inputs, road-surface CPU time was 185.67 ms median before and 35.77 ms after.
All tile polygons and reservations matched exactly in that comparison. The
interior clearance itself took 6.68 ms in a separate single generator pass.
These are CPU fixture timings, not hardware FPS or Mac measured load times.

Use the fixed settings in `docs/performance/PHASED_BENCHMARK.md` to check full
loading/streaming/steady behavior and compare every phase with the same content.
No shader, texture quality, WebGL defaults or settings were reduced for this
optimization.

## Street-level foreground pass

The road-first checkpoint left bare ground between the sidewalk and the two tower
parcels. Add shallow stone forecourts behind the existing 1.6 m public sidewalks,
two low planted beds using the existing botanical batch, and two compact fixtures
that use the district's existing pooled lights. Keep both junction mouths, the
carriageway, lane markings, and structure footprints unchanged. Only the planters
and lamp bases add collision; pedestrians can stand on the paved aprons at sidewalk
height. Authored/standalone maps without the expansion flag retain their old layout.

A matched static eye-level WebGL capture used the same camera, district materials,
sky, lighting, and resolution before and after (no traffic simulation or gameplay).
The renderer submitted 624 → 625 draws and 683,020 → 684,476 triangles at that fixed
pose in the capture harness. That is not a full-world FPS measurement. The 33
targeted tests include fixture clearance, both sidewalk mouths, and the original
Bus 06 itinerary.
