import * as THREE from "three";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";

const ASSET = `${import.meta.env.BASE_URL}assets/3d/optimized/characters/accessory-sunglasses.optimized.glb`;
export const CITY_SUNGLASSES_NAME = "Asset_glasses_city_sunglasses";

export function wearsCitySunglasses(key: string): boolean {
  return key === "npc-alan.optimized" || key === "npc-sofia.optimized";
}

/** Reuse the authored accessory; copies share its mesh data until this city layer is torn down. */
export class CityNpcSunglasses {
  private readonly source: THREE.Object3D;

  constructor(source: THREE.Object3D) {
    this.source = source;
  }

  static async load(loader: GLTFLoader): Promise<CityNpcSunglasses | null> {
    try {
      return new CityNpcSunglasses((await loader.loadAsync(ASSET)).scene);
    } catch (error) {
      console.warn("[saigon] Could not load NPC sunglasses:", error);
      return null;
    }
  }

  fit(model: THREE.Object3D): boolean {
    if (model.getObjectByProperty("name", CITY_SUNGLASSES_NAME)) return true;
    const eyes = model.getObjectByName("Asset_eyes_eyes_highpoly");
    const head = model.getObjectByName("head");
    if (!(eyes instanceof THREE.Mesh) || !(head instanceof THREE.Bone)) return false;

    const lens = this.source.getObjectByProperty("isMesh", true);
    if (!(lens instanceof THREE.Mesh)) return false;
    let ref: THREE.Object3D | null = lens;
    while (ref && !ref.userData.eyeWidth) ref = ref.parent;
    if (!ref?.userData.eyeCenter || !ref.userData.eyeWidth) return false;

    model.updateWorldMatrix(true, true);
    this.source.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(eyes, true);
    if (box.isEmpty()) return false;
    const center = box.getCenter(new THREE.Vector3());
    const k = (box.max.x - box.min.x) / ref.userData.eyeWidth;
    const anchor = new THREE.Vector3().fromArray(ref.userData.eyeCenter);
    // Move the fitted lenses slightly forward so they cover the original iris at an angle.
    center.z += 0.006 * k;
    const intoHead = head.matrixWorld.clone().invert()
      .multiply(new THREE.Matrix4().makeTranslation(center.x, center.y, center.z))
      .multiply(new THREE.Matrix4().makeScale(k, k, k))
      .multiply(new THREE.Matrix4().makeTranslation(-anchor.x, -anchor.y, -anchor.z))
      .multiply(lens.matrixWorld);

    const glasses = new THREE.Mesh(lens.geometry, lens.material);
    glasses.name = CITY_SUNGLASSES_NAME;
    intoHead.decompose(glasses.position, glasses.quaternion, glasses.scale);
    head.add(glasses);
    return true;
  }

  dispose(): void {
    disposeScene(this.source);
  }
}
