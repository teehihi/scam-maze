#!/usr/bin/env node
/** Manual release gate; never interprets software WebGL timing as hardware sign-off. */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { rendererKind } from "./benchmark-saigon-lib.mjs";

const args = new Map(process.argv.slice(2).map(arg => {
  const match = /^--(base|channel|out|quality|headed|software|help)(?:=(.+))?$/.exec(arg);
  if (!match) throw new Error(`Unknown option: ${arg}`);
  return [match[1], match[2] ?? true];
}));
if (args.has("help")) {
  console.log("check-saigon-connector.mjs [--base=http://127.0.0.1:5174] [--channel=chrome] [--headed] [--quality=medium] [--out=artifacts/saigon-connector.json] [--software]");
  process.exit(0);
}
const origin = new URL(args.get("base") ?? "http://127.0.0.1:5174");
if (!["http:", "https:"].includes(origin.protocol)) throw new Error("Expected an HTTP(S) preview server.");
const quality = args.get("quality") ?? "medium";
if (!["low", "medium", "high"].includes(quality)) throw new Error("Expected --quality=low|medium|high.");
const route = new URL(`/saigon?debug=1&quality=${quality}&hour=11&weather=clear&t=-2,-188&yaw=-1.5707963267948966`, origin);
const output = args.get("out") ?? "artifacts/saigon-connector.json";
const software = args.has("software");
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const browser = await chromium.launch({
  channel: args.get("channel"), headless: !args.has("headed"), executablePath: process.env.CHROME_PATH,
  args: software ? ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : [],
});

const report = { route: route.href, runs: [], errors: [] };
try {
  const viewport = software ? { width: 400, height: 250 } : { width: 1280, height: 720 };
  for (let attempt = 0; attempt < (software ? 1 : 3); attempt++) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    const run = { attempt: attempt + 1, viewport, phases: [], errors: [] };
    const started = Date.now();
    report.runs.push(run);
    try {
      page.on("pageerror", e => run.errors.push(e.message));
      page.on("crash", () => run.errors.push("Page crashed"));
      page.on("console", msg => {
        if (/THREE\.WebGLProgram: Shader Error|WebGL context lost/i.test(msg.text())) run.errors.push(msg.text().slice(0, 300));
      });
      await page.addInitScript(({ quality }) => {
        localStorage.setItem("scammaze_settings_v1", JSON.stringify({ language: "en", graphicsQuality: quality, soundEnabled: false }));
        window.addEventListener("webglcontextlost", () => { window.connectorContextLost = true; }, true);
        window.connectorPhase = { active: false, times: [], last: 0 };
        const record = (now) => {
          const sample = window.connectorPhase;
          if (sample.active && sample.last !== 0 && !document.hidden) sample.times.push(now - sample.last);
          sample.last = now;
          requestAnimationFrame(record);
        };
        requestAnimationFrame(record);
      }, { quality });
      await page.goto(route.href, { waitUntil: "domcontentloaded", timeout: 45_000 });
      await page.waitForFunction(() => window.__saigonEngine?.engine?.renderer?.info?.render?.frame > 2 &&
        !document.body.textContent.includes("Đang cấy thành phố"), null, { timeout: 140_000, polling: 300 });
      run.firstFrameReadyMs = Date.now() - started;
      run.renderer = await page.evaluate(() => {
        const gl = window.__saigonEngine.engine.renderer.getContext();
        const info = gl.getExtension("WEBGL_debug_renderer_info");
        return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : null;
      });
      run.rendererKind = rendererKind(run.renderer, software);
      if (!software && run.rendererKind !== "hardware-indicated") throw new Error("Graphics hardware is not indicated; refuse a release verdict.");

      async function driveKeyboard(phaseName, button, x, greater) {
        const phase = { phase: phaseName, targetX: x };
        run.phases.push(phase);
        const clock = Date.now();
        phase.start = await page.evaluate(() => {
          window.connectorPhase = { active: true, times: [], last: 0 };
          return window.__saigonEngine.engine.feet.toArray();
        });
        await page.keyboard.down("Shift");
        await page.keyboard.down(button);
        try {
          await page.waitForFunction(({ x, greater }) => {
            const feet = window.__saigonEngine.engine.feet;
            return greater ? feet.x >= x : feet.x <= x;
          }, { x, greater }, { timeout: software ? 100_000 : 22_000, polling: 120 });
          phase.reached = true;
        } catch (err) {
          phase.reached = false;
          phase.error = String(err);
        } finally {
          await page.keyboard.up(button);
          await page.keyboard.up("Shift");
        }
        const result = await page.evaluate(() => {
          window.connectorPhase.active = false;
          const { engine } = window.__saigonEngine;
          return { end: engine.feet.toArray(), times: window.connectorPhase.times,
            contextLost: window.connectorContextLost === true || engine.renderer.getContext().isContextLost(),
            rendererStats: { calls: engine.renderer.info.render.calls, triangles: engine.renderer.info.render.triangles } };
        });
        const { times, ...rest } = result;
        const sorted = times.toSorted((a,b) => a - b);
        const quantile = q => sorted.length ? sorted[Math.ceil(sorted.length * q) - 1] : null;
        Object.assign(phase, rest, { elapsedMs: Date.now() - clock, samples: sorted.length,
          p50: quantile(.5), p95: quantile(.95), p99: quantile(.99), over100: sorted.filter(t => t > 100).length });
      }
      await driveKeyboard("eastbound", "w", 52, true);
      if (run.phases[0].reached) await driveKeyboard("westbound", "s", -1.5, false);
      run.pass = run.rendererKind === "hardware-indicated" && run.errors.length === 0 && run.phases.length === 2 &&
        run.phases.every(phase => phase.reached && Math.abs(phase.end[2] + 188) < 1 && !phase.contextLost &&
          phase.samples >= 60 && phase.p95 <= 34 && phase.p99 <= 50 && phase.over100 === 0);
    } catch (err) {
      run.errors.push(String(err));
      run.pass = false;
    } finally {
      await page.close().catch(() => {});
    }
  }
} finally {
  await browser.close().catch(() => {});
}
report.pass = !software && report.runs.length === 3 && report.runs.every(run => run.pass);
await mkdir(dirname(output), { recursive: true });
await writeFile(output, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ pass: report.pass, output, runs: report.runs.map(({ rendererKind, firstFrameReadyMs, phases, errors }) =>
  ({ rendererKind, firstFrameReadyMs, phases, errors })) }, null, 2));
if (!report.pass) process.exitCode = 1;
