# Saigon rendering on weaker devices

The low/compatibility profile uses the existing direct WebGL pipeline, caps the standalone
drawing buffer at 921,600 pixels, and skips all-scene boot shader/shadow pre-draws. Nearby asset
staging, cooperative hydration, and the texture queue remain enabled. An embedded Chapter 1
keeps ownership of its shared renderer, resolution, and shadow state; the expansion itself uses
its lower-cost scene variants. No construction, collision, mission, road or Bus 06 geometry
depends on the quality selection.

Low is available via the stored Graphics Setting or `/saigon?quality=low`. Medium/high on real
hardware use the previous quality and prewarm path. Confirmed software rendering takes
compatibility even when high was requested; this is not hardware or high-quality verification.
Auto is used when no explicit setting exists and only chooses compatibility from device hints
when the browser reports both at most 4 GiB of device memory and at most four logical CPUs.
Absence of either hint does not prove a weak device. Standalone TestBus is unchanged.

## Device validation

Use the same suite and quality on the same device before and after a change. The runner
reports actual renderer separately from render profile and the drawing-buffer size:

```sh
node "$BENCH" --base=http://127.0.0.1:5174 --channel=chrome --headed --require-hardware \
  --quality=low --width=1280 --height=720 --repeats=3 --suite=loading --out=artifacts/low-loading.json
node "$BENCH" --base=http://127.0.0.1:5174 --channel=chrome --headed --require-hardware \
  --quality=low --width=1280 --height=720 --repeats=3 \
  --scenarios=stream-residential,stream-commercial,stream-residence,steady-residential,steady-night \
  --out=artifacts/low-stream-steady.json
```

Repeat on an older Windows laptop with integrated graphics, a recent integrated-GPU laptop,
and a representative midrange machine. Keep a high-quality A/B on a capable machine as a
separate result. For mobile, verify controls, WebGL memory, and context restoration on the
actual browser before advertising support. A single software or hardware run is not
evidence that most devices will run smoothly. Inspect P95/P99 and long tasks during streaming,
and separately check the first visible asset frame (a low average with late assets is not a pass).

## Available cloud validation

At 640 × 400 using Chrome with SwiftShader, one cold run reached the playable expansion
marker in 54.0 s (54.3 s from the runner). At baseline `005ee65` the equivalent cold run
did not reach readiness within the 75 s wait and recorded 58.4 s inside the synchronous
boot shader/warm-draw preparation span; the compatibility run records 0.2 ms for that span
because it skips the work. This is a comparison of startup paths at different quality
behavior, not a same-quality hardware A/B. Both residential movement runs on the candidate
ended with a headless Chrome target crash. Actual streaming, frame pacing and device coverage
remain unverified. A skipped draw may shift shader compilation into gameplay, which the
successful loading result does not rule out.

Production build and 27 targeted checks passed (13 gameplay/render-profile tests and 14
benchmark CLI tests). WebGL remains the rendering backend at every quality level.

## Central connector traversal gate

The city uses a 16 m spatial grid for the immutable generated building colliders.
Fixtures that stream in or out stay in the original live list tail. Collision pushes
keep their original order across cells and both resolution passes. This changes
neither geometry nor walkability.

On the Linux test worker, an ordered linear/indexed comparison across 27,011 street
and near-building probes (4,707 static building colliders plus 136 native footprints)
produced **zero coordinate differences**. Seven alternating batch measurements
had medians of 15,925 ms linear and 358 ms indexed, or approximately 0.59 ms versus
0.013 ms per probe in this fixture. Index creation took 6.6 ms once. These are CPU
microbenchmarks, not FPS or startup timings. An experimental spatial draw-batching
change was discarded: it increased draw submissions at the connector and did not
give a clean, visually matched improvement across all four test views.

A production-build, active keyboard probe in the **pre-index** checkpoint
`af4dcc7` entered the connector and moved east from x=3 to past x=19 at z=-188.
SwiftShader reached this in a low preset at 400×250, but advanced too slowly to
finish the route in that run. Later sampled frames submitted around 2.5M triangles
once surrounding assets appeared. That does not establish the speed of a GPU or
confirm or disprove a collision at the far seam. No native device sign-off exists;
do not release based on this result.

With the app preview started and Playwright installed or supplied through
`PLAYWRIGHT_MODULE`, run from the repository root:

```sh
node apps/game/scripts/check-saigon-connector.mjs \
  --base=http://127.0.0.1:5174 --channel=chrome --headed --quality=medium \
  --out=artifacts/saigon-connector.json
```

The gate performs three fresh browser contexts through the same westbound and
eastbound route with real keyboard movement. It checks both endpoints, context
health, p95 ≤ 34 ms, p99 ≤ 50 ms, no sampled interval over 100 ms, and a minimum
sample count. It reports first-frame time separately. Software or unverified
renderers cannot pass; `--software --quality=low` is diagnostic only. The named
connector gate complements, rather than replaces, the full-game main-flow and
phased loading/streaming/steady-state benchmarks.

### First gameplay frame

The standalone /saigon route yields one animation frame so the loading UI can
paint, but starts the regular world render and simulation loop only after the city
mount, initial player pose, and spawn collision are ready. This avoids running
the regular loop on the provisional apartment/default world while the layout
worker is outstanding. GPU initialization and the existing renderer-specific
warm-up paths are unchanged. The debug camera and the actual player spawn are
synced before the first scheduled frame. TestBus still starts immediately and the
embedded Chapter 1 world still uses its host's frame loop.
