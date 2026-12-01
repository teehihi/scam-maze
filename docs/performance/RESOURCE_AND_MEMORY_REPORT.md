# SCAMMAZE resources and memory

## Proven ownership issue and candidate fix

Disposing a standalone engine left `window.__saigonWorld` reachable on `be8fab3`. Its command closures retained the retired engine. Round 2 `7d0799e` records and tests the fix: clear the published handle only if the disposed engine is still its owner; an older disposed world must not clear a newer handle. The test proves the stale root was released, not how many bytes Chrome or the GPU driver reclaimed.

The lifecycle harness kept a single browser/context/document, verified **3 re-entry** and **2 district** cycles in a synthetic smoke fixture, and retained a **failed** full-route software attempt (connection reset before any completed cycle). These fixture cycles are not a full-city memory plateau, and the failed run is not a leak observation. Final production-route heap/resource trends and M4 long-session memory remain unmeasured in the combined review.

## Earlier scoped inventory, not global residency

- Bánh Mì cart: 28 opaque primitives → 2, 11,606 triangles, two retained material identities. Battery kiosk: 4 primitives per placement, 77,760 triangles; bin: one primitive, 18,266 triangles. Kept kiosk pieces individually cullable because the wide view already removed one 19,440-triangle piece. These are object/geometry data, not VRAM measurements.
- Sông Xanh exact construction snapshot: 497 geometry-bearing objects / 495 meshes / 295,450 triangles on both versions. Settled day scene: 824 meshes for both (including real lamp and foliage GLBs). Different stage boundaries intentionally give different counts.
- The [graphics audit](WEBGPU_AND_GRAPHICS_BUDGET.md) contains a static GLB asset inventory. File bytes and material/texture declarations are not resident VRAM or submitted draw calls. A texture count by itself must not be converted to driver bytes.

## Same-content lifecycle protocol

Use the existing runner and exact [Mac commands](LONG_SESSION_LIFECYCLE.md), including `--workload=reentry --cycles=8` and `--workload=districts --cycles=20` on each build. Separately exercise real Bus 06, Chapter 1 restart/Continue and the elevator; synthetic district movement is not equivalent. Compare matched anchors and same GC policy: early/late medians, high water, attached/live/reclaimed contexts, renderer texture/geometry counts, DOM/listeners, JS heap, queued work, canceled/failed requests and CacheStorage metadata. Preserve partial JSON and report failed/unsupported rows. Chromium CDP data may be null, the weak WebGL census excludes OffscreenCanvas/GPU-process allocations, and JS heap does not measure VRAM. Distinguish intentionally retained cache data from detached detail graph ownership and genuine monotonic growth.

| Final A/B metric | Result |
| --- | --- |
| Route re-entry and matched districts: JS heap, DOM/listeners, tracked contexts and workers | Not recorded here |
| Geometry, textures, queue and asset-cache lifecycle | Not recorded here |
| Actual GPU memory bytes | Not measured |
