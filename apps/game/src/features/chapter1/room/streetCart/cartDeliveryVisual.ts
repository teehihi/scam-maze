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

function normalizeCup(model: T.Group) {
  const box = new T.Box3().setFromObject(model);
  const size = box.getSize(new T.Vector3());
  if (box.isEmpty() || !(size.y > 0) || !Number.isFinite(size.y)) return null;
  const scale = Math.min(.153 / size.y, .105 / Math.max(size.x, size.z));
  const center = box.getCenter(new T.Vector3());
  const cup = new T.Group();
  model.scale.multiplyScalar(scale);
  model.position.sub(new T.Vector3(center.x, box.min.y, center.z).multiplyScalar(scale));
  cup.add(model);
  return cup;
}

function fallbackCup(drink: CartDrink) {
  const cup = new T.Group();
  const color = drink === "black" ? 0x694025 : drink === "milk" ? 0xa87c50 : 0xcbb892;
  const body = new T.Mesh(new T.CylinderGeometry(.045, .032, .12, 16), new T.MeshStandardMaterial({ color, roughness: .65 }));
  body.position.y = .06;
  const lid = new T.Mesh(new T.CylinderGeometry(.048, .046, .009, 16), new T.MeshStandardMaterial({ color: 0xd1bca1, roughness: .45 }));
  lid.position.y = .124;
  cup.add(body, lid);
  return cup;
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
  let timedScene: { time: number; plan: Plan; cup: T.Group; receivedAt: T.Vector3 | null } | null = null;
  const cups = new Map<CartDrink, T.Group>();
  const placeholders = new Map<CartDrink, T.Group>();
  const palm = new T.Vector3();
  const carry = new T.Vector3();
  const handPosition = new T.Vector3();
  const sampleOrigin = new T.Vector3();
  const hiddenStart = new T.Vector3();

  for (const drink of Object.keys(ASSETS) as CartDrink[]) {
    void loader.loadAsync(base + ASSETS[drink]).then(({ scene }) => {
      const cup = disposed ? null : normalizeCup(scene);
      if (!cup) { disposeScene(scene); return; }
      cup.name = `coffee-cup-${drink}`;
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
    cup.visible = true;
    root.add(cup);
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
    palm.y -= .044;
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
      current.cup.position.copy(current.receivedAt).lerp(carry, Math.min(1, frame.stow * 2.5));
      current.cup.position.y -= .56 * frame.stow * frame.stow;
    } else {
      current.cup.position.copy(palm);
    }
    current.cup.visible = !frame.canPay;
    if (hand) {
      hand.root.visible = current.time > arrival && !frame.canPay;
      if (hand.root.visible) {
        handPosition.copy(hiddenStart).lerp(sampleOrigin, frame.reach);
        if (frame.received) handPosition.copy(current.cup.position);
        handPosition.y += .049;
        hand.root.position.copy(handPosition);
        hand.root.rotation.y = yaw;
      }
    }
    if (frame.finished) {
      current.cup.removeFromParent();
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
        cup.removeFromParent();
        disposeScene(cup);
      }
      timedScene = null;
    },
  };
}
