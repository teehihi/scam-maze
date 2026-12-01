import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export const LOCAL_B40_PREVIEW = import.meta.env.DEV &&
  typeof location !== "undefined" && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const PANEL_METERS = 2.25;
const MAX_SERVICE_LENGTH = 24;
const PLINTH_HEIGHT = .28;
const PANEL_HEIGHT = 1.32;

export function residenceB40ServiceStart(west: number, east: number) {
  const span = east - west;
  if (span <= 0) return east;
  const bayCount = Math.ceil(span / 4.8);
  const bayWidth = span / bayCount;
  return east - Math.min(bayCount, Math.floor(MAX_SERVICE_LENGTH / bayWidth)) * bayWidth;
}

/** The original plinth and static colliders stay in place regardless of preview asset readiness. */
export async function mountResidenceB40(
  parent: T.Group, fallback: T.Group, west: number, east: number, z: number, software: boolean,
) {
  if (!LOCAL_B40_PREVIEW || west >= east) return;
  try {
    const { scene } = await new GLTFLoader().loadAsync(
      `${import.meta.env.BASE_URL}assets/saigon/residences/sx-b40-local.glb`,
    );
    if (!parent.parent) return;
    scene.updateMatrixWorld(true);
    const source = scene.getObjectByProperty("isMesh", true) as T.Mesh | undefined;
    if (!source) return;
    const geometry = source.geometry.clone().applyMatrix4(source.matrixWorld).rotateY(Math.PI / 2);
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox;
    if (!bounds || bounds.isEmpty()) return;
    const size = bounds.getSize(new T.Vector3());
    if (!(size.x > .1 && size.y > .1)) return;
    const center = bounds.getCenter(new T.Vector3());
    geometry.translate(-center.x, -bounds.min.y, -center.z);
    const count = Math.ceil((east - west) / PANEL_METERS);
    const width = (east - west) / count;
    geometry.scale(width / size.x, PANEL_HEIGHT / size.y, 1);
    const panels = new T.InstancedMesh(geometry, source.material, count);
    panels.name = "residence-back-service-b40";
    const matrix = new T.Matrix4();
    for (let i = 0; i < count; i++) {
      panels.setMatrixAt(i, matrix.makeTranslation(west + (i + .5) * width, PLINTH_HEIGHT, z));
    }
    // Alpha-cut slots stay crisp at a grazing angle without adding a shadow draw for the boundary.
    const materials = Array.isArray(source.material) ? source.material : [source.material];
    for (const material of materials) {
      if (material instanceof T.MeshStandardMaterial && material.map) {
        material.map.anisotropy = software ? 1 : 4;
      }
    }
    panels.receiveShadow = !software;
    panels.computeBoundingSphere();
    parent.add(panels);
    fallback.visible = false;
  } catch {
    // Private preview asset may not be present; keep the original boundary appearance.
  }
}
