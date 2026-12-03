# Saigon and Chapter 1 follow-up

Comparison baseline: production gameplay from PR #148, before this follow-up. The changes target
the playable Chapter 1 route and shared Saigon engine, not an isolated renderer tier. No change to
the default renderer, graphics preset, resolution, population budget, or road geometry.

| Check | Before | After | Scope |
| --- | ---: | ---: | --- |
| City mesh descriptor median | 776.5 ms | 155.1 ms | Four warmed alternating CPU runs, real expanded 139-road / 4,703-building fixture. Entire output hashes match with the production surface and independently with no surface. One synchronous stage, not the total time to play. |
| Traffic step P95, first CPU pair | 7.93 ms | 4.67 ms | Median across four 320-step measurements of the same 292-vehicle replay. |
| Traffic step P95, reverse-order CPU pair | 4.83 ms | 4.39 ms | Four runs per side; variable cloud load. The sampled vehicle trace had the exact same SHA-256 across all 16 runs in this collision-only comparison. |
| Heavy-rain VinFast walking fixture | ~0.65 m | 20.80 m | Same 22.55-second simulated interval for the affected robed walker. All 451 sampled positions stayed on the walkable sidewalk. No changes to NPC models, budgets, or shelter directives. |

The traffic change avoids constructing axis arrays in an inner collision loop, while retaining
axis order, ties and the same floating-point projections. The replay result isolates this change;
it does not compare the deliberately repaired pedestrian routes or new signal against old behavior.

## Play-flow and map regressions

- Outdoor Continue no longer draws or simulates the obsolete view under the opaque curtain while
  restoring the saved street position. The first live composite still gates entry.
- Warm renderer adoption avoids a duplicate draw behind the Chapter 1 curtain. A renderer that
  cannot produce a live frame shows Retry/Back after 25 foreground seconds of frame wait; that
  timeout excludes terrain preparation. Failed outdoor restoration cannot overwrite the saved pose.
- Ambient walkers stuck on the sidewalk can retrace their existing route. Crosswalk and shelter
  behavior keep priority.
- The northern Lê Lợi × Calmette intersection by Sông Xanh gains a real traffic controller and
  four working signals beside the existing crossings. A car regression verifies red stop and
  green release; the passive T-junction and southern crossing retain their policy. The working
  fallback stays visible if the signal model cannot load.

## Reproduce

For the CPU-only traffic test from the repository root:

```sh
SCAMMAZE_REPLAY_BENCH=1 pnpm --filter @scammaze/game exec vitest run \
  src/features/testbus/openworld/traffic/__tests__/trafficReplay.bench.test.ts \
  --reporter verbose --disableConsoleIntercept
```

For real-device coverage, follow [the main flow guide](MAIN_FLOW_VERIFICATION.md) and
[the phased city benchmark](PHASED_BENCHMARK.md). Keep browser, quality, viewport, save pose,
and scenarios fixed between builds; compare cold and repeat visits. On the primary route also
walk the apartment, use the lift, go outdoors, board Bus 06, approach Phin Nhỏ and the market,
and restore a street save. Hardware FPS, frame timing on low-end devices, and the full
playthrough are not established by the CPU fixtures.

## Hòa Hưng recovery

The default city again builds the authored Hòa Hưng metro construction shell recovered from
the approved review checkpoint: incomplete concrete slabs, open frame, rebar, weathered
surfaces and existing sun/shadow integration. The planned site keeps its footprint and collision.
The hydrated default structure contributes four opaque batches and 5,304 submitted triangles;
two of those batches can cast shadows at the normal hardware tier. It adds no new lights or
reflection pass. This is an authored fallback, not a claim that the original Quixel source pack
is bundled. The repository contains the optional importer and local loader but no Fab payload.
See [setup and exact location](../rendering/SAIGON_HOA_HUNG_CONSTRUCTION.md).
