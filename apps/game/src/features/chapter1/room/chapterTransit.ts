// Chapter 1 owns the ledger and story clock. The world controller owns movement and stops.
import type { ChapterStore } from "../../../game/narrative/store";
import type { ScenarioDefinition } from "../../../game/narrative/types";
import { elapsedMinutes, gameplayConfig } from "../../../game/narrative/world";
import { ROUTE } from "../../testbus/openworld/simulation/transit";
import type { RoomStoryHandlers } from "./roomStoryBridge";

export interface ChapterTransitTimeline {
  readGameSeconds(): number;
  advanceGameSeconds?(seconds: number): boolean;
  isRunning?(): boolean;
}

export function chapterTransit(store: ChapterStore, scenario: ScenarioDefinition, timeline?: ChapterTransitTimeline): Pick<
  RoomStoryHandlers, "transitSeconds" | "transitBalance" | "transitDebit" | "transitPlayable" |
  "transitCanStart" | "transitGameRate" | "transitStarted" | "transitCancelled" | "transitAdvanceRide" | "transitInProgress" | "onTransit"
> {
  let inProgress = false;
  const gameRate = 60_000 / gameplayConfig(scenario).msPerGameMinute;
  const playing = () => store.getState().status === "playing";
  const canStart = () => playing() && !inProgress &&
    !store.getState().device.items["travel.bus06"]?.done.includes("arrive") &&
    store.getState().resources.timeMinutes >= ROUTE.rideMinutes;
  return {
    transitSeconds: () => timeline?.readGameSeconds() ?? elapsedMinutes(store.getState(), scenario) * 60,
    transitBalance: () => store.getState().resources.cash,
    transitDebit(amount) {
      if (amount !== ROUTE.fare || !playing()) return false;
      const ticket = store.getState().device.items["travel.bus06"];
      if (ticket?.done.includes("arrive")) return false;
      // If the fare was already bought via the map, do not debit again at the physical validator.
      if (ticket?.done.includes("pay-fare")) return true;
      return store.dispatch({ type: "USE_DEVICE_ITEM", itemId: "travel.bus06", actionId: "pay-fare" }).accepted;
    },
    transitPlayable: () => playing() && (timeline?.isRunning?.() ?? true),
    transitCanStart: canStart,
    transitGameRate: () => gameRate,
    transitStarted: () => { inProgress = true; },
    transitCancelled: () => { inProgress = false; },
    transitAdvanceRide: (seconds) => inProgress && playing() && (timeline?.advanceGameSeconds?.(seconds) ?? false),
    transitInProgress: () => inProgress,
    onTransit(event) {
      if (event.route !== ROUTE.number || event.type !== "transfer-complete" || !inProgress) return;
      inProgress = false;
      if (playing()) store.dispatch({ type: "ARRIVE_ON_BUS_06" });
    },
  };
}
