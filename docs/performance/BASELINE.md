# Saigon rendering baseline protocol

Use the same revision, browser build, graphics hardware, driver, viewport, display mode, cache policy,
and stable camera or player actions to compare two captures. Recording and profiling add work;
measure both builds with the same tooling and no other heavy processes. WebGL remains the default.

## Run on a MacBook

Use the same power mode, Chrome version, display refresh rate, external displays, viewport,
and thermal state for each branch. Plug in power, disable Low Power Mode for both runs (or keep
it on for both), and close screen recorders, GPU-heavy tabs, and overlays. Keep the Chrome window
foreground. Run the app with `pnpm dev:game`; the profiler is intentionally absent in production.

Install Playwright outside the repo (no project dependency or lockfile change). Use the same
installed desktop Chrome for both runs:

```sh
PW_DIR="$(mktemp -d)"
npm install --prefix "$PW_DIR" playwright
PLAYWRIGHT_MODULE="$PW_DIR/node_modules/playwright/index.mjs" \
  node apps/game/scripts/benchmark-saigon.mjs \
  --base=http://127.0.0.1:5174 --channel=chrome --headed --require-hardware \
  --repeats=3 --width=1280 --height=720 \
  --revision="$(git rev-parse HEAD)" --out=artifacts/saigon-macbook.json
```

- The default suite runs every automated scenario below. To start with loading, add
  `--scenarios=cold,warm`. Use the same capture duration and order on both branches. Default
  `--capture-ms=14000`, `--settle-ms=1500`; keep more than 100 samples if reporting 1% lows.
- For real driving add `drive` to `--scenarios` in a headed run. Follow the terminal prompt:
  board Bus 06 at Ly Thai To, sit, confirm, and do not skip. The sample starts after actual
  departure and requires route progress and rider positions through two mapped junctions.
  Increase `--drive-ms` equally on both captures if the route has not crossed two junctions.
- If `--require-hardware` rejects the adapter, check Chrome graphics acceleration and
  `chrome://gpu`; never bypass the flag and call an unknown/software result hardware-verified.
  Report the driver/adapter label and refresh rate separately. `--software` is a deliberately
  separate comparison; it is not indicative of MacBook FPS. Use `CHROME_PATH` rather than
  `--channel=chrome` if you need a specific browser executable.
- Alternate baseline/candidate order where practical. A fresh browser process and context are launched
  for each repetition; this does not flush OS filesystem or driver caches. Warm always reloads
  in the same process and context. Reports include per-run failures, comparable renderer
  groups, and medians/ranges across successful repeats; a failed run is never zero FPS.
- Manual browser capture (including Safari): open `/saigon?perf=1`; **Export JSON** saves the
  current sample. Use `window.__saigonEngine.performance.resetWindow()` to begin an action
  after settling, and `.mark(label)` around important events. Append `&perfTrace=1` to log
  startup stages. GPU and heap may be unavailable on that browser.

| Scenario | Capture method |
| --- | --- |
| `cold`, `warm` | New context first load and reload in that context; time to first expansion update plus the initial play window. |
| `walk` | Real keyboard movement at an authored residential-road checkpoint; reject a blocked walk. |
| `drive` | Guided real Bus 06 ride through mapped intersections; no simulated camera stand-in. |
| `fast` | Synthetic high-speed 280 m camera path along the D32 arterial; not a vehicle physics measurement. |
| `residence` | Synthetic approach from reproducible offsets to the authored Sông Xanh parcel; verify detail activates. |
| `vinfast` | Actual keyboard walk from the authored showroom entrance into the building bounds. |
| `dense` | Commercial checkpoint with normal traffic and population enabled; record actual runtime population totals, not the on-camera visible count. |
| `rotate` | Two fixed synthetic camera turns at Long Q9. |
| `day`, `night`, `rain` | Same camera placement at 13:00 clear, 22:00 clear, and 13:00 monsoon. |
| `reentry` | Four SPA menu → Saigon cycles, compare warm same-view canvas, renderer, texture/geometry, and JS heap snapshots. |
| Interior / large GLB investigation | Manual same entrance → elevator → exit, or same vehicle/showroom approach. Inspect cache vs decode/upload with DevTools separately. |

Runner checks: `node --test apps/game/scripts/benchmark-saigon-lib.test.mjs`.

## Metric semantics

- Cadence uses start-to-start frame deltas, excluding hidden-tab periods. The bounded window retains
  4,096 frame samples and the most recent 160 long task details (the total includes evicted entries).
  Percentiles use the measured distribution. **1% low = 1,000 / average ms of the slowest
  ceil(N / 100) frames**, not inverse P99; it is null below 100 frames.
- CPU timings use wall time on the main thread; they may include JS work, driver stalls, or pre-main-pass
  warm draws. CPU submission is not GPU execution. Render counts cover the profiled main render/composer
  passes, not earlier pre-warm or reflection submissions.
- Optional WebGL disjoint timer query measures sampled main-render GPU time, asynchronously. Pending
  results are bounded and thrown away when the browser marks them disjoint. Unsupported is `null`.
- Renderer counts refer to the instrumented Saigon renderer only, not unrelated canvases or extensions.
  Reports include last/mean/peak submitted draws and triangles and active texture/geometry counts;
  growth compares like-view snapshots. JS heap is approximate and normal cold loads/GC may change it;
  a positive delta alone does not prove a leak. Observe increasing later cycles before investigating.
- Chunk hydration latency measures eligibility → actual queue start and start → completion or
  cancellation for jobs that really ran. No jobs observed yields null latency, not zero.
  Asset reveal submit timings are CPU totals, not per-image download/decode durations.
- Scene upload counters cover instrumented queues only. A null count means unavailable, not zero.
  Chromium automation records peak outstanding matching asset requests and received bytes separately;
  the count includes cache-capable requests and is not an estimate of image decode concurrency.
- Long Tasks and JS heap are browser-dependent. A sample that terminates during route loading can still
  leave partial console stage timings and network metadata in the JSON.

## Initial inventory (from source inspection, not measured causality)

- `OpenWorldEngine` initializes WebGL, render targets, sky/PMREM, room, core districts and multiple
  pre-warm variants synchronously before control returns to the page. Browser-bound asynchronous
  loaders don't make model parsing, render submission or all shader stages asynchronous.
- `mountSaigonCity` historically synchronously generated procedural layout and much of the render layer.
  Separate generation, world geometry, collision registration and early expansion update before claiming
  improved responsiveness. A worker can transfer pure layout descriptors, not live Three.js resources.
- `cityAssetReveal`, `WorldStreamer` and residence streaming each schedule work. GPU submit observations
  must be attributable to the queue/engine that performed them. Check for competing warm draws and asset
  uploads when the camera reveals a cold area.
- Chapter loading/cache are separate from scene initialization. A transfer cache hit doesn't avoid mesh
  parsing or creation of GPU resources in a new WebGL context.

Report actual timings, GPU, software hardware, tested scenario(s), and limitations with any conclusion.

## Recorded cold-start attempt, clean main `8b0e906`

Chromium 158.0.8127.0, software WebGL (SwiftShader requested), Linux, Xeon Platinum 8573C host,
640 × 360 at DPR 1. The real route crashed in the runner after 4.266 s, before the first measured
playable frame. Chromium DevTools saw 42 matching asset requests start, three finish, a peak of
39 outstanding, and 27,635,912 encoded bytes on those three completed requests. These are partial
counts, not transferred bytes for the complete scene. No warm-start, frame-time, or GPU baseline
was captured for the full map. Hardware validation is required for comparisons.

The profiler was independently exercised in a browser with a deliberately tiny one-cube WebGL
fixture (41 frame deltas, one draw call, 12 triangles, timer query samples returned, renderer count
1 → 0 after release). That is a tooling smoke test, not a game benchmark.

The first combined worker/budget/profiler candidate was also tried using the same browser/version,
viewport, and software setting. It crashed after 8.186 s. Startup trace captured street furniture
availability (617.9 ms), then renderer/HDR target/room-light setup (47.6 ms); the trace ended
during the following constructor section, before the city layout worker phase. Fifty-two observed
asset requests completed (31,351,667 total encoded bytes) and the peak outstanding count was 39.
The differing failure points make these two censored runs unsuitable as an optimization delta.
A new quantitative claim requires paired, successful captures on a capable hardware browser.

## Layout throughput, compared to checkpoint `bd2b4a2`

Paired **worker vs worker** isolated layout runs (not a rendered game), same Chromium 158/Linux
runner pinned to the same two CPUs, same authored collision input and real seeded city. Three
samples per side, interleaved. A 16 ms timer observed interruptions on the browser main thread.
The prior single paired 4.54 → 6.32 s was **main vs worker**, and is not the before/after baseline
below. Its extra elapsed time was primarily inside the worker compute interval, not in cloning
or the final query restore, and one pair was insufficient to attribute the detailed CPU cause.
The synthetic frame budget benchmark is separate and illustrates queue pacing, not this worker.

| Metric | Checkpoint | Candidate |
|---|---:|---:|
| Median layout wall time (worker request through restore) | 4,509.4 ms | 3,320.6 ms |
| Median compute inside worker | 4,364.2 ms | 3,183.1 ms |
| Longest observed 16 ms main-thread timer interval across the three runs | 45.6 ms | 41.7 ms |
| Median main-thread query re-index | 11.6 ms | 15.0 ms |

The three raw wall samples are 4,509.4 / 4,747.0 / 4,081.5 ms before and
3,493.4 / 3,320.6 / 3,023.7 ms after. Roads, buildings, POIs, props, termination
classifications and generation metrics matched exactly; the walk grid hash matched. This
does not measure input-to-first-playable-frame or the GPU. Hardware results are still required.
The candidate profiler reports each generation phase plus worker startup/transport and main-thread
restore separately. Startup/transport is residual wall time, not a direct clone-only measurement.

Changes: `cityGen.ts` replaces per-sample street owner strings and hash writes with a numeric
raster palette, reuses flood buffers, avoids short-lived neighbor arrays, and uses the existing
parcel index when matching an access repair to structures. The flood traversal order is retained.
`cityRoadNetwork.ts` indexes nearby segments and avoids calculating whole-network components on
every endpoint repair pass. The layout worker keeps the same collision geometry and does not
transfer Three.js renderer objects. The profiling and hardware runner do not change graphics presets.

See [WebGPU feasibility and graphics budget](WEBGPU_AND_GRAPHICS_BUDGET.md) for the asset count
inventory, capability checks, and the hardware procedure. Headroom is unmeasured until successful
runs on the target hardware; there is no production renderer migration or adaptive preset change.


## Hardware-runner validation, checkpoint `bd2b4a2`

The full route on the 640 × 360 SwiftShader runner aborted during cold startup. Timed
constructor stages reached 44.7 ms (renderer, HDR targets, and room light setup), 4,074.7 ms
(atmosphere, room and boarding house), 2,096.1 ms (street, traffic, bus and cast), and 270.1 ms
(core city districts and draw configuration). The browser then crashed before completed boot
warm draws and first playable frame. Warm was skipped. These partial stage timings help
localize work; they are not a newer performance delta or a hardware FPS result.

A synthetic browser fixture exercises capture routing and repeat behavior independently of
the full map. Its numbers must not be added to a hardware performance comparison.
