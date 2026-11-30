import { Quaternion, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { attachOutsideWorld, type OutsideWorldHooks } from "./outsideWorld";
import type { OpenWorldEngine } from "../../testbus/openworld/world/OpenWorldEngine";

type ExternalHost = NonNullable<ConstructorParameters<typeof OpenWorldEngine>[2]>;
type Room = Parameters<typeof attachOutsideWorld>[0];
type OutsideView = NonNullable<Parameters<Room["setOutside"]>[0]>;
const mocks = vi.hoisted(() => ({
  furniture: vi.fn(),
  constructor: vi.fn(),
  mount: vi.fn(),
  update: vi.fn(),
  disposeCity: vi.fn(),
  disposeWorld: vi.fn(),
  stepView: vi.fn(),
  stepPlay: vi.fn(),
  enterPlay: vi.fn(),
  interact: vi.fn(),
  confirm: vi.fn(),
  mute: vi.fn(),
}));

vi.mock("../../khupho/world/streetFurniture", () => ({ loadStreetFurniture: mocks.furniture }));
vi.mock("../../citymap/mountSaigonCity", () => ({ mountSaigonCity: mocks.mount }));
vi.mock("../../testbus/openworld/world/OpenWorldEngine", () => ({
  OpenWorldEngine: class {
    atmosphere = { state: { nightFactor: .4, rainIntensity: .1 } };
    backdrop = { texture: "street" };
    stepView = mocks.stepView;
    stepPlay = mocks.stepPlay;
    enterPlay = mocks.enterPlay;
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
    setOutside: vi.fn((next: OutsideView | null) => { active = next; }),
    toggleOutsideDoor: vi.fn(),
    outsideThunder: vi.fn(),
  };
  return { room, container, attach: (hooks: OutsideWorldHooks) => attachOutsideWorld(room as unknown as Room, hooks),
    view: () => active! };
};

describe("Chapter 1 embedded Saigon map", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("requestIdleCallback", undefined);
    vi.clearAllMocks();
    mocks.mount.mockReturnValue({ update: mocks.update, dispose: mocks.disposeCity });
    mocks.stepPlay.mockReturnValue({ moved: .3, inRoom: false, position: new Vector3() });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("mounts on the same room renderer, retains original chapter bridges, and follows its frames", async () => {
    const fixture = makeRoom();
    const hooks = { onSnapshot: vi.fn(), onStoryStart: vi.fn(), onStoryReply: vi.fn(), onTransit: vi.fn() };
    const host = (await fixture.attach(hooks))!;
    expect(mocks.furniture).toHaveBeenCalledOnce();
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
    expect(mocks.mount).toHaveBeenCalledExactlyOnceWith(host.world);
    const pose: Parameters<OutsideView["stepView"]>[1] = {
      ...sampleLens, position: new Vector3(1, 2, 3), quaternion: new Quaternion(),
      yaw: 1, pitch: .3, door: 1, window: 0, backdrop: true,
    };
    fixture.view().stepView(.02, pose);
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
