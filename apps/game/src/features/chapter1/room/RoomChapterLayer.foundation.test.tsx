// The chapter layer with the real "LAST SUBMISSION: 72 GIỜ CUỐI" routing (no parked story).
// jsdom, a fake commands object on a real RoomStoryBridge. No WebGL, no engine.
import type { ComponentProps } from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../../../app/settingsStorage";
import type { ChapterSession } from "../../../game/chapters/chapterSession";
import { CHAPTER_1_INITIAL_STATE } from "../../../game/narrative/resources";
import type { ChapterStore } from "../../../game/narrative/store";
import type { SaveGameSource } from "../../../game/saves/saveGame";
import { applyLocale } from "../../../i18n";
import type { RoomStoryCommands } from "../../roomv2/game/outside";
import { RoomChapterLayer } from "./RoomChapterLayer";
import { RoomStoryBridge } from "./roomStoryBridge";

// Load the real routing instead of the suite-wide parked-story fixture (see `src/test/setup.ts`).
vi.mock("../../../game/narrative/activeScenario", async (importOriginal) => importOriginal());
vi.mock("../../../i18n/narrative/lastSubmission.vi", async (importOriginal) => importOriginal());

const SESSION: ChapterSession = { chapterId: "chapter-1", chapterNumber: 1, sceneId: "apartment", origin: "new-game" };
const SAVE_SOURCE: SaveGameSource = { read: () => ({ status: "none" }), write: () => true, clear: () => true };

type LayerHud = Pick<ComponentProps<typeof RoomChapterLayer>, "outdoors" | "outsideDog" | "clockPaused">;
function mountLayer(hud: LayerHud = {}) {
  const bridge = new RoomStoryBridge();
  bridge.commands = {
    setPhoneMode: vi.fn(),
    ring: vi.fn(),
    setLaptopFrame: vi.fn(),
    chime: vi.fn(),
    setMood: vi.fn(),
    closeInspect: vi.fn(),
    setCursorMode: vi.fn(),
    setPhoneCarried: vi.fn(),
  } satisfies RoomStoryCommands;
  let store: ChapterStore | null = null;
  const view = (props: LayerHud) => (
    <RoomChapterLayer
      session={SESSION}
      settings={DEFAULT_SETTINGS}
      bridge={bridge}
      saveSource={SAVE_SOURCE}
      ringSettleMs={0}
      {...props}
      onOpenSettings={vi.fn()}
      onStoreReady={(s) => {
        store = s;
      }}
    />
  );
  const mounted = render(view(hud));
  return {
    bridge,
    updateHud: (props: LayerHud) => mounted.rerender(view(props)),
    store: () => {
      if (!store) throw new Error("store not ready");
      return store;
    },
  };
}

function finishIntro() {
  for (let i = 0; i < 12; i += 1) {
    const intro = screen.queryByTestId("chapter-intro");
    if (!intro) return;
    fireEvent.click(intro);
  }
  throw new Error("intro did not close");
}

describe("RoomChapterLayer with LAST SUBMISSION routing", () => {
  it("opens with the facts of the brief and does not start the parked story", () => {
    const rig = mountLayer();
    expect(rig.store().getState().status).toBe("not-started");
    expect(rig.store().getState().resources).toEqual(CHAPTER_1_INITIAL_STATE.resources);
    const intro = screen.getByTestId("chapter-intro");
    // The opening is cinematic: no paragraph and no goal text on screen. The facts stay in the HUD, the schedule and the journal.
    expect(within(intro).queryByText(/You are Alex, 23 years old/)).toBeNull();
    expect(within(intro).queryByText(/72 hours/i)).toBeNull();
    expect(screen.queryByTestId("chapter-intro-text")).toBeNull();
    expect(screen.queryByText(/bakery/i)).toBeNull();
  });

  it("starts the chapter on Begin and shows the HUD with the start values", () => {
    const rig = mountLayer();
    finishIntro();
    expect(rig.store().getState().status).toBe("playing");
    const cluster = screen.getByTestId("chapter-status-cluster");
    const time = within(cluster).getByTestId("resource-time").textContent;
    expect(time).toContain("17:00");
    expect(time).toContain("Tuesday");
    expect(time).toContain("72 h left to submit the thesis");
    expect(within(cluster).getByTestId("resource-thesis").textContent).toContain("60%");
    expect(within(cluster).getByTestId("resource-security").textContent).toContain("100%");
    expect(within(cluster).getByTestId("resource-support").textContent).toContain("50%");
    expect(within(cluster).getByTestId("resource-fatigue").textContent).toContain("20%");
    expect(within(screen.getByTestId("chapter-top-bar")).getByTestId("resource-cash").textContent).toContain("2,500,000 VND");
    // Evidence is not on the HUD (it will be inventory items).
    expect(screen.queryByTestId("resource-evidence")).toBeNull();
  });

  it("credits the optional street encounter through the real room bridge without moving story objectives", () => {
    const rig = mountLayer();
    finishIntro();
    const before = rig.store().getState();
    expect(rig.bridge.dogEncounterHost.available()).toBe(true);
    act(() => {
      expect(rig.bridge.dogEncounterHost.settle("escaped", 180_000)).toBe(180_000);
    });
    const after = rig.store().getState();
    expect(after.resources.cash).toBe(before.resources.cash + 180_000);
    expect(after.objectives).toEqual(before.objectives);
    expect(after.resources.timeMinutes).toBe(before.resources.timeMinutes);
    expect(screen.getByTestId("chapter-cash-gain").textContent?.replace(/[^+0-9]/g, "")).toBe("+180000");
    expect(rig.bridge.dogEncounterHost.available()).toBe(true);
    act(() => {
      expect(rig.bridge.dogEncounterHost.settle("bitten", 338_000)).toBe(-338_000);
    });
    expect(screen.getByTestId("resource-cash").getAttribute("data-change")).toBe("loss");
    expect(screen.getByTestId("chapter-cash-loss").textContent?.replace(/[^−0-9]/g, "")).toBe("−338000");
    act(() => {
      expect(rig.bridge.dogEncounterHost.settle("escaped", 110_000)).toBe(110_000);
    });
    expect(screen.getByTestId("resource-cash").getAttribute("data-change")).toBe("gain");
    const replayed = rig.store().getState();
    expect(replayed.resources.cash).toBe(before.resources.cash + 180_000 - 338_000 + 110_000);
    expect(replayed.objectives).toEqual(before.objectives);
    expect(replayed.device.ledger.slice(-3).map((entry) => entry.amount)).toEqual([180_000, -338_000, 110_000]);
  });

  it("puts cash before settings and opens the task list from the task icon, which clears its mark", () => {
    mountLayer();
    finishIntro();
    const bar = screen.getByTestId("chapter-top-bar");
    const cash = within(bar).getByTestId("resource-cash");
    expect(cash.compareDocumentPosition(within(bar).getByTestId("hud-settings")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const task = within(screen.getByTestId("chapter-status-cluster")).getByRole("button", { name: "Tasks" });
    expect(screen.getByTestId("hud-task-new-mark")).toBeTruthy();
    fireEvent.click(task);
    const list = screen.getByTestId("task-list");
    expect(within(list).getByTestId("task-mission-m01.missing-access").textContent).toContain("THE MISSING ACCESS");
    expect(within(list).getByTestId("task-step-write").getAttribute("data-state")).toBe("current");
    expect(screen.queryByTestId("hud-task-new-mark")).toBeNull();
    // T closes it again, and opens it.
    fireEvent.keyDown(window, { key: "t", code: "KeyT" });
    expect(screen.queryByTestId("task-list")).toBeNull();
    fireEvent.keyDown(window, { key: "t", code: "KeyT" });
    expect(screen.getByTestId("task-list")).toBeTruthy();
  });

  it("warns before movement and never shows a wallet change that was not applied", () => {
    const rig = mountLayer({
      outdoors: true,
      outsideDog: { canProvoke: false, headStart: true, marker: { x: 1, z: 2 }, result: null },
    });
    finishIntro();
    expect(screen.getByTestId("saigon-dog-notice").getAttribute("data-phase")).toBe("head-start");
    expect(screen.getByTestId("saigon-dog-notice").textContent).toContain("You got the dog mad!");
    rig.updateHud({
      outdoors: true,
      outsideDog: { canProvoke: true, marker: null, result: { outcome: "escaped", amount: 0 } },
    });
    const text = screen.getByTestId("saigon-dog-notice").textContent;
    expect(text).toContain("You got away.");
    expect(text).not.toContain("VND");
  });

  it.each([
    { phase: "chasing", dog: { canProvoke: false, marker: { x: 1, z: 2 }, result: null } },
    { phase: "escaped", dog: { canProvoke: false, marker: null, result: { outcome: "escaped", amount: 150_000 } } },
    { phase: "bitten", dog: { canProvoke: false, marker: null, result: { outcome: "bitten", amount: 420_000 } } },
  ] as const)("shows the $phase dog notice only in the left task slot", ({ phase, dog }) => {
    const rig = mountLayer({ outdoors: true, outsideDog: dog });
    finishIntro();
    const tracker = within(screen.getByTestId("objective-tracker-slot"));
    const storyStep = tracker.getByTestId("task-current");
    expect(storyStep.closest("[hidden]")).not.toBeNull();
    const notice = tracker.getByTestId("saigon-dog-notice");
    expect(notice.getAttribute("data-phase")).toBe(phase);
    expect(notice.textContent).toContain("You Can Run, But So Can the Dog");
    if (phase === "chasing") {
      expect(notice.textContent).toContain("You picked a fight with the wrong dog. Run for it!");
      expect(notice.textContent).not.toContain("Hold Shift");
    }
    expect(screen.getAllByTestId("saigon-dog-notice")).toHaveLength(1);
    rig.updateHud({ outdoors: true, outsideDog: null });
    expect(screen.queryByTestId("saigon-dog-notice")).toBeNull();
    expect(tracker.getByTestId("task-current")).toBe(storyStep);
    expect(storyStep.closest("[hidden]")).toBeNull();
    expect(storyStep.textContent).toBe("Type two sentences of your thesis");
  });

  it("hides the pursuit notice while paused", () => {
    mountLayer({ outdoors: true, clockPaused: true, outsideDog: { canProvoke: false, marker: { x: 1, z: 2 }, result: null } });
    finishIntro();
    expect(screen.queryByTestId("saigon-dog-notice")).toBeNull();
  });

  it("tracks the current step, marks it new and shows it complete when the thesis task is done", () => {
    const rig = mountLayer();
    finishIntro();
    const tracker = screen.getByTestId("task-tracker");
    expect(tracker.getAttribute("data-fresh")).toBe("true");
    expect(within(tracker).getByTestId("task-current").textContent).toBe("Type two sentences of your thesis");
    act(() => void rig.store().dispatch({ type: "COMPLETE_THESIS_TASK", taskId: "draft.final" }));
    // The draft was the last step of THE MISSING ACCESS: the tracker moves on to the final submission.
    expect(within(screen.getByTestId("task-tracker")).getByTestId("task-current").textContent).toBe("Open the saved student portal and check your account");
    expect(rig.store().getState().world.missions["m01.missing-access"].status).toBe("completed");
  });

  it("keeps the draft as the current step even if the arrived email is ignored", () => {
    const rig = mountLayer();
    finishIntro();
    act(() => void rig.store().dispatch({ type: "ADVANCE_TIME", minutes: 10 }));
    const current = () => within(screen.getByTestId("task-tracker")).getByTestId("task-current").textContent;
    expect(screen.queryByTestId("task-others")).toBeNull();
    expect(current()).toBe("Type two sentences of your thesis");
    const rail = screen.getByTestId("chapter-notification-rail");
    expect(rail.className).toContain("right-");
    expect(within(rail).getByTestId("device-arrival-slot")).toBeTruthy();
    fireEvent.click(screen.getByTestId("dismiss-arrival"));
    expect(screen.queryByTestId("device-arrival-slot")).toBeNull();
    expect(rig.store().getState().events.some(({ action }) => action.type === "OPEN_DEVICE_ITEM")).toBe(false);

    fireEvent.click(screen.getByTestId("hud-task-button"));
    const list = screen.getByTestId("task-list");
    expect(within(list).queryByTestId("task-step-read-mail")).toBeNull();
    expect(within(list).getByTestId("task-step-write").getAttribute("data-state")).toBe("current");
    act(() => void rig.store().dispatch({ type: "OPEN_DEVICE_ITEM", itemId: "mail.clearance" }));
    expect(within(list).queryByTestId("task-step-read-mail")).toBeNull();
    expect(within(list).getByTestId("task-step-write").getAttribute("data-state")).toBe("current");
    expect(current()).toBe("Type two sentences of your thesis");
  });

  it("keeps the room HUD over the laptop and marks Thesis rather than optional mail", () => {
    const rig = mountLayer();
    finishIntro();
    act(() => rig.store().dispatch({ type: "ADVANCE_TIME", minutes: 10 }));
    act(() => rig.bridge.onProp("laptop", "inspect-ready"));
    expect(screen.getByTestId("objective-tracker-slot").style.visibility).toBe("visible");
    expect(screen.getByTestId("task-tracker").getAttribute("data-compact")).toBe("true");
    expect(screen.getByTestId("desktop-icon-device-mail").getAttribute("data-task-target")).toBeNull();
    expect(screen.getByTestId("desktop-icon-thesis").getAttribute("data-task-target")).toBe("true");
    // The surrounding HUD supplies the one visible clock.
    expect(screen.queryByTestId("desktop-clock")).toBeNull();
  });

  it("brings the carried phone up with P, low on the right, and puts it away with P", () => {
    const rig = mountLayer();
    finishIntro();
    expect(rig.bridge.commands?.setPhoneCarried).toHaveBeenCalledWith(true);
    expect(screen.queryByTestId("held-phone")).toBeNull();
    fireEvent.keyDown(window, { key: "p", code: "KeyP" });
    const held = screen.getByTestId("held-phone");
    // No WebGL in the tests: the flat frame stands where the 3D phone would be.
    expect(held.getAttribute("data-held-mode")).toBe("fallback");
    expect(within(held).getByRole("dialog", { name: /Phone/ })).toBeTruthy();
    expect(screen.getByTestId("hud-phone-chip").getAttribute("aria-pressed")).toBe("true");
    // The HUD stays while the phone is up.
    expect(screen.getByTestId("objective-tracker-slot").style.visibility).toBe("visible");
    // No Close button on the held phone: P puts it away.
    expect(within(held).queryByTestId("phone-close")).toBeNull();
    fireEvent.click(within(held).getByTestId("phone-unlock"));
    expect(within(held).queryByTestId("phone-close")).toBeNull();
    fireEvent.keyDown(window, { key: "p", code: "KeyP" });
    expect(screen.queryByTestId("held-phone")).toBeNull();
  });

  it("brings the phone up over the open laptop with P, and putting it away leaves the laptop open", () => {
    const rig = mountLayer();
    finishIntro();
    act(() => rig.bridge.onProp("laptop", "inspect-ready"));
    expect(screen.getByTestId("desktop-icon-device-mail")).toBeTruthy();
    fireEvent.keyDown(window, { key: "p", code: "KeyP" });
    expect(screen.getByTestId("held-phone")).toBeTruthy();
    expect(screen.getByTestId("desktop-icon-device-mail")).toBeTruthy();
    expect(screen.getByTestId("objective-tracker-slot").style.visibility).toBe("visible");
    const closes = vi.mocked(rig.bridge.commands!.closeInspect).mock.calls.length;
    fireEvent.keyDown(window, { key: "p", code: "KeyP" });
    expect(screen.queryByTestId("held-phone")).toBeNull();
    expect(screen.getByTestId("desktop-icon-device-mail")).toBeTruthy();
    expect(vi.mocked(rig.bridge.commands!.closeInspect).mock.calls.length).toBe(closes);
  });

  it("keeps the Thesis window and draft when Alt+P toggles the phone from the editor", () => {
    const rig = mountLayer();
    finishIntro();
    act(() => rig.bridge.onProp("laptop", "inspect-ready"));
    fireEvent.click(screen.getByTestId("desktop-icon-thesis"));
    fireEvent.click(screen.getByTestId("thesis-draft-start"));
    const thesis = screen.getByTestId("thesis-window");
    expect(within(thesis).getByTestId("writing-mode")).toBeTruthy();
    expect(screen.queryByTestId("thesis-draft-start")).toBeNull();
    const input = within(thesis).getByTestId("writing-input") as HTMLTextAreaElement;
    fireEvent.input(input, { target: { value: "a" } });
    const progress = screen.getByTestId("writing-progress").textContent;
    fireEvent.keyDown(input, { code: "KeyP", key: "p" });
    expect(screen.queryByTestId("held-phone")).toBeNull();
    expect(screen.getByTestId("laptop-desktop-host").style.display).not.toBe("none");
    expect(screen.getByTestId("resource-time")).toBeTruthy();
    expect(screen.queryByTestId("rest-nap")).toBeNull();
    expect(screen.queryByTestId("rest-sleep")).toBeNull();

    fireEvent.keyDown(input, { code: "KeyP", key: "p", altKey: true });
    expect(screen.getByTestId("held-phone")).toBeTruthy();
    expect(screen.getByTestId("thesis-window")).toBeTruthy();
    expect(input.readOnly).toBe(true);
    fireEvent.keyDown(window, { code: "Escape", key: "Escape" });
    expect(screen.queryByTestId("held-phone")).toBeNull();
    expect(input.readOnly).toBe(false);
    expect(document.activeElement).toBe(input);
    expect(screen.getByTestId("writing-progress").textContent).toBe(progress);
  });

  it("shows the task tracker in Vietnamese", () => {
    applyLocale("vi");
    mountLayer();
    finishIntro();
    expect(screen.getByTestId("task-current").textContent).toBe("Gõ 2 câu khóa luận");
    expect(screen.getByTestId("task-where").textContent).toContain("Laptop · Khóa luận");
  });

  it("shows the HUD in Vietnamese", () => {
    applyLocale("vi");
    mountLayer();
    finishIntro();
    const time = screen.getByTestId("resource-time").textContent;
    expect(time).toContain("Thứ Ba");
    expect(time).toContain("Còn 72 giờ để nộp khóa luận");
    expect(screen.getByTestId("resource-cash").textContent).toContain("VNĐ");
  });
});
