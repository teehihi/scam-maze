// Minh introduces the interview without making Alex finish the draft first. jsdom, fake engine commands.
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../../../app/settingsStorage";
import type { ChapterSession } from "../../../game/chapters/chapterSession";
import type { ChapterStore } from "../../../game/narrative/store";
import type { SaveGameSource } from "../../../game/saves/saveGame";
import { createWebAudioEngine } from "../../../game/voice/webAudioEngine";
import { createFakeAudioPort } from "../../../test/fakeAudioPort";
import { setLineAudioFactoryForTests, type LineAudio } from "../device/lineVoice";
import { MINH_REPLY_WINDOW_MS } from "../phone/calls/CallScreen";
import type { RoomStoryCommands } from "../../roomv2/game/outside";
import { RoomChapterLayer } from "./RoomChapterLayer";
import { RoomStoryBridge } from "./roomStoryBridge";
import { INCOMING_RING_DELAY_MS, INCOMING_RING_TIMEOUT_MS } from "./useIncomingCall";

// Load the real routing instead of the suite-wide parked-story fixture (see `src/test/setup.ts`).
vi.mock("../../../game/narrative/activeScenario", async (importOriginal) => importOriginal());
vi.mock("../../../i18n/narrative/lastSubmission.vi", async (importOriginal) => importOriginal());
vi.mock("../../../game/voice/webAudioEngine", { spy: true });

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

class FakeMinhClip extends EventTarget implements LineAudio {
  src = "";
  preload = "";
  currentTime = 0;
  play = vi.fn(() => Promise.resolve());
  pause = vi.fn();
  fire(type: string) { this.dispatchEvent(new Event(type)); }
}

async function connectWithRecordedVoice() {
  const port = createFakeAudioPort();
  const silent = () => undefined;
  const events: string[] = [];
  const clips: FakeMinhClip[] = [];
  setLineAudioFactoryForTests(() => {
    const clip = new FakeMinhClip();
    clips.push(clip);
    return clip;
  });
  vi.mocked(createWebAudioEngine).mockImplementation(() => ({
    ...port,
    start: (clip, options) => {
      if (clip.id.includes("alex_m02_briefed")) {
        events.push(`alex:${screen.getByTestId("call-screen").getAttribute("data-phase")}`);
      }
      return port.start(clip, options);
    },
    setMasterGain: silent, startRingtone: silent, stopRingtone: silent, playConnectClick: silent,
    startAmbience: silent, setAmbienceInCall: silent, stopAmbience: silent, setTension: silent,
  }));
  const rig = mountLayer();
  // The fake WebAudio port services the monologue queue. Finish the unrelated intro first.
  await act(async () => void port.completeLoad());
  await act(async () => port.fireEnded(port.last()!.id));
  deliverFirstMail(rig.store());
  wait(INCOMING_RING_DELAY_MS);
  fireEvent.click(screen.getByTestId("incoming-call-notice"));
  fireEvent.click(within(screen.getByTestId("held-phone")).getByTestId("incoming-call-accept"));
  return { port, clips, events };
}

describe("Minh's independent interview call", () => {
  beforeEach(() => { vi.useFakeTimers(); setLineAudioFactoryForTests(() => null); });
  afterEach(() => {
    setLineAudioFactoryForTests(null);
    vi.mocked(createWebAudioEngine).mockRestore();
    vi.useRealTimers();
  });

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

  it("answering before the draft connects and opens the interview task", async () => {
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
    await act(async () => void vi.advanceTimersByTime(4000));
    expect(screen.getByTestId("device-call-subtitles").textContent).toContain("11:30 tomorrow");
    const reply = screen.getByTestId("device-action-contact.minh-ask-section");
    const glass = within(phone).getByTestId("call-screen");
    expect(glass.contains(reply)).toBe(false);
    expect(glass.textContent).not.toContain("11:30 tomorrow");
    expect(within(phone).getByTestId("call-duration").textContent).toMatch(/^\d{2}:\d{2}$/);
    expect(within(phone).queryByTestId("conversation-history")).toBeNull();
    expect(screen.queryByTestId("incoming-call-notice")).toBeNull();
  });

  it("keeps Alex quiet during buffering, Minh's voice and the reply window, then plays him only after hangup", async () => {
    const { port, clips, events } = await connectWithRecordedVoice();
    await act(async () => void vi.advanceTimersByTime(125));
    expect(clips).toHaveLength(1);
    expect(clips[0].src).toContain("minh");
    expect(events).toEqual([]);
    expect(port.loadRequests.some((url) => url.includes("alex_m02_briefed"))).toBe(false);
    await act(async () => void vi.advanceTimersByTime(3500)); // Delay HTML audio canplay.
    expect(screen.getByTestId("call-screen").getAttribute("data-phase")).toBe("connected");
    expect(screen.queryByTestId("device-action-contact.minh-ask-section")).toBeNull();
    expect(events).toEqual([]);
    await act(async () => clips[0].fire("canplay"));
    expect(clips[0].play).toHaveBeenCalledTimes(1);
    await act(async () => void vi.advanceTimersByTime(MINH_REPLY_WINDOW_MS + 100));
    expect(screen.getByTestId("call-screen").getAttribute("data-phase")).toBe("connected");
    expect(events).toEqual([]);
    await act(async () => clips[0].fire("ended"));
    expect(screen.getByTestId("device-action-contact.minh-ask-section")).toBeTruthy();
    await act(async () => void vi.advanceTimersByTime(MINH_REPLY_WINDOW_MS - 1));
    expect(events).toEqual([]);
    await act(async () => void vi.advanceTimersByTime(1));
    expect(screen.getByTestId("call-screen").getAttribute("data-phase")).toBe("ended");
    await act(async () => expect(port.completeLoad("/audio/mission02/en/alex_m02_briefed_en.mp3")).toBe(true));
    expect(events).toEqual(["alex:ended"]);
  });

  it("plays Alex only after the last Minh reply, without waiting again or voicing the player's choice", async () => {
    const { port, clips, events } = await connectWithRecordedVoice();
    await act(async () => void vi.advanceTimersByTime(125));
    await act(async () => clips[0].fire("canplay"));
    await act(async () => clips[0].fire("ended"));
    fireEvent.click(screen.getByTestId("device-action-contact.minh-ask-section"));
    await act(async () => void vi.advanceTimersByTime(2400)); // Reveal Alex's question as text.
    expect(clips).toHaveLength(1);
    await act(async () => void vi.advanceTimersByTime(2400)); // Then reveal Minh's answer.
    expect(clips).toHaveLength(2);
    expect(events).toEqual([]);
    await act(async () => clips[1].fire("canplay"));
    expect(clips[1].play).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("call-screen").getAttribute("data-phase")).toBe("connected");
    await act(async () => clips[1].fire("ended"));
    await act(async () => expect(port.completeLoad("/audio/mission02/en/alex_m02_briefed_en.mp3")).toBe(true));
    expect(events).toEqual(["alex:ended"]);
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
