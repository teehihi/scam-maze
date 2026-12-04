import { Quaternion, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { attachOutsideWorld, OutsideWorldHooks } from "./outsideWorld";
let outsideWorld: typeof import("./outsideWorld");
import { RoomStoryBridge } from "./roomStoryBridge";
import { ChapterTimeline } from "../world/chapterTimeline";
import { CART_BODY, CART_SITE, CART_VENDOR } from "./streetCart/cartInteraction";
import { resolveStoryNpcDialogue } from "../../../game/narrative/chapter1/storyCast";
import type { ActiveStoryNpcDialogue } from "../../testbus/openworld/simulation/storyNpcs";
import type { OpenWorldEngine, OpenWorldSnapshot } from "../../testbus/openworld/world/OpenWorldEngine";
import { ROOM_ENTRY_TIMEOUT_MS } from "../../roomv2/game/roomEntryTimeout";

type ExternalHost = NonNullable<ConstructorParameters<typeof OpenWorldEngine>[2]>;
type Room = Parameters<typeof attachOutsideWorld>[0];
type OutsideView = NonNullable<Parameters<Room["setOutside"]>[0]>;
const mocks = vi.hoisted(() => ({
  furniture: vi.fn(),
  constructor: vi.fn(),
  mount: vi.fn(),
  prepareCity: vi.fn(),
  prepareResumeResidence: vi.fn(),
  reflectProbePending: vi.fn(),
  bakeReflectProbe: vi.fn(),
  update: vi.fn(),
  disposeCity: vi.fn(),
  startAmbientLife: vi.fn(),
  startOptionalLife: vi.fn(),
  disposeWorld: vi.fn(),
  stepView: vi.fn(),
  stepPlay: vi.fn(),
  enterPlay: vi.fn(),
  requestHudSnapshot: vi.fn(),
  interact: vi.fn(),
  confirm: vi.fn(),
  mute: vi.fn(),
  mountCub: vi.fn(),
  nativeDialogue: vi.fn(),
  selectNativeReply: vi.fn(),
  closeNativeDialogue: vi.fn(),
  mountStreetCart: vi.fn(),
}));

vi.mock("../../khupho/world/streetFurniture", () => ({ loadStreetFurniture: mocks.furniture }));
vi.mock("./streetCart/mountStreetCart", () => ({ mountStreetCart: mocks.mountStreetCart }));
vi.mock("./chapterSuperCub", () => ({ mountChapterSuperCub: mocks.mountCub }));
vi.mock("../../citymap/mountSaigonCity", () => ({ mountSaigonCity: mocks.mount, prepareSaigonCityLayout: mocks.prepareCity }));
vi.mock("../../testbus/openworld/world/OpenWorldEngine", () => ({
  OpenWorldEngine: class {
    atmosphere = { state: { nightFactor: .4, rainIntensity: .1 },
      get skyProbePending() { return mocks.reflectProbePending(); }, bakeNextSkyProbe: mocks.bakeReflectProbe };
    backdrop = { texture: "street" };
    windowFrameId = 0;
    street = { solids: [] };
    outdoorRoot = {};
    feet = new Vector3();
    yaw = 0;
    pitch = 0;
    onBus = false;
    districts = { startOptionalLife: mocks.startOptionalLife };
    traffic = { signals: { update: vi.fn() }, step: vi.fn() };
    storyNpcs = { getActiveDialogue: mocks.nativeDialogue };
    selectStoryReply = mocks.selectNativeReply;
    closeStoryDialogue = mocks.closeNativeDialogue;
    stepView = mocks.stepView;
    stepPlay = mocks.stepPlay;
    enterPlay = mocks.enterPlay;
    requestHudSnapshotOnNextFrame = mocks.requestHudSnapshot;
    interact = mocks.interact;
    confirmRide = mocks.confirm;
    setStreetMuted = mocks.mute;
    dispose = mocks.disposeWorld;
    constructor(...args: Parameters<typeof mocks.constructor>) { mocks.constructor(...args); }
  },
}));

const sampleLens = { fov: 64, aspect: 1.5, near: .1, far: 1000 };
const makeRoom = () => {
  const container = document.createElement("div"), canvas = document.createElement("canvas");
  container.append(canvas);
  let active: OutsideView | null = null;
  const room = {
    renderer: { domElement: canvas },
    cityRT: {},
    storyClockSeconds: 21_600,
    outdoors: false,
    isEntryCovered: false,
    streetPreparationBusy: false,
    setOutside: vi.fn((next: OutsideView | null) => { active = next; }),
    toggleOutsideDoor: vi.fn(),
    outsideThunder: vi.fn(),
    holdStreetCheckpoint: vi.fn(),
    finishCheckpointRestore: vi.fn(() => true),
    waitForCheckpointFrame: vi.fn<Room["waitForCheckpointFrame"]>(() => Promise.resolve()),
  };
  return { room, container, attach: (hooks: OutsideWorldHooks) => outsideWorld.attachOutsideWorld(room as unknown as Room, hooks),
    view: () => active! };
};

describe("Chapter 1 embedded Saigon map", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestIdleCallback", undefined);
    vi.resetModules();
    vi.clearAllMocks();
    mocks.furniture.mockResolvedValue(undefined);
    mocks.prepareCity.mockResolvedValue(undefined);
    mocks.prepareResumeResidence.mockResolvedValue(true);
    mocks.reflectProbePending.mockReturnValue(false);
    mocks.mount.mockReturnValue({ prepareResumeResidence: mocks.prepareResumeResidence, update: mocks.update, dispose: mocks.disposeCity, startAmbientLife: mocks.startAmbientLife });
    mocks.stepPlay.mockReturnValue({ moved: .3, inRoom: false, position: new Vector3() });
    outsideWorld = await import("./outsideWorld");
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("mounts on the same room renderer, retains original chapter bridges, and follows its frames", async () => {
    const fixture = makeRoom();
    const hooks = { onSnapshot: vi.fn(), onStoryStart: vi.fn(), onStoryReply: vi.fn(), onTransit: vi.fn() };
    const host = (await fixture.attach(hooks))!;
    expect(mocks.furniture).toHaveBeenCalledTimes(1);
    expect(mocks.constructor).toHaveBeenCalledOnce();
    const [container, snapshot, external] = mocks.constructor.mock.calls[0] as [HTMLElement, OutsideWorldHooks["onSnapshot"], ExternalHost];
    expect(container).toBe(fixture.container);
    expect(external.renderer).toBe(fixture.room.renderer);
    expect(external.viewTarget).toBe(fixture.room.cityRT);
    expect(external.onStoryStart).toBe(hooks.onStoryStart);
    expect(external.onStoryReply).toBe(hooks.onStoryReply);
    expect(external.onTransit).toBe(hooks.onTransit);
    expect(external.clockHours?.()).toBe(6);
    fixture.room.storyClockSeconds = 36_000;
    expect(external.clockHours?.()).toBe(10);
    expect(snapshot).toBeTypeOf("function");
    external.onDoor?.();
    external.onThunder?.(.5);
    expect(fixture.room.toggleOutsideDoor).toHaveBeenCalledOnce();
    expect(fixture.room.outsideThunder).toHaveBeenCalledWith(.5);
    // The original room is usable even before the heavier city boot completes.
    fixture.view().interact();
    expect(mocks.interact).toHaveBeenCalledOnce();
    expect(mocks.mount).not.toHaveBeenCalled();
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(40);
    expect(mocks.mount).toHaveBeenCalledExactlyOnceWith(host.world, { recoverAuthoredTraffic: true, skyPresentation: "chapter", deferAmbient: true });
    const pose: Parameters<OutsideView["stepView"]>[1] = {
      ...sampleLens, position: new Vector3(1, 2, 3), quaternion: new Quaternion(),
      yaw: 1, pitch: .3, door: 1, window: 0, backdrop: true,
    };
    expect(mocks.startAmbientLife).not.toHaveBeenCalled();
    fixture.view().stepView(.02, pose);
    expect(mocks.startAmbientLife).toHaveBeenCalledOnce();
    expect(mocks.stepView).toHaveBeenCalledWith(.02, pose);
    expect(mocks.update).toHaveBeenLastCalledWith(.02, .02, .02);
    fixture.view().enterPlay(pose.position, pose.yaw, pose.pitch);
    expect(mocks.enterPlay).toHaveBeenCalledWith(pose.position, pose.yaw, pose.pitch);
    const input = { ...sampleLens, keys: new Set(["KeyW"]), yaw: 1, pitch: .3, door: 1 };
    expect(fixture.view().stepPlay(.20, input)).toBe(mocks.stepPlay.mock.results[0].value);
    expect(mocks.stepPlay).toHaveBeenCalledWith(.2, input);
    expect(mocks.update.mock.lastCall).toEqual([.05, expect.closeTo(.07, 6), .2]);
    fixture.view().setMuted?.(true);
    fixture.view().confirm?.();
    expect(mocks.mute).toHaveBeenCalledWith(true);
    expect(mocks.confirm).toHaveBeenCalledOnce();
    mocks.stepPlay.mockReturnValueOnce({ moved: .1, inRoom:true, position: pose.position });
    expect(fixture.view().stepPlay(.02,input).inRoom).toBe(true);

    host.dispose();
    host.dispose();
    expect(fixture.room.setOutside).toHaveBeenLastCalledWith(null);
    expect(mocks.disposeCity).toHaveBeenCalledOnce();
    expect(mocks.disposeWorld).toHaveBeenCalledOnce();
    expect(mocks.disposeCity.mock.invocationCallOrder[0]).toBeLessThan(mocks.disposeWorld.mock.invocationCallOrder[0]);
  });

  it("prepares the original three sky probes on distinct turns before attaching the canonical street", async () => {
    vi.spyOn(document,"hidden","get").mockReturnValue(false);
    try {
      const fixture=makeRoom();
      fixture.room.isEntryCovered=true;
      const times: number[]=[];
      mocks.reflectProbePending.mockImplementation(() => times.length<3);
      mocks.bakeReflectProbe.mockImplementation(() => times.push(performance.now()));
      const host = fixture.attach({onSnapshot:vi.fn(),roomFirst:true,onOpeningWindowReady:vi.fn()});
      await vi.dynamicImportSettled();
      expect(mocks.bakeReflectProbe).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(150);
      const result=(await host)!;
      expect(mocks.bakeReflectProbe).toHaveBeenCalledTimes(3);
      expect(times[1]).toBeGreaterThan(times[0]);
      expect(times[2]).toBeGreaterThan(times[1]);
      expect(mocks.bakeReflectProbe.mock.invocationCallOrder[2]).toBeLessThan(fixture.room.setOutside.mock.invocationCallOrder[0]);
      result.dispose();
    } finally { vi.restoreAllMocks(); }
  });

  it("stops queued sky work and disposes the unattached world on abort", async () => {
    vi.spyOn(document,"hidden","get").mockReturnValue(false);
    try {
      const fixture=makeRoom(), abort = new AbortController();
      mocks.reflectProbePending.mockReturnValue(true);
      const host=fixture.attach({onSnapshot:vi.fn(),signal:abort.signal});
      await vi.dynamicImportSettled();
      expect(mocks.constructor).toHaveBeenCalledOnce();
      abort.abort();
      await vi.advanceTimersByTimeAsync(50);
      expect(await host).toBeNull();
      expect(mocks.bakeReflectProbe).not.toHaveBeenCalled();
      expect(mocks.disposeWorld).toHaveBeenCalledOnce();
      expect(fixture.room.setOutside).not.toHaveBeenCalled();
    } finally { vi.restoreAllMocks(); }
  });

  it("prepares core and expansion on separate room-first turns, leaving ambient life for outdoors", async () => {
    vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    try {
      const fixture = makeRoom();
      fixture.room.isEntryCovered = true;
      const pending = fixture.attach({ onSnapshot: vi.fn(), roomFirst: true });
      await vi.dynamicImportSettled();
      await vi.advanceTimersByTimeAsync(200);
      expect(mocks.constructor).not.toHaveBeenCalled();
      fixture.room.isEntryCovered = false;
      await vi.advanceTimersByTimeAsync(100);
      const host = (await pending)!;
      expect(mocks.constructor.mock.calls[0][2]).toMatchObject({ roomFirst: true });
      expect(fixture.view().windowFrame?.()).toBeNull();
      host.world.windowFrameId = 1;
      expect(fixture.view().windowFrame?.()).toBe(1);
      await vi.dynamicImportSettled();
      await vi.advanceTimersByTimeAsync(150);
      expect(mocks.mount).toHaveBeenCalledOnce();
      expect(fixture.view().windowFrame?.()).toBe(1);

      const pose = {
        ...sampleLens, position: new Vector3(), quaternion: new Quaternion(),
        yaw: 0, pitch: 0, door: 0, window: 0, backdrop: false,
      };
      fixture.view().stepView(.02, pose);
      expect(mocks.startAmbientLife).not.toHaveBeenCalled();
      expect(mocks.startOptionalLife).not.toHaveBeenCalled();
      fixture.room.outdoors = true;
      fixture.view().stepPlay(.02, { ...sampleLens, keys: new Set(), yaw: 0, pitch: 0, door: 1 });
      expect(mocks.startAmbientLife).toHaveBeenCalledOnce();
      expect(mocks.startOptionalLife).toHaveBeenCalledOnce();
      host.dispose();
    } finally { vi.restoreAllMocks(); }
  });

  it("prepares New Game’s canonical window behind the curtain without waking ambient life", async () => {
    vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    try {
      const fixture = makeRoom();
      fixture.room.isEntryCovered = true;
      const onOpeningWindowReady = vi.fn();
      const pending = fixture.attach({ onSnapshot: vi.fn(), roomFirst: true, onOpeningWindowReady });
      await vi.dynamicImportSettled();
      await vi.advanceTimersByTimeAsync(150);
      const host = (await pending)!;
      const pose = { ...sampleLens, position: new Vector3(), quaternion: new Quaternion(),
        yaw: 0, pitch: 0, door: 0, window: 0, backdrop: false, windowInView: false };
      fixture.view().stepView(.016, pose);
      expect(mocks.stepView).toHaveBeenLastCalledWith(.016, { ...pose, windowInView: true });
      expect(mocks.prepareCity).not.toHaveBeenCalled(); // The optional expansion must not contend with entry.
      expect(mocks.mount).not.toHaveBeenCalled();
      expect(onOpeningWindowReady).not.toHaveBeenCalled();
      host.world.windowFrameId++;
      fixture.view().stepView(.016, pose);
      fixture.view().stepView(.016, pose);
      expect(onOpeningWindowReady).toHaveBeenCalledOnce();
      expect(fixture.view().windowFrame?.()).toBe(1);
      expect(mocks.stepView).toHaveBeenLastCalledWith(.016, pose);
      expect(mocks.startAmbientLife).not.toHaveBeenCalled();
      expect(mocks.startOptionalLife).not.toHaveBeenCalled();
      host.dispose();
    } finally { vi.restoreAllMocks(); }
  });

  it("reveals the window only after the final exterior draws, without waiting to mount the room", async () => {
    const fixture = makeRoom();
    const timeline = new ChapterTimeline();
    const host = (await fixture.attach({ onSnapshot: vi.fn(), timeline }))!;
    expect(fixture.view().windowFrame?.()).toBeNull();
    host.world.windowFrameId = 1;
    expect(fixture.view().windowFrame?.()).toBeNull(); // Early base-street draw is not the final skyline.
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(40);
    expect(fixture.view().windowFrame?.()).toBeNull(); // Mounted but target still holds the old draw.
    host.world.windowFrameId = 2;
    expect(fixture.view().windowFrame?.()).toBe(2);
    const pose: Parameters<OutsideView["stepView"]>[1] = {
      ...sampleLens, position: new Vector3(), quaternion: new Quaternion(),
      yaw: 0, pitch: 0, door: 0, window: 0, backdrop: false,
    };
    fixture.view().stepView(.02, pose);
    expect(mocks.stepView).toHaveBeenLastCalledWith(0, pose);
    expect(mocks.startAmbientLife).not.toHaveBeenCalled();
    timeline.setRunning(true);
    fixture.view().stepView(.02, pose);
    expect(mocks.startAmbientLife).toHaveBeenCalledOnce();
    host.dispose();
  });

  it("reveals the canonical base street rather than the prototype when expansion fails", async () => {
    const fixture = makeRoom();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.mount.mockImplementationOnce(() => { throw new Error("Offline map tile"); });
    const host = (await fixture.attach({ onSnapshot: vi.fn() }))!;
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(40);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
    expect(fixture.view().windowFrame?.()).toBeNull();
    host.world.windowFrameId++;
    expect(fixture.view().windowFrame?.()).toBe(1);
    host.dispose();
  });

  it("publishes the loaded expansion map by reference in Chapter 1 street snapshots", async () => {
    const fixture = makeRoom();
    const onSnapshot = vi.fn<OutsideWorldHooks["onSnapshot"]>();
    const asphalt = [[260,158],[273,158],[273,166],[260,166]] as [number,number][];
    mocks.mount.mockReturnValueOnce({
      city: { buildings: [], water: [], core: {} },
      layer: { surface: { tiles: new Map([["4:2", { asphalt: [asphalt], sidewalk: [] }]]) } },
      update: mocks.update, dispose: mocks.disposeCity, startAmbientLife: mocks.startAmbientLife,
    });
    const host = (await fixture.attach({ onSnapshot }))!;
    const emit = mocks.constructor.mock.calls[0][1] as (snap: OpenWorldSnapshot) => void;
    const snapshot = { onBus: false, storyDialogue: null, prompt: null } as OpenWorldSnapshot;
    fixture.room.outdoors = true;
    emit(snapshot);
    const before = onSnapshot.mock.lastCall?.[4];
    expect(before?.neighborhood(266,162,50).road.has(asphalt)).toBe(false);
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(40);
    emit(snapshot);
    const after = onSnapshot.mock.lastCall?.[4];
    expect(after?.neighborhood(266,162,50).road.has(asphalt)).toBe(true);
    emit(snapshot);
    expect(onSnapshot.mock.lastCall?.[4]).toBe(after);
    host.dispose();
  });

  it("shares the exterior prewarm and resolves a saved street resume only after terrain, pose and the live composited frame", async () => {
    const fixture = makeRoom();
    fixture.room.isEntryCovered = true;
    fixture.room.finishCheckpointRestore.mockReturnValueOnce(true);
    const firstWarm = outsideWorld.prewarmStreetCheckpoint();
    await Promise.all([firstWarm, outsideWorld.prewarmStreetCheckpoint()]);
    expect(mocks.furniture).toHaveBeenCalledOnce();
    expect(mocks.mount).not.toHaveBeenCalled();

    let residenceReady!: (ready: boolean) => void;
    mocks.prepareResumeResidence.mockImplementationOnce(() => new Promise<boolean>((resolve) => { residenceReady = resolve; }));
    let paint!: () => void;
    fixture.room.waitForCheckpointFrame.mockImplementation(() => new Promise<void>((resolve) => { paint = resolve; }));
    const controller = new AbortController();
    const pose = { position: [408.2806, .16, -187.1525], yaw: 1.83, placement: { version: 1, space: "saigon", pitch: -.24 } } as NonNullable<OutsideWorldHooks["resumePose"]>;
    const finished = vi.fn();
    const pending = fixture.attach({ onSnapshot: vi.fn(), resumePose: pose, signal: controller.signal }).then((host) => { finished(host); return host; });
    await vi.dynamicImportSettled();
    expect(mocks.furniture).toHaveBeenCalledOnce();
    expect(mocks.constructor.mock.calls[0][2]).toMatchObject({ roomFirst: false, deferDistrictLife: true });
    expect(mocks.mount).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      preparedCity: undefined, recoverAuthoredTraffic: true, skyPresentation: "chapter", deferAmbient: true, deferResumeResidence: true, resumePosition: { x: 408.2806, z: -187.1525 },
    });
    expect(mocks.prepareResumeResidence).toHaveBeenCalledExactlyOnceWith(expect.any(AbortSignal));
    expect(fixture.room.finishCheckpointRestore).not.toHaveBeenCalled();
    residenceReady(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(fixture.room.finishCheckpointRestore).toHaveBeenCalledExactlyOnceWith(pose);
    expect(mocks.requestHudSnapshot).toHaveBeenCalledOnce();
    expect(fixture.room.finishCheckpointRestore.mock.invocationCallOrder[0]).toBeLessThan(mocks.requestHudSnapshot.mock.invocationCallOrder[0]);
    expect(mocks.mount.mock.invocationCallOrder[0]).toBeLessThan(fixture.room.finishCheckpointRestore.mock.invocationCallOrder[0]);
    expect(fixture.room.waitForCheckpointFrame).toHaveBeenCalledExactlyOnceWith(expect.any(AbortSignal));
    expect(finished).not.toHaveBeenCalled();
    const input = { ...sampleLens, yaw: 1.83, pitch: -.24, door: 0, keys: new Set<string>() };
    fixture.view().stepPlay(0, input);
    expect(mocks.startAmbientLife).not.toHaveBeenCalled();
    expect(mocks.startOptionalLife).not.toHaveBeenCalled();
    paint();
    const handle = await pending;
    expect(finished).toHaveBeenCalledOnce();
    fixture.view().stepPlay(0, input);
    expect(mocks.startAmbientLife).not.toHaveBeenCalled();
    expect(mocks.startOptionalLife).not.toHaveBeenCalled();
    fixture.room.outdoors = true;
    fixture.room.isEntryCovered = false;
    fixture.view().stepPlay(.016, input);
    fixture.view().stepPlay(.016, input);
    expect(mocks.startAmbientLife).toHaveBeenCalledOnce();
    expect(mocks.startOptionalLife).toHaveBeenCalledOnce();
    handle?.dispose();
  });

  it("allows slow terrain work, then releases a street renderer that cannot paint the restored camera", async () => {
    const fixture = makeRoom();
    fixture.room.finishCheckpointRestore.mockReturnValue(false);
    let terrainReady!: () => void;
    mocks.prepareCity.mockReturnValueOnce(new Promise<void>((resolve) => { terrainReady = resolve; }));
    fixture.room.waitForCheckpointFrame.mockReturnValue(new Promise<void>(() => {}));
    const pose = { position: [4, .16, -18], yaw: .8, placement: { version: 1, space: "saigon", pitch: 0 } } as NonNullable<OutsideWorldHooks["resumePose"]>;
    const resume = fixture.attach({ onSnapshot: vi.fn(), resumePose: pose });
    const error = expect(resume).rejects.toMatchObject({ code: "stalled" });
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(ROOM_ENTRY_TIMEOUT_MS * 2);
    expect(fixture.room.waitForCheckpointFrame).not.toHaveBeenCalled();
    expect(mocks.disposeWorld).not.toHaveBeenCalled();
    terrainReady();
    await vi.advanceTimersByTimeAsync(0);
    expect(fixture.room.waitForCheckpointFrame).toHaveBeenCalledOnce();
    expect(mocks.requestHudSnapshot).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(ROOM_ENTRY_TIMEOUT_MS);
    await error;
    expect(fixture.room.waitForCheckpointFrame.mock.calls[0][0]?.aborted).toBe(true);
    expect(fixture.room.setOutside).toHaveBeenLastCalledWith(null);
    expect(fixture.room.holdStreetCheckpoint).toHaveBeenCalledWith(pose);
    expect(mocks.disposeCity).toHaveBeenCalledOnce();
    expect(mocks.disposeWorld).toHaveBeenCalledOnce();
  });

  it("disposes immediately on cancellation even if city preparation has not finished", async () => {
    const fixture = makeRoom();
    const controller = new AbortController();
    const pose = { position: [4, .16, -18], yaw: .8, placement: { version: 1, space: "saigon", pitch: 0 } } as NonNullable<OutsideWorldHooks["resumePose"]>;
    let finish!: () => void;
    mocks.prepareCity.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    const resume = fixture.attach({ onSnapshot: vi.fn(), resumePose: pose, signal: controller.signal });
    await vi.dynamicImportSettled();
    controller.abort();
    expect(fixture.room.setOutside).toHaveBeenLastCalledWith(null);
    expect(mocks.disposeWorld).toHaveBeenCalledOnce();
    expect(fixture.room.finishCheckpointRestore).not.toHaveBeenCalled();
    finish();
    await expect(resume).resolves.toBeNull();
    expect(mocks.mount).not.toHaveBeenCalled();
  });

  it.each([
    { x: CART_SITE.x - 1.5, z: CART_VENDOR.z },
    { x: CART_VENDOR.x - .1, z: CART_BODY.z1 + .45 },
  ])("waits until Continue reveals the saved approach at $x/$z before greeting and accepting E", async ({ x, z }) => {
    const fixture = makeRoom();
    fixture.room.isEntryCovered = true;
    fixture.room.outdoors = true;
    const initial = { x, y: CART_SITE.y, z };
    const yaw = Math.atan2(initial.x - CART_VENDOR.x, initial.z - CART_VENDOR.z);
    const resumePose = {
      position: [initial.x, initial.y, initial.z], yaw,
      placement: { version: 1, space: "saigon", pitch: 0 },
    } as NonNullable<OutsideWorldHooks["resumePose"]>;
    const bridge = new RoomStoryBridge();
    const onSnapshot = vi.fn();
    const timeline = new ChapterTimeline();
    const pay = vi.fn();
    bridge.attach({ streetCart: { payment: () => "unpaid", pay } } as Parameters<RoomStoryBridge["attach"]>[0]);
    vi.mocked(mocks.nativeDialogue).mockReturnValue(null);
    mocks.mountStreetCart.mockReturnValue({
      ready: true, step: vi.fn(), stepDelivery: vi.fn(), stepQrInspection: vi.fn(), lookAtReceipt: vi.fn(),
      inspectedQr: false, dispose: vi.fn(),
    });
    const host = (await fixture.attach({ resumePose, onSnapshot, cubBridge: bridge, timeline }))!;
    host.world.feet.set(initial.x, initial.y, initial.z);
    host.world.yaw = yaw;
    const emit = mocks.constructor.mock.calls[0][1] as (snap: OpenWorldSnapshot) => void;
    const snap = () => emit({ onBus: false, storyDialogue: null, prompt: null } as OpenWorldSnapshot);
    const input = { ...sampleLens, yaw, pitch: 0, door: 0, keys: new Set<string>() };
    // The scene can already be stepping under Continue's entry curtain.
    timeline.setRunning(true);
    fixture.view().stepPlay(.016, input);
    snap();
    expect(onSnapshot.mock.lastCall?.[5]).toBeUndefined();
    await vi.advanceTimersByTimeAsync(4_000);
    fixture.room.isEntryCovered = false;
    fixture.view().stepPlay(.016, input);
    snap();
    expect(onSnapshot.mock.lastCall?.[0].prompt).toMatch(/^\[E\]/);
    expect(onSnapshot.mock.lastCall?.[5]?.invitation).toBeTruthy();
    expect(onSnapshot.mock.lastCall?.[5]?.turn).toBeNull();
    fixture.view().interact();
    snap();
    expect(onSnapshot.mock.lastCall?.[5]?.turn).toBe("order");
    expect(pay).not.toHaveBeenCalled();
    host.dispose();
    mocks.mountStreetCart.mockReset();
  });

  it("answers the chosen driver question, rejects stale double-clicks, and only boards after explicit consent", async () => {
    const fixture = makeRoom();
    const turn = resolveStoryNpcDialogue("unverified_driver", { elapsedMinutes: 190, thesisProgress: 60, fatigue: 0, money: 2500000, flags: {} });
    const native: ActiveStoryNpcDialogue = { npcId: "unverified_driver", turn, closing: false, lineKey: 1,
      currentText: turn.lines[0], currentMood: turn.mood, activeInsight: null, askedReplyIds: [] };
    mocks.nativeDialogue.mockReturnValue(native);
    const start = vi.fn(() => true);
    const board = vi.fn(() => true);
    mocks.mountCub.mockReturnValue({ active: false, mayTalk: () => false, mayBoard: board, dialogue: null, start, talk: () => false, step: vi.fn(), updateDialogue: vi.fn(), dispose: vi.fn() });
    const onSnapshot = vi.fn();
    const host = (await fixture.attach({ onSnapshot, cubBridge: new RoomStoryBridge() }))!;
    const emit = mocks.constructor.mock.calls[0][1] as (snap: OpenWorldSnapshot) => void;
    emit({ onBus: false, storyDialogue: native, prompt: null } as OpenWorldSnapshot);
    expect(onSnapshot.mock.lastCall?.[0].storyDialogue.turn.replies.map((r: { id: string }) => r.id)).toEqual([
      "driver_ask_app", "driver_ask_plate", "driver_ask_fare", "driver_wait_bus",
    ]);
    fixture.view().interact();
    expect(mocks.interact).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
    host.selectStoryReply!(2); // quoted fare question has its own reply and no side effect
    host.selectStoryReply!(0); // no new branch shown: an old queued click cannot pay
    expect(mocks.selectNativeReply).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
    emit({ onBus: false, storyDialogue: native, prompt: null } as OpenWorldSnapshot);
    expect(onSnapshot.mock.lastCall?.[0].storyDialogue.currentText.vi).toContain("Sáu mươi nghìn tiền mặt");
    expect(onSnapshot.mock.lastCall?.[0].storyDialogue.turn.replies.map((r: { id: string }) => r.id)).toEqual(["driver_take_ride", "driver_wait_bus"]);
    host.selectStoryReply!(0);
    expect(start).not.toHaveBeenCalled();
    emit({ onBus: false, storyDialogue: native, prompt: null } as OpenWorldSnapshot);
    expect(onSnapshot.mock.lastCall?.[0].storyDialogue.currentText.vi).toContain("lên đi!");
    const input = { ...sampleLens, yaw: 0, pitch: 0, door: 1, keys: new Set<string>() };
    fixture.view().stepPlay(1, input);
    expect(start).not.toHaveBeenCalled();
    fixture.view().stepPlay(.6, input);
    expect(start).toHaveBeenCalledOnce();
    fixture.view().stepPlay(2, input);
    expect(start).toHaveBeenCalledOnce();
    board.mockReturnValue(false);
    emit({ onBus: false, storyDialogue: native, prompt: null } as OpenWorldSnapshot);
    expect(onSnapshot.mock.lastCall?.[0].storyDialogue.turn.replies.map((r: { id: string }) => r.id)).not.toContain("driver_take_ride");
    host.dispose();
  });

  it("does not mount a queued expansion after the player leaves the chapter", async () => {
    const fixture = makeRoom();
    const host = (await fixture.attach({ onSnapshot: vi.fn() }))!;
    await vi.dynamicImportSettled();
    host.dispose();
    await vi.advanceTimersByTimeAsync(100);
    expect(mocks.mount).not.toHaveBeenCalled();
    expect(mocks.disposeWorld).toHaveBeenCalledOnce();
  });

  it("keeps the actual room/street bridge if optional city attachment fails", async () => {
    const fixture = makeRoom();
    const errorNote = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mocks.mount.mockImplementationOnce(() => { throw new Error("renderer extension unavailable"); });
      const host = (await fixture.attach({ onSnapshot: vi.fn() }))!;
      await vi.dynamicImportSettled();
      await vi.advanceTimersByTimeAsync(100);
      fixture.view().interact();
      expect(mocks.interact).toHaveBeenCalledOnce();
      expect(errorNote).toHaveBeenCalledWith(expect.stringContaining("keeping the original street"), expect.any(Error));
      host.dispose();
    } finally {
      errorNote.mockRestore();
    }
  });
});
