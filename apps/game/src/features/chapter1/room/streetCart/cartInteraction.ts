import type { CartPayment, CartPaymentState } from "../../../../game/narrative/streetCartLedger";
import { CART_MENU, type CartDrink, type CartTurn } from "./cartDialogue";

export type CartHost = { payment: () => CartPaymentState | null; pay: (method: CartPayment) => boolean };
export type CartPosition = { x: number; y: number; z: number };
type CartPose = { x: number; y: number; z: number; yaw: number; pitch: number };
export type CartScene = { near: boolean; counter: boolean; scan: boolean };
export type CartView = { invitation?: string | null; inspectionPending?: boolean; showReceipt?: boolean; turn: CartTurn | null; drink: CartDrink | null; bank: boolean; canScan: boolean; scanned: boolean; paid: boolean; insufficient: boolean };
// Chợ Lớn: east sidewalk, past the destination shelter but before the market crossing.
export const CART_SITE = { x: 3.75, y: 0.147, z: -135.25, yaw: Math.PI / 2 };
// Uniformly scale both 3 m carts to about 2.2 m; keep the vendor and plaque full-size.
export const CART_SCALE = .73;
export const CART_SIGN = {
  x: CART_SITE.x - .52 * CART_SCALE,
  y: CART_SITE.y + 1.27 * CART_SCALE + .16,
  z: CART_SITE.z + .82 * CART_SCALE,
};
export const CART_VENDOR = { x: CART_SITE.x + .79 * CART_SCALE + .23, y: CART_SITE.y, z: CART_SITE.z + .55 * CART_SCALE };
export const CART_BODY = {
  x0: CART_SITE.x - .83 * CART_SCALE, x1: CART_SITE.x + .79 * CART_SCALE,
  z0: CART_SITE.z - 1.82 * CART_SCALE, z1: CART_SITE.z + 1.84 * CART_SCALE,
};

/** Customer pavement runs past both short ends as well as along the front. */
export function isCartCustomerPavement({ x, z }: { x: number; z: number }) {
  if (x <= .35) return false;
  if (x < CART_BODY.x0) return true;
  const pastEnd = z <= CART_BODY.z0 - .12 || z >= CART_BODY.z1 + .12;
  // The front corner is not the end of the customer pavement: someone
  // beside the short edge can be level with the vendor, especially after Continue.
  return pastEnd && x <= CART_VENDOR.x + .15;
}

function facing(pose: CartPose, target: CartPosition, threshold: number) {
  const dx = target.x - pose.x, dy = target.y - pose.y - 1.62, dz = target.z - pose.z;
  const distance = Math.hypot(dx, dy, dz);
  return distance > 0 && (
    -Math.sin(pose.yaw) * Math.cos(pose.pitch) * dx + Math.sin(pose.pitch) * dy -
    Math.cos(pose.yaw) * Math.cos(pose.pitch) * dz
  ) / distance >= threshold;
}

export function cartRange(pose: CartPose): CartScene {
  const sameLevel = Math.abs(pose.y - CART_SITE.y) < .65;
  const front = pose.x < CART_BODY.x0 && pose.x > .6;
  const signDistance = Math.hypot(pose.x - CART_SIGN.x, pose.z - CART_SIGN.z);
  const near = sameLevel && isCartCustomerPavement(pose) && signDistance <= 3.25;
  return {
    near,
    counter: near && facing(pose, { ...CART_VENDOR, y: CART_VENDOR.y + 1.5 }, .55),
    scan: near && front && signDistance <= 2.25 && facing(pose, CART_SIGN, .988),
  };
}

export function cartReturnLook(pose: CartPose, dt: number, target = { ...CART_VENDOR, y: CART_VENDOR.y + 1.55 }) {
  const dx = target.x - pose.x, dz = target.z - pose.z;
  const heading = Math.atan2(-dx, -dz);
  const yaw = pose.yaw + Math.atan2(Math.sin(heading - pose.yaw), Math.cos(heading - pose.yaw)) * (1 - Math.exp(-dt * 8));
  const targetPitch = Math.atan2(target.y - (pose.y + 1.62), Math.hypot(dx, dz));
  return { yaw, pitch: pose.pitch + (targetPitch - pose.pitch) * (1 - Math.exp(-dt * 8)) };
}

export function createCartInteraction(host: CartHost) {
  let drink: CartDrink | null = null, scanned = false, insufficient = false, turn: CartTurn | null = null;
  const view = (scene: CartScene): CartView => {
    const payment = host.payment();
    return {
      turn, drink, insufficient, scanned,
      bank: scene.near && ((drink !== null && turn !== "serve" && payment === "unpaid") || payment === "cash-owed"),
      canScan: scene.scan && drink !== null && payment === "unpaid" && !turn,
      paid: payment === "cash-owed",
    };
  };
  const canInteract = (scene: CartScene) => {
    const payment = host.payment();
    return scene.counter && !turn && payment !== null && payment !== "settled" &&
      (payment === "cash-owed" || drink === null || scanned);
  };
  return {
    view, canInteract,
    interact(scene: CartScene) {
      const payment = host.payment();
      if (!scene.counter || turn || payment === null || payment === "settled") return false;
      insufficient = false;
      if (payment === "cash-owed") turn = "call-back";
      else if (drink === null) turn = "order";
      else if (scanned) turn = "question";
      else return false;
      return true;
    },
    onScan(scene: CartScene) {
      if (!view(scene).canScan) return false;
      scanned = true;
      return true;
    },
    transfer(scene: CartScene) {
      return scene.near && !turn && scanned && host.pay("transfer");
    },
    /** Return to face the vendor before the player can walk away from an unpaid order. */
    hold(scene: CartScene, hasInput: boolean, deviceOpen: boolean) {
      if (deviceOpen) return false;
      if (turn) return true;
      if (scene.near && hasInput && host.payment() === "cash-owed") {
        turn = "call-back";
        return true;
      }
      return false;
    },
    choose(expectedTurn?: CartTurn, choice?: CartDrink) {
      if (expectedTurn !== undefined && turn !== expectedTurn) return;
      switch (turn) {
        case "order":
          if (!choice || !CART_MENU.some((item) => item.id === choice)) return;
          drink = choice;
          turn = "serve";
          break;
        case "cash-safe": case "cash-twice": turn = null; break;
        case "call-back": turn = "check-payment"; break;
        case "question": case "check-payment": {
          const twice = turn === "check-payment";
          if (host.pay("cash")) { insufficient = false; turn = twice ? "cash-twice" : "cash-safe"; }
          else insufficient = true;
          break;
        }
      }
    },
    finishHandoff() {
      if (turn === "serve") turn = null;
    },
    close() {
      // Pause/Escape can close optional conversation, but cannot skip the pending payment.
      if (turn !== "serve" && turn !== "call-back" && turn !== "check-payment") turn = null;
      insufficient = false;
    },
  };
}
