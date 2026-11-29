import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { ParkModel } from "./cityPocketPark";

const MODEL_HEIGHT: Record<ParkModel["kind"], number> = {
  "park-bench": 0.92, "concrete-planter": 0.88, "heliconia-clump": 0.95, "street-lamp": 3.5,
  "playground-slide-tower": 2.68, "playground-two-seat-swing": 2.32, "tree-fern": 2.85, "bamboo-clump": 4.5,
  "tee-bamboo": 4.65, "tee-banana": 2.65, "marigold-edging-row": 0.32, "red-rose-bush": 0.79,
};

/** Real local GLBs. Missing models never show a primitive stand-in. */
export async function mountParkModels(
  root: THREE.Group,
  models: readonly ParkModel[],
  software: boolean,
  lampEmitters: THREE.MeshStandardMaterial[],
  onMounted?: (placement: ParkModel) => void,
): Promise<void> {
  if (!models.length) return;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const kinds = [...new Set(models.map((m) => m.kind))];
  await Promise.all(kinds.map(async (kind) => {
    try {
      const { scene } = await loader.loadAsync(`${import.meta.env.BASE_URL}assets/saigon/park/${kind}.glb`);
      if (!root.parent?.parent) return;
      const box = new THREE.Box3().setFromObject(scene, true);
      const size = box.getSize(new THREE.Vector3());
      const middle = box.getCenter(new THREE.Vector3());
      if (size.y < 0.01) return;
      const scale = MODEL_HEIGHT[kind] / size.y;
      const model = new THREE.Group();
      scene.position.set(-middle.x * scale, -box.min.y * scale, -middle.z * scale);
      scene.scale.setScalar(scale);
      scene.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        if (kind === "street-lamp" && node.name.includes("luminaire") && node.material instanceof THREE.MeshStandardMaterial) {
          const lens = node.material.clone();
          lens.emissive.set("#ffe0b2");
          lens.emissiveIntensity = 0;
          node.material = lens;
          lampEmitters.push(lens);
        }
        node.castShadow = !software;
        node.receiveShadow = !software;
      });
      model.add(scene);
      for (const placement of models.filter((p) => p.kind === kind)) {
        const {x, y, z, yaw, scale = 1} = placement;
        const instance = model.clone(true);
        instance.name = `q10-park-${kind}`;
        instance.position.set(x, y, z);
        instance.rotation.y = yaw;
        instance.scale.setScalar(scale);
        root.add(instance);
        onMounted?.(placement);
      }
    } catch (error) {
      console.warn(`[saigon] Could not load park model ${kind}`, error);
    }
  }));
}
