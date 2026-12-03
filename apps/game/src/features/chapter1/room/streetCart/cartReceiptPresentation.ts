import * as T from "three";
import { CART_PRICE, CART_RECEIPT } from "../../../../game/narrative/streetCartLedger";
import { CART_VENDOR } from "./cartInteraction";

export function mountCartReceipt(parent: T.Group) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 448;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#0b2d27";
  ctx.fillRect(0, 0, 256, 448);
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.font = "bold 24px system-ui";
  ctx.fillText("SCAMMAZE", 128, 55);
  ctx.font = "16px system-ui";
  ctx.fillText("SIMULATION", 128, 83);
  ctx.fillStyle = "#8de5b7";
  ctx.font = "bold 58px system-ui";
  ctx.fillText("✓", 128, 173);
  ctx.fillStyle = "#fff";
  ctx.font = "bold 26px system-ui";
  ctx.fillText(`${new Intl.NumberFormat("vi-VN").format(CART_PRICE)} ₫`, 128, 235);
  ctx.font = "bold 19px system-ui";
  ctx.fillText(CART_RECEIPT.recipient, 128, 283);
  ctx.font = "16px system-ui";
  ctx.fillText(`${CART_RECEIPT.bank} · ${CART_RECEIPT.account}`, 128, 315);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  const device = new T.Group();
  device.name = "chapter-cart-held-receipt";
  const casing = new T.Mesh(new T.BoxGeometry(.085, .163, .013), new T.MeshStandardMaterial({ color: 0x181c20, roughness: .4 }));
  const screen = new T.Mesh(new T.PlaneGeometry(.074, .147), new T.MeshBasicMaterial({ map: texture, toneMapped: false }));
  screen.position.z = .007;
  device.add(casing, screen);
  device.visible = false;
  parent.add(device);
  return {
    step(feet: T.Vector3, yaw: number, dt: number, shown: boolean) {
      if (!shown) { device.visible = false; return null; }
      const forwardX = -Math.sin(yaw), forwardZ = -Math.cos(yaw);
      const x = feet.x + forwardX * .59 + Math.cos(yaw) * .22;
      const y = feet.y + 1.39;
      const z = feet.z + forwardZ * .59 - Math.sin(yaw) * .22;
      if (!device.visible || dt <= 0) device.position.set(x, y, z);
      else {
        const t = 1 - Math.exp(-18 * dt);
        device.position.x += (x - device.position.x) * t;
        device.position.y += (y - device.position.y) * t;
        device.position.z += (z - device.position.z) * t;
      }
      device.lookAt(CART_VENDOR.x, CART_VENDOR.y + 1.48, CART_VENDOR.z);
      device.visible = true;
      return device.position;
    },
    dispose() {
      device.removeFromParent();
      casing.geometry.dispose(); casing.material.dispose();
      screen.geometry.dispose(); screen.material.dispose(); texture.dispose();
    },
  };
}
