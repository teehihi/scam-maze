import { MISSION_02_CONFIG } from "../../../game/narrative/chapter1/mission02";
import type { StoryNpcRuntimeContext } from "../../../game/narrative/chapter1/storyCast";
import type { ChapterStore } from "../../../game/narrative/store";
import type { ScenarioDefinition } from "../../../game/narrative/types";
import { elapsedMinutes } from "../../../game/narrative/world";

/** Called by the exterior before it resolves Cô Ba's first line; no stale HUD snapshot. */
export function openCobaMarketConversation(
  store: Pick<ChapterStore, "dispatch" | "getState">,
  scenario: ScenarioDefinition,
): Pick<StoryNpcRuntimeContext, "flags" | "elapsedMinutes"> {
  const initial = store.getState();
  const now = elapsedMinutes(initial, scenario);
  if (initial.status === "playing" && now >= MISSION_02_CONFIG.interviewStartMinute &&
      now < MISSION_02_CONFIG.missionDeadlineMinute && !initial.persistent.interviewCanceled &&
      !initial.persistent.interviewCompleted && !initial.persistent.interviewMissed) {
    if (!initial.persistent.interviewArrived) {
      store.dispatch({ type: "USE_DEVICE_ITEM", itemId: "travel.coba-office", actionId: "arrive" });
    }
    const afterArrival = store.getState();
    // Honor the message-based rescheduling flow: at the stall, Alex can start
    // that interview immediately via the only offered reply, not reconfirm a time.
    if (afterArrival.persistent.interviewArrived && !afterArrival.persistent.interviewStarted &&
        !afterArrival.persistent.interviewRescheduled) {
      store.dispatch({ type: "USE_DEVICE_ITEM", itemId: "interview.coba", actionId: "start" });
    }
  }
  return { flags: store.getState().persistent, elapsedMinutes: now };
}
