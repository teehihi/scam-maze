import * as T from "three";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { disposeScene } from "../../../testbus/openworld/simulation/scene-kit";
import type { CartDrink } from "./cartDialogue";
import { createCartHandoffPlan, sampleCartHandoff } from "./cartHandoff";
import { CART_BODY, CART_VENDOR, type CartPosition } from "./cartInteraction";
import { loadCartLeftHand } from "./cartLeftHand";
import type { rigCartVendor } from "./cartVendorRig";

const ASSETS: Readonly<Record<CartDrink, string>> = {
  black: "cart-drink-black.glb",
  milk: "cart-drink-milk.glb",
  "bac-xiu": "cart-drink-bac-xiu.glb",
};

type Cup = { mesh: T.Group; radius: number; gripY: number; wallProfile: readonly number[]; height: number };
const PROFILE_STEPS = 12;

function cupWallProfile(cup: T.Group, height: number, outerRadius: number) {
  const profile: number[] = Array(PROFILE_STEPS + 1).fill(0);
  const point = new T.Vector3();
  cup.updateMatrixWorld(true);
  cup.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    const position = node.geometry.getAttribute("position");
    if (!position) return;
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld);
      const step = Math.round(T.MathUtils.clamp(point.y / height, 0, 1) * PROFILE_STEPS);
      profile[step] = Math.max(profile[step], Math.min(outerRadius, Math.hypot(point.x, point.z)));
    }
  });
  // Some asset walls are just two rings. Interpolate where there are no vertices.
  for (let i = 0; i < profile.length; i++) {
    if (profile[i] !== 0) continue;
    let lower = i - 1, upper = i + 1;
    while (lower >= 0 && profile[lower] === 0) lower--;
    while (upper < profile.length && profile[upper] === 0) upper++;
    if (lower < 0 || upper >= profile.length) profile[i] = profile[lower] || profile[upper] || outerRadius;
    else profile[i] = T.MathUtils.lerp(profile[lower], profile[upper], (i - lower) / (upper - lower));
  }
  return profile;
}

function normalizeCup(model: T.Group): Cup | null {
  const box = new T.Box3().setFromObject(model);
  const size = box.getSize(new T.Vector3());
  if (box.isEmpty() || !(size.y > 0) || !Number.isFinite(size.y)) return null;
  const scale = Math.min(.153 / size.y, .105 / Math.max(size.x, size.z));
  const center = box.getCenter(new T.Vector3());
  const cup = new T.Group();
  model.scale.multiplyScalar(scale);
  model.position.sub(new T.Vector3(center.x, box.min.y, center.z).multiplyScalar(scale));
  cup.add(model);
  const diameter = Math.max(size.x, size.z) * scale;
  const height = size.y * scale;
  const radialBox = Math.hypot(size.x, size.z) * .5 * scale;
  return { mesh: cup, radius: .42 * diameter, gripY: Math.min(.055, .42 * height),
    wallProfile: cupWallProfile(cup, height, radialBox), height };
}

function fallbackCup(drink: CartDrink): Cup {
  const cup = new T.Group();
  const color = drink === "black" ? 0x694025 : drink === "milk" ? 0xa87c50 : 0xcbb892;
  const body = new T.Mesh(new T.CylinderGeometry(.045, .032, .12, 16), new T.MeshStandardMaterial({ color, roughness: .65 }));
  body.position.y = .06;
  const lid = new T.Mesh(new T.CylinderGeometry(.048, .046, .009, 16), new T.MeshStandardMaterial({ color: 0xd1bca1, roughness: .45 }));
  lid.position.y = .124;
  cup.add(body, lid);
  return { mesh: cup, radius: .038, gripY: .055,
    wallProfile: cupWallProfile(cup, .129, .048), height: .129 };
}

type Plan = ReturnType<typeof createCartHandoffPlan>;
type BlockingRect = { x0: number; x1: number; z0: number; z1: number };
type LeftHand = Awaited<ReturnType<typeof loadCartLeftHand>>;

export function createCartDeliveryVisual(
  root: T.Group,
  loader: GLTFLoader,
  base: string,
  vendor: ReturnType<typeof rigCartVendor>,
  obstacles: readonly BlockingRect[],
) {
  let disposed = false;
  let hand: LeftHand = null;
  let timedScene: { time: number; plan: Plan; cup: Cup; receivedAt: T.Vector3 | null } | null = null;
  const cups = new Map<CartDrink, Cup>();
  const placeholders = new Map<CartDrink, Cup>();
  const palm = new T.Vector3();
  const carry = new T.Vector3();
  const handPosition = new T.Vector3();
  const sampleOrigin = new T.Vector3();
  const hiddenStart = new T.Vector3();

  for (const drink of Object.keys(ASSETS) as CartDrink[]) {
    void loader.loadAsync(base + ASSETS[drink]).then(({ scene }) => {
      const cup = disposed ? null : normalizeCup(scene);
      if (!cup) { disposeScene(scene); return; }
      cup.mesh.name = `coffee-cup-${drink}`;
      cups.set(drink, cup);
    }).catch(() => { /* Keep the lightweight fallback if decode fails. */ });
  }
  void loadCartLeftHand().then((loaded) => {
    if (disposed) { loaded?.dispose(); return; }
    hand = loaded;
    if (hand) root.add(hand.root);
  }).catch(() => { /* The cup handoff still completes with a failed viewmodel load. */ });

  function begin(drink: CartDrink, guest: CartPosition) {
    if (timedScene) return;
    let cup = cups.get(drink) ?? placeholders.get(drink);
    if (!cup) {
      cup = fallbackCup(drink);
      placeholders.set(drink, cup);
    }
    cup.mesh.visible = true;
    root.add(cup.mesh);
    timedScene = { time: 0, plan: createCartHandoffPlan(guest, [CART_BODY, ...obstacles]), cup, receivedAt: null };
  }

  function step(dt: number, yaw: number) {
    const current = timedScene;
    if (!current) return null;
    current.time += Math.min(.10, Math.max(dt, 0));
    const frame = sampleCartHandoff(current.plan, current.time);
    const actor = vendor.rig;
    actor.position.set(frame.x, CART_VENDOR.y, frame.z);
    const offset = frame.yaw - actor.rotation.y;
    actor.rotation.y += Math.atan2(Math.sin(offset), Math.cos(offset)) * (1 - Math.exp(-dt * 10));
    vendor.pose(frame.gait, frame.reach * (1 - frame.stow), frame.walking ? .022 * Math.abs(frame.gait) : 0);
    vendor.palm.getWorldPosition(palm);
    // Set the cup farther back into the hand, in the ground plane only.
    // The contact height and the wrist pose are independent of this depth offset.
    const depth = current.cup.radius * .60;
    palm.x += Math.sin(actor.rotation.y) * depth;
    palm.z += Math.cos(actor.rotation.y) * depth;
    palm.y += .009 - current.cup.gripY;
    if (!current.receivedAt) {
      const gripAngle = .90;
      vendor.keepCupOutsideFingers(palm, current.cup.wallProfile, current.cup.height, gripAngle);
      // Seat the lid under the thumb, on the same horizontal grip axis.
      // Keep the fingertips curled around the outside of the cup.
      const seatDepth = .098;
      const fitAngle = actor.rotation.y + gripAngle;
      palm.x -= Math.cos(fitAngle) * seatDepth;
      palm.z += Math.sin(fitAngle) * seatDepth;
      // Keep the approved grip depth, and nudge the cup toward the torso along
      // the perpendicular horizontal axis.
      const torsoInset = .015;
      palm.x += Math.sin(fitAngle) * torsoInset;
      palm.z += Math.cos(fitAngle) * torsoInset;
      vendor.closeFingersAroundCup(palm, current.cup.wallProfile, current.cup.height);
    }
    // The same cup is drawn throughout. It hands off from the vendor’s palm to a left-handed
    // first-person grip, then moves below the view before the phone is allowed to open.
    const { guest, arrival } = current.plan;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const lx = -Math.cos(yaw), lz = Math.sin(yaw);
    carry.set(guest.x + fx * .52 + lx * .27, guest.y + 1.31, guest.z + fz * .52 + lz * .27);
    hiddenStart.copy(carry); hiddenStart.y -= .48;
    sampleOrigin.copy(palm);
    sampleOrigin.y = Math.min(guest.y + 1.40, sampleOrigin.y);
    if (frame.received && !current.receivedAt) current.receivedAt = sampleOrigin.clone();
    if (frame.received && current.receivedAt) {
      current.cup.mesh.position.copy(current.receivedAt).lerp(carry, Math.min(1, frame.stow * 2.5));
      current.cup.mesh.position.y -= .56 * frame.stow * frame.stow;
    } else {
      current.cup.mesh.position.copy(palm);
    }
    current.cup.mesh.visible = !frame.canPay;
    if (hand) {
      hand.root.visible = current.time > arrival && !frame.canPay;
      if (hand.root.visible) {
        handPosition.copy(hiddenStart).lerp(sampleOrigin, frame.reach);
        if (frame.received) handPosition.copy(current.cup.mesh.position);
        // The left hand cradles the cup from its inner side with fingers curling
        // across the face of the cup. Keep the wrist outside the surface for each model.
        const side = current.cup.radius * .84;
        handPosition.x -= lx * side + fx * .004;
        handPosition.z -= lz * side + fz * .004;
        handPosition.y += current.cup.gripY;
        hand.root.position.copy(handPosition);
        hand.root.rotation.y = yaw;
      }
    }
    if (frame.finished) {
      current.cup.mesh.removeFromParent();
      timedScene = null;
      actor.position.set(CART_VENDOR.x, CART_VENDOR.y, CART_VENDOR.z);
      actor.rotation.y = Math.PI / 2;
      vendor.pose(0, 0, 0);
    }
    return { canPay: frame.canPay, target: { x: frame.x, y: CART_VENDOR.y + 1.29, z: frame.z } };
  }

  return {
    begin, step,
    get active() { return timedScene !== null; },
    dispose() {
      disposed = true;
      hand?.dispose();
      for (const cup of [...cups.values(), ...placeholders.values()]) {
        cup.mesh.removeFromParent();
        disposeScene(cup.mesh);
      }
      timedScene = null;
    },
  };
}
