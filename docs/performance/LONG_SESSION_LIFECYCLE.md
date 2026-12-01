# Saigon long-session lifecycle checks

The lifecycle runner keeps **one browser, one context, and one SPA document**. It complements the
existing cold/loading/streaming/steady render benchmarks, which retain their existing meaning.
Use it to detect growth and leaked ownership; do not substitute its diagnostic timings for an FPS A/B.

## MacBook: two terminals, no changes to dependencies

From the root of the SCAMMAZE checkout containing this script, with Node 22.12+ and Chrome installed:

```sh
pnpm install --frozen-lockfile
pnpm --filter @scammaze/game exec vite --host 127.0.0.1 --port 5189 --strictPort
```

Keep that terminal running. In a second terminal at the same repository root, with Chrome foreground:

```sh
PW_DIR="$(mktemp -d)"
npm install --prefix "$PW_DIR" playwright@1.62.1
export PLAYWRIGHT_MODULE="$PW_DIR/node_modules/playwright/index.mjs"
REV="$(git rev-parse HEAD)"
node apps/game/scripts/benchmark-saigon-lifecycle.mjs \
  --base=http://127.0.0.1:5189 --channel=chrome --headed --require-hardware \
  --workload=reentry --cycles=8 --warmup-cycles=1 --width=1280 --height=720 \
  --quiet-ms=2000 --hold-ms=6000 --sample-ms=2500 --timeout-ms=150000 \
  --revision="$REV" --out="artifacts/${REV}-saigon-lifecycle-reentry.json"
node apps/game/scripts/benchmark-saigon-lifecycle.mjs \
  --base=http://127.0.0.1:5189 --channel=chrome --headed --require-hardware \
  --workload=districts --cycles=20 --warmup-cycles=1 --width=1280 --height=720 \
  --quiet-ms=2000 --hold-ms=6000 --sample-ms=2500 --timeout-ms=150000 \
  --revision="$REV" --out="artifacts/${REV}-saigon-lifecycle-districts.json"
```

Use the identical harness and settings for both revisions. The runner first appears in Round 2;
to inspect `be8fab3` without copying code into its worktree, leave the same runner checkout on disk
and point `--base` at a **dev server running `be8fab3`** on a different port. Set `--revision` from
that server checkout (`git -C /path/to/baseline rev-parse HEAD`). Do not use `vite preview`: the live
engine profiler is dev-only. The script only reports whether the WebGL adapter string indicates
hardware; preserve the same exact adapter as well as the same browser, window, and power profile.
`--quality=default` is the ordinary `/saigon` renderer selection; `--quality=high` also adds `hq=1`
(which forces the full city expansion path regardless of detected adapter). `hq=1` does not establish
that the autodetected hardware path and forced path differ. Keep both report settings identical.

Optional follow-up: rerun one workload with `--gc` and a **different output file**. This forces a
collection after each natural anchor and takes a separate sample. Earlier forced collections can
change the behavior of subsequent cycles, so don't compare the natural rows of a `--gc` run to rows
from one without it. Keep separate reports. Memory features require Chromium CDP and can return null.

## What the report can establish

- `reentry`: repeated `/saigon` → menu transitions via the existing SPA router, retaining the same
  document. Each outdoor anchor is held at 13:00 clear with the same view. Menu samples assert that
  the Saigon handles and tracked layout workers are gone. A separate menu canvas may be legitimate.
- `districts`: an authored street anchor, real keyboard movement into/out of the VinFast showroom,
  staged debug camera travel across successive chunks into Sông Xanh, a clear noon anchor, a natural
  transition to rainy night, and a return to the original outdoor view as the weather dries. Capture
  requires the right wetness/clock/night factor and observes queue/resource quiet rather than
  sleeping and assuming readiness. The district must attach its detailed layer on entry and detach
  it after returning; retained detail data can be intentional and is distinct from attached detail.
  Camera travel is a deterministic traversal surrogate, not a real vehicle ride or an elevator trip.
- For real vehicle coverage, run `stream-drive` and `steady-drive` as documented in
  [BASELINE.md](BASELINE.md) and actually board Bus 06. For restart/continue, re-enter the Chapter 1
  route from its gameplay UI, start/restart three times, and run at least three Continue cycles
  while verifying save/location restoration; the `/saigon` runner does not simulate or certify
  these Chapter 1 actions. Include a manual Sông Xanh elevator trip if testing elevator ownership.
- Compare matched rows with the same quality signature, point and collection policy after warmup.
  Review the first/last, observed high-water, and early/late median diffs. Heartbeats contribute to
  high-water only; event-driven worker and request peaks can occur between those snapshots. Asset
  cache hits, failures, intentional cancellations and transferred bytes remain separate.
- The weak WebGL census tracks HTML canvas contexts without pinning them, and distinguishes attached,
  detached (still callable), browser-marked lost and reclaimed observations. This is not a census of
  `OffscreenCanvas`, GPU processes, VRAM, render targets, or all scene objects. Native GPU allocations
  aren't JS heap. DOM/listener totals are Chromium page-target diagnostics, not per-engine ownership.
  Persisted CacheStorage inventory, when supported, covers only cache names matching the project;
  it does not include the browser HTTP cache or decoded models. A rising heap before GC, a warm cache,
  or a single renderer growth point does not prove a leak; inspect sustained matched later cycles
  and heap retaining paths separately. Frame/job profiling instrumentation is active in this run.
- JSON is written atomically after each completed cycle and on failures. A timeout, browser crash,
  missing quality signature, unsupported hardware verification, or retained engine handle must not
  be reported as a successful long session. Read `status`, `completedCycles`, `error` and `issues`.

## Controlled regression found

The baseline `OpenWorldEngine` exposed `window.__saigonWorld`, whose command closures capture the
engine. Engine disposal did not clear that global. A targeted test using the real expose/dispose
methods failed against `be8fab3`. It now verifies that the disposing owner clears its own handle,
and that an older engine cannot clear a newer engine's handle. That releases the proven stale root;
it does not quantify reclaimed bytes, driver resources, or frame time. External/embedded engines
that don't publish that handle are unaffected.

```sh
node --test apps/game/scripts/benchmark-saigon{,-lifecycle}-lib.test.mjs
pnpm --filter @scammaze/game exec vitest run src/features/testbus/openworld/world/OpenWorldEngine.lifecycle.test.ts
```
