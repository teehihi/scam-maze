import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { StageCityAsset } from "./cityAssetReveal";
import type { CityBuilding } from "./cityGen";
import type { ConstructionFallback } from "./cityMetroConstruction";
import { constructionOrientation, hasMetroConstructionVisual, metroConstructionParts, type SitePart } from "./cityMetroConstructionPlan";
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

type QuixelPack = {
  finishes: ReadonlyMap<HoaHungSurface,T.MeshStandardMaterial>;
  models: ReadonlyMap<string,T.Group>;
  dispose(): void;
};
async function loadQuixelPack(software: boolean, signal: AbortSignal, source: {path: string; local: boolean}): Promise<QuixelPack | null> {
  const base = import.meta.env.BASE_URL + source.path;
  if (source.local) {
    const ready = await fetch(base + "ready", {method: "HEAD", signal, cache: "no-store"});
    if (ready.status !== 204 || signal.aborted) return null;
  }
  const textures = new Set<T.Texture>(), materials = new Set<T.Material>(), geometry = new Set<T.BufferGeometry>();
  const trackMaterial = (material: T.Material) => {
    materials.add(material);
    for (const value of Object.values(material)) if (value instanceof T.Texture) textures.add(value);
  };
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    const images = new Set<ImageBitmap>();
    for (const item of textures) {
      item.dispose();
      if (typeof ImageBitmap !== "undefined" && item.image instanceof ImageBitmap) images.add(item.image);
    }
    for (const image of images) image.close();
    for (const item of materials) item.dispose();
    for (const item of geometry) item.dispose();
  };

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
    const finishes = new Map<HoaHungSurface,T.MeshStandardMaterial>();
    for (const kind of Object.keys(HOA_HUNG_SURFACES) as HoaHungSurface[]) {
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
      finishes.set(kind, material);
    }
    const models = new Map<string,T.Group>();
    for (const item of loaded) if ("scene" in item) models.set(item.kind,item.scene);
    return {finishes, models, dispose};
  } catch (error) {
    dispose();
    throw error;
  }
}

function assembleQuixelSite(site: CityBuilding, pack: QuixelPack, software: boolean): QuixelReveal {
  const parts = metroConstructionParts(site);
  const group = new T.Group();
  group.name = site.id + "-quixel-construction";
  const ownGeometry = new Set<T.BufferGeometry>();
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    group.removeFromParent();
    group.traverse(node => { if (node instanceof T.InstancedMesh) node.dispose(); });
    for (const geometry of ownGeometry) geometry.dispose();
    group.clear();
  };
  try {
    for (const [kind,material] of pack.finishes) {
      const geometry = makeSiteGeometry(parts.filter(p => hoaHungSurface(p) === kind),kind);
      ownGeometry.add(geometry);
      const mesh = new T.Mesh(geometry, material);
      mesh.castShadow = !software && kind !== "floor";
      mesh.receiveShadow = !software;
      group.add(mesh);
    }
    const {cx,cz,w,d,yaw,point} = constructionOrientation(site);
    const fit = Math.min(1, w / 18, d / 15);
    const fitPlacements = (values: Placement[]) => values.map(p => ({...p,
      ...point((p.x - cx) * fit, (p.z - cz) * fit), y: p.y * (site.kind === "metro-site" ? 1 : Math.min(1,site.heightM/7)), w: p.w * fit, d: p.d * fit, yaw:(p.yaw ?? 0) + yaw}));
    const rubble: Placement[] = [
      {x: cx - 3.55, y: .221, z: cz + 4.59, w: 3.40, h: .26, d: 2.82, yaw: .28},
      {x: cx - .15, y: .221, z: cz + 5.72, w: 2.10, h: .22, d: 1, yaw: -.5},
    ];
    const fragment: Placement[] = Array.from({length: 11}, (_, i) => {
      const u = ((i * 7) % 11) / 11, v = ((i * 9) % 13) / 13;
      return {x: cx - .4 - u * 6.73, y: .22, z: cz + 2.9 + v * 3.4,
        w: .25 + u * .20, h: .10 + v * .09, d: .25 + u * .15, yaw: u * 6};
    });
    for (const [kind,model] of pack.models) {
      if (kind === "pillar") addScans(group, model, parts.filter(p => p.quixel === "column"), software, true);
      if (kind === "rubble") addScans(group, model, fitPlacements(rubble), software, true);
      if (kind === "fragment") addScans(group, model, fitPlacements(fragment), software, false);
    }
    return {group, dispose};
  } catch (error) {
    dispose();
    throw error;
  }
}

/** Fetch and decode one pack per world, then stage only sites within reach. */
export function mountCityMetroQuixel(
  root: T.Object3D, buildings: readonly CityBuilding[], software: boolean,
  fallback: ConstructionFallback, stage: StageCityAsset,
) {
  if (typeof window === "undefined" || !fallback.size) return;
  const source = hoaHungFinishSource(
    window.location.hostname, window.location.search, import.meta.env.DEV,
    typeof __HOA_HUNG_LOCAL_READY__ !== "undefined" && __HOA_HUNG_LOCAL_READY__,
    typeof __HOA_HUNG_RUNTIME_PATH__ === "undefined" ? "" : __HOA_HUNG_RUNTIME_PATH__,
  );
  if (!source) return;
  const sites = buildings.filter(b => fallback.has(b.id) && hasMetroConstructionVisual(b)).map(site =>
    ({site, near:false, distanceSq:Infinity, attempted:false, pending:undefined as QuixelReveal | undefined,
      mounted:undefined as QuixelReveal | undefined}));
  const controller = new AbortController();
  let loading = false, pack: QuixelPack | null = null;
  const show = (entry: typeof sites[number], visible: boolean) => {
    if (!entry.mounted) return;
    entry.mounted.group.visible = visible;
    for (const mesh of fallback.get(entry.site.id) ?? []) mesh.visible = !visible;
  };
  const warn = (error: unknown) => {
    if (!controller.signal.aborted) console.warn("[saigon] Optional construction finish unavailable", error);
  };
  const stageNearby = () => {
    if (!pack || controller.signal.aborted || sites.some(s => s.pending)) return;
    const entry = sites.filter(s => s.near && !s.attempted).sort((a,b) => a.distanceSq-b.distanceSq)[0];
    if (!entry) return;
    entry.attempted = true;
    try {
      const asset = assembleQuixelSite(entry.site, pack, software);
      entry.pending = asset;
      const discard = () => { entry.pending = undefined; asset.dispose(); };
      try {
        stage(asset.group, () => {
          if (controller.signal.aborted) { discard(); return; }
          entry.pending = undefined;
          entry.mounted = asset;
          root.add(asset.group);
          show(entry, entry.near);
        }, discard, () => entry.near);
      } catch (error) { discard(); throw error; }
    } catch (error) { warn(error); }
  };
  return {
    update(cameraX: number, cameraZ: number) {
      for (const entry of sites) {
        const {site} = entry;
        const dx = Math.max(site.x0 - cameraX, cameraX - site.x1, 0);
        const dz = Math.max(site.z0 - cameraZ, cameraZ - site.z1, 0);
        entry.distanceSq = dx * dx + dz * dz;
        entry.near = entry.distanceSq < LOAD_METERS ** 2;
        if (entry.mounted) {
          const visible = entry.distanceSq < (entry.mounted.group.visible ? HIDE_METERS : LOAD_METERS) ** 2;
          if (visible !== entry.mounted.group.visible) show(entry, visible);
        }
      }
      if (!loading && !controller.signal.aborted && sites.some(s => s.near)) {
        loading = true;
        void loadQuixelPack(software,controller.signal,source).then(result => {
          if (controller.signal.aborted) { result?.dispose(); return; }
          pack = result;
          stageNearby();
        }).catch(warn);
      }
      stageNearby();
    },
    stop() {
      controller.abort();
      for (const entry of sites) {
        show(entry,false);
        entry.pending?.dispose();
        entry.mounted?.dispose();
        entry.pending = entry.mounted = undefined;
      }
      pack?.dispose();
      pack = null;
    },
  };
}
