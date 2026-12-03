import { CART_BODY, CART_SIGN, CART_SITE, CART_VENDOR } from "./cartInteraction";
import { createCartHandoffPlan, sampleCartHandoff } from "./cartHandoff";
import type { CartTurn } from "./cartDialogue";
import type { rigCartVendor } from "./cartVendorRig";

type Obstacle = { x0: number; x1: number; z0: number; z1: number };
export function isCartInspectionTurn(turn?: CartTurn | null) {
  return turn === "question" || turn === "check-payment";
}

const LOOK_TIME = .62;

export function createCartQrInspection(vendor: Pick<ReturnType<typeof rigCartVendor>, "rig" | "pose">, obstacles: readonly Obstacle[]) {
  let plan: ReturnType<typeof createCartHandoffPlan> | null = null;
  let walkTime = 0, lookTime = 0, returning = false;
  const actor = vendor.rig;
  return {
    get active() { return plan !== null; },
    get ready() { return plan !== null && !returning && lookTime >= LOOK_TIME; },
    step(wantsLook: boolean, seconds: number) {
      const dt = Math.min(.10, Math.max(0, seconds));
      if (!plan && wantsLook) {
        plan = createCartHandoffPlan(CART_SIGN, [CART_BODY, ...obstacles]);
        walkTime = 0;
        lookTime = 0;
        returning = false;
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
      // Face the physical sign, not Alex or his phone. This is only a look animation:
      // the game's fictional camera/transfer state has no dependency on the image payload.
      const facing = inspecting
        ? Math.atan2(frame.x - CART_SIGN.x, frame.z - CART_SIGN.z)
        : frame.yaw + (returning ? Math.PI : 0);
      const offset = facing - actor.rotation.y;
      actor.rotation.y += Math.atan2(Math.sin(offset), Math.cos(offset)) * (1 - Math.exp(-dt * 12));
      const stride = inspecting ? 0 : Math.sin(walkTime * 11.6) * (returning ? -1 : 1);
      const lean = inspecting ? Math.min(1, lookTime / .35) : 0;
      vendor.pose(stride, 0, .018 * Math.abs(stride), lean);
      return { x: frame.x, y: CART_VENDOR.y + 1.29, z: frame.z };
    },
  };
}
