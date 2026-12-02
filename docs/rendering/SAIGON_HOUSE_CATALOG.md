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
The catalog shows preview placements separately from the small mission-route rollout below.

## Find the live 3/2 street fronts

The catalog is for side-by-side comparisons. The café, food, shop
and repair façades integrated into /saigon use the separate
street-front treatment. Head east about 36 m from the VinFast showroom on the
south sidewalk of Đường 3/2, opposite the pocket park. The safe developer camera,
looking south toward the first café, is
/saigon?debug=1&weather=clear&hour=11&t=203.64,-69.47&ty=0.17&yaw=3.1416&pitch=0.10.
The local debug sidebar links to both places. These shortcuts do not move
buildings, change road geometry, or alter the regular game spawn.

## Mission-route rollout

The same three models are now loaded normally in Chapter 1 and /saigon; no catalog URL is
required. The first rollout is limited to four existing non-interactive lots:

- **Bus 06 by Chợ Bình Tây:** one recessed loggia house on the opposite side of Lý Thái Tổ
  (around z = −129.57, look east). The authored market, plaza, stop and businesses are unchanged.
- **Eastern Đường 3/2:** two villas on ordinary lots near the showroom and park.
- **Calmette:** one limestone frontage on the public street outside Sông Xanh.

Do not place these wholesale across the city. The swap changes visuals only, preserves every
existing collider, and refuses lots that have changed or touch protected road space. Existing
geometry remains visible while each shared GLB/LOD pair loads and is prepared by the city's
frame-budgeted GPU queue. Both originals remain if the model is unavailable or cannot fit.
