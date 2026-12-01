# SCAMMAZE WebGPU readiness

**Decision: maintain the current Three.js WebGL production renderer.** This review does not justify WebGPU migration or allocate GPU budget to photorealistic materials. Historical M4 data and localized software WebGL draw improvements are not a paired hardware result. No WebGPU adapter/device parity, production validation or speedup was measured in these experiments.

The [r174 compatibility audit](WEBGPU_AND_GRAPHICS_BUDGET.md) inventories the renderer-specific dependencies. Main migration blockers are GLSL shader injection/variant keys and raw ShaderMaterials; HDR targets and depth-dependent post processing; procedural sky/PMREM; pool and wet-road reflection passes; renderer-specific shadow cadence; streaming shader/texture warmup; and same-renderer ownership across the room/exterior portal. WebGL2 used by the Three common renderer would still follow the different node/material pipeline; API availability is not parity.

Before considering a separate experiment:

1. Obtain paired hardware WebGL evidence on fixed content and settings. Exclude invalid phases and leave unavailable GPU query metrics null. Add long-session and renderer loss/disposal checks.
2. Document stable output/parity fixtures for each system above, then pilot a narrow backend contract on a detached street fixture. Keep gameplay and the live full-fidelity WebGL fallback unchanged. Do not switch backends with an existing cross-scene context or GPU target.
3. Check all quality gates and only then consider a renderer decision. Full runtime P95/P99, resource lifecycle, wet/dry/day/night visual parity, new-game/save restore and unsupported adapter behavior matter more than isolated submission counts. A 60 FPS target allows 16.67 ms per frame; baseline tail, variability reserve and combined effects must be measured before spending any of it.

The realistic PBR overhaul remains a separate phase. Measure new textures/shader variants/reflections individually and together using the same content checkpoints before attributing visual changes to renderer work.
