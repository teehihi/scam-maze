import type { StageCityAsset } from "./cityAssetReveal";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";

type Plant = "potted_01" | "potted_02";
export type PlaceResidencePlant = (parent: T.Object3D, kind: Plant, x: number, y: number, z: number, height: number, width: number, yaw?: number) => void;

/** Fetched once per active district, only when a player approaches a placement. */
export function createResidencePlants(root: T.Group, stage?: StageCityAsset) {
  const loader = new GLTFLoader();
  type Slot={kind:Plant;anchor:T.Group;height:number;width:number};
  type Template={normalized:T.Group;size:T.Vector3};
  const slots: Slot[] = [];
  const templates = new Map<Plant,Template|null>();
  const world = new T.Vector3();
  function attach(slot:Slot,{normalized,size}:Template){
    const fitted=normalized.clone(true);
    const horizontal=Math.min(slot.height/size.y,slot.width/Math.hypot(size.x,size.z));
    fitted.scale.set(horizontal,slot.height/size.y,horizontal);
    slot.anchor.add(fitted);
  }
  const place: PlaceResidencePlant = (parent, kind, x, y, z, height, width, yaw = 0) => {
    const anchor = new T.Group();
    anchor.name = `residence-plant-${kind}`;
    anchor.position.set(x,y,z); anchor.rotation.y = yaw;
    parent.add(anchor);
    anchor.visible=false;
    const slot={kind,anchor,height,width};
    slots.push(slot);
    const cached=templates.get(kind);
    if(cached)attach(slot,cached);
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
      const template={normalized,size};
      const discard = () => disposeScene(normalized);
      const publish = () => {
        if (!root.parent) { discard(); return; }
        for (const slot of slots) if (slot.kind === kind) attach(slot, template);
        templates.set(kind, template);
      };
      if (stage) stage(normalized, publish, discard);
      else publish();
    }).catch(error=>console.warn(`[residence] Plant asset unavailable: ${kind}`,error));
  }
  return { place, update(camera: T.Vector3) {
    for (const slot of slots) {
      slot.anchor.getWorldPosition(world);
      const nearbyFloor = Math.abs(camera.y-world.y)<12;
      const distance = nearbyFloor ? Math.hypot(camera.x-world.x,camera.z-world.z) : Infinity;
      slot.anchor.visible = distance < 45;
      if (distance < 62 && !templates.has(slot.kind)) load(slot.kind);
    }
  }};
}
