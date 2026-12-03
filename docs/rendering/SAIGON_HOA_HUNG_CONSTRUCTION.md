# Hòa Hưng construction art pass

The current game mounts the authored fallback in the main Chapter 1 city and on `/saigon`.
It occupies the existing parcel around `x -91.93…-61.33, z 36.11…55.08` and is separate
from the eastern construction fence. The active fallback is four opaque batches (5,304 triangles
in the standard city-layout fixture). It adds no lights, render targets, or custom shader passes.
A build explicitly supplied with the approved Low pack uses the Quixel finish by default as the player approaches.

Art reference: [Quixel Unfinished Building](https://www.fab.com/listings/25f2e7e5-5cca-48a5-99a3-35c38b8240ac).
This is an original visual adaptation of construction sequencing, not an import of the reference
scene or any Fab source mesh. It uses a completed first deck, a partial second deck, exposed
starter bars, partial brick infill, yard stock, and exterior hoarding. The concrete base-color
map is already in the game (`concrete_wall_007-map.webp`), sampled in world units.

Scope: the existing Hòa Hưng metro construction parcel only. The planner does not change its
lot, existing collision, roads, sidewalks, paths or mission state. The original visual is kept
as fallback for an undersized parcel. The initial graybox used two merged static meshes and contributed at most two visible
opaque draw submissions for this site (excluding shadow passes); software renderers omit its
shadow draw. This is a geometry budget, not measured hardware performance.

The owner-provided Asset3D archive was checked for architecture candidates. The low-poly city
sources and MenuBG2 are inputs already referenced by the current game's optimization scripts.
Those city packages are not a new source of photorealistic Vietnamese tube houses, so no
duplicate city scene or full raw archive is included in this change.

Local test:
```sh
pnpm --filter @scammaze/game exec vitest run src/features/citymap/cityMetroConstruction.test.ts src/features/citymap/cityThdLink.test.ts
pnpm --filter @scammaze/game typecheck
```

For a live review, launch the game and open:
`/saigon?quality=low&t=-76.5,28.5&ty=.10&yaw=3.14159&pitch=.12`.

The comparison uses the real City Layer in an isolated review scene (historical fixed camera, no traffic or
whole-world runtime), on headless WebGL/SwiftShader. It added two scene draw submissions and 1,860
submitted triangles at each tested angle. This is not an FPS result. The full /saigon route
reached its first expansion update in the review attempt, but Chrome's rendering process
crashed before a full-game screenshot could be captured.

## Material and shadow follow-up

In response to the close-up Quixel reference, retain the same parcel and frontages and add worn
concrete normal detail, a nonlinear stain gradient, roughness variation on the standard tier,
a textured dusty apron, rolled-sheet fence profiles and two partial concrete infill walls. Local
site geometry now uses four opaque material batches instead of two; there are no new real-time
lights or reflection render passes. The fence normal map and concrete roughness texture are
omitted on the compatibility tier; its existing shadow policy is unchanged.

The recovered material A/B was captured under the same review sun, sky fill, shadow settings and exposure.
The scoped WebGL scene reports +2 draw submissions and +3,420 triangles at each of three
cameras relative to `1924c45`. These are review-scene counters, not full-game frame performance.
The overhead deck debug camera is a cutaway, not a newly accessible gameplay area. The global
game sun and city architecture were not changed. The original Quixel level's deep weathering,
debris scans and standing-water reflections are not reproduced here.

## Quixel original finish: installed and streamed on approach

The live city layer can now display the approved Quixel finish in the existing Hòa Hưng parcel.
It retains the established hoarding, rebar, brick infill, roads and collision. The original
1K ceiling, wall and ground maps are used on metre-scaled UVs; the pillar and two rubble scans
replace the corresponding visual primitives. There are no new lights, global shader overrides
or planar reflections (the earlier private screenshot had a separate reflection experiment).

**License and local setup.** Use your own Fab Standard licensed copy of
[Quixel Megascans / Unfinished Building](https://www.fab.com/listings/25f2e7e5-5cca-48a5-99a3-35c38b8240ac).
Download the **Low** ZIP (1K textures and FBX), not Medium or Unreal. The tested archive SHA-256
is `81f1d3dbfc88a9247d38c424a6f9b99c0b98220bbbdba8f56eb76fffdd5dc4af`; the helper validates
specific members and ignores everything else. From the repository root on macOS (Blender 4.x):

```sh
/Applications/Blender.app/Contents/MacOS/Blender -b --python-exit-code 1 \
  --python apps/game/scripts/prepare-hoa-hung-quixel.py -- "$HOME/Downloads/path-to-Fab-Low.zip"
pnpm --filter @scammaze/game exec vite --host 127.0.0.1 --port 5174 --strictPort
```

Use the actual downloaded ZIP filename. The supplied `unfinished_building_low.zip` is 44,116,029 bytes and matches the checksum above. Open
`http://127.0.0.1:5174/saigon?debug=1&hud=0&quality=high&t=-76.5,28.5&ty=.10&yaw=3.14159&pitch=.12`.
Add `&hoaHung=off` to compare the fallback from the same camera. Pack contents are twelve
maps (Albedo = sRGB, Normal/Roughness/AO = data) for `ugiscdsew`, `ug3sbcady`, and `ugtmehro`,
and three local FBX-to-GLB derivatives (pillar `ukigcctfa`, rubble `tgdtfg0da`, small fracture
`tl0kcdmiw`). The helper preserves original UVs and embeds base color, normal and roughness maps
in the GLBs. Installed output goes into `apps/game/.private-assets/hoa-hung/`, never `public/`.
Do not commit or separately redistribute the ZIP, FBX files or standalone maps. The development
middleware remains loopback-only. For an authorized game release, install the pack on the build
machine, then explicitly run `SCAMMAZE_HOA_HUNG_BUILD=1 pnpm --filter @scammaze/game build`.
This includes only the 15 selected in-game assets (2,573,138 bytes) under a content-versioned
game path, not the archive; the release build fails clearly if required files are missing.
A standard build without this variable has no pack and issues no pack requests. The site remains
playable with the authored fallback when the optional assets fail to load.

**Lifecycle and observations.** A client with the finish enabled first requests it within 100 m of the parcel; published builds
need no readiness request, while loopback development verifies the local pack once. Missing/incomplete pack or failed decode leaves the original four city batches in place.
The replacement is staged through the city's existing texture, geometry and shader reveal queue
and swaps only after preparation. It switches back beyond 120 m; the warmed resources stay
available for re-entry, then are released on city teardown. The same pack is shared by the surveyed neighborhood
construction lots below. With the verified Low ZIP and Blender 4.3.2, reusing the source JPEG in each scan rather than
Blender’s expanded roughness PNG reduced the pack from 3,316,258 to 2,573,138 bytes (22.4%).
Independent decoded green-channel comparison was pixel-identical for all three scan roughness
maps; all remaining buffer payloads and geometry were unchanged. No texture resolution was reduced.
Medium was not compared; fewer download bytes are not evidence of smoother GPU rendering.

Earlier matched fallback/Quixel captures ran in the actual city-layer integration in a scoped WebGL
scene (three identical poses and fixed sun, sky fill, resolution and exposure); no traffic or
whole-map benchmark. The daylight street, overhead yard and under-deck captures are visual
evidence only. At these fixed views the candidate submitted **4 more draws and 7,910 more
triangles** than fallback. SwiftShader recorded ~815 ms total texture upload time across
the preparation queue; its longest single step was ~115 ms. This is not a hardware FPS or
frame-pacing result. Full `/saigon`, the MacBook M4 GPU and broader-device performance still
require playtesting. If material upload stutter reproduces on hardware, profile the texture
upload queue first; no texture resolution was reduced from the visually approved 1K pack here.

## Neighborhood rollout

Four reviewed empty lots now use the same construction kit: two across from the Hòa Hưng
site on Hẻm 434, one on Hẻm 184, and one on Lý Thái Tổ south of the market approach. Each
site has a scaled open concrete frame, corrugated perimeter, the existing red fence model,
and the construction notice facing the street. Protected facilities, roads, sidewalks, and
mission points take precedence; a site is skipped if those footprints change. These are
closed construction lots, not new missions or enterable buildings.

The existing optional 15-file pack is fetched and decoded once per mounted city. Sites have
separate geometry and reveal states but share the maps and source models. Plain builds keep
the textured fallback kit and do not request Megascans. No global changes to lighting or
post-processing. Software WebGL was used for cropped scene review, not a whole-map FPS claim.

Local review pose facing the two new lots (not the original site):
`/saigon?debug=1&hud=0&hour=13&t=-78,32.3&ty=0.16&yaw=0&pitch=0.06`.
