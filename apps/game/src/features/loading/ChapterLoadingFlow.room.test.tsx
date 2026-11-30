import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CHAPTER_ID, getChapter } from "../../game/chapters/chapterRegistry";
import type { ChapterLoadRequest } from "../../game/loading/chapterLoader";
import { AssetLoadError } from "../../game/loading/loadingErrors";
import { SAVE_CONTENT_VERSION, SAVE_FORMAT_VERSION_V3 } from "../../game/saves/saveGame";
import { createTestDeps } from "../../test/fakeAssets";
import { ROOM_ENTRY_TIMEOUT_MS } from "../roomv2/game/roomEntryTimeout";
import { discardRoomPreload, getRoomPreloadStatus, peekReadyRoom } from "../chapter1/room/roomPreloader";
import { ChapterLoadingFlow } from "./ChapterLoadingFlow";
import { CHAPTER_LOADING_MIN_DISPLAY_MS } from "./loadingHold";

const fake = vi.hoisted(() => ({
  gate: null as Promise<void> | null,
  disposed: vi.fn(),
  failConstruction: false,
}));
vi.mock("../roomv2/game/engine", () => ({
  Engine: class {
    readonly warmed = fake.gate ?? Promise.resolve();
    constructor() { if (fake.failConstruction) throw new Error("Could not create WebGL context."); }
    dispose() { fake.disposed(); }
  },
}));
vi.mock("../chapter1/room/RoomChapterPage", () => ({}));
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
  fake.gate = null;
  fake.failConstruction = false;
  fake.disposed.mockClear();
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
