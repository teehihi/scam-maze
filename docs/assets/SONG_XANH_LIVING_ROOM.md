# Sông Xanh living room assets

The public game includes only the CC BY 4.0 furniture derivatives and the original, unbranded OLED fallback. See the [asset credits](../../apps/game/public/assets/saigon/residences/suites/SOURCES.md) for creators and changes.

For a private preview on a machine where you are entitled to use the source models, put the optimized derivatives at:

- `apps/game/.private-assets/suite-sony-oled.glb` (selected wall-mounted geometry from the supplied Sony BRAVIA XR-77A80L FBX; screen artwork and legs excluded)
- `apps/game/.private-assets/suite-loft-table.glb` (coffee table and its decor, not the supplied Loft's walls or furniture layout)

Run Vite on localhost. The Sony replaces the original television when a suite is visible. The Loft table alternates with the CC BY 4.0 table across mirrored apartments. Missing private files keep their public fallbacks. These private files and the original source archives are not part of Git or copied into the production build.
