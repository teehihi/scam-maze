# Runtime rendering optimization

## Scope and checkpoints

- Original runtime: `677f5d7`; original regression-only checkpoint `52656d2`.
  Keep the 21-run Apple M4 `saigon-macbook.json` report unchanged.
- Integrated workload: `1601258`. Reused prior code ancestry and applied each validated
  feature once: revised Lý Thái Tổ frontage (47–81 m smooth taper, not the old kinked
  curb), Buýt 06 stop priority, Continue/settings, radio, and dog-loss HUD/audio.
- Instrumented comparison point: `40d4c38` (integrated workload plus the phased runner and
  opt-in attribution, before the rendering and residency changes below).
- Candidate keeps the same loading, worker, map layouts, collision, road graph, asset
  quality, PBR properties, textures, clock and NPC/traffic density. No WebGPU migration.

## Diagnosis and candidate

1. **Separate loading, active streaming and steady-state.** Preserve the seven historical
   scenario names unchanged for raw comparison. New phased windows use readiness/resource
   stability gates, retain full 60-second fast-refresh captures and reject phases that
   did not actually observe streaming or remained streaming during a steady capture.
2. **Attribute the work.** Opt-in WebGL profiling records actual Three submission deltas by
   main/shadow/auxiliary/transmission/reflection/post-processing and warmup, materials,
   scene groups, sites, known models and object/direct CPU submission cost. Counts of unique
   geometry and repeated submissions are separate. CPU instrumentation is diagnostic only;
   the existing asynchronous GPU timing is a composite, not a guessed time per pass.
3. **Split dense plant instance bounds, not the plants.** In a real rendered Sông Xanh
   fixture, single batches for marigold edging and rose bushes alone submitted as many as
   497,376 and 282,240 triangles respectively in a single pass. Both appeared again in the
   night shadow pass. Partition heavy opaque instances into compact spatial cells and let
   Three cull their full per-cell bounds for each camera. All placement matrices, colors,
   geometry, UVs, materials, transparency behavior and pre-existing LOD populations remain
   unchanged. This reduces triangle work at the cost of some additional small draw calls.
4. **Batch static opaque lift-landing trim.** Reuse the residence's existing material
   instancing for the opaque frame and ribbed header, not the labels, call buttons or moving
   door leaves. The trim remains local to its floor and uses the original dimensions and materials.
5. **Stage residence preparation.** The original three M4 Sông Xanh approaches observed
   98–127 ms total residence build time. Break the same build into material, two tower,
   grounds and amenity stages on separate paint/idle slots, starting in the existing
   prefetch band. Keep the original distant exterior until the detail and collision can be
   committed together. A direct saved/debug entry or reaching the physical boundary
   drains pending work before using that location. Disposed worlds cancel queued work.
   Record both summed build CPU and longest build slice.

## Validated measurements and what remains

[Phased benchmark commands](PHASED_BENCHMARK.md) include exact Mac settings and separate
attribution runs. [Profiler details](RENDER_ATTRIBUTION.md) document timing scopes.
The M4 hardware baseline for the original workload is known; an M4 A/B of the phased
integrated baseline and candidate is **not measured here**. The cloud's SwiftShader is not a
substitute. Scoped WebGL fixtures from this phase are valid for draw/triangle comparisons and
controlled visual inspection but are not steady-state FPS or GPU timings on the Mac.
In particular, do not extrapolate localized Sông Xanh fixes to the 8–10k draws measured
while streaming a full city. Check residential asset/model attribution with the full phased
runs first. The current evidence does not justify a material, density, shadow, render-resolution,
or quality reduction. It also does not establish numerical headroom for a PBR overhaul.

Keep the production shader path in WebGL. This work does not hide entities or alter shader
calibration. See the existing WebGPU feasibility audit in this directory and
the new profiler's renderer-specific hook notes; a future backend needs its own equivalent
submission instrumentation, async timing, and validated custom shader/lighting/reflector ports.

### Scoped rendering and construction study

The render study mounts the real Sông Xanh district and imported park assets in Chromium
SwiftShader, with a fixed camera, 640 × 400 viewport, lighting/time, and unchanged material
settings. Counters below include the fixture's main and shadow submissions; this scene does not
include the main game's full city, NPCs, traffic or every post-processing pass.

| View | Draw calls (base → candidate) | Triangles (base → candidate) | Shadow triangles (base → candidate) |
| --- | ---: | ---: | ---: |
| East street, 13:00 | 298 → 313 | 2,142,195 → 1,834,587 (−14.4%) | 494,484 → 257,796 |
| Front gate, 13:00 | 315 → 332 | 1,829,279 → 1,632,923 (−10.7%) | 466,906 → 274,264 |
| Light garden, 22:00 | 233 → 311 | 3,170,465 → 2,916,293 (−8.0%) | 1,357,428 → 1,256,664 |

The tighter instance cells trade some submissions for less off-frame geometry. Across the day
angles, landing instancing removed 38 draw calls compared with the spatial-partition-only
prototype. The net still adds draws versus base, so these figures do not establish net M4 FPS.
Do not lower quality further on the strength of this fixture.

Independent CPU construction fixture, three runs of each path in alternating order with the
same real constructor on the final source: median longest uninterrupted build slice
362.3 → 76.3 ms (−78.9%); worst staged slice 141.3 ms; median wall-clock finish
364.8 → 458.3 ms. Both paths registered the same 240 solids. This measures a bounded main-thread
chunk with cooperative yielding, not FPS, total game readiness, or a hardware GPU improvement.

Regression: integrated changes 88/88 tests in 9 targeted suites. Candidate 86/86 across
18 targeted suites covering profiler, residence preparation, park/access, map seam and traffic,
plus 9/9 runner tests. TypeScript passed; Vite production build passed in 16.01 s.
These are not a single green whole-repository run for the candidate.

For scale only, 60 FPS allows 16.67 ms total per frame. The historical mixed M4 Sông Xanh
GPU timer P95 of 28.92 ms exceeds that budget; it cannot be used to reserve a positive
steady-state PBR budget until the phased hardware A/B separates streaming and steady costs.

The controlled Sông Xanh screenshot pairs (east street, front gate, light garden) were
byte-identical after fixing the decorative lamp animation clock in the fixture. This is
not a visual sign-off on the full playable map or on transition pop-in.
