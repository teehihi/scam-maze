import { describe, expect, it } from "vitest";
import { deviceCallWorldRegion } from "./deviceCallWorldLayout";

describe("contact call dialogue placement in the game viewport", () => {
  it("anchors the world HUD bottom-left, apart from the right-hand phone", () => {
    const phone = { left: 861, right: 1183, top: 72, bottom: 688 };
    const region = deviceCallWorldRegion({ width: 1280, height: 760 }, phone);
    expect(region.left).toBe(77);
    expect(region.bottom).toBe(56);
    expect(region.left + region.width).toBeLessThanOrEqual(phone.left - 28);
  });

  it("reserves a clear scene gap below the portrait phone, even when the HUD is full", () => {
    const phone = { left: 85, right: 309, top: 12, bottom: 414 };
    const region = deviceCallWorldRegion({ width: 393, height: 852 }, phone);
    expect(region.left).toBe(16);
    expect(region.width).toBe(361);
    expect(852 - region.bottom - region.maxHeight).toBe(phone.bottom + 36);
  });

  it("places the dialogue above a low portrait projection if there is no room below", () => {
    const phone = { left: 85, right: 309, top: 495, bottom: 823 };
    const region = deviceCallWorldRegion({ width: 393, height: 852 }, phone);
    expect(852 - region.bottom).toBe(phone.top - 36);
    expect(region.maxHeight).toBeGreaterThan(160);
  });
});
