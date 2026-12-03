# Saigon ambient pickup

- Model: [Crew-Cab Pickup by Tevy](https://tevy.dev/models/pickup-truck), released under [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/).
- Source versions: [v1 LOD1](https://tevy.dev/models/pickup-truck/v1/lod1.glb) for the exterior/interior; [v1 LOD0](https://tevy.dev/models/pickup-truck/v1/lod0.glb) for the authored generic steering wheel mesh. Source files are unmodified at these URLs. Input SHA-256: LOD1 `d3d4a6692263e82a3a05beb10bde995849a488d8e14502a033567c493d912fb5`; LOD0 `aad5d59ed3c8dc914a42957f7b40d031b04d69cf33921e41c7f24b6381024d89`.
- Build: `node apps/game/scripts/prepare-saigon-pickup.cjs lod1.glb lod0.glb apps/game/public/assets/saigon/traffic/pickup-crew-cab.glb` from the repo root with game dev dependencies installed.
- Runtime derivative preserves the body, cabin, working wheel pivots, separate lights, AO and tire normals. It uses resized embedded PNG data maps, Meshopt and simple tinted glass in place of transmissive glass. No additional decoder or scene refraction pass is required. Approximately 235 KiB, positive Z forward, metre scale, 3.2 m wheelbase.
- Driver: the existing SCAMMAZE seated crew pipeline poses an existing NPC using the authored steering wheel. No new character or texture is downloaded for the driver.
