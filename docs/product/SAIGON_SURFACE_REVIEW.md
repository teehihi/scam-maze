# Saigon expansion verification

Scope: the generated `/saigon` extension. The authored `/testbus` implementation and assets are read-only references. The fixed Bus 06 circuit, authored scripts, and shared runtime were not changed.

## What changed

- Live asphalt and sidewalks come from disjoint polygons cut against authored ownership, water and existing solid footprints. Traffic candidates must also have asphalt beneath both directions. Sidewalk bands are trimmed against the same junction surfaces, and the authored Lý Thái Tổ survey road keeps ownership through its physical end.
- The new eastbound Đường 3/2 link starts where the authored asphalt and sidewalks actually stop, after the Long Q9 turnaround. It preserves the 12 m carriageway and 4.4 m sidewalks, then joins a perpendicular public street. The authored U-turn remains in place.
- Utility poles use sidewalk footprints, not segment endpoints alone. Cables require two rendered bases and break at crossing roads or solids. Generated signals search for safe curb-side positions and omit unsafe bases without changing the authored signal builder.
- The authored survey albedo, normal and roughness maps use baked metre-scale UVs. Bridge support and water sit below the running surface. Streetlights fill gaps along avenue and street approaches, and the ground wash scales in X and Z, not X and Y. Outdoor light pooling and botanical batching are reused.
- Nearby frontage gets varied residential doors, shutters, glass storefronts, bay geometry and selected lit windows. Façade detail has a separate upper budget so it cannot suppress sidewalk props and lights.

## Hardware browser review

Use `pnpm dev:game` and compare player-eye-level frames against `/testbus` in the same browser. The `t`, `ty`, `yaw`, `pitch` URL controls still work. Freeze lighting with `hour` only when `debug=1`.

- `/saigon?debug=1&checkpoint=nguyen-trai&hour=12`
- `/saigon?debug=1&checkpoint=ly-thai-to&hour=22`
- `/saigon?debug=1&checkpoint=ly-thai-to-south&overlay=network`
- `/saigon?debug=1&checkpoint=long-q9-east-turn&hour=12` (just after Chú Long Q9, looking east at the expansion)
- Open `window.__saigonEngine.cameraCheckpoints` for additional seeded avenue, residential, commercial, alley and night positions. `overlay=network`, `placement`, `traffic`, `chunks`, or `all` draws the relevant geometry. The debug panel reports sampled asphalt coverage separately from reserved road samples blocked by authored solids.

For acceptance, walk across consecutive intersections and all transitions, then repeat at night. Inspect routes in motion, not just a screenshot. Compare asphalt at grazing angle, the curb at the same position on both sides of each transition, and pole bases with `overlay=placement`. Do not equate polygon checks with visual sign-off or browser performance measurements. The local WebGL diagnostic uses SwiftShader with shadows and post-processing disabled. It is not a hardware-browser frame-time measurement or a substitute for the complete route walk.
