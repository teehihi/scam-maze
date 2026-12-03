import { describe, expect, it } from "vitest";
import { CART_BODY, CART_SITE, CART_VENDOR, cartRange } from "./cartInteraction";
import { createCartVendorCallout } from "./cartVendorCallout";

const x = CART_SITE.x - 1.6;
const aligned = { x, z: CART_VENDOR.z };
const passing = { x, z: CART_SITE.z + 3.5 };

describe("Chợ Lớn cart vendor", () => {
  it("calls to a passing player without starting a conversation", () => {
    const callout = createCartVendorCallout();
    expect(callout.step({
      position: { x, z: CART_SITE.z + 9 }, yaw: 0, nowMs: -100, available: true,
    }).showInvitation).toBe(false);
    expect(callout.step({ position: passing, yaw: 0, nowMs: 0, available: true }))
      .toEqual({ showInvitation: true, canInteract: false });
    const face = { position: aligned, yaw: -Math.PI / 2, available: true };
    expect(callout.step({ ...face, nowMs: 225 })).toEqual({ showInvitation: false, canInteract: false });
    expect(callout.step({ ...face, nowMs: 600 })).toEqual({ showInvitation: false, canInteract: true });
    expect(callout.step({ ...face, yaw: 0, nowMs: 700 }).canInteract).toBe(false);
  });

  it("uses a shorter cooldown when Alex leaves and returns", () => {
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


  it.each([CART_BODY.z0 - .35, CART_BODY.z1 + .35])("allows a walk-up from either open end of the counter (%s)", z => {
    const position = { x: CART_VENDOR.x - .10, z };
    const yaw = Math.atan2(position.x - CART_VENDOR.x, position.z - CART_VENDOR.z);
    expect(createCartVendorCallout().step({ position, yaw, available: true, nowMs: 0 }).showInvitation).toBe(true);
    expect(cartRange({ ...position, y: CART_SITE.y, yaw, pitch: 0 })).toMatchObject({ near: true, counter: true, scan: false });
  });

  it("does not spend the next greeting when the player returns just before the cooldown", () => {
    const callout = createCartVendorCallout();
    const step = (position: typeof aligned, nowMs: number) =>
      callout.step({ position, yaw: 0, nowMs, available: true }).showInvitation;
    expect(step(aligned, 0)).toBe(true);
    expect(step({ x, z: CART_SITE.z + 10 }, 1_000)).toBe(false);
    expect(step(aligned, 11_950)).toBe(false);
    expect(step(aligned, 12_000)).toBe(true);
    expect(step(aligned, 12_100)).toBe(false);
  });

  it("calls again after a pause if Alex is still nearby and not in an order", () => {
    const callout = createCartVendorCallout();
    const at = { position: aligned, yaw: 0, available: true };
    expect(callout.step({ ...at, nowMs: 0 }).showInvitation).toBe(true);
    expect(callout.step({ ...at, nowMs: 25_999 }).showInvitation).toBe(false);
    expect(callout.step({ ...at, nowMs: 26_000, available: false }).showInvitation).toBe(false);
    expect(callout.step({ ...at, nowMs: 26_010 }).showInvitation).toBe(true);
    expect(callout.step({ ...at, nowMs: 26_020 }).showInvitation).toBe(false);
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
