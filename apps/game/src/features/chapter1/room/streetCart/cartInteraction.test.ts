import { describe, expect, it } from "vitest";
import { chapterReducer, createInitialState } from "../../../../game/narrative/reducer";
import { CART_PRICE, cartPaymentState } from "../../../../game/narrative/streetCartLedger";
import { ROUTE } from "../../../testbus/openworld/simulation/transit";
import { CART_BODY, CART_SIGN, CART_SITE, cartRange, cartReturnLook, createCartInteraction } from "./cartInteraction";

const viewerX = 1.76;
const startPose = {
  x: viewerX, y: CART_SITE.y, z: CART_SIGN.z, yaw: -Math.PI / 2,
  pitch: Math.atan2(CART_SIGN.y - (CART_SITE.y + 1.62), CART_SIGN.x - viewerX),
};
const counter = cartRange(startPose);

function play() {
  let state = chapterReducer(createInitialState(), { type: "START_CHAPTER" }).state;
  const cart = createCartInteraction({
    payment: () => cartPaymentState(state),
    pay(method) {
      const applied = chapterReducer(state, { type: "PAY_STREET_CART", method });
      state = applied.state;
      return applied.accepted;
    },
  });
  expect(cart.view(counter)).toMatchObject({ bank: false, canScan: false });
  expect(cart.view({ ...counter, near: false }).bank).toBe(false);
  expect(cart.onScan(counter)).toBe(false);
  expect(cart.interact(counter)).toBe(true);
  expect(cart.view(counter).turn).toBe("order");
  cart.choose("order");
  expect(cart.view(counter).turn).toBe("order");
  cart.choose("order", "black");
  expect(cart.view(counter).drink).toBe("black");
  expect(cart.view(counter).turn).toBe("serve");
  cart.choose("order");
  expect(cart.view(counter).turn).toBe("serve");
  expect(cart.onScan(counter)).toBe(false);
  cart.choose("serve");
  cart.close();
  expect(cart.view(counter).turn).toBe("serve");
  cart.finishHandoff();
  expect(cart.view(counter)).toMatchObject({ bank: true, canScan: true });
  return { cart, state: () => state, startingCash: state.resources.cash };
}

describe("Chapter 1 coffee cart", () => {
  it("places the cart by the Chợ Lớn drop-off, before the market crossing and clear of the curb", () => {
    expect(CART_SITE.z).toBeCloseTo(ROUTE.destinationZ - 7.25);
    expect(CART_BODY.z1).toBeLessThan(ROUTE.destinationZ - 5);
    expect(CART_BODY.z0).toBeGreaterThan(-147 + 7);
    expect(CART_BODY.x0).toBeGreaterThan(2.8);
    expect(CART_BODY.x1).toBeLessThan(5);
  });

  it("requires a nearby player at ground level aiming from the customer side", () => {
    expect(counter).toEqual({ near: true, counter: true, scan: true });
    expect(cartRange({ ...startPose, yaw: Math.PI / 2 }).scan).toBe(false);
    expect(cartRange({ ...startPose, pitch: startPose.pitch + .2 }).scan).toBe(false);
    expect(cartRange({ ...startPose, y: 3 }).near).toBe(false);
    expect(cartRange({ ...startPose, x: -.5 }).near).toBe(false);
    expect(cartRange({ ...startPose, x: 5.1 }).near).toBe(false);
  });

  it("asks about the mismatch after scanning and records only one cash charge", () => {
    const { cart, state, startingCash } = play();
    expect(cart.transfer(counter)).toBe(false);
    expect(cart.interact(counter)).toBe(false);
    cart.onScan(counter);
    expect(cart.interact(counter)).toBe(true);
    expect(cart.view(counter).turn).toBe("question");
    const before = state();
    cart.choose();
    expect(state().resources.cash).toBe(startingCash - CART_PRICE);
    expect(state().objectives).toBe(before.objectives);
    expect(state().resources.timeMinutes).toBe(before.resources.timeMinutes);
    cart.choose();
    expect(cart.interact(counter)).toBe(false);
    expect(chapterReducer(state(), { type: "PAY_STREET_CART", method: "cash" }).accepted).toBe(false);
  });

  it("does not call back over the bank receipt; holds movement and charges cash a second time", () => {
    const { cart, state, startingCash } = play();
    cart.onScan(counter);
    expect(cart.transfer(counter)).toBe(true);
    expect(cart.transfer(counter)).toBe(false);
    expect(state().resources.cash).toBe(startingCash - CART_PRICE);
    expect(cart.hold(counter, true, true)).toBe(false);
    expect(cart.hold(counter, false, false)).toBe(false);
    expect(cart.hold(counter, true, false)).toBe(true);
    expect(cart.view(counter).turn).toBe("call-back");
    cart.close();
    expect(cart.view(counter).turn).toBe("call-back");
    const offAngle = { ...startPose, yaw: -.1 };
    expect(cartReturnLook(offAngle, .2).yaw).toBeLessThan(offAngle.yaw);
    cart.choose();
    expect(cart.view(counter).turn).toBe("check-payment");
    cart.choose();
    expect(cart.view(counter).turn).toBe("cash-twice");
    expect(state().resources.cash).toBe(startingCash - 2 * CART_PRICE);
    const replayed = state().events.reduce((s, e) => chapterReducer(s, e.action).state, createInitialState());
    expect(replayed.device.ledger).toEqual(state().device.ledger);
    expect(cartPaymentState(replayed)).toBe("settled");
  });
});
