# Saigon WebGL render attribution

Open the Vite development build at `/saigon?perf=1&perfAttribution=1`, use
**Export JSON** in the performance panel, or call
`window.__saigonEngine.performance.report().renderAttribution`. The browser
runner's attribution mode enables the same capture. Omit the flag for
frame-time/FPS comparison runs. Capture three or more samples at each viewpoint;
periodic shadow or reflection work can otherwise miss the sampling phase.

- **Runtime** samples the first and every 30th world frame callback. It captures
  actual Three r174 WebGL submissions (renderer draw-call and triangle counter
  deltas) for the main camera, shadow maps, reflection, room window/external
  backdrop, fullscreen post processing, warmup and other auxiliary work.
  The same scene drawn into different render targets is not treated as one
  pass. Native transmission is identified from a target change inside the
  owning Three render call; custom callbacks which draw into a new target
  without calling the renderer recursively can appear in that bucket.
- **Startup** captures the explicit synchronous shader/depth warming draws in
  the world constructor. **Background** samples separate streamed geometry
  upload scratch draws and is not folded into runtime. Neither bucket measures
  all compilation or texture initialization; see `startupStages`,
  `cpu.work` and streaming telemetry for those tasks.
- **Rankings** cover draw calls, submitted triangles and synchronous
  `renderBufferDirect` CPU time by category,
  site, render pass/category, scene group, material, object, geometry and tagged models
  (for example, traffic vehicle assets, character templates and the stray dog).
  Site/category labels are best-effort semantic scene tags and names; unknown
  submissions remain visible in the unclassified bucket, and unnamed items
  have per-run identities. These are not GLB-byte or shader-variant inventories.
  Transparency groups use the submitted material (opaque, blended,
  alpha-tested, transmissive, and shadow material). Large ranks are bounded.
- **Unique vs repeated**: unique geometry/material/object figures count distinct
  Three IDs actually submitted on each sampled frame and are averaged across
  those frames. Repeated pass triangles count the triangles for each ID beyond
  the largest pass bucket for that ID, then aggregate. For shared instanced
  meshes or reflection proxies the object and geometry identities can differ.
  This is a measure of multiple submissions, not a claim that all are
  redundant, and not a scene's unique vertex count. Repeated submissions
  within one pass are not counted as cross-pass repeats.
- **Time**: CPU timings are synchronous submission timings. Exclusive scope
  times subtract explicitly wrapped nested render/shadow scopes, and retain
  CPU work inside native transmission. Pass scope timings include attribution
  overhead. Per-asset/category rankings use only actual direct draw CPU time,
  excluding nested direct draws and attribution recording; they do not include
  render-list building, scene traversal, culling, or sorting.
  Where supported, `gpu.mainRender` is a separate asynchronous *composite*
  WebGL timer; it includes work submitted inside its outer scope (potentially
  main, shadow, reflection and post) and does not provide exclusive GPU ms for
  any pass. Unsupported timers stay null. No blocking GPU readback is used.

The previous report's `renderer`, `rendererWindow`, and GPU fields remain
unchanged; they describe the same engine-defined main-render scope as before.
The attribution totals can differ because this capture explicitly includes
the window and warmup draws before that scope, and samples rather than
polls every frame. Benchmarks should only compare like scopes and identical
instrumentation flags. `resetWindow()` clears runtime and background samples
without discarding startup data.

No scene traversal or permanent renderer wrapper is required. On sampled
callbacks the renderer and shadow methods are temporarily wrapped, restoring
original methods and counter-reset settings in a `finally` block. It is
development-only; the regular performance HUD avoids building these rankings
and only the explicit export/report computes them.
