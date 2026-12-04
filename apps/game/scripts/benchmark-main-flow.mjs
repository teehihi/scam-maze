#!/usr/bin/env node
/** Use actual menu buttons and the playable Chapter 1 renderer. Run against a production preview. */
import { writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";

const opts = Object.fromEntries(process.argv.slice(2).map(s => s.replace(/^--/, "").split(/=(.*)/s, 2)));
const base = new URL(opts.base ?? "http://127.0.0.1:5174/");
if (!["http:", "https:"].includes(base.protocol)) throw new Error("Use the full HTTP(S) URL of the game.");
const scenes = (opts.scenes ?? "new,continue-room,continue-street").split(",");
if (!scenes.length || scenes.some(s => !["new", "continue-room", "continue-street"].includes(s))) throw new Error("Unknown scene.");
const quality = opts.quality ?? "medium";
if (!["low", "medium", "high"].includes(quality)) throw new Error("Expected low, medium or high quality.");
const seconds = Number(opts.seconds ?? 15);
if (!Number.isFinite(seconds) || seconds < 3 || seconds > 120) throw new Error("Use a capture window between 3 and 120 seconds.");
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const browser = await chromium.launch({ channel: opts.channel ?? "chrome", headless: false });
const report = { base: String(base), quality, viewport: [1280,720], seconds, revision: opts.revision ?? null,
  chrome: browser.version(), scenes: [] };
const path = opts.out ?? "artifacts/main-flow.json";
const persist = async () => { await mkdir(dirname(path), { recursive: true }); await writeFile(path, JSON.stringify(report, null, 2) + "\n"); };

function tail(values, q) {
  const sorted = [...values].sort((a,b) => a-b);
  return sorted.length ? sorted[Math.ceil(sorted.length*q)-1] : null;
}

async function play(ctx, scene, visit) {
  const page = await ctx.newPage();
  const requests = new Set();
  const errors = [];
  const entry = { scene, visit, ready: false };
  report.scenes.push(entry);
  try {
    page.on("request", request => requests.add(new URL(request.url()).pathname));
    page.on("pageerror", err => errors.push(err.message));
    await page.goto(new URL("/", base).href, { waitUntil: "domcontentloaded", timeout: 90000 });
    const button = page.getByRole("button", { name: scene === "new" ? /^new game/i : /^continue/i }).first();
    // Actionability includes the menu's startup curtain: never script-click through it.
    await button.click({ trial: true, timeout: 90000 });
    entry.menuMs = await page.evaluate(() => performance.now());
    await page.evaluate(() => { window.__mainFlowProbe.pressedAt = performance.now(); });
    await button.click({ timeout: 15000 });
    await page.getByTestId("room-chapter-page").waitFor({ timeout: 90000 });
    await page.getByTestId("scene-transition").waitFor({ state: "hidden", timeout: 90000 });
    if (scene === "continue-street") await page.getByTestId("outside-hud").waitFor({ timeout: 30000 });
    const result = await page.evaluate(() => {
      const probe = window.__mainFlowProbe;
      const contexts = Array.from(document.querySelectorAll("canvas"), canvas => probe.contexts.get(canvas)).filter(Boolean);
      const gl = contexts.at(-1);
      const debug = gl?.getExtension("WEBGL_debug_renderer_info");
      const gpu = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null;
      const controlled = Boolean(navigator.serviceWorker?.controller);
      return {gpu, controlled, start: probe.pressedAt, playableMs: performance.now()-probe.pressedAt,
        canvas: contexts.length, buffer: gl ? [gl.drawingBufferWidth, gl.drawingBufferHeight] : null };
    });
    Object.assign(entry, result);
    if (!result.gpu || /swiftshader|llvmpipe|software|offscreen|basic render/i.test(result.gpu)) throw new Error("Hardware acceleration was not verified.");
    entry.ready = true;
    if (scene === "continue-street") {
      console.log("Use W/A/S/D and look around the saved street now. Keep this Chrome window foreground.");
    }
    entry.window = await page.evaluate(ms => new Promise(resolve => {
      const probe = window.__mainFlowProbe;
      const begin = performance.now(), frames = [];
      let last = begin, hidden = document.hidden;
      const observer = () => { hidden ||= document.hidden; };
      document.addEventListener("visibilitychange", observer);
      const sample = stamp => {
        if (stamp - begin >= ms) {
          document.removeEventListener("visibilitychange", observer);
          resolve({ frames, hidden, loadingTasks: probe.tasks.filter(t=>t.startTime>=probe.pressedAt && t.startTime<begin),
            captureTasks: probe.tasks.filter(t=>t.startTime>=begin) });
        } else {
          if (last > begin) frames.push(stamp-last);
          last = stamp;
          requestAnimationFrame(sample);
        }
      };
      requestAnimationFrame(sample);
    }), seconds*1000);
    const { frames, hidden, loadingTasks, captureTasks } = entry.window;
    entry.window = { samples: frames.length, hidden, p50Ms: hidden ? null : tail(frames,.5),
      p95Ms: hidden ? null : tail(frames,.95), p99Ms: hidden ? null : tail(frames,.99),
      over50: frames.filter(n=>n>50).length, loadingTasks, captureTasks };
    entry.cache = await page.evaluate(async () => {
      const timing = performance.getEntriesByType("resource").filter(e => new URL(e.name).pathname.startsWith("/assets/"));
      const name = (await caches.keys()).find(key => key.startsWith("scammaze-story-assets-"));
      return { resourceCount: timing.length, observedTransferBytes: timing.reduce((a,e)=>a+e.transferSize,0),
        storedEntries: name ? (await (await caches.open(name)).keys()).length : 0 };
    }).catch(()=>null);
    if (hidden) throw new Error("Capture invalid: Chrome was backgrounded.");
    if (errors.length) throw new Error("The game reported browser errors.");
  } catch (error) {
    entry.error = String(error);
    // Preserve CPU evidence even when the renderer cannot reach a valid frame.
    // This is never a substitute for the hardware gate above.
    if (!page.isClosed()) {
      let diagnosticTimeout;
      try {
        entry.incompleteStartup = await Promise.race([
          page.evaluate(() => {
            const probe = window.__mainFlowProbe;
            if (!probe?.pressedAt) return null;
            return { elapsedMs: performance.now()-probe.pressedAt,
              longTasks: probe.tasks.filter(task => task.startTime >= probe.pressedAt) };
          }),
          new Promise(resolve => { diagnosticTimeout = setTimeout(() => resolve(null), 3000); }),
        ]);
      } catch { entry.incompleteStartup = null; }
      finally { clearTimeout(diagnosticTimeout); }
    }
    process.exitCode = 1;
  } finally {
    entry.errors = errors;
    entry.requests = [...requests].sort();
    await page.close().catch(()=>{});
    await persist();
    console.log(scene, visit, entry.error ?? `${entry.playableMs.toFixed(0)} ms to first revealed scene`);
  }
}

try {
  for (const scene of scenes) {
    const ctx = await browser.newContext({viewport:{width:1280,height:720}});
    await ctx.addInitScript(({ scene, quality }) => {
      if (!/^https?:$/.test(location.protocol)) return;
      localStorage.setItem("scammaze_settings_v1", JSON.stringify({ language:"en", graphicsQuality:quality, soundEnabled:false }));
      if (scene !== "new") localStorage.setItem("scammaze_save_v3", JSON.stringify({
        formatVersion:3, contentVersion:"ch1-last-submission-4", chapterId:"chapter-1", sceneId:"apartment",
        savedAt:"2026-12-01T00:00:00.000Z", progress:{ checkpointId:"start", actions:[{type:"START_CHAPTER"}],
          playerPose:scene === "continue-street" ? {position:[408.2806,.16,-187.1525],yaw:1.83,placement:{version:1,space:"saigon",pitch:-.24}} : null }
      }));
      // Inspect the game's existing context only; don't allocate a throwaway renderer.
      const probe = window.__mainFlowProbe = { contexts:new WeakMap(), tasks:[], pressedAt:0 };
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(...args) {
        const context = Reflect.apply(getContext,this,args);
        if (context && args[0] === "webgl2") probe.contexts.set(this,context);
        return context;
      };
      if (PerformanceObserver.supportedEntryTypes.includes("longtask")) {
        new PerformanceObserver(list => {
          for (const item of list.getEntries()) probe.tasks.push({startTime:item.startTime,duration:item.duration});
        }).observe({type:"longtask"});
      }
    }, {scene,quality});
    try {
      await play(ctx,scene,"first");
      await play(ctx,scene,"repeat");
    } finally { await ctx.close(); }
  }
} finally { await browser.close(); await persist(); }
