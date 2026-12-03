import { describe, expect, it } from "vitest";
import { CART_BODY, CART_SITE, CART_VENDOR } from "./cartInteraction";
import { createCartHandoffPlan, sampleCartHandoff } from "./cartHandoff";

describe("coffee handoff choreography", () => {
  it.each([-1, 1])("walks around the cabinet on approach %s and returns", (side) => {
    const guest = { x: 1.85, y: CART_SITE.y, z: CART_SITE.z + side * .8 };
    const plan = createCartHandoffPlan(guest, [CART_BODY]);
    expect(plan.legs).toHaveLength(3);
    for (let t = 0; t < plan.finish; t += .015) {
      const { x, z } = sampleCartHandoff(plan, t);
      expect(x > CART_BODY.x0 && x < CART_BODY.x1 && z > CART_BODY.z0 && z < CART_BODY.z1).toBe(false);
    }
    const finish = sampleCartHandoff(plan, plan.finish);
    expect(finish.x).toBeCloseTo(CART_VENDOR.x);
    expect(finish.z).toBeCloseTo(CART_VENDOR.z);
  });

  it("does not release payment until after receiving and putting away the cup", () => {
    const plan = createCartHandoffPlan({ ...CART_SITE, x: 1.85 });
    expect(sampleCartHandoff(plan, plan.contact - .01)).toMatchObject({ received: false, canPay: false });
    expect(sampleCartHandoff(plan, plan.contact)).toMatchObject({ received: true, canPay: false, reach: 1, stow: 0 });
    expect(sampleCartHandoff(plan, plan.done - .01).canPay).toBe(false);
    expect(sampleCartHandoff(plan, plan.done)).toMatchObject({ stow: 1, canPay: true });
  });
});
