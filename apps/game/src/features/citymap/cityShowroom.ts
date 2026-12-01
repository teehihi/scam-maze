import { SHOWROOM_LOT } from "./cityAuthoredSiteBounds";
export { SHOWROOM_LOT } from "./cityAuthoredSiteBounds";
import type { StageCityAsset } from "./cityAssetReveal";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { hoardingMaterial, hoardingPanelMesh } from "./cityExtraLots";
import type { City, CityRect } from "./cityGen";
import type { CitySurface } from "./citySurface";
import { rectHitsRealWorld } from "./realWorldFootprint";

const FLOOR_Y = .147;
const assetUrl = (name: string) => `${import.meta.env.BASE_URL}assets/${name}`;

// World units are meters. Use the full displayed bounds for both art and collision.
const VF3_SIZE = { length: 3.190, width: 1.679, height: 1.622 } as const;
const VF5_SIZE = { length: 3.965, width: 1.720, height: 1.580 } as const;
export const VEHICLES = {
  "vf3-red": { file: "vf3-display.glb", ...VF3_SIZE },
  "vf3-white": { file: "vf3-white-display.glb", ...VF3_SIZE },
  "vf5": { file: "vf5-display.glb", ...VF5_SIZE },
} as const;
type Vehicle = keyof typeof VEHICLES;

const CARS_PER_ROW = 7;
const SIDE_GAP_M = .45;
const centeredColumns = (model: Vehicle) => Array.from({ length: CARS_PER_ROW }, (_, i) =>
  (SHOWROOM_LOT.x0 + SHOWROOM_LOT.x1) / 2 + (i - (CARS_PER_ROW - 1) / 2) * (VEHICLES[model].width + SIDE_GAP_M));
export const SHOWROOM_ROWS = [
  { model: "vf3-red", z: -62.45, xs: centeredColumns("vf3-red") },
  { model: "vf3-white", z: -58.64, xs: centeredColumns("vf3-white") },
  { model: "vf5", z: -54.27, xs: centeredColumns("vf5") },
  { model: "vf5", z: -49.59, xs: centeredColumns("vf5") },
] as const;
export const SHOWROOM_YAW = Math.PI; // Normalized noses point along +Z; the street is at -Z.

export const SHOWROOM_SCREENS = [
  { x: SHOWROOM_LOT.x0 + .14, z: SHOWROOM_LOT.z0 + .50, yaw: -Math.PI / 2, length: 17.79 },
  { x: SHOWROOM_LOT.x1 - .14, z: SHOWROOM_LOT.z0 + .50, yaw: -Math.PI / 2, length: 17.79 },
  { x: SHOWROOM_LOT.x0 + .14, z: SHOWROOM_LOT.z1 - .14, yaw: 0, length: SHOWROOM_LOT.x1 - SHOWROOM_LOT.x0 - .28 },
] as const;

export function showroomCarFootprint(model: Vehicle, x: number, z: number): CityRect {
  const { width, length } = VEHICLES[model];
  return { x0: x - width / 2, x1: x + width / 2, z0: z - length / 2, z1: z + length / 2 };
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
    if (o instanceof T.InstancedMesh) o.dispose();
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
  protectedSolids: readonly CityRect[], register: (solid: CityRect) => void, stage?: StageCityAsset) {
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
  for (const row of SHOWROOM_ROWS) {
    const { width, length } = VEHICLES[row.model], pitch = width + SIDE_GAP_M;
    // Adjacent spaces share a line rather than drawing overlapping bay markings.
    for (let j = 0; j <= row.xs.length; j++) {
      flat(group, line, row.xs[0] + (j - .5) * pitch, row.z, .035, length + .14, FLOOR_Y + .003);
    }
  }

  const display = new T.Group(); display.name = "showroom-display-vehicles"; group.add(display);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let disposed = false, started = false, currentDistance = Infinity;
  const mounted: { row: number; cars: T.Group }[] = [];

  const loadModel = async (model: Vehicle) => {
    const source = (await loader.loadAsync(assetUrl(`saigon/showroom/${VEHICLES[model].file}`))).scene;
    if (disposed) { disposeShowroom(source); return; }
    // The menu VF3 was authored on its side with its hood toward -Z after conversion.
    if (model === "vf3-white") source.rotation.set(-Math.PI / 2, -Math.PI / 2, 0, "YXZ");
    const bounds = new T.Box3().setFromObject(source, true), middle = bounds.getCenter(new T.Vector3());
    const size = bounds.getSize(new T.Vector3());
    const { width, height, length } = VEHICLES[model];
    const normalization = new T.Matrix4().makeScale(width / size.x, height / size.y, length / size.z)
      .multiply(new T.Matrix4().makeTranslation(-middle.x, -bounds.min.y, -middle.z));
    const parts: { geometry: T.BufferGeometry; material: T.Material | T.Material[] }[] = [];
    const sourceGeometry = new Set<T.BufferGeometry>();
    source.updateMatrixWorld(true);
    source.traverse(o => {
      if (!(o instanceof T.Mesh)) return;
      // Bake each normalized part once so all display copies share geometry and textures.
      const geometry = o.geometry.clone();
      // GLB positions and normals may be quantized. Their decoded floats can exceed
      // the packed attributes' range once the model transform is applied.
      for (const name of ["position", "normal", "tangent"]) {
        const attr = geometry.getAttribute(name);
        if (!attr || attr.array instanceof Float32Array) continue;
        const floats = new T.Float32BufferAttribute(new Float32Array(attr.count * attr.itemSize), attr.itemSize);
        for (let i = 0; i < attr.count; i++) {
          if (attr.itemSize === 4) floats.setXYZW(i, attr.getX(i), attr.getY(i), attr.getZ(i), attr.getW(i));
          else floats.setXYZ(i, attr.getX(i), attr.getY(i), attr.getZ(i));
        }
        geometry.setAttribute(name, floats);
      }
      geometry.applyMatrix4(normalization.clone().multiply(o.matrixWorld));
      parts.push({ geometry, material: o.material });
      sourceGeometry.add(o.geometry);
      if (model === "vf3-white") return;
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
    for (const geometry of sourceGeometry) geometry.dispose();

    const staging = new T.Group();
    const rows: typeof mounted = [];
    const solids: CityRect[] = [];
    const shadow = new T.MeshBasicMaterial({ map: contactTexture(), depthWrite: false, transparent: true });
    for (const [index, row] of SHOWROOM_ROWS.entries()) {
      if (row.model !== model) continue;
      const cars = new T.Group();
      cars.name = `showroom-row-${index + 1}-${model}`;
      const transforms = row.xs.map(x => new T.Matrix4().makeRotationY(SHOWROOM_YAW)
        .setPosition(x, FLOOR_Y + .012, row.z));
      for (const { geometry, material } of parts) {
        const batch = new T.InstancedMesh(geometry, material, transforms.length);
        transforms.forEach((transform, i) => batch.setMatrixAt(i, transform));
        batch.computeBoundingSphere();
        cars.add(batch);
      }
      const contacts = new T.InstancedMesh(new T.PlaneGeometry(width * 1.30, length * 1.16)
        .rotateX(-Math.PI / 2), shadow, transforms.length);
      row.xs.forEach((x, i) => {
        contacts.setMatrixAt(i, new T.Matrix4().makeTranslation(x, FLOOR_Y + .007, row.z));
        solids.push(showroomCarFootprint(model, x, row.z));
      });
      contacts.computeBoundingSphere();
      cars.add(contacts);
      staging.add(cars);
      rows.push({ row: index, cars });
    }
    const discard = () => disposeShowroom(staging);
    const publish = () => {
      if (disposed) { discard(); return; }
      solids.forEach(register);
      mounted.push(...rows);
      // Stable front-to-back order, independent of the three files' arrival order.
      display.clear();
      for (const { cars } of mounted.sort((a, b) => a.row - b.row)) display.add(cars);
    };
    if (stage) stage(staging, publish, discard, () => currentDistance < 127);
    else publish();
  };
  return {
    update(x: number, z: number) {
      const distance = currentDistance = Math.hypot(x - cx, z - cz);
      if (!started && distance < 155) {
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
