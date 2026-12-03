import { describe, expect, it } from "vitest";
import { CART_SITE, CART_VENDOR } from "./cartInteraction";
import { createCartVendorCallout } from "./cartVendorCallout";

const x = CART_SITE.x - 1.6;
const aligned = { x, z: CART_VENDOR.z };
const passing = { x, z: CART_SITE.z + 3.5 };

describe("Chợ Lớn cart vendor", () => {
  it("calls to a passing player without starting a conversation", () => {
    const callout = createCartVendorCallout();
    expect(callout.step({ position: passing, yaw: 0, nowMs: 0, available: true }))
      .toEqual({ showInvitation: true, canInteract: false });
    const face = { position: aligned, yaw: -Math.PI / 2, available: true };
    expect(callout.step({ ...face, nowMs: 225 })).toEqual({ showInvitation: false, canInteract: false });
    expect(callout.step({ ...face, nowMs: 600 })).toEqual({ showInvitation: false, canInteract: true });
    expect(callout.step({ ...face, yaw: 0, nowMs: 700 }).canInteract).toBe(false);
  });

  it("does not bark again until Alex leaves and returns after a cooldown", () => {
    const callout = createCartVendorCallout();
    const at = { position: aligned, yaw: 0, available: true };
    const far = { ...at, position: { x, z: CART_SITE.z + 10 } };
    expect(callout.step({ ...at, nowMs: 0 }).showInvitation).toBe(true);
    expect(callout.step({ ...at, nowMs: 15_000 }).showInvitation).toBe(false);
    expect(callout.step({ ...far, nowMs: 15_010 }).showInvitation).toBe(false);
    expect(callout.step({ ...at, nowMs: 15_020 }).showInvitation).toBe(true);
    callout.step({ ...far, nowMs: 15_030 });
    expect(callout.step({ ...at, nowMs: 15_040 }).showInvitation).toBe(false);
  });

  it("stays silent across the roadway, behind the cart, and while unavailable", () => {
    const callout = createCartVendorCallout();
    const at = { position: aligned, yaw: -Math.PI / 2, nowMs: 0, available: true };
    for (const input of [
      { ...at, available: false },
      { ...at, position: { x: 0, z: aligned.z } },
      { ...at, position: { x: CART_SITE.x + 1, z: aligned.z } },
    ]) {
      expect(callout.step(input)).toEqual({ showInvitation: false, canInteract: false });
    }
  });
});
