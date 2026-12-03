/** Approximate Alex's raised right hand for the vendor's facing; the phone itself is drawn by the player rig. */
export function aimAtCartReceipt(target: { x: number; z: number }, feet: { x: number; z: number }, yaw: number) {
  target.x = feet.x - Math.sin(yaw) * .59 + Math.cos(yaw) * .22;
  target.z = feet.z - Math.cos(yaw) * .59 - Math.sin(yaw) * .22;
  return target;
}
