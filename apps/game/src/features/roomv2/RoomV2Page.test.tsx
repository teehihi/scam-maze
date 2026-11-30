// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameSettings } from "@scammaze/shared-types";
import type { RoomStoryPort } from "./game/outside";

const engineState = vi.hoisted(() => ({
  emit: null as null | ((ui: Record<string, unknown>) => void),
  lastOptions: undefined as unknown,
  warmed: null as Promise<void> | null,
  begin: vi.fn(),
  goLive: vi.fn(),
  dispose: vi.fn(),
}));

vi.mock("./game/engine", () => ({
  Engine: class {
    readonly warmed = engineState.warmed ?? Promise.resolve();
    constructor(_el: HTMLElement, onUI: (ui: Record<string, unknown>) => void, _q: string, opts?: unknown) {
      engineState.emit = onUI;
      engineState.lastOptions = opts;
    }
    begin = engineState.begin;
    goLive = engineState.goLive;
    lock() {}
    dispose = engineState.dispose;
    continueAfterEnd() {}
  },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

import { RoomV2Page } from "./RoomV2Page";

const settings = { graphicsQuality: "low" } as unknown as GameSettings;
const story = { label: () => null } as unknown as RoomStoryPort;
const baseUI = {
  prompt: null, anchor: null, focus: false, captions: [], inspecting: null, locked: true,
  fade: 0, ended: "answered", started: true, seated: false, cursorMode: false,
};

async function mount(props: Partial<React.ComponentProps<typeof RoomV2Page>>) {
  const view = render(<RoomV2Page settings={settings} onBackToMenu={() => {}} {...props} />);
  await act(async () => { await new Promise((r) => setTimeout(r, 100)); });
  return view;
}

describe("RoomV2Page story port", () => {
  beforeEach(() => {
    engineState.emit = null;
    engineState.lastOptions = undefined;
    engineState.warmed = null;
    engineState.begin.mockClear();
    engineState.goLive.mockClear();
    engineState.dispose.mockClear();
  });
  afterEach(cleanup);

  it("keeps the title card and the ending block without a story port", async () => {
    await mount({});
    expect(screen.getByText("roomv2.intro.title")).toBeTruthy();
    act(() => engineState.emit?.(baseUI));
    expect(screen.getByText("roomv2.ending.title")).toBeTruthy();
  });

  it("hides title card and ending, renders the overlay and passes the port to the engine", async () => {
    await mount({ story, overlay: <div>story-overlay</div> });
    expect(screen.queryByText("roomv2.intro.title")).toBeNull();
    expect(screen.getByText("story-overlay")).toBeTruthy();
    expect((engineState.lastOptions as { story?: unknown }).story).toBe(story);
    act(() => engineState.emit?.(baseUI));
    expect(screen.queryByText("roomv2.ending.title")).toBeNull();
  });

  it("waits for the actual cold room instance before starting it or reporting entry", async () => {
    let finish!: () => void;
    engineState.warmed = new Promise<void>((resolve) => { finish = resolve; });
    const onReady = vi.fn();
    await mount({ embedded: true, story, prepareEntry: true, onReady });
    expect(engineState.lastOptions).toMatchObject({ standby: true, prepareEntry: true });
    expect(engineState.begin).not.toHaveBeenCalled();
    expect(onReady).not.toHaveBeenCalled();

    await act(async () => finish());
    expect(engineState.goLive).toHaveBeenCalledTimes(1);
    expect(engineState.begin).toHaveBeenCalledTimes(1);
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it("cleans up a rejected cold frame and never reports it as ready", async () => {
    let fail!: (error: Error) => void;
    engineState.warmed = new Promise<void>((_, reject) => { fail = reject; });
    const onReady = vi.fn(), onPreparationError = vi.fn();
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await mount({ embedded: true, story, prepareEntry: true, onReady, onPreparationError });
    const error = new Error("Frame not drawn");
    await act(async () => fail(error));
    expect(engineState.dispose).toHaveBeenCalledTimes(1);
    expect(onPreparationError).toHaveBeenCalledExactlyOnceWith(error);
    expect(onReady).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it("cleans up if a cold room is abandoned before the first frame", async () => {
    let finish!: () => void;
    engineState.warmed = new Promise<void>((resolve) => { finish = resolve; });
    const onReady = vi.fn();
    const view = await mount({ embedded: true, story, prepareEntry: true, onReady });
    view.unmount();
    await act(async () => finish());
    expect(engineState.dispose).toHaveBeenCalledTimes(1);
    expect(onReady).not.toHaveBeenCalled();
  });
});
