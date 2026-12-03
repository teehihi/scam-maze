import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { disposeScene } from "../../../testbus/openworld/simulation/scene-kit";
import type { OpenWorldEngine } from "../../../testbus/openworld/world/OpenWorldEngine";
import { CART_BODY, CART_SIGN, CART_SITE, CART_VENDOR, CART_SCALE, type CartPosition } from "./cartInteraction";
import type { CartDrink } from "./cartDialogue";
import { createCartDeliveryVisual } from "./cartDeliveryVisual";
import { createCartQrInspection } from "./cartQrInspection";
import { rigCartVendor } from "./cartVendorRig";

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
  const existingSolids = [...world.street.solids, ...(world.districts?.solids ?? [])];
  const blocked = existingSolids.some(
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
  const loadBundledCart = () => loader.loadAsync(BASE + "coffee-cart-c2g.glb")
    .catch(() => loader.loadAsync(BASE + "coffee-cart.glb"));
  let started = false, ready = false, disposed = false;
  const releaseColliders: Array<() => void> = [];
  let vendorRoot: T.Object3D | undefined;
  let vendorRig: ReturnType<typeof rigCartVendor> | undefined;
  let delivery: ReturnType<typeof createCartDeliveryVisual> | undefined;
  let qrInspection: ReturnType<typeof createCartQrInspection> | undefined;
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
      ? loader.loadAsync("/assets/saigon/residences/coffee-cart.local.glb").catch(loadBundledCart)
      : loadBundledCart();
    const bundle = await Promise.allSettled([
      cartAsset,
      new T.TextureLoader().loadAsync(BASE + "coffee-cart-qr.png"),
      loader.loadAsync(BASE + "coffee-cart-vendor.glb"),
    ] as const);
    const [cart, sign, vendor] = bundle;
    if (disposed || cart.status !== "fulfilled" || sign.status !== "fulfilled" || vendor.status !== "fulfilled") {
      if (cart.status === "fulfilled") disposeScene(cart.value.scene);
      if (sign.status === "fulfilled") sign.value.dispose();
      if (vendor.status === "fulfilled") disposeScene(vendor.value.scene);
      return;
    }
    cart.value.scene.position.set(CART_SITE.x, CART_SITE.y, CART_SITE.z);
    cart.value.scene.rotation.y = CART_SITE.yaw;
    cart.value.scene.scale.multiplyScalar(CART_SCALE);
    // The extracted model is already normalized to 1.65 m, feet at the origin,
    // with its front aligned to the cart (-Z). It does not contain a skeleton.
    vendorRig = rigCartVendor(vendor.value.scene);
    vendor.value.scene.traverse((object) => { if (object instanceof T.Mesh) object.geometry.dispose(); });
    const person = vendorRig.rig;
    delivery = createCartDeliveryVisual(root, loader, BASE, vendorRig, existingSolids);
    qrInspection = createCartQrInspection(vendorRig, existingSolids);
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
    root.visible = true; // shader preparation traverses visible children only
    world.prepareStreetFixture(root);
    root.visible = false;
    releaseColliders.push(world.addStreetFixtureCollider(CART_BODY), world.addStreetFixtureCollider(VENDOR_BODY));
    ready = true;

    // The canopy on this particular GLB has a flat fascia facing the pavement.
    // Do not hang the plate in midair on the fallback/custom cart if its dimensions differ.
    if (cart.value.scene.getObjectByName("Cube006_coffecart_1_0")) {
      void new T.TextureLoader().loadAsync(BASE + "phin-nho-sign.webp").then((texture) => {
        if (disposed) { texture.dispose(); return; }
        texture.colorSpace = T.SRGBColorSpace;
        texture.anisotropy = Math.min(4, world.renderer.capabilities.getMaxAnisotropy());
        // Rays across the front fascia hit z offsets [-.64, .66]. Keep the art’s
        // aspect ratio and raise it slightly so the scallops stay above the counter opening.
        const brand = new T.Mesh(new T.PlaneGeometry(1.30, .618), new T.MeshStandardMaterial({
          map: texture, alphaTest: .46, roughness: .86,
        }));
        brand.name = "coffee-cart-phin-nho-fascia";
        brand.position.set(CART_SITE.x - .368, CART_SITE.y + 2.103, CART_SITE.z + .01);
        brand.rotation.y = -Math.PI / 2;
        brand.receiveShadow = true;
        // Short steel cladding nails: pointed shafts buried in the board and flat,
        // hammered heads standing about 2 mm proud of the print.
        const finish = new T.MeshStandardMaterial({ vertexColors: true, metalness: .37, roughness: .77 });
        const head = new T.LatheGeometry([
          new T.Vector2(0, -.023), new T.Vector2(.00145, -.020),
          new T.Vector2(.00145, 0), new T.Vector2(.0066, 0),
          new T.Vector2(.0072, .00045), new T.Vector2(.00695, .0015),
          new T.Vector2(.0059, .00185), new T.Vector2(.0026, .00195),
          new T.Vector2(0, .0018),
        ], 16);
        const points = head.getAttribute("position");
        const colors = new Float32Array(points.count * 3);
        const edge = new T.Color(0x55504a);
        const face = new T.Color(0x747779);
        const tint = new T.Color();
        for (let i = 0; i < points.count; i++) {
          const x = points.getX(i), z = points.getZ(i);
          const angle = Math.atan2(z, x);
          const faceWeight = T.MathUtils.smoothstep(points.getY(i), .0005, .00192);
          const irregularity = 1 + .045 * Math.sin(angle * 5) + .016 * Math.cos(angle * 9);
          points.setX(i, x * irregularity);
          points.setZ(i, z * irregularity);
          tint.copy(edge).lerp(face, faceWeight).multiplyScalar(.91 + .09 * Math.cos(angle * 4 + 1.6));
          tint.toArray(colors, i * 3);
        }
        head.computeVertexNormals();
        head.setAttribute("color", new T.BufferAttribute(colors, 3));
        const fasteners = new T.InstancedMesh(head, finish, 2);
        fasteners.name = "coffee-cart-phin-nho-fasteners";
        const placement = new T.Object3D();
        placement.rotation.x = Math.PI / 2;
        // Two clear points on the cream trim of the supplied 640 × 304 artwork.
        for (const [i, u] of [35 / 640, 605 / 640].entries()) {
          placement.position.set((u - .5) * 1.30, (.5 - 165 / 304) * .618, .00015);
          placement.updateMatrix();
          fasteners.setMatrixAt(i, placement.matrix);
        }
        fasteners.instanceMatrix.needsUpdate = true;
        fasteners.receiveShadow = true;
        brand.add(fasteners);
        root.add(brand);
        world.prepareStreetFixture(brand);
      }).catch(() => { /* Optional artwork must not affect the encounter. */ });
    }
  };
  return {
    get ready() { return ready; },
    lookAtReceipt: faceGuest,
    takeOrder(drink: CartDrink, guest: CartPosition) { delivery?.begin(drink, guest); },
    stepDelivery(dt: number, yaw: number) { return delivery?.step(dt, yaw) ?? null; },
    get inspectedQr() { return qrInspection?.ready ?? false; },
    stepQrInspection(active: boolean, dt: number) {
      return delivery?.active ? null : qrInspection?.step(active, dt) ?? null;
    },
    step(playerOutdoor: boolean) {
      const distanceSq = (world.feet.x - CART_SITE.x) ** 2 + (world.feet.z - CART_SITE.z) ** 2;
      if (!started && playerOutdoor && distanceSq < 64 ** 2) { started = true; void load(); }
      root.visible = ready && distanceSq < 72 ** 2;
      if (vendorRoot && root.visible && !delivery?.active && !qrInspection?.active && Math.abs(vendorRoot.rotation.y - vendorHeading) > .001) {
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
      delivery?.dispose();
      vendorRig?.release();
      vendorRoot = undefined;
      root.removeFromParent();
      disposeScene(root);
    },
  };
}
