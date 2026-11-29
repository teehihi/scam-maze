import * as THREE from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import type { SeatSpec } from "../testbus/openworld/simulation/vehicleCrew";

export const MTP_SCOOTER_RIDER = "saigon-mtp-scooter-rider-helmeted";
export const MTP_SCOOTER_ASSET = "/assets/saigon/scooters/mtp-rider.glb";
const BODY_SCALE = 1.45;

function applyWorldQuaternion(bone: THREE.Bone, world: THREE.Quaternion) {
  const parent = bone.parent?.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(parent ? parent.invert().multiply(world) : world);
  bone.updateWorldMatrix(true, true);
}

function aimAt(bone: THREE.Bone, child: THREE.Bone, target: THREE.Vector3) {
  const pivot = bone.getWorldPosition(new THREE.Vector3());
  const from = child.getWorldPosition(new THREE.Vector3()).sub(pivot);
  const to = target.clone().sub(pivot);
  if (from.lengthSq() < 1e-8 || to.lengthSq() < 1e-8) return;
  const change = new THREE.Quaternion().setFromUnitVectors(from.normalize(), to.normalize());
  applyWorldQuaternion(bone, change.multiply(bone.getWorldQuaternion(new THREE.Quaternion())));
}

/** Solve a two-joint chain while retaining the limb lengths measured on the source scan. */
function aimLimb(a: THREE.Bone, b: THREE.Bone, end: THREE.Bone, target: THREE.Vector3, pole: THREE.Vector3) {
  const source = a.getWorldPosition(new THREE.Vector3());
  const middle = b.getWorldPosition(new THREE.Vector3());
  const first = source.distanceTo(middle);
  const second = middle.distanceTo(end.getWorldPosition(new THREE.Vector3()));
  if (first < 1e-5 || second < 1e-5) return;
  const forward = target.clone().sub(source);
  const length = forward.length();
  if (length < 1e-5) return;
  forward.multiplyScalar(1 / length);
  const dist = THREE.MathUtils.clamp(length, Math.abs(first - second) + 0.001, first + second - 0.001);
  const c = THREE.MathUtils.clamp((first * first + dist * dist - second * second) / (2 * first * dist), -1, 1);
  const side = pole.clone().addScaledVector(forward, -pole.dot(forward)).normalize();
  const elbow = source.clone().addScaledVector(forward, first * c).addScaledVector(side, first * Math.sqrt(1 - c * c));
  aimAt(a, b, elbow);
  aimAt(b, end, source.clone().addScaledVector(forward, dist));
}

/** Fit the owner-supplied rig to the named scooter's measured saddle, grips and floorboards.
 * Kept local to the Saigon-only scooter loader; the shared NPC catalogue never sees the MTP asset.
 */
export function mountCityMtpScooterRider(host: THREE.Group, source: THREE.Group, seat: SeatSpec): THREE.Group | null {
  const character = cloneSkinned(source) as THREE.Group;
  const bones = new Map<string, THREE.Bone>();
  let skinned = false;
  character.traverse(node => {
    if (node instanceof THREE.Bone) bones.set(node.name, node);
    if (node instanceof THREE.SkinnedMesh) {
      skinned = true;
      node.castShadow = false;
      node.receiveShadow = true;
    }
  });
  const joints = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "head",
    ...["l", "r"].flatMap(side => ["thigh", "calf", "foot", "upperarm", "lowerarm", "hand"].map(name => `${name}_${side}`))];
  if (!skinned || joints.some(name => !bones.has(name))) return null;
  const bone = (name: string) => bones.get(name)!;

  const crew = new THREE.Group();
  crew.name = MTP_SCOOTER_RIDER;
  crew.add(character);
  host.add(crew);
  character.scale.setScalar(BODY_SCALE);
  character.updateWorldMatrix(true, true);
  const hip = crew.worldToLocal(bone("pelvis").getWorldPosition(new THREE.Vector3()));
  character.position.copy(seat.pelvis).sub(hip).add(new THREE.Vector3(0, -.008, .038));
  const worldQ = host.getWorldQuaternion(new THREE.Quaternion());
  const toWorld = (p: THREE.Vector3) => host.localToWorld(p);
  const direction = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyQuaternion(worldQ);
  const supports = [["l", 1, seat.footL, seat.handL], ["r", -1, seat.footR, seat.handR]] as const;
  const wrist = (grip: THREE.Vector3) => toWorld(grip.clone().add(new THREE.Vector3(0, .028, -.055)));
  const point = (name: string) => bone(name).getWorldPosition(new THREE.Vector3());
  // Use only as much torso lean as the scan's short arms need for palm contact.
  // Rotate from the low spine so the pelvis stays seated while eyes stay upright.
  for (let lean = seat.torsoLean + .26; lean <= .92; lean += .05) {
    bone("spine_01").rotation.x = lean * .86;
    bone("spine_02").rotation.x = lean * .10;
    bone("spine_03").rotation.x = lean * .04;
    bone("neck_01").rotation.x = -lean * .72;
    bone("head").rotation.x = -lean * .28;
    crew.updateWorldMatrix(true, true);
    if (supports.every(([side, , , grip]) => {
      const shoulder = point("upperarm_" + side), elbow = point("lowerarm_" + side);
      const length = shoulder.distanceTo(elbow) + elbow.distanceTo(point("hand_" + side));
      return shoulder.distanceTo(wrist(grip)) <= length * .975;
    })) break;
  }

  for (const [side, sign, shoe, grip] of supports) {
    const ankleTarget = toWorld(shoe.clone().add(new THREE.Vector3(0, .085, -.035)));
    aimLimb(bone("thigh_" + side), bone("calf_" + side), bone("foot_" + side), ankleTarget, direction(sign * .26, .15, 1));
    // Feet are flat or just slightly toe-down on the floorboard.
    applyWorldQuaternion(bone("foot_" + side), worldQ.clone().multiply(
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), .035),
    ));

    const wristTarget = wrist(grip);
    aimLimb(bone("upperarm_" + side), bone("lowerarm_" + side), bone("hand_" + side), wristTarget, direction(sign * .43, -.85, -.15));
    const handPose = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(sign, 0, 0), new THREE.Vector3(sign * .08, -.26, .96).normalize(),
    );
    applyWorldQuaternion(bone("hand_" + side), worldQ.clone().multiply(handPose));
  }
  return crew;
}

/** Reserve two early reviewable variants and at most two later distant repeats.
 * Standard custom slots alternate Vario/Vision at ordinals 0, 4, 8, 12... .
 */
export function isCityMtpScooterSlot(motoOrdinal: number, motoBudget: number): boolean {
  if (motoOrdinal === 0 || motoOrdinal === (motoBudget > 12 ? 12 : 4)) return true;
  if (motoBudget < 38) return false;
  const laterVario = Math.round(motoBudget * .62 / 8) * 8;
  const laterVision = 4 + Math.round((motoBudget * .83 - 4) / 8) * 8;
  return motoOrdinal === laterVario || motoOrdinal === laterVision;
}
