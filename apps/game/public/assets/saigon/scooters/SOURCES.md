# Saigon scooter assets

The Vario and Vision meshes and PBR textures were supplied by the project owner for use in Saigon. Their Blender exports do not embed a third-party license. This file does not relicense the supplied artwork.

These browser GLBs use reduced geometry, smaller WebP textures and Meshopt compression. Each has one body draw and two wheel draws with independent axle pivots. They are centred on the road, face +Z and use metre units. The source files are not included.

To regenerate with the original owner-supplied `vario.glb` and `vision.glb`:

```sh
node apps/game/scripts/optimize-saigon-scooters.cjs /path/to/source-directory
```

`mtp-rider.glb` uses the owner-supplied helmeted T-pose scan, with its original costume
atlas. The source has no skeleton; the runtime version adds the standard street NPC
joint names and takes a scooter-specific seated pose. It is only used on Vario/Vision.

```sh
node apps/game/scripts/optimize-saigon-mtp.cjs /path/to/mtp.glb
```
