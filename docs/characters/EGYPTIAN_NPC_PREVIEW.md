# Egyptian NPC: local rig experiment

The supplied `egyptian_people.glb` has five static meshes and no joints. This experiment extracts the short-skirt standing figure (mesh prefix `Slave_Material.` in the source) because it has an open, unarmed pose and exposed legs. The other four are unchanged. The source and derivative are private; redistribution rights have not been verified.

From the repo root, with Blender 4.3+ and the game dependencies installed:

```sh
blender -b --python-exit-code 1 --python apps/game/scripts/rig-egyptian-preview.py -- \
  --source /path/to/egyptian_people.glb \
  --output apps/game/.private-assets/egyptian-pedestrian-rigged.glb \
  --blend /path/to/EgyptianPedestrian.blend \
  --renders /path/to/egyptian-preview-stills

node apps/game/scripts/verify-egyptian-preview.mjs
pnpm --dir apps/game dev
```

Open [localhost:5174/saigon?egyptianNpc=1](http://localhost:5174/saigon?egyptianNpc=1). The preview applies only to the first nearby eligible walking resident already selected under the existing NPC cap. It uses the ambient-frame queue and leaves the normal NPC in place if the asset hasn't loaded or fails verification. This flag doesn't affect regular gameplay, vendor slots, routes, collisions, spawn count, or production assets. Remove the query parameter to turn it off.

The 16-joint rig keeps the original UVs and baked texture, holds the short skirt mostly on the pelvis, and softly blends shoulders, elbows, knees, and wrists. `EgyptianIdle` and `EgyptianWalk` are skeletal, in-place loops. Walk uses a planted-foot phase and local two-link leg IK sampled into the glTF tracks. There is no cloth simulation, finger articulation, or sprint clip. The textured asset is under 1 MiB and has one material and 19,830 triangles. The topology is preserved for this single local preview to keep deformation inspectable; do not use this as a crowd asset without making and validating LODs.

The Node check loads the binary into Three.js, clones it, runs both authored tracks, and checks weights, seam closure, grounded poses and foot movement. Blender renders are model previews, not gameplay screenshots or a GPU benchmark. Do not infer real-game FPS from them.
