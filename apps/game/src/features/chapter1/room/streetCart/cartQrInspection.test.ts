import * as T from "three";
import { describe, expect, it, vi } from "vitest";
import { CART_BODY, CART_SIGN, CART_VENDOR } from "./cartInteraction";
import { createCartQrInspection, isCartInspectionTurn } from "./cartQrInspection";

describe("vendor's inspection of the cart", () => {
  it("only visits the placard during the two mismatch turns", () => {
    expect(isCartInspectionTurn("question")).toBe(true);
    expect(isCartInspectionTurn("check-payment")).toBe(true);
    for (const t of ["serve", "order", "call-back", "cash-safe", "cash-twice"] as const) {
      expect(isCartInspectionTurn(t)).toBe(false);
    }
  });

  it("walks around the cabinet, looks at the physical plaque, then walks back", () => {
    const rig = new T.Group();
    rig.position.set(CART_VENDOR.x, CART_VENDOR.y, CART_VENDOR.z);
    const pose = vi.fn();
    const inspection = createCartQrInspection({ rig, pose }, []);
    expect(inspection.ready).toBe(false);
    let motion = false;
    for (let i = 0; i < 65 && !inspection.ready; i++) {
      inspection.step(true, .1);
      motion ||= Math.hypot(rig.position.x - CART_VENDOR.x, rig.position.z - CART_VENDOR.z) > 1;
      expect(rig.position.x > CART_BODY.x0 && rig.position.x < CART_BODY.x1 && rig.position.z > CART_BODY.z0 && rig.position.z < CART_BODY.z1).toBe(false);
    }
    expect(motion).toBe(true);
    expect(inspection.ready).toBe(true);
    expect(rig.position.x).toBeLessThan(CART_SIGN.x);
    expect(Math.cos(rig.rotation.y - Math.atan2(rig.position.x - CART_SIGN.x, rig.position.z - CART_SIGN.z))).toBeGreaterThan(.97);
    expect(pose).toHaveBeenLastCalledWith(0, 0, 0, 1);
    for (let i = 0; i < 65 && inspection.active; i++) inspection.step(false, .1);
    expect(inspection.active).toBe(false);
    expect(rig.position.x).toBe(CART_VENDOR.x);
    expect(rig.position.z).toBe(CART_VENDOR.z);
  });
  it("faces Alex's phone before turning back to the cart and releasing the line", () => {
    const rig = new T.Group();
    const pose = vi.fn();
    const inspection = createCartQrInspection({ rig, pose }, []);
    const phone = { x: CART_SIGN.x - 3, z: CART_SIGN.z + 1 };
    const alignment = (target: { x: number; z: number }) =>
      Math.cos(rig.rotation.y - Math.atan2(rig.position.x - target.x, rig.position.z - target.z));
    let facedPhone = false;
    for (let i = 0; i < 65 && !inspection.receiptRead; i++) {
      inspection.step(true, .1, phone);
      expect(inspection.ready).toBe(false);
      facedPhone ||= !inspection.receiptRead && pose.mock.lastCall?.[3] === .32 && alignment(phone) > .98;
    }
    expect(facedPhone).toBe(true);
    expect(inspection.receiptRead).toBe(true);
    expect(inspection.ready).toBe(false);
    for (let i = 0; i < 10 && !inspection.ready; i++) inspection.step(true, .1, phone);
    expect(inspection.ready).toBe(true);
    expect(alignment(CART_SIGN)).toBeGreaterThan(.98);
  });
});
