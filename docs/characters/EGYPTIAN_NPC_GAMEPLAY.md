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

## Included in normal checkouts

The project owner confirmed permission to publish the ten optimized runtime GLBs
on 2 December 2026. Only those runtime files are included; original FBX files,
archives, and private licensing records are not published.

Pull the branch and use `pnpm dev:game` or `pnpm build:game` as usual. No ZIP,
private folder, environment variable, or preview flag is needed. Existing
unbundled branches can still use the previous local build input. Development
replacement previews remain available only over loopback.

The ten appearances reuse three Egyptian pedestrian designs, four animated
Humano street models and three posed Humano vendor models. They share the same
movement, collision, interactions and weather behavior as the normal crowd.
