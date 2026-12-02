# Elevated views: preserve a recognizable wall façade

From the Sông Xanh upper floors, detailed street-facing planes transition to coarse
wall masses. Formerly the coarse shells retained only repeated plaster/brick.
So a row with recognisable individual houses at street level appeared to turn into
plain brown volumes seen across the city. Across the primary bounds we now keep
upper-storey window and balcony rhythm on the existing generated shell faces.

The design follows the varied narrow façades and mixed-height shop-house rows seen
on Ba Tháng Hai Street itself. Examples for art direction only:
[Phường 11 street photo](https://thuviennhadat.vn/bat-dong-san/duong-3-2-o-quan-nao-ban-gap-nha-mat-tien-duong-3-2-phuong-11-quan-10-gia-145-ty-dt-35x10m-7732.html),
[272–274 Ba Tháng Hai, Phường 12](https://thuviennhadat.vn/cho-thue-nha-mat-pho-phuong-12/cho-thue-nha-mat-tien-so-272274-ba-thang-hai-quan-10-giua-su-van-hanh-le-hong-phong-pst150655.html),
and [trungydang's Phường 10 photo archive](https://commons.wikimedia.org/wiki/File:Ba_thang_hai_street-_ph%C6%B0%E1%BB%9Dng_10,_Qu%E1%BA%ADn_10,_TPHCM,_Vi%E1%BB%87t_Nam_-_panoramio.jpg).
None of those photographs are bundled or used as textures. This is not a
building-by-building reconstruction of the surveyed sites.

- Coarse walls use the existing rectified shop-house atlas's upper story only.
  Do not draw shops or opened entrances on upper floors or side walls. A deterministic
  tile choice, more restrained side walls and unchanged roof materials keep related
  façades legible without multiplying assets.
- Fade with **3D** distance (38–104 m), not only X/Z. The out-of-window and rooftop
  sightlines thus work without changing camera, game lighting, fog or vertical culling.
  Near authored geometry, terrain, roads, POIs, colliders, and the near storefront
  panels remain intact. Atlas failure/slow load retains the plain shell.
- The existing instanced wall/roof draw groups are unchanged. A static three-float
  buffer per instance and at most one extra atlas sample per eligible distant wall pixel
  replace extra façade meshes. No new texture file or server request; the near detail
  and remote walls share the same atlas object. Derivative-aware atlas sampling keeps
  mips stable at repeated floor boundaries. Validate GPU cost on hardware rather than
  inferring FPS from the unchanged draw count.

## Earlier residence staging on approach

The Sông Xanh exterior already has a cheap skyline, a fixed 78 m detail threshold,
a 105 m retention threshold, and progressive build slices in the background. For
a plausible inbound step it can now start warming up to 42 m earlier (2.5 seconds
of radial approach, capped); a stop keeps that request, leaving its band cancels
unneeded remaining work. A single large coordinate change or stale timer sample
does not trigger the predictive path. All slices use the same frame-work queue as
other city uploads and hydration rather than competing with a second queue.
Saved poses still validate their colliders synchronously, and no asset is revealed
until the data needed for interaction is ready.

## External models selected for follow-up

- [ModularKit Vietnam, Khoa Nguyen](https://sketchfab.com/3d-models/modularkit-vietnam-40c57d9e7d944ee5a0524f0677349c04):
  CC BY listing, approximately 24.2k triangles for the entire kit. Select individual
  doors, windows and fascia pieces rather than placing the entire kit at each lot.
- [Vietnamese House in 2000s, Khoa Nguyen](https://sketchfab.com/3d-models/vietnamese-house-in-2000s-582936c8eac641a885343e91766e71b1):
  CC BY listing, approximately 8.5k triangles. Suitable as an older southern-house
  candidate, not as a replacement for every modern 3/2 storefront.
- [Fab: Saigon Street in Elevated Metro Line kit](https://www.fab.com/listings/37c8c3f1-79b4-453e-9756-c8f974252438):
  the publisher lists tube-house rows among the kit and FBX with LODs. It is not
  a standalone free shophouse pack. No assets from these listings were downloaded,
  purchased or bundled in this change set.
