import { CART_VENDOR_INVITATION, createCartVendorCallout } from "./streetCart/cartVendorCallout";
import { CART_VENDOR_CALL_MS, CART_VENDOR_SERVICE_SECONDS } from "./streetCart/cartVendorVoice";
import { isCartInspectionTurn } from "./streetCart/cartQrInspection";
import { aimAtCartReceipt } from "./streetCart/cartReceiptPresentation";
import { CART_SITE, cartRange, cartReturnLook, createCartInteraction, type CartView } from "./streetCart/cartInteraction";
import type { CartDrink, CartTurn } from "./streetCart/cartDialogue";
import { mountStreetCart } from "./streetCart/mountStreetCart";
import { waitForRoomBackgroundTurn } from "./roomBackgroundTurn";
/**
 * Chapter 1 host for the Saigon open world and its city expansion around Room 6.07.
 *
 * The open world shares the room's renderer. Every room frame it runs and draws the street from the room camera
 * (colour + depth); the room composites itself over it, so through the open door and the open window the player
 * sees the live street and walks out and back in with no cut. Nothing inside the room changes: the room engine
 * keeps its props, story port and UI, and only gains a real door and a real outside.
 */
import { installChapterBusRide, type ChapterBusRideHost } from "./chapterBusRide";
import { mountChapterBusStopDisplays } from "./chapterBusStopDisplay";
import { mountChapterSuperCub } from "./chapterSuperCub";
import { chapterDriverCustomResponse, chapterDriverReplies, DRIVER_ASK_FARE, DRIVER_BOARD_LINE_SECONDS, DRIVER_TAKE_RIDE } from "./chapterSuperCubDialogue";
import type { ActiveStoryNpcDialogue } from "../../testbus/openworld/simulation/storyNpcs";
import { ROUTE } from "../../testbus/openworld/simulation/transit";
import type { RoomStoryBridge } from "./roomStoryBridge";
import { bindChapterTrafficClock } from "./chapterTrafficClock";
import { bindStreetAmbience, bindStreetIdleCamera, hasWalkingInput } from "./chapterStreetPresentation";
import type { PlacedPlayerPose } from "../../../game/saves/playerPlacement";
import { superCubVoiceHoldSeconds } from "../voice/mission02Voice";
import { i18n } from "../../../i18n";
import type { ChapterTimeline } from "../world/chapterTimeline";
import { mountGameplayDogEncounter } from "./saigonDog/mountDogEncounter";
import type { DogEncounterHost, DogEncounterHud } from "./saigonDog/dogEncounter";
import { loadStreetFurniture } from "../../khupho/world/streetFurniture";
import type { Engine as RoomEngine } from "../../roomv2/game/engine";
import { waitForRoomPresentation } from "../../roomv2/game/roomEntryTimeout";
import type { OpenWorldEngine, OpenWorldSnapshot } from "../../testbus/openworld/world/OpenWorldEngine";
import type { TransitHost, TransitEvent } from "../../testbus/openworld/simulation/transit";
import type { StoryNpcRuntimeContext } from "../../../game/narrative/chapter1/storyCast";
import type { mountSaigonCity } from "../../citymap/mountSaigonCity";
import { createSaigonMinimapMap, type SaigonMinimapMap } from "../hud/saigonMinimapMap";

const EMPTY_KEYS: ReadonlySet<string> = new Set();

export interface OutsideWorldHooks {
  /** HUD data (about 8 times a second). `outdoors` is true while the player is out of the room. */
  onSnapshot: (snap: OpenWorldSnapshot, outdoors: boolean, dog?: DogEncounterHud, canFastForwardRide?: boolean, map?: SaigonMinimapMap, cart?: CartView) => void;
  /** Only Chapter 1 supplies its wallet; no dog challenge in the standalone preview. */
  dogEncounterHost?: DogEncounterHost;
  timeline?: ChapterTimeline;
  resumePose?: PlacedPlayerPose;
  /** New Game and indoor Continue only; outdoor restores still require a complete street. */
  roomFirst?: boolean;
  /** New Game only: a canonical opening window frame is part of the entry gate. */
  onOpeningWindowReady?: () => void;
  signal?: AbortSignal;
  cubBridge?: RoomStoryBridge;
  /** Bus 06 events from the route controller, for the chapter store. */
  onTransit?: (event: TransitEvent) => void;
  transitHost?: Pick<TransitHost, "chapterSeconds" | "wallet"> & ChapterBusRideHost;
  /** A street NPC reply selected by the player; the host may return updated narrative context. */
  onStoryReply?: (npcId: string, replyId: string) => Partial<StoryNpcRuntimeContext> | void;
  /** A street Story NPC conversation opened; the host may return updated narrative context synchronously. */
  onStoryStart?: (npcId: string) => Partial<StoryNpcRuntimeContext> | void;
}

export interface OutsideWorldHandle {
  readonly world: OpenWorldEngine;
  dispose(): void;
  selectStoryReply?(index: number): void;
  closeStoryDialogue?(): void;
  cartActions?: { choose(turn: CartTurn, drink?: CartDrink): void; scan(): boolean; transfer(): boolean };
}

let checkpointFurniture: Promise<void> | undefined;
function loadCheckpointFurniture(): Promise<void> {
  // A return from the menu and the preloader may overlap; share decode/preparation once.
  checkpointFurniture ??= loadStreetFurniture().catch((error: unknown) => {
    checkpointFurniture = undefined;
    throw error;
  });
  return checkpointFurniture;
}
const loadNativeStreet = () => Promise.all([
  import("../../testbus/openworld/world/OpenWorldEngine"),
  import("./chapterStreetCheckpoint"),
] as const);

/** Start downloads and decoding while the room renderer warms; do not mount another scene. */
export function prewarmOpeningWindow(): Promise<unknown> {
  return Promise.all([loadNativeStreet(), loadCheckpointFurniture()]);
}

export function prewarmStreetCheckpoint(): Promise<unknown> {
  return Promise.all([loadNativeStreet(), loadCheckpointFurniture(), import("../../citymap/mountSaigonCity")]);
}

/** Builds the open world around the room. Resolves null where it cannot start (the room keeps its own city). */
export async function attachOutsideWorld(room: RoomEngine, hooks: OutsideWorldHooks): Promise<OutsideWorldHandle | null> {
  const container = room.renderer.domElement.parentElement;
  if (!container) return null;
  let world: OpenWorldEngine;
  const roomFirst = hooks.roomFirst === true && !hooks.resumePose;
  const prepareOpeningWindow = roomFirst && !!hooks.onOpeningWindowReady;
  let radarMap: SaigonMinimapMap | undefined;
  const cart = hooks.cubBridge ? createCartInteraction(hooks.cubBridge.streetCart) : null;
  const vendorCallout = createCartVendorCallout();
  const vendorMayInvite = () => hooks.cubBridge?.streetCart.payment() === "unpaid";
  let cartInviteUntil = 0;
  let serving: { elapsed: number; putAway: boolean } | null = null;
  const cartLocale = () => i18n.language?.startsWith("vi") ? "vi" : "en";
  const cartReceiptLookTarget = { x: 0, z: 0 };
  let streetCart: ReturnType<typeof mountStreetCart> = null;
  const cartPose = () => ({ x: world.feet.x, y: world.feet.y, z: world.feet.z, yaw: world.yaw, pitch: world.pitch });
  let dog: ReturnType<typeof mountGameplayDogEncounter> | undefined;
  let ride: ReturnType<typeof installChapterBusRide> = null;
  let cub: ReturnType<typeof mountChapterSuperCub> | null = null;
  let driverLine = 2_000_000;
  let shownDriverLine: number | null = null;
  let shownDriverChoices: ReturnType<typeof chapterDriverReplies> = [];
  let driverResponse: { sourceKey: number; dialogue: ActiveStoryNpcDialogue; boardIn?: number } | null = null;
  const driverTurn = (native: ActiveStoryNpcDialogue) =>
    driverResponse?.sourceKey === native.lineKey ? driverResponse.dialogue : native;
  let checkpointStreetFeet: typeof import("./chapterStreetCheckpoint").checkpointStreetFeet;
  let restoreStreetFeet: typeof import("./chapterStreetCheckpoint").restoreStreetFeet;
  try {
    const [[{ OpenWorldEngine: World }, checkpoint]] = await Promise.all([
      loadNativeStreet(), loadCheckpointFurniture(),
    ]);
    ({ checkpointStreetFeet, restoreStreetFeet } = checkpoint);
    if (room.disposed || hooks.signal?.aborted) return null;
    if (roomFirst && !await waitForRoomBackgroundTurn(room, hooks.signal, prepareOpeningWindow)) return null;
    if (room.disposed || hooks.signal?.aborted) return null;
    world = new World(container, (snap) => {
      const canFastForwardRide = snap.onBus && ride?.canFastForward() === true;
      const passenger: { onBus: boolean } = world;
      const seatedWithoutFare = snap.onBus && world.route.phase === "boarding" && !world.route.paid &&
        "busSeat" in passenger && passenger.busSeat != null && (hooks.transitHost?.wallet?.read() ?? Infinity) < ROUTE.fare;
      const prompt = cub?.mayTalk() && !cub.dialogue
        ? `[E] ${i18n.t("busRide.superCubTalk", { ns: "chapter1" })}`
        : seatedWithoutFare ? i18n.t("busRide.notEnoughFare", { ns: "chapter1" }) : snap.prompt;
      const native = snap.storyDialogue;
      const driver = cub && native?.npcId === "unverified_driver" ? driverTurn(native) : null;
      shownDriverLine = driver?.lineKey ?? null;
      shownDriverChoices = cub && driver ? chapterDriverReplies(driver, cub.mayBoard(true)) : [];
      const dialogue = cub?.dialogue ?? (cub && driver ?
        { ...driver, turn: { ...driver.turn, replies: shownDriverChoices } } : native);
      const snapshot = dialogue ? { ...snap, prompt: null, storyDialogue: dialogue } :
        cub?.active ? { ...snap, prompt: null } : prompt === snap.prompt ? snap : { ...snap, prompt };
      if (cart && streetCart?.ready && room.outdoors && !room.isEntryCovered && !world.onBus) {
        const scene = cartRange(cartPose());
        const view = cart.view(scene);
        const available = hooks.cubBridge?.streetCart.payment() === "unpaid" &&
          !view.bank && !view.turn && !dialogue && !hooks.cubBridge?.overlayOpen();
        const now = performance.now();
        const invitation = available && now < cartInviteUntil
          ? CART_VENDOR_INVITATION[cartLocale()] : null;
        // Use the live counter hit for E; a prior invitation or an unrelated street prompt must not gate it.
        const canTalk = !dialogue && !cub?.active && !hooks.cubBridge?.overlayOpen() && cart.canInteract(scene);
        if (view.turn || view.bank || invitation || canTalk) {
          const prompt = canTalk
            ? `[E] ${cartLocale() === "vi" ? "Nói chuyện với cô bán cà phê" : "Talk to the coffee vendor"}` : snapshot.prompt;
          const phoneHint = view.bank && !view.paid && !view.scanned && !prompt
            ? `[P] ${cartLocale() === "vi" ? "Mở điện thoại để quét mã" : "Open phone to scan the code"}` : null;
          hooks.onSnapshot({ ...snapshot, prompt: view.turn ? null : prompt ?? phoneHint }, true, dog?.hud, canFastForwardRide, radarMap, {
            ...view, invitation, inspectionPending: isCartInspectionTurn(view.turn) && !streetCart.inspectedQr,
            showReceipt: view.turn === "check-payment" && view.paid && !streetCart.receiptRead,
          });
          return;
        }
      }
      hooks.onSnapshot(snapshot, room.outdoors, dog?.hud, canFastForwardRide, radarMap);
    }, {
      renderer: room.renderer,
      viewTarget: room.cityRT,
      roomFirst,
      deferDistrictLife: Boolean(hooks.resumePose),
      deferSkyProbes: true,
      clockHours: () => (room.storyClockSeconds === null ? null : (room.storyClockSeconds + (hooks.timeline?.readFractionSeconds() ?? 0)) / 3600),
      onDoor: () => room.toggleOutsideDoor(),
      onThunder: (intensity) => room.outsideThunder(intensity),
      onTransit: hooks.onTransit,
      transitHost: hooks.transitHost,
      onStoryReply: hooks.onStoryReply,
      onStoryStart: hooks.onStoryStart,
    },true);
  } catch (error) {
    console.error("Outside world failed to start, keeping the built-in city:", error);
    return null;
  }
  // The first canonical street draw still gets all original reflection probes.
  // Keeping the world unattached while one bake runs per paint avoids issuing
  // 18 cube face renders plus filtering in one main-thread burst.
  try {
    while (world.atmosphere.skyProbePending) {
      if (!await waitForRoomBackgroundTurn(room, hooks.signal, prepareOpeningWindow || Boolean(hooks.resumePose)) || room.disposed) {
        world.dispose();
        return null;
      }
      world.atmosphere.bakeNextSkyProbe();
    }
  } catch (error) {
    world.dispose();
    console.error("Outside sky probes failed to start, keeping the built-in city:", error);
    return null;
  }
  if (cart && world.street?.solids && world.outdoorRoot) streetCart = mountStreetCart(world);
  const authoredRadarBuildings = [
    ...(world.boardingHouse?.solidsGround ?? []),
    ...(world.boardingHouse?.solidsUpper ?? []),
    ...(world.street?.solids ?? []),
    ...(world.districts?.solids ?? []),
  ].filter(({x0,x1,z0,z1}) => x1-x0 >= 3.5 && z1-z0 >= 3.5);
  radarMap = createSaigonMinimapMap(undefined, null, authoredRadarBuildings, false, world.traffic.graph);
  if (hooks.transitHost) {
    const transitHost = hooks.transitHost;
    // Read the seat selected by the existing boarding controller without changing TestBus.
    // Standing in the aisle (or at the stop) never unlocks transit fast-forward.
    const passenger: { onBus: boolean } = world;
    const passengerSeated = () => passenger.onBus && "busSeat" in passenger && passenger.busSeat != null;
    ride = installChapterBusRide(world.route, {
      ...transitHost,
      ridePlayable: () => !document.hidden && transitHost.ridePlayable(),
    }, {
      passengerSeated,
      replan: () => {
        const { x, z, yaw, speed, accel } = world.route;
        const trafficYaw = Math.PI + yaw;
        world.traffic.syncBus06(x, z, trafficYaw, speed, accel, world.feet.x, world.feet.z);
        return world.traffic.planBus06(x, z, 12, { yaw: trafficYaw, aggressive: true });
      },
    });
    if (ride) {
      // The Chapter 1 timetable exclusively controls arrival. Preserve all other E
      // interactions and the original TestBus/Saigon preview routes.
      world.callBus = () => false;
    }
  }
  if (hooks.cubBridge) {
    cub = mountChapterSuperCub(world, hooks.cubBridge.superCubHost, cartLocale);
  }
  const stopBoards = ride ? mountChapterBusStopDisplays(world.outdoorRoot, () => ride!.getStopArrivals()) : null;
  const unbindTrafficClock = hooks.timeline ? bindChapterTrafficClock(world.traffic, hooks.timeline) : undefined;
  const ambience = world.traffic?.audio ? bindStreetAmbience(world.traffic.audio) : undefined;
  const stableCamera = world.camera && world.feet ? bindStreetIdleCamera(world) : undefined;
  const activeDelta = (dt: number) => hooks.timeline && (!hooks.timeline.isRunning() || document.hidden) ? 0 : dt;
  if (hooks.dogEncounterHost) dog = mountGameplayDogEncounter(world, hooks.dogEncounterHost);
  // Dev-only handle for the browser console and automated checks; never set in production builds.
  const debugWindow = window as unknown as { __outsideWorld?: OpenWorldEngine };
  if (import.meta.env.DEV) debugWindow.__outsideWorld = world;
  let city: ReturnType<typeof mountSaigonCity> | null = null;
  let disposed = false;
  const cityLayoutAbort = new AbortController();
  const relayLayoutAbort = () => cityLayoutAbort.abort(hooks.signal?.reason);
  if (hooks.signal?.aborted) relayLayoutAbort();
  else hooks.signal?.addEventListener("abort", relayLayoutAbort, { once: true });
  const cityLayoutSignal = cityLayoutAbort.signal;
  // Keep the wet glass neutral until the final skyline/sky is stable and has drawn.
  // The canonical boarding house and base street remain the fallback if expansion fails.
  // Indoor entries can reveal the real native street as soon as it has drawn.
  // It is already the canonical skyline, not the standalone room's old miniature.
  // An expansion mount must not briefly hide those same windows again.
  let windowFrameAtSettle: number | undefined = roomFirst ? world.windowFrameId : undefined;
  const settleWindow = () => { if (!roomFirst) windowFrameAtSettle = world.windowFrameId; };
  let openingWindowReported = false;
  let citySeconds = 0;
  let ambientPending = true;
  let districtLifePending = roomFirst || Boolean(hooks.resumePose);
  const startVisibleLife = () => {
    if (room.isEntryCovered || (roomFirst && !room.outdoors) || (hooks.timeline && !hooks.timeline.isRunning())) return;
    if (districtLifePending && room.outdoors) {
      districtLifePending = false;
      world.districts?.startOptionalLife?.();
    }
    if (!city || !ambientPending) return;
    ambientPending = false;
    city.startAmbientLife();
  };
  let cancelCityMount: (() => void) | undefined;
  const updateCity = (dt: number) => {
    if (!city) return;
    const safeDt = Math.min(.05, Math.max(0, dt));
    citySeconds += safeDt;
    city.update(safeDt, citySeconds, dt);
  };
  room.setOutside({
    stepView: (dt, pose) => {
      const delta = activeDelta(dt);
      const preparingWindow = prepareOpeningWindow && !openingWindowReported;
      world.stepView(delta, preparingWindow ? { ...pose, windowInView: true } : pose);
      if (preparingWindow && windowFrameAtSettle !== undefined && world.windowFrameId > windowFrameAtSettle) {
        openingWindowReported = true;
        hooks.onOpeningWindowReady?.();
      }
      stopBoards?.update();
      startVisibleLife();
      if (delta > 0) updateCity(delta);
      if (delta > 0 || hooks.dogEncounterHost?.isPaused?.()) dog?.update(delta, false);
    },
    enterPlay: (eye, yaw, pitch) => world.enterPlay(eye, yaw, pitch),
    checkpointFeet: () => checkpointStreetFeet(world, cub?.active === true),
    restoreCheckpoint: (pose) => restoreStreetFeet(world, pose, city?.city?.apartmentClearance?.parcel),
    stepPlay: (dt, input) => {
      const delta = activeDelta(dt);
      if (driverResponse?.boardIn !== undefined && cub) {
        driverResponse.boardIn -= delta;
        if (driverResponse.boardIn <= 0) {
          const source = world.storyNpcs.getActiveDialogue();
          const sameOffer = source?.npcId === "unverified_driver" && source.lineKey === driverResponse.sourceKey;
          if (sameOffer && !cub.start()) world.closeStoryDialogue();
          driverResponse = null;
        }
      }
      streetCart?.step(!world.onBus && room.outdoors);
      const pose = streetCart?.ready ? { ...cartPose(), yaw: input.yaw, pitch: input.pitch } : null;
      const cartScene = pose ? cartRange(pose) : null;
      if (pose && cartScene && cart && !world.onBus) {
        const now = performance.now();
        const nearCart = Math.abs(pose.x - CART_SITE.x) < 5 && Math.abs(pose.z - CART_SITE.z) < 7;
        const view = nearCart ? cart.view(cartScene) : null;
        const invite = vendorCallout.step({
          position: pose, yaw: pose.yaw, nowMs: now,
          available: view !== null && delta > 0 && Math.abs(pose.y - CART_SITE.y) < .65 && room.outdoors && !room.isEntryCovered &&
            !cub?.active && !hooks.cubBridge?.overlayOpen() && !view.bank && !view.turn &&
            vendorMayInvite() && !world.storyNpcs.getActiveDialogue(),
        });
        if (invite.showInvitation) cartInviteUntil = now + CART_VENDOR_CALL_MS[cartLocale()];
      }
      const order = cartScene && cart?.view(cartScene);
      if (pose && order?.turn === "serve" && order.drink) {
        if (!serving) {
          serving = { elapsed: 0, putAway: false };
          streetCart?.takeOrder(order.drink, pose);
        }
        serving.elapsed += Math.min(.10, delta);
      } else {
        serving = null;
      }
      const delivery = streetCart?.stepDelivery(delta, input.yaw);
      if (serving) {
        serving.putAway ||= delivery?.canPay === true;
        if (serving.putAway && serving.elapsed >= CART_VENDOR_SERVICE_SECONDS[cartLocale()]) cart?.finishHandoff();
      }
      const receipt = order?.turn === "check-payment" && order.paid
        ? aimAtCartReceipt(cartReceiptLookTarget, world.feet, input.yaw)
        : undefined;
      const inspection = streetCart?.stepQrInspection(isCartInspectionTurn(order?.turn), delta, receipt);
      const cartHold = cartScene && !world.onBus && !cub?.active && !world.storyNpcs.getActiveDialogue()
        && cart?.hold(cartScene, hasWalkingInput(input.keys) || !cartScene.counter, hooks.cubBridge?.overlayOpen() === true);
      const mounted = cub?.step(delta, input.yaw, input.pitch);
      const talkYaw = cub?.updateDialogue(delta, mounted?.yaw ?? input.yaw);
      const camera = (cartHold && pose ? cartReturnLook(pose, delta, order?.turn === "serve" ? delivery?.target : isCartInspectionTurn(order?.turn) ? inspection ?? undefined : undefined) : null) ?? mounted ?? (talkYaw != null ? { yaw: talkYaw, pitch: input.pitch * Math.exp(-delta * 6) } : null);
      const phoneLocksWalking = hooks.cubBridge?.cartPhoneStopsWalking() === true;
      const playInput = camera ? { ...input, yaw: camera.yaw, pitch: camera.pitch, keys: EMPTY_KEYS } :
        phoneLocksWalking ? { ...input, keys: EMPTY_KEYS } : input;
      const playStep = () => world.stepPlay(delta, playInput);
      const out = stableCamera ? stableCamera.step(delta <= 0 || !hasWalkingInput(playInput.keys), playStep) : playStep();
      stopBoards?.update();
      startVisibleLife();
      if (delta > 0) updateCity(delta);
      if (delta > 0 || hooks.dogEncounterHost?.isPaused?.()) dog?.update(delta, !out.inRoom);
      return camera ? { ...out, moved: 0, rideCamera: { yaw: camera.yaw, pitch: camera.pitch } } : out;
    },
    interact: () => {
      if (cub && (cub.active || cub.talk())) return;
      // Repeated E in a driver conversation must never pick a paid option on the player's behalf.
      const active = cub ? world.storyNpcs.getActiveDialogue() : null;
      if (cub && active?.npcId === "unverified_driver" && !active.closing) return;
      if (cart && streetCart?.ready && room.outdoors && !room.isEntryCovered && !world.onBus && !hooks.cubBridge?.overlayOpen()
        && !world.storyNpcs.getActiveDialogue()) {
        const scene = cartRange(cartPose());
        if (cart.view(scene).turn || cart.interact(scene)) return;
      }
      if (world.hudPrompt !== null || !dog?.interact()) world.interact();
    },
    confirm: () => {
      if (cub?.active) return;
      if (ride?.canFastForward()) { ride.fastForward(); return; }
      if (!hooks.transitHost || (!document.hidden && hooks.transitHost.ridePlayable())) world.confirmRide();
    },
    setMuted: (muted) => {
      world.setStreetMuted(muted);
      dog?.setMuted(muted);
    },
    setSfxVolume: (volume) => world.setStreetSfxVolume(volume),
    setDucked: (on) => ambience?.setDucked(on),
    setGraphicsQuality: (quality) => world.setChapterGraphicsQuality(quality),
    backdrop: () => world.backdrop,
    windowFrame: () => windowFrameAtSettle !== undefined && world.windowFrameId > windowFrameAtSettle
      ? world.windowFrameId : null,
    exposure: () => 1.26 + 0.16 * world.atmosphere.state.nightFactor,
    rainAmount: () => world.atmosphere.state.rainIntensity,
    daylight: () => 1 - world.atmosphere.state.nightFactor,
    neutralOptics: () => city?.poolOpticsAt(world.feet.x, world.feet.y, world.feet.z) ?? 0,
  });
  // Attach the original room/street bridge first. The city can load after the
  // room is interactive, and a slow/failed city asset never blocks the chapter.
  const cityReady = import("../../citymap/mountSaigonCity").then(async ({ mountSaigonCity: mount, prepareSaigonCityLayout }) => {
    // The first room camera only needs the native window skyline. Keep the
    // optional city expansion's layout and activation off the covered entry.
    if (prepareOpeningWindow && !await waitForRoomBackgroundTurn(room, cityLayoutSignal)) return;
    if (disposed || room.disposed || cityLayoutSignal.aborted) return;
    const preparedCity = await prepareSaigonCityLayout(world, cityLayoutSignal);
    if (disposed || room.disposed || cityLayoutSignal.aborted) return;
    const attachCity = async () => {
      if (disposed || room.disposed || hooks.signal?.aborted) return;
      try {
        const feet = hooks.resumePose?.position;
        city = mount(world, {
          preparedCity,
          recoverAuthoredTraffic: true,
          skyPresentation: "chapter",
          deferAmbient: true,
          ...(room.quality === "low" ? { lowPoolDetail: true } : {}),
          ...(feet ? { deferResumeResidence: true, resumePosition: { x: feet[0], z: feet[2], ...(feet[1] > 12 ? { y: feet[1] + 1.62 } : {}) } } : {}),
        });
        if (feet && !await city.prepareResumeResidence(cityLayoutSignal)) return;
        if (disposed || room.disposed || cityLayoutSignal.aborted) return;
        if (city.layer?.surface) radarMap = createSaigonMinimapMap(city.city,city.layer.surface,authoredRadarBuildings,city.layer.vinfastSiteReady,world.traffic.graph,true);
      }
      catch (error) {
        city?.dispose();
        city = null;
        console.error("Saigon expansion failed to attach, keeping the original street:", error);
      }
      finally { settleWindow(); }
    };
    if (hooks.resumePose) await attachCity(); // Restore only once both the terrain and its colliders exist.
    else if (roomFirst) {
      if (await waitForRoomBackgroundTurn(room, cityLayoutSignal)) await attachCity();
    } else if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(attachCity, { timeout: 1500 });
      cancelCityMount = () => window.cancelIdleCallback(id);
    } else {
      const id = window.setTimeout(attachCity, 32);
      cancelCityMount = () => window.clearTimeout(id);
    }
  }).catch((error: unknown) => {
    if (!disposed && !cityLayoutSignal.aborted) {
      console.error("Saigon expansion failed to load, keeping the original street:", error);
      settleWindow();
    }
  }).finally(() => hooks.signal?.removeEventListener("abort", relayLayoutAbort));
  const handle: OutsideWorldHandle = {
    world,
    selectStoryReply(index) {
      if (cub?.dialogue) { cub.chooseReply(index); return; }
      const active = cub ? world.storyNpcs.getActiveDialogue() : null;
      if (cub && active?.npcId === "unverified_driver") {
        const visible = driverTurn(active);
        if (visible.lineKey !== shownDriverLine) return;
        const reply = shownDriverChoices[index];
        if (!reply || visible.closing) return;
        if (reply.id === DRIVER_TAKE_RIDE && !cub.mayBoard(true)) return;
        if (reply.id === DRIVER_ASK_FARE || reply.id === DRIVER_TAKE_RIDE) {
          driverResponse = {
            sourceKey: active.lineKey,
            dialogue: chapterDriverCustomResponse(visible, reply, ++driverLine),
            ...(reply.id === DRIVER_TAKE_RIDE ? { boardIn: superCubVoiceHoldSeconds(reply.voiceId, cartLocale(), DRIVER_BOARD_LINE_SECONDS) } : {}),
          };
          return;
        }
        const sourceIndex = active.turn.replies.findIndex((entry) => entry.id === reply.id);
        if (sourceIndex >= 0) {
          driverResponse = null;
          world.selectStoryReply(sourceIndex);
        }
        return;
      }
      world.selectStoryReply(index);
    },
    cartActions: cart ? {
      choose: (turn, drink) => {
        if (isCartInspectionTurn(turn) && !streetCart?.inspectedQr) return;
        cart.choose(turn, drink);
      },
      scan: () => !!(streetCart?.ready && room.outdoors && !world.onBus && cart.onScan(cartRange(cartPose()))),
      transfer: () => streetCart?.ready && room.outdoors && !world.onBus ? cart.transfer(cartRange(cartPose())) : false,
    } : undefined,
    closeStoryDialogue() {
      cart?.close();
      driverResponse = null;
      if (cub?.dialogue) cub.closeDialogue();
      else world.closeStoryDialogue();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      hooks.signal?.removeEventListener("abort", cancelAttachment);
      cityLayoutAbort.abort();
      cancelCityMount?.();
      if (!room.disposed) room.setOutside(null);
      streetCart?.dispose();
      dog?.dispose();
      city?.dispose();
      cub?.dispose();
      stopBoards?.dispose();
      unbindTrafficClock?.();
      ambience?.dispose();
      stableCamera?.dispose();
      if (debugWindow.__outsideWorld === world) delete debugWindow.__outsideWorld;
      world.dispose();
    },
  };
  let resumeAwaitingFrame = Boolean(hooks.resumePose);
  const cancelAttachment = () => {
    handle.dispose();
    // Detaching after a failed first draw returns the engine to the room. Keep
    // the original saved street pose available to any subsequent autosave.
    if (resumeAwaitingFrame && hooks.resumePose && !room.disposed)
      room.holdStreetCheckpoint(hooks.resumePose);
  };
  if (hooks.signal?.aborted || room.disposed) {
    handle.dispose();
    return null;
  }
  hooks.signal?.addEventListener("abort", cancelAttachment, { once: true });
  if (hooks.resumePose) {
    // City preparation can legitimately be slow. The short frame-only timeout
    // does not begin until the actual saved position has a world to restore to.
    await cityReady;
    if (disposed || room.disposed || hooks.signal?.aborted) {
      handle.dispose();
      return null;
    }
    try {
      if (room.finishCheckpointRestore(hooks.resumePose)) world.requestHudSnapshotOnNextFrame();
      if (room.waitForCheckpointFrame)
        await waitForRoomPresentation(signal => room.waitForCheckpointFrame(signal), hooks.signal);
    } catch (error) {
      cancelAttachment();
      if (hooks.signal?.aborted || room.disposed) return null;
      throw error;
    }
    if (disposed || room.disposed || hooks.signal?.aborted) {
      handle.dispose();
      return null;
    }
  }
  resumeAwaitingFrame = false;
  return handle;
}
