import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { hoardingMaterial, hoardingPanelMesh } from "./cityExtraLots";
import type { City, CityRect } from "./cityGen";
import type { CitySurface } from "./citySurface";
import { rectHitsRealWorld } from "./realWorldFootprint";

export const SHOWROOM_LOT = { x0: 131.2, x1: 149.85, z0: -65.35, z1: -46.92 } as const;
const FLOOR_Y = .147;
const assetUrl = (name: string) => `${import.meta.env.BASE_URL}assets/${name}`;

const VEHICLES = {
  "vf3-red": { file: "vf3-display.glb", width: 1.72, length: 3.19 },
  "vf3-white": { file: "vf3-white-display.glb", width: 1.72, length: 3.19 },
  "vf5": { file: "vf5-display.glb", width: 1.73, length: 3.97 },
} as const;
type Vehicle = keyof typeof VEHICLES;

export const SHOWROOM_ROWS = [
  { model: "vf3-red", z: -62.45, xs: [134.5, 140.5, 146.5] },
  { model: "vf3-white", z: -58.64, xs: [135.85, 141.85, 147.65] },
  { model: "vf5", z: -54.27, xs: [134.5, 140.5, 146.5] },
  { model: "vf5", z: -49.59, xs: [135.85, 141.85, 147.65] },
] as const satisfies readonly { model: Vehicle; z: number; xs: readonly number[] }[];
const YAW = Math.PI - .14; // All noses face the road, angled just enough to show each flank.

export const SHOWROOM_SCREENS = [
  { x: SHOWROOM_LOT.x0 + .14, z: SHOWROOM_LOT.z0 + .50, yaw: -Math.PI / 2, length: 17.79 },
  { x: SHOWROOM_LOT.x1 - .14, z: SHOWROOM_LOT.z0 + .50, yaw: -Math.PI / 2, length: 17.79 },
  { x: SHOWROOM_LOT.x0 + .14, z: SHOWROOM_LOT.z1 - .14, yaw: 0, length: SHOWROOM_LOT.x1 - SHOWROOM_LOT.x0 - .28 },
] as const;

export function showroomCarFootprint(model: Vehicle, x: number, z: number): CityRect {
  const { width, length } = VEHICLES[model];
  const halfX = (width * Math.abs(Math.cos(YAW)) + length * Math.abs(Math.sin(YAW))) / 2;
  const halfZ = (length * Math.abs(Math.cos(YAW)) + width * Math.abs(Math.sin(YAW))) / 2;
  return { x0: x - halfX, x1: x + halfX, z0: z - halfZ, z1: z + halfZ };
}

export function showroomLotClear(city: City, surface: CitySurface, protectedSolids: readonly CityRect[]) {
  const a = SHOWROOM_LOT;
  const overlaps = (b: CityRect) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
  // The frontage touches the authored expansion handoff; use actual solids rather than the
  // broad procedural-building setback, which would incorrectly reject this verified empty lot.
  if (rectHitsRealWorld(a, 0) || overlaps(city.core) || city.buildings.some(overlaps) ||
    city.water.some(overlaps) || protectedSolids.some(overlaps) || surface.intersectsReservation(a)) return false;
  const land = surface.clipGroundOverlay(a).reduce((area, polygon) => area + Math.abs(
    polygon.reduce((sum, [x, z], i) => {
      const [nx, nz] = polygon[(i + 1) % polygon.length];
      return sum + x * nz - z * nx;
    }, 0)) / 2, 0);
  return land >= (a.x1 - a.x0) * (a.z1 - a.z0) - .01;
}

function labelTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024; canvas.height = 148;
  const p = canvas.getContext("2d")!;
  p.fillStyle = "#183237"; p.fillRect(0, 0, 1024, 148);
  p.fillStyle = "#98a986"; p.fillRect(0, 139, 1024, 9);
  p.fillStyle = "#eef1ed"; p.textAlign = "center";
  p.font = "700 57px Arial, sans-serif"; p.fillText("KHU TRƯNG BÀY XE ĐIỆN", 512, 76, 925);
  p.font = "500 25px Arial, sans-serif"; p.fillStyle = "#cbd8ce";
  p.fillText("V F  3     /     V F  5", 512, 119);
  const map = new T.CanvasTexture(canvas); map.colorSpace = T.SRGBColorSpace;
  return map;
}

function contactTexture() {
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = 64;
  const p = canvas.getContext("2d")!;
  const g = p.createRadialGradient(32, 32, 7, 32, 32, 32);
  g.addColorStop(0, "rgba(20,24,25,.66)"); g.addColorStop(.58, "rgba(20,24,25,.38)");
  g.addColorStop(1, "rgba(20,24,25,0)");
  p.fillStyle = g; p.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(canvas);
}

function flat(parent: T.Object3D, material: T.Material, x: number, z: number, w: number, l: number, y: number) {
  const plane = new T.Mesh(new T.PlaneGeometry(w, l), material);
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(x, y, z);
  parent.add(plane);
  return plane;
}

function disposeShowroom(root: T.Object3D) {
  const geometries = new Set<T.BufferGeometry>(), materials = new Set<T.Material>(), textures = new Set<T.Texture>();
  root.traverse(o => {
    if (!(o instanceof T.Mesh)) return;
    geometries.add(o.geometry);
    for (const material of Array.isArray(o.material) ? o.material : [o.material]) {
      materials.add(material);
      for (const value of Object.values(material)) if (value instanceof T.Texture) textures.add(value);
    }
  });
  for (const texture of textures) texture.dispose();
  for (const material of materials) material.dispose();
  for (const geometry of geometries) geometry.dispose();
}

export function mountCityShowroom(parent: T.Object3D, city: City, surface: CitySurface, software: boolean,
  protectedSolids: readonly CityRect[], register: (solid: CityRect) => void) {
  if (!showroomLotClear(city, surface, protectedSolids)) return null;
  const { x0, x1, z0, z1 } = SHOWROOM_LOT, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const group = new T.Group(); group.name = "saigon-d32-ev-showroom"; parent.add(group);

  const concrete = new T.TextureLoader().load(assetUrl("testbus/ow/images/drive-look/slab-map.webp"));
  concrete.colorSpace = T.SRGBColorSpace; concrete.wrapS = concrete.wrapT = T.RepeatWrapping;
  concrete.repeat.set((x1 - x0) / 2.9, (z1 - z0) / 2.9); concrete.anisotropy = software ? 2 : 8;
  const slab = new T.MeshStandardMaterial({ map: concrete, color: "#b4ada2", roughness: .94 });
  flat(group, slab, cx, cz, x1 - x0, z1 - z0, FLOOR_Y).receiveShadow = !software;

  const panel = hoardingMaterial(software);
  panel.color.set("#a4b4af");
  const frame = new T.MeshStandardMaterial({ color: "#7c8985", roughness: .72, metalness: .20 });
  const fenceHeight = 2.35;
  const uprightGeo = new T.BoxGeometry(.07, fenceHeight + .05, .08);
  for (const run of SHOWROOM_SCREENS) {
    const fence = new T.Mesh(hoardingPanelMesh(run.length, fenceHeight), panel);
    fence.name = "showroom-corrugated-screen";
    fence.position.set(run.x, FLOOR_Y, run.z); fence.rotation.y = run.yaw;
    // Do not cast the whole side fence across the display cars at low sun angles.
    fence.receiveShadow = !software;
    group.add(fence);
    const dx = Math.cos(run.yaw), dz = -Math.sin(run.yaw);
    const cap = new T.Mesh(new T.BoxGeometry(run.length, .051, .07), frame);
    cap.position.set(run.x + dx * run.length / 2, FLOOR_Y + fenceHeight, run.z + dz * run.length / 2);
    cap.rotation.y = run.yaw; group.add(cap);
    const posts = Math.ceil(run.length / 2.8);
    for (let i = 0; i <= posts; i++) {
      const post = new T.Mesh(uprightGeo, frame), d = run.length * i / posts;
      post.position.set(run.x + dx * d, FLOOR_Y + fenceHeight / 2, run.z + dz * d);
      group.add(post);
    }
    register({ x0: run.x - .065, x1: run.x + dx * run.length + .065,
      z0: run.z - .065, z1: run.z + dz * run.length + .065 });
  }
  const sign = new T.Mesh(new T.PlaneGeometry(6.4, .925),
    new T.MeshStandardMaterial({ map: labelTexture(), roughness: .72 }));
  sign.rotation.y = Math.PI;
  sign.position.set(cx, FLOOR_Y + 1.81, z1 - .18); group.add(sign);

  const line = new T.MeshStandardMaterial({ color: "#e2dac7", roughness: .96, transparent: true, opacity: .72 });
  for (const row of SHOWROOM_ROWS) for (const x of row.xs) {
    const length = VEHICLES[row.model].length;
    for (const side of [-1, 1]) {
      flat(group, line, x + side * 1.32, row.z, .055, length + .16, FLOOR_Y + .003);
    }
  }

  const display = new T.Group(); display.name = "showroom-display-vehicles"; group.add(display);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let disposed = false, started = false;
  const mounted: { row: number; cars: T.Group }[] = [];
  let shadow: T.MeshBasicMaterial | undefined;
  const loadModel = async (model: Vehicle) => {
    const source = (await loader.loadAsync(assetUrl(`saigon/showroom/${VEHICLES[model].file}`))).scene;
    if (disposed) { disposeShowroom(source); return; }
    if (model === "vf3-white") source.rotation.set(-Math.PI / 2, Math.PI / 2, 0, "YXZ");
    const bounds = new T.Box3().setFromObject(source, true), middle = bounds.getCenter(new T.Vector3());
    const size = bounds.getSize(new T.Vector3());
    const scale = VEHICLES[model].length / size.z;
    const widthScale = (VEHICLES[model].width + .18) / size.x;
    const normalized = new T.Group();
    normalized.add(source);
    normalized.position.set(-middle.x * widthScale, -bounds.min.y * scale, -middle.z * scale);
    // Width includes the folded-out mirrors, while collider width follows the body.
    normalized.scale.set(widthScale, scale, scale);
    source.traverse(o => {
      if (!(o instanceof T.Mesh) || model === "vf3-white") return;
      // Photogrammetry textures already contain highlights; tame exaggerated baked specular.
      const mat = o.material;
      if (mat instanceof T.MeshStandardMaterial) {
        mat.normalScale.multiplyScalar(.38);
        mat.roughness = .88;
        mat.metalness = .37;
        if (mat instanceof T.MeshPhysicalMaterial) {
          mat.specularIntensity = .55;
          mat.specularColor.setRGB(1, 1, 1);
        }
      }
    });
    for (const [index, row] of SHOWROOM_ROWS.entries()) {
      if (row.model !== model) continue;
      const cars = new T.Group();
      cars.name = `showroom-row-${index + 1}-${model}`;
      for (const x of row.xs) {
        const car = new T.Group(); car.name = "showroom-parked-car";
        car.add(normalized.clone(true));
        car.position.set(x, FLOOR_Y + .012, row.z);
        car.rotation.y = YAW; cars.add(car);
        const { width, length } = VEHICLES[model];
        shadow ??= new T.MeshBasicMaterial({ map: contactTexture(), depthWrite: false, transparent: true });
        flat(group, shadow, x, row.z, width * 1.40, length * 1.16, FLOOR_Y + .007).rotateZ(YAW);
        register(showroomCarFootprint(model, x, row.z));
      }
      mounted.push({ row: index, cars });
    }
    // Stable front-to-back order, independent of the three files' arrival order.
    display.clear();
    for (const { cars } of mounted.sort((a, b) => a.row - b.row)) display.add(cars);
  };
  return {
    update(x: number, z: number) {
      const distance = Math.hypot(x - cx, z - cz);
      if (!started && distance < 115) {
        started = true;
        for (const model of Object.keys(VEHICLES) as Vehicle[]) {
          void loadModel(model).catch(err => { if (!disposed) console.warn(`[saigon] showroom ${model} unavailable`, err); });
        }
      }
      display.visible = distance < 125;
    },
    dispose() {
      disposed = true;
      group.removeFromParent();
      disposeShowroom(group);
    },
  };
}
