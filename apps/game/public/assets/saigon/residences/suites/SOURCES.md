# Sông Xanh apartment models

Licensed CC0 1.0; download source supplied by Poly Haven and checked against its published file hashes.

| Runtime mesh | Original | Author | Runtime triangles |
|---|---|---|---:|
| media-console.glb | [Modern Wooden Cabinet](https://polyhaven.com/a/modern_wooden_cabinet) | Patrik Pangerl | 4,798 |

PBR maps resized to 384 pixels; static geometry simplified for in-game viewing.

The lobby armchair is reused in the reading nook; its source is in the [lobby credits](../lobby/SOURCES.md). Dining set, kitchen millwork and the public offline television are built in game at apartment scale.

| Diffuse and normal pair | CC0 scanned material |
|---|---|
| porcelain | [Marble Tiles 02](https://polyhaven.com/a/marble_tiles_02) diffuse, normal+height and roughness scans |
| white-oak | [White Oak Veneer](https://polyhaven.com/a/white_oak_veneer) |
| herringbone | [Poly Wool Herringbone](https://polyhaven.com/a/poly_wool_herringbone) |

Material maps are resized to 512 px. The porcelain is a 16-tile 512px scan atlas: natural stone veining taken from square interior crops, colour-balanced to a single satin greige finish; each tile is 600 × 600 mm in the scene with a 4 mm joint. Size and matte finish were cross-checked with [Viglacera UM-6603](https://www1.viglacera.vn/en/building-materials/granite-ceramic-tiles/floor-tiles/granite-tiles/60-x-60/digital-granite-tile-um-6603-id-13057.html). Layout, finish and lighting references: [Grand Park show units](https://market.vinhomes.vn/blog/nha-mau-vinhomes-grand-park), [S3.02 plans](https://market.vinhomes.vn/blog/toa-s302-vinhomes-grand-park), [furnished apartments](https://market.vinhomes.vn/blog/noi-that-can-ho-vinhomes-grand-park) and [The Opus One brochure](https://grandpark.vinhomes.vn/theopusone/wp-content/uploads/2024/10/TOO_Brochure_compressed.pdf#page=33). No reference photographs are distributed.

- `bathroom-warm.glb`: vanity, toilet and enclosed shower from the user-supplied `bathroom_scene.glb`, fitted to the Sông Xanh suite shell.
- `bathroom-modern.glb`: vanity, toilet, shower fitting/screen and sconce from the user-supplied [`modern_bathroom.glb`](https://drive.google.com/file/d/1Kq8TNrKbNT3-qKzlv_mLil8PGwMwl-hi/view), fitted to the same shell. Its legacy specular-glossiness materials were converted to glTF metal/roughness and specular maps.
- Both variants exclude original room walls/backdrops and ship in WebP/meshopt instead of loading the original rooms. Access permission does not establish redistribution rights.

## Living-room furniture

- **suite-linen-sofa.glb** and **suite-wood-coffee-table.glb**: extracted sofa/cushions and table/accessories from [living room](https://sketchfab.com/3d-models/living-room-e27cab42e9934557b407fed8f1d6962a) by [xjm0813](https://sketchfab.com/xjm0813), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Original room shell and unrelated dressing excluded; meshes combined and materials reduced to WebP for the game.
- **suite-tv-stand.glb**: adapted [TV Stand](https://sketchfab.com/3d-models/tv-stand-f6b71d3807d74be69b46cb7b2f2743ad) by [Blaž Mraz](https://sketchfab.com/Mraz3D), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Geometry re-encoded for the game and fitted to the apartment layout.
- Private local previews can use selected parts of [Loft (5) interior for free](https://sketchfab.com/3d-models/loft-5-interior-for-free-883881f6025646c79c92824fdbc8a0cc) by [dasy444](https://sketchfab.com/dasy444) and the supplied Sony BRAVIA XR-77A80L FBX. The user-supplied source archives and derivatives are excluded from public project assets, regardless of preview availability.
