# Egyptian pedestrians in the playable city

Three unarmed figures from the project owner's supplied `egyptian_people.glb` were
skinned separately with 16 joints and grounded, looping idle and walk clips: the
draped figure, the light-armored figure, and the cloth-sash resident. Tested on
the Three.js GLTF loader and animation mixer; the original asset and the
derived binaries are not in Git.

The same crowd integration runs in Chapter 1's outdoor expansion and Saigon.
Once the player approaches, eligible street walkers can take one of these looks
without using a query parameter. This changes one existing walking slot per
eight, not population, collision, routes or story roles. Models are downloaded
on the ambient queue, one at a time, shared across matching walkers and released
with the crowd. Distant locations, chapters without the expanded street, and
failed loads retain the original behavior.

| Runtime file | Triangles | Bytes |
| --- | ---: | ---: |
| `egyptian-robed-rigged.glb` | 22,783 | 1,272,404 |
| `egyptian-commander-rigged.glb` | 21,769 | 1,140,136 |
| `egyptian-resident-rigged.glb` | 19,216 | 1,000,064 |

Each has one textured material, original UVs and textures resized to at most
1024 pixels. The shorter gait reduces clipping through long fabric. No cloth
simulation or device performance claim.

## Main game build with the NPC release pack

1. Extract the owner-approved NPC runtime pack to an asset directory outside Git.
   For local development, place the ten GLBs in `apps/game/.private-assets/`
   and start `pnpm dev:game`. Play ordinarily (New Game → street or
   `/saigon`), without a preview flag.
2. Build the normal game with `SCAMMAZE_NPC_ASSET_DIR=/absolute/path/to/pack pnpm build:game`.
   A configured release fails on any missing or invalid GLB. Publish only the
   built `apps/game/dist` using the game's existing hosting pipeline; do not
   commit the pack or raw source files into the public repository.
3. Builds without the pack use the original resident models, without extra
   network requests. The old `SCAMMAZE_PRIVATE_NPC_BUILD=1` flag still builds
   the Egyptian-only set for existing local tooling.

The full pack adds the three figures above, four animated Humano looks for
walking and reciprocal conversations, and three posed Humano looks in existing
stationary vendor slots only. Animation is authored for each model; residents
return to their normal appearance when they need a movement the asset cannot
perform. Egyptian appearances do not consume Humano-assigned walker slots.
The scene cap, collision, routes, weather behavior and story roles are unchanged.

The owner confirmed that they obtained game-use permission. The release pack
contains only optimized runtime derivatives; no license document or source
archives are shipped. Keep the project’s license record separately.
