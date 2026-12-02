import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../game/narrative/reducer";
import type { ChapterSession } from "../game/chapters/chapterSession";
import type { ChapterLoadRequest } from "../game/loading/chapterLoader";
import {
  SAVE_CONTENT_VERSION,
  SAVE_FORMAT_VERSION_V3,
  SAVE_STORAGE_KEY_V2,
  SAVE_STORAGE_KEY_V3,
  START_CHECKPOINT_ID,
} from "../game/saves/saveGame";
import { RoomStoryBridge } from "../features/chapter1/room/roomStoryBridge";
import enMenu from "../i18n/locales/en/menu";
import { NEW_GAME_DISCLAIMER_MIN_MS } from "../features/loading/NewGameDisclaimer";
import { TEST_CHAPTER } from "../test/fakeAssets";

// Routing tests for the App shell (Requirements 1.1, 1.2, 1.3, 1.5, 1.6, 17.6, 17.7). The 3D canvas,
// the room engine page, the chapter layer and the chapter loader flow are replaced by small stubs;
// the menu, the continue rules and the placeholder are real.

const harness = vi.hoisted(() => ({
  /** Chapter ID the loading stub puts in the session it hands to the App. */
  sessionChapterId: "chapter-1",
  loadingRequest: null as ChapterLoadRequest | null,
  /** Origin of the session the loading stub hands to the App. */
  sessionOrigin: "new-game" as "new-game" | "saved-game",
  /** Props the RoomV2Page stub received (null when it is not mounted). */
  roomProps: null as null | { story?: unknown; embedded?: boolean; options?: unknown; hasOverlay: boolean },
  /** Props the RoomChapterLayer stub received (null when it is not mounted). */
  layerProps: null as null | { session: ChapterSession; bridge: unknown; engineReady?: boolean; modelAllowed?: boolean },
  /** True: a built room is waiting (the background preloader finished). False: preloading is not available. */
  preloadedRoomReady: false as boolean,
  resumeCheckpointControls: vi.fn(),
  firstFrame: null as Promise<void> | null,
}));

// The engines cannot run in jsdom: a stub page renders the overlay it is given and reports a fake
// engine through `onReady`, as the real page does once the room is built.
vi.mock("../features/roomv2", () => ({
  RoomV2Page: (props: { story?: unknown; embedded?: boolean; options?: unknown; overlay?: React.ReactNode; onReady?: (engine: unknown) => void; onUI?: (ui: unknown) => void }) => {
    harness.roomProps = { story: props.story, embedded: props.embedded, options: props.options, hasOverlay: props.overlay !== undefined };
    React.useEffect(() => {
      props.onReady?.({ audio: { setMuted: () => undefined }, setCursorMode: () => undefined, lock: () => undefined,
        resumeCheckpointControls: harness.resumeCheckpointControls,
        waitForCheckpointFrame: harness.firstFrame ? () => harness.firstFrame : undefined });
      props.onUI?.({ started: true, ended: null, locked: false, cursorMode: false });
    }, []);
    return (
      <div data-testid="room-v2-stub">
        {props.overlay}
      </div>
    );
  },
}));
vi.mock("../features/chapter1/room/RoomChapterLayer", () => ({
  RoomChapterLayer: (props: { session: ChapterSession; bridge: unknown; engineReady?: boolean; modelAllowed?: boolean; onReturnToMenu?: () => void }) => {
    harness.layerProps = props;
    return (
      <div data-testid="chapter-layer-stub" data-engine-ready={String(props.engineReady)}>
        <button type="button" onClick={props.onReturnToMenu}>
          Return to menu
        </button>
      </div>
    );
  },
}));

// The background room preloader needs WebGL. Tests either switch it off (the normal loading screen is
// used) or pretend a finished room is waiting (New Game skips the loading screen).
vi.mock("../features/chapter1/room/roomPreloader", async (importOriginal) => {
  const original = await importOriginal<typeof import("../features/chapter1/room/roomPreloader")>();
  const { RoomStoryBridge: Bridge } = await import("../features/chapter1/room/roomStoryBridge");
  return {
    ...original,
    canPreloadRoom: () => harness.preloadedRoomReady,
    startRoomPreload: () => undefined,
    discardRoomPreload: () => undefined,
    peekReadyRoom: () => (harness.preloadedRoomReady ? { engine: {} as never, bridge: new Bridge() } : null),
    consumeRoomPreload: () => true,
  };
});vi.mock("../game/core/GameCanvas", () => ({ GameCanvas: () => <div data-testid="menu-canvas" /> }));
vi.mock("../features/loading/MenuStartupLoading", () => ({ MenuStartupLoading: () => null }));
vi.mock("../features/testmove", () => ({ TestMovePage: () => null }));
vi.mock("../features/citymap/CityPage", () => ({
  CityPage: () => <div data-testid="saigon-legacy-page" />,
}));
vi.mock("../features/citymap/SaigonEnginePage", () => ({
  SaigonEnginePage: () => <div data-testid="saigon-engine-page" />,
}));
vi.mock("../features/ueh", () => ({ UEHPage: () => null }));
vi.mock("../features/hue", () => ({ HuePage: () => null }));
vi.mock("../features/loading/ChapterLoadingFlow", () => ({
  ChapterLoadingFlow: (props: {
    request: ChapterLoadRequest;
    onEnterChapter: (session: ChapterSession) => void;
    onBackToMenu: () => void;
    onStageResume?: (session: ChapterSession) => void;
  }) => {
    harness.loadingRequest = props.request;
    const session: ChapterSession = {
      chapterId: harness.sessionChapterId,
      chapterNumber: 1,
      sceneId: "street",
      origin: harness.sessionOrigin,
      ...(harness.sessionOrigin === "saved-game" ? { restored: { state: { ...createInitialState(), status: "playing" as const }, pose: null } } : {}),
    };
    return (
      <div data-testid="chapter-loading">
        {props.onStageResume && <button type="button" onClick={() => props.onStageResume?.(session)}>Stub stage resume</button>}
        <button type="button" onClick={() => props.onEnterChapter(session)}>
          Stub enter chapter
        </button>
        <button type="button" onClick={props.onBackToMenu}>
          Stub loading back
        </button>
      </div>
    );
  },
}));

// The real registry plus one test chapter whose gameplay is not available.
vi.mock("../game/chapters/chapterRegistry", async (importOriginal) => {
  const original = await importOriginal<typeof import("../game/chapters/chapterRegistry")>();
  const { TEST_CHAPTER: testChapter } = await import("../test/fakeAssets");
  return {
    ...original,
    getChapter: (id: string) => (id === testChapter.id ? testChapter : original.getChapter(id)),
  };
});

import { App } from "./App";

/** A valid version 3 save that replays: the chapter was started. */
function writeV3Save() {
  window.localStorage.setItem(
    SAVE_STORAGE_KEY_V3,
    JSON.stringify({
      formatVersion: SAVE_FORMAT_VERSION_V3,
      contentVersion: SAVE_CONTENT_VERSION,
      chapterId: "chapter-1",
      sceneId: "apartment",
      savedAt: "2026-11-08T08:00:00.000Z",
      progress: { checkpointId: START_CHECKPOINT_ID, actions: [{ type: "START_CHAPTER" }], playerPose: null },
    }),
  );
}

function continueButton(): HTMLButtonElement {
  return screen.getByRole("button", { name: /CONTINUE/ }) as HTMLButtonElement;
}

/** Menu → NEW GAME (straight to loading, no prologue dialog) → loading stub → enter the chapter. */
function startNewGameAndEnterChapter() {
  fireEvent.click(screen.getByRole("button", { name: /NEW GAME/ }));
  expect(screen.getByTestId("chapter-loading")).toBeTruthy();
  expect(screen.getByTestId("menu-canvas")).toBeTruthy(); // Cancel can still restore this menu.
  expect(harness.loadingRequest).toEqual({ kind: "new-game", chapterId: "chapter-1" });
  fireEvent.click(screen.getByRole("button", { name: "Stub enter chapter" }));
}

beforeEach(() => {
  window.localStorage.clear();
  harness.resumeCheckpointControls.mockClear();
  // Keep old bookmarked URLs compatible with the direct room entry.
  window.history.replaceState(null, "", "/?skip-prologue");
  harness.sessionChapterId = "chapter-1";
  harness.loadingRequest = null;
  harness.sessionOrigin = "new-game";
  harness.preloadedRoomReady = false;
  harness.roomProps = null;
  harness.layerProps = null;
  harness.firstFrame = null;
});

afterEach(() => {
  window.localStorage.clear();
});

describe("App chapter routing", () => {
  it("stops menu music at Continue, ignores late audio unlocks, and resumes once per menu return", async () => {
    writeV3Save();
    harness.sessionOrigin = "saved-game";
    const menuTrack = { name: "menu_music.mp3" };
    const playingMenuSources: Array<{ stop: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }> = [];
    const gains: Array<{
      gain: { cancelScheduledValues: ReturnType<typeof vi.fn>; setValueAtTime: ReturnType<typeof vi.fn> };
    }> = [];
    class TestAudioContext {
      currentTime = 8;
      state = "running";
      destination = {};
      close = async () => {};
      resume = async () => {};
      decodeAudioData = async (decoded: unknown) => decoded;
      createGain() {
        const node = {
          gain: {
            value: 0,
            cancelScheduledValues: vi.fn(),
            setValueAtTime: vi.fn(),
            setTargetAtTime: vi.fn(),
            linearRampToValueAtTime: vi.fn(),
          },
          connect: vi.fn(),
        };
        gains.push(node);
        return node;
      }
      createBufferSource() {
        const source = {
          buffer: null as unknown,
          loop: false,
          connect: vi.fn(),
          stop: vi.fn(),
          disconnect: vi.fn(),
          start: () => {
            if (source.buffer === menuTrack) playingMenuSources.push(source);
          },
        };
        return source;
      }
    }
    const realFetch = globalThis.fetch;
    vi.stubGlobal("AudioContext", TestAudioContext);
    vi.stubGlobal("fetch", (input: RequestInfo | URL, options?: RequestInit) => {
      const url = String(input);
      if (!url.startsWith("/assets/audio/")) return realFetch(input, options);
      return Promise.resolve({
        arrayBuffer: async () => url.endsWith("/menu_music.mp3") ? menuTrack : { url },
      });
    });
    try {
      const { unmount } = render(<App />);
      try {
        await waitFor(() => expect(playingMenuSources).toHaveLength(1));
        const [first] = playingMenuSources;
        fireEvent.click(continueButton());
        expect(harness.loadingRequest).toEqual({ kind: "continue" });
        expect(first.stop).toHaveBeenCalledTimes(1);
        expect(first.disconnect).toHaveBeenCalledTimes(1);
        expect(gains[1].gain.cancelScheduledValues).toHaveBeenLastCalledWith(8);
        expect(gains[1].gain.setValueAtTime).toHaveBeenLastCalledWith(0, 8);

        fireEvent.click(screen.getByRole("button", { name: "Stub stage resume" }));
        await screen.findByTestId("chapter-layer-stub");
        fireEvent.keyDown(window, { key: "x" });
        expect(playingMenuSources).toHaveLength(1);

        fireEvent.click(screen.getByRole("button", { name: "Stub loading back" }));
        await waitFor(() => expect(playingMenuSources).toHaveLength(2));

        fireEvent.click(continueButton());
        fireEvent.click(screen.getByRole("button", { name: "Stub enter chapter" }));
        await screen.findByTestId("chapter-layer-stub");
        expect(playingMenuSources[1].stop).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByRole("button", { name: "Return to menu" }));
        await waitFor(() => expect(playingMenuSources).toHaveLength(3));
      } finally {
        unmount();
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("renders the main menu with Continue disabled when nothing is saved", async () => {
    render(<App />);
    expect(screen.getByRole("navigation", { name: "Game Main Menu" })).toBeTruthy();
    expect(await screen.findByTestId("menu-canvas")).toBeTruthy();
    expect(continueButton().disabled).toBe(true);
  });

  it("renders the room chapter page with the chapter layer for ?skip-prologue", async () => {
    render(<App />);
    startNewGameAndEnterChapter();

    expect(await screen.findByTestId("chapter-layer-stub")).toBeTruthy();
    expect(screen.queryByText("Gameplay for this chapter is still in development.")).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Game Main Menu" })).toBeNull();
    // The hidden menu must not retain a WebGL renderer for the entire chapter.
    expect(screen.queryByTestId("menu-canvas")).toBeNull();
    // One stable bridge is shared by the engine page and the layer; the room is not in standby.
    expect(harness.roomProps).toMatchObject({ embedded: true, hasOverlay: true });
    expect(harness.roomProps?.story).toBeInstanceOf(RoomStoryBridge);
    expect(harness.layerProps?.bridge).toBe(harness.roomProps?.story);
    expect(harness.layerProps?.session).toMatchObject({ chapterId: "chapter-1", sceneId: "apartment" });
    // The page no longer forces the 2D call screen: the layer decides from the WebGL probe (3D phone, 2D fallback).
    expect(harness.layerProps?.modelAllowed).toBeUndefined();
    expect(harness.roomProps?.options).toBeUndefined();
  });

  it("continues a version 3 save into the room chapter page", async () => {
    window.history.replaceState(null, "", "/");
    writeV3Save();
    harness.sessionOrigin = "saved-game";
    render(<App />);
    expect(continueButton().disabled).toBe(false);
    fireEvent.click(continueButton());
    expect(harness.loadingRequest).toEqual({ kind: "continue" });
    fireEvent.click(screen.getByRole("button", { name: "Stub enter chapter" }));

    // The saved game adopts the room even without the legacy query parameter.
    expect(await screen.findByTestId("chapter-layer-stub")).toBeTruthy();
    expect(harness.layerProps?.session.origin).toBe("saved-game");
    expect(screen.queryByTestId("new-game-disclaimer")).toBeNull();
  });

  it("reveals the same already-staged room instance when Continue finishes", async () => {
    window.history.replaceState(null, "", "/");
    writeV3Save();
    harness.sessionOrigin = "saved-game";
    render(<App />);
    fireEvent.click(continueButton());
    fireEvent.click(screen.getByRole("button", { name: "Stub stage resume" }));
    const room = await screen.findByTestId("room-v2-stub");
    const layer = screen.getByTestId("chapter-layer-stub");
    expect(layer.getAttribute("data-engine-ready")).toBe("false");
    expect(screen.getByTestId("chapter-loading")).toBeTruthy();
    expect(harness.resumeCheckpointControls).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Stub enter chapter" }));
    expect(screen.queryByTestId("chapter-loading")).toBeNull();
    expect(screen.getByTestId("room-v2-stub")).toBe(room);
    expect(screen.getByTestId("chapter-layer-stub")).toBe(layer);
    expect(layer.getAttribute("data-engine-ready")).toBe("true");
    expect(harness.resumeCheckpointControls).toHaveBeenCalledOnce();
  });

  it("serves /saigon on the integrated engine by default", async () => {
    window.history.replaceState(null, "", "/saigon");
    render(<App />);

    expect(await screen.findByTestId("saigon-engine-page")).toBeTruthy();
  });

  it("keeps the standalone city viewer behind ?engine=0", async () => {
    window.history.replaceState(null, "", "/saigon?engine=0");
    render(<App />);

    expect(await screen.findByTestId("saigon-legacy-page")).toBeTruthy();
  });

  it("shows the incompatible reason and disables Continue for a version 2 save", () => {
    window.localStorage.setItem(SAVE_STORAGE_KEY_V2, JSON.stringify({ formatVersion: 2, chapterId: "chapter-1" }));
    render(<App />);
    expect(continueButton().disabled).toBe(true);
    expect(screen.getByText(enMenu.continueReasons.incompatible)).toBeTruthy();
  });

  it("serves /roomv2 as the standalone page without the chapter layer", async () => {
    window.history.replaceState(null, "", "/roomv2");
    render(<App />);

    expect(await screen.findByTestId("room-v2-stub")).toBeTruthy();
    expect(screen.queryByTestId("chapter-layer-stub")).toBeNull();
    expect(harness.roomProps).toMatchObject({ story: undefined, hasOverlay: false });
    expect(harness.layerProps).toBeNull();
  });

  it("renders the placeholder for a chapter whose gameplay is not available", () => {
    harness.sessionChapterId = TEST_CHAPTER.id;
    render(<App />);
    startNewGameAndEnterChapter();

    expect(screen.getByText("Gameplay for this chapter is still in development.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: TEST_CHAPTER.title })).toBeTruthy();
  });

  it("returns to the menu from the chapter page and re-reads Continue availability", async () => {
    render(<App />);
    expect(continueButton().disabled).toBe(true);
    startNewGameAndEnterChapter();

    // The chapter wrote a Checkpoint while it was open.
    writeV3Save();
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: /Return to menu/i }));
    });

    expect(await screen.findByRole("navigation", { name: "Game Main Menu" })).toBeTruthy();
    expect(continueButton().disabled).toBe(false);
  });

  it("starts a new game in the room, without the parked neighborhood prologue", async () => {
    window.history.replaceState(null, "", "/");
    render(<App />);
    startNewGameAndEnterChapter();
    expect(await screen.findByTestId("chapter-layer-stub")).toBeTruthy();
    expect(harness.layerProps?.session).toMatchObject({ chapterId: "chapter-1", origin: "new-game" });
  });

  it("keeps a warm New Game covered until both reading confirmation and the room frame", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let reportFirstFrame!: () => void;
      harness.firstFrame = new Promise<void>((resolve) => { reportFirstFrame = resolve; });
      harness.preloadedRoomReady = true;
      window.history.replaceState(null, "", "/");
      render(<App />);
      fireEvent.click(screen.getByRole("button", { name: /NEW GAME/ }));
      expect(screen.queryByTestId("chapter-loading")).toBeNull();
      const layer = await screen.findByTestId("chapter-layer-stub");
      expect(await screen.findByRole("heading", { name: "DISCLAIMER" })).toBeTruthy();
      expect(harness.layerProps?.session).toMatchObject({ chapterId: "chapter-1", origin: "new-game" });
      expect(harness.layerProps?.session.progress).toBeUndefined();
      expect(layer.getAttribute("data-engine-ready")).toBe("false");

      await act(async () => { reportFirstFrame(); });
      const button = screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement;
      expect(button.disabled).toBe(true);
      await act(async () => { await vi.advanceTimersByTimeAsync(NEW_GAME_DISCLAIMER_MIN_MS + 250); });
      expect(button.disabled).toBe(false);
      expect(screen.getByTestId("new-game-disclaimer")).toBeTruthy();
      fireEvent.click(button);
      await act(async () => { await vi.advanceTimersByTimeAsync(300); });
      expect(screen.queryByTestId("new-game-disclaimer")).toBeNull();
      expect(screen.getByTestId("chapter-layer-stub")).toBe(layer);
      expect(layer.getAttribute("data-engine-ready")).toBe("true");
    } finally {
      vi.useRealTimers();
    }
  });
  it("returns to the menu when the loading flow is left", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /NEW GAME/ }));
      fireEvent.click(screen.getByRole("button", { name: "Stub loading back" }));

    expect(screen.queryByTestId("chapter-loading")).toBeNull();
    expect(screen.getByRole("navigation", { name: "Game Main Menu" })).toBeTruthy();
  });
});
