# SCAMMAZE optimization changelog

Earlier experimental checkpoints listed here identify evidence provenance, not the final review SHA. Keep gameplay/map authorship separate from timing claims; compare the final performance implementation against the same feature/content set.

| Evidence checkpoint | Change |
| --- | --- |
| `677f5d7`, `52656d2` | Original validation and regression-test checkpoints. The 21-run M4 export is historical. |
| `1601258` | Integrated map and gameplay workload for profiling. Changes to the road frontage, bus behavior, Continue/settings, radio and dog-loss HUD/audio are part of the workload and not optimization deltas. |
| `be8fab3` | Phase-aware benchmark and optional WebGL attribution; spatial cells for heavy Sông Xanh foliage, local lift-trim batching and staged construction. Kept originals/collision-critical build until the detailed layer can enter safely. |
| `04e2b18` | Reused static traffic forecast bounds and route probes. Deterministic traffic replay retained the sampled vehicle trace. |
| `8183808` | Runtime batch only the static Bánh Mì cart’s compatible opaque GLB primitives per placed object. Preserved shading/collision/placement, textures, main/shadow totals for triangles, individual placement culling and transparent/animated asset paths. |
| `7d0799e` | Clear an engine’s own disposed debug handle; add reproducible long-session lifecycle benchmark and ownership tests. |
| `abcc2a9` | Divide dense Sông Xanh park and amenity work into resumable slices, use deterministic active-edge paving and equivalent suite-finish texture math. Retain collision order, texture bytes and geometry signatures. |

Do not interpret the scoped experiments as a whole-map FPS or PBR headroom claim. No render-quality reduction, adaptive resolution, asset-density cut, WebGPU migration or photorealistic material overhaul is included in these optimization checkpoints. See [benchmark](BENCHMARK_RESULTS.md), [visual regression](VISUAL_REGRESSION_REPORT.md), [memory](RESOURCE_AND_MEMORY_REPORT.md) and [WebGPU readiness](WEBGPU_READINESS.md).

The single review branch combines the newest layout/placement fixes, Chú Long hoarding, new traffic behavior, and approved Sông Xanh art, then compares optimization against the same feature set. Expected content changes are distinct from optimization. See [benchmark results](BENCHMARK_RESULTS.md) for measured candidate evidence and its limits.
