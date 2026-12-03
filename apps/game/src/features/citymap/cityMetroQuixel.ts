import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { StageCityAsset } from "./cityAssetReveal";
import type { CityBuilding } from "./cityGen";
import { hasMetroConstructionVisual, metroConstructionParts, type SitePart } from "./cityMetroConstructionPlan";
import { HOA_HUNG_MAPS, HOA_HUNG_MODELS, HOA_HUNG_QUIXEL_URL, HOA_HUNG_SURFACES, hoaHungMapFile, type HoaHungSurface } from "./cityMetroQuixelPack";

declare const __HOA_HUNG_RUNTIME_PATH__: string;
declare const __HOA_HUNG_LOCAL_READY__: boolean;

const LOAD_METERS = 100;
const HIDE_METERS = 120;
const TILE_METERS: Record<HoaHungSurface, number> = { deck: 2.75, wall: 3.2, floor: 2.05 };
type Placement = {x: number; y: number; z: number; w: number; h: number; d: number; yaw?: number};

export function hoaHungSurface(p: SitePart): HoaHungSurface | null {
  if ((p.material !== "ground" && p.material !== "concrete") ||
      p.quixel === "column" || p.quixel === "rubble") return null;
  return p.material === "ground" ? "floor" : p.quixel ?? "wall";
}

export function hoaHungFinishSource(host: string, search: string, dev: boolean, localReady: boolean, runtimePath: string) {
  const choice = new URLSearchParams(search).get("hoaHung");
  if (choice === "off") return null;
  if (runtimePath) return {path: runtimePath, local: false};
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(host);
  return dev && loopback && (localReady || choice === "quixel")
    ? {path: HOA_HUNG_QUIXEL_URL, local: true}
    : null;
}

function makeSiteGeometry(parts: SitePart[], kind: HoaHungSurface) {
  const pieces = parts.map(p => {
    const g = new T.BoxGeometry(p.w, p.h, p.d);
    const pos = g.getAttribute("position"), normals = g.getAttribute("normal"), uv = g.getAttribute("uv");
    const scale = TILE_METERS[kind];
    for (let i = 0; i < uv.count; i++) {
      const x = pos.getX(i) + p.x, y = pos.getY(i) + p.y + p.h * .5, z = pos.getZ(i) + p.z;
      uv.setXY(i, (Math.abs(normals.getX(i)) > .5 ? z : x) / scale,
        (Math.abs(normals.getY(i)) > .5 ? z : y) / scale);
    }
    return g.translate(p.x, p.y + p.h * .5, p.z);
  });
  const result = mergeGeometries(pieces);
  for (const geo of pieces) geo.dispose();
  return result;
}

/** Retain the original maps and mesh UVs; submit each source GLB mesh once per material. */
function addScans(parent: T.Group, model: T.Group, placements: Placement[], software: boolean, shadow: boolean) {
  model.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(model);
  const center = box.getCenter(new T.Vector3()), size = box.getSize(new T.Vector3());
  if ([size.x, size.y, size.z].some(n => !Number.isFinite(n) || n <= 0)) {
    throw new Error("Invalid Hòa Hưng scan bounds");
  }
  const offset = new T.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z);
  const xform = new T.Matrix4();
  const position = new T.Vector3(), scale = new T.Vector3(), rotation = new T.Quaternion(), up = new T.Vector3(0, 1, 0);
  model.traverse(object => {
    if (!(object instanceof T.Mesh)) return;
    const local = new T.Matrix4().multiplyMatrices(offset, object.matrixWorld);
    const batch = new T.InstancedMesh(object.geometry, object.material, placements.length);
    for (const [i, p] of placements.entries()) {
      position.set(p.x, p.y, p.z);
      scale.set(p.w / size.x, p.h / size.y, p.d / size.z);
      rotation.setFromAxisAngle(up, p.yaw ?? 0);
      batch.setMatrixAt(i, xform.compose(position, rotation, scale).multiply(local));
    }
    batch.computeBoundingSphere();
    batch.castShadow = !software && shadow;
    batch.receiveShadow = !software;
    parent.add(batch);
  });
}

type QuixelReveal = { group: T.Group; dispose: () => void };
async function loadQuixelSite(site: CityBuilding, software: boolean, signal: AbortSignal, source: {path: string; local: boolean}): Promise<QuixelReveal | null> {
  const base = import.meta.env.BASE_URL + source.path;
  if (source.local) {
    const ready = await fetch(base + "ready", {method: "HEAD", signal, cache: "no-store"});
    if (ready.status !== 204 || signal.aborted) return null;
  }
  const group = new T.Group();
  group.name = "metro-hoa-hung-quixel";
  const textures = new Set<T.Texture>(), materials = new Set<T.Material>(), geometry = new Set<T.BufferGeometry>();
  const trackMaterial = (material: T.Material) => {
    materials.add(material);
    for (const value of Object.values(material)) if (value instanceof T.Texture) textures.add(value);
  };
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    group.removeFromParent();
    group.traverse(node => { if (node instanceof T.InstancedMesh) node.dispose(); });
    group.clear();
    const images = new Set<ImageBitmap>();
    for (const item of textures) {
      item.dispose();
      if (typeof ImageBitmap !== "undefined" && item.image instanceof ImageBitmap) images.add(item.image);
    }
    for (const image of images) image.close();
    for (const item of materials) item.dispose();
    for (const item of geometry) item.dispose();
  };

  const parts = metroConstructionParts(site);
  const loader = new T.TextureLoader();
  const gltfLoader = new GLTFLoader();
  try {
    // allSettled lets us reclaim every owned download even if the pack is missing/corrupt
    // or the world is closed mid-load. The fallback stays visible until all staged pieces exist.
    const outcomes = await Promise.allSettled([
      ...Object.entries(HOA_HUNG_SURFACES).flatMap(([kind, id]) =>
        HOA_HUNG_MAPS.filter(map => !software || map !== "AO").map(async map => {
          const texture = await loader.loadAsync(base + hoaHungMapFile(id, map));
          textures.add(texture);
          texture.wrapS = texture.wrapT = T.RepeatWrapping;
          texture.anisotropy = software ? 2 : 8;
          if (map === "Albedo") texture.colorSpace = T.SRGBColorSpace;
          return {kind, map, texture} as const;
        })),
      ...Object.entries(HOA_HUNG_MODELS).map(async ([kind, file]) => {
        const {scene} = await gltfLoader.loadAsync(base + file);
        scene.traverse(node => {
          if (!(node instanceof T.Mesh)) return;
          geometry.add(node.geometry);
          for (const material of Array.isArray(node.material) ? node.material : [node.material]) trackMaterial(material);
        });
        return {kind, scene} as const;
      }),
    ]);
    if (signal.aborted || outcomes.some(outcome => outcome.status === "rejected")) {
      dispose();
      return null;
    }
    const loaded = outcomes.flatMap(o => o.status === "fulfilled" ? [o.value] : []);
    for (const kind of Object.keys(HOA_HUNG_SURFACES) as HoaHungSurface[]) {
      const g = makeSiteGeometry(parts.filter(p => hoaHungSurface(p) === kind), kind);
      geometry.add(g);
      const texture = (map: typeof HOA_HUNG_MAPS[number]) =>
        loaded.find(item => "map" in item && item.kind === kind && item.map === map);
      const t = (map: typeof HOA_HUNG_MAPS[number]) => {
        const item = texture(map);
        return item && "texture" in item ? item.texture : null;
      };
      const material = new T.MeshStandardMaterial({
        map: t("Albedo"), normalMap: t("Normal"), roughnessMap: t("Roughness"), aoMap: t("AO"),
        aoMapIntensity: .70, roughness: 1, normalScale: new T.Vector2(.88, .88),
      });
      trackMaterial(material);
      const mesh = new T.Mesh(g, material);
      mesh.castShadow = !software && kind !== "floor";
      mesh.receiveShadow = !software;
      group.add(mesh);
    }
    const cx = (site.x0 + site.x1) * .5, cz = (site.z0 + site.z1) * .5;
    const fit = Math.min(1, (site.x1 - site.x0) / 18, (site.z1 - site.z0) / 15);
    const fitPlacements = (values: Placement[]) => values.map(p => ({...p,
      x: cx + (p.x - cx) * fit, z: cz + (p.z - cz) * fit, w: p.w * fit, d: p.d * fit}));
    const rubble: Placement[] = [
      {x: cx - 3.55, y: .221, z: cz + 4.59, w: 3.40, h: .26, d: 2.82, yaw: .28},
      {x: cx - .15, y: .221, z: cz + 5.72, w: 2.10, h: .22, d: 1, yaw: -.5},
    ];
    const fragment: Placement[] = Array.from({length: 11}, (_, i) => {
      const u = ((i * 7) % 11) / 11, v = ((i * 9) % 13) / 13;
      return {x: cx - .4 - u * 6.73, y: .22, z: cz + 2.9 + v * 3.4,
        w: .25 + u * .20, h: .10 + v * .09, d: .25 + u * .15, yaw: u * 6};
    });
    for (const item of loaded) {
      if (!("scene" in item)) continue;
      if (item.kind === "pillar") addScans(group, item.scene, parts.filter(p => p.quixel === "column"), software, true);
      if (item.kind === "rubble") addScans(group, item.scene, fitPlacements(rubble), software, true);
      if (item.kind === "fragment") addScans(group, item.scene, fitPlacements(fragment), software, false);
    }
    return {group, dispose};
  } catch (error) {
    dispose();
    throw error;
  }
}

/** Stage only when the player approaches this parcel. Never block initial city construction. */
export function mountCityMetroQuixel(
  root: T.Object3D, buildings: readonly CityBuilding[], software: boolean,
  fallback: readonly T.Object3D[] | undefined, stage: StageCityAsset,
) {
  if (typeof window === "undefined" || !fallback?.length) return;
  const source = hoaHungFinishSource(
    window.location.hostname, window.location.search, import.meta.env.DEV,
    typeof __HOA_HUNG_LOCAL_READY__ !== "undefined" && __HOA_HUNG_LOCAL_READY__,
    typeof __HOA_HUNG_RUNTIME_PATH__ === "undefined" ? "" : __HOA_HUNG_RUNTIME_PATH__,
  );
  if (!source) return;
  const site = buildings.find(hasMetroConstructionVisual);
  if (!site) return;
  const controller = new AbortController();
  let attempted = false, near = false, mounted: QuixelReveal | undefined;
  const show = (visible: boolean) => {
    if (!mounted) return;
    mounted.group.visible = visible;
    for (const mesh of fallback) mesh.visible = !visible;
  };
  return {
    update(cameraX: number, cameraZ: number) {
      const dx = Math.max(site.x0 - cameraX, cameraX - site.x1, 0);
      const dz = Math.max(site.z0 - cameraZ, cameraZ - site.z1, 0);
      const distanceSq = dx * dx + dz * dz;
      near = distanceSq < LOAD_METERS ** 2;
      if (mounted) {
        const visible = distanceSq < (mounted.group.visible ? HIDE_METERS : LOAD_METERS) ** 2;
        if (visible !== mounted.group.visible) show(visible);
      }
      if (attempted || !near || controller.signal.aborted) return;
      attempted = true;
      void loadQuixelSite(site, software, controller.signal, source).then(asset => {
        if (!asset) return;
        if (controller.signal.aborted) { asset.dispose(); return; }
        try {
          stage(asset.group, () => {
            if (controller.signal.aborted) { asset.dispose(); return; }
            mounted = asset;
            root.add(asset.group);
            show(near);
          }, asset.dispose, () => near);
        } catch (error) {
          asset.dispose();
          throw error;
        }
      }).catch(error => {
        if (!controller.signal.aborted) console.warn("[saigon] optional Hòa Hưng finish unavailable", error);
      });
    },
    stop() {
      controller.abort();
      show(false);
      mounted?.dispose();
      mounted = undefined;
    },
  };
}
