import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { disposeScene } from "../simulation/scene-kit";
import { CURB_HEIGHT } from "../simulation/boarding";
import { BINH_TAY_UMBRELLAS } from "./binhTayUmbrellaPlan";

const DIAMETER = 2.34;
/** Two opposite edges of the sky court, leaving the entrance axis and the memorial clear. */
export async function mountBinhTayUmbrellas(parent: T.Group, signal?: AbortSignal) {
  if (signal?.aborted || parent.getObjectByName("binh-tay-courtyard-umbrellas")) return false;
  const { scene } = await new GLTFLoader().loadAsync(
    `${import.meta.env.BASE_URL}assets/saigon/binh-tay/courtyard-umbrella.glb`,
  );
  if (signal?.aborted || !parent.parent) { disposeScene(scene); return false; }
  scene.updateMatrixWorld(true);
  const variants: T.Mesh[] = [];
  scene.traverse(object => { if (object instanceof T.Mesh) variants.push(object); });
  if (variants.length < BINH_TAY_UMBRELLAS.length) return false;
  const group = new T.Group();
  group.name = "binh-tay-courtyard-umbrellas";
  for (const [i, spec] of BINH_TAY_UMBRELLAS.entries()) {
    const source = variants[i];
    const geometry = source.geometry.clone().applyMatrix4(source.matrixWorld);
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox;
    if (!bounds || bounds.isEmpty()) return false;
    const size = bounds.getSize(new T.Vector3());
    if (!(size.x > .1 && size.y > .1 && size.z > .1)) return false;
    const at = bounds.getCenter(new T.Vector3());
    geometry.translate(-at.x, -bounds.min.y, -at.z);
    // Keep the fabric away from walls while retaining clearance for the player when upright.
    geometry.scale(DIAMETER / size.x, 2.47 / size.y, DIAMETER / size.z);
    const mesh = new T.Mesh(geometry, source.material);
    mesh.name = `binh-tay-umbrella-${i + 1}`;
    mesh.position.set(spec.x, CURB_HEIGHT + .019, spec.z);
    mesh.rotation.y = spec.yaw;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  parent.add(group);
  return true;
}
