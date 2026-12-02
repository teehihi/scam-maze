# Sông Xanh renderer pilot

This is a Vite development entry, not a renderer switch for the game. It renders the real
Sông Xanh pool outline (including planter holes), the existing pavement and wave textures, and
three shipped furniture/vegetation assets. Both backends deliberately use the same portable
PBR materials, lighting, viewport, instancing, camera sweep and AA setting. The preview water
is a standard PBR approximation, not the production pool GLSL or reflection capture. No existing
rendering feature is silently removed from the playable route; the game continues to use WebGL.

## Compare on macOS hardware

From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm --filter @scammaze/game exec vite --host 127.0.0.1 --port 5174 --strictPort
```

Open [WebGL pilot](http://127.0.0.1:5174/dev/song-xanh-pilot/index.html?renderer=webgl)
or [WebGPU pilot](http://127.0.0.1:5174/dev/song-xanh-pilot/index.html?renderer=webgpu).
Keep the browser in the foreground. The page stops drawing when idle. **Measure** sweeps
the camera for 12 seconds. The native backend uses the exact device requested from the adapter
whose identity is recorded; unsupported devices show an error and offer the separate WebGL link.
A software adapter or unidentified renderer is never accepted in the hardware report.

Use this from a second terminal with Chrome installed:

```sh
PW_DIR="$(mktemp -d)"
npm install --prefix "$PW_DIR" playwright
PLAYWRIGHT_MODULE="$PW_DIR/node_modules/playwright/index.mjs" \
  node apps/game/dev/song-xanh-pilot/bench.mjs
```

The script alternates backend order, reuses the same 1280×720 drawing buffer, captures proof
PNGs, and writes intervals, P50/P95/P99, worst interval, and >33.33 ms and >50 ms counts to
`artifacts/song-xanh-renderer-pilot/report.json`. These are animation-frame intervals after
initial warmup, not direct GPU execution time. Keep machine power mode, screen and browser fixed.
Do not choose a renderer from these timings unless the PNGs demonstrate comparable visual quality.

## Scope and verification

Both backends render the bounded fixture in Chromium. Tests run by this change include the
frame interval unit tests and native-backend browser smoke with SwiftShader explicitly excluded
from hardware results. Instancing shares geometry/materials, static shadow maps are rendered
once instead of refilled each sweep frame, and no animation runs while idle. The fixture does
not benchmark asset streaming, playable roads, interiors, production reflections or night
rendering. MacBook M4 results and a native full-city port are not claimed. No new dependencies,
third-party downloads, production renderer selection or default-quality changes are introduced.
