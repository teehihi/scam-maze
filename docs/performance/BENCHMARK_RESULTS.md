# SCAMMAZE benchmark results

This report separates the archived **Apple M4 hardware baseline**, the individually scoped optimization experiments through **`abcc2a9`**, and end-to-end measurements of the final review candidate. Scope and hardware are part of every numerical claim.

## Archived and scoped results

- The original `677f5d7` M4 `saigon-macbook.json` contains 21 runs under the original scenario definitions. Preserve it unchanged. Its mixed Sông Xanh GPU P95 of 28.92 ms is historical, not steady-state PBR headroom and not a result on the new branch.
- Round 1 scoped Sông Xanh SwiftShader fixture: main plus shadow triangle submission fell 14.4% at the east street, 10.7% at the front gate, and 8.0% in the night garden. Draw calls increased **298→313, 315→332, 233→311** respectively. Compare absolute counters and methodology in [Runtime rendering optimization](RUNTIME_RENDERING_OPTIMIZATION.md). A separate cooperative-construction fixture had median longest slice **362.3→76.3 ms**, with median finish wall time **364.8→458.3 ms**. These are not full-game metrics.
- Round 2 (`be8fab3` + individual changes): fixed-camera Chromium SwiftShader retail fixture, unchanged triangle submission in every tested pass:

  | View | Main calls | Main triangles | Shadow calls | Shadow triangles |
  | --- | ---: | ---: | ---: | ---: |
  | Wide | 37→11 | 165,954 | 37→11 | 185,392 |
  | Cart close-up | 30→4 | 29,874 | 37→11 | 185,392 |
  | Parking | 38→12 | 185,394 | 37→11 | 185,392 |

- Round 2 isolated Sông Xanh construction, six runs per variant: median largest CPU slice **130.05→55.10 ms**, median summed CPU **365.50→157.00 ms**, median fixture wall time **388.15→188.35 ms**. First run's largest slice **245.7→144.3 ms**; worst observed slice over all six **245.7→189.9 ms**. Browser yielding is included in wall time; network/GLB decoding and full-map rendering are excluded. A separate settled day scene submitted **203 calls / 1,595,319 triangles** on both versions.
- Round 2 isolated traffic CPU replay, **292 vehicles, 156 edges, 320 frames × 4 runs**, same final digest in all runs: median of run P95s **10.700→7.637 ms** for step and **9.408→6.582 ms** for forecast; median of run P99s **13.717→10.200 ms** for step. This is a host-sensitive deterministic replay, not a gameplay-frame result; do not assume it fixes all dense-intersection stalls.

## Final same-content report

The integrated review uses the same final gameplay, map reservations, Sông Xanh furniture and elevator kit in both revisions. The measured runtime trees are local `477d29f` (without the last rendering/traffic optimization pass) and `7a86e34` (with it); subsequent test/documentation-only commits do not change those measurements. This comparison does not quantify earlier streaming groundwork already in both trees.

| Matched workload | Before | After | Interpretation |
| --- | ---: | ---: | --- |
| Sông Xanh construction: median longest CPU slice, 6 runs per side | 277.80 ms | 63.15 ms | Largest observed blocking portion is reduced in the scoped fixture. |
| Construction: median total CPU / finish wall time | 277.80 / 277.85 ms | 211.00 / 266.15 ms | Same 233 collision rectangles; output is cooperatively staged. |
| Sông Xanh settled day frame: calls / submitted triangles | 161 / 1,739,109 | 203 / 1,594,827 | About 8.3% fewer triangles, more calls; identical rendered PNG. |
| 292-vehicle deterministic replay: median-of-run step P95 | 15.3582 ms | 10.9530 ms | Same sampled trace on all 8 runs; not in-game FPS. |
| Same replay: median-of-run step P99 | 31.7004 ms | 38.3396 ms | No P99 win; host variability and outliers remain visible. |
| Same replay: median-of-run forecast P95 | 13.2080 ms | 9.1656 ms | Separate phase timing, not a drop-in proxy for frame cadence. |

The trace digest is `3b328c4d82205ae3e9ec24e03abf0d1d3d17cd73137fbba972abce66f133befd`; the identical rendered Sông Xanh image SHA-256 is `b8e37a2848df29e2c6cdf6b2ab4e49e129a1c4240e3c41249b4ae7dd46f76c19`. The visual scene had the same total geometry triangles (2,102,027); the renderer did not have to submit them all. These are scoped browser construction/visual probes and a CPU simulation. No current Apple M4 is connected. The intermediate production Chrome smoke (`87dbcb0`, SwiftShader) failed to establish actual full-world / New Game readiness, due to renderer termination before a playable window. No FPS, P95/P99 frame-time, draw-call or GPU number is imputed for the unobserved full route. Full-world hardware coverage, Continue browser verification and sustained driving/night measurement remain review gates.

### Reproduce

Follow [Phased benchmark](PHASED_BENCHMARK.md) for exact cold, active streaming, steady, attribution and vehicle commands, including the manually guided real Bus 06 ride. Use the same dev-runner version, browser build, adapter, viewport, settings, route and OS power/display mode on both revisions. Run attribution separately from frame-time measurements. Details on repetitive tests are in [Long-session lifecycle](LONG_SESSION_LIFECYCLE.md).

```sh
node --test apps/game/scripts/benchmark-saigon{,-lifecycle}-lib.test.mjs
pnpm --filter @scammaze/game exec vitest run src/features/testbus/openworld/traffic/__tests__/trafficReplay.bench.test.ts -t 'Saigon deterministic CPU replay'
```
