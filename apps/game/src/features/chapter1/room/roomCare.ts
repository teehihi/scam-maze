import { fatigueLevel, type FatigueConfig, type RestMode } from "../../../game/narrative/fatigue";

export type RoomCare = "fridge" | "nap" | "sleep";

/** Recovery guidance is derived, never a mission or another bit to checkpoint. */
export function selectRoomCare(fatigue: number, config: FatigueConfig, mealTaken: boolean): RoomCare | null {
  if (!config.enabled) return null;
  const level = fatigueLevel(fatigue, config);
  if (level === "exhausted") return "sleep";
  if (level === "tired") return mealTaken ? "nap" : "fridge";
  return null;
}

/** R is deliberate: the room's primary mouse click maps to F. Never spend six hours on an accidental click. */
export function roomCareKey(prop: "bed" | "fridge", key: string, care: RoomCare | null, fridgeOpen: boolean): RestMode | null {
  if (prop === "fridge") return care === "fridge" && fridgeOpen && key === "R" ? "meal" : null;
  if (key === "R") return "sleep";
  return key === "F" && care !== "sleep" ? "nap" : null;
}
