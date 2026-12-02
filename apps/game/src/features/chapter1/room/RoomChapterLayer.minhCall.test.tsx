// Minh introduces the interview without making Alex finish the draft first. jsdom, fake engine commands.
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../../../app/settingsStorage";
import type { ChapterSession } from "../../../game/chapters/chapterSession";
import type { ChapterStore } from "../../../game/narrative/store";
import type { SaveGameSource } from "../../../game/saves/saveGame";
import type { RoomStoryCommands } from "../../roomv2/game/outside";
import { RoomChapterLayer } from "./RoomChapterLayer";
import { RoomStoryBridge } from "./roomStoryBridge";
import { INCOMING_RING_DELAY_MS, INCOMING_RING_TIMEOUT_MS } from "./useIncomingCall";

// Load the real routing instead of the suite-wide parked-story fixture (see `src/test/setup.ts`).
vi.mock("../../../game/narrative/activeScenario", async (importOriginal) => importOriginal());
vi.mock("../../../i18n/narrative/lastSubmission.vi", async (importOriginal) => importOriginal());

const SESSION: ChapterSession = { chapterId: "chapter-1", chapterNumber: 1, sceneId: "apartment", origin: "new-game" };
const SAVE_SOURCE: SaveGameSource = { read: () => ({ status: "none" }), write: () => true, clear: () => true };

function mountLayer() {
  const bridge = new RoomStoryBridge();
  const ring = vi.fn();
  bridge.commands = {
    setPhoneMode: vi.fn(),
    ring,
    setLaptopFrame: vi.fn(),
    chime: vi.fn(),
    setMood: vi.fn(),
    closeInspect: vi.fn(),
    setCursorMode: vi.fn(),
    setPhoneCarried: vi.fn(),
  } satisfies RoomStoryCommands;
  let store: ChapterStore | null = null;
  render(
    <RoomChapterLayer
      session={SESSION}
      settings={DEFAULT_SETTINGS}
      bridge={bridge}
      saveSource={SAVE_SOURCE}
      ringSettleMs={0}
      onOpenSettings={vi.fn()}
      onStoreReady={(s) => {
        store = s;
      }}
    />,
  );
  for (let i = 0; i < 12 && screen.queryByTestId("chapter-intro"); i += 1) fireEvent.click(screen.getByTestId("chapter-intro"));
  const get = () => {
    if (!store) throw new Error("store not ready");
    return store;
  };
  return { store: get, ring, bridge };
}
const finishDraft = (store: ChapterStore) => act(() => void store.dispatch({ type: "COMPLETE_THESIS_TASK", taskId: "draft.final" }));
const deliverFirstMail = (store: ChapterStore) => act(() => {
  store.dispatch({ type: "ADVANCE_TIME", minutes: 10 });
  expect(store.getState().device.items["mail.clearance"]).toBeDefined();
});
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

describe("Minh's independent interview call", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("keeps the small saved notice when the player happens to write before the ring", () => {
    const rig = mountLayer();
    finishDraft(rig.store());
    expect(screen.getByTestId("progress-saved-notice").textContent).toContain("Draft saved · thesis 67%");
    expect(screen.queryByText(/mission complete/i)).toBeNull();
    expect(rig.ring).not.toHaveBeenCalledWith(true);
    deliverFirstMail(rig.store());
    wait(INCOMING_RING_DELAY_MS);
    expect(rig.ring).toHaveBeenLastCalledWith(true);
    expect(screen.getByTestId("incoming-call-notice").textContent).toContain("Minh is calling");
  });

  it("answering before the draft connects and opens the interview task", () => {
    const rig = mountLayer();
    deliverFirstMail(rig.store());
    wait(INCOMING_RING_DELAY_MS);
    fireEvent.click(screen.getByTestId("incoming-call-notice"));
    const phone = screen.getByTestId("held-phone");
    expect(within(phone).getByTestId("incoming-call-name").textContent).toBe("Minh");
    fireEvent.click(within(phone).getByTestId("incoming-call-accept"));
    expect(rig.ring).toHaveBeenLastCalledWith(false);
    wait(10);
    expect(rig.store().getState().device.items["contact.minh"].done).toContain("call");
    expect(rig.store().getState().persistent.draftFinished).toBe(false);
    expect(rig.store().getState().world.missions["m02.the-ride"]?.status).toBe("open");
    // Minh's reminder is in the call, and Alex can ask what Section 3.3 still needs.
    wait(4000);
    expect(screen.getByTestId("device-call-subtitles").textContent).toContain("11:30 tomorrow");
    const reply = screen.getByTestId("device-action-contact.minh-ask-section");
    const glass = within(phone).getByTestId("call-screen");
    expect(glass.contains(reply)).toBe(false);
    expect(glass.textContent).not.toContain("11:30 tomorrow");
    expect(within(phone).getByTestId("call-duration").textContent).toMatch(/^\d{2}:\d{2}$/);
    expect(within(phone).queryByTestId("conversation-history")).toBeNull();
    expect(screen.queryByTestId("incoming-call-notice")).toBeNull();
  });

  it("rings over the laptop and raises the answer screen with plain P while typing", () => {
    const rig = mountLayer();
    act(() => rig.bridge.onProp("laptop", "inspect-ready"));
    fireEvent.click(screen.getByTestId("desktop-icon-thesis"));
    fireEvent.click(screen.getByTestId("thesis-draft-start"));
    deliverFirstMail(rig.store());
    wait(INCOMING_RING_DELAY_MS);
    const editor = screen.getByTestId("writing-input");
    expect(rig.ring).toHaveBeenLastCalledWith(true);
    fireEvent.keyDown(editor, { key: "p", code: "KeyP" });
    const phone = screen.getByTestId("held-phone");
    expect(within(phone).getByTestId("incoming-call-name").textContent).toBe("Minh");
    expect(screen.getByTestId("thesis-window")).toBeTruthy();
    expect(screen.getByTestId("objective-tracker-slot").style.visibility).toBe("visible");
    fireEvent.click(within(phone).getByTestId("incoming-call-accept"));
    expect(rig.ring).toHaveBeenLastCalledWith(false);
    expect(rig.bridge.commands?.closeInspect).not.toHaveBeenCalled();
  });

  it("declining leaves Minh's SMS and shows the two opening tasks to choose from", () => {
    const rig = mountLayer();
    deliverFirstMail(rig.store());
    wait(INCOMING_RING_DELAY_MS);
    fireEvent.click(screen.getByTestId("incoming-call-notice"));
    fireEvent.click(within(screen.getByTestId("held-phone")).getByTestId("incoming-call-decline"));
    expect(rig.ring).toHaveBeenLastCalledWith(false);
    const state = rig.store().getState();
    expect(state.device.items["contact.minh"].done).toEqual(["decline"]);
    expect(Object.hasOwn(state.device.items, "msg.m02-minh-reminder")).toBe(true);
    expect(Object.hasOwn(state.device.items, "file.m02-section-3-3")).toBe(true);
    expect(state.persistent.draftFinished).toBe(false);
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.keyDown(window, { key: "t", code: "KeyT" });
    const panel = screen.getByTestId("task-list");
    expect(within(panel).getByTestId("task-mission-m01.missing-access")).toBeTruthy();
    expect(within(panel).getByTestId("task-mission-m02.the-ride")).toBeTruthy();
    expect(within(panel).queryByTestId("task-mission-m01.final-submission")).toBeNull();
    fireEvent.click(within(panel).getByTestId("task-mission-pick-m02.the-ride"));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByTestId("task-current").textContent).toContain("Confirm the appointment");
    fireEvent.keyDown(window, { key: "t", code: "KeyT" });
    fireEvent.click(within(screen.getByTestId("task-list")).getByTestId("task-mission-pick-m01.missing-access"));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByTestId("task-current").textContent).toBe("Type two sentences of your thesis");
  });

  it("routes a real outdoor dialogue selection through the same session and updates both task rows", () => {
    const rig = mountLayer();
    expect(rig.bridge.storyStart("minh")?.chapterStreetPeers?.minhPhone).toBe(false);
    act(() => {
      expect(rig.bridge.storyReply("minh", "linh_leave")).toBeUndefined();
      expect(rig.bridge.storyReply("minh", "minh_m02_route")?.chapterStreetPeers?.minhReply).toBe("minh_m02_route");
      expect(rig.bridge.storyReply("minh", "minh_m02_route")).toBeUndefined();
    });
    expect(rig.store().getState().device.items["street.minh"].done).toEqual(["minh_m02_route"]);
    expect(rig.store().getState().persistent.draftFinished).toBe(false);
    expect(rig.store().getState().world.missions["m02.the-ride"].status).toBe("open");
    fireEvent.keyDown(window, { code: "KeyT" });
    expect(within(screen.getByTestId("task-list")).getByTestId("task-mission-m01.missing-access")).toBeTruthy();
    expect(within(screen.getByTestId("task-list")).getByTestId("task-mission-m02.the-ride")).toBeTruthy();
  });

  it("a call nobody picks up becomes a missed call, changes nothing, and can be returned", () => {
    const rig = mountLayer();
    wait(INCOMING_RING_DELAY_MS * 4);
    expect(rig.ring).not.toHaveBeenCalledWith(true);
    expect(screen.queryByTestId("incoming-call-notice")).toBeNull();
    deliverFirstMail(rig.store());
    wait(INCOMING_RING_DELAY_MS - 1);
    expect(rig.ring).not.toHaveBeenCalledWith(true);
    wait(1);
    expect(rig.ring).toHaveBeenLastCalledWith(true);
    wait(INCOMING_RING_TIMEOUT_MS);
    expect(rig.ring).toHaveBeenLastCalledWith(false);
    expect(screen.getByTestId("missed-call-notice").textContent).toContain("Missed call from Minh");
    expect(rig.store().getState().device.items["contact.minh"].done).toEqual([]);
  });
});
