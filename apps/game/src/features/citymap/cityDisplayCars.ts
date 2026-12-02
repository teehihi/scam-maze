import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { buildLexusPivot, findLexusNode, LEXUS_MODEL_PATH } from "../vehicle/lexusRig";
import type { BenchSeat } from "../testbus/openworld/simulation/benchSeats";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";
import type { StageCityAsset } from "./cityAssetReveal";
import { DISPLAY_MODELS, displayCarSeat, nearDisplayCarDoor, type DisplayCarSpot, type DisplayModel } from "./cityDisplayCarPlan";

const files: Record<DisplayModel, string> = {
  lexus: LEXUS_MODEL_PATH,
  merc: "/assets/3d/vehicles/merc-a45.glb", // Same authored A45 as the Huế driving scene.
};
const base = import.meta.env.BASE_URL;

/** One fetch, one GPU staging pass and one owned resource set per original GLB, shared by both sites. */
export function createCityDisplayCars(stage: StageCityAsset) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const loading = new Set<DisplayModel>();
  const loaded = new Map<DisplayModel, T.Group>();
  const placements = new Map<string, { object: T.Group; seat: BenchSeat; floorY: number; cleanup?: () => void }>();
  let disposed = false;

  async function prefetch(model: DisplayModel) {
    loading.add(model);
    try {
      const { scene } = await loader.loadAsync(base + files[model].slice(1));
      if (disposed) { disposeScene(scene); return; }
      let source: T.Object3D = scene;
      if (model === "lexus") {
        const node = findLexusNode(scene);
        if (!node) { disposeScene(scene); return; }
        const pivot = buildLexusPivot(node);
        delete pivot.userData.steeringPivot; // The exhibit never articulates the wheel.
        pivot.position.set(0, 0, 0);
        source = pivot;
      }
      const bounds = new T.Box3().setFromObject(source, true);
      const center = bounds.getCenter(new T.Vector3());
      const length = bounds.max.z - bounds.min.z;
      if (!(length > 0 && Number.isFinite(length))) { disposeScene(source); return; }
      const normalized = new T.Group();
      normalized.scale.setScalar(DISPLAY_MODELS[model].length / length);
      const scale = normalized.scale.x;
      normalized.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
      normalized.add(source);
      const release = () => disposeScene(normalized);
      stage(normalized, () => disposed ? release() : loaded.set(model, normalized), release);
    } catch (error) {
      if (!disposed) console.warn("[saigon] Display car unavailable", model, error);
    }
  }

  return {
    place(parent: T.Object3D, spot: DisplayCarSpot, meshY: number, floorY: number, onPlaced?: () => (() => void) | void) {
      if (disposed || placements.has(spot.id)) return;
      const ready = loaded.get(spot.model);
      if (!ready) {
        if (!loading.has(spot.model)) void prefetch(spot.model);
        return;
      }
      const object = new T.Group();
      object.name = `saigon-display-car-${spot.id}`;
      object.position.set(spot.x, meshY, spot.z);
      object.rotation.y = spot.yaw;
      object.add(ready.clone(true));
      parent.add(object);
      const cleanup = onPlaced?.();
      placements.set(spot.id, { object, seat: displayCarSeat(spot, floorY), floorY, cleanup: cleanup || undefined });
    },
    seatAt(x: number, y: number, z: number) {
      let nearest: BenchSeat | null = null;
      let reach = 1.03;
      for (const {object, seat, floorY} of placements.values()) {
        const distance = nearDisplayCarDoor(seat, floorY, x, y, z);
        if (distance >= reach) continue;
        let node: T.Object3D | null = object;
        while (node?.visible) node = node.parent;
        if (node || !object.parent) continue;
        reach = distance;
        nearest = seat;
      }
      return nearest;
    },
    dispose() {
      disposed = true;
      for (const {object, cleanup} of placements.values()) {
        object.removeFromParent();
        cleanup?.();
      }
      placements.clear();
      loaded.forEach(disposeScene);
      loaded.clear();
    },
  };
}
