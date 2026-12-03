# Saigon traffic life

The shared Saigon TrafficManager still owns navigation, signals, right of way, bus interactions and collision.
The city fleet now fills a bounded set of safe, mid-block positions around Bình Tây/Bus 06,
Hòa Hưng, Sông Xanh and VinFast before populating the wider network. The design does not
spawn new buses, teleport vehicles or change roads. New vehicles are bound in short slices
through the existing browser frame queue. Every insertion rechecks the current player,
bus/curb exclusion, authored blockers and existing traffic. Some positions are intentionally
left unfilled when they are unsafe.

- Standard tier: 272 total maximum generated vehicles (was 260), with up to six priority seeds per area.
- Compatibility tier: retains the existing 160 maximum, with up to three priority seeds per area.
  It does not fetch the optional custom scooters/riders. Its standard scooter still includes a rider.
- The mass fleet now uses the existing `BikeRider_LOD1` body with its rider, retaining the
  original close models on the authored street. LOD1 has 32,043 triangles vs 127,080 in LOD0,
  a 74.8% geometry reduction per default scooter before accessories. Both wheels and rear lights
  remain bound; nearby riders can turn their head using the existing traffic simulation.
- The large streets reuse the in-repository Vario and Vision riders and the Corolla, Savanna, and van.
  No new model is required in the network or build.

The seeded replay uses real city lanes and collision geometry with stubbed visual assets.
The measured standard run seeded 22 priority vehicles across the four areas and compatibility
seeded 12. The existing bus and crossing tests must remain green. The geometry counts above
are source-mesh measurements, not hardware FPS or end-to-end load timings.
