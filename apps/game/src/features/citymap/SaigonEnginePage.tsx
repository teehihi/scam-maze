import { useEffect, useRef, useState } from "react";
import type * as THREE from "three";
import { OpenWorldEngine } from "../testbus/openworld/world/OpenWorldEngine";
import { loadStreetFurniture } from "../khupho/world/streetFurniture";
import { cityCameraCheckpoints, makeCitySurfaceDebug, makeCityUrbanAuditOverlay } from "./citySurfaceDebug";
import { AUTHORED_ROAD_TAIL } from "./citySurface";
import { auditCityUrbanNetwork, type UrbanAuditFootprint, type UrbanAuditResult, type UrbanAuditSignal } from "./cityUrbanAudit";
import { buildCityPedestrianPlan } from "./cityPedestrians";
import { inRealWorld } from "./realWorldFootprint";
import type { CityRect } from "./cityGen";
import { coreWorldBuildingFootprints } from "./coreWorldFootprints";
import { mountSaigonCity } from "./mountSaigonCity";

/** Counts one draw per geometry group as a conservative, pre-render scene estimate. */
function estimateSceneDrawCalls(scene: OpenWorldEngine["scene"]): number {
  let calls = 0;
  scene.traverseVisible((object) => {
    const drawable = object as unknown as {
      isMesh?: boolean;
      isLine?: boolean;
      isPoints?: boolean;
      isSprite?: boolean;
      visible?: boolean;
      geometry?: { groups?: Array<{ materialIndex: number }> };
      material?: unknown | unknown[];
    };
    if (
      !(drawable.isMesh || drawable.isLine || drawable.isPoints || drawable.isSprite) ||
      drawable.visible === false
    ) return;
    const groups = drawable.geometry?.groups ?? [];
    const materials = drawable.material;
    if (Array.isArray(materials) && groups.length) {
      calls += groups.filter((group) => Boolean(materials[group.materialIndex])).length;
    } else {
      calls += Math.max(1, groups.length);
    }
  });
  return calls;
}

type RenderStats = { calls: number; triangles: number; sceneCallUpperBound: number; frameMs: number; fps: number };
type SaigonDiagnostics = Partial<{
  trees: number;
  cityChunks: number;
  corridors: number;
  signalizedIntersections: number;
  cityMedianSegments: number;
  cityMedianLengthM: number;
  cityRoadEdges: number;
  bus06ConnectorEdges: number;
  roadSamples: number;
  missingAsphalt: number;
  blockedRoadSamples: number;
  rejectedUtilitySites: number;
  cityCrosswalks: number;
  cityPedestrians: number;
  cityVehicles: number;
  cityWalkers: number;
  cityGathering: number;
}> & { getRenderStats?: () => RenderStats };
type PreviewDebugStats = RenderStats & {
  trees: number;
  cityChunks: number;
  corridors: number;
  signalizedIntersections: number;
  cityMedianSegments: number;
  cityMedianLengthM: number;
  cityRoadEdges: number;
  bus06ConnectorEdges: number;
  roadSamples: number;
  missingAsphalt: number;
  blockedRoadSamples: number;
  rejectedUtilitySites: number;
  cityCrosswalks: number;
  cityPedestrians: number;
  cityVehicles: number;
  cityWalkers: number;
  cityGathering: number;
};

/**
 * `/saigon` — SÀI GÒN 2026, chạy trên **chính runtime của map chuẩn**.
 *
 * Đây không phải một engine thứ hai "làm cho giống" `/testbus`: trang này dựng đúng
 * `OpenWorldEngine` mà `/testbus` đang chạy — cùng renderer, cùng `AtmosphereSystem` (PMREM ba chế
 * độ ngày/hoàng hôn/đêm, sương, mưa, sấm), cùng ánh sáng, cùng bộ giao thông `SaigonTrafficManager`
 * (đèn QCVN 41:2024, ACC/IDM+, sublane, va chạm OBB, người qua đường, còi), cùng nhà trọ 59 với
 * phòng 6.07, cùng bến xe buýt 06, cùng NPC và âm thanh.
 *
 * Thành phố thủ tục (`cityGen` + `cityMesh` + mặt đường/mặt đứng thật) được **cấy** vào scene đó
 * bằng `addCityLayer` — cùng một hàm `/saigon` bản cũ dùng, nên hình học thành phố không thể lệch
 * giữa hai nơi. Nó chỉ thêm hình, không thay đèn, không thay trời, không thay vật liệu của engine.
 *
 * Người chơi bắt đầu trong phòng 6.07 như thường lệ và bước ra là đứng giữa thành phố.
 */
export function SaigonEnginePage({ onBackToMenu }: { onBackToMenu?: () => void }) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState("Đang dựng Sài Gòn…");
  const [error, setError] = useState<string | null>(null);
  const [debugPanelEnabled, setDebugPanelEnabled] = useState(false);
  const [debugStats, setDebugStats] = useState<PreviewDebugStats | null>(null);
  const [urbanStats, setUrbanStats] = useState<(UrbanAuditResult["stats"] & { ms: number }) | null>(null);
  const [urbanVisible, setUrbanVisible] = useState(false);
  const urbanControls = useRef<{ scan: () => void; toggle: () => void } | null>(null);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    let engine: OpenWorldEngine | null = null;
    let expansion: ReturnType<typeof mountSaigonCity> | null = null;
    let surfaceOverlay: THREE.Group | null = null;
    let urbanOverlay: THREE.Group | null = null;
    const disposeOverlay = (group: THREE.Group | null) => {
      group?.traverse((object) => {
        const lines = object as THREE.LineSegments;
        if (!lines.isLineSegments) return;
        lines.geometry.dispose();
        (lines.material as THREE.Material).dispose();
      });
      group?.removeFromParent();
    };
    let frameId = 0;
    let diagnosticsTimer: number | null = null;
    let measuredFrameMs = 0;
    const frameIntervals: number[] = [];
    let cancelled = false;
    const qs = new URLSearchParams(window.location.search);
    const debugEnabled = qs.get("debug") === "1";
    const urbanEnabled = import.meta.env.DEV && debugEnabled;
    const urbanRequested = urbanEnabled && (qs.get("overlay") === "urban" || qs.get("urban") === "1");
    setDebugPanelEnabled(debugEnabled);

    void (async () => {
      try {
        // Đồ vỉa hè thật phải có **trước** khi dựng: `choLon.ts` chọn prop lúc construct.
        await loadStreetFurniture().catch((err) => console.error("[saigon] đồ vỉa hè lỗi", err));
        if (cancelled) return;

        setStatus("Đang dựng phố Lý Thái Tổ và nhà trọ 59…");
        engine = new OpenWorldEngine(el, undefined, undefined, qs.get("city")!=="0");
        if (debugEnabled && qs.get("weather") === "clear") {
          engine.atmosphere.autoWeather = false;
          engine.atmosphere.setWeather("clear", { immediate: true });
        }
        if (cancelled) {
          engine.dispose();
          return;
        }

        // Một khung hình trước khi dựng thành phố, để khung nhìn đầu tiên có ngay map chuẩn.
        await new Promise((r) => requestAnimationFrame(() => r(null)));
        if (cancelled) return;
        setStatus("Đang cấy thành phố vào runtime…");

        expansion = mountSaigonCity(engine, {
          city: qs.get("city") !== "0",
          attachCore: qs.get("core") !== "0",
          chunkMeters: qs.has("chunk") ? Number(qs.get("chunk")) : undefined,
          forceHighQuality: qs.get("hq") === "1",
          coreHumans: qs.get("humans") === "1",
          coreBaothu: qs.get("baothu") === "1",
          coreNoLife: qs.get("nolife") === "1",
          vehicles: qs.get("veh") !== "0",
          deferAmbient: true,
          wildlife: qs.get("wildlife") !== "0",
          onCoreError: (err) => setError(err instanceof Error ? err.message : String(err)),
        });
        const { city, layer, diagnostics, trafficExtension: extension } = expansion;
        const benchmarks = debugEnabled && layer.surface ? cityCameraCheckpoints(city, layer.surface) : [];
        const checkpoint = benchmarks.find(({ id }) => id === qs.get("checkpoint"));
        if (debugEnabled && (qs.has("hour") || checkpoint?.hour !== undefined)) {
          const hour = qs.has("hour") ? Number(qs.get("hour")) : checkpoint?.hour;
          if (hour !== undefined && Number.isFinite(hour) && hour >= 0 && hour < 24) {
            engine.setAutoCycle(false);
            engine.setTimeOfDay(hour);
          }
        }
        const audit = debugEnabled ? layer.surface?.audit() : undefined;
        if (audit && layer.surface && qs.has("overlay") && qs.get("overlay") !== "urban") {
          const graph = engine.traffic.graph;
          const edges = extension.edgeIds.flatMap((id) => {
            const edge = graph.edges.get(id);
            return edge ? [edge] : [];
          });
          const junctions = extension.intersectionIds.flatMap((id) => {
            const intersection = graph.intersections.get(id);
            return intersection ? [intersection.center] : [];
          });
          surfaceOverlay = makeCitySurfaceDebug(city, layer.surface, audit, layer.rejectedUtilitySites,
            layer.lightSpecs, qs.get("overlay") ?? "all", edges, junctions);
          engine.outdoorRoot.add(surfaceOverlay);
        }

        (window as unknown as { __saigonEngine?: unknown }).__saigonEngine = {
          ...diagnostics,
          get cityVehicles() { return diagnostics.cityVehicles; },
          roadSamples: audit?.samples ?? 0,
          missingAsphalt: audit?.missing.length ?? 0,
          blockedRoadSamples: audit?.blocked.length ?? 0,
          surfaceAudit: audit,
          cameraCheckpoints: benchmarks,
          getResidenceStreamStats: expansion.getResidenceStreamStats,
          getRenderStats: () => ({
            calls: engine?.renderer.info.render.calls ?? 0,
            triangles: engine?.renderer.info.render.triangles ?? 0,
            sceneCallUpperBound: engine ? estimateSceneDrawCalls(engine.scene) : 0,
            frameMs: measuredFrameMs,
            fps: measuredFrameMs > 0 ? 1000 / measuredFrameMs : 0,
          }),
          scene: engine.scene,
          engine,
        };
        const urbanEngine = engine;
        const surface = layer.surface;
        if (urbanEnabled && surface) {
          let report: UrbanAuditResult | null = null;
          let visible = urbanRequested;
          const graph = urbanEngine.traffic.graph;
          const connector = extension.d32Connector;
          const edgeIds = [...new Set([...extension.edgeIds, ...(extension.bus06Connector?.edgeIds ?? []),
            ...(connector ? [connector.eastbound, connector.westbound] : [])])];
          const network = { ...extension, edgeIds };
          const edges = edgeIds.flatMap((id) => graph.edges.get(id) ?? []);
          const coreAttached = qs.get("core") !== "0" && Boolean(city.core.streetId);
          const coordKey = (r: CityRect) => [r.x0, r.x1, r.z0, r.z1].map((n) => n.toFixed(3)).join(":");
          const rebuildOverlay = () => {
            if (!report) return;
            if (!urbanOverlay) {
              urbanOverlay = makeCityUrbanAuditOverlay(surface, edges, report);
              urbanEngine.outdoorRoot.add(urbanOverlay);
            }
            urbanOverlay.visible = visible;
          };
          const scan = () => {
            const t0 = performance.now();
            const seen = new Set(city.buildings.filter((b) => !b.walkable).map(coordKey));
            const footprints: UrbanAuditFootprint[] = [];
            const record = (rects: readonly CityRect[], kind: UrbanAuditFootprint["kind"]) => {
              for (const rect of rects) {
                if (!(rect.x1 > rect.x0 && rect.z1 > rect.z0)) continue;
                const id = coordKey(rect);
                if (seen.has(id)) continue;
                seen.add(id);
                footprints.push({ ...rect, kind, id: `${kind}:${id}` });
              }
            };
            record([...(coreAttached ? coreWorldBuildingFootprints(city.core.x, city.core.z) : []),
              ...urbanEngine.street.solids, ...urbanEngine.districts.solids], "protected");
            record(layer.medianSolids, "median");
            record(layer.poleSolids, "prop");
            record(urbanEngine.citySolids, "other");
            const signalSource = expansion as typeof expansion & { getUrbanAuditSignals?: () => readonly UrbanAuditSignal[] };
            report = auditCityUrbanNetwork({
              city, surface, graph, network, footprints,
              signals: signalSource.getUrbanAuditSignals?.(),
              protectedAt: (x, z) => inRealWorld(x, z) || (x >= AUTHORED_ROAD_TAIL.x0 && x <= AUTHORED_ROAD_TAIL.x1
                && z >= AUTHORED_ROAD_TAIL.z0 && z <= AUTHORED_ROAD_TAIL.z1) || (coreAttached && x >= city.core.x0 && x <= city.core.x1
                && Math.abs(z - city.core.z) <= 5),
              pedestrianPaths: buildCityPedestrianPlan(city, extension, { software: diagnostics.software }).spawns.flatMap((spawn) =>
                spawn.route?.length ? [{ id: spawn.id, route: spawn.route }] : []),
            });
            (window as unknown as { __saigonEngine: { urbanAudit?: UrbanAuditResult } }).__saigonEngine.urbanAudit = report;
            setUrbanStats({ ...report.stats, ms: performance.now() - t0 });
            disposeOverlay(urbanOverlay);
            urbanOverlay = null;
            if (visible) rebuildOverlay();
          };
          urbanControls.current = {
            scan,
            toggle() {
              visible = !visible;
              if (visible && !report) scan();
              else rebuildOverlay();
              setUrbanVisible(visible);
            },
          };
          if (urbanRequested) {
            scan();
            setUrbanVisible(true);
          }
        }
        if (debugEnabled) {
          const captureStats = () => {
            const diagnostics = (window as unknown as { __saigonEngine?: SaigonDiagnostics }).__saigonEngine;
            const renderStats = diagnostics?.getRenderStats?.();
            if (!diagnostics || !renderStats) return;
            setDebugStats({
              ...renderStats,
              trees: diagnostics.trees ?? 0,
              cityChunks: diagnostics.cityChunks ?? 0,
              corridors: diagnostics.corridors ?? 0,
              signalizedIntersections: diagnostics.signalizedIntersections ?? 0,
              cityMedianSegments: diagnostics.cityMedianSegments ?? 0,
              cityMedianLengthM: diagnostics.cityMedianLengthM ?? 0,
              cityRoadEdges: diagnostics.cityRoadEdges ?? 0,
              cityCrosswalks: diagnostics.cityCrosswalks ?? 0,
              roadSamples: diagnostics.roadSamples ?? 0,
              missingAsphalt: diagnostics.missingAsphalt ?? 0,
              blockedRoadSamples: diagnostics.blockedRoadSamples ?? 0,
              rejectedUtilitySites: diagnostics.rejectedUtilitySites ?? 0,
              cityPedestrians: diagnostics.cityPedestrians ?? 0,
              cityVehicles: diagnostics.cityVehicles ?? 0,
              cityWalkers: diagnostics.cityWalkers ?? 0,
              cityGathering: diagnostics.cityGathering ?? 0,
              bus06ConnectorEdges: diagnostics.bus06ConnectorEdges ?? 0,
            });
          };
          captureStats();
          diagnosticsTimer = window.setInterval(captureStats, 1_000);
        }
        setStatus("");
        // The preview engine still owns rendering; the shared mount only ticks decoration.
        let previousTime = performance.now();
        let elapsedSeconds = 0;
        const tick = (now: number) => {
          if (cancelled) return;
          const frameDelta = Math.max(0, now - previousTime);
          if (frameDelta > 0 && !document.hidden) {
            frameIntervals.push(frameDelta);
            if (frameIntervals.length > 30) frameIntervals.shift();
            measuredFrameMs = frameIntervals.reduce((sum, value) => sum + value, 0) / frameIntervals.length;
          }
          const dt = Math.min(0.05, frameDelta / 1000);
          previousTime = now;
          elapsedSeconds += dt;
          expansion?.startAmbientLife();
          expansion?.update(dt, elapsedSeconds, frameDelta / 1000);
          frameId = requestAnimationFrame(tick);
        };
        frameId = requestAnimationFrame(tick);
        if (checkpoint && !qs.has("t")) {
          engine.feet.set(checkpoint.x, 0.05, checkpoint.z);
          engine.yaw = checkpoint.yaw;
          engine.pitch = 0.02;
        }
        if (qs.get("t")) {
          const [x, z] = qs.get("t")!.split(",").map(Number);
          if (Number.isFinite(x) && Number.isFinite(z)) engine.feet.set(x, Number(qs.get("ty") ?? 0) || 0, z);
          if (qs.has("yaw")) engine.yaw = Number(qs.get("yaw")) || 0;
          if (qs.has("pitch")) engine.pitch = Number(qs.get("pitch")) || 0;
        }
        // Debug teleports skip the approach/preload band. Build collision before the first step.
        expansion.prepareResidenceAt(engine.feet.x,engine.feet.z);
      } catch (err) {
        console.error("[saigon] engine không dựng được", err);
        setError(err instanceof Error ? err.message : String(err));
      }
    })();

    return () => {
      cancelled = true;
      if (frameId) cancelAnimationFrame(frameId);
      if (diagnosticsTimer !== null) window.clearInterval(diagnosticsTimer);
      expansion?.dispose();
      disposeOverlay(surfaceOverlay);
      disposeOverlay(urbanOverlay);
      urbanControls.current = null;
      const debugWindow = window as unknown as { __saigonEngine?: { engine?: OpenWorldEngine } };
      if (debugWindow.__saigonEngine?.engine === engine) delete debugWindow.__saigonEngine;
      engine?.dispose();
    };
  }, []);

  return (
    <div className="fixed inset-0 bg-black">
      <div ref={mountRef} className="absolute inset-0" />
      {status && (
        <div className="pointer-events-none absolute inset-x-0 top-6 flex justify-center">
          <div className="rounded-full bg-black/70 px-4 py-2 text-sm text-white/90">{status}</div>
        </div>
      )}
      {debugPanelEnabled && (
        <aside
          aria-live="polite"
          aria-label="Chỉ số kiểm tra thành phố"
          className="pointer-events-none absolute bottom-4 left-4 z-50 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-white/15 bg-slate-950/90 p-4 font-mono text-xs text-white shadow-2xl backdrop-blur"
        >
          <div className="mb-3 flex items-center justify-between gap-3">
            <span className="font-semibold tracking-wide text-white/90">KIỂM TRA RENDER</span>
            <span
              className={`rounded px-2 py-1 font-bold ${
                debugStats && debugStats.calls > 0 && debugStats.calls < 260 && debugStats.frameMs > 0 && debugStats.frameMs < 33.3
                  ? "bg-emerald-400/15 text-emerald-300"
                  : debugStats && (debugStats.calls >= 260 || debugStats.frameMs >= 33.3)
                    ? "bg-red-400/15 text-red-300"
                    : "bg-amber-400/15 text-amber-200"
              }`}
            >
              {!debugStats || debugStats.calls === 0 || debugStats.frameMs === 0
                ? "ĐANG CHỜ FRAME"
                : debugStats.calls < 260 && debugStats.frameMs < 33.3
                  ? "ĐẠT"
                  : "VƯỢT NGÂN SÁCH"}
            </span>
          </div>
          {debugStats ? (
            <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5">
              <dt className="text-white/60">Draw calls / 260</dt>
              <dd className="text-right font-semibold">{debugStats.calls}</dd>
              <dt className="text-white/60">Nhịp khung / 33,3 ms</dt>
              <dd className="text-right">{debugStats.frameMs.toFixed(1)} ms · {debugStats.fps.toFixed(0)} FPS</dd>
              <dt className="text-white/60">Tam giác</dt>
              <dd className="text-right">{debugStats.triangles.toLocaleString("vi-VN")}</dd>
              <dt className="text-white/60">Ước lượng scene</dt>
              <dd className="text-right">{debugStats.sceneCallUpperBound.toLocaleString("vi-VN")}</dd>
              <dt className="text-white/60">Batch city mesh / cây LOD</dt>
              <dd className="text-right">{debugStats.cityChunks} / {debugStats.trees}</dd>
              <dt className="text-white/60">Tuyến / nút đèn</dt>
              <dd className="text-right">{debugStats.corridors} / {debugStats.signalizedIntersections}</dd>
              <dt className="text-white/60">Cạnh đường / vạch</dt>
              <dd className="text-right">{debugStats.cityRoadEdges} / {debugStats.cityCrosswalks}</dd>
              <dt className="text-white/60">Xe thành phố</dt>
              <dd className="text-right">{debugStats.cityVehicles}</dd>
              <dt className="text-white/60">NPC phố / đi bộ / tụ tập</dt>
              <dd className="text-right">{debugStats.cityPedestrians} / {debugStats.cityWalkers} / {debugStats.cityGathering}</dd>
              <dt className="text-white/60">Median</dt>
              <dd className="text-right">{debugStats.cityMedianSegments} · {debugStats.cityMedianLengthM.toFixed(1)} m</dd>
              <dt className="text-white/60">Cạnh nối Bus 06</dt>
              <dd className="text-right">{debugStats.bus06ConnectorEdges}</dd>
              <dt>Asphalt samples / missing</dt>
              <dd className="text-right">{debugStats.roadSamples} / {debugStats.missingAsphalt}</dd>
              <dt>Blocked road samples</dt>
              <dd className="text-right">{debugStats.blockedRoadSamples}</dd>
              <dt>Rejected utility sites</dt>
              <dd className="text-right">{debugStats.rejectedUtilitySites}</dd>
            </dl>
          ) : (
            <p className="text-white/70">Đang chờ engine khởi tạo…</p>
          )}
          {import.meta.env.DEV && <section className="pointer-events-auto mt-3 space-y-2 border-t border-white/10 pt-2">
            <div className="flex items-center gap-2">
              <button type="button" aria-pressed={urbanVisible} className="rounded bg-sky-900 px-2 py-1"
                onClick={() => urbanControls.current?.toggle()}>{urbanVisible ? "Ẩn lớp quy hoạch" : "Hiện lớp quy hoạch"}</button>
              <button type="button" className="rounded bg-slate-700 px-2 py-1"
                onClick={() => urbanControls.current?.scan()}>Quét lại</button>
            </div>
            {urbanStats && <p className="text-[10px] leading-relaxed text-white/70">
              Làn {urbanStats.edges} · cụm {urbanStats.components} · nút {urbanStats.junctions} · {urbanStats.ms.toFixed(0)} ms
              <br /><span className="text-rose-300">{urbanStats.errors} xung đột</span> ·{" "}
              <span className="text-amber-300">{urbanStats.review} điểm cần kiểm tra</span>
            </p>}
          </section>}
          <p className="mt-3 border-t border-white/10 pt-2 text-[10px] leading-relaxed text-white/45">
            Nhịp khung là khoảng RAF gần nhất (không phải thời gian GPU); ước lượng scene không thay số đo GPU.
          </p>
        </aside>
      )}
      {error && (
        <div className="absolute inset-x-0 bottom-6 flex justify-center">
          <div className="max-w-xl rounded-lg bg-red-950/80 px-4 py-3 text-sm text-red-100">
            Runtime không dựng được: {error}
          </div>
        </div>
      )}
      {onBackToMenu && (
        <button
          type="button"
          onClick={onBackToMenu}
          className="absolute right-4 top-4 rounded bg-black/60 px-3 py-1.5 text-xs text-white/80 hover:bg-black/80"
        >
          Menu
        </button>
      )}
    </div>
  );
}
