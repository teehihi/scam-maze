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
  const chase = vi.fn();
  bridge.commands = {
    setPhoneMode: vi.fn(), ring: vi.fn(), setLaptopFrame: vi.fn(), chime: vi.fn(), setMood: vi.fn(), closeInspect: vi.fn(),
    setBackgroundMusicStation: play, setChaseMusic: chase,
  } satisfies RoomStoryCommands;
  let store!: ChapterStore;
  const chapter = (outsideDog?: React.ComponentProps<typeof RoomChapterLayer>["outsideDog"]) => <RoomChapterLayer session={SESSION} settings={DEFAULT_SETTINGS} bridge={bridge}
    outdoors={!!outsideDog} outsideDog={outsideDog} engineReady modelAllowed={false} saveSource={saveSource} onStoreReady={(ready) => { store = ready; }} />;
  const view = render(chapter());
  return { play, chase, chapter, view, get store() { return store; } };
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
  expect(rig.play).toHaveBeenLastCalledWith("trickOrTrust");
  press("m", "KeyM");
  expect(title().textContent).toContain("Trick or Trust");
  expect(screen.queryByText("Performed by")).toBeNull();
  expect(screen.queryByText("Not listed")).toBeNull();
  press("ArrowRight");
  expect(title().textContent).toContain("Welcome to the SCAMMAZE");
  expect(screen.queryByText("Performed by")).toBeNull();
  expect(rig.play).toHaveBeenLastCalledWith("welcomeToScammaze");
  expect(radioStationFromStorage()).toBe("trickOrTrust");
  press("Enter");
  expect(picker()).toBeNull();
  expect(screen.queryByTestId("chapter-radio-backdrop")).toBeNull();
  expect(rig.play).toHaveBeenLastCalledWith("welcomeToScammaze");
  expect(radioStationFromStorage()).toBe("welcomeToScammaze");
  rig.view.unmount();
  const next = setup();
  start();
  expect(next.play).toHaveBeenLastCalledWith("welcomeToScammaze");
});

it("cancels to the confirmed track and lets non-radio movement keys reach the game", () => {
  const rig = setup();
  start();
  const game = vi.fn();
  window.addEventListener("keydown", game);
  try {
    press("m", "KeyM");
    press("ArrowLeft");
    expect(rig.play).toHaveBeenLastCalledWith("nuocHoa");
    fireEvent.click(screen.getByRole("button", { name: "Radio off" }));
    expect(rig.play).toHaveBeenLastCalledWith("off");
    expect(game).not.toHaveBeenCalled();
    press("w", "KeyW");
    expect(game).toHaveBeenCalledOnce();
    press("Escape");
    expect(rig.play).toHaveBeenLastCalledWith("trickOrTrust");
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
  expect(screen.queryByText("Trình bày")).toBeNull();
  press("ArrowRight");
  press("ArrowRight");
  expect(title().textContent).toContain("Blue Hours");
  expect(screen.queryByText("Trình bày")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Nước Hoa" }));
  expect(rig.play).toHaveBeenLastCalledWith("nuocHoa");
  expect(screen.getByText("Sáng tác")).toBeTruthy();
  expect(screen.getByText("Trình bày")).toBeTruthy();
  expect(screen.getByText("Nart, Diizy, Lay, Kiper T")).toBeTruthy();
  expect(picker()?.querySelectorAll("img[src]")).toHaveLength(3);
  fireEvent.click(screen.getByRole("button", { name: "Chọn bài" }));
  expect(radioStationFromStorage()).toBe("nuocHoa");
});

it("restores the confirmed soundtrack if an incoming call interrupts a preview", () => {
  const rig = setup();
  start();
  press("m", "KeyM");
  press("ArrowRight");
  act(() => { rig.store.dispatch({ type: "RING_CALL", callId: "call.alex", reason: "first-interaction" }); });
  expect(picker()).toBeNull();
  expect(screen.queryByTestId("chapter-radio-backdrop")).toBeNull();
  expect(rig.play).toHaveBeenLastCalledWith("trickOrTrust");
});

it.each(["escaped", "bitten"] as const)("uses the cue only during pursuit and stops after %s", (outcome) => {
  const rig = setup();
  start();
  press("m", "KeyM");
  press("ArrowRight");
  const marker = { x: 2, z: 3 };
  rig.view.rerender(rig.chapter({ headStart: true, canProvoke: false, marker, result: null }));
  expect(rig.chase).toHaveBeenLastCalledWith(false);
  rig.view.rerender(rig.chapter({ headStart: false, canProvoke: false, marker, result: null }));
  expect(rig.chase).toHaveBeenLastCalledWith(true);
  expect(picker()).toBeNull();
  expect(radioStationFromStorage()).toBe("trickOrTrust");
  rig.view.rerender(rig.chapter({ canProvoke: false, marker: null, result: { outcome, amount: 0 } }));
  expect(rig.chase).toHaveBeenLastCalledWith(false);
  expect(rig.play).toHaveBeenLastCalledWith("trickOrTrust");
});

it("uses the four real covers and falls back from saved demo stations without losing Radio off", () => {
  localStorage.setItem("scammaze-radio-station", "nightDrive");
  expect(radioStationFromStorage()).toBe("trickOrTrust");
  const rig = setup();
  start();
  press("m", "KeyM");
  const seen = new Set<string>();
  for (let i = 0; i < 4; i++) {
    for (const cover of picker()!.querySelectorAll("img")) seen.add(cover.getAttribute("src") ?? "");
    press("ArrowRight");
  }
  expect([...seen].map((url) => url.split("/").pop()).sort()).toEqual([
    "blue-hours.webp", "nuoc-hoa.webp", "trick-or-trust.webp", "welcome-to-the-scammaze.webp",
  ]);
  fireEvent.click(screen.getByRole("button", { name: "Radio off" }));
  press("Enter");
  expect(rig.play).toHaveBeenLastCalledWith("off");
  expect(radioStationFromStorage()).toBe("off");
});
