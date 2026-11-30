// Chapter 1 owns the ledger and story clock. The world controller owns movement and stops.
import type { ChapterStore } from "../../../game/narrative/store";
import type { ScenarioDefinition } from "../../../game/narrative/types";
import { elapsedMinutes, gameplayConfig } from "../../../game/narrative/world";
import { MISSION_02_CONFIG } from "../../../game/narrative/chapter1/mission02";
import { ROUTE } from "../../testbus/openworld/simulation/transit";
import type { RoomStoryHandlers } from "./roomStoryBridge";

export interface ChapterTransitTimeline {
  readGameSeconds(): number;
  advanceGameSeconds?(seconds: number): boolean;
  isRunning?(): boolean;
}

export function chapterTransit(store: ChapterStore, scenario: ScenarioDefinition, timeline?: ChapterTransitTimeline): Pick<
  RoomStoryHandlers, "transitSeconds" | "transitBalance" | "transitDebit" | "transitPlayable" |
  "transitCanStart" | "transitIsMissionTrip" | "transitGameRate" | "transitStarted" | "transitCancelled" | "transitAdvanceRide" | "transitInProgress" | "onTransit"
> {
  let inProgress = false;
  let missionTrip = false;
  let paidForCurrentDeparture = false;
  const gameRate = 60_000 / gameplayConfig(scenario).msPerGameMinute;
  const playing = () => store.getState().status === "playing";
  const canStart = () => playing() && !inProgress && store.getState().resources.timeMinutes > 0;
  const qualifiesForMissionTrip = () => {
    const s = store.getState();
    const minute = elapsedMinutes(s, scenario);
    return minute >= MISSION_02_CONFIG.travelFromMinute && minute < MISSION_02_CONFIG.missionDeadlineMinute &&
      !s.device.items["travel.bus06"]?.done.includes("arrive") && s.resources.timeMinutes >= ROUTE.rideMinutes;
  };
  return {
    transitSeconds: () => timeline?.readGameSeconds() ?? elapsedMinutes(store.getState(), scenario) * 60,
    transitBalance: () => store.getState().resources.cash,
    transitDebit(amount) {
      if (amount !== ROUTE.fare || !playing()) return false;
      if (paidForCurrentDeparture) return true;
      missionTrip = qualifiesForMissionTrip();
      const ticket = store.getState().device.items["travel.bus06"];
      if (missionTrip && ticket?.done.includes("pay-fare")) {
        paidForCurrentDeparture = true;
        return true;
      }
      paidForCurrentDeparture = store.dispatch({
        type: "USE_DEVICE_ITEM", itemId: missionTrip ? "travel.bus06" : "travel.bus06-local", actionId: "pay-fare",
      }).accepted;
      return paidForCurrentDeparture;
    },
    transitPlayable: () => playing() && (timeline?.isRunning?.() ?? true),
    transitCanStart: canStart,
    transitGameRate: () => gameRate,
    transitStarted: () => { inProgress = true; },
    transitCancelled: () => { inProgress = false; },
    transitIsMissionTrip: () => missionTrip,
    transitAdvanceRide: (seconds) => inProgress && playing() && (timeline?.advanceGameSeconds?.(seconds) ?? false),
    transitInProgress: () => inProgress,
    onTransit(event) {
      if (event.route !== ROUTE.number) return;
      if (event.type === "bus-at-stop" || event.type === "left-empty") {
        inProgress = false;
        paidForCurrentDeparture = false;
        missionTrip = false;
        return;
      }
      if (event.type !== "transfer-complete" || !inProgress) return;
      inProgress = false;
      paidForCurrentDeparture = false;
      if (missionTrip && playing()) store.dispatch({ type: "ARRIVE_ON_BUS_06" });
      missionTrip = false;
    },
  };
}
