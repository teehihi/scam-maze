# SCAMMAZE visual regression report

Visual parity means unchanged authored content, materials, lighting, quality presets, population density and player-visible transitions. CPU-only signatures prove neither rendered parity nor correct gameplay at seam boundaries. Keep matched captures at fixed position/heading/viewport, minute/weather, seed and animation state; note when a scene has finished loading.

| Earlier controlled comparison | Result and limits |
| --- | --- |
| Round 1 Sông Xanh east street, front gate and light garden; 640×400 | Byte-identical PNGs after synchronizing the lamp clock. Includes day and night, but only this fixture, not all gameplay transitions. |
| Round 2 Sông Xanh day; 812×540 | Zero changed pixels in the settled scene with foliage and lantern GLBs. Geometry/instances/indices/attribute digest `d28c228c` on both sides before optional assets; all 233 collision rectangles match in the same order. |
| Round 2 Bánh Mì Cart GLB; 720×560, 403,200 pixels per shot | Other props visible, real lights and shadows: **0 wide / 4 close / 0 parking** pixels with any channel error >2/255. Maximum per-channel errors 1/13/1; worst mean absolute error 0.000184 on an 8-bit scale. Not exact pixel equality for all three. |
| Round 2 292-vehicle CPU replay | Identical state digest; no captured driving or vehicle-render parity claim. |

Evidence retained in the scoped experiment sets (retail `retail-{before,after}-{retail,vendor,parking}.png`; Sông Xanh Round 2 `before.png`, `after.png`, `visual-{before,after}.json`). The selected images are evidence for their own checkpoints only.

## Final candidate sign-off

The final-content before/after Sông Xanh exterior day capture produced byte-identical 812×540 images (PNG SHA-256 `b8e37a2848df29e2c6cdf6b2ab4e49e129a1c4240e3c41249b4ae7dd46f76c19`) with the real park lamps and foliage mounted. Render submissions differ due to intentionally different batching/filtering (see [benchmark](BENCHMARK_RESULTS.md)); the images and 233 collision rectangles do not.

Intended art changes were validated separately: WebGL screenshots reproduced a legacy background building crossing the roof and aisles of Bình Tây. A half-meter ray grid over the market found 520 affected positions before and none after; Cô Ba, mission receipts, and bus stop coordinates stayed unchanged. The approved lift retains its gold exterior, 60% size external call plate, a satin cabin and matching stone floor. In an isolated WebGL build using the actual residence interaction hooks, E called the lift, both doors opened together, departure and each floor prompt were available, and the player reached floor 12 at y=36.14 before both doors reopened. This is not an end-to-end chapter walkthrough.

Full-map fixed-frame comparisons for the residential street, junction, VinFast, Pechonimex, moving Bus 06 and nighttime remain to be taken on hardware; neither an earlier render nor a frame without the assets is represented as final parity.
