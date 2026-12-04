import { benSongConnectorFloor, hasBenSongConnector } from "./cityBenSongConnector";
import { LTT_SOUTH_LINK, LTT_WEST_JOIN_HALF_WIDTH, LTT_WEST_JOIN_Z } from "./cityLttLandmarkBypass";
import { mountThiNgheBridgeAsset } from "./cityThiNgheBridgeAsset";
import { hasThiNgheGrade, thiNgheGradeAt, thiNgheVehicleFloor, thiNgheWalkerFloor } from "./cityThiNgheGrade";
import { applyThiNgheMarkingGrade } from "./cityThiNgheGradeMesh";
import { makeLttPerimeterBoundary } from "./cityLttPerimeterLink";
import { browserFrameWork } from "../../game/world/streaming/frameWorkQueue";
import { mountCityDeadEndCaps, mountVinfastCurbHoarding, planCityDeadEndCaps, planVinfastCurbHoarding } from "./cityDeadEndHoarding";
import { createCityDisplayCars } from "./cityDisplayCars";
import { displayCarFootprint, GARAGE_DISPLAY_CARS, SHOWROOM_DISPLAY_CARS } from "./cityDisplayCarPlan";
import { VINFAST_FLOOR_Y, VINFAST_X } from "./vinfastShowroomSite";
import { RESIDENCE_GARAGE, RESIDENCE_POOL } from "./cityResidenceAmenitiesPlan";
import { createCityAssetReveal, createCityGeometryWarmup } from "./cityAssetReveal";
import { createCityAmbientQueue } from "./cityAmbientQueue";
import { mountCityRiderHelmets } from "./cityRiderHelmets";
import { addCityWildlife } from "./cityWildlife";
import { worldDogCollision } from "./dogStaticCollision";
import { protectBitexcoJunction } from "./bitexcoJunction";
import { installSaigonDaySky } from "./saigonDaySky";
import { buildSaigonLayout } from "./cityLayoutData";
import { prepareSaigonLayout, type PreparedSaigonCity } from "./cityLayoutWorker";
import { mountCityExtraLots } from "./cityExtraLots";
import { prepareCityResidence, type mountCityResidence } from "./cityResidence";
import { createResidenceStreaming, mountResidenceSkyline } from "./cityResidenceStreaming";
import { mountApartmentClearance } from "./cityApartmentClearanceVisual";
import { disposeScene } from "../testbus/openworld/simulation/scene-kit";
import { mountVinfastShowroom } from "./cityVinfastShowroom";
import { mountVinfastStaff } from "./cityVinfastStaff";
import { mountCityShowroom } from "./cityShowroom";
import { mountCityPetrolimex } from "./cityPetrolimex";
import { layoutAuthoredStreetNameSigns, layoutStreetNameSigns, mountStreetNameSigns } from "./cityStreetNameSigns";
import { addCityLayer, resolveCityChunkMeters } from "./cityLayer";
import { addCityCrosswalkVisuals, extendTrafficGraph, spawnCityVehicles } from "./cityTraffic";
import { installCityMotoTurnGuard } from "./cityMotoTurnGuard";
import { installCityTrafficRecovery } from "./cityTrafficRecovery";
import { addCityPedestrianPopulation, type CityPedestrianPopulation } from "./cityPedestrians";
import { CITY_LOCAL_SOCIAL_SITES } from "./cityAmbientBehavior";
import * as THREE from "three";
import type { OpenWorldEngine } from "../testbus/openworld/world/OpenWorldEngine";
import { buildCoreWorld } from "./coreWorld";
import { coreWorldBuildingFootprints } from "./coreWorldFootprints";
import { createCoreWorldAttachment, type CoreWorldAttachment } from "./coreWorldAttachment";
import { CALMETTE_FOOTPRINT_HALF_SIZE, selectGeneratedSignalSite } from "./citySignalCurb";
import { buildIntersectionSignals } from "../testbus/openworld/world/signalBuilder";
import { D32_EAST_LINK_ID,D32_PED_CROSSING_ID } from "./roadSpec";
import { CURB_HEIGHT } from "../testbus/openworld/simulation/boarding";


export interface SaigonCityOptions {
  city?: boolean;
  attachCore?: boolean;
  chunkMeters?: number;
  forceHighQuality?: boolean;
  /** Isolated local capture of the High canal effect with a software renderer. */
  forceCanalReflection?: boolean;
  /** Use the same pool light palette with the cheaper shadow and reflection path. */
  lowPoolDetail?: boolean;
  coreHumans?: boolean;
  coreBaothu?: boolean;
  coreNoLife?: boolean;
  vehicles?: boolean;
  recoverAuthoredTraffic?: boolean;
  skyPresentation?: "preview" | "chapter";
  /** Critical terrain/solids are still built now; the caller starts life after exposing the restored frame. */
  resumePosition?: { x: number; y?: number; z: number };
  deferAmbient?: boolean;
  /** Keep a covered Chapter Continue responsive while parcel layout is completed. */
  deferResumeResidence?: boolean;
  wildlife?: boolean;
  onCoreError?: (error: unknown) => void;
  preparedCity?: PreparedSaigonCity;
}

function captureAuthoredLayoutSolids(engine: OpenWorldEngine, physical = false) {
  return [
      ...engine.boardingHouse.solidsGround,
      ...engine.boardingHouse.solidsUpper,
      ...(physical ? engine.street.solids : engine.street.layoutSolids),
      ...engine.districts.solids,
    ]
      .filter((solid) => solid.x1 - solid.x0 >= 3.5 && solid.z1 - solid.z0 >= 3.5)
      .map(({ x0, x1, z0, z1 }) => ({ x0, x1, z0, z1 }));
}

export function prepareSaigonCityLayout(engine: OpenWorldEngine, signal?: AbortSignal) {
  return prepareSaigonLayout(captureAuthoredLayoutSolids(engine), { signal });
}

/** Add the same expansion to the preview or to Chapter 1's existing external room engine.
 * The caller retains all camera/input, room targets, narrative callbacks and the only render loop.
 * An engine owns one mount for its lifetime: dispose this handle immediately before its engine.
 */
export function mountSaigonCity(engine: OpenWorldEngine, options: SaigonCityOptions = {}) {
  let software = false;
  try {
    const gl = engine.renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const info = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
    software = !options.forceHighQuality && (engine.cityRenderBudget==="compatibility" || /swiftshader|llvmpipe|software|mesa offscreen/i.test(info));
  } catch {
    // The base world can still use a renderer that does not expose diagnostics.
  }

  const previousLightBalance = engine.atmosphere.useSaigonLightBalance;
  engine.atmosphere.useSaigonLightBalance = true;
  const root = new THREE.Group();
  root.name = "saigon-city-expansion";
  engine.outdoorRoot.add(root);
  const previousBounds = engine.cityBounds;
  const previousCityEdgePavement = engine.cityEdgePavement;
  const previousSolids = engine.citySolids;
  const previousStructure = engine.cityStructure;
  const previousDisplaySeatAt = engine.cityDisplaySeatAt;
  const previousCityPedestrianGround=engine.cityPedestrianGround;
  let residence: ReturnType<typeof mountCityResidence> | undefined;
  let cancelResidenceBuild: (()=>void) | undefined;
  let residenceStream: ReturnType<typeof createResidenceStreaming> | undefined;
  let residenceBuildMs = 0;
  let residenceMaxBuildSliceMs = 0;
  let residenceSkyline: ReturnType<typeof mountResidenceSkyline> | undefined;
  let residenceDetail: THREE.Group | undefined;
  let garageDisplay: THREE.Object3D | undefined;
  const legacySkyline = engine.scene.getObjectByName("hcmc-skyline-horizon");
  const skylineParent = legacySkyline?.parent;
  let restoreDaySky: (() => void) | undefined;
  const coreAttachment: CoreWorldAttachment = createCoreWorldAttachment(root);
  let cityPopulation: CityPedestrianPopulation | null = null;
  let wildlife: ReturnType<typeof addCityWildlife> | null = null;
  let petrolimex: ReturnType<typeof mountCityPetrolimex> = null;
  let vinfast: ReturnType<typeof mountVinfastShowroom> | null = null;
  let vinfastStaff: ReturnType<typeof mountVinfastStaff> | null = null;
  let riderHelmets: ReturnType<typeof mountCityRiderHelmets> | null = null;
  let restoreLeashCollisions: (() => void) | undefined;
  let restoreMotoTurnGuard: (() => void) | undefined;
  let restoreTrafficRecovery: (() => void) | undefined;
  let restoreBridgeVehicleFloor: (() => void) | undefined;
  let showroom: ReturnType<typeof mountCityShowroom> = null;
  let cityCrosswalks: THREE.Group | null = null;
  let cancelled = false;
  let lttWestMouthOpen=false;
  const ambientQueue = options.deferAmbient || options.resumePosition ? createCityAmbientQueue() : null;
  // Own this per WebGL context/mount. Never hold a staged GLB across route disposal.
  const geometryWarmup = createCityGeometryWarmup(engine.renderer);
  const assetReveal = createCityAssetReveal({
    contextLost: () => engine.renderer.getContext().isContextLost(),
    texture: texture => engine.renderer.initTexture(texture),
    geometry: engine.renderAttributionEnabled ? geometry => {
      const finish = engine.startGeometryRenderAttribution();
      try { geometryWarmup.upload(geometry); } finally { finish?.(); }
    } : geometryWarmup.upload,
    programs: object => engine.warmStreamedPrograms(object),
  });
  const displayCars = createCityDisplayCars(assetReveal.stage);
  engine.cityDisplaySeatAt = displayCars.seatAt;
  let unregisterDisplayCars: ((spot: typeof SHOWROOM_DISPLAY_CARS[number]) => () => void) | undefined;
  let trafficStaticsReady = false;
  const updateTrafficStatics = () => engine.traffic.setStaticObstacles(engine.citySolids.map((solid, index) => ({
    id: `saigon-city-solid:${index}`, x0: solid.x0, x1: solid.x1, z0: solid.z0, z1: solid.z1,
  })));
  const mountAmbient = (task: () => void) => {
    if (ambientQueue) ambientQueue.add(task);
    else task();
  };

  let stopBuildingAssets: (() => void) | undefined;
  let stopBroadleaf: (() => void) | undefined;
  let disposeCanalReflection: (() => void) | undefined;
  let stopMetroAsset: (() => void) | undefined;
  let thiNgheBridge: ReturnType<typeof mountThiNgheBridgeAsset>;
  function dispose() {
    if (cancelled) return;
    cancelled = true;
    if(lttWestMouthOpen)engine.districts.setLttRiversideWestMouth?.(false);
    ambientQueue?.dispose();
    stopBuildingAssets?.();
    stopMetroAsset?.();
    stopBroadleaf?.();
    disposeCanalReflection?.();
    thiNgheBridge?.dispose();
    displayCars.dispose();
    assetReveal.dispose();
    geometryWarmup.dispose();
    petrolimex?.dispose();
    showroom?.dispose();
    riderHelmets?.dispose();
    vinfast?.dispose();
    vinfastStaff?.dispose();
    residenceStream?.dispose();
    cancelResidenceBuild?.();
    residence?.dispose();
    // Hidden detail is detached so even Three's matrix traversal skips it.
    // Attach for unified disposal (the district owns these resources on scene exit).
    if (residenceDetail && !residenceDetail.parent) root.add(residenceDetail);
    // Wildlife wraps traffic.step after city traffic adapters; unwind in reverse order.
    restoreLeashCollisions?.();
    wildlife?.dispose();
    restoreTrafficRecovery?.();
    restoreMotoTurnGuard?.();
    restoreBridgeVehicleFloor?.();
    cityPopulation?.dispose();
    coreAttachment.dispose();
    root.removeFromParent();
    disposeScene(root);
    root.clear();
    engine.cityBounds = previousBounds;
    engine.cityEdgePavement = previousCityEdgePavement;
    engine.citySolids = previousSolids;
    engine.cityStructure = previousStructure;
    engine.cityDisplaySeatAt = previousDisplaySeatAt;
    engine.cityPedestrianGround=previousCityPedestrianGround;
    engine.districts.setBenSongSouthMouth?.(false);
    if (legacySkyline && skylineParent && !legacySkyline.parent) skylineParent.add(legacySkyline);
    restoreDaySky?.();
    engine.atmosphere.useSaigonLightBalance = previousLightBalance;
  }

  try {
    const t0 = performance.now();
    restoreDaySky = installSaigonDaySky(engine.atmosphere.skyMesh, undefined, options.skyPresentation);
    // The nine walkable bounds do not include every hand-built solid. Feed actual engine
    // colliders into generation as well as road rendering so no procedural building is placed
    // over an existing district façade, street solid, or the boarding house.
    const city = options.preparedCity?.city ?? buildSaigonLayout(captureAuthoredLayoutSolids(engine));
    // Only generation uses the original reservations. Rendering/traffic use current physical façades.
    const mapSolidRects = captureAuthoredLayoutSolids(engine, true);
    const coreEnabled = Boolean(city.core.streetId && options.attachCore !== false);
    // Share map colliders with road rendering too, plus the attached core houses from their
    // canonical lot plan. CityGen separately reserves the full core footprint for its anchor pass.
    const protectedSolidRects = [
      ...mapSolidRects,
      ...(coreEnabled ? coreWorldBuildingFootprints(city.core.x, city.core.z) : []),
    ];
    const cityEnabled = options.city !== false;
    const authoredTrafficEdges = options.recoverAuthoredTraffic ? [...engine.traffic.graph.edges.keys()] : undefined;
    let plannedExtension:ReturnType<typeof extendTrafficGraph>|undefined;
    const protectedJunctions=new Set([D32_PED_CROSSING_ID]);
    const layer = cityEnabled
      ? addCityLayer(engine.scene, city, {
          software,
          chunkMeters: resolveCityChunkMeters(options.chunkMeters),
          parent: root,
          protectedSolidRects,
          coreAttached: coreEnabled,
          prepareCrossings(surface){
            const graph=engine.traffic.graph;
            plannedExtension=extendTrafficGraph(graph,city,{near:{x:0,z:-60},hasAsphalt:surface.onSurface,
              hasSidewalk:(x,z)=>surface.onSurface(x,z,"sidewalk")});
            const d32Name=city.streets.find(st=>st.id===D32_EAST_LINK_ID)?.name;
            const bus=plannedExtension.bus06Connector;
            if(bus)protectedJunctions.add(bus.approachNodeId);
            for(const id of plannedExtension.edgeIds){
              const edge=graph.edges.get(id);
              if(edge&&(edge.streetName===d32Name||bus?.cityEdgeIds.includes(id)||bus?.edgeIds.includes(id))){
                protectedJunctions.add(edge.fromNode);protectedJunctions.add(edge.toNode);
              }
            }
            return plannedExtension.crosswalkIds.flatMap(id=>{
              const crossing=graph.crosswalks.get(id);
              return crossing&&!protectedJunctions.has(crossing.intersectionId)?[crossing]:[];
            });
          },
          reserveVinfastShowroom: true,
          stageAsset: assetReveal.stage,
          canReflectCanal: () => engine.canalReflectionsHigh || options.forceCanalReflection === true,
          missionHouses: true,
          onRescueHouseMounted: ({x0,x1,z0,z1}) => {
            if (cancelled) return;
            engine.citySolids.push({x0,x1,z0,z1});
            if (trafficStaticsReady) updateTrafficStatics();
          },
          nativeBroadleaf: engine.street.nativeBroadleaf,
          nativeMissionLots: engine.street.nativeMissionLots,
          onParkPropMounted: (footprint) => { if (!cancelled) engine.citySolids.push(footprint); },
        })
      : {
          surface: null,
          streetCrossingClearance:undefined,
          vinfastSiteReady: false,
          rejectedUtilitySites: [],
          medianSolids: [],
          poleSolids: [],
          furniturePlacementBounds: [],
          pedestrianAwnings: [],
          medianSegments: 0,
          medianLengthM: 0,
          chunks: 0,
          trees: 0,
          corridorTrees: 0,
          furnitureModels: 0,
          wind: null,
          lightSpecs: [],
          update() {},
        };
    if ("disposeBuildingAssets" in layer) stopBuildingAssets = layer.disposeBuildingAssets;
    if ("disposeMetroAsset" in layer) stopMetroAsset = layer.disposeMetroAsset;
    if ("disposeBroadleaf" in layer) stopBroadleaf = layer.disposeBroadleaf;
    if ("disposeCanalReflection" in layer) disposeCanalReflection = layer.disposeCanalReflection;
    layer.update(
      options.resumePosition?.x ?? engine.camera.position.x,
      options.resumePosition?.z ?? engine.camera.position.z,
      engine.atmosphere.state.nightFactor,
      engine.atmosphere.state.wetness,
    );
    // Vòng chân trời giả của map chuẩn (11 cụm tháp tối + tấm nền 880 m) thay cho thành phố ở
    // phía xa khi map đứng một mình ở `/testbus`. Ở đây thành phố thật đã có, để nguyên thì mười
    // một khối đen mọc giữa phố (đúng lỗi đã thấy trong ảnh kiểm tra của `/saigon` bản cũ).
    if (cityEnabled) {
      legacySkyline?.removeFromParent();
      // MỞ KHOÁ BIÊN GIỚI: map chuẩn chỉ cho đi trong 9 vùng dựng tay, bước ra là bị đẩy lại.
      // Nhà và dải phân cách cao đều thành vật cản trong cùng collision pass của engine.
      engine.cityBounds = { x0: city.frame.x0, x1: city.frame.x1, z0: city.frame.z0, z1: city.frame.z1 };
      engine.cityEdgePavement = layer.surface ? makeLttPerimeterBoundary(city,layer.surface) : undefined;
      const buildingSolids = city.buildings
        .filter((b) => !b.walkable)
        .map((b) => ({ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1 }));
      engine.citySolids = [
        ...buildingSolids,
        ...mapSolidRects,
        ...(coreEnabled ? protectedSolidRects.slice(mapSolidRects.length) : []),
        ...layer.medianSolids,
        ...layer.poleSolids,
      ];
      engine.indexCityBuildingSolids(buildingSolids.length);
    }
    lttWestMouthOpen=cityEnabled && !!layer.surface &&
      plannedExtension?.corridorStreetIds.includes(LTT_SOUTH_LINK)===true &&
      plannedExtension.edgeIds.some(id=>engine.traffic.graph.edges.get(id)?.toNode==="J_LTT_VH");
    engine.districts.setLttRiversideWestMouth?.(lttWestMouthOpen);
    const benSongOpen=cityEnabled&&!!layer.surface&&hasBenSongConnector(city.streets);
    engine.districts.setBenSongSouthMouth?.(benSongOpen);
    const bridgeGrade=cityEnabled && !!layer.surface && hasThiNgheGrade(city);
    if(bridgeGrade)restoreBridgeVehicleFloor=engine.traffic.installVisualRoadFloor(thiNgheVehicleFloor);
    const npcBridgeGround=bridgeGrade&&layer.surface ? ((surface)=>(x:number,z:number)=>
      thiNgheWalkerFloor(surface,x,z,undefined,false))(layer.surface) : undefined;
    if((layer.streetCrossingClearance||engine.cityEdgePavement||bridgeGrade||lttWestMouthOpen||benSongOpen)&&layer.surface){
      const crossings=layer.streetCrossingClearance,surface=layer.surface;
      engine.cityPedestrianGround=(x,z)=>{
        const ramp=crossings?.rampAt(x,z);
        const lift=bridgeGrade?thiNgheGradeAt(x,z):0;
        if(ramp!==undefined)return ramp*CURB_HEIGHT+lift;
        if(crossings?.onCrossing(x,z)&&surface.onSurface(x,z))return lift;
        if(lttWestMouthOpen && x>=-100 && x<=-12.8 &&
            Math.abs(z-LTT_WEST_JOIN_Z)<LTT_WEST_JOIN_HALF_WIDTH && surface.onSurface(x,z))return 0;
        const benSongGround=benSongOpen?benSongConnectorFloor(surface.onSurface,x,z,CURB_HEIGHT):undefined;
        if(benSongGround!==undefined)return benSongGround;
        if(engine.cityEdgePavement?.(x,z))return surface.onSurface(x,z,"sidewalk")?CURB_HEIGHT:0;
        const previous=previousCityPedestrianGround?.(x,z);
        return (bridgeGrade?thiNgheWalkerFloor(surface,x,z,previous):undefined)??previous;
      };
    }
    if (layer.surface) {
      thiNgheBridge=mountThiNgheBridgeAsset(root,city,assetReveal.stage,software);
      const bridgeApproach=options.resumePosition ?? engine.camera.position;
      thiNgheBridge?.update(bridgeApproach.x,bridgeApproach.z);
      const registerLotSolid = (rect: { x0:number; x1:number; z0:number; z1:number }) => {
        if (!cancelled) engine.citySolids.push(rect);
        return () => {
          const i=engine.citySolids.indexOf(rect);
          if(i>=0)engine.citySolids.splice(i,1);
        };
      };
      petrolimex = mountCityPetrolimex(root, city, layer.surface, software, protectedSolidRects, registerLotSolid,{
        traffic:engine.traffic,trafficParent:engine.outdoorRoot,player:()=>engine.feet,solids:()=>engine.citySolids,onSurface:layer.surface.onSurface,
      });
      if (layer.vinfastSiteReady) {
        unregisterDisplayCars = spot => registerLotSolid(displayCarFootprint(spot));
        vinfast = mountVinfastShowroom(root, engine.scene, software, registerLotSolid, assetReveal.stage);
        if (!ambientQueue) vinfastStaff = mountVinfastStaff(root, layer.surface, software);
      }
      showroom = mountCityShowroom(root, city, layer.surface, software, protectedSolidRects, registerLotSolid, assetReveal.stage);
      mountCityExtraLots(root, city, layer.surface, software, registerLotSolid);
      const deadEndCaps=planCityDeadEndCaps(city,layer.surface,mapSolidRects);
      mountCityDeadEndCaps(root,deadEndCaps,software,registerLotSolid);
      if (showroom && !deadEndCaps.some(cap=>cap.id==="long-q9-highlands-spur")) {
        const curbFence=planVinfastCurbHoarding(city,layer.surface,engine.traffic.graph.edges.values());
        if(curbFence) { mountVinfastCurbHoarding(root,curbFence,software); registerLotSolid(curbFence); }
      }
      if (city.apartmentClearance) {
        mountApartmentClearance(root, city.apartmentClearance, software, registerLotSolid, false);
        const parcel = city.apartmentClearance.parcel;
        const skyline = mountResidenceSkyline(root);
        residenceSkyline = skyline;
        skyline.setNight(engine.atmosphere.state.nightFactor);
        const detail = new THREE.Group();
        detail.name = "residence-detail-tier";
        residenceDetail = detail;
        const pendingResidenceSolids: {x0:number;x1:number;z0:number;z1:number}[]=[];
        const residenceWork=prepareCityResidence(detail,parcel,software,r=>pendingResidenceSolids.push(r),assetReveal.stage,options.lowPoolDetail);
        cancelResidenceBuild=()=>residenceWork.return(undefined as never);
        const buildResidenceStep=()=>{
          const started=performance.now();
          const next=residenceWork.next();
          const elapsed=performance.now()-started;
          residenceBuildMs+=elapsed;
          residenceMaxBuildSliceMs=Math.max(residenceMaxBuildSliceMs,elapsed);
          if(!next.done)return false;
          residence=next.value;
          garageDisplay=detail.getObjectByName("residence-basement-b1");
          cancelResidenceBuild=undefined;
          for(const solid of pendingResidenceSolids)registerLotSolid(solid);
          pendingResidenceSolids.length=0;
          engine.cityStructure=residence.hooks;
          if(trafficStaticsReady)updateTrafficStatics();
          return true;
        };
        residenceStream = createResidenceStreaming({
          parcel,
          // Residence build slices share the scene-wide preparation budget with texture uploads
          // and ordinary chunk hydration; earlier prefetch cannot start a second queue per frame.
          schedule: (task, urgent) => browserFrameWork.enqueue("hydrate",task,urgent),
          // A direct spawn or doorway reached before prefetch ended must still have collision before entry.
          build: () => { while(!buildResidenceStep()) { /* complete during critical preparation */ } },
          buildStep: buildResidenceStep,
          showDetail: (visible) => {
            skyline.root.visible = !visible;
            if (visible) root.add(detail);
            else detail.removeFromParent();
            engine.renderer.shadowMap.needsUpdate = true;
          },
        });
        // A saved pose inside the parcel needs the real layout before validation.
        const entry = options.resumePosition ?? engine.feet;
        if (!options.deferResumeResidence) residenceStream.prepare(entry.x, entry.z);
      }
    }
    const cityBuildingSolidCount = cityEnabled ? city.buildings.filter((b) => !b.walkable).length : 0;
    engine.renderer.shadowMap.needsUpdate = true;


    // Cắm lại khu phố đang chơi được của game vào đúng khoảng đất `city.core` đã chừa sẵn.
    // `onWorldReady` cho phần nhà/đường hiện ra sớm; người, xe và props hoàn thiện sau đó.
    if (coreEnabled) {
      const coreBuildStarted = performance.now();
      const attachment = coreAttachment;
      void buildCoreWorld(city.core.x, city.core.z, {
        onWorldReady: (root) => {
          attachment?.attachRoot(root);
          if (!cancelled) engine.renderer.shadowMap.needsUpdate = true;
        },
        humans: options.coreHumans === true,
        baothu: options.coreBaothu === true,
        nolife: options.coreNoLife === true,
      })
        .then((world) => {
          if (cancelled || !attachment) {
            world.dispose();
            return;
          }
          attachment.attachWorld(world);
          if (engine) engine.renderer.shadowMap.needsUpdate = true;
          console.info(
            "[saigon] khu phố gốc dựng trong",
            Math.round(performance.now() - coreBuildStarted),
            "ms ·",
            world.houses.length,
            "nhà ·",
            world.loaded.props,
            "props",
          );
        })
        .catch((err) => {
          if (cancelled) return;
          console.error("[saigon] khu phố gốc không dựng được", err);
          options.onCoreError?.(err);
        });
    }

    // Giao thông thành phố đi vào **cùng** bộ mô phỏng của engine: cùng đèn, cùng luật, cùng
    // hàng đợi ACC/IDM+ — không phải một vòng lặp xe thứ hai.
    const extension = plannedExtension ?? {
          corridors: 0,
          corridorStreetIds: [],
          edgeIds: [],
          intersectionIds: [],
          signalizedIntersectionIds: [],
          crosswalkIds: [],
          bus06Connector: null,
          d32Connector: null,
        };
    if (cityEnabled) protectBitexcoJunction(engine.traffic);
    const registeredCitySignals = engine.traffic.registerCityIntersections(extension.intersectionIds);
    if (registeredCitySignals !== extension.signalizedIntersectionIds.length) {
      console.warn("[saigon] một số nút đèn thành phố không đăng ký được", registeredCitySignals, extension.signalizedIntersectionIds.length);
    }
    const citySignalSolids: Array<{ x0: number; x1: number; z0: number; z1: number }> = [];
    const citySignals = extension.signalizedIntersectionIds.length
      ? buildIntersectionSignals({
          graph: engine.traffic.graph,
          trafficMgr: engine.traffic,
          intersectionIds: extension.signalizedIntersectionIds,
          // A 3–3.5 m directional carriageway fits one real lane. Keep the
          // traffic simulator's narrower vehicle offsets unchanged.
          singleLaneMast: (a) => {
            const width = engine.traffic.graph.edges.get(a.edgeId)?.width;
            return width !== undefined && width <= 3.5;
          },
          streamer: engine.streamer,
          solids: citySignalSolids,
          curbHeight: CURB_HEIGHT,
          parent: root,
        })
      : null;
    // Only generated signal bases use the procedural pavement to resolve placement
    // against this district's actual sidewalk and no-build road reservations.
    if (citySignals && layer.surface) {
      const surface = layer.surface;
      const safeSignals: typeof citySignalSolids = [];
      for (const [index, approach] of citySignals.approaches.entries()) {
        const original = citySignals.poles[index];
        const pole = citySignals.groups.get(approach.intersectionId)?.getObjectByName(`signal-${approach.edgeId}`);
        if (!pole || !original) continue;
        const canPlace = (x: number, z: number, radius: number): boolean => {
          const foot = { x0: x - radius, x1: x + radius, z0: z - radius, z1: z + radius };
          if (!surface.onSidewalkFootprint(foot) || surface.intersectsReservation(foot)) return false;
          if(!protectedJunctions.has(approach.intersectionId)&&layer.streetCrossingClearance?.hitsLanding(foot)) return false;
          if (engine.citySolids.some((r) => foot.x0 < r.x1 && foot.x1 > r.x0 && foot.z0 < r.z1 && foot.z1 > r.z0)) return false;
          if (safeSignals.some((r) => Math.hypot(x - (r.x0+r.x1)/2, z - (r.z0+r.z1)/2) < 1.2)) return false;
          return true;
        };
        const site = selectGeneratedSignalSite(engine.traffic.graph, approach, original, canPlace);
        if (!site) {
          pole.removeFromParent();
          continue;
        }
        const { x, z, out, radius } = site;
        pole.position.x = x;
        pole.position.z = z;
        // The GLB attaches asynchronously. Keep the heads over the same lanes
        // even when the pole moves sideways towards the actual curb.
        approach.armLength += out;
        approach.laneCentres = approach.laneCentres.map((lane) => lane + out);
        approach.compactFooting = radius === CALMETTE_FOOTPRINT_HALF_SIZE;
        safeSignals.push({ x0: x - radius, x1: x + radius, z0: z - radius, z1: z + radius });
      }
      citySignalSolids.splice(0, citySignalSolids.length, ...safeSignals);
    }
    engine.citySolids.push(...citySignalSolids);
    const authoredStreetSigns = cityEnabled
      ? layoutAuthoredStreetNameSigns(engine.traffic.graph, engine.districts.isWalkableSidewalk,
        [...engine.street.solids, ...engine.districts.solids, ...engine.citySolids])
      : [];
    const extensionStreetSigns = cityEnabled && layer.surface
      ? layoutStreetNameSigns(engine.traffic.graph, extension.intersectionIds, layer.surface,
        [...engine.citySolids, ...layer.furniturePlacementBounds, ...authoredStreetSigns.map(sign => sign.footprint)])
      : [];
    const streetNameSigns = [...authoredStreetSigns, ...extensionStreetSigns];
    if (streetNameSigns.length) {
      mountStreetNameSigns(root, streetNameSigns, software);
      engine.citySolids.push(...streetNameSigns.map(sign => sign.footprint));
    }
    updateTrafficStatics();
    trafficStaticsReady = true;
    if (extension.crosswalkIds.length) {
      cityCrosswalks = addCityCrosswalkVisuals(root, engine.traffic.graph, extension.crosswalkIds, layer.surface?.onSurface);
      if(bridgeGrade)applyThiNgheMarkingGrade(cityCrosswalks);
    }
    if (cityEnabled && layer.surface) {
      restoreMotoTurnGuard = installCityMotoTurnGuard(engine.traffic, layer.surface.onSurface);
      if (options.vehicles !== false) restoreTrafficRecovery = installCityTrafficRecovery(engine.traffic, {
        generatedEdges: extension.edgeIds,
        authoredEdges: authoredTrafficEdges,
        asphalt: layer.surface.onSurface,
        solids: () => engine.citySolids,
      });
    }
    // Launch extra traffic and background actors after the first painted entry frame. Loading or
    // building them cannot delay a valid standing pose; the road graph, crossings and every
    // static obstacle above must already be installed before the first visible frame.
    if (citySignals || cityCrosswalks || streetNameSigns.length) engine.renderer.shadowMap.needsUpdate = true;
    if (cityEnabled) mountAmbient(() => {
      cityPopulation = addCityPedestrianPopulation(engine.traffic, city, extension, root, {
        software,
        humanPresence: engine.humanPresence,
        groundHeightAt: npcBridgeGround,
        ambient: layer.surface ? {
          localSites: CITY_LOCAL_SOCIAL_SITES,
          coverRects: [...CITY_LOCAL_SOCIAL_SITES.map((site) => site.roof), ...layer.pedestrianAwnings],
          solidRects: [...engine.street.solids, ...engine.districts.solids,
            ...engine.citySolids.slice(cityBuildingSolidCount), ...layer.furniturePlacementBounds],
          onSidewalk: (x, z) => CITY_LOCAL_SOCIAL_SITES.some(({ sidewalk: r }) =>
            x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) || layer.surface!.onSurface(x, z, "sidewalk"),
        } : undefined,
      });
    });
    if (cityEnabled && layer.surface && options.wildlife !== false) mountAmbient(() => {
      wildlife = addCityWildlife(root, layer.surface!, engine.traffic, software, worldDogCollision(engine));
      // Extend the public player-body resolver just for mounted Saigon, after stock
      // wall/vehicle collision and before the actual player position is committed.
      const presence = engine.humanPresence;
      const originalCollision = presence.resolvePlayerCollision;
      const withLeashes: typeof originalCollision = function (x, z, y, r, speed, now, dt) {
        const result = originalCollision.call(presence, x, z, y, r, speed, now, dt);
        if (engine.onBus || y >= 1.35 || speed <= .01 || !wildlife) return result;
        const rope = wildlife.resolvePlayerLeashes(engine.feet, result, y, r);
        return rope.caught ? { ...result, x: rope.x, z: rope.z } : result;
      };
      presence.resolvePlayerCollision = withLeashes;
      restoreLeashCollisions = () => {
        if (presence.resolvePlayerCollision === withLeashes) presence.resolvePlayerCollision = originalCollision;
      };
    });
    if (cityEnabled && options.vehicles !== false) mountAmbient(() => {
      riderHelmets = mountCityRiderHelmets(engine.traffic.vehicles);
      void spawnCityVehicles(engine.traffic, extension, root, {
        compatibility:software,
        cooperative:true,
        player:() => ({x:engine.feet.x,z:engine.feet.z}),
        isCancelled: () => cancelled,
      }).catch((err) => console.error("[saigon] xe thành phố lỗi", err));
    });
    if (ambientQueue && layer.surface && layer.vinfastSiteReady) mountAmbient(() => {
      vinfastStaff = mountVinfastStaff(root, layer.surface!, software);
    });

    engine.registerOutdoorLightSpecs(layer.lightSpecs);
    // Use the target pose while Continue is still under its curtain; no wait for optional GLBs.
    if (options.resumePosition) {
      residence?.prefetchPool(new THREE.Vector3(options.resumePosition.x, options.resumePosition.y ?? 1.62, options.resumePosition.z));
    }
    const diagnostics = {
      buildMs: Math.round(performance.now() - t0),
      software,
      trees: layer.trees,
      corridorTrees: layer.corridorTrees,
      furnitureModels: layer.furnitureModels,
      cityChunks: layer.chunks ?? 0,
      corridors: extension.corridors,
      signalizedIntersections: citySignals?.groups.size ?? 0,
      citySolids: engine.citySolids.length,
      cityBuildingSolids: cityBuildingSolidCount,
      cityMedianSegments: layer.medianSegments,
      cityMedianLengthM: layer.medianLengthM,
      citySignalPoles: citySignalSolids.length,
      streetNameSigns: streetNameSigns.length,
      cityRoadEdges: extension.edgeIds.length,
      cityCrosswalks: extension.crosswalkIds.length,
      rejectedUtilitySites: layer.rejectedUtilitySites.length,
      get cityPedestrians() { return cityPopulation?.count ?? 0; },
      get cityVehicles() {
        return engine.traffic.vehicles.filter((vehicle) => vehicle.id.startsWith("CITY_VEH_")).length;
      },
      get cityWalkers() { return cityPopulation?.walkingCount ?? 0; },
      get cityGathering() { return cityPopulation?.gatheringCount ?? 0; },
      get cityPedestrianBehavior() { return cityPopulation?.behaviorCounts(); },
      bus06ConnectorEdges: extension.bus06Connector?.edgeIds.length ?? 0,
      bus06ConnectorStreet: extension.bus06Connector?.streetId ?? null,
    };

    const poolAppearanceAt = (x:number,y:number,z:number) => {
      const {deck} = RESIDENCE_POOL;
      const distance = Math.hypot(Math.max(deck.x0-x,0,x-deck.x1), Math.max(deck.z0-z,0,z-deck.z1));
      return Number(Boolean(residenceStream?.detailed))
        * (1-THREE.MathUtils.smoothstep(distance,2,11)) * (1-THREE.MathUtils.smoothstep(y,3,7));
    };
    return {
      city, layer, trafficExtension: extension, diagnostics,
      getUrbanAuditSignals() {
        return citySignals?.approaches.flatMap(approach=>{
          const pole=citySignals.groups.get(approach.intersectionId)?.getObjectByName(`signal-${approach.edgeId}`);
          return pole ? [{intersectionId:approach.intersectionId,edgeId:approach.edgeId,x:pole.position.x,z:pole.position.z,
            faceX:-approach.heading.dx,faceZ:-approach.heading.dz}] : [];
        }) ?? [];
      },
      startAmbientLife: () => ambientQueue?.start(),
      getStreamingPerf: () => ({ gpu: assetReveal.gpuStats(), hydration: engine.streamer.hydrationStats() }),
      poolOpticsAt: poolAppearanceAt,
      prepareResidenceAt(x: number,z: number) { residenceStream?.prepare(x,z); },
      async prepareResumeResidence(signal: AbortSignal) {
        const pose = options.resumePosition;
        if (!residenceStream || !pose) return !signal.aborted;
        const ready = await residenceStream.prepareCovered(pose.x,pose.z,signal);
        if (ready && residence) residence.prefetchPool(new THREE.Vector3(pose.x,pose.y ?? 1.62,pose.z));
        return ready;
      },
      getResidenceStreamStats: () => ({
        built: residenceStream?.built ?? false,
        detailed: residenceStream?.detailed ?? false,
        pending: residenceStream?.pending ?? false,
        buildMs: Math.round(residenceBuildMs),
        maxBuildSliceMs: Math.round(residenceMaxBuildSliceMs),
      }),
      update(dt: number, elapsedSeconds: number, rawFrameSeconds = dt) {
        if (cancelled) return;
        coreAttachment.update(dt, elapsedSeconds);
        const { x, z } = engine.camera.position;
        const { nightFactor, wetness, timeOfDay, rainIntensity } = engine.atmosphere.state;
        layer.update(x, z, nightFactor, wetness, elapsedSeconds, rainIntensity, engine.atmosphere.sunDir);
        thiNgheBridge?.update(x,z);
        const residenceInView=residenceStream?.update(x,z,rawFrameSeconds);
        // The district can prefetch props even while only its distant skyline is attached.
        residence?.prefetchPool(engine.camera.position);
        if (residenceInView) residence?.update(dt,nightFactor,engine.camera.position,engine.atmosphere.sunDir,engine.atmosphere.skyMat.uniforms.uCloudCover.value);
        else residenceSkyline?.setNight(nightFactor);
        cityPopulation?.update(dt, x, z, engine.atmosphere.state.rainIntensity);
        petrolimex?.update(nightFactor, x, z, dt);
        showroom?.update(x, z);
        riderHelmets?.update(dt);
        vinfast?.update(x, z, nightFactor);
        if (vinfast && Math.hypot(x - VINFAST_X, z + 53.7) < 80) {
          for (const spot of SHOWROOM_DISPLAY_CARS) displayCars.place(vinfast.display, spot, .011, VINFAST_FLOOR_Y + .011,
            () => unregisterDisplayCars?.(spot));
        }
        // Request the files on the ramp approach, not at boot or while passing the tower above B1.
        const { box, ramp, y } = RESIDENCE_GARAGE;
        if (garageDisplay && engine.camera.position.y < 4.3 && x > box.x0 - 12 && x < box.x1 + 12
          && z > box.z0 - 4 && z < ramp.z1 + 24) {
          for (const spot of GARAGE_DISPLAY_CARS) displayCars.place(garageDisplay, spot, y + .012, y + .012);
        }
        vinfastStaff?.update(dt, timeOfDay, x, z);
        assetReveal.refreshPriority();
        wildlife?.update(dt, x, z, Math.min(.2, rawFrameSeconds));
        if (layer.wind?.uTime) layer.wind.uTime.value = elapsedSeconds;
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
