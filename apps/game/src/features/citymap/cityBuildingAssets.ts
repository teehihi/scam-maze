import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";
import type { StageCityAsset } from "./cityAssetReveal";
import type { CityBuildingAssetId, CityBuildingAssetSlot } from "./cityBuildingAssetPlan";

export const CITY_BUILDING_LOD_SWITCH = { near: 58, far: 72 } as const;
const LOAD_DISTANCE = 95;
const VISIBILITY_DISTANCE = 165;
const SHADOW_NEAR = 32, SHADOW_FAR = 42;
const MIN_PROPORTION_RATIO = .63;

export type BuildingAssetState = "waiting" | "loading" | "staged" | "mounted" | "fallback";

const assetUrl = (id: CityBuildingAssetId, far: boolean) =>
  `${import.meta.env.BASE_URL}assets/saigon/buildings/${id}${far ? "-lod" : ""}.glb`;

function measurePair(detail: THREE.Object3D, lod: THREE.Object3D) {
  // Both authored levels share an origin. Fit from LOD0; never independently recenter LOD1.
  const outer = new THREE.Box3().setFromObject(detail, true);
  const coarse = new THREE.Box3().setFromObject(lod, true);
  if (outer.isEmpty() || coarse.isEmpty()) return null;
  const size = outer.getSize(new THREE.Vector3());
  const coarseCenter = coarse.getCenter(new THREE.Vector3()), center = outer.getCenter(new THREE.Vector3());
  if (![size.x, size.y, size.z].every(s => Number.isFinite(s) && s > 1) ||
    ![coarseCenter.x, coarseCenter.y, coarseCenter.z].every(Number.isFinite)) return null;
  if (Math.abs(outer.min.y) > .06 || Math.abs(center.x) > .12 || Math.abs(center.z) > .12 ||
    !outer.clone().expandByScalar(.03).containsBox(coarse) ||
    Math.hypot(center.x - coarseCenter.x, center.z - coarseCenter.z) > .45 ||
    coarse.max.y < outer.max.y - .50) return null;
  return { size, origin: new THREE.Vector3(center.x, outer.min.y, center.z) };
}

type AssetFit = NonNullable<ReturnType<typeof measurePair>>;

function placePair(detail: THREE.Object3D, lod: THREE.Object3D, fit: AssetFit, slot: CityBuildingAssetSlot) {
  const scale = [slot.width / fit.size.x, slot.maxHeight / fit.size.y, slot.depth / fit.size.z];
  const min = Math.min(...scale), max = Math.max(...scale);
  if (!Number.isFinite(max) || min < .63 || max > 1.35 || min / max < MIN_PROPORTION_RATIO) return null;

  const group = new THREE.Group();
  group.name = `saigon-building-asset:${slot.asset}`;
  group.userData.parcel = slot.building.id;
  group.position.set((slot.building.x0 + slot.building.x1) / 2, slot.baseY ?? -.018, (slot.building.z0 + slot.building.z1) / 2);
  group.rotation.y = slot.yaw;
  const casters: THREE.Mesh[] = [];
  for (const [model, name] of [[detail, "near"], [lod, "far"]] as const) {
    const pivot = new THREE.Group();
    pivot.name = name;
    pivot.scale.set(scale[0] * .998, scale[1], scale[2] * .998);
    model.position.sub(fit.origin);
    pivot.add(model);
    model.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return;
      o.receiveShadow = true;
      o.castShadow = false;
      const materials = Array.isArray(o.material) ? o.material : [o.material];
      if (name === "near" && materials.some(m => !m.transparent)) casters.push(o);
    });
    group.add(pivot);
  }
  return { group, casters };
}

export function fitCityBuildingAsset(detail: THREE.Object3D, lod: THREE.Object3D, slot: CityBuildingAssetSlot): THREE.Group | null {
  const fit = measurePair(detail, lod);
  return fit ? placePair(detail, lod, fit, slot)?.group ?? null : null;
}

type PreparedPair = { detail: THREE.Object3D; lod: THREE.Object3D; fit: AssetFit };
type CacheRecord =
  | { state: "loading" | "staged" | "failed" }
  | { state: "ready"; pair: PreparedPair };
type Instance = {
  slot: CityBuildingAssetSlot;
  object: ReturnType<typeof placePair>;
  far: boolean;
  shadow: boolean;
  rejected: boolean;
};

export function mountCityBuildingAssets(
  root: THREE.Object3D,
  slots: readonly CityBuildingAssetSlot[],
  legacy: ReadonlyMap<string, THREE.Group | readonly THREE.Group[]>,
  stage: StageCityAsset,
  load?: (url: string) => Promise<THREE.Object3D>,
  onAdded?: (bounds: CityBuildingAssetSlot["building"]) => void,
) {
  const loader = load ? undefined : new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const read = load ?? ((url: string) => loader!.loadAsync(url).then(gltf => gltf.scene));
  const cache = new Map<CityBuildingAssetId, CacheRecord>();
  // The city owns the hidden templates and instances, disposing their shared materials/buffers once.
  const templates = new THREE.Group();
  templates.name = "saigon-building-shared-templates";
  templates.visible = false;
  let disposed = false, preparing = false;
  const entries: Instance[] = slots.map(slot => ({ slot, object: null, far: true, shadow: false, rejected: !slot.addition && !legacy.has(slot.building.id) }));
  let cx = Infinity, cz = Infinity;
  let pairRequests = 0, stageCount = 0, instances = 0;
  const distance = (e: Instance) => {
    const b = e.slot.building;
    return Math.hypot(Math.max(0, b.x0 - cx, cx - b.x1), Math.max(0, b.z0 - cz, cz - b.z1));
  };

  function setPresentation(e: Instance, meters: number) {
    if (!e.object) return;
    const closeEnough = meters < (e.object.group.visible ? VISIBILITY_DISTANCE + 8 : VISIBILITY_DISTANCE);
    if (closeEnough !== e.object.group.visible) {
      e.object.group.visible = closeEnough;
      showLegacy(e.slot.building.id, !closeEnough);
    }
    if (!closeEnough) return;
    const far = meters > (e.far ? CITY_BUILDING_LOD_SWITCH.near : CITY_BUILDING_LOD_SWITCH.far);
    if (far !== e.far || e.object.group.children[0].visible === far) {
      e.far = far;
      e.object.group.children[0].visible = !far;
      e.object.group.children[1].visible = far;
    }
    const shadow = !far && meters <= (e.shadow ? SHADOW_FAR : SHADOW_NEAR);
    if (shadow !== e.shadow) {
      e.shadow = shadow;
      for (const caster of e.object.casters) caster.castShadow = shadow;
    }
  }

  function showLegacy(id: string, visible: boolean) {
    const source = legacy.get(id);
    if (source instanceof THREE.Group) source.visible = visible;
    else source?.forEach(g => { g.visible = visible; });
  }

  function attach(e: Instance, pair: PreparedPair, meters: number) {
    if (e.slot.addition && meters < 1) return; // never materialize a solid on top of the player
    const group = placePair(pair.detail.clone(true), pair.lod.clone(true), pair.fit, e.slot);
    if (!group) { e.rejected = true; return; }
    e.object = group;
    setPresentation(e, meters);
    root.add(group.group);
    if (e.slot.addition) onAdded?.(e.slot.building);
    showLegacy(e.slot.building.id, false);
    instances++;
  }

  function start(id: CityBuildingAssetId) {
    preparing = true;
    pairRequests++;
    cache.set(id, { state: "loading" });
    void Promise.allSettled([false, true].map(far => Promise.resolve().then(() => read(assetUrl(id, far))))).then(([detail, lod]) => {
      const releaseLoaded = () => {
        for (const result of [detail, lod]) if (result.status === "fulfilled") disposeScene(result.value);
      };
      const failed = () => { preparing = false; cache.set(id, { state: "failed" }); };
      if (disposed || detail.status !== "fulfilled" || lod.status !== "fulfilled") {
        releaseLoaded(); failed(); return;
      }
      const fit = measurePair(detail.value, lod.value);
      if (!fit) { releaseLoaded(); failed(); return; }
      const source = new THREE.Group();
      source.add(detail.value, lod.value);
      source.traverse(o => { if (o instanceof THREE.Mesh) o.receiveShadow = true; });
      cache.set(id, { state: "staged" });
      stageCount++;
      stage(source, () => {
        preparing = false;
        if (disposed) { disposeScene(source); return; }
        if (!templates.parent) root.add(templates);
        templates.add(source);
        const pair = { detail: detail.value, lod: lod.value, fit };
        cache.set(id, { state: "ready", pair });
        let closest: Instance | undefined, closestMeters = LOAD_DISTANCE;
        for (const e of entries) {
          if (e.slot.asset !== id || e.object || e.rejected) continue;
          const meters = distance(e);
          if (meters <= closestMeters) { closest = e; closestMeters = meters; }
        }
        if (closest) attach(closest, pair, closestMeters);
      }, () => { disposeScene(source); failed(); },
        () => entries.some(e => !e.rejected && e.slot.asset === id && distance(e) < 75));
    });
  }

  return {
    update(x: number, z: number) {
      if (disposed || !Number.isFinite(x) || !Number.isFinite(z)) return;
      cx = x; cz = z;
      let pickReady: { e: Instance; pair: PreparedPair; meters: number } | undefined;
      let pickLoad: { id: CityBuildingAssetId; meters: number } | undefined;
      for (const e of entries) {
        if (e.rejected) continue;
        const meters = distance(e);
        if (e.object) { setPresentation(e, meters); continue; }
        if (meters > LOAD_DISTANCE) continue;
        const current = cache.get(e.slot.asset);
        if (current?.state === "ready" && (!pickReady || meters < pickReady.meters)) {
          pickReady = { e, pair: current.pair, meters };
        } else if (!current && (!pickLoad || meters < pickLoad.meters)) {
          pickLoad = { id: e.slot.asset, meters };
        }
      }
      // One additional scene attach per game update and at most one asset/LOD pair in flight.
      if (pickReady) attach(pickReady.e, pickReady.pair, pickReady.meters);
      if (pickLoad && !preparing) start(pickLoad.id);
    },
    state: () => entries.map(e => {
      const state = cache.get(e.slot.asset)?.state;
      const view: BuildingAssetState = e.object ? "mounted" : e.rejected || state === "failed" ? "fallback"
        : state === "loading" || state === "staged" ? state : "waiting";
      return { asset: e.slot.asset, parcel: e.slot.building.id, street: e.slot.building.street, state: view, lod: e.object ? (e.far ? "far" : "near") : null };
    }),
    stats: () => ({ pairRequests, stageCount, instances, templatePairs: templates.children.length,
      pendingPairs: Number(preparing) }),
    stop() {
      if (disposed) return;
      disposed = true;
      for (const e of entries) if (e.object) showLegacy(e.slot.building.id, true);
    },
  };
}
