// The Route 06 market block. Mission props and the transit handles keep their existing coordinates.
import * as T from "three";
import { CURB_HEIGHT, rect, type Solid } from "../simulation/boarding";
import { box, contact, contactMaterial, material, plane, random, rod } from "../simulation/scene-kit";
import { buildRealisticPottedPlants, type SaigonBotanicalBatch } from "./foliageAndProps";
import { hasProp, propSize, queueWorldProp } from "../../../khupho/world/streetFurniture";
import type { PooledLightSpec } from "./boardingHouse";
import type { WorldStreamer } from "./WorldStreamer";
import { BINH_TAY_STALLS, buildBinhTayHall } from "./binhTayMarket";
import { BINH_TAY_UMBRELLAS, BINH_TAY_UMBRELLA_FOOTPRINT } from "./binhTayUmbrellaPlan";
import { marketFixtureSolid, planBinhTayInterior } from "./binhTayInteriorFixtures";

export const CHO_LON_Z = -128;
export const CHO_LON_X = -20.6;
export const ROAD_MIN = -12.56;
export const ROAD_MAX = -0.24;
export const FAR_FRONT_X = 3.4;
const FRONT_X = CHO_LON_X;
const FAR_MIN = ROAD_MAX;
const BAY = 3.05;
const frameMat = () => material(0x8d9298, 0.44, 0.62);
const plasticRed = () => material(0xa4322a, 0.62, 0.04);

export interface ChoLonHandles {
  root: T.Group;
  solids: Solid[];
  lightSpecs: PooledLightSpec[];
  /** Customer's side of Cô Ba's counter, aimed toward her; a story checkpoint. */
  cobaStall: { x: number; z: number; yaw: number };
  receiptNail: { x: number; y: number; z: number };
  busStops: { x: number; z: number; yaw: number }[];
}

export function buildChoLon(
  root: T.Group,
  streamer: WorldStreamer,
  solids: Solid[],
  lightSpecs: PooledLightSpec[],
  seed = 5173,
  botanicals?: { batch: SaigonBotanicalBatch; potWind: { time: { value: number }; amp: { value: number } } },
): ChoLonHandles {
  const chunk = new T.Group();
  chunk.name = "ChoLonMarket";
  root.add(chunk);
  const lightSpecsLocal: PooledLightSpec[] = [];
  const rand = random(seed);
  const hall = buildBinhTayHall(chunk, solids);
  // Uses the engine's fixed-size outdoor light pool; no new persistent Three point lights.
  for (const z of [-147.2, -138.6, -124.4, -115.0]) {
    lightSpecsLocal.push({ x: -24.68, y: 3.49, z, color: 0xffe6bc, intensity: 18, distance: 10.5, decay: 2 });
  }
  lightSpecsLocal.push({ x: -18.94, y: 3.65, z: -136.0, color: 0xffcf94, intensity: 12, distance: 8.0, decay: 2 });
  const stalls = new T.Group();
  stalls.name = "BinhTay-stalls";
  stalls.visible = false;
  root.add(stalls);
  // Render nothing in this branch when far away. Collision is available before assets download;
  // the player can never spawn through a table simply because an asynchronous GLB isn't ready.
  const chairRed = plasticRed();
  const chairBlue = material(0x2c4c72, 0.62, 0.04);
  const chairLeg = material(0x455153, 0.61, 0.39);
  for (const [i, slot] of BINH_TAY_STALLS.entries()) {
    solids.push(rect(slot.x, slot.z, slot.depth, slot.width));
    const facing = Math.sign(slot.yaw);
    // Tuck the clerk's seat centrally behind the counter, between the stock crates.
    const seatX = slot.x - facing * 0.94, seatZ = slot.z + (i % 2 ? 0.20 : -0.20);
    if (hasProp("stool-low")) {
      queueWorldProp("stool-low", seatX, CURB_HEIGHT, seatZ, i * Math.PI / 2, 1);
    } else {
      const stool = new T.Mesh(new T.CylinderGeometry(0.128, 0.145, 0.05, 9), i % 2 ? chairBlue : chairRed);
      stool.position.set(seatX, CURB_HEIGHT + 0.29, seatZ);
      stalls.add(stool);
      for (const dx of [-0.09, 0.09]) for (const dz of [-0.085, 0.085]) {
        box(stalls, [seatX + dx, CURB_HEIGHT + 0.128, seatZ + dz], [0.025, 0.255, 0.025], chairLeg, false);
      }
    }
    solids.push(rect(seatX, seatZ, 0.3, 0.31));
  }
  for (const fixture of planBinhTayInterior(BINH_TAY_STALLS).fixtures) {
    const solid = marketFixtureSolid(fixture);
    if (solid) solids.push(solid);
  }
  if (botanicals) {
    buildRealisticPottedPlants(stalls, [-33.12, -28.55].flatMap((x) => [-127.61, -137.17].map((z) => ({
      pos: [x, CURB_HEIGHT + 0.40, z] as [number, number, number], scale: 1.12, hasFlowers: x > -30,
    }))), botanicals.potWind);
  }
  // The small model bases occupy the court's ends, away from gates and main circulation.
  // Register before OpenWorldEngine snapshots the static solids.
  for (const { x, z } of BINH_TAY_UMBRELLAS) {
    solids.push(rect(x, z, BINH_TAY_UMBRELLA_FOOTPRINT, BINH_TAY_UMBRELLA_FOOTPRINT));
  }
  streamer.register({
    id: "binh-tay-stall-detail", name: "Sạp hàng Bình Tây", district: "Quận 6",
    cx: -28.7, cz: -129.8, nearDist: 64, lodDist: 0, near: stalls,
    hydrate: async (signal) => {
      if(signal.aborted)return;
      hall.signStalls(stalls);
      await Promise.allSettled([
        hall.applyFinishes(signal),
        import("./binhTayUmbrellas").then(({ mountBinhTayUmbrellas }) => mountBinhTayUmbrellas(stalls,signal)),
        import("./binhTayStallModels").then(({ mountBinhTayStallModels }) => mountBinhTayStallModels(stalls,signal)),
      ]);
    },
  });

  // A3 kiosk remains on the frontage; old save locations and Cô Ba interactions stay put.
  const cobaZ = -130;
  const cobaX = FRONT_X - 1.55;
  // Half-lowered shutter: she is open, but tidying. The gap is at chest height, not at the floor.
  box(chunk, [FRONT_X - 0.32, 2.06, cobaZ], [0.09, 0.6, BAY - 0.1], material(0x878b8f, 0.54, 0.64));
  const caseFrame = material(0x64696d, 0.42, 0.7);
  const caseGlass = new T.MeshStandardMaterial({
    color: 0xbcd6dd,
    roughness: 0.06,
    metalness: 0.1,
    transparent: true,
    opacity: 0.3,
  });
  box(chunk, [cobaX, 0.9, cobaZ], [1.35, 0.06, 1.9], caseFrame);
  box(chunk, [cobaX, 1.16, cobaZ], [1.28, 0.46, 1.84], caseGlass, false);
  for (const sx of [-0.62, 0.62]) {
    for (const sz of [-0.9, 0.9]) {
      box(chunk, [cobaX + sx, 0.45, cobaZ + sz], [0.05, 0.9, 0.05], caseFrame, false);
    }
  }
  // THE RECEIPT STRING (D2): bills on a nail at eye height, beside the shutter. This is the one prop
  // the dialogue points at, so it sits where someone standing at the counter must look at it.
  const nailX = FRONT_X - 0.62;
  const nailZ = cobaZ + 1.28;
  rod(chunk, [nailX - 0.04, 1.64, nailZ], [nailX + 0.05, 1.64, nailZ], 0.011, caseFrame, 0.011, 5);
  // The string of bills — the only prop the mission's dialogue actually points at (A3).
  //
  // The first version hung eleven slips 0.10-0.16 m tall at 0.026 m intervals, so they occupied the
  // same 0.29 m of height as one slip and rendered as a single white smear. A spike of receipts is
  // not a stack; it is a rosette. Each slip is impaled at one point and hangs outward under its own
  // weight, so the fan is what tells the eye "eleven bills", and the fan is also why a shopkeeper can
  // read any one of them without taking the others off.
  //
  // Golden-angle spacing puts the bills around the nail without clumping, which is what actually
  // happens when they are threaded on in a hurry over a morning.
  const paperA = material(0xe8e1d2, 0.95, 0.01);
  const paperB = material(0xd8cfbc, 0.95, 0.01);
  const GOLDEN = 2.3999632297286535;
  for (let b = 0; b < 11; b++) {
    const angle = b * GOLDEN;
    const hang = 0.13 + rand() * 0.09;
    const reach = 0.012 + b * 0.0042; // later bills splay further out
    const slip = box(
      chunk,
      [
        nailX + 0.02 + Math.cos(angle) * reach,
        // Top of every slip is at the nail; the body drops from there.
        1.6 - hang / 2 - b * 0.0016,
        nailZ + Math.sin(angle) * reach,
      ],
      [0.006, hang, 0.062 + rand() * 0.026],
      b % 3 === 0 ? paperB : paperA,
      false,
    );
    // Every slip pivots about the nail, so the whole fan is one readable object from any side.
    slip.rotation.y = angle;
    slip.rotation.x = (rand() - 0.5) * 0.18;
    slip.rotation.z = (rand() - 0.5) * 0.22;
  }
  // Her stool behind the counter, and the crate she keeps under it.
  const herStool = new T.Mesh(new T.CylinderGeometry(0.2, 0.18, 0.05, 12), plasticRed());
  herStool.position.set(cobaX - 0.55, CURB_HEIGHT + 0.42, cobaZ - 0.55);
  chunk.add(herStool);
  box(chunk, [cobaX - 0.7, 0.19, cobaZ + 0.52], [0.42, 0.38, 0.58], material(0x6a573f, 0.94, 0.02), false);
  contact(chunk, cobaX, 0.014, cobaZ, 1.75, 2.2, contactMaterial(0.5));


  solids.push(rect(cobaX, cobaZ, 1.49, 2.03));
  const boothBack = material(0xa7855a, 0.82);
  box(chunk, [cobaX - 1.45, 1.24, cobaZ], [0.13, 2.44, 2.9], boothBack);
  solids.push(rect(cobaX - 1.45, cobaZ, 0.13, 2.9));

  // Legacy stops and ATM, intentionally outside the reconstruction.
  const shelterRoof = material(0x4a5157, 0.5, 0.62);
  const shelterPost = material(0x3d4247, 0.46, 0.68);
  const plateMat = material(0xeee8d6, 0.82, 0.02);
  const buildShelter = (x: number, z: number, yaw: number) => {
    const g = new T.Group();
    g.position.set(x, CURB_HEIGHT, z);
    g.rotation.y = yaw;
    chunk.add(g);
    const r = box(g, [0, 2.44, 0], [1.52, 0.09, 3.44], shelterRoof, true);
    r.rotation.z = 0.045;
    box(g, [0.72, 2.36, 0], [0.05, 0.13, 3.44], shelterPost, false);
    box(g, [-0.72, 2.36, 0], [0.05, 0.13, 3.44], shelterPost, false);
    for (const px of [-0.66, 0.66]) {
      for (const pz of [-1.62, 1.62]) {
        box(g, [px, 1.2, pz], [0.08, 2.4, 0.08], shelterPost, true);
      }
    }
    box(g, [-0.42, 0.44, 0], [0.34, 0.06, 2.5], material(0x948975, 0.88, 0.02), false);
    for (const pz of [-1.05, 0, 1.05]) {
      box(g, [-0.42, 0.22, pz], [0.3, 0.44, 0.06], shelterPost, false);
    }
    box(g, [0.72, 1.72, -1.66], [0.05, 0.46, 0.72], plateMat, false);
    // Local +z becomes world -x after the quarter-turn yaw, i.e. toward the road. At +1.74 the bin
    // landed at x = -0.26 — on the asphalt. It sits on the terrace side instead.
    const bin = new T.Mesh(new T.CylinderGeometry(0.21, 0.18, 0.62, 10), material(0x2f5a3a, 0.82, 0.06));
    bin.position.set(0.5, 0.31, -1.52);
    g.add(bin);
    lightSpecsLocal.push({ x, y: 2.3, z, color: 0xf2ead6, intensity: 2.6, distance: 6.2, decay: 2 });
    solids.push(rect(x, z, 1.5, 3.5));
  };
  // WHERE THE DOORS ACTUALLY ARE, read from the boarding code rather than guessed twice.
  //
  // `boarding.ts:66` accepts a passenger only at `local.x > 0.82 && local.x < 1.42` — the bus doors
  // are on its +X side. Bus 06 drives at `ROUTE.curbX = -1.54`, so the doorway lands at x ≈ -0.7,
  // opening onto the FAR pavement, not the market side. The shelter goes there, at that kerb, and
  // the market stays across the road: you get off, you cross, you walk under the fabric.
  // ON THE REAL EAST PAVEMENT, between the kerb at x = ROAD_MAX and the terrace frontage at 3.4,
  // where the bus doors open (+X side of the bus, `boarding.ts:66`).
  //
  // The pavement is 3.64 m wide and the shelter's roof is 1.52 x 3.44; yawed a quarter turn, the
  // 3.44 half-extent runs along the pavement and the 1.52 across it, so the half-width that matters
  // is 0.76 plus the 0.045 tilt. Centred at ROAD_MAX + 1.72 the roof spans -0.24..3.2: the kerb line
  // exactly, and never a millimetre of asphalt. Audits at +1.05 and +1.55 both caught overhang.
  buildShelter(ROAD_MAX + 1.72, CHO_LON_Z + 1.5, -Math.PI / 2);
  // Lý Thái Tổ, where the player boards: on the far pavement at the origin end, at the kerb, facing
  // the road. It was at x = 3.1, which is in the middle of the carriageway this round added — the
  // kind of placement error that is invisible until a road exists to be standing in.
  buildShelter(FAR_MIN + 1.72, 9.4, -Math.PI / 2);

  // ---------------------------------------------------------------------------
  // THE ATM (D3) — the rider offers to stop at one, so one has to exist.
  // ---------------------------------------------------------------------------
  const atmX = ROAD_MAX + 1.1;
  const atmZ = -121.5;
  box(chunk, [atmX, 1.05, atmZ], [0.72, 2.1, 1.15], material(0x37424c, 0.42, 0.58));
  const atmScreen = new T.MeshStandardMaterial({
    color: 0x0d1a24,
    emissive: new T.Color(0x7fd4ff),
    emissiveIntensity: 0.5,
    roughness: 0.24,
  });
  plane(chunk, [atmX - 0.37, 1.42, atmZ], [0.86, 0.6], atmScreen, -Math.PI / 2);
  const atmFascia = new T.MeshStandardMaterial({
    color: 0x123a5e,
    emissive: new T.Color(0x4aa8ff),
    emissiveIntensity: 0.7,
    roughness: 0.5,
  });
  plane(chunk, [atmX - 0.375, 1.96, atmZ], [1.06, 0.26], atmFascia, -Math.PI / 2);
  box(chunk, [atmX - 0.28, 2.28, atmZ], [0.9, 0.06, 1.5], shelterRoof, false);
  solids.push(rect(atmX, atmZ, 0.9, 1.3));


  // Park beside the portal rather than occupying its centreline.
  const parkedX = FRONT_X + 0.92;
  const parkedZ = -139.48;
  if (hasProp("bike-pcx")) {
    queueWorldProp("bike-pcx", parkedX, 0, parkedZ, 0.38, 1);
    const bz = propSize("bike-pcx")!;
    solids.push(rect(parkedX, parkedZ, Math.max(0.5, bz.x), Math.max(1.2, bz.z)));
  } else {
    const scooter = new T.Group();
    // On the market's own approach strip, not inside the street's west shop row: FRONT_X + 4.7 put
    // the parked scooter at x = -15.9, which is 2.1 m inside a stranger's front room.
    scooter.position.set(parkedX, 0, parkedZ);
    scooter.rotation.y = 0.38;
    chunk.add(scooter);
    box(scooter, [0, 0.58, 0], [0.36, 0.3, 1.24], material(0x1f2a33, 0.4, 0.45));
    box(scooter, [0, 0.86, 0.34], [0.3, 0.18, 0.5], material(0x1a222a, 0.5, 0.4), false);
    rod(scooter, [0, 0.78, 0.62], [0, 1.06, 0.5], 0.03, frameMat(), 0.03, 6);
    for (const wz of [-0.56, 0.6]) {
      const w = new T.Mesh(new T.CylinderGeometry(0.26, 0.26, 0.1, 12), material(0x181a1b, 0.92, 0.02));
      w.rotation.z = Math.PI / 2;
      w.position.set(0, 0.26, wz);
      scooter.add(w);
    }
    solids.push(rect(parkedX, parkedZ, 1.0, 1.5));
  }


  streamer.register({
    id: "cho-lon-market", name: "Chợ Bình Tây", district: "Quận 6",
    cx: FRONT_X - 7.4, cz: CHO_LON_Z, near: chunk, nearDist: 155, lodDist: 210,
  });
  lightSpecs.push(...lightSpecsLocal);
  return {
    root: chunk, solids, lightSpecs: lightSpecsLocal,
    cobaStall: { x: FRONT_X + 1.15, z: cobaZ, yaw: -Math.PI / 2 },
    receiptNail: { x: nailX, y: 1.6, z: nailZ },
    busStops: [
      { x: ROAD_MAX + 1.72, z: CHO_LON_Z + 1.5, yaw: -Math.PI / 2 },
      { x: FAR_MIN + 1.72, z: 9.4, yaw: -Math.PI / 2 },
    ],
  };
}
