import { Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { OpenWorldEngine, type PlayInput } from "../testbus/openworld/world/OpenWorldEngine";
import { benchStandPosition } from "../testbus/openworld/simulation/benchSeats";
import { RESIDENCE_PLAZA_BENCHES, plazaBenchPoint, residencePlazaSeatAt } from "./cityResidencePlazaBenches";

type Runtime = {
  updateHoverPrompt(): void;
  getFloorHeight(): number;
  applyLens(): void;
  frame(): void;
  ensureAudio(): void;
  isInsideRoom(): boolean;
};

describe("Sông Xanh bench in the shared Chapter 1 exterior engine", () => {
  it("uses the same E prompt and action, transfers the seated facing once, and stands at floor level", () => {
    const bench = RESIDENCE_PLAZA_BENCHES[1], [x,z] = plazaBenchPoint(bench, -.46, .96);
    const seat = residencePlazaSeatAt(x,.16,z)!;
    const runtime = Object.assign(Object.create(OpenWorldEngine.prototype), {
      feet: new Vector3(x,.16,z),
      camera: { position: new Vector3() },
      external: {}, viewMode: false, benchSeat: null, onBus: false, keys: new Set(), elapsed: 0, eyeHeight: 1.62,
      cityStructure: { benchAt: residencePlazaSeatAt, interact: () => false, prompt: () => undefined },
      storyNpcs: { getActiveDialogue: () => null, nearestInteractable: () => null },
      playOut: { position: new Vector3(), inRoom: false, moved: 0 },
      ensureAudio: vi.fn(), getFloorHeight: () => .16, applyLens: vi.fn(), frame: vi.fn(), isInsideRoom: () => false,
    }) as Runtime & Pick<OpenWorldEngine, "benchSeated" | "feet" | "yaw" | "hudPrompt" | "interact" | "stepPlay">;
    runtime.updateHoverPrompt();
    expect(runtime.hudPrompt).toMatch(/\[E\].*(bench|ghế)/i);
    runtime.interact();
    expect(runtime.benchSeated).toBe(true);
    expect(runtime.feet.y + 1.62).toBeCloseTo(seat.top + .78, 6);
    runtime.updateHoverPrompt();
    expect(runtime.hudPrompt).toMatch(/get up|đứng dậy/i);
    const input: PlayInput = { keys: new Set(), yaw: .4, pitch: .2, door: 0, fov: 62, aspect: 1.6, near: .1, far: 900 };
    expect(runtime.stepPlay(.016,input).lookOverride).toEqual({ yaw: seat.pose!.yaw, pitch: -.05 });
    expect(runtime.yaw).toBe(seat.pose!.yaw);
    expect(runtime.stepPlay(.016,input).lookOverride).toBeUndefined();
    expect(runtime.yaw).toBe(.4);
    runtime.interact();
    const exit = benchStandPosition(seat);
    expect(runtime.feet.toArray()).toEqual([exit.x,.16,exit.z]);
    expect(runtime.benchSeated).toBe(false);
  });
});
