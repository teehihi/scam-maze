import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { resolveStoryNpcDialogue } from "../../../game/narrative/chapter1/storyCast";
import { MISSION_02_CONFIG } from "../../../game/narrative/chapter1/mission02";
import type { ActiveStoryNpcDialogue } from "../../testbus/openworld/simulation/storyNpcs";
import { MinhChapterDialogue, minhChapterReplyOptions } from "./MinhChapterDialogue";

const turn = resolveStoryNpcDialogue("minh", {
  elapsedMinutes: MISSION_02_CONFIG.opensAtMinute - 18 * 60,
  thesisProgress: 67, fatigue: 18, money: 2_500_000, flags: { draftFinished: true },
})!;
const base: ActiveStoryNpcDialogue = {
  npcId: "minh", turn, currentText: turn.lines[0], askedReplyIds: [],
  currentMood: turn.mood, activeInsight: { en: "Internal tool hint", vi: "Dòng thừa" }, closing: false, lineKey: 3,
};

describe("Minh's Chapter 1 street dialogue", () => {
  it("renders the full subtitle and lets the player explicitly select any opening reply", () => {
    const onSelectReply = vi.fn();
    render(<MinhChapterDialogue language="vi" dialogue={base} onSelectReply={onSelectReply} />);
    expect(screen.getByText(base.currentText.vi)).toBeTruthy();
    expect(screen.queryByText("Dòng thừa")).toBeNull();
    const visible = within(screen.getByTestId("chapter-minh-replies")).getAllByRole("button");
    expect(visible.map(b => b.textContent)).toEqual(turn.replies.map((reply) => reply.label.vi));
    fireEvent.click(visible[1]);
    expect(onSelectReply).toHaveBeenCalledWith(1);
    fireEvent.keyDown(window, { code: "ArrowUp" });
    fireEvent.keyDown(window, { code: "Enter" });
    expect(onSelectReply).toHaveBeenLastCalledWith(2);
  });

  it("shows an explicit way back to the game when Minh has finished speaking", () => {
    const onClose = vi.fn();
    const dialogue = { ...base, askedReplyIds: [turn.replies[1].id], currentText: turn.replies[1].response };
    expect(minhChapterReplyOptions(dialogue)).toEqual([]);
    render(<MinhChapterDialogue language="en" dialogue={dialogue} onClose={onClose} />);
    expect(screen.queryByTestId("chapter-minh-replies")).toBeNull();
    expect(screen.getByText(turn.replies[1].response.en)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /leave/i }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
