# Humano resident model proof (localhost only)


> Historical preview workflow: the ten approved optimized NPC files are now
> bundled in the normal checkout. See [normal NPC setup](../characters/EGYPTIAN_NPC_GAMEPLAY.md)
> instead of copying files, building previews, or using a URL flag.

Fab filtered [Humano free listings](https://www.fab.com/sellers/Humano?is_free=1)
returned three models. The files carry Fab Standard License terms. Keep the original downloads
out of the repo. Fab and Humano Store terms are separate; the owner independently
confirmed permission for the specific optimized assets in this project.

| Local name | Listing | Original kind |
| --- | --- | --- |
| `humano-shopping-woman.glb` | [083-5341](https://www.fab.com/listings/5c35b938-f7bd-4407-999f-518b4baa71a9) | Posed black-haired Asian shopper |
| `humano-shopping-man.glb` | [064-4985](https://www.fab.com/listings/e8bf6150-5d85-43d7-9e60-4079ea9f22e0) | Posed shopper |
| `humano-arab-man.glb` | [065-7112](https://www.fab.com/listings/4af29f89-8ebe-4f49-b152-e807315e15b1) | Posed man, no walk animation |

Use the converted GLBs from the three listings. Save the derivatives under
`apps/game/.private-assets/` with the names above; optionally prepare them by
simplifying the body to ~6,500 triangles, small accessories to ~700 each, then
limiting both image dimensions to 1,024 pixels. Do not upload the source files to
the public repo, or copy them to `public/`. Recheck distribution terms before
deploying the embedded assets in the web game.

Run `pnpm --filter @scammaze/game dev` and open
`http://localhost:5174/saigon?humano=1`. Only the first three existing stationary
vendor slots can try these appearances, and only when a slot enters the
existing nearby-visual budget. Missing files fall back to existing models. A
posed mesh is intentionally never assigned to a walker, chatting pair or
rain runner. Without the flag or on a release build behavior and models are unchanged.

## Animated Humano store derivatives (separate localhost preview)

These original store archives are not redistributed or automatically fetched.
The conversion tool writes directly to a private ignored directory. Verify any
future distribution of web-game derivatives separately under the store terms.

| Source clip | Private filename | Slot |
| --- | --- | --- |
| 045-3745-W5, in-place | `humano-walk-w5.glb` | One existing ambient walker |
| 065-6052-W3, in-place | `humano-walk-w3.glb` | Second existing ambient walker |
| 053-2187-ST3 | `humano-talk-st3.glb` | Speaker in one existing conversation pair |
| 066-6642-SL3 | `humano-listen-sl3.glb` | Listener in the same pair |

1. Unpack the matching vendor-supplied LOD2 FBX and 1K Color01, Alpha (when
   supplied), Normal-LOD2 and Roughness maps to an untracked directory.
2. Run from the project root with Blender 4.3 or newer:
   ```sh
   blender -b -t 2 --python-exit-code 1 \
     --python apps/game/scripts/prepare-humano-motion.py -- \
     /path/to/private/lod2-files apps/game/.private-assets
   ```
   Optionally append source IDs from the table (such as `065-6052-W3`) to export just those variants.
3. Run `pnpm --filter @scammaze/game dev`; open
   `http://localhost:5174/saigon?humano=motion` for the animated test.
   `?humano=1` still selects the separate stationary scan test. For the pair, use
   the [Lý Thái Tổ starting viewpoint](http://localhost:5174/saigon?humano=motion&debug=1&weather=clear&t=4.25,-7.25&yaw=2.55&hour=11).

The converter caps each character at about 8,000 triangles and reuses the
original 1K maps. It keeps the native skeleton/clip, omits facial micro-motion
from the two lighter variants, and compresses the listener's robe animation into
14 morph targets alongside its bones. W3 uses 28 morph targets for its clothing.
The measured robe reconstruction RMS on sampled reduced mesh vertices was 2.55 mm
for SL3 and 4.43 mm for W3; these numbers do not measure GPU cost.
Rig-only, root-motion and walk-around alternatives are not selected by this
preview.

The nearby-resident budget is unchanged and no additional agents spawn. The game
requests replacement assets only when the corresponding slot is selected by that
budget, on the ambient work queue. Preview loading, missing files, and states that
require a matching locomotion clip fall back to the original appearance. The
preview may visibly change character appearance when a member of the conversation
moves to cover and later settles; no incompatible motion is played. No hardware
performance results are inferred from the asset counts.
