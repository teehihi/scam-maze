# Saigon broadleaf pilot

The Chapter 1 street expansion and the standalone `/saigon` entry point share this pilot.
It changes existing shade-tree visuals, not planting coordinates, collision, pavement, or missions.

- **Bus 06 / Bình Tây / Phin Nhỏ:** four native trees on the Lý Thái Tổ stopping and walking approach.
  The asymmetric crown is turned away from the storefront; the planted origin and tree-bed solid remain unchanged.
- **Hẻm 434 / Hòa Hưng:** eligible generated trees next to the construction blocks.
- **Sông Xanh:** selected exterior approach trees, not park, pool, or apartment interiors.

The sole embedded GLB is 859,360 bytes. Its near, medium and distant variants contain 5,559,
1,938 and 701 triangles and share textures. Only the active section draws the replacement
when nearby, at most four trees: one near, two medium, and one distant. Near bark only
casts geometry shadows, while compatibility mode stays on the original vegetation and makes
no model request. The original trees remain visible until the upload/warmup queue publishes
the model, beyond the section distance, and after an unavailable asset. There is no added
global render pass. Distances use hysteresis, and the same asset is reused across sections.

For A/B in standalone Saigon, use `?debug=1&hud=0&hour=13&t=-6,-138&ty=.16&yaw=-2.1&pitch=.08`.
Add `&trees=classic` for the unmodified tree visuals. To inspect the far model under the
software/compatibility profile, use `&trees=pilot` with the existing debug flag.
The pilot is more geometrically detailed than the old trees. The modeled street A/B
is not an FPS or frame-pacing result for the full map.

Source: [Tree Small 02](https://polyhaven.com/a/tree_small_02) by Rico Cilliers, Poly Haven,
[CC0 1.0](https://polyhaven.com/license). The street model is a visual stand-in, not a regional species identification.
