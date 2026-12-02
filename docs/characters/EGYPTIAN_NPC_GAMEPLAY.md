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

## Private release

1. Put the three approved derivatives in `apps/game/.private-assets/`.
2. `pnpm dev:game` discovers them at startup and uses them only on loopback. Play
   ordinarily (New Game → street, or `/saigon`); no debug flag is needed.
3. An intentionally **private** production build can be prepared using
   `SCAMMAZE_PRIVATE_NPC_BUILD=1 pnpm build:game`. The build fails if any of the
   three files is missing. Keep the built output private until the original
   asset's redistribution license is established. A normal build publishes
   none of these files and makes no requests for them.

The Humano human models obtained directly from humano3d.com are **not** included
in either build. Their [standard license](https://humano3d.com/terms-license-agreement/)
requires separate permission for integration in games. An order receipt/free
download is not that permission. Do not copy those binaries into any release.
