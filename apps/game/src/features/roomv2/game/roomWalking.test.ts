import { Euler, PerspectiveCamera, Quaternion, Vector3 } from "three";
import { expect, it, vi } from "vitest";
import { Engine } from "./engine";

it("stops the view's stride on key release even while residual velocity coasts", () => {
  const keys = new Set(["KeyW"]);
  const yaw = .23, pitch = -.2;
  const engine = Object.assign(Object.create(Engine.prototype) as Engine, {
    pos: new Vector3(0, 1.62, 0), vel: new Vector3(), keys, yaw, pitch, opts: {},
    camera: new PerspectiveCamera(68), apt: { colliders: [] }, seat: "none",
    ui: { locked: true, cursorMode: false }, audio: { started: true, footstep: vi.fn() },
    t: 1, bobPhase: 0, lastStepSign: 0,
  });
  const expectNeutral = () => {
    expect(engine.camera.position.y).toBeCloseTo(1.611, 8);
    const goal = new Quaternion().setFromEuler(new Euler(pitch, yaw, 0, "YXZ"));
    expect(engine.camera.quaternion.angleTo(goal)).toBeCloseTo(0, 6);
  };
  for (let i = 0; i < 6; i++) engine.movePlayer(.05);
  engine.updateCamera(.05);
  expect(engine.walkSpeed).toBeGreaterThan(.8);
  expect(engine.camera.position.y).not.toBeCloseTo(1.611, 4);
  keys.clear();
  engine.movePlayer(.016);
  engine.updateCamera(.016);
  expect(engine.vel.length()).toBeGreaterThan(.6);
  expect(engine.walkSpeed).toBe(0);
  expectNeutral();
  engine.t += .1;
  engine.movePlayer(.05);
  engine.updateCamera(.05);
  expectNeutral();
});
