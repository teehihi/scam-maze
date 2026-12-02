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
