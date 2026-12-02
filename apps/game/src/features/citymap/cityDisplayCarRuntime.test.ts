import { Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { OpenWorldEngine, type PlayInput } from "../testbus/openworld/world/OpenWorldEngine";
import { benchStandPosition } from "../testbus/openworld/simulation/benchSeats";
import { GARAGE_DISPLAY_CARS, displayCarSeat } from "./cityDisplayCarPlan";
import { garageFloorAt, RESIDENCE_GARAGE } from "./cityResidenceAmenitiesPlan";

describe("parked exhibit in the live engine's E interaction", () => {
  it("uses the driver eye, hands off look controls, and returns to B1 instead of the street surface", () => {
    const seat = displayCarSeat(GARAGE_DISPLAY_CARS[0], RESIDENCE_GARAGE.y + .012);
    const exit = benchStandPosition(seat);
    const runtime = Object.assign(Object.create(OpenWorldEngine.prototype), {
      feet: new Vector3(exit.x, RESIDENCE_GARAGE.y, exit.z),
      camera: { position: new Vector3() },
      external: {}, viewMode: false, benchSeat: null, onBus: false, keys: new Set(), elapsed: 0, eyeHeight: 1.62,
      cityDisplaySeatAt: () => seat,
      storyNpcs: { getActiveDialogue: () => null },
      playOut: { position: new Vector3(), inRoom: false, moved: 0 },
      ensureAudio: vi.fn(), getFloorHeight: (x: number,z: number,y: number) => garageFloorAt(x,z,y) ?? .16,
      applyLens: vi.fn(), frame: vi.fn(), isInsideRoom: () => false,
    }) as OpenWorldEngine;
    const hover = () => (runtime as unknown as { updateHoverPrompt(): void }).updateHoverPrompt();

    hover();
    expect(runtime.hudPrompt).toMatch(/\[E\].*Lexus GX 550/);
    runtime.interact();
    expect(runtime.benchSeated).toBe(true);
    expect(runtime.feet.x).toBeCloseTo(seat.x);
    expect(runtime.feet.z).toBeCloseTo(seat.z);
    expect(runtime.feet.y + 1.62).toBeCloseTo(seat.top + .78);
    hover();
    expect(runtime.hudPrompt).toMatch(/get out|ra khỏi xe/i);
    const input: PlayInput = { keys: new Set(), yaw: .4, pitch: .2, door: 0, fov: 62, aspect: 1.6, near: .1, far: 900 };
    expect(runtime.stepPlay(.016,input).lookOverride).toEqual({ yaw: seat.pose!.yaw, pitch: -.05 });
    expect(runtime.stepPlay(.016,input).lookOverride).toBeUndefined();
    runtime.interact();
    expect(runtime.benchSeated).toBe(false);
    expect(runtime.feet.toArray()).toEqual([exit.x, RESIDENCE_GARAGE.y, exit.z]);
  });
});
