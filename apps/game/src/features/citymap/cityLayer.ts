import { hasThiNgheGrade, splitThiNghePavement, thiNgheDeckGrade, THI_NGHE_GRADE_CENTER_Z, THI_NGHE_GRADE_RADIUS } from "./cityThiNgheGrade";
import { buildThiNgheGradeParts, thiNgheGradePart } from "./cityThiNgheGradeMesh";
import { cityBroadleafSection, enableCityBroadleafPilot, HOA_HUNG_TREE_LIMIT, mountHoaHungTreePilot, type BroadleafSection, type HoaHungTree } from "./cityHoaHungTrees";
import { mountCityMetroConstruction } from "./cityMetroConstruction";
import { mountCityMetroQuixel } from "./cityMetroQuixel";
import { planLongQ9Backfill, selectMissionHouseSlots, type CityBuildingAssetSlot } from "./cityBuildingAssetPlan";
import { mountCityBuildingAssets } from "./cityBuildingAssets";
import { addDistantFacadeLayer, withDistantFacadeData } from "./cityDistantFacades";
import { buildCityRetailSurfaceGeometry } from "./cityRetailSurfaceGeometry";
import type { StageCityAsset } from "./cityAssetReveal";
import { boundsAt, GENERATED_TREE_CROWN_RADIUS_M, fitFurnitureFootprint, fitGeneratedPropModel, landingLevel, orientedFurnitureBounds, planCrossingLandings, planGeneratedProps, type StreetCrossingGeometry } from "./cityRoadFurnitureClearance";
import { mountCityRiverView, SAIGON_RIVER_ID } from "./cityRiverView";
import { mountThiNgheWater, THI_NGHE_WATER_ID } from "./cityThiNgheWater";
import { makeCityVacantGroundTexture } from "./cityVacantGround";
import { RESIDENCE_GARAGE } from "./cityResidenceAmenitiesPlan";
import { residenceRectOutsideHole } from "./cityResidencePlan";
import { addSongXanhFacadeBounce, songXanhStreetLightWeight } from "./citySongXanhNight";
import { mountSouthBackdrop } from "./citySouthSkyline";
import { insideVinfastLot, vinfastLotClear } from "./vinfastShowroomSite";
import { PARK_TURF_CELL_METERS, parkTurfGeometry, parkTurfProfile, planParkTurf } from "./cityParkTurf";
import { mountParkModels } from "./cityParkModels";
import { buildQ10PocketPark, medianPlantings, Q10_POCKET_PARK } from "./cityPocketPark";
import { AUTHORED_LOT_RESERVATIONS } from "./cityAuthoredSiteBounds";
import { makeCityTowerSkin } from "./cityTowerSkin";
import { FACADE_BAND_UV, type FacadeBandKind } from "./cityFacadeBands";
import { placeStreetProps } from "../testbus/openworld/simulation/streetPropsGlb";
import { buildCityStreetscape } from "./cityStreetscape";
import { districtFinishes } from "../testbus/openworld/simulation/q10-materials";
import { CURB_HEIGHT } from "../testbus/openworld/simulation/boarding";
import * as THREE from "three";
import { buildCityMesh, type CityMesh, type Part } from "./cityMesh";
import type { City, CityPropKind, CityRect } from "./cityGen";
import { SaigonBotanicalBatch } from "../testbus/openworld/world/foliageAndProps";
import { hasProp, placeStreetFurniture, propSize, type PropKind, type WorldPropPlacement } from "../khupho/world/streetFurniture";
import type { PooledLightSpec } from "../testbus/openworld/world/boardingHouse";
import { createGranitePlazaPBR, createRealTreeBarkPBR, createSaigonAsphaltPBR } from "../testbus/openworld/world/pbrTextures";
import { inRealWorld } from "./realWorldFootprint";
import { buildCitySurface, CITY_ASPHALT_TILE_METERS, CITY_SURFACE_CELL_METERS, partitionSidewalkPaving, q10ApronUV, type CitySurface, type SurfacePoint, type SurfaceTile } from "./citySurface";

/**
 * CẤY THÀNH PHỐ SAIGON VÀO MỘT SCENE CÓ SẴN.
 *
 * Hàm này chỉ làm một việc: biến `City` (dữ liệu quy hoạch) thành nội dung scene — mặt đường, bó
 * vỉa, vỉa hè, toà nhà, cây thật, cột đèn, đồ vỉa hè. Nó **không** tạo renderer, camera, đèn hay
 * bầu trời: những thứ đó thuộc về runtime đang chạy (`OpenWorldEngine` của `/testbus`, có
 * `AtmosphereSystem`), và đây chính là đường để thành phố được cấy vào runtime đó thay vì dựng một
 * engine thứ hai chất lượng thấp hơn.
 *
 * Cùng hàm này được `/saigon` dùng — nên hai nơi không bao giờ lệch chất lượng nhau.
 */

/** Side length of one streamed city mesh cell. Smaller cells improve frustum culling at the cost of more draw calls. */
export const CITY_CHUNK_METERS = 320;
export const CITY_DETAIL_CULL_METERS = 260;
export const CITY_PROP_CULL_METERS = 180;

/** Bounds and radius are in world meters. Squared comparison keeps the same
 * culled footprint without an expensive hypot for each chunk on every frame. */
export function cityChunkWithin(bounds: CityRect, x: number, z: number, radius: number): boolean {
  const dx = Math.max(bounds.x0 - x, 0, x - bounds.x1);
  const dz = Math.max(bounds.z0 - z, 0, z - bounds.z1);
  return radius >= 0 && dx * dx + dz * dz <= radius * radius;
}

/** Low-end tree LOD keeps the broadleaf silhouette while cutting density, leaf cards and shadow work. */
export function resolveCityTreeLod(software: boolean): { stride: number; leafCards: number; castTrunkShadow: boolean } {
  return software
    ? { stride: 2, leafCards: 12, castTrunkShadow: false }
    : { stride: 1, leafCards: 20, castTrunkShadow: true };
}

/** A value of 1 was historically used as a boolean "enable chunking" flag; keep it safe and useful. */
export function resolveCityChunkMeters(value?: number): number {
  if (value === undefined || !Number.isFinite(value)) return CITY_CHUNK_METERS;
  if (value === 0) return 0;
  return Math.max(96, value < 96 ? CITY_CHUNK_METERS : value);
}

export interface CityLayerOptions {
  meshData?: CityMesh;
  /** Máy chạy renderer phần mềm: hạ chi tiết như map chuẩn tự hạ. */
  software?: boolean;
  /** Chia ô để cull theo khung nhìn (mỗi ô một lệnh vẽ). */
  chunkMeters?: number;
  /** Outdoor parent used by OpenWorldEngine so the whole city is hidden while Room 6.07 is sealed. */
  parent?: THREE.Object3D;
  /** Existing OpenWorldEngine/core building footprints; city road surfaces must stop before these solids. */
  protectedSolidRects?: readonly CityRect[];
  coreAttached?: boolean;
  reserveVinfastShowroom?: boolean;
  /** The live traffic graph publishes its validated crossing shape, not a second list of coords. */
  prepareCrossings?: (surface: CitySurface) => readonly StreetCrossingGeometry[];
  onParkPropMounted?: (footprint: CityRect) => void;
  stageAsset?: StageCityAsset;
  canReflectCanal?: () => boolean;
  missionHouses?: boolean;
  onRescueHouseMounted?: (bounds: CityRect) => void;
  nativeBroadleaf?: readonly {tree:HoaHungTree;fallback:THREE.Object3D}[];
  nativeMissionLots?: readonly { slot: CityBuildingAssetSlot; legacy: readonly [THREE.Group, THREE.Group] }[];
}

export interface CityLayer {
  /** Every generated city mesh is grouped here for room-portal visibility and lifecycle ownership. */
  root: THREE.Group;
  surface: CitySurface;
  vinfastSiteReady: boolean;
  streetCrossingClearance: ReturnType<typeof planCrossingLandings> | undefined;
  rejectedUtilitySites: CityMesh["rejectedUtilitySites"];
  anchors: CityMesh["anchors"];
  /** Raised avenue islands also block the player in the OpenWorldEngine's collision pass. */
  medianSolids: CityMesh["medianSolids"];
  pedestrianAwnings: CityMesh["pedestrianAwnings"];
  /** Street-lamp pole bases are solid in the same collision pass as buildings and medians. */
  poleSolids: CityMesh["poleSolids"];
  /** Non-collidable scenery is still kept out of later street-name sign placement. */
  furniturePlacementBounds: readonly CityRect[];
  medianSegments: number;
  medianLengthM: number;
  /** Number of instanced batches after spatial chunking. */
  chunks: number;
  /** Updates distance LOD for small storefront / street-prop batches. */
  update(cameraX: number, cameraZ: number, nightFactor?: number, wetness?: number, waterTime?: number, rain?: number, sun?: THREE.Vector3): void;
  disposeBuildingAssets?(): void;
  disposeMetroAsset?(): void;
  disposeBroadleaf?(): void;
  disposeCanalReflection?(): void;
  trees: number;
  corridorTrees: number;
  furnitureModels: number;
  /** Uniform gió của bộ cây, cập nhật mỗi khung bằng `uTime.value = t`. */
  wind: { uTime: { value: number }; uWind: { value: number } } | null;
  /** Lamp locations registered with the OpenWorldEngine's shared day/night light pool. */
  lightSpecs: PooledLightSpec[];
}

export const addCityLayer = (scene: THREE.Scene, city: City, opts: CityLayerOptions = {}): CityLayer => {
  const chunkMeters = resolveCityChunkMeters(opts.chunkMeters);
  const SOFT_GL = Boolean(opts.software);
  const bridgeGrade=hasThiNgheGrade(city);
  const parkedBikeKinds = (["bike-cg125", "bike-supercub", "bike-pcx", "bike-bobber", "bike-fatboy"] as PropKind[])
    .filter(hasProp);
  const surface = buildCitySurface(city, {
    protectedSolids: opts.protectedSolidRects,
    coreAttached: opts.coreAttached,
  });
  const vinfastSiteReady = Boolean(opts.reserveVinfastShowroom && vinfastLotClear(city, surface, opts.protectedSolidRects ?? []));
  const skipTree = (x:number,z:number) => vinfastSiteReady && insideVinfastLot(x,z);
  const validatedCrossings=opts.prepareCrossings?.(surface);
  const streetCrossingClearance=validatedCrossings?planCrossingLandings(validatedCrossings,surface):undefined;
  const authoredFurnitureExclusions = [...AUTHORED_LOT_RESERVATIONS,
    Q10_POCKET_PARK,...(city.apartmentClearance?[city.apartmentClearance.parcel]:[])];
  const propProtection = [...(opts.protectedSolidRects??[]),...authoredFurnitureExclusions];
  const generatedProps=planGeneratedProps(city,surface,{
    crossings:streetCrossingClearance,protectedSolids:propProtection,
  });
  const streetscape = buildCityStreetscape(city, surface, {crossings:streetCrossingClearance,props:generatedProps,protectedSolids:propProtection});
  const buildingSlots = opts.missionHouses && opts.stageAsset && !opts.meshData
    ? selectMissionHouseSlots(city.buildings, surface, propProtection) : [];
  const meshData = opts.meshData ?? buildCityMesh(city, {
    ...(buildingSlots.length ? { buildingAssetLots: new Set(buildingSlots.map(s => s.building.id)) } : {}),
    surface,
    protectedSolidRects: opts.protectedSolidRects,
    streetCrossings:streetCrossingClearance,
    generatedProps,
    furnitureExclusions:[...authoredFurnitureExclusions,...streetscape.solids,
      ...streetscape.bins.map(bin=>bin.bounds),...streetscape.batterySites.map(site=>boundsAt(site.x,site.z,.95))],
  });
  const root = new THREE.Group();
  root.name = "saigon-procedural-city";
  (opts.parent ?? scene).add(root);
  const metroFallback = mountCityMetroConstruction(root, city.buildings, SOFT_GL, opts.stageAsset);
  const metroAsset = opts.stageAsset
    ? mountCityMetroQuixel(root, city.buildings, SOFT_GL, metroFallback, opts.stageAsset)
    : undefined;
  const parkSolids: CityRect[] = [];
  const furniturePlacementBounds: CityRect[] = [];
  let parkLampsMounted = false;
  const parkLampEmitters: THREE.MeshStandardMaterial[] = [];
  let parkContactMaterial: THREE.MeshBasicMaterial | null = null;
  let towerSkin: THREE.MeshStandardMaterial | null = null;
  let retailSignLight: THREE.MeshLambertMaterial | undefined;
  let shophouseMaterial: THREE.MeshLambertMaterial | null = null;
  const nightFacadeMaterials: THREE.MeshStandardMaterial[] = [];
  const sxSurroundings={value:0};
  const sxShopMaterial=new THREE.MeshStandardMaterial({color:"#ffffff",emissive:"#ffc37c",emissiveIntensity:0,roughness:.70});
  let cityRoadMaterial: THREE.MeshStandardMaterial | null = null;
  let sidewalkLandingMaterial: THREE.MeshStandardMaterial | null = null;
  let sidewalkApronMaterial: THREE.MeshStandardMaterial | null = null;
  let litFrontageMaterial: THREE.MeshStandardMaterial | null = null;
  let lampPoolMaterial: THREE.MeshBasicMaterial | null = null;
  const distanceCull: Array<{ mesh: THREE.InstancedMesh; bounds: CityRect; enter: number; leave: number }> = [];
  const shadowCull: Array<{ mesh: THREE.InstancedMesh; bounds: CityRect; maxDistance: number }> = [];
  let chunks = 0;
  let furnitureModels = 0;
  const furnitureDraws: Array<{mesh:THREE.InstancedMesh;center:THREE.Vector3;radius:number}> = [];
  const renderedBinBounds: CityRect[] = [];
  type ChunkMaterials = { materials?: THREE.Material | THREE.Material[]; castShadow?: boolean; receiveShadow?: boolean; distantFacade?: boolean };
  const nativeLots = opts.missionHouses ? opts.nativeMissionLots ?? [] : [];
  const generatedFallbacks = new Map<string, THREE.Group>();
  const fallbackGroups = new Map<string, THREE.Group | readonly THREE.Group[]>(
    nativeLots.map(({ slot, legacy }) => [slot.building.id, legacy]),
  );
  const chunkWithMissionFallback = (geometry: THREE.BufferGeometry, parts: Part[], meters: number,
    materials: ChunkMaterials) => {
    if (!buildingSlots.length) return addChunked(root, geometry, parts, meters, materials);
    const ordinary: Part[] = [], perLot = new Map<string, Part[]>();
    for (const part of parts) {
      const id = part.buildingAssetFallback;
      if (!id) { ordinary.push(part); continue; }
      const list = perLot.get(id) ?? [];
      list.push(part);
      perLot.set(id, list);
    }
    const chunks = addChunked(root, geometry, ordinary, meters, materials);
    for (const [id, list] of perLot) {
      let fallback = generatedFallbacks.get(id);
      if (!fallback) {
        fallback = new THREE.Group();
        fallback.name = `saigon-building-legacy:${id}`;
        generatedFallbacks.set(id, fallback);
        fallbackGroups.set(id, fallback);
        root.add(fallback);
      }
      chunks.push(...addChunked(fallback, geometry, list, meters, materials));
    }
    return chunks;
  };
  const addCityChunks = (
    geometry: THREE.BufferGeometry,
    parts: Part[],
    chunkOpts: ChunkMaterials = {},
  ) => {
    const result = chunkWithMissionFallback(geometry, parts, chunkMeters, chunkOpts);
    chunks += result.length;
    return result;
  };
  const addDistanceChunks = (
    geometry: THREE.BufferGeometry,
    parts: Part[],
    maxDistance: number,
    chunkOpts: ChunkMaterials = {},
    localChunk?: { meters: number; hysteresis: number },
  ) => {
    const result = localChunk
      ? chunkWithMissionFallback(geometry, parts, localChunk.meters, chunkOpts)
      : addCityChunks(geometry, parts, chunkOpts);
    if (localChunk) chunks += result.length;
    const hysteresis = localChunk?.hysteresis ?? 24;
    for (const mesh of result) {
      const bounds = mesh.userData.cityChunk?.bounds as CityRect | undefined;
      if (bounds) distanceCull.push({ mesh, bounds, enter: maxDistance - hysteresis, leave: maxDistance + hysteresis });
    }
    return result;
  };
  const addShadowChunks = (
    geometry: THREE.BufferGeometry,
    parts: Part[],
    maxDistance: number,
    chunkOpts: ChunkMaterials = {},
  ) => {
    const result = addCityChunks(geometry, parts, { ...chunkOpts, castShadow: false });
    for (const mesh of result) {
      const bounds = mesh.userData.cityChunk?.bounds as CityRect | undefined;
      if (bounds) shadowCull.push({ mesh, bounds, maxDistance });
    }
    return result;
  };
  /**
   * NỀN ĐẤT. Không có tấm này thì giữa các tuyến phố là **hố**: mặt phố chỉ là những dải hẹp, còn
   * khoảng trống giữa chúng chỉ có trời. Ở `/testbus`, tấm nền 880 m của vòng chân trời giả từng
   * che chỗ đó; khi thành phố được cấy vào thì tấm đó bị bỏ (nó nằm dưới cả thành phố), nên nền
   * phải do lớp thành phố tự mang theo — như bản `/saigon` cũ vẫn làm. Keep it close to the
   * playable frame instead of a 9 km slab, so open ground has legible texture scale and the city
   * does not sit on an enormous featureless horizon plane.
   */
  const riverBounds = city.water.find(({id}) => id === SAIGON_RIVER_ID);
  const riverView = riverBounds ? mountCityRiverView(root, riverBounds, SOFT_GL) : undefined;
  const canalBounds = city.water.find(({id}) => id === THI_NGHE_WATER_ID);
  const canalView = canalBounds ? mountThiNgheWater(root, canalBounds, opts.canReflectCanal) : undefined;
  const groundWidth = city.frame.x1 - city.frame.x0 + 320;
  const groundDepth = city.frame.z1 - city.frame.z0 + 320;
  const groundTexture = makeCityVacantGroundTexture(groundWidth, groundDepth, SOFT_GL);
  const groundX=(city.frame.x0+city.frame.x1)/2, groundZ=(city.frame.z0+city.frame.z1)/2;
  const groundGeometry=()=>{
    if(!city.apartmentClearance && !riverBounds)return new THREE.PlaneGeometry(groundWidth,groundDepth);
    const bounds={x0:groundX-groundWidth/2,x1:groundX+groundWidth/2,z0:groundZ-groundDepth/2,z1:groundZ+groundDepth/2};
    const position:number[]=[],uv:number[]=[];
    let patches = riverBounds ? residenceRectOutsideHole(bounds,riverBounds) : [bounds];
    if (city.apartmentClearance) patches = patches.flatMap(rect => residenceRectOutsideHole(rect,RESIDENCE_GARAGE.ramp));
    for(const r of patches)
      for(const [x,z] of [[r.x0,r.z1],[r.x1,r.z1],[r.x1,r.z0],[r.x0,r.z1],[r.x1,r.z0],[r.x0,r.z0]]){
        position.push(x-groundX,groundZ-z,0);
        uv.push((x-bounds.x0)/groundWidth,(bounds.z1-z)/groundDepth);
      }
    const g=new THREE.BufferGeometry();
    g.setAttribute("position",new THREE.Float32BufferAttribute(position,3));
    g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
    g.computeVertexNormals();
    return g;
  };
  const ground = new THREE.Mesh(
    groundGeometry(),
    new THREE.MeshStandardMaterial({
      map: groundTexture,
      roughness: 1,
      metalness: 0,
      // The dirt stays grounded at night without the old grey self-lit carpet.
      emissive: "#2f261d",
      emissiveIntensity: 0.22,
    }),
  );
  ground.name = "city-ground";
  ground.rotation.x = -Math.PI / 2;
  ground.position.x = (city.frame.x0 + city.frame.x1) / 2;
  ground.position.z = (city.frame.z0 + city.frame.z1) / 2;
  ground.position.y = -0.12;
  ground.receiveShadow = false;
  root.add(ground);

const gableGeometry = (): THREE.BufferGeometry => {
  const g = new THREE.BufferGeometry();
  // 6 đỉnh: hai tam giác đầu hồi + bốn đỉnh mái dốc
  const v = new Float32Array([
    // mặt dốc nam (z = -0.5 → sống nóc z = 0)
    -0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 1, 0,
    -0.5, 0, -0.5, 0.5, 1, 0, -0.5, 1, 0,
    // mặt dốc bắc
    0.5, 0, 0.5, -0.5, 0, 0.5, -0.5, 1, 0,
    0.5, 0, 0.5, -0.5, 1, 0, 0.5, 1, 0,
    // đầu hồi
    0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 1, 0,
    -0.5, 0, 0.5, -0.5, 0, -0.5, -0.5, 1, 0,
  ]);
  g.setAttribute("position", new THREE.BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
};

const addInstanced = (
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  parts: Part[],
  materials?: THREE.Material | THREE.Material[],
) => {
  if (!parts.length) return null;
  const mat = materials ?? new THREE.MeshLambertMaterial({ vertexColors: false });
  const mesh = new THREE.InstancedMesh(geometry, mat, parts.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const color = new THREE.Color();
  parts.forEach((p, i) => {
    // Thứ tự quay: X (bánh xe nằm ngang) → Z (dây võng) → Y (hướng phố).
    e.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0, "YZX");
    q.setFromEuler(e);
    pos.set(p.x, p.y, p.z);
    scale.set(p.sx, p.sy, p.sz);
    m.compose(pos, q, scale);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, color.set(p.color));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = true;
  mesh.computeBoundingSphere();
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
};

const tiledSurface = (m: THREE.Material, tileMeters = 3.2): THREE.Material => {
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <uv_vertex>",
      `#include <uv_vertex>
      #ifdef USE_INSTANCING
        float sX = length(instanceMatrix[0].xyz);
        float sY = length(instanceMatrix[1].xyz);
        float sZ = length(instanceMatrix[2].xyz);
        vec2 dims = abs(normal.y) > 0.5 ? vec2(sZ, sX) : (abs(normal.x) > 0.5 ? vec2(sZ, sY) : vec2(sX, sY));
        vec2 cityTileRepeat = max(vec2(1.0), dims / ${tileMeters.toFixed(2)});
        #ifdef USE_MAP
          vMapUv *= cityTileRepeat;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv *= cityTileRepeat;
        #endif
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv *= cityTileRepeat;
        #endif
      #endif`,
    );
  };
  m.customProgramCacheKey = () => `city-tiled-${tileMeters.toFixed(2)}`;
  return m;
};

function parkGroundFalloff(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const falloff = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
  falloff.addColorStop(0, "rgba(255,255,255,0.92)");
  falloff.addColorStop(0.45, "rgba(255,255,255,0.38)");
  falloff.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = falloff;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

/** Seamless, deterministic urban ground grain with a 16 m tile for eye-level readability. */
function makeCityGroundTexture(widthM: number, depthM: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#55544a";
    ctx.fillRect(0, 0, size, size);

    let state = 0x51a60f;
    const random = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 0x1_0000_0000;
    };
    const wrappedMottle = (cx: number, cy: number, rx: number, ry: number, rgb: string, alpha: number) => {
      const xs = [0, ...(cx - rx < 0 ? [size] : []), ...(cx + rx > size ? [-size] : [])];
      const ys = [0, ...(cy - ry < 0 ? [size] : []), ...(cy + ry > size ? [-size] : [])];
      for (const dx of xs) for (const dy of ys) {
        ctx.save();
        ctx.translate(cx + dx, cy + dy);
        ctx.scale(rx, ry);
        const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        gradient.addColorStop(0, `rgba(${rgb},${alpha})`);
        gradient.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = gradient;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
      }
    };

    // Integer-frequency harmonics tile cleanly; keep this in albedo to avoid another full-screen normal pass.
    const pixels = ctx.createImageData(size, size);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const u = (x / size) * Math.PI * 2;
        const v = (y / size) * Math.PI * 2;
        const broad = Math.sin(u * 3 + Math.cos(v * 2)) * 4.5 + Math.cos(v * 4 - u) * 3.2;
        const medium = Math.sin(u * 19 + v * 11) * 2.4 + Math.cos(v * 23 - u * 7) * 1.8;
        const fine = Math.sin(u * 173 + v * 97) * 4.2 + Math.cos(v * 211 - u * 137) * 2.6;
        const value = broad + medium + fine;
        const index = (y * size + x) * 4;
        pixels.data[index] = Math.max(0, Math.min(255, 98 + value));
        pixels.data[index + 1] = Math.max(0, Math.min(255, 97 + value));
        pixels.data[index + 2] = Math.max(0, Math.min(255, 83 + value * 0.88));
        pixels.data[index + 3] = 255;
      }
    }
    ctx.putImageData(pixels, 0, 0);
    // Broad mottling and visible fine grain keep the base from reading as a flat grey sheet.
    for (let i = 0; i < 58; i += 1) {
      const light = random() > 0.47;
      wrappedMottle(
        random() * size,
        random() * size,
        48 + random() * 115,
        42 + random() * 105,
        light ? "143,132,101" : "29,36,31",
        0.07 + random() * 0.07,
      );
    }
    for (let i = 0; i < 1200; i += 1) {
      const x = random() * size;
      const y = random() * size;
      const radius = 0.7 + random() * 2.8;
      const light = random() > 0.5;
      wrappedMottle(x, y, radius, radius * (0.65 + random() * 0.7), light ? "180,166,127" : "24,30,27", 0.12);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(widthM / 16, depthM / 16);
  texture.anisotropy = 4;
  return texture;
}

const addChunked = (
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  parts: Part[],
  chunkMeters: number,
  opts: { materials?: THREE.Material | THREE.Material[]; castShadow?: boolean; receiveShadow?: boolean; distantFacade?: boolean } = {},
) => {
  if (!parts.length) return [] as THREE.InstancedMesh[];
  const create = (list: Part[]) => addInstanced(parent, opts.distantFacade
    ? withDistantFacadeData(geometry,list)
    : geometry,list,opts.materials);
  if (chunkMeters <= 0) {
    const mesh = create(parts);
    if (!mesh) return [];
    mesh.castShadow = opts.castShadow ?? true;
    mesh.receiveShadow = opts.receiveShadow ?? true;
    return [mesh];
  }
  const buckets = new Map<string, Part[]>();
  for (const p of parts) {
    const key = `${Math.floor(p.x / chunkMeters)}|${Math.floor(p.z / chunkMeters)}`;
    const list = buckets.get(key);
    if (list) list.push(p);
    else buckets.set(key, [p]);
  }
  const out: THREE.InstancedMesh[] = [];
  for (const [key, list] of buckets) {
    const mesh = create(list);
    if (!mesh) continue;
    mesh.castShadow = opts.castShadow ?? true;
    mesh.receiveShadow = opts.receiveShadow ?? true;
    const [cellX, cellZ] = key.split("|").map(Number);
    const bounds = list.reduce(
      (acc, part) => {
        const c = Math.abs(Math.cos(part.ry ?? 0));
        const sn = Math.abs(Math.sin(part.ry ?? 0));
        const hx = (c * part.sx + sn * part.sz) / 2;
        const hz = (sn * part.sx + c * part.sz) / 2;
        return {
          x0: Math.min(acc.x0, part.x - hx),
          x1: Math.max(acc.x1, part.x + hx),
          z0: Math.min(acc.z0, part.z - hz),
          z1: Math.max(acc.z1, part.z + hz),
        };
      },
      { x0: Number.POSITIVE_INFINITY, x1: Number.NEGATIVE_INFINITY, z0: Number.POSITIVE_INFINITY, z1: Number.NEGATIVE_INFINITY },
    );
    mesh.userData.cityChunk = {
      x: (cellX + 0.5) * chunkMeters,
      z: (cellZ + 0.5) * chunkMeters,
      bounds,
    };
    out.push(mesh);
  }
  return out;
};

    const cube = new THREE.BoxGeometry(1, 1, 1);
    cube.translate(0, 0.5, 0);
    const facadeCube = new THREE.BoxGeometry(1, 1, 1);
    facadeCube.translate(0, 0.5, 0);
    // BoxGeometry has one group per face. Reorder its 6-index face groups into one shared wall group
    // (±X, ±Z) and one roof group (±Y): 2 draw calls per material bucket instead of 6.
    const facadeIndex = facadeCube.getIndex();
    if (facadeIndex) {
      const source = Array.from(facadeIndex.array);
      const faceOrder = [0, 1, 4, 5, 2, 3];
      facadeCube.setIndex(faceOrder.flatMap((face) => source.slice(face * 6, (face + 1) * 6)));
      facadeCube.clearGroups();
      facadeCube.addGroup(0, 24, 0);
      facadeCube.addGroup(24, 12, 1);
    }
    const prism = new THREE.CylinderGeometry(1, 1, 1, 8);
    prism.translate(0, 0.5, 0);
    prism.rotateY(Math.PI / 8);

    // Mặt đứng có cửa sổ, mái có vân: hộp nhà đọc ra toà nhà.
    /**
     * Sửa UV theo kích thước THẬT của từng instance để texture vật liệu phủ theo nhịp tường, không
     * kéo một ảnh scan lên cả khối nhà cao. Cửa sổ được dựng thành hình học riêng trong cityMesh.
     */
    const facadeUvPatch = (m: THREE.MeshStandardMaterial) => {
      m.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace(
            "#include <common>",
            `#include <common>
          float facadePitch(float size, float tile) { return max(1.0, floor(size / tile + 0.5)); }`,
          )
          .replace(
            "#include <uv_vertex>",
            `#include <uv_vertex>
          #ifdef USE_INSTANCING
            float fSX = length(instanceMatrix[0].xyz);
            float fSY = length(instanceMatrix[1].xyz);
            float fSZ = length(instanceMatrix[2].xyz);
            float fU = abs(normal.x) > 0.5 ? fSZ : fSX;
            vMapUv *= vec2(facadePitch(fU, 4.2), facadePitch(fSY, 3.6));
          #endif`,
          );
      };
      return m;
    };
    const newRoofMap=new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}assets/saigon/textures/skyline-terrace.webp`);
    newRoofMap.colorSpace=THREE.SRGBColorSpace;
    newRoofMap.wrapS=newRoofMap.wrapT=THREE.RepeatWrapping;
    newRoofMap.anisotropy=SOFT_GL?1:4;
    const roofMat = new THREE.MeshLambertMaterial({ map: newRoofMap });
    // BoxGeometry có 6 nhóm mặt: +x, -x, +y, -y, +z, -z
    // Keep the scanned wall palette restrained and assign it by neighborhood-sized cells rather
    // than per building. This avoids the patchwork color noise of randomly mixed facade finishes.
    const facadeVariants = [
      "beige_wall_001",
      "grey_plaster_02",
      "clay_plaster",
      "painted_worn_brick",
    ];
    const facadeLoader = new THREE.TextureLoader();
    // One resident atlas for both tiers. Delay the blend until it has decoded, so a slow
    // response never paints uninitialised black windows over the fully usable wall mass.
    const farFacadeReady = { value: 0 };
    const shophouseAtlas = meshData.facadePanels.length
      ? facadeLoader.load(`${import.meta.env.BASE_URL}assets/saigon/textures/q10-shophouses-albedo.webp`, () => { farFacadeReady.value = 1; })
      : null;
    if (shophouseAtlas) {
      shophouseAtlas.colorSpace = THREE.SRGBColorSpace;
      shophouseAtlas.anisotropy = SOFT_GL ? 1 : 4;
    }
    const facadeMaps = (id: string, suffix: "map" | "normal" | "rough") => {
      const texture = facadeLoader.load(`/assets/testbus/ow/images/q1/${id}-${suffix}.webp`);
      texture.colorSpace = suffix === "map" ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = 4;
      return texture;
    };
    const facadeMats = facadeVariants.map((id) => {
      const map = facadeMaps(id, "map");
      const material = facadeUvPatch(new THREE.MeshStandardMaterial({
        map,
        normalMap: SOFT_GL ? null : facadeMaps(id, "normal"),
        roughnessMap: SOFT_GL ? null : facadeMaps(id, "rough"),
        roughness: 0.9,
        metalness: 0.02,
        envMapIntensity: 0.85,
        // Keep the scanned plaster readable under the night exposure even on software renderers,
        // where the shared engine deliberately disables real-time outdoor point lights.
        emissive: "#746a60",
        emissiveMap: map,
        emissiveIntensity: 0,
      }));
      if(shophouseAtlas)addDistantFacadeLayer(material,shophouseAtlas,farFacadeReady);
      if(city.apartmentClearance)addSongXanhFacadeBounce(material,sxSurroundings);
      nightFacadeMaterials.push(material);
      return material;
    });
    const buckets: Part[][] = facadeVariants.map(() => []);
    const hF = (n: number) => {
      const v = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
      return v - Math.floor(v);
    };
    for (const p of meshData.boxes) {
      const cellX = Math.floor(p.x / 160);
      const cellZ = Math.floor(p.z / 160);
      const b = Math.min(facadeVariants.length - 1, Math.floor(hF(cellX * 31.7 + cellZ * 97.3) * facadeVariants.length));
      buckets[b].push(p);
    }
    buckets.forEach((parts, i) => {
      if (!parts.length) return;
      const m = facadeMats[i];
      addShadowChunks(facadeCube, parts, CITY_DETAIL_CULL_METERS + 80, {
        materials: [m, roofMat], receiveShadow: true, distantFacade: Boolean(shophouseAtlas),
      });
    });
    // The outlook from Sông Xanh uses shared scans, true geometric glazing and a low-cost
    // south backdrop. No collision, navigable streets or river geometry is added by the backdrop.
    const concreteMap=new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}assets/saigon/textures/skyline-concrete.webp`);
    concreteMap.colorSpace=THREE.SRGBColorSpace;
    concreteMap.wrapS=concreteMap.wrapT=THREE.RepeatWrapping;
    concreteMap.anisotropy=SOFT_GL?1:4;
    const skylineConcrete=facadeUvPatch(new THREE.MeshStandardMaterial({map:concreteMap,color:"#f5f0e6",roughness:.89,metalness:.01,emissive:"#5a544d",emissiveIntensity:0}));
    if(city.apartmentClearance)addSongXanhFacadeBounce(skylineConcrete,sxSurroundings);
    nightFacadeMaterials.push(skylineConcrete);
    const windowGlass=new THREE.MeshStandardMaterial({color:"#cad5db",roughness:.26,metalness:.44,envMapIntensity:.73});
    const trimMat=new THREE.MeshLambertMaterial();
    addShadowChunks(facadeCube,meshData.southSkyline.walls,CITY_DETAIL_CULL_METERS+80,{materials:[skylineConcrete,roofMat],receiveShadow:true});
    addCityChunks(cube,meshData.southSkyline.windows,{materials:windowGlass,castShadow:false});
    addCityChunks(cube,meshData.southSkyline.trims,{materials:trimMat,castShadow:false});
    addCityChunks(cube,meshData.southSkyline.roofs,{materials:roofMat,castShadow:false});
    if(opts.reserveVinfastShowroom) mountSouthBackdrop(root,city,skylineConcrete,roofMat);
    if (shophouseAtlas) {
      const atlas = shophouseAtlas;
      shophouseMaterial = new THREE.MeshLambertMaterial({
        map: atlas, emissiveMap: atlas, emissive: "#5d554b", emissiveIntensity: 0,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      });
      if(city.apartmentClearance)addSongXanhFacadeBounce(shophouseMaterial,sxSurroundings);
      const byRegion = new Map<number, typeof meshData.facadePanels>();
      const kinds: FacadeBandKind[] = ["full", "ground", "upper"];
      for (const panel of meshData.facadePanels) {
        const region = panel.tile * kinds.length + kinds.indexOf(panel.band);
        const batch = byRegion.get(region);
        if (batch) batch.push(panel);
        else byRegion.set(region, [panel]);
      }
      for (const [region, panels] of byRegion) {
        const tile = Math.floor(region / kinds.length);
        const [v0, v1] = FACADE_BAND_UV[kinds[region % kinds.length]];
        const geo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
        const uv = geo.getAttribute("uv");
        // Keep UVs inside the atlas cell, including when sampling just the upper story.
        for (let i = 0; i < uv.count; i += 1) uv.setXY(i,
          (tile % 3 + 0.014 + uv.getX(i) * 0.972) / 3,
          (1 - Math.floor(tile / 3) + 0.014 + (v0 + uv.getY(i) * (v1 - v0)) * 0.972) / 2);
        addDistanceChunks(geo, panels, 265, { materials: shophouseMaterial, receiveShadow: true });
      }
    }
    if (meshData.retailBays.length) {
      // Fetch the one bounded atlas off the critical path. Publish it through the same
      // GPU prep queue as other city assets; neutral backing panels work before upload.
      new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}assets/saigon/textures/q10-retail-frontages.webp`, (map) => {
        if (!root.parent) { map.dispose(); return; }
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = SOFT_GL ? 1 : 4;
        const material = new THREE.MeshLambertMaterial({ map, vertexColors:true, emissiveMap: map, emissive: "#a99b83", emissiveIntensity: .10 });
        const geometry = buildCityRetailSurfaceGeometry(meshData.retailBays.flatMap((bay) => [bay.sign,bay.display]));
        const signs = new THREE.Mesh(geometry, material);
        signs.name = "q10-retail-signs";
        signs.receiveShadow = true;
        const dispose = () => { geometry.dispose(); material.dispose(); map.dispose(); };
        const publish = () => {
          if (root.parent) {
            retailSignLight = material;
            root.add(signs);
          } else dispose();
        };
        if (opts.stageAsset) opts.stageAsset(signs, publish, dispose);
        else publish();
      });
    }
    // Shallow street-facing geometry shades the textured panels without multiplying materials.
    addDistanceChunks(cube, meshData.corridorFrontage, 160, {
      materials: new THREE.MeshStandardMaterial({roughness: .88, metalness: .03}),
      castShadow: false, receiveShadow: true,
    });
    // Đường, hè, nước, sân, vật thể: màu phẳng. Dán vân cửa sổ lên mặt đường là biến phố thành
    // một tấm lưới đen (lỗi nhìn thấy ngay ở khung ngang tầm mắt).
    // Mặt đường/sân/nước chỉ nhận bóng: cho 30 000 tấm phẳng ném bóng là tiền mất tật mang.
    // MẶT ĐƯỜNG LẤY TỪ MAP CHUẨN. `survey/map.webp` (+ normal, + rough) là bộ quét nhựa đường thật
    // mà phố Lý Thái Tổ của `/testbus` dùng. Trước đây mặt đường thành phố chỉ là màu phẳng
    // `#5a5964`; giờ nó là cùng một vật liệu với map chuẩn, nên chỗ giáp ranh không còn "đổi chất".
    // Máy chạy renderer phần mềm (SwiftShader/llvmpipe) vẫn giữ albedo nhưng bỏ normal/roughness: nhựa đường có normal map
    // phủ toàn màn hình làm khung hình trong sandbox rớt tới mức không chụp nổi ảnh (đã đo: quá 150 s
    // cho một khung). Trên GPU thật thì bật — cùng cách map chuẩn tự hạ chi tiết khi gặp software.

    const ROAD_COLORS = new Set(["#5a5964", "#605e6b"]);
    const PAVEMENT_COLORS = new Set(["#8e8b86", "#b6ab97"]);
    const PARK_GROUND_COLOR = "#6f8259";
    const DECK_COLOR = "#6c6a63";
    // Streets and their side paths use the same clipped polygon plan. Keep the intentionally
    // separate park paths, but do not draw the older sidewalk slabs over street junctions.
    const pavementParts = meshData.flat.filter((p) => p.color === "#b6ab97");
    const parkGroundParts = meshData.flat
      .filter((p) => p.color === PARK_GROUND_COLOR)
      .map((p) => ({ ...p, color: "#ffffff" }));
    const deckParts = meshData.flat
      .filter((p) => p.color === DECK_COLOR)
      // Structural deck sits under the asphalt, not as a grey slab on top of the lane.
      .map((p) => ({ ...p, y: -0.17, sy: 0.16, color: "#ffffff" }));
    const otherFlat = meshData.flat.filter((p) =>
      p.waterId !== SAIGON_RIVER_ID && p.waterId !== THI_NGHE_WATER_ID && !(p.color && (ROAD_COLORS.has(p.color) || PAVEMENT_COLORS.has(p.color)
        || p.color === PARK_GROUND_COLOR || p.color === DECK_COLOR)),
    ).map((p) => p.color === "#12414d" ? { ...p, y: -0.20, sy: 0.14 } : p);
    // Keep the same tint, weather shader and wet response as the authored boulevards.
    // The generated mesh already carries world UVs, so don't multiply the texture repeat twice.
    const roadMat = createSaigonAsphaltPBR(1, 1);
    if (SOFT_GL) {
      roadMat.normalMap = null;
      roadMat.roughnessMap = null;
    }
    cityRoadMaterial = roadMat;
    const addSurface = (
      kind: keyof SurfaceTile, material: THREE.Material, pitch: number, elevation: number,
      paving?: "landing" | "street",
    ) => {
      // Coalesce several tessellation cells into a render chunk. Vertex positions remain absolute.
      const data = new Map<string, { pos: number[]; uv: number[] }>();
      for (const [key, tile] of surface.tiles) {
        const [x, z] = key.split(":").map(Number);
        const renderCell = chunkMeters > 0
          ? `${Math.floor(x * CITY_SURFACE_CELL_METERS / chunkMeters)}:${Math.floor(z * CITY_SURFACE_CELL_METERS / chunkMeters)}`
          : "all";
        const chunk = data.get(renderCell) ?? { pos: [], uv: [] };
        data.set(renderCell, chunk);
        const polygons = paving ? tile[kind].flatMap((p)=>partitionSidewalkPaving(p)[paving]) : tile[kind];
        const appendFan=(polygon:readonly SurfacePoint[],groundY:(x:number,z:number)=>number,raised=false)=>{
          for (let i = 1; i + 1 < polygon.length; i += 1) {
            // A counterclockwise polygon in XZ faces down. Reverse the fan for an upward normal.
            for (const [px, pz] of [polygon[0], polygon[i + 1], polygon[i]]) {
              chunk.pos.push(px, groundY(px,pz)+(raised?thiNgheDeckGrade(pz):0), pz);
              if (paving === "landing") {
                // Last TestBus sidewalk segment: x=62..128, 16 horizontal repeats and
                // 10 across 4.4 m. Carry that phase into the new landing.
                const southEdge = pz < -76 ? -82 : -65.6;
                chunk.uv.push((px - 62) * 16 / 66, (southEdge - pz) * 10 / 4.4);
              } else if (paving === "street") chunk.uv.push(...q10ApronUV(px, pz));
              else chunk.uv.push(px / pitch, pz / pitch);
            }
          }
        };
        const append=(polygon:readonly SurfacePoint[],groundY:(x:number,z:number)=>number)=>{
          const strips=bridgeGrade?splitThiNghePavement(polygon):undefined;
          if(!strips){appendFan(polygon,groundY);return;}
          for(const strip of strips)appendFan(strip.points,groundY,strip.raised);
        };
        for(const polygon of polygons){
          if(kind==="sidewalk" && streetCrossingClearance?.landings.length){
            const {flat,ramps}=streetCrossingClearance.splitSidewalk(polygon);
            for(const piece of flat)append(piece,()=>elevation);
            for(const {poly,landing} of ramps)append(poly,(px,pz)=>.004+(elevation-.004)*landingLevel(landing,px,pz));
          } else append(polygon,()=>elevation);
        }
      }
      for (const { pos, uv } of data.values()) {
        if (!pos.length) continue;
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        const mesh = new THREE.Mesh(geometry, material);
        mesh.name = paving === "landing" ? "saigon-sidewalk-landing" : `saigon-${kind}`;
        mesh.receiveShadow = !SOFT_GL;
        root.add(mesh);
        chunks += 1;
      }
    };
    addSurface("asphalt", roadMat, CITY_ASPHALT_TILE_METERS, 0.001);
    // Physical centre islands: a raised concrete kerb around one narrow planted strip, kept in the
    // 1.2 m reserve already taken from the avenue's directional traffic width.
    addCityChunks(cube, meshData.medians, {
      materials: new THREE.MeshLambertMaterial({ color: "#ffffff" }),
      castShadow: false,
    });
    // Keep neutral slabs on park paths and bridge structures, not on street sidewalks.
    const slabTex = new THREE.TextureLoader().load("/assets/testbus/ow/images/drive-look/slab-map.webp");
    slabTex.colorSpace = THREE.SRGBColorSpace;
    slabTex.wrapS = THREE.RepeatWrapping;
    slabTex.wrapT = THREE.RepeatWrapping;
    slabTex.anisotropy = 4;
    const slabMat = tiledSurface(new THREE.MeshLambertMaterial({ map: slabTex, color: "#cfcdc4" }), 1.2);
    // Courtyard/park ground and bridge decks used to share the flat-color batch with water and
    // painted markings. Give these walkable land surfaces their own world-scaled textures.
    const parkTexture = makeCityGroundTexture(16, 16);
    const parkMat = tiledSurface(new THREE.MeshStandardMaterial({
      map: parkTexture,
      roughness: 1,
      emissive: "#49473f",
      emissiveMap: parkTexture,
      emissiveIntensity: 0.62,
    }), 16);
    const addClippedGround=(parts:Part[],material:THREE.Material,name:string,pitch:number)=>{
      const batches=new Map<string,{vertices:number[];uv:number[]}>();
      for(const p of parts){
        const key=chunkMeters>0?`${Math.floor(p.x/chunkMeters)}:${Math.floor(p.z/chunkMeters)}`:"all";
        const data=batches.get(key)??{vertices:[],uv:[]};
        const polygons=surface.clipGroundOverlay({x0:p.x-p.sx/2,x1:p.x+p.sx/2,z0:p.z-p.sz/2,z1:p.z+p.sz/2});
        for(const polygon of polygons)for(let i=1;i+1<polygon.length;i++){
          for(const [x,z] of [polygon[0],polygon[i+1],polygon[i]]){
            data.vertices.push(x,p.y+p.sy,z);
            data.uv.push(x/pitch,z/pitch);
          }
        }
        batches.set(key,data);
      }
      for(const {vertices,uv} of batches.values()){
        if(!vertices.length)continue;
        const geometry=new THREE.BufferGeometry();
        geometry.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));
        geometry.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        const mesh=new THREE.Mesh(geometry,material);
        mesh.name=name;
        mesh.receiveShadow=!SOFT_GL;
        root.add(mesh);
        chunks++;
      }
    };
    const park = buildQ10PocketPark(city, surface);
    const parkLights: PooledLightSpec[] = park.models.filter(({ kind }) => kind === "street-lamp")
      .map(({ x, z, yaw }) => ({
        x: x + Math.sin(yaw) * 0.37, y: 3.5, z: z + Math.cos(yaw) * 0.37,
        color: 0xffefd9, distance: 15, decay: 2, intensity: 0,
      }));
    // Software mode disables the shared outdoor light pool. Reuse one nearby lamp
    // there rather than placing a colorless light decal over the turf.
    const parkFallbackLight = SOFT_GL && parkLights.length ? new THREE.PointLight(0xffefd9, 0, 15, 2) : null;
    if (parkFallbackLight) {
      parkFallbackLight.name = "saigon-q10-software-lamp";
      parkFallbackLight.visible = false;
      root.add(parkFallbackLight);
    }
    parkSolids.push(...park.solids);
    if (park.lawn.length) {
      const grassMap = (file: string, color: boolean) => {
        const tex = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}assets/saigon/park/${file}.webp`);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = SOFT_GL ? 2 : 8;
        if (color) tex.colorSpace = THREE.SRGBColorSpace;
        return tex;
      };
      const turfMap = grassMap("lawn-color", true);
      const lawn = new THREE.MeshStandardMaterial({
        color: "#98ac85", map: turfMap,
        normalMap: SOFT_GL ? null : grassMap("lawn-normal", false), normalScale: new THREE.Vector2(0.58, 0.58),
        roughness: 0.98,
      });
      lawn.customProgramCacheKey = () => "q10-varied-turf-v2";
      lawn.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 lawnPosition;")
          .replace("#include <begin_vertex>", "#include <begin_vertex>\nlawnPosition = position.xz;");
        shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 lawnPosition;")
          .replace("#include <map_fragment>", `#include <map_fragment>
            float x = lawnPosition.x, z = lawnPosition.y;
            float turfVariation = 0.5 + 0.5 * sin(x * .58 + z * .29 + sin(z * .82) * 1.3)
              * sin(z * .97 - x * .24 + sin(x * .61));
            float sweep = sin(x * 2.35 - z * .93) * sin(z * 2.24 + x * .51);
            vec3 shade = mix(vec3(1.05, .94, .83), vec3(.88, 1.01, .82), smoothstep(.14, .86, turfVariation));
            diffuseColor.rgb *= shade * (.97 + sweep * .053);
          `);
      };
      addClippedGround(park.lawn, lawn, "saigon-q10-pocket-park-lawn", 1.05);
      const gardenStone = new THREE.MeshStandardMaterial({map: slabTex,color:"#b4aa91",roughness:0.85});
      const curvedEdging = new THREE.MeshStandardMaterial({color:"#807764",roughness:0.94});
      const bedSoil = new THREE.MeshStandardMaterial({map:parkTexture,color:"#58442f",roughness:1});
      const layParkPolygons = (pieces: readonly (readonly SurfacePoint[])[], height: number, material: THREE.Material, name: string, pitch: number) => {
        const pos: number[] = [], uv: number[] = [];
        for (const poly of pieces) for (const q of surface.clipGroundPolygon([...poly])) {
          for (let i = 1; i + 1 < q.length; i++) for (const [x,z] of [q[0], q[i+1], q[i]]) {
            pos.push(x,height,z);
            uv.push(x/pitch,z/pitch);
          }
        }
        if (!pos.length) return;
        const g = new THREE.BufferGeometry();
        g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
        g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
        g.computeVertexNormals();
        const mesh = new THREE.Mesh(g,material);
        mesh.name = name;
        mesh.receiveShadow = !SOFT_GL;
        root.add(mesh);
        chunks++;
      };
      layParkPolygons(park.beds, 0.063, bedSoil, "saigon-q10-pocket-park-beds", 3.4);
      const playRubber = new THREE.MeshStandardMaterial({map:parkTexture,color:"#ae6456",roughness:1});
      layParkPolygons(park.playSurface, 0.071, playRubber, "saigon-q10-play-surface", 1.1);
      layParkPolygons(park.edging, 0.078, curvedEdging, "saigon-q10-pocket-park-edge", 2);
      layParkPolygons(park.paths, 0.09, gardenStone, "saigon-q10-pocket-park-paths", 1.15);
      // Close curved blades sit over a sparse mid-distance layer and the existing turf texture.
      // Shrinking about each tuft's root hides transitions without costly transparency or wind.
      const profile = parkTurfProfile(SOFT_GL);
      const { base, detail } = planParkTurf(Q10_POCKET_PARK, [...park.edging, ...park.beds, ...park.playSurface], surface, SOFT_GL);
      const addTurf = (parts: Part[], geometry: THREE.BufferGeometry, fade: readonly [number, number], name: string) => {
        const material = new THREE.MeshLambertMaterial({
          side: THREE.DoubleSide, vertexColors: true,
        });
        material.customProgramCacheKey = () => `park-turf-${fade.join("-")}`;
        material.onBeforeCompile = (shader) => {
          shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
            vec2 origin = (modelMatrix * instanceMatrix[3]).xz;
            float keep = 1.0 - smoothstep(${fade[0].toFixed(1)}, ${fade[1].toFixed(1)}, distance(origin, cameraPosition.xz));
            transformed *= keep;
          `);
        };
        const groundCell = { meters: PARK_TURF_CELL_METERS, hysteresis: 0 };
        for (const batch of addDistanceChunks(geometry, parts, fade[1], {
          materials: material, castShadow: false, receiveShadow: !SOFT_GL,
        }, groundCell)) {
          batch.name = name;
          batch.visible = false;
        }
      };
      addTurf(base, parkTurfGeometry(3, false), profile.baseFade, "saigon-q10-turf-base");
      addTurf(detail, parkTurfGeometry(profile.blades, true), profile.detailFade, "saigon-q10-turf-detail");
      const parkModels = new THREE.Group();
      parkModels.name = "saigon-q10-park-models";
      root.add(parkModels);
      void mountParkModels(parkModels, park.models, SOFT_GL, parkLampEmitters, ({ kind, collider }) => {
        if (kind === "street-lamp") parkLampsMounted = true;
        if (collider) opts.onParkPropMounted?.(collider);
      });
      const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
      const lightTexture = parkGroundFalloff();
      parkContactMaterial = new THREE.MeshBasicMaterial({
        color: "#24291e", map: lightTexture, transparent: true, depthWrite: false, opacity: 0.36,
        polygonOffset: true, polygonOffsetFactor: -1,
      });
      addDistanceChunks(plane, [
        ...park.trees.map(({ x, z, scale }) =>
          ({ x, z, y: 0.058, sx: 2.9 * scale, sz: 2.2 * scale, sy: 1, color: "#ffffff" })),
        ...park.models.map(({ x, y, z, kind }) => ({
          x, y: y + 0.004, z, sx: kind === "park-bench" ? 2.5 : kind === "street-lamp" ? 0.72 : 2.0,
          sz: kind === "park-bench" ? 1.2 : kind === "street-lamp" ? 0.72 : 1.6, sy: 1, color: "#ffffff",
        })),
      ], 95, { materials: parkContactMaterial, castShadow: false });
    }
    addClippedGround(parkGroundParts,parkMat,"saigon-park-ground",16);
    const gradeBoxes=(parts:Part[],material:THREE.MeshLambertMaterial,name:string,tileMeters?:number)=>{
      const flat:Part[]=[],raised:Part[]=[];
      for(const part of parts)(bridgeGrade&&thiNgheGradePart(part)?raised:flat).push(part);
      addCityChunks(cube,flat,{materials:material,castShadow:false});
      if(!raised.length)return;
      const mat=material.clone();mat.vertexColors=true;
      const mesh=new THREE.Mesh(buildThiNgheGradeParts(cube,raised,tileMeters),mat);
      mesh.name=name;mesh.castShadow=false;mesh.receiveShadow=!SOFT_GL;
      root.add(mesh);chunks++;
    };
    gradeBoxes(deckParts,slabMat as THREE.MeshLambertMaterial,"thi-nghe-graded-deck",1.2);
    // Street surfaces are structural world geometry, not nearby decoration. Distance-culling their
    // 24 m chunks at 520 m left whole districts with asphalt over the base plane and no sidewalks.
    // Keep every road-edge chunk attached; the renderer's per-chunk frustum culling removes unseen
    // sections without making visible streets disappear across the city.
    // The generic map also lays two straight footpaths across every park parcel.
    // Carve only this parcel out of that layer so it cannot show through the new grass.
    const otherParkPaths = park.lawn.length ? pavementParts.flatMap((p) => {
      const x0 = p.x-p.sx/2, x1 = p.x+p.sx/2, z0 = p.z-p.sz/2, z1 = p.z+p.sz/2;
      const ax = Math.max(x0,Q10_POCKET_PARK.x0), bx = Math.min(x1,Q10_POCKET_PARK.x1);
      const az = Math.max(z0,Q10_POCKET_PARK.z0), bz = Math.min(z1,Q10_POCKET_PARK.z1);
      if (ax >= bx || az >= bz) return [p];
      return [[x0,ax,z0,z1],[bx,x1,z0,z1],[ax,bx,z0,az],[ax,bx,bz,z1]]
        .filter(([a,b,c,d]) => b-a > 1e-5 && d-c > 1e-5)
        .map(([a,b,c,d]) => ({...p,x:(a+b)/2,z:(c+d)/2,sx:b-a,sz:d-c}));
    }) : pavementParts;
    addClippedGround(otherParkPaths,slabMat,"saigon-park-footpath",1.2);
    // Use the original TestBus Q10 fan-pattern shop apron material at its original physical
    // scale, not a terracotta tint over the square brick scan.
    const { apron, ...unusedFinishes } = districtFinishes(new THREE.TextureLoader());
    for (const mat of Object.values(unusedFinishes)) {
      mat.map?.dispose();
      mat.dispose();
    }
    sidewalkApronMaterial = apron;
    if (SOFT_GL) sidewalkApronMaterial.bumpMap = null;
    addSurface("sidewalk", sidewalkApronMaterial, 1, CURB_HEIGHT, "street");
    sidewalkLandingMaterial = createGranitePlazaPBR(1, 1);
    if (SOFT_GL) {
      sidewalkLandingMaterial.normalMap = null;
      sidewalkLandingMaterial.roughnessMap = null;
    }
    addSurface("sidewalk", sidewalkLandingMaterial, 2, CURB_HEIGHT + 0.004, "landing");
    // Painted markings, water, park ground, stalls, and parked scooters keep their instance colours;
    // applying a slab image to them used to turn all street props into textured grey boxes.
    addCityChunks(cube, otherFlat, {
      materials: new THREE.MeshLambertMaterial({ color: "#ffffff" }),
      castShadow: false,
    });
    // Bó vỉa: đá granite hai màu, dựng từ cùng bộ hình khối nhưng **không** dùng chung vật liệu với
    // hè — nếu dùng chung thì mép đường lại lẫn vào mặt hè và mất cạnh.
    const bridgeKerbs:Part[]=bridgeGrade?[-1,1].map(side=>({
      x:560+side*10.63,y:.0805,z:THI_NGHE_GRADE_CENTER_Z,sx:.06,sy:.159,
      sz:THI_NGHE_GRADE_RADIUS*2,color:"#a5a093",
    })):[];
    gradeBoxes([...meshData.kerbs,...streetscape.kerbs,...bridgeKerbs],
      new THREE.MeshLambertMaterial({color:"#ffffff"}),"thi-nghe-graded-kerb-and-divider");
    towerSkin = makeCityTowerSkin();
    if(city.apartmentClearance)addSongXanhFacadeBounce(towerSkin,sxSurroundings);
    addShadowChunks(prism, meshData.prisms, CITY_DETAIL_CULL_METERS + 80, {
      materials: [towerSkin, roofMat, roofMat], receiveShadow: true,
    });
    addShadowChunks(gableGeometry(), meshData.gables, CITY_DETAIL_CULL_METERS + 80, { receiveShadow: true });
    // Chi tiết mặt tiền (cửa cuốn, biển hiệu, mái hiên, ban công): trước đây là **màu phẳng**, nên
    // cả dãy cửa cuốn đọc ra những khối xanh đen không rõ là gì. Nay dán tấm tôn cuốn của map chuẩn
    // (`drive-look/tin-map.webp`, cùng tấm mà map chuẩn dùng cho vách tôn) — màu của từng ô vẫn do
    // instance quyết nên mỗi căn vẫn một màu, nhưng bề mặt đọc ra kim loại.
    const tin = new THREE.TextureLoader().load("/assets/testbus/ow/images/drive-look/tin-map.webp");
    tin.colorSpace = THREE.SRGBColorSpace;
    tin.wrapS = THREE.RepeatWrapping;
    tin.wrapT = THREE.RepeatWrapping;
    tin.repeat.set(2, 2);
    addDistanceChunks(cube, meshData.details, CITY_DETAIL_CULL_METERS, {
      materials: new THREE.MeshLambertMaterial({ map: tin }),
      castShadow: false,
    });
    // CÂY: cùng dáng cây tán rộng, thân phân nhánh và lá cong của Lý Thái Tổ trên mọi máy.
    // Máy phần mềm giữ nguyên hình thái nhưng chỉ trồng một nửa số cây, giảm còn 12 thẻ lá/cây và
    // tắt bóng — không đổi thành nón/cylinder; GPU thật giữ mật độ + 20 thẻ lá. Hai lớp vẫn instanced.
    const allowBroadleaf = opts.stageAsset && enableCityBroadleafPilot(SOFT_GL, typeof window==="undefined" ? "" : window.location.search);
    const broadleaf: BroadleafSection[] = [];
    if (allowBroadleaf && opts.nativeBroadleaf?.length) broadleaf.push({
      id:"market",trees:opts.nativeBroadleaf.map(p=>p.tree),fallbacks:[...new Set(opts.nativeBroadleaf.map(p=>p.fallback))],
    });
    let treeWind: { uTime: { value: number }; uWind: { value: number } } | null = null;
    let renderedTreeCount = 0;
    if ((meshData.trunks.length && meshData.trunks.length === meshData.canopies.length) || streetscape.shadeTrees.length) {
      const batch = new SaigonBotanicalBatch();
      const sections=new Map<string,{fallback:SaigonBotanicalBatch;trees:HoaHungTree[]}>();
      const treeLod = resolveCityTreeLod(SOFT_GL);
      for (let i = 0; i < Math.min(meshData.trunks.length, meshData.canopies.length); i += treeLod.stride) {
        const t = meshData.trunks[i];
        const c = meshData.canopies[i];
        if (skipTree(t.x,t.z)) continue;
        // Cây đường phố thật cao 7–11 m; khung xương mẫu cao 5,2 m nên scale suy từ chiều cao cũ.
        const scale = Math.min(2.1, Math.max(0.9, (t.sy + c.sy) / 5.2));
        const crown=c.treeCrown;
        const radius=GENERATED_TREE_CROWN_RADIUS_M*scale;
        const plantedY=crown?(surface.onSurface(t.x,t.z,"sidewalk")?CURB_HEIGHT:ground.position.y):t.y;
        furniturePlacementBounds.push(boundsAt(t.x,t.z,.24*scale));
        const section=crown && Math.min(crown.halfWidthX,crown.halfWidthZ)>=1.15 && allowBroadleaf ? cityBroadleafSection(t.x,t.z) : undefined;
        let target=batch;
        if (section && crown) {
          let entry=sections.get(section);
          if (!entry) {
            entry={fallback:new SaigonBotanicalBatch(),trees:[]};
            sections.set(section,entry);
          }
          if (entry.trees.length<HOA_HUNG_TREE_LIMIT) {
            entry.trees.push({x:t.x,y:plantedY,z:t.z,scale,halfX:crown.halfWidthX,halfZ:crown.halfWidthZ});
            target=entry.fallback;
          }
        }
        target.addShadeTree(t.x,plantedY,t.z,scale,treeLod.leafCards,crown?{
          x:Math.min(1,crown.halfWidthX/radius),z:Math.min(1,crown.halfWidthZ/radius),
        }:undefined);
        renderedTreeCount += 1;
      }
      const wind = { uTime: { value: 0 }, uWind: { value: 0.55 } };
      const parkTrees = new SaigonBotanicalBatch();
      for (const tree of park.trees) if (!skipTree(tree.x,tree.z)) parkTrees.addShadeTree(tree.x, 0.054, tree.z, tree.scale, treeLod.leafCards);
      if (park.trees.length) {
        const parkTreeRoot = new THREE.Group();
        parkTreeRoot.name = "saigon-park-trees";
        parkTrees.commit(parkTreeRoot, createRealTreeBarkPBR(1, 3), wind, !SOFT_GL, { castLeafShadow: !SOFT_GL });
        root.add(parkTreeRoot);
      }
      const planted = new SaigonBotanicalBatch();
      const plantedMedians = medianPlantings(meshData.medians, SOFT_GL);
      for (const shrub of plantedMedians) planted.addShadeTree(shrub.x, shrub.y - 0.13, shrub.z, shrub.scale, 8);
      if (plantedMedians.length) {
        const plantingRoot = new THREE.Group();
        plantingRoot.name = "saigon-avenue-median-plantings";
        planted.commit(plantingRoot, createRealTreeBarkPBR(1, 3), wind, false, { castLeafShadow: false });
        root.add(plantingRoot);
      }
      const trees = new THREE.Group();
      trees.name = "city-trees";
      const bark=createRealTreeBarkPBR(1,3);
      batch.commit(trees, bark, wind, treeLod.castTrunkShadow, { castLeafShadow: false });
      for (const [id,entry] of sections) {
        const fallback=new THREE.Group();
        fallback.name="classic-street-trees-"+id;
        entry.fallback.commit(fallback,bark,wind,treeLod.castTrunkShadow,{castLeafShadow:false});
        trees.add(fallback);
        broadleaf.push({id,trees:entry.trees,fallbacks:[fallback]});
      }
      root.add(trees);
      // The camera looks along this curb for the entire Long Q9 reveal. Batch the hero trees
      // separately so dense crowns remain visible even on software mode, without thickening
      // every tree elsewhere in the city.
      if (streetscape.shadeTrees.length) {
        const heroTrees = new THREE.Group();
        heroTrees.name = "long-q9-shade-trees";
        const heroBatch = new SaigonBotanicalBatch();
        for (const tree of streetscape.shadeTrees) {
          if (skipTree(tree.x,tree.z)) continue;
          heroBatch.addShadeTree(tree.x, CURB_HEIGHT, tree.z, tree.scale, 20);
        }
        heroBatch.commit(heroTrees, createRealTreeBarkPBR(1, 3), wind, !SOFT_GL, { castLeafShadow: false });
        for (const obj of heroTrees.children) {
          if (!(obj instanceof THREE.InstancedMesh) || !(obj.material instanceof THREE.MeshStandardMaterial)
            || obj.material.alphaTest <= 0) continue;
          obj.geometry.scale(1.43, 1.32, 1.43);
          obj.material.alphaTest = 0.25;
          const tint = new THREE.Color();
          for(let i=0;i<obj.count;i++) {
            tint.setHSL(.23+(i%7)*.007,.20+(i%9)*.018,.29+(i%5)*.041);
            tint.lerp(new THREE.Color("#ffffff"), .70);
            obj.setColorAt(i,tint);
          }
          if(obj.instanceColor)obj.instanceColor.needsUpdate=true;
          obj.computeBoundingSphere();
        }
        root.add(heroTrees);
        renderedTreeCount += streetscape.shadeTrees.length;
      }
      treeWind = wind;
    }
    // Model-only streets: if a GLB is unavailable it is not represented by a cuboid.
    const modelled: WorldPropPlacement[] = [];
    const addSampledFurniture = (sourceKind: CityPropKind, propKind: PropKind, limit: number) => {
      const size=propSize(propKind);
      if (!size) return;
      const items = generatedProps.filter((p) => p.kind === sourceKind && !inRealWorld(p.x,p.z,2));
      const stride = Math.max(1,Math.ceil(items.length/limit));
      for(let i=0;i<items.length;i+=stride){
        const p=items[i];
        const scale=fitGeneratedPropModel(p,size);
        const y=surface.onSurface(p.x,p.z,"sidewalk")?CURB_HEIGHT:ground.position.y;
        if(scale!==null)modelled.push({kind:propKind,x:p.x,y,z:p.z,yaw:p.rot,scale});
      }
    };
    addSampledFurniture("stall","table-set",44);
    addSampledFurniture("bin","trash-bin",32);
    const binSize=propSize("trash-bin");
    const binScale=binSize?fitFurnitureFootprint(binSize,.54,.54,.78):null;
    if (binScale!==null) {
      const bins = streetscape.bins.filter((bin)=>bin.x>130&&bin.x<285&&Math.abs(bin.z+76)<12);
      const near=new Set(bins);
      const rest=streetscape.bins.filter((bin)=>!near.has(bin));
      const stride=Math.max(1,Math.ceil(rest.length/44));
      for (const bin of [...bins,...rest.filter((_,i)=>i%stride===0)]) {
        modelled.push({kind:"trash-bin",x:bin.x,y:CURB_HEIGHT,z:bin.z,yaw:bin.yaw,scale:binScale});
        renderedBinBounds.push(bin.bounds);
      }
    }
    const safeParked = parkedBikeKinds.filter(kind=>kind!=="bike-fatboy");
    if (safeParked.length) {
      const spots=meshData.parkedBikeFootprints;
      const near=spots.filter(p=>p.x>130&&p.x<285&&Math.abs(p.z+76)<12);
      const nearSet=new Set(near);
      const other=spots.filter(p=>!nearSet.has(p));
      const stride=Math.max(1,Math.ceil(other.length/72));
      const chosen=[...near,...other.filter((_,i)=>i%stride===0)];
      chosen.forEach(({x,z,yaw,halfWidth,halfLength},i)=>{
        const kind=safeParked[i%safeParked.length];
        const size=propSize(kind);
        const scale=size?fitFurnitureFootprint(size,halfWidth*2,halfLength*2,.95):null;
        if(scale!==null)modelled.push({kind,x,z,y:CURB_HEIGHT,yaw:yaw+Math.PI/2,scale});
      });
      const props=generatedProps.filter(p=>p.kind==="moto"&&!inRealWorld(p.x,p.z,2));
      const step=Math.max(1,Math.ceil(props.length/38));
      for(let i=0;i<props.length;i+=step){
        const p=props[i];
        const kind=safeParked[i%safeParked.length], size=propSize(kind);
        if(!size) continue;
        // Fit the real model inside the footprint already audited by CityGen.
        const scale=fitGeneratedPropModel(p,size);
        if(scale!==null)modelled.push({kind,x:p.x,y:CURB_HEIGHT,z:p.z,yaw:p.rot,scale});
      }
    }
    const furnitureRoot=new THREE.Group();
    furnitureRoot.name="saigon-model-furniture";
    root.add(furnitureRoot);
    furnitureModels=placeStreetFurniture(furnitureRoot,modelled);
    for(const {kind,x,z,yaw=0,scale=1} of modelled){
      const size=propSize(kind);
      if(size)furniturePlacementBounds.push(orientedFurnitureBounds(x,z,yaw,size.x*scale,size.z*scale));
    }
    for (const mesh of furnitureRoot.children) {
      if (!(mesh instanceof THREE.InstancedMesh)||!mesh.boundingSphere) continue;
      mesh.castShadow=false;
      furnitureDraws.push({mesh,center:mesh.boundingSphere.center,radius:mesh.boundingSphere.radius});
    }
    if (streetscape.batterySites.length) {
      void placeStreetProps(root,streetscape.batterySites.map(p=>({...p,node:"Prop_BatterySwap",y:CURB_HEIGHT})));
    }

    litFrontageMaterial = new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: "#a06532", roughness: 0.68 });
    const shopLights=city.apartmentClearance?meshData.litFrontages.filter(p=>songXanhStreetLightWeight(p.x,p.z)>.45):[];
    const districtLights=new Set(shopLights);
    addDistanceChunks(cube, meshData.litFrontages.filter(p=>!districtLights.has(p)), 210,
      { materials: litFrontageMaterial, castShadow: false });
    if(shopLights.length)addDistanceChunks(cube,shopLights,245,{materials:sxShopMaterial,castShadow:false});

    // Surface lamps are rendered as shared geometry, while a small authored list feeds the engine's
    // fixed day/night point-light pool so nearby streets are actually illuminated after dark.
    const lightSpecs = meshData.lampEmitters.map(({ x, z }) => ({
      x, y: 7.35, z, color: 0xffcb86, distance: 34, decay: 1.75, intensity: 0,
    }));
    const lampGlowParts: Part[] = meshData.lampEmitters.map(({ x, z, yaw }) => ({
      x, y: 7.68, z, sx: 0.82, sy: 0.09, sz: 0.38, ry: yaw, color: "#ffdca4",
    }));
    const lampHeadMaterial = new THREE.MeshBasicMaterial({ color: "#ffdca4", toneMapped: false });
    addDistanceChunks(cube, lampGlowParts, CITY_DETAIL_CULL_METERS + 220, {
      materials: lampHeadMaterial,
      castShadow: false,
    });
    // The fixed engine light pool is intentionally empty on SwiftShader/llvmpipe. Add a batched
    // radial ground wash at every generated lamp so the road still has a visible lighting rhythm.
    const glowCanvas = document.createElement("canvas");
    glowCanvas.width = glowCanvas.height = 128;
    const glowContext = glowCanvas.getContext("2d");
    if (glowContext) {
      const gradient = glowContext.createRadialGradient(64, 64, 2, 64, 64, 64);
      gradient.addColorStop(0, "rgba(255,220,158,0.7)");
      gradient.addColorStop(0.28, "rgba(255,207,132,0.38)");
      gradient.addColorStop(1, "rgba(255,190,110,0)");
      glowContext.fillStyle = gradient;
      glowContext.fillRect(0, 0, 128, 128);
    }
    const glowTexture = new THREE.CanvasTexture(glowCanvas);
    const poolMaterial = new THREE.MeshBasicMaterial({
      color: "#ffd29a",
      map: glowTexture,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    });
    lampPoolMaterial = poolMaterial;
    const poolGeometry = new THREE.PlaneGeometry(1, 1);
    poolGeometry.rotateX(-Math.PI / 2);
    const lampPoolParts: Part[] = meshData.lampEmitters.map(({ x, z, yaw }) => ({
      x, y: 0.052, z,
      // The plane was rotated into XZ: scaling Y made the light a 1 m stripe across the road.
      sx: 25, sy: 1, sz: 20, ry: yaw, color: "#ffffff",
    }));
    addDistanceChunks(poolGeometry, lampPoolParts, 150, { materials: poolMaterial, castShadow: false });
    // Cột đèn: trụ tròn mảnh, cùng một lưới instanced cho cả 937 cột.
    const poleGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
    poleGeo.translate(0, 0.5, 0);
    addDistanceChunks(cube, meshData.utilityPoles, CITY_DETAIL_CULL_METERS, { materials: new THREE.MeshLambertMaterial({ color: "#ffffff" }), castShadow: false });
    addDistanceChunks(poleGeo, meshData.poles, CITY_DETAIL_CULL_METERS + 220, { materials: new THREE.MeshLambertMaterial({ color: "#ffffff" }), castShadow: false });
    const drumGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
    drumGeo.translate(0, 0.5, 0);
    // Vật liệu để **trắng**: màu nằm ở từng instance (bồn inox `#c9cdd2`, thùng rác `#2c4236`,
    // cọc tiêu `#b8542f`, bánh xe). Trước đây vật liệu mang màu inox nên mọi thứ khác trong cùng
    // lưới bị nhân màu thép và mất màu riêng.
    addDistanceChunks(drumGeo, meshData.drums, CITY_PROP_CULL_METERS, { materials: new THREE.MeshLambertMaterial({ color: "#ffffff" }), castShadow: false });

  const streetCube = new THREE.BoxGeometry(1,1,1).translate(0,0.5,0);
  const streetDetailsMaterial = new THREE.MeshLambertMaterial({ color: "#ffffff" });
  addDistanceChunks(streetCube, streetscape.paint, 235, { materials: streetDetailsMaterial });
  addDistanceChunks(streetCube, streetscape.furniture, 115, { materials: streetDetailsMaterial });

  const rescueHouse = opts.missionHouses && opts.onRescueHouseMounted
    ? planLongQ9Backfill(surface,[...propProtection,...city.buildings,...furniturePlacementBounds,...meshData.poleSolids]) : undefined;
  const allHouseSlots = [...buildingSlots, ...nativeLots.map(({slot}) => slot), ...(rescueHouse ? [rescueHouse] : [])];
  const authoredBuildings = opts.stageAsset && allHouseSlots.length
    ? mountCityBuildingAssets(root, allHouseSlots, fallbackGroups, opts.stageAsset, undefined, opts.onRescueHouseMounted) : undefined;
  const broadleafPilot = allowBroadleaf && opts.stageAsset
    ? mountHoaHungTreePilot(root,broadleaf,SOFT_GL,opts.stageAsset) : undefined;
  return {
    root,
    surface,
    disposeBuildingAssets: authoredBuildings?.stop,
    disposeMetroAsset: metroAsset?.stop,
    disposeBroadleaf: broadleafPilot?.stop,
    disposeCanalReflection: canalView?.disposeReflection,
    streetCrossingClearance,
    furniturePlacementBounds,
    rejectedUtilitySites: meshData.rejectedUtilitySites,
    anchors: meshData.anchors,
    medianSolids: meshData.medianSolids,
    pedestrianAwnings: meshData.pedestrianAwnings,
    poleSolids: [
      ...meshData.poleSolids,
      ...streetscape.solids,
      ...parkSolids,
      ...renderedBinBounds,
      ...meshData.utilityPoles.map(({ x, z }) => ({ x0: x - 0.22, x1: x + 0.22, z0: z - 0.22, z1: z + 0.22 })),
    ],
    medianSegments: meshData.stats.physicalMedians,
    medianLengthM: meshData.stats.medianLengthM,
    chunks,
    update(cameraX, cameraZ, nightFactor = 0, wetness = 0, waterTime = 0, rain = 0, sun) {
      if (!Number.isFinite(cameraX) || !Number.isFinite(cameraZ)) return;
      authoredBuildings?.update(cameraX, cameraZ);
      metroAsset?.update(cameraX, cameraZ);
      broadleafPilot?.update(cameraX,cameraZ);
      riverView?.setNight(nightFactor);
      canalView?.update(waterTime, nightFactor, rain, sun);
      for (const {mesh,center,radius} of furnitureDraws) {
        const max=(mesh.visible?137:119)+radius;
        mesh.visible=(center.x-cameraX)**2+(center.z-cameraZ)**2 < max*max;
      }
      const lampLit = THREE.MathUtils.smoothstep(nightFactor, 0.18, 0.72);
      sxSurroundings.value=lampLit;
      sxShopMaterial.emissiveIntensity=lampLit*.74;
      const lampIntensity = lampLit * (42 + wetness * 35);
      for (const light of lightSpecs) light.intensity = lampIntensity;
      for (const light of parkLights) light.intensity = parkLampsMounted ? lampLit * (26 + wetness * 7) : 0;
      if (parkFallbackLight) {
        let closest: PooledLightSpec | undefined;
        let nearestSq = 24 ** 2;
        for (const spec of parkLights) {
          const distanceSq = (spec.x - cameraX) ** 2 + (spec.z - cameraZ) ** 2;
          if (distanceSq < nearestSq) { closest = spec; nearestSq = distanceSq; }
        }
        parkFallbackLight.visible = Boolean(closest && parkLampsMounted && lampLit > .01);
        if (closest) {
          parkFallbackLight.position.set(closest.x, closest.y, closest.z);
          parkFallbackLight.intensity = closest.intensity;
        }
      }
      for (const lens of parkLampEmitters) lens.emissiveIntensity = lampLit * 1.7;
      if (parkContactMaterial) parkContactMaterial.opacity = (SOFT_GL ? 0.58 : 0.34) * (1 - lampLit * 0.55);
      for (const material of nightFacadeMaterials) material.emissiveIntensity = lampLit * 0.34;
      if (towerSkin) towerSkin.emissiveIntensity = lampLit * 0.78;
      if (shophouseMaterial) shophouseMaterial.emissiveIntensity = lampLit * 0.32;
      if (retailSignLight) retailSignLight.emissiveIntensity = 0.09 + lampLit * .41;
      if (cityRoadMaterial) {
        cityRoadMaterial.roughness = THREE.MathUtils.lerp(0.84, 0.14, wetness);
        cityRoadMaterial.metalness = THREE.MathUtils.lerp(0.06, 0.42, wetness);
      }
      if (sidewalkApronMaterial) sidewalkApronMaterial.roughness = THREE.MathUtils.lerp(1, 0.48, wetness);
      if (sidewalkLandingMaterial) {
        sidewalkLandingMaterial.roughness = THREE.MathUtils.lerp(0.64, 0.16, wetness);
        sidewalkLandingMaterial.metalness = THREE.MathUtils.lerp(0.08, 0.34, wetness);
      }
      if (litFrontageMaterial) litFrontageMaterial.emissiveIntensity = lampLit * 0.84;
      if (lampPoolMaterial) lampPoolMaterial.opacity = lampLit * (0.62 + wetness * 0.16);
      for (const { mesh, bounds, enter, leave } of distanceCull) {
        mesh.visible = cityChunkWithin(bounds, cameraX, cameraZ, mesh.visible ? leave : enter);
      }
      for (const { mesh, bounds, maxDistance } of shadowCull) {
        mesh.castShadow = cityChunkWithin(bounds, cameraX, cameraZ, maxDistance);
      }
    },
    vinfastSiteReady,
    corridorTrees: streetscape.shadeTrees.length,
    furnitureModels,
    trees: renderedTreeCount,
    wind: treeWind,
    lightSpecs: [...lightSpecs, ...parkLights],
  };
};
