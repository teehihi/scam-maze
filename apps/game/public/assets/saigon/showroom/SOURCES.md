# D32 electric vehicle display assets

- `vf3-display.glb` and `vf5-display.glb`: optimized from the two GLBs supplied by the project owner. Original mesh and paint textures remain the sources.
- `vf3-white-display.glb`: extracted and simplified from `vinfast_vf3 (1)` in the existing `assets/3d/optimized/MenuBG.optimized.glb`. The menu source is unchanged.
- All three display assets use Meshopt geometry and WebP textures. They are fetched only near the D32 showroom.

- `vinfast-sales.glb`: adapted from the project owner's `sales.glb`. The ten original mesh parts and color atlas were retained at a lower resolution. Added a 17-joint humanoid skeleton and looping `Idle`, `Walk`, and `Talk` clips by hand; no third-party animation. The conversion script is at `apps/game/scripts/showroom/prepare-vinfast-sales.py`, followed by glTF Transform WebP and Meshopt optimization.
