import { describe, expect, it } from "vitest";
import { nextContinueProgress } from "./useContinueProgress";

describe("Continue progress estimates", () => {
  it("slows down naturally while waiting, and never reaches 100% on its own", () => {
    let value = nextContinueProgress(0, "street");
    const next = nextContinueProgress(value, "street");
    const later = nextContinueProgress(next, "street");
    expect(next - value).toBeGreaterThan(later - next);
    for (let i = 0; i < 2000; i++) value = nextContinueProgress(value, "street");
    expect(value).toBeGreaterThan(.94);
    expect(value).toBeLessThanOrEqual(.95);
  });

  it("moves forward on observed phases and never jumps backward", () => {
    const save = nextContinueProgress(0, "save");
    const room = nextContinueProgress(save, "room");
    const street = nextContinueProgress(room, "street");
    expect(room).toBeGreaterThan(save);
    expect(street).toBeGreaterThan(room);
    expect(nextContinueProgress(street, "room")).toBe(street);
  });
});
