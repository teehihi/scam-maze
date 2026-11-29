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

## Streetscape and façades

The dynamic asphalt owns the lane paint and curb extents and uses the same wet asphalt material as the authored boulevards. Generated street sidewalks reuse the red brick PBR set from the eastern Lý Thái Tổ sidewalk; parks and structural decks retain their own finishes. The authored sidewalks are unchanged. Four-lane routes get directional separators and lane dashes; narrow hẻm have no centre paint. Zebra stripes and stop lines follow actual traffic approaches, so a T junction does not paint across its missing fourth leg. Major three-legged junctions and four-legged intersections can have traffic signals; narrow local T-junctions remain yield-controlled. The Long Q9 portal adds shared-simulator through movements while keeping the pre-existing U-turn and Bus 06 route.

The WebP atlas at `apps/game/public/assets/saigon/textures/q10-shophouses-albedo.webp` was generated with the image tool in a 3 × 2 grid of six front-facing, unlabelled District 10 shophouses. Photo references: [Lý Thái Tổ, ward 9](https://commons.wikimedia.org/wiki/File:Ly_Thai_To_street.ph%C6%B0%E1%BB%9Dng_9,_Qu%E1%BA%ADn_10,_TPHCM,_Vi%E1%BB%87t_Nam_-_panoramio.jpg) and [Lý Thái Tổ at Sư Vạn Hạnh](https://commons.wikimedia.org/wiki/File:L%C3%BD_Th%C3%A1i_t%E1%BB%95_v%C3%A0_S%C6%B0_v%E1%BA%A1n_h%E1%BA%A1nh-ph%C6%B0%E1%BB%9Dng_10,_Qu%E1%BA%ADn_10,_H%E1%BB%93_Ch%C3%AD_Minh,_Vi%E1%BB%87t_Nam_-_panoramio.jpg). No pixels from the source photos are shipped. The atlas is mapped once to each realistic-width street-facing bay, not repeated across every wall or used as a backdrop.

### Long Q9 visual continuity

The actual TestBus boulevard sidewalk at the join uses gray granite; its separate Lý Thái Tổ east sidewalk uses small weathered pavers. Use matching granite material and phase for the first 15 m of the new connection, then subdued clay pavers at a curb joint. Near the street, taller generic cylinders are replaced by a lower street wall with upper-window recesses, canopy geometry and balcony ledges, without moving the collision footprint. Planting bases are placed only on the clipped sidewalk, away from conflicting furniture and lanes. Reference: [Quận 10, Thành Thái / 3 Tháng 2](https://commons.wikimedia.org/wiki/File:Ng%C3%A3_t%C6%B0_Th%C3%A0nh_th%C3%A1i-Ba_th%C3%A1ng_hai_%2CNguy%E1%BB%85n_tri_ph%C6%B0%C6%A1ng-ph%C6%B0%E1%BB%9Dng_9%2C_Qu%E1%BA%ADn_10%2C_TPHCM%2C_Vi%E1%BB%87t_Nam_-_panoramio.jpg). This is a visual approximation, not a recreation of each business or building.

### Day sky, planting, and model-only props

The Long Q9 curb now has a separate batch of mature shade-tree crowns. Sidewalk positions must be paved, avoid protected solids and junction mouths, and leave the walking path clear. New façade trim, window mullions and awnings give neighboring bays different profiles. The generated daytime panorama is shipped as a small WebP used only by the visible `/saigon` dome; after dark the texture contributes zero and the original wind, night, fog and illumination remain in charge.

Expansion furniture and residents no longer have cuboid/capsule render fallbacks. Bins, table sets, scooters and the battery swap station use checked-in models. Remove a missing model from the view rather than replacing it with a shape. The road, tree, curb and building structure geometry remains separate from these props.

### Long Q9 pedestrian crossing

`/saigon?debug=1&checkpoint=long-q9-crosswalk&hour=12` looks at the new mid-block zebra at x=169. Both kerb landings and the asphalt must exist before loading it. Two vehicular approaches have mast-arm signals, with a protected crossing phase rather than an invented perpendicular street. Daytime cloud contrast and the view near the horizon were adjusted without changing the original night shader inputs.

### Park pads and the far end of the asphalt

A road surface may be present and textured while a pre-existing park slab obscures it. The ground-pad renderer now cuts grass and courtyard paths against the final asphalt and sidewalk polygons before meshing, rather than raising the road or relying on draw order. Park trees also avoid the reserved carriageway and paved sidewalk.
