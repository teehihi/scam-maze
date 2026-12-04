import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CHAPTER_ID, getChapter } from "../../game/chapters/chapterRegistry";
import type { RoomEntryStatus } from "../chapter1/room/RoomChapterPage";
import type { ChapterSession } from "../../game/chapters/chapterSession";
import type { ChapterLoadRequest } from "../../game/loading/chapterLoader";
import { AssetLoadError, createLoadingError } from "../../game/loading/loadingErrors";
import { SAVE_CONTENT_VERSION, SAVE_FORMAT_VERSION_V3 } from "../../game/saves/saveGame";
import { createTestDeps } from "../../test/fakeAssets";
import { ROOM_ENTRY_TIMEOUT_MS } from "../roomv2/game/roomEntryTimeout";
import { consumeRoomPreload, discardRoomPreload, getRoomPreloadStatus, peekReadyRoom } from "../chapter1/room/roomPreloader";
import { ChapterLoadingFlow } from "./ChapterLoadingFlow";
import { NEW_GAME_DISCLAIMER_MIN_MS } from "./NewGameDisclaimer";
import { CHAPTER_LOADING_MIN_DISPLAY_MS } from "./loadingHold";

const fake = vi.hoisted(() => ({
  paint: null as Promise<void> | null,
  gate: null as Promise<void> | null,
  disposed: vi.fn(),
  failConstruction: false,
  construct: vi.fn(),
  warmStreet: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("../../game/loading/loadingTaskBoundary", () => ({
  waitForLoadingPaint: () => fake.paint ?? Promise.resolve(),
}));
vi.mock("../roomv2/game/engine", () => ({
  Engine: class {
    readonly warmed = fake.gate ?? Promise.resolve();
    constructor(...args: unknown[]) { fake.construct(...args); if (fake.failConstruction) throw new Error("Could not create WebGL context."); }
    dispose() { fake.disposed(); }
  },
}));
vi.mock("../chapter1/room/RoomChapterPage", () => ({}));
vi.mock("../chapter1/room/outsideWorld", () => ({ prewarmStreetCheckpoint: fake.warmStreet }));
vi.mock("../roomv2", () => ({}));

const saved = { status: "valid", save: {
  formatVersion: SAVE_FORMAT_VERSION_V3, contentVersion: SAVE_CONTENT_VERSION,
  chapterId: DEFAULT_CHAPTER_ID, sceneId: "apartment", savedAt: new Date(0).toISOString(),
  progress: { checkpointId: "start", actions: [], playerPose: null },
} } as const;
const newGame = { kind: "new-game", chapterId: DEFAULT_CHAPTER_ID } as const;
const room = { quality: "low", language: "en", translate: (key: string) => key } as const;
const successfulRequest = (kind: "new-game" | "continue"): ChapterLoadRequest =>
  kind === "new-game" ? newGame : { kind };

function controlledRoom() {
  let resolve!: () => void, reject!: (error: unknown) => void;
  fake.gate = new Promise<void>((ok, no) => { resolve = ok; reject = no; });
  return { resolve, reject };
}
function mount(request: ChapterLoadRequest = newGame) {
  const onEnterChapter = vi.fn(), onBackToMenu = vi.fn();
  const fetchImpl = vi.fn(async () => { throw new Error("A room-only entry must not download the exterior."); });
  render(<ChapterLoadingFlow request={request} prepareRoom={room} onEnterChapter={onEnterChapter} onBackToMenu={onBackToMenu}
    deps={createTestDeps(fetchImpl, { getChapter, save: { ...saved, save: { ...saved.save, progress: { ...saved.save.progress, actions: [] } } } })} />);
  return { onEnterChapter, onBackToMenu, fetchImpl };
}
const settle = async () => {
  await act(async () => { await vi.dynamicImportSettled(); await Promise.resolve(); });
};
const advance = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  Object.defineProperty(window, "matchMedia", { configurable: true, value: () => ({
    matches: true, addEventListener() {}, removeEventListener() {},
  }) });
  fake.paint = null;
  fake.gate = null;
  fake.failConstruction = false;
  fake.disposed.mockClear();
  fake.construct.mockClear();
  fake.warmStreet.mockClear();
});
afterEach(() => {
  cleanup();
  discardRoomPreload();
  vi.useRealTimers();
  vi.restoreAllMocks();
  Reflect.deleteProperty(window, "matchMedia");
});

describe("direct room entry loading gate", () => {
  it.each(["new-game", "continue"] as const)("keeps %s covered through the frame gate without fetching any prologue assets", async (kind) => {
    const gate = controlledRoom();
    const rig = mount(successfulRequest(kind));
    await settle();
    await advance(CHAPTER_LOADING_MIN_DISPLAY_MS + 500);
    expect(getRoomPreloadStatus()).toBe("building");
    expect(screen.getByTestId("scene-transition").getAttribute("data-state")).toBe("visible");
    expect(screen.getByRole("progressbar").hasAttribute("aria-valuenow")).toBe(false);
    expect(rig.onEnterChapter).not.toHaveBeenCalled();
    expect(rig.fetchImpl).not.toHaveBeenCalled();

    await act(async () => gate.resolve());
    await advance(0);
    expect(rig.onEnterChapter).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      origin: kind === "continue" ? "saved-game" : "new-game",
    }));
    expect(peekReadyRoom("low", "en")).not.toBeNull();
  });

  it("swaps loading to the New Game disclaimer and holds it until the real viewport draws", async () => {
    const onEnterChapter = vi.fn(), onStageResume = vi.fn();
    const deps = createTestDeps(async () => { throw new Error("No prologue asset fetch."); }, { getChapter });
    const flow = (resumeStatus?: RoomEntryStatus) => <ChapterLoadingFlow request={newGame} prepareRoom={room}
      onStageResume={onStageResume} resumeStatus={resumeStatus} onEnterChapter={onEnterChapter}
      onBackToMenu={vi.fn()} deps={deps} />;
    const view = render(flow());
    await settle();
    expect(screen.getByTestId("loading-screen")).toBeTruthy();
    expect(screen.queryByTestId("new-game-disclaimer")).toBeNull();
    await advance(CHAPTER_LOADING_MIN_DISPLAY_MS + 100);
    const layer = screen.getByTestId("scene-transition");
    const chosen = onStageResume.mock.lastCall?.[0];
    expect(chosen?.origin).toBe("new-game");
    expect(layer.getAttribute("data-state")).toBe("visible");
    expect(onEnterChapter).not.toHaveBeenCalled();
    act(() => { expect(consumeRoomPreload(peekReadyRoom("low", "en")!.engine)).toBe(true); });
    view.rerender(flow({ phase: "room", error: null }));
    await advance(3_000);
    expect(screen.getByTestId("scene-transition")).toBe(layer);
    expect(screen.getByRole("heading", { name: "DISCLAIMER" })).toBeTruthy();
    expect(screen.queryByTestId("loading-screen")).toBeNull();
    expect(onEnterChapter).not.toHaveBeenCalled();
    await advance(NEW_GAME_DISCLAIMER_MIN_MS);
    await advance(0);
    expect(onEnterChapter).not.toHaveBeenCalled();
    view.rerender(flow({ phase: "ready", error: null }));
    await advance(0);
    expect(onEnterChapter).toHaveBeenCalledExactlyOnceWith(chosen);
  });

  it("automatically opens after reading time even if New Game already rendered", async () => {
    const onEnterChapter = vi.fn(), onStageResume = vi.fn();
    const deps = createTestDeps(async () => { throw new Error("No prologue asset fetch."); }, { getChapter });
    render(<ChapterLoadingFlow request={newGame} prepareRoom={room}
      onStageResume={onStageResume} resumeStatus={{ phase: "ready", error: null }}
      onEnterChapter={onEnterChapter} onBackToMenu={vi.fn()} deps={deps} />);
    await settle();
    expect(screen.getByTestId("loading-screen")).toBeTruthy();
    expect(onEnterChapter).not.toHaveBeenCalled();

    let reportNoticePaint!: () => void;
    fake.paint = new Promise<void>((resolve) => { reportNoticePaint = resolve; });
    await advance(CHAPTER_LOADING_MIN_DISPLAY_MS);
    expect(screen.getByTestId("new-game-disclaimer")).toBeTruthy();
    expect(onEnterChapter).not.toHaveBeenCalled();
    await advance(NEW_GAME_DISCLAIMER_MIN_MS);
    expect(screen.queryByRole("button", { name: "Continue" })).toBeNull();
    expect(onEnterChapter).not.toHaveBeenCalled();
    await act(async () => reportNoticePaint());
    await advance(NEW_GAME_DISCLAIMER_MIN_MS - 1);
    expect(onEnterChapter).not.toHaveBeenCalled();
    await advance(1);
    await advance(0);
    expect(onEnterChapter).toHaveBeenCalledExactlyOnceWith(onStageResume.mock.lastCall?.[0]);
  });

  it("stages Continue under one curtain then runs a short, non-interruptible fade after the exterior frame", async () => {
    Object.defineProperty(window, "matchMedia", { configurable: true, value: () => ({
      matches: false, addEventListener() {}, removeEventListener() {},
    }) });
    const onEnterChapter = vi.fn(), onStageResume = vi.fn(), onBackToMenu = vi.fn();
    const request = successfulRequest("continue");
    const deps = createTestDeps(async () => { throw new Error("No prologue asset fetch."); }, {
      getChapter,
      save: { ...saved, save: { ...saved.save, progress: { ...saved.save.progress, actions: [] } } },
    });
    const flow = (resumeStatus?: RoomEntryStatus) => <ChapterLoadingFlow request={request} prepareRoom={room}
      onStageResume={onStageResume} resumeStatus={resumeStatus} onEnterChapter={onEnterChapter} onBackToMenu={onBackToMenu} deps={deps} />;
    const view = render(flow());
    await settle();
    await advance(0);
    const layer = screen.getByTestId("scene-transition");
    expect(layer.getAttribute("data-state")).toBe("visible");
    expect(onStageResume).toHaveBeenCalledOnce();
    expect(onEnterChapter).not.toHaveBeenCalled();
    const chosen: ChapterSession = onStageResume.mock.lastCall?.[0];

    act(() => { expect(consumeRoomPreload(peekReadyRoom("low", "en")!.engine)).toBe(true); });
    view.rerender(flow({ phase: "street", error: null }));
    await advance(100);
    expect(screen.getByTestId("scene-transition")).toBe(layer);
    expect(layer.getAttribute("data-state")).toBe("visible");
    expect(onEnterChapter).not.toHaveBeenCalled();
    expect(screen.getByText("Restoring the street around you")).toBeTruthy();
    expect(screen.queryByTestId("new-game-disclaimer")).toBeNull();
    const estimating = screen.getByRole("progressbar");
    const before = Number(estimating.getAttribute("aria-valuenow"));
    expect(before).toBeGreaterThanOrEqual(59);
    expect(estimating.getAttribute("aria-valuetext")).toMatch(/^About/);
    await advance(1800);
    expect(Number(estimating.getAttribute("aria-valuenow"))).toBeGreaterThan(before);
    expect(Number(estimating.getAttribute("aria-valuenow"))).toBeLessThan(100);

    view.rerender(flow({ phase: "ready", error: null }));
    await advance(0);
    expect(layer.getAttribute("data-state")).toBe("hidden");
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("100");
    fireEvent.keyDown(window, { key: "Escape" });
    await advance(339);
    expect(onEnterChapter).not.toHaveBeenCalled();
    expect(onBackToMenu).not.toHaveBeenCalled();
    await advance(1);
    expect(onEnterChapter).toHaveBeenCalledExactlyOnceWith(chosen);
  });

  it("stages a saved street pose without an indoor warm draw and still waits for the street frame", async () => {
    const onEnterChapter = vi.fn(), onStageResume = vi.fn();
    const pose = { position: [408.2806, .16, -187.1525] as [number, number, number], yaw: 1.83,
      placement: { version: 1 as const, space: "saigon" as const, pitch: -.24 } };
    const deps = createTestDeps(async () => { throw new Error("No prologue asset fetch."); }, {
      getChapter,
      save: { ...saved, save: { ...saved.save, progress: { ...saved.save.progress, actions: [], playerPose: pose } } },
    });
    render(<ChapterLoadingFlow request={{ kind: "continue" }} prepareRoom={room}
      onStageResume={onStageResume} onEnterChapter={onEnterChapter} onBackToMenu={vi.fn()} deps={deps} />);
    await settle();
    await advance(0);
    expect(fake.construct.mock.lastCall?.[3]).toMatchObject({ outdoorRestore: true });
    expect(fake.warmStreet).toHaveBeenCalledOnce();
    expect(onStageResume.mock.lastCall?.[0].restored.pose).toEqual(pose);
    expect(screen.getByTestId("scene-transition").getAttribute("data-state")).toBe("visible");
    expect(onEnterChapter).not.toHaveBeenCalled();
  });

  it("uses the loading error controls if rendering fails behind the disclaimer", async () => {
    const onEnterChapter = vi.fn(), onStageResume = vi.fn(), onBackToMenu = vi.fn();
    const deps = createTestDeps(async () => { throw new Error("No prologue asset fetch."); }, { getChapter });
    const flow = (resumeStatus?: RoomEntryStatus) =>
      <ChapterLoadingFlow request={newGame} prepareRoom={room} onStageResume={onStageResume}
        resumeStatus={resumeStatus} onEnterChapter={onEnterChapter} onBackToMenu={onBackToMenu} deps={deps} />;
    const view = render(flow());
    await settle();
    await advance(CHAPTER_LOADING_MIN_DISPLAY_MS);
    expect(screen.getByTestId("new-game-disclaimer")).toBeTruthy();

    view.rerender(flow({ phase: "room", error: createLoadingError("stalled") }));
    expect(screen.queryByTestId("new-game-disclaimer")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Loading stopped");
    expect(onEnterChapter).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    await advance(0);
    expect(onBackToMenu).toHaveBeenCalledOnce();
  });

  it("covers the scene before renderer creation and keeps cancellation authoritative across that yield", async () => {
    let painted!: () => void;
    fake.paint = new Promise<void>(resolve => { painted = resolve; });
    const rig = mount();
    await settle();
    expect(screen.getByTestId("scene-transition").getAttribute("data-state")).toBe("visible");
    expect(document.querySelector("[data-room-preload]")).toBeNull();
    fireEvent.keyDown(window, { key:"Escape" });
    fireEvent.keyDown(window, { key:"Escape" });
    await advance(0);
    expect(rig.onBackToMenu).toHaveBeenCalledTimes(1);
    await act(async () => painted());
    expect(document.querySelector("[data-room-preload]")).toBeNull();
    expect(rig.onEnterChapter).not.toHaveBeenCalled();
  });

  it("reports and retries a renderer creation failure without entering a broken room", async () => {
    fake.failConstruction = true;
    const rig = mount();
    await settle();
    expect(screen.getByRole("alert").textContent).toContain("3D graphics could not start");
    expect(rig.onEnterChapter).not.toHaveBeenCalled();

    fake.failConstruction = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await settle();
    await advance(CHAPTER_LOADING_MIN_DISPLAY_MS);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(rig.onEnterChapter).toHaveBeenCalledTimes(1);
  });

  it("reports a rejected real warm draw and releases the broken renderer", async () => {
    const gate = controlledRoom();
    const rig = mount();
    await settle();
    await act(async () => gate.reject(new AssetLoadError("webgl-init", "No first frame")));
    expect(fake.disposed).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert").textContent).toContain("3D graphics could not start");
    expect(rig.onEnterChapter).not.toHaveBeenCalled();
  });

  it("times out a stalled room and disposes it even when the underlying promise never settles", async () => {
    controlledRoom();
    const rig = mount();
    await settle();
    await advance(ROOM_ENTRY_TIMEOUT_MS);
    expect(screen.getByRole("alert").textContent).toContain("Loading stopped");
    expect(fake.disposed).toHaveBeenCalledTimes(1);
    expect(rig.onEnterChapter).not.toHaveBeenCalled();
  });

  it("cancels while the room is still warming and keeps a late success from entering", async () => {
    const gate = controlledRoom();
    const rig = mount();
    await settle();
    fireEvent.keyDown(window, { key: "Escape" });
    await advance(0);
    expect(fake.disposed).toHaveBeenCalledTimes(1);
    expect(rig.onBackToMenu).toHaveBeenCalledTimes(1);
    await act(async () => gate.resolve());
    expect(rig.onEnterChapter).not.toHaveBeenCalled();
    expect(peekReadyRoom("low", "en")).toBeNull();
  });
});
