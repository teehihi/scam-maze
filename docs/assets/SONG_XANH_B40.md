# Sông Xanh rear B40 fence: private preview

Third-party model: [Chain-link fence tile background](https://sketchfab.com/3d-models/chain-link-fence-tile-background-d85de17162134178907137e5979930f0) by [trashbinkr](https://sketchfab.com/ChristopherKR), Sketchfab Standard License. Do not publish its redistributable GLB. Existing ornamental railings are the public/default fallback.

For a private preview, place the supplied GLB in `apps/game/.private-assets/sx-b40-local.glb` and open the Vite development server on localhost. The development middleware serves only that path to loopback hostnames. The private file is outside `public/` and is not copied into production builds. Only one of the model's panels is used; its original color/alpha texture can be losslessly repacked before staging.

The local panel replaces only short-run rear service railing. Shared posts, the plinth, ornamental front treatment, and all collision stay unchanged.
