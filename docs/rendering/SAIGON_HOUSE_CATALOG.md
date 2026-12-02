# Saigon townhouse catalog

Open `/dev/saigon-house-catalog/index.html` in the local Vite server. Choose Bùi Thị Xuân,
Lê Lợi, or Hải Thượng Lãn Ông, and use the same angle with the original and proposed asset.
The catalog uses the real Saigon generated street and excludes only verified, ordinary parcels.
If the lot moved, is ambiguous, overlaps a reserved site or no longer fits, the original
remains visible. No production map geometry, collision, or streaming worker is changed.

- Bùi Thị Xuân: one narrow house with deep loggias and vertical wood screens.
- Lê Lợi: two adjacent compact stone-framed office frontages.
- Hải Thượng Lãn Ông: one wider modern villa, with a paler travertine front and offset terraces.

The loggia and office use the shipped Poly Haven Painted Plaster Wall scan (CC0) only on broad
plaster. Openings, limestone trim, wood, paving and glass keep their respective materials.
Far meshes keep the source silhouette and use color only for the plaster. Authored Python
sources and their original atlas files are in `apps/game/assets-src/environments/saigon-buildings/`.
This is a scoped visual preview, not a release of these house replacements to the entire map.

## Find the live 3/2 street fronts

The architectural GLBs above are still catalog previews. The café, food, shop
and repair façades that are already integrated into /saigon use the separate
street-front treatment. Head east about 36 m from the VinFast showroom on the
south sidewalk of Đường 3/2, opposite the pocket park. The safe developer camera,
looking south toward the first café, is
/saigon?debug=1&weather=clear&hour=11&t=203.64,-69.47&ty=0.17&yaw=3.1416&pitch=0.10.
The local debug sidebar links to both places. These shortcuts do not move
buildings, change road geometry, or alter the regular game spawn.
