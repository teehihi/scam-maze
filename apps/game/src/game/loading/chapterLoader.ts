import { getChapter as defaultGetChapter, type ChapterDefinition } from "../chapters/chapterRegistry";
import {
  applyRestoredProgress,
  createNewChapterSession,
  restoreChapterSession,
  type ChapterSession,
} from "../chapters/chapterSession";
import { ACTIVE_SCENARIO } from "../narrative/activeScenario";
import { createLocalStorageSaveSource, type SaveGameSource, type SavedGame } from "../saves/saveGame";
import { fetchAssetProbe, isAbortError, type FetchLike } from "./assetFetcher";
import { verifyAsset } from "./assetVerification";
import { probeWebGL2, type CapabilityResult } from "./deviceCapabilities";
import { waitForLoadingPaint } from "./loadingTaskBoundary";
import { AssetLoadError, createLoadingError, type LoadingError } from "./loadingErrors";

/**
 * Framework-free orchestration of "get a chapter ready to play".
 *
 * New game:  checking-device → loading-assets → initializing-state → ready
 * Continue:  restoring-save → checking-device → loading-assets → validating-save → ready
 *
 * Progress is only reported as a number while it is measured from real bytes of every file
 * in the chapter manifest. Otherwise it is null and the UI shows an indeterminate state.
 */

export type ChapterLoadRequest =
  | { kind: "new-game"; chapterId: string; entryScene?: "room" }
  | { kind: "continue"; entryScene?: "room" };

export type LoadingStage =
  | "starting"
  | "restoring-save"
  | "checking-device"
  | "loading-assets"
  | "initializing-state"
  | "validating-save"
  | "ready"
  | "error";

export interface ChapterSummary {
  id: string;
  number: number;
  title: string;
  subtitle: string;
}

export interface ChapterLoadSnapshot {
  stage: LoadingStage;
  chapter: ChapterSummary | null;
  /** 0..1 when measured from bytes, otherwise null (indeterminate). */
  progress: number | null;
  filesCompleted: number;
  filesTotal: number;
  /** Status text of the first file that has not finished yet. */
  currentAssetText: string | null;
  /** ID of the same file, so the UI can show its text in the selected language. */
  currentAssetId: string | null;
  error: LoadingError | null;
  /** Set only in the "ready" stage. */
  session: ChapterSession | null;
}

export interface ChapterLoaderDeps {
  fetchImpl: FetchLike;
  saveSource: SaveGameSource;
  probeDevice: () => CapabilityResult;
  /** The actual room renderer handles initialization; do not allocate a second GPU context to probe it. */
  probeRoomDevice?: () => CapabilityResult;
  yieldToPaint?: (signal: AbortSignal) => Promise<void>;
  getChapter: (chapterId: string) => ChapterDefinition | undefined;
  /** Abort and report "stalled" if no bytes arrive for this long. */
  stallTimeoutMs: number;
}

export const DEFAULT_STALL_TIMEOUT_MS = 30_000;

export function createDefaultLoaderDeps(): ChapterLoaderDeps {
  return {
    fetchImpl: (url, init) => fetch(url, init),
    saveSource: createLocalStorageSaveSource(),
    probeDevice: probeWebGL2,
    probeRoomDevice: () => typeof window !== "undefined" && window.WebGL2RenderingContext
      ? { ok: true } : { ok: false, code: "unsupported-device", detail: "WebGL2RenderingContext is not available." },
    yieldToPaint: waitForLoadingPaint,
    getChapter: defaultGetChapter,
    stallTimeoutMs: DEFAULT_STALL_TIMEOUT_MS,
  };
}

export interface ChapterLoader {
  getSnapshot(): ChapterLoadSnapshot;
  subscribe(listener: () => void): () => void;
  /** Runs the pipeline once. Further calls are ignored. */
  start(): void;
  /** Aborts pending downloads and stops all notifications. Safe to call repeatedly. */
  cancel(): void;
}

export const INITIAL_SNAPSHOT: ChapterLoadSnapshot = Object.freeze({
  stage: "starting",
  chapter: null,
  progress: null,
  filesCompleted: 0,
  filesTotal: 0,
  currentAssetText: null,
  currentAssetId: null,
  error: null,
  session: null,
});

function summarize(chapter: ChapterDefinition): ChapterSummary {
  return { id: chapter.id, number: chapter.number, title: chapter.title, subtitle: chapter.subtitle };
}

class StageFailure extends Error {
  readonly loadingError: LoadingError;
  constructor(loadingError: LoadingError) {
    super(loadingError.title);
    this.loadingError = loadingError;
  }
}

export function createChapterLoader(request: ChapterLoadRequest, deps: ChapterLoaderDeps): ChapterLoader {
  let snapshot: ChapterLoadSnapshot = INITIAL_SNAPSHOT;
  const listeners = new Set<() => void>();
  const abortController = new AbortController();
  const assetRequests = new Set<AbortController>();
  const watchdogCleanups = new Set<() => void>();
  const abortAttempt = () => {
    for (const clear of watchdogCleanups) clear();
    watchdogCleanups.clear();
    abortController.abort();
    for (const request of assetRequests) request.abort(abortController.signal.reason);
    assetRequests.clear();
  };
  let started = false;
  let cancelled = false;

  const update = (patch: Partial<ChapterLoadSnapshot>) => {
    if (cancelled) return;
    snapshot = { ...snapshot, ...patch };
    listeners.forEach((listener) => listener());
  };

  const fail = (error: LoadingError): never => {
    throw new StageFailure(error);
  };

  const resolveSave = (): { chapter: ChapterDefinition; save: SavedGame } => {
    update({ stage: "restoring-save" });
    const result = deps.saveSource.read();
    if (result.status === "none") fail(createLoadingError("invalid-save", "No saved game was found."));
    if (result.status === "invalid") fail(createLoadingError("invalid-save", result.reason));
    const save = (result as { status: "valid"; save: SavedGame }).save;
    const chapter = deps.getChapter(save.chapterId);
    if (!chapter) fail(createLoadingError("invalid-save", `Saved chapter "${save.chapterId}" does not exist.`));
    return { chapter: chapter as ChapterDefinition, save };
  };

  const loadAssets = async (chapter: ChapterDefinition) => {
    const assets = chapter.assets;
    const loaded = assets.map(() => 0);
    const totals: Array<number | null | undefined> = assets.map(() => undefined);
    const done = assets.map(() => false);

    const publish = () => {
      const allSized = totals.every((total) => typeof total === "number");
      const totalBytes = allSized ? (totals as number[]).reduce((sum, value) => sum + value, 0) : 0;
      const loadedBytes = loaded.reduce((sum, value) => sum + value, 0);
      const firstPending = assets.findIndex((_, index) => !done[index]);
      update({
        stage: "loading-assets",
        progress: allSized && totalBytes > 0 ? Math.min(1, loadedBytes / totalBytes) : allSized ? 1 : null,
        filesCompleted: done.filter(Boolean).length,
        filesTotal: assets.length,
        currentAssetText: firstPending === -1 ? null : assets[firstPending].loadingText,
        currentAssetId: firstPending === -1 ? null : assets[firstPending].id,
      });
    };

    const order = assets.map((_,i)=>i).sort((a,b)=>Number(assets[a].optional===true)-Number(assets[b].optional===true));
    let failed = false, next = 0, lastPublish = 0;
    const loadOne = async (index: number) => {
      const asset = assets[index];
      const request = new AbortController();
      assetRequests.add(request);
      const abort = () => request.abort(abortController.signal.reason);
      abortController.signal.addEventListener("abort",abort,{once:true});
      let lastActivity = Date.now();
      let timer: ReturnType<typeof setTimeout>;
      const watchdog = () => {
        const remaining = deps.stallTimeoutMs - (Date.now()-lastActivity);
        if (remaining > 0) timer = setTimeout(watchdog,remaining);
        else request.abort(new AssetLoadError("stalled", `No data for ${asset.url} for ${deps.stallTimeoutMs/1000} s.`));
      };
      timer = setTimeout(watchdog,deps.stallTimeoutMs);
      const clearWatchdog = () => clearTimeout(timer);
      watchdogCleanups.add(clearWatchdog);
      let release = () => {};
      const cancelledRequest = new Promise<never>((_,reject)=>{
        const rejectAbort = () => reject(request.signal.reason);
        request.signal.addEventListener("abort",rejectAbort,{once:true});
        release = () => request.signal.removeEventListener("abort",rejectAbort);
      });

      try {
        const { prefix, byteLength } = await Promise.race([
          cancelledRequest,
          fetchAssetProbe(asset.url,asset.kind,{
            fetchImpl:deps.fetchImpl,
            signal:request.signal,
            onProgress:({loadedBytes,totalBytes})=>{
              if (failed || cancelled || request.signal.aborted) return;
              const previousTotal=totals[index];
              if (previousTotal===undefined || loadedBytes>loaded[index]) lastActivity=Date.now();
              loaded[index]=loadedBytes;
              totals[index]=totalBytes;
              // Keep headers, first bytes and file completion responsive; coalesce streamed chunks.
              if (previousTotal!==totalBytes || (loadedBytes>0 && (lastPublish===0 || Date.now()-lastPublish>=64))) {
                if (loadedBytes>0) lastPublish=Date.now();
                publish();
              }
            },
          }),
        ]);
        if (failed || cancelled) return;
        const verification = verifyAsset(asset.kind,prefix,byteLength);
        if (!verification.ok) throw new AssetLoadError("asset-invalid",`${asset.url}: ${verification.reason}`);
      } catch (error) {
        if (failed || cancelled) return;
        if (!asset.optional) {
          failed = true;
          throw error;
        }
        totals[index] = loaded[index];
      } finally {
        clearWatchdog();
        watchdogCleanups.delete(clearWatchdog);
        release();
        abortController.signal.removeEventListener("abort",abort);
      }
      if (!failed && !cancelled) {
        done[index] = true;
        publish();
      }
    };

    publish();
    await Promise.all(Array.from({length:Math.min(3,assets.length)},async ()=>{
      while (next < order.length && !failed && !cancelled) await loadOne(order[next++]);
    }));
  };

  const run = async () => {
    try {
      let chapter: ChapterDefinition;
      let save: SavedGame | null = null;

      if (deps.yieldToPaint) await deps.yieldToPaint(abortController.signal);
      if (cancelled) return;
      if (request.kind === "continue") {
        ({ chapter, save } = resolveSave());
      } else {
        const found = deps.getChapter(request.chapterId);
        if (!found) fail(createLoadingError("invalid-chapter", `Unknown chapter id "${request.chapterId}".`));
        chapter = found as ChapterDefinition;
      }
      // The direct apartment path prepares the actual room separately. The legacy chapter manifest
      // belongs to the street prologue and must not gate a room-only entry or a saved game.
      const roomEntry = request.entryScene === "room" && chapter.gameplayAvailable;
      update({ chapter: summarize(chapter), filesTotal: roomEntry ? 0 : chapter.assets.length });

      update({ stage: "checking-device" });
      const capability = roomEntry && deps.probeRoomDevice ? deps.probeRoomDevice() : deps.probeDevice();
      if (!capability.ok) fail(createLoadingError(capability.code, capability.detail));

      if (!roomEntry) await loadAssets(chapter);
      if (cancelled) return;

      let session: ChapterSession;
      if (save) {
        update({ stage: "validating-save", currentAssetText: null, currentAssetId: null });
        if (deps.yieldToPaint) await deps.yieldToPaint(abortController.signal);
        if (cancelled) return;
        const restored = restoreChapterSession(chapter, save);
        if (!restored.ok) fail(createLoadingError("invalid-save", restored.reason));
        session = (restored as { ok: true; session: ChapterSession }).session;
        // Lenient replay: a rejected action trims the save instead of failing it (Req. 13.5).
        // Only damaged data is an invalid save.
        const applied = applyRestoredProgress(session, ACTIVE_SCENARIO);
        if (!applied.ok) fail(createLoadingError("invalid-save", applied.reason));
        session = (applied as { ok: true; session: ChapterSession }).session;
      } else {
        update({ stage: "initializing-state", currentAssetText: null, currentAssetId: null });
        session = createNewChapterSession(chapter);
      }

      update({ stage: "ready", session });
    } catch (error) {
      if (cancelled) return;
      // Stop any downloads still running in parallel with the one that failed.
      abortAttempt();
      let loadingError: LoadingError;
      if (error instanceof StageFailure) {
        loadingError = error.loadingError;
      } else if (error instanceof AssetLoadError) {
        loadingError = createLoadingError(error.code, error.message);
      } else if (isAbortError(error)) {
        loadingError = createLoadingError("network", "The download was interrupted.");
      } else {
        loadingError = createLoadingError("unknown", error instanceof Error ? error.message : undefined);
      }
      update({ stage: "error", error: loadingError, progress: null, session: null });
    }
  };

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start() {
      if (started || cancelled) return;
      started = true;
      void run();
    },
    cancel() {
      if (cancelled) return;
      cancelled = true;
      abortAttempt();
      listeners.clear();
    },
  };
}
