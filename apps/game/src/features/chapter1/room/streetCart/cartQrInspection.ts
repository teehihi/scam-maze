import { CART_BODY, CART_SIGN, CART_SITE, CART_VENDOR } from "./cartInteraction";
import { createCartHandoffPlan, sampleCartHandoff } from "./cartHandoff";
import type { CartTurn } from "./cartDialogue";
import type { rigCartVendor } from "./cartVendorRig";

type Obstacle = { x0: number; x1: number; z0: number; z1: number };
export function isCartInspectionTurn(turn?: CartTurn | null) {
  return turn === "question" || turn === "check-payment";
}

const LOOK_TIME = .62;
const RECEIPT_LOOK_TIME = .95;

export function createCartQrInspection(vendor: Pick<ReturnType<typeof rigCartVendor>, "rig" | "pose">, obstacles: readonly Obstacle[]) {
  let plan: ReturnType<typeof createCartHandoffPlan> | null = null;
  let walkTime = 0, lookTime = 0, returning = false, readsReceipt = false;
  const actor = vendor.rig;
  return {
    get active() { return plan !== null; },
    get ready() { return plan !== null && !returning && lookTime >= LOOK_TIME + (readsReceipt ? RECEIPT_LOOK_TIME : 0); },
    get receiptRead() { return readsReceipt && lookTime >= RECEIPT_LOOK_TIME; },
    step(wantsLook: boolean, seconds: number, receipt?: { x: number; z: number }) {
      const dt = Math.min(.10, Math.max(0, seconds));
      if (!plan && wantsLook) {
        plan = createCartHandoffPlan(CART_SIGN, [CART_BODY, ...obstacles]);
        walkTime = 0;
        lookTime = 0;
        returning = false;
        readsReceipt = !!receipt;
      }
      if (!plan) return null;

      if (!wantsLook) returning = true;
      if (returning) walkTime = Math.max(0, walkTime - dt);
      else if (walkTime < plan.arrival) walkTime = Math.min(plan.arrival, walkTime + dt);
      else lookTime += dt;

      const frame = sampleCartHandoff(plan, walkTime);
      const inspecting = !returning && walkTime >= plan.arrival;
      if (returning && walkTime === 0) {
        plan = null;
        actor.position.set(CART_VENDOR.x, CART_VENDOR.y, CART_VENDOR.z);
        actor.rotation.y = CART_SITE.yaw;
        vendor.pose(0, 0, 0);
        return null;
      }

      actor.position.set(frame.x, CART_VENDOR.y, frame.z);
      // Walk out first. For a completed transfer, read the raised phone
      // before turning back to the physical plaque and revealing the reply.
      const readingPhone = inspecting && readsReceipt && lookTime < RECEIPT_LOOK_TIME && !!receipt;
      const target = readingPhone ? receipt : CART_SIGN;
      const facing = inspecting
        ? Math.atan2(frame.x - target.x, frame.z - target.z)
        : frame.yaw + (returning ? Math.PI : 0);
      const offset = facing - actor.rotation.y;
      actor.rotation.y += Math.atan2(Math.sin(offset), Math.cos(offset)) * (1 - Math.exp(-dt * 12));
      const stride = inspecting ? 0 : Math.sin(walkTime * 11.6) * (returning ? -1 : 1);
      const signLookTime = Math.max(0, lookTime - (readsReceipt ? RECEIPT_LOOK_TIME : 0));
      const lean = inspecting ? readingPhone ? .32 : Math.min(1, signLookTime / .35) : 0;
      vendor.pose(stride, 0, .018 * Math.abs(stride), lean);
      return { x: frame.x, y: CART_VENDOR.y + 1.29, z: frame.z };
    },
  };
}
