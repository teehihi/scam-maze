import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../../../app/settingsStorage";
import type { ChapterSession } from "../../../game/chapters/chapterSession";
import type { ChapterStore } from "../../../game/narrative/store";
import type { SaveGameSource } from "../../../game/saves/saveGame";
import { applyLocale } from "../../../i18n";
import type { RoomStoryCommands } from "../../roomv2/game/outside";
import { radioStationFromStorage } from "../../roomv2/game/radioTracks";
import { RoomChapterLayer } from "./RoomChapterLayer";
import { RoomStoryBridge } from "./roomStoryBridge";

const SESSION: ChapterSession = { chapterId: "chapter-1", chapterNumber: 1, sceneId: "apartment", origin: "new-game" };
const saveSource: SaveGameSource = { read: () => ({ status: "none" }), write: () => true, clear: () => true };
const press = (key: string, code = key) => fireEvent.keyDown(window, { key, code });
const picker = () => screen.queryByTestId("chapter-radio-picker");
const title = () => screen.getByTestId("chapter-radio-station");

function setup() {
  const bridge = new RoomStoryBridge();
  const play = vi.fn();
  bridge.commands = {
    setPhoneMode: vi.fn(), ring: vi.fn(), setLaptopFrame: vi.fn(), chime: vi.fn(), setMood: vi.fn(), closeInspect: vi.fn(),
    setBackgroundMusicStation: play,
  } satisfies RoomStoryCommands;
  let store!: ChapterStore;
  const view = render(<RoomChapterLayer session={SESSION} settings={DEFAULT_SETTINGS} bridge={bridge}
    engineReady modelAllowed={false} saveSource={saveSource} onStoreReady={(ready) => { store = ready; }} />);
  return { play, view, get store() { return store; } };
}

function start() {
  for (let i = 0; i < 12; i++) {
    const intro = screen.queryByTestId("chapter-intro");
    if (!intro) return;
    fireEvent.click(intro);
  }
  throw new Error("intro did not close");
}

beforeEach(() => { localStorage.clear(); applyLocale("en"); });
afterEach(() => applyLocale("en"));

it("opens only in gameplay, previews on arrows, commits with Enter and remembers the choice", () => {
  const rig = setup();
  press("m", "KeyM");
  expect(picker()).toBeNull();
  expect(screen.queryByTestId("chapter-radio-backdrop")).toBeNull();
  start();
  expect(rig.play).toHaveBeenLastCalledWith("afterRain");
  press("m", "KeyM");
  expect(title().textContent).toContain("Original soundtrack");
  expect(picker()?.textContent?.match(/Not listed/g)).toHaveLength(2);
  press("ArrowRight");
  expect(title().textContent).toContain("Night Drive");
  expect(rig.play).toHaveBeenLastCalledWith("nightDrive");
  expect(radioStationFromStorage()).toBe("afterRain");
  press("Enter");
  expect(picker()).toBeNull();
  expect(screen.queryByTestId("chapter-radio-backdrop")).toBeNull();
  expect(rig.play).toHaveBeenLastCalledWith("nightDrive");
  expect(radioStationFromStorage()).toBe("nightDrive");
  rig.view.unmount();
  const next = setup();
  start();
  expect(next.play).toHaveBeenLastCalledWith("nightDrive");
});

it("cancels to the confirmed track and lets non-radio movement keys reach the game", () => {
  const rig = setup();
  start();
  const game = vi.fn();
  window.addEventListener("keydown", game);
  try {
    press("m", "KeyM");
    press("ArrowLeft");
    expect(rig.play).toHaveBeenLastCalledWith("riverside");
    fireEvent.click(screen.getByRole("button", { name: "Radio off" }));
    expect(rig.play).toHaveBeenLastCalledWith("off");
    expect(game).not.toHaveBeenCalled();
    press("w", "KeyW");
    expect(game).toHaveBeenCalledOnce();
    press("Escape");
    expect(rig.play).toHaveBeenLastCalledWith("afterRain");
    expect(picker()).toBeNull();
  expect(screen.queryByTestId("chapter-radio-backdrop")).toBeNull();
    press("ArrowLeft");
    expect(game).toHaveBeenCalledTimes(2);
  } finally { window.removeEventListener("keydown", game); }
});

it("renders Vietnamese controls and lets a player preview and confirm by clicking", () => {
  applyLocale("vi");
  const rig = setup();
  start();
  fireEvent.click(screen.getByTestId("hud-radio-chip"));
  fireEvent.click(screen.getByRole("button", { name: "Ven Sông" }));
  expect(rig.play).toHaveBeenLastCalledWith("riverside");
  expect(screen.getByText("Nhạc thử")).toBeTruthy();
  expect(screen.getByText("Tác giả")).toBeTruthy();
  expect(screen.getByText("Trình bày")).toBeTruthy();
  expect(screen.getByText("Nhạc không lời tổng hợp")).toBeTruthy();
  expect(picker()?.querySelectorAll("img[src]")).toHaveLength(3);
  fireEvent.click(screen.getByRole("button", { name: "Chọn bài" }));
  expect(radioStationFromStorage()).toBe("riverside");
});

it("restores the confirmed soundtrack if an incoming call interrupts a preview", () => {
  const rig = setup();
  start();
  press("m", "KeyM");
  press("ArrowRight");
  act(() => { rig.store.dispatch({ type: "RING_CALL", callId: "call.alex", reason: "first-interaction" }); });
  expect(picker()).toBeNull();
  expect(screen.queryByTestId("chapter-radio-backdrop")).toBeNull();
  expect(rig.play).toHaveBeenLastCalledWith("afterRain");
});
