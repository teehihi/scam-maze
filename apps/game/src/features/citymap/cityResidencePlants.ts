import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";

type Plant = "potted_01" | "potted_02";
export type PlaceResidencePlant = (parent: T.Object3D, kind: Plant, x: number, y: number, z: number, height: number, width: number, yaw?: number) => void;

/** Fetched once per active district, only when a player approaches a placement. */
export function createResidencePlants(root: T.Group) {
  const loader = new GLTFLoader();
  const slots: { kind: Plant; anchor: T.Group; height: number; width: number }[] = [];
  const templates = new Map<Plant, T.Group | null>();
  const world = new T.Vector3();
  const place: PlaceResidencePlant = (parent, kind, x, y, z, height, width, yaw = 0) => {
    const anchor = new T.Group();
    anchor.name = `residence-plant-${kind}`;
    anchor.position.set(x,y,z); anchor.rotation.y = yaw;
    parent.add(anchor);
    slots.push({ kind, anchor, height, width });
  };
  function load(kind: Plant) {
    templates.set(kind,null);
    void loader.loadAsync(`${import.meta.env.BASE_URL}assets/saigon/residences/${kind}.glb`).then(({ scene }) => {
      if (!root.parent) { disposeScene(scene); return; }
      const bounds = new T.Box3().setFromObject(scene);
      const size = bounds.getSize(new T.Vector3()), center = bounds.getCenter(new T.Vector3());
      if (!(size.y > 0 && size.x > 0 && size.z > 0)) { disposeScene(scene); return; }
      scene.position.set(-center.x, -bounds.min.y, -center.z);
      const normalized = new T.Group(); normalized.add(scene);
      for (const slot of slots) {
        if (slot.kind !== kind) continue;
        const fitted = normalized.clone(true);
        const horizontal = Math.min(slot.height / size.y, slot.width / Math.hypot(size.x,size.z));
        fitted.scale.set(horizontal,slot.height/size.y,horizontal);
        slot.anchor.add(fitted);
      }
      templates.set(kind,normalized);
    }).catch(error=>console.warn(`[residence] Plant asset unavailable: ${kind}`,error));
  }
  return { place, update(camera: T.Vector3) {
    for (const slot of slots) {
      slot.anchor.getWorldPosition(world);
      const near = Math.abs(camera.y-world.y)<12 && Math.hypot(camera.x-world.x,camera.z-world.z)<45;
      slot.anchor.visible = near;
      if (near && !templates.has(slot.kind)) load(slot.kind);
    }
  }};
}
