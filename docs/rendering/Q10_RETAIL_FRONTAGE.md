# Đường 3/2: storefronts that match the business

The playable Chapter 1 exterior uses `mountSaigonCity → addCityLayer → buildCityMesh`, the
same expansion as `/saigon`. Along Đường 3/2 and the adjacent blocks, selected ordinary
businesses used the same photographic closed-door ground floor as other houses even while
the city data treated the shop as open. The new ground-floor treatments follow that data:

- Cà phê: dark timber and a narrow fascia, a side pickup counter and shallow sunshade.
- Quán ăn: open service counter, lower warm fascia and deeper shade.
- Tạp hóa: a wider band over cool aluminium glazing and asymmetric sliding-door framing.
- Sửa xe: higher painted shutter head, open work bay and a workbench.

The default standalone Saigon layout yields 15 shop bays on nine lots, including two
adjacent retail bays on the north edge of the Đường 3/2 corridor around
`(x=217.6, z=-65.65)`. The layout checks the actual street reservation and protected authored
solids before selecting each bay. The exact live count can vary with reservations.
The effect replaces eligible ground-floor panels only. The original upper façades, homes,
shuttered shops, controls, navigation, traffic, roads, collisions and interiors are not changed.
The unique GS36 art in Sông Xanh and the Trung Nguyệt E-Coffee podium remain their own
authored assets and are not stamped around the city.

## Atlas and cost

One 1024×1024 WebP (~123 KiB) contains eight original Vietnamese fascias and four
high-detail recessed display images. Rectified images are combined with the existing
frames, counter and shutters; they do not add enterable rooms or recursive reflections. The atlas is loaded
asynchronously after the city layer starts (no extra required fetch at menu or loading),
uses one material and one merged draw for every sign and display, and is submitted through the existing GPU
preparation queue in the playable city. All opaque trims use the existing spatial
instanced façade batches; each sign and display is two triangles. The hard cap is 24 bays, all bounded
to the existing corridor. A neutral panel remains if the image is unavailable.
There is no additional per-frame scene scan. This is not a hardware performance claim.

`apps/game/assets-src/environments/saigon-buildings/make-q10-retail-signs.py`
rebuilds the texture with Pillow, Open Sans and Noto Serif (SIL OFL fonts; raster output
only, no new runtime font dependency). Fascias use original text, typography and icons.
The four photographic-style displays were generated for this game (OpenAI ImageGen);
the optimized source is `q10-display-reference.webp`. No copied photographs or logos. Real-world exterior design references:
[GS25 Vietnam storefronts](https://gs25.com.vn/vi/store) and
[Trung Nguyên E-Coffee storefront formats](https://trungnguyenecoffee.com/mo-hinh-cua-hang/).
