# Chapter 1 room-first performance

Production flow: menu → Alex’s room (New Game or indoor Continue), or directly to
the saved street position (outdoor Continue). No prologue. `/saigon` is a useful
secondary diagnostic, not a substitute for the playable Chapter 1 flow.

## What changed

- Paused menu canvas stays only for Cancel during the curtain; it is unmounted
  once the chapter takes over, so its context is not retained during the session.
- The room's procedural noise wraps each corner coordinate once instead of
  repeatedly allocating wrap closures. Tests compare against the original formula
  exactly. City chunk tests use squared distance to the same bounds and radius;
  thresholds, geometry and simulation are unchanged.
- New Game prepares the native Q10 opening window under the existing 15-second
  disclaimer. Indoor Continue defers street work until the room is visible.
  Neither shows the standalone route's prototype skyline: the rain glass stays
  frosted until a real exterior frame is ready. Native street and expansion
  construction use separate scheduler turns; during visible room play, active
  input can defer them only for a bounded period. Optional population and
  vehicle models are staged separately after stepping outside. The exterior
  adapter reuses the room renderer and does not construct a duplicate apartment
  or composer. This is progressive initialization, not a claim that every
  individual constructor is already split into fixed-duration slices.
- Outdoor Continue still waits for collision and restores the saved street
  pose before the curtain can open. The obscured room does not run simulation
  or submit compositor frames while it is waiting for that restore. A warm
  room canvas adopted under the curtain also skips its duplicate warm draw. A
  cold outdoor Continue with a validated street pose no longer explicitly
  compiles and draws the hidden indoor preview before it can attach the street.
  It still prepares the same room engine and arms; the app reveals only after
  restoring terrain, collision and the actual saved street frame. A warm room
  may still be reused. A street-only warmup is never accepted for an indoor entry.
  This removes one known redundant submission, not a measured whole-game gain.
  A regression test drives 60 waiting callbacks and verifies zero world/simulation
  reads until the checkpoint is applied; this is not a frame-time or FPS result.
- New Game and both Continue paths require a composited frame at their actual
  camera. A missing frame after the scene is prepared exposes Retry / Back after
  25 seconds in the foreground; a hidden tab does not consume that budget. This
  guard does not time-limit outdoor terrain preparation or shorten the disclaimer.
  Lost WebGL contexts do not count as a completed frame. Cancel and Retry abort the
  old frame waiter; outside startup also releases the old city and adapter.
- The embedded native street no longer compiles the unused equirectangular
  PMREM conversion at boot. It builds the same day, sunset, and night probes
  in separate preparation turns, before the first exterior frame is eligible.
  The normal renderer still switches to the same baked textures by time of day.
- Near Sông Xanh, a covered outdoor Continue yields between apartment layout
  stages and validates the exact saved pose only after colliders commit. Far
  street saves do not wait for the residence. This does not remove the existing
  emergency synchronous collision path when a live player reaches the parcel
  before any scheduled preparation completes.
- Native opaque street batches expand indexed geometry directly, instead of
  cloning each vertex attribute before expansion. An isolated CPU-only
  construction diagnostic measured median 2,955 ms → 1,961 ms across four
  sequential samples per version. The 915 ordered mesh objects, 494,870
  position vertices and collision hashes matched. This measures native
  street construction, not total loading time, GPU time or Mac/iPhone FPS.
- Direct optional routes no longer initialize menu-only audio, and changing mute
  no longer re-fetches or decodes menu tracks.
- A production-only on-demand, hashed service worker cache covers required menu
  resources and existing story assets. No install-time prefetch or download of
  Hue, UEH, Mien Tay, TestMove or the house catalog. Two independent manifest
  budgets bound the listed resources to 48 MiB for entry assets and 100 MiB for
  street assets. An uncontrolled first visit, private browsing, evicted data,
  range requests or cleared storage can still need the network. Cached bytes do
  not eliminate decoding, construction or GPU uploads.
- The retired street chapter and parked prologue were removed. They were not
  active production content. The 30 exclusive retired MP3s reduce shipped files
  by approximately 4.66 MiB, not New Game network traffic. Active Chapter 1
  dialogue, saves, road connectivity and renderer settings remain in place.
- Huế, UEH and Miền Tây remain available via their own URLs. Their engine and
  translation modules are loaded on entry, not by the main route.

## Reproduce on hardware

From the repo root, serve a build so the real asset worker is enabled:

```sh
pnpm install --frozen-lockfile
pnpm --filter @scammaze/game build
pnpm --filter @scammaze/game exec vite preview --host 127.0.0.1 --port 5174 --strictPort
```

In another terminal from the repo root, with Chrome installed:

```sh
PW_DIR="$(mktemp -d)"
npm install --prefix "$PW_DIR" playwright@1.62.1
PLAYWRIGHT_MODULE="$PW_DIR/node_modules/playwright/index.mjs" \
  node apps/game/scripts/benchmark-main-flow.mjs \
  --base=http://127.0.0.1:5174 --quality=medium --seconds=15 \
  --revision="$(git rev-parse HEAD)" --out=artifacts/main-flow.json
```

The test uses a disposable Chrome context, not your own browser saves. It clicks
the real menu buttons, waits for the live room and the exit of the curtain, and
requires the exterior HUD for the street checkpoint. It repeats each scene in
the same context and records whether the service worker actually controlled it.
Use the same browser, power state, display and quality for both revisions. Keep
the window foreground. Only compare stationary captures or closely matched
manual walking routes. Repeat at `--quality=low` on a weaker device. Run against
commit `951bf5d` and again against the candidate (use the same runner file and
server mode). `--scenes=new,continue-room` can isolate just the two room entries.

Startup elapsed time, resource timings and post-reveal frame intervals are
different measurements. Window P95/P99 and frames over 50 ms are not GPU
execution timings. This runner intentionally rejects software or unverified
renderer identities. For streaming/steady-state instrumentation, retain the
existing [Saigon phased suite](PHASED_BENCHMARK.md) as a supplement and separately
walk the playable chapter through the door and along the 3/2 mission corridor
and Sông Xanh, checking model pop-in, terrain, traffic and checkpoint restoration.

## Known limitations

Cloud Chromium uses software WebGL. In the constrained environment the complete
room renderer crashed during startup on both the original and candidate; there
is no valid hardware end-to-end result from that browser. No FPS gain is claimed.
A CPU-only microbenchmark of the same noise inputs produced identical checksums
and reduced time in that function, not an end-to-end startup measurement.

## Additional playable regressions covered by this change set

- Enter from New Game into Alex’s room, finish the opening monologue, and look
  through the glass before and after. The story no longer builds/displays the
  prototype miniature. The live opening street view is prepared during the
  disclaimer; the window stays frosted until a valid rendered city frame is available.
- Open the thesis. With writing active the laptop still shows the real thesis
  app, alongside the room HUD; rest is suggested by the room HUD at the existing
  fatigue thresholds and taken at the fridge/bed, not via desktop buttons. Mail
  appears as a dismissible side notice; reading it is optional, not a draft gate.
  Press **P** at the laptop (including while the editor has focus if an incoming
  call is ringing). While writing with no ring, **P** stays text and **Alt+P** or
  the phone chip raises the phone. Close it with **Esc** and keep the same draft.
- Enter Song Xanh, call the elevator, then click its panel or press **E**. Use
  **↑/↓**, **Enter**, **Esc**. The authored cab must settle before boarding; if
  the asset actually fails or times out while requested, the one fallback is
  kept and never swapped mid-ride. The destination is built in slices during
  travel and the doors wait for the landing. Check several floors and a return
  trip with a gamepad or keyboard/mouse as applicable.
- Approach Song Xanh at walking and vehicle speeds. Earlier preparation applies
  only while approaching and remains subject to the shared frame-work budget.
  Compare an elevated 3/2 view to ensure far house windows and balcony rhythms
  don't disappear at the detailed-facade cutoff. The verified matched capture
  kept the same draw and triangle counters in a scoped software-rendered scene,
  not in a playable hardware performance comparison.

## Live Chapter 1 graphics budget

The pause settings update the same renderer and exterior adapter; they do not
reload the map, reset the camera, restart a conversation, or touch saved data.
The game keeps the same world and geometry; changing the preset during a session
does not reconstruct traffic, stream already loaded lots again or rebuild the
pool/park detail selected at world construction.

| Setting | Room compositor | Native street effects |
| --- | --- | --- |
| Low | 72% render scale at 1×, capped to a 720p pixel budget; no MSAA, bloom or dynamic shadows | No planar road reflection pass; the existing sky, rain and weather continue |
| Medium | Up to 1.05× with 2× MSAA; bloom/shadows, no room AO | 512² directional shadow map; 256×128 wet-road buffer, renewed every fourth eligible frame |
| High | Up to 1.5× with 4× MSAA and room contact AO | 1024² directional shadow map; 384×192 wet-road buffer, renewed every third eligible frame |

Room ambient occlusion is deliberately not redrawn while the player is
outside: it cannot shade the exterior backdrop. When a software renderer is
detected, the effective tier stays Low and the pause menu reports the fallback.

Unit tests cover changing presets in place and restoring render passes, software
fallback, retaining the current pose object, and separating the lighting budgets.
The settings do not promise representative FPS or high-resolution screenshots:
the public cloud browser could not create a WebGL context, and software Chrome
exited before capturing a verified frame in the normal main flow.
