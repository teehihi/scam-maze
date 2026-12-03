import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { CURB_HEIGHT } from "../../../testbus/openworld/simulation/boarding";
import { asset, disposeScene } from "../../../testbus/openworld/simulation/scene-kit";
import type { OpenWorldEngine } from "../../../testbus/openworld/world/OpenWorldEngine";
import { CART_BODY, CART_SIGN, CART_SITE, CART_VENDOR, CART_SCALE } from "./cartInteraction";

const BASE = "/assets/saigon/encounters/";
const STAFF_RADIUS = .31;

// The cabinet is solid. Set the vendor behind it under the awning, not in its shelves.
const VENDOR_BODY = {
  x0: CART_VENDOR.x - STAFF_RADIUS, x1: CART_VENDOR.x + STAFF_RADIUS,
  z0: CART_VENDOR.z - STAFF_RADIUS, z1: CART_VENDOR.z + STAFF_RADIUS,
};
const FOOTPRINTS = [CART_BODY, VENDOR_BODY] as const;

export function mountStreetCart(world: OpenWorldEngine) {
  // Native lane is x<=0. Require a free authored sidewalk slot, never overlap an existing prop.
  const blocked = [...world.street.solids, ...(world.districts?.solids ?? [])].some(
    (solid) => FOOTPRINTS.some((footprint) =>
      solid.x0 < footprint.x1 + .06 && solid.x1 > footprint.x0 - .06 &&
      solid.z0 < footprint.z1 + .06 && solid.z1 > footprint.z0 - .06,
    ),
  );
  if (blocked) return null;
  const root = new T.Group();
  root.name = "chapter-coffee-cart";
  root.visible = false;
  world.outdoorRoot.add(root);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const cartName = "coffee-cart.glb";
  let started = false, ready = false, disposed = false;
  const releaseColliders: Array<() => void> = [];
  let vendorRoot: T.Object3D | undefined;
  let vendorHeading = CART_SITE.yaw;
  let lastTurn = 0;

  function faceGuest(target: { x: number; z: number } | null) {
    vendorHeading = CART_SITE.yaw;
    if (!target || target.x >= CART_VENDOR.x - .1) return;
    const heading = Math.atan2(CART_VENDOR.x - target.x, CART_VENDOR.z - target.z);
    const delta = heading - CART_SITE.yaw;
    vendorHeading += T.MathUtils.clamp(delta, -.27, .27);
  }
  const load = async () => {
    const hasLocalAsset = import.meta.env.DEV && new URLSearchParams(location.search).get("cartAsset") === "local";
    const cartAsset = hasLocalAsset
      ? loader.loadAsync("/assets/saigon/residences/coffee-cart.local.glb").catch(() => loader.loadAsync(BASE + cartName))
      : loader.loadAsync(BASE + cartName);
    const textures = new T.TextureLoader();
    const bundle = await Promise.allSettled([
      cartAsset,
      textures.loadAsync(BASE + "coffee-cart-qr-demo.png"),
      loader.loadAsync(BASE + "coffee-cart-vendor.glb"),
      textures.loadAsync(asset("drive-look/brick-map.webp")),
    ] as const);
    const [cart, sign, vendor, pavers] = bundle;
    if (disposed || cart.status !== "fulfilled" || sign.status !== "fulfilled" || vendor.status !== "fulfilled") {
      if (cart.status === "fulfilled") disposeScene(cart.value.scene);
      if (sign.status === "fulfilled") sign.value.dispose();
      if (vendor.status === "fulfilled") disposeScene(vendor.value.scene);
      if (pavers.status === "fulfilled") pavers.value.dispose();
      return;
    }
    cart.value.scene.position.set(CART_SITE.x, CART_SITE.y, CART_SITE.z);
    cart.value.scene.rotation.y = CART_SITE.yaw;
    cart.value.scene.scale.multiplyScalar(CART_SCALE);
    // The extracted model is already normalized to 1.65 m, feet at the origin,
    // with its front aligned to the cart (-Z). It does not contain a skeleton.
    const person = vendor.value.scene;
    vendorRoot = person;
    person.rotation.y = CART_SITE.yaw;
    person.position.set(CART_VENDOR.x, CART_VENDOR.y, CART_VENDOR.z);
    sign.value.colorSpace = T.SRGBColorSpace;
    sign.value.anisotropy = Math.min(4, world.renderer.capabilities.getMaxAnisotropy());
    const sticker = new T.Mesh(new T.PlaneGeometry(.29, .338), new T.MeshBasicMaterial({ map: sign.value, toneMapped: false }));
    sticker.position.set(CART_SIGN.x, CART_SIGN.y, CART_SIGN.z);
    sticker.rotation.y = -Math.PI / 2;
    const back = new T.Mesh(new T.BoxGeometry(.023, .351, .303), new T.MeshStandardMaterial({ color: 0x262b29, roughness: .7 }));
    back.position.copy(sticker.position);
    back.position.x += .015;
    const base = new T.Mesh(new T.BoxGeometry(.14, .022, .19), back.material);
    base.position.copy(back.position);
    base.position.y -= .175;
    root.add(cart.value.scene, person, back, base, sticker);
    root.traverse((node) => {
      if (node instanceof T.Mesh && node !== sticker) { node.castShadow = true; node.receiveShadow = true; }
    });
    if (pavers.status === "fulfilled") {
      const map = pavers.value;
      map.colorSpace = T.SRGBColorSpace;
      map.anisotropy = sign.value.anisotropy;
      map.wrapS = map.wrapT = T.RepeatWrapping;
      // Match the adjoining sidewalk: one repeat every two world metres.
      map.repeat.set(2.55 / 2, 3.4 / 2);
      const paving = new T.Mesh(new T.PlaneGeometry(2.55, 3.4), new T.MeshStandardMaterial({
        map, color: 0xd87870, roughness: .93,
      }));
      paving.name = "chapter-coffee-cart-red-pavers";
      paving.rotation.x = -Math.PI / 2;
      // Cover only the cart bay; leave the existing curb, walking surface and colliders intact.
      paving.position.set(CART_SITE.x + .13, CURB_HEIGHT + .005, CART_SITE.z);
      paving.receiveShadow = true;
      root.add(paving);
    }
    root.visible = true; // shader preparation traverses visible children only
    world.prepareStreetFixture(root);
    root.visible = false;
    releaseColliders.push(world.addStreetFixtureCollider(CART_BODY), world.addStreetFixtureCollider(VENDOR_BODY));
    ready = true;
  };
  return {
    get ready() { return ready; },
    lookAtReceipt: faceGuest,
    step(playerOutdoor: boolean) {
      const distanceSq = (world.feet.x - CART_SITE.x) ** 2 + (world.feet.z - CART_SITE.z) ** 2;
      if (!started && playerOutdoor && distanceSq < 64 ** 2) { started = true; void load(); }
      root.visible = ready && distanceSq < 72 ** 2;
      if (vendorRoot && root.visible && Math.abs(vendorRoot.rotation.y - vendorHeading) > .001) {
        const now = performance.now();
        const dt = lastTurn ? Math.min(.1, (now - lastTurn) / 1000) : 1 / 60;
        vendorRoot.rotation.y = T.MathUtils.damp(vendorRoot.rotation.y, vendorHeading, 8, dt);
        lastTurn = now;
      } else {
        lastTurn = 0;
      }
    },
    dispose() {
      disposed = true;
      for (const release of releaseColliders) release();
      vendorRoot = undefined;
      root.removeFromParent();
      disposeScene(root);
    },
  };
}
