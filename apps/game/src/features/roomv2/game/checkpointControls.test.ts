import { afterEach, describe, expect, it, vi } from "vitest";
import { Engine } from "./engine";

function engine(covered = false) {
  return {
    entryCovered: covered,
    checkpointPointerPending: false,
    ui: { started: true, ended: null, locked: false, cursorMode: false },
    lock: vi.fn(),
    emit: vi.fn(),
  };
}
function activation(isActive: boolean) {
  Object.defineProperty(navigator, "userActivation", { configurable: true, value: { isActive } });
}
afterEach(() => { Reflect.deleteProperty(navigator, "userActivation"); });

describe("checkpoint controls", () => {
  it("enables movement immediately when slow loading has expired the menu gesture", () => {
    activation(false);
    const host = engine();
    Engine.prototype.resumeCheckpointControls.call(host as unknown as Engine);
    expect(host.ui.cursorMode).toBe(true);
    expect(host.checkpointPointerPending).toBe(true);
    expect(host.emit).toHaveBeenCalledOnce();
    expect(host.lock).not.toHaveBeenCalled();
  });

  it("requests pointer lock when the original gesture is still active", () => {
    activation(true);
    const host = engine();
    Engine.prototype.resumeCheckpointControls.call(host as unknown as Engine);
    expect(host.ui.cursorMode).toBe(true);
    expect(host.lock).toHaveBeenCalledOnce();
  });

  it("never turns controls on while still loading or when already locked", () => {
    for (const host of [engine(true), engine()]) {
      if (!host.entryCovered) host.ui.locked = true;
      Engine.prototype.resumeCheckpointControls.call(host as unknown as Engine);
      expect(host.ui.cursorMode).toBe(false);
      expect(host.lock).not.toHaveBeenCalled();
      expect(host.emit).not.toHaveBeenCalled();
    }
  });
});
