import * as T from "three";
import { box, lamp, material, plane } from "../simulation/scene-kit";

export type RetailFront = "+x" | "-x" | "+z" | "-z";
export const TRUNG_NGUYET_GROUND_TOP = 3.82;
export const TRUNG_NGUYET_FASCIA_ASPECT = 1536 / 217;

const yaw: Record<RetailFront, number> = { "+z": 0, "-z": Math.PI, "+x": Math.PI / 2, "-x": -Math.PI / 2 };

export function createTrungNguyetFrontage(art: T.Material) {
  const frame = material("#242625", .60, .32);
  const oak = material("#997249", .72);
  const darkOak = material("#52402e", .72);
  const terrazzo = material("#a49480", .75);
  const plaster = material("#a8967d", .82);
  const bronze = material("#ba9a66", .46, .55);
  const crockery = material("#e5dac4", .59);
  const green = material("#576648", .8);
  const edgeLight = lamp("#ffe0b3", 1.15);
  const glass = new T.MeshStandardMaterial({
    color: "#9ab2a9", roughness: .34, metalness: .12, transparent: true,
    opacity: .18, depthWrite: false,
  });

  const mount = (
    parent: T.Group, x: number, z: number, width: number, depth: number,
    side: RetailFront, masonry: T.Material, bottom = 0,
  ) => {
    const root = new T.Group();
    root.name = "trung-nguyet-recessed-ground-floor";
    const alongZ = side === "+z" || side === "-z";
    const span = alongZ ? width : depth;
    const buildingDepth = alongZ ? depth : width;
    const normal = side[0] === "+" ? 1 : -1;
    root.rotation.y = yaw[side];
    root.position.set(x + (alongZ ? 0 : normal * width / 2), 0, z + (alongZ ? normal * depth / 2 : 0));
    parent.add(root);

    const inside = Math.min(3.15, buildingDepth * .48);
    const storefront = Math.min(span - 1.1, 8.8);
    const sideWidth = (span - storefront) / 2;
    const groundH = TRUNG_NGUYET_GROUND_TOP - bottom;
    // Preserve the envelope behind and beside the bay, but leave the storefront
    // volume open so the window shows geometry, not the original blank box.
    box(root, [0, bottom + groundH / 2, -(buildingDepth + inside) / 2],
      [span, groundH, buildingDepth - inside], masonry);
    for (const s of [-1, 1]) box(root, [s * (storefront + sideWidth) / 2, bottom + groundH / 2, -inside / 2],
      [sideWidth, groundH, inside], masonry);

    const solid = (m: T.Material, x0: number, y: number, z0: number, w: number, h: number, d: number) =>
      box(root, [x0, y, z0], [w, h, d], m, false);
    const floorY = bottom + .14;
    const headerTop = TRUNG_NGUYET_GROUND_TOP - .12;
    const signW = Math.min(storefront - .32, 5.55);
    const headerH = signW / TRUNG_NGUYET_FASCIA_ASPECT + .16;
    const headerBottom = headerTop - headerH;
    const glassZ = -.30;
    solid(terrazzo, 0, floorY - .04, -inside / 2, storefront, .08, inside);
    solid(plaster, 0, headerTop - .04, -inside / 2, storefront, .08, inside);
    solid(plaster, 0, (floorY + headerTop) / 2, -inside + .045, storefront, headerTop - floorY, .09);
    solid(frame, 0, (headerBottom + headerTop) / 2, -.13, storefront, headerH, .26);
    solid(frame, 0, (headerTop + TRUNG_NGUYET_GROUND_TOP) / 2, -.13, storefront, TRUNG_NGUYET_GROUND_TOP - headerTop, .26);
    plane(root, [0, (headerBottom + headerTop) / 2, .007],
      [signW, signW / TRUNG_NGUYET_FASCIA_ASPECT], art);
    solid(edgeLight, 0, headerBottom + .017, -.17, storefront - .30, .026, .038);
    solid(frame, 0, headerBottom - .037, glassZ, storefront, .065, .12);
    solid(frame, 0, floorY + .033, glassZ, storefront, .062, .11);

    const glassH = headerBottom - floorY - .13;
    const glassY = floorY + .065 + glassH / 2;
    const half = storefront / 2;
    const doorHalf = .89;
    const divisions = [-half, -(half + doorHalf) / 2, -doorHalf, 0, doorHalf, (half + doorHalf) / 2, half];
    for (const u of divisions) solid(frame, u, glassY, glassZ, .061, glassH + .06, .12);
    for (let i = 1; i < divisions.length; i++) {
      const l = divisions[i - 1], r = divisions[i];
      plane(root, [(l + r) / 2, glassY, glassZ + .007], [r - l - .058, glassH], glass);
    }
    // Double glass door, threshold and paired brass handles.
    solid(frame, 0, floorY + Math.min(2.13, glassH - .11), glassZ, doorHalf * 2, .063, .10);
    solid(terrazzo, 0, floorY - .008, -.13, doorHalf * 2, .032, .29);
    for (const s of [-1, 1]) {
      solid(bronze, s * .13, floorY + .98, glassZ + .09, .026, .53, .032);
      for (const y of [floorY + .78, floorY + 1.18]) solid(bronze, s * .13, y, glassZ + .056, .027, .026, .067);
    }

    // Café counter and display shelves on one side, a small window seating
    // area on the other. Closed storefront: no new collision or mission entrance.
    const barX = -storefront * .264;
    solid(oak, barX, floorY + .46, -1.36, storefront * .35, .91, .62);
    solid(terrazzo, barX, floorY + .94, -1.36, storefront * .37, .071, .72);
    solid(frame, barX - .20, floorY + 1.09, -1.46, .60, .25, .34);
    solid(bronze, barX - .20, floorY + 1.12, -1.28, .55, .075, .025);
    for (const y of [floorY + 1.34, floorY + 1.85]) {
      solid(darkOak, barX, y, -inside + .18, storefront * .34, .052, .31);
      for (let i = 0; i < 5; i++) solid(i % 2 ? crockery : green,
        barX + (i - 2) * .225, y + .092, -inside + .23, .124, .13, .131);
    }
    for (const u of [storefront * .22, storefront * .38]) {
      solid(oak, u, floorY + .73, -1.31, .67, .06, .57);
      solid(frame, u, floorY + .35, -1.31, .074, .72, .074);
      solid(darkOak, u, floorY + .43, -.83, .33, .06, .36);
      solid(frame, u, floorY + .22, -.83, .15, .43, .17);
    }
    for (const u of [-storefront * .25, 0, storefront * .25]) {
      solid(oak, u, headerBottom - .13, -1.45, .33, .13, .29);
      solid(edgeLight, u, headerBottom - .203, -1.45, .29, .025, .24);
    }
    return root;
  };
  return { mount, edgeLight };
}
