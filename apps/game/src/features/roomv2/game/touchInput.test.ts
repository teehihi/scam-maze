import { Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { Engine } from "./engine";

function room() {
  let overlay = false;
  const outside = { interact: vi.fn(), confirm: vi.fn() };
  const device = { requestPointerLock: vi.fn() };
  const engine = Object.create(Engine.prototype) as Engine;
  Object.assign(engine, {
    ui: { started: true, ended: null, locked: false, cursorMode: false },
    live: true, touchMode: false, touchInputBlocked: false,
    touchForward: 0, touchStrafe: 0, touchStreetKeys: new Set(),
    opts: { story: { overlayOpen: () => overlay } },
    outside, keys: new Set<string>(), renderer: { domElement: device },
    seat: "none", pos: new Vector3(0, 1.62, 0), vel: new Vector3(),
    yaw: 0, pitch: 0, t: 1, bobPhase: 0, lastStepSign: 0,
    apt: { colliders: [] }, audio: { started: true, footstep: vi.fn() },
    interact: vi.fn(), endInspect: vi.fn(), inspectAction: vi.fn(), standUp: vi.fn(),
  });
  engine.setTouchMode(true);
  return {
    engine, device, outside, overlay(value: boolean) { overlay = value; },
    streetKeys: () => [...(engine as unknown as { streetInputKeys(): ReadonlySet<string> }).streetInputKeys()],
  };
}

describe("chapter touch input", () => {
  it("uses analogue indoor walking and simultaneous drag without acquiring pointer lock", () => {
    const { engine, device } = room();
    expect(engine.ui.locked).toBe(false);
    engine.lock();
    engine.resumeCheckpointControls();
    expect(device.requestPointerLock).not.toHaveBeenCalled();
    const start = engine.pos.clone();
    engine.setTouchMove(.5, 0);
    engine.lookWithTouch(25, -10);
    for (let i = 0; i < 6; i++) engine.movePlayer(.05);
    expect(engine.yaw).toBeCloseTo(-.1);
    expect(engine.pitch).toBeCloseTo(.04);
    expect(engine.pos.z).toBeLessThan(start.z - .08);
    expect(engine.pos.x).toBeGreaterThan(start.x);
    expect(engine.walkSpeed).toBeGreaterThan(.25);
    expect(engine.walkSpeed).toBeLessThan(.63);
    expect(engine.keys.size).toBe(0);
    engine.setTouchMove(0, 0);
    engine.movePlayer(.016);
    expect(engine.walkSpeed).toBe(0);
  });

  it("continues to respect real room furniture colliders with a held joystick", () => {
    const { engine } = room();
    engine.apt.colliders.push([-.7, .7, -.8, -.6]);
    engine.setTouchMove(1, 0);
    for (let i = 0; i < 60; i++) engine.movePlayer(.05);
    expect(engine.pos.x).toBeCloseTo(0);
    expect(engine.pos.z).toBeCloseTo(-.36); // player radius .24 plus furniture at z=-.60
    expect(engine.walkSpeed).toBeCloseTo(0);
  });

  it("stops the active gesture on opening a host overlay and never moves behind it", () => {
    const { engine } = room();
    engine.setTouchMove(1, 0);
    engine.movePlayer(.05);
    const before = engine.pos.clone();
    engine.setTouchInputBlocked(true);
    engine.lookWithTouch(30, 30);
    engine.tapTouchInteract();
    engine.movePlayer(.05);
    expect(engine.pos.equals(before)).toBe(true);
    expect(engine.yaw).toBe(0);
    expect(engine.interact).not.toHaveBeenCalled();
    engine.setTouchInputBlocked(false);
    engine.movePlayer(.05);
    expect(engine.pos.equals(before)).toBe(true);
  });

  it("preserves input cover, pending poses and the opening shot", () => {
    const { engine } = room();
    const pose = engine.pos.clone();
    for (const gate of [
      { entryCovered: true },
      { checkpointRestorePending: true },
      { entrance: { t: 0, reduced: false, clicked: false } },
      { live: false },
    ]) {
      const key = Object.keys(gate)[0];
      const original = Reflect.get(engine, key);
      Object.assign(engine, gate);
      engine.setTouchMove(1, 1);
      engine.lookWithTouch(100, 100);
      engine.tapTouchInteract();
      engine.movePlayer(.05);
      expect(engine.pos.equals(pose)).toBe(true);
      expect(engine.yaw).toBe(0);
      expect(engine.pitch).toBe(0);
      expect(engine.interact).not.toHaveBeenCalled();
      Reflect.set(engine, key, original);
    }
  });

  it("keeps outside directional input private and clears it when the story blocks movement", () => {
    const { engine, overlay, streetKeys } = room();
    engine.outdoors = true;
    engine.keys.add("KeyS");
    engine.setTouchMove(.75, .5);
    engine.lookWithTouch(15, 10);
    expect(streetKeys()).toEqual(["KeyW", "KeyD"]);
    expect([...engine.keys]).toEqual(["KeyS"]);
    overlay(true);
    expect(streetKeys()).toEqual([]);
    overlay(false);
    expect(streetKeys()).toEqual([]);
    engine.setTouchMove(-.8, -.15);
    expect(streetKeys()).toEqual(["KeyS"]);
    engine.setTouchMode(false);
    expect(streetKeys()).toEqual([]);
    engine.keys.add("ArrowRight");
    engine.ui.locked = true;
    expect(streetKeys()).toEqual(["ArrowRight"]);
  });

  it("routes taps to native world prompts, and never moves or turns while inspecting", () => {
    const { engine, outside } = room();
    engine.tapTouchInteract();
    expect(engine.interact).toHaveBeenCalledOnce();
    engine.outdoors = true;
    engine.tapTouchInteract();
    engine.tapTouchConfirm();
    expect(outside.interact).toHaveBeenCalledOnce();
    expect(outside.confirm).toHaveBeenCalledOnce();

    Object.assign(engine, { hovered: "door" });
    engine.tapTouchInteract();
    expect(engine.interact).toHaveBeenCalledTimes(2);

    engine.outdoors = false;
    Object.assign(engine, { inspect: { dir: 1 } });
    engine.setTouchMove(1, 1);
    engine.lookWithTouch(45, 90);
    engine.tapTouchInspectAction("F");
    engine.tapTouchInteract();
    expect(engine.yaw).toBe(0);
    expect(engine.pitch).toBe(0);
    expect(engine.inspectAction).toHaveBeenCalledWith("F");
    expect(engine.endInspect).toHaveBeenCalledOnce();
    Object.assign(engine, { inspect: null, seat: "seated" });
    engine.tapTouchBack();
    expect(engine.standUp).toHaveBeenCalledOnce();
  });
});
