# Phased Saigon runtime benchmark

Keep the original `saigon-macbook.json` as a historical baseline for its original definitions.
The legacy scenarios have the same motion, warm-up, timings and JSON schema as before without
`--render-attribution`. Explicit scenario names below record separate loading, active streaming
and steady-state windows. **Compare the same scenario and phase on both builds.** A legacy
`walk`, `residence` or `night` result is not a steady-state result.

## MacBook M4 / Chrome WebGL

On the integrated review branch, the commit titled **Integrate Saigon gameplay, map and assets** contains the same updated content without the last measured rendering pass. The following commit contains the optimization. Test those two commits, not main versus the new assets. In the review worktree, use:

```sh
git log -3 --oneline
git worktree add --detach ../scammaze-benchmark-base "$(git rev-parse HEAD^)"
```

If the branch has acquired more commits, replace `HEAD^` with the commit named above. Keep `BENCH` pointing to the review worktree's runner even when its matching baseline is being served. The earlier baseline does not expose all the same upload-stage/debug counters; use the common legacy scenarios for a like-for-like frame comparison, and run the full phased/attribution suite on the candidate. Missing telemetry is not evidence of improvement.

From each comparison worktree, start its development server in a separate terminal (use the same
port when testing the worktrees sequentially):

```sh
pnpm install --frozen-lockfile
pnpm --filter @scammaze/game exec vite --host 127.0.0.1 --port 5174 --strictPort
```

In the benchmark terminal, from the worktree containing the updated runner:

```sh
PW_DIR="$(mktemp -d)"
npm install --prefix "$PW_DIR" playwright@1.62.1
export PLAYWRIGHT_MODULE="$PW_DIR/node_modules/playwright/index.mjs"
BENCH="$PWD/apps/game/scripts/benchmark-saigon.mjs"
BASE=http://127.0.0.1:5174
REV="$(git rev-parse HEAD)"  # If measuring a different worktree's server, use THAT worktree's SHA.
OUT="artifacts/saigon-${REV}"
mac_bench() {
  node "$BENCH" --base="$BASE" --channel=chrome --headed --require-hardware \
    --width=1280 --height=720 --repeats=3 --revision="$REV" "$@"
}

# Preserve the original seven scenario definitions and reproduce the old comparison.
mac_bench --scenarios=cold,warm,walk,residence,dense,drive,night \
  --drive-ms=90000 --out="$OUT-legacy.json"

# Navigation to the playable expansion marker only (no gameplay FPS).
mac_bench --suite=loading --out="$OUT-loading.json"

# Enter cold content and walk through it; capture the intended active window only.
mac_bench --scenarios=stream-residential,stream-commercial,stream-residence,stream-rotate,stream-interior,stream-fast \
  --quiet-ms=2000 --quiet-timeout-ms=45000 --capture-ms=14000 --out="$OUT-streaming.json"

# Warm stationary day/night and architecture shots, 60 s walking, and warm rotation.
mac_bench --scenarios=steady-day,steady-night,steady-residential,steady-residence,steady-walk,steady-rotate \
  --quiet-ms=2000 --quiet-timeout-ms=45000 --steady-stationary-ms=30000 --steady-walk-ms=60000 \
  --capture-ms=14000 --out="$OUT-steady.json"

# Guided actual vehicle samples. Board, sit and confirm on prompt; do not skip the ride.
mac_bench --scenarios=stream-drive,steady-drive --drive-ms=90000 --out="$OUT-bus.json"

# Separate diagnostic pass. Never mix expensive attribution windows into regular timing deltas.
mac_bench --scenarios=steady-residential,steady-residence,steady-night \
  --render-attribution --out="$OUT-attribution.json"
```

Keep the opened browser foreground, use the same Chrome build, displays, power/thermal state,
revision-independent camera inputs, server mode, and viewport on both compare runs. The display
and operating-system caches are not controlled by this script. If the browser profile shows a
software or unverified backend, fix Chrome acceleration rather than dropping `--require-hardware`.
Any unsupported pass timing remains unmeasured; do not use SwiftShader as an Apple M4 comparison.

Complete `--suite=streaming` and `--suite=steady` also exist; both include a manually guided
Bus 06 ride and require headed mode. `--suite` is mutually exclusive with `--scenarios`.
Phased scenarios each use a new browser process and context. Warm startup explicitly primes and
stabilizes its own context before reloading. You may run the same updated runner file against both
a baseline and candidate server; turn attribution off if the baseline has no attribution hook.

## What each scenario measures

| Phase | Scenario | Prescribed action |
| --- | --- | --- |
| Loading | `startup-cold`, `startup-warm` | Navigation to the route's first expansion update after spawn preparation. Keep timed pre-ready stage spans, long task starts before readiness, and separate observed runner wait. Do not report gameplay FPS or percentiles from this window. |
| Streaming | `stream-residential`, `stream-commercial` | Wait at original spawn, begin the capture before staging at a reproducible district anchor, then hold real walking input. Setup placement is synthetic and included to observe arrival work; the walk itself is real. |
| Streaming | `stream-residence` | Begin outside the Sông Xanh prefetch radius with detailed residence not yet built; take a reproducible stepped approach and require detail activation. |
| Streaming | `stream-rotate` | Two prescribed camera rotations at Long Q9 without facing every direction in advance. |
| Streaming | `stream-interior` | Enter and leave the VinFast showroom with real keyboard movement and verify both transitions. |
| Streaming | `stream-fast` | Synthetic high-speed, 280 m arterial traversal, not a vehicle physics measurement. |
| Streaming | `stream-drive` | Actual passenger ride without preheating the corridor; require 15 m progress and two mapped junctions. |
| Steady | `steady-day`, `steady-night`, `steady-residential`, `steady-residence` | Warm stationary views at Long Q9, a residential street and Sông Xanh, usually 30 s each. Sông Xanh must already be detailed. |
| Steady | `steady-walk` | Warm a short road segment and walk it back-and-forth continuously using real keyboard input, usually 60 s. |
| Steady | `steady-rotate` | Warm all the headings of the prescribed rotation; repeat the same rotation with measurement reset. |
| Steady | `steady-drive` | Pre-warm the actual Bus 06 corridor at 20 m intervals, wait at the original stop, then measure the real ride. If streaming continues during the ride, the steady result is invalid. |

Steady requires observed chunk hydration, asset staging and engine upload queues to be idle;
browser-observed matching asset requests and reported pending residence work must also be idle. The resource/activity signature must
hold for the configured quiet period while real frames continue advancing. Timeouts and capability
failures are explicit. New streamed GPU work, hydration, network requests, renderer resource churn
or backgrounding the document during the capture invalidates a steady run. A streaming capture
with no observed streaming evidence is not aggregated as active streaming. Invalid captures retain
their raw samples and reasons, but are excluded from all comparative medians. Failed scenarios
produce partial diagnostics and non-zero exit status. A routine report may still omit
uninstrumented work and cannot prove all browser internals were idle.

For lengthy phased windows, the dev profiler retains enough frame samples for the requested
duration (including a 60 s walk at 120 Hz). Legacy/manual windows keep the original 4,096 sample
cap. Any phased window with unexpectedly evicted frame samples is invalid rather than presenting
partial percentiles as full-window results. Phased runs hide the dev HUD to avoid periodically
sorting a growing sample buffer while measuring; legacy runs keep the previous HUD behavior.
Use the same dev-only retention and HUD changes on both servers for clean phased comparisons.

Phased window network counts are changes in observed asset counters between measured boundaries,
not complete transfer timing nor a peak for the measured window. The top-level `network` block
covers the whole scenario, including setup. Exact snapshots and work evidence are stored in
`detail`. Camera paths, pose, weather, graphics settings and revision must match before claiming
an improvement. In attribution mode the public `performance.renderAttribution` report separates
runtime, startup and background passes. It is diagnostic, not a replacement for the timing suite.

Runner checks:

```sh
node --test apps/game/scripts/benchmark-saigon-lib.test.mjs
```
