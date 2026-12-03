import { CART_SITE, CART_VENDOR } from "./cartInteraction";

export const CART_VENDOR_INVITATION = {
  vi: "Cà phê hong anh ơi..? Ghé em làm một ly nè!",
  en: "Hey, Coffee? Come grab a cup!",
} as const;

interface CalloutInput {
  position: { x: number; z: number };
  yaw: number;
  nowMs: number;
  available: boolean;
}

const ENTER_RADIUS = 4.6;
const EXIT_RADIUS = 6;
const MIN_TURN_TIME_MS = 400;
const REAPPROACH_COOLDOWN_MS = 12_000;

export function createCartVendorCallout() {
  let invitedThisApproach = false;
  let lastInvitation = -Infinity;
  return {
    step({ position, yaw, nowMs, available }: CalloutInput) {
      const dx = CART_VENDOR.x - position.x;
      const dz = CART_VENDOR.z - position.z;
      const distance = Math.hypot(dx, dz);
      if (distance > EXIT_RADIUS) invitedThisApproach = false;

      // Call to people on the pavement, not those in the road or behind the cart.
      const approaching = available && position.x > .35 && position.x < CART_SITE.x - .5 && distance <= ENTER_RADIUS;
      const showInvitation = approaching && !invitedThisApproach && nowMs - lastInvitation >= REAPPROACH_COOLDOWN_MS;
      if (approaching) invitedThisApproach = true;
      if (showInvitation) lastInvitation = nowMs;
      const facingVendor = distance > 0 && (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) >= distance * .65;
      return {
        showInvitation,
        canInteract: approaching && facingVendor && nowMs - lastInvitation >= MIN_TURN_TIME_MS,
      };
    },
    reset() { invitedThisApproach = false; lastInvitation = -Infinity; },
  };
}
