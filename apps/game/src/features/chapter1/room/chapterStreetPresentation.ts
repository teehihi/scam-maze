import type { Vector3 } from "three";

const DUCKED_STREET_LEVEL = .25;

/** Compose the shared street's own indoor/outdoor level with Chapter 1 foreground focus. */
export function bindStreetAmbience(audio: { setAmbience(level: number): void }) {
  const original = audio.setAmbience;
  let level = 0;
  let ducked = false;
  const write = () => original.call(audio, level * (ducked ? DUCKED_STREET_LEVEL : 1));
  audio.setAmbience = (incoming) => { level = incoming; write(); };
  return {
    setDucked(on: boolean) { ducked = on; write(); },
    dispose() { audio.setAmbience = original; write(); },
  };
}

export function hasWalkingInput(keys: ReadonlySet<string>): boolean {
  return (keys.has("KeyW") || keys.has("ArrowUp")) !== (keys.has("KeyS") || keys.has("ArrowDown")) ||
    (keys.has("KeyD") || keys.has("ArrowRight")) !== (keys.has("KeyA") || keys.has("ArrowLeft"));
}

interface StreetCameraRig {
  camera: { position: Vector3 };
  feet: Vector3;
  onBus: boolean;
}

/** The shared world renders its camera before returning it to the room. Stabilize that exact
 * position during a Chapter-only play step, so geometry and the copied room camera stay aligned.
 * Do not alter indoor portal views, seated bus cameras or any non-chapter world instance.
 */
export function bindStreetIdleCamera(world: StreetCameraRig) {
  const p = world.camera.position;
  const original = p.set;
  let steady = false;
  const STANDING_EYE_HEIGHT = 1.62;
  p.set = function (x, y, z) {
    if (steady && !world.onBus && x === world.feet.x && z === world.feet.z &&
      Math.abs(y - world.feet.y - STANDING_EYE_HEIGHT) <= .033) {
      y = world.feet.y + STANDING_EYE_HEIGHT; // authored eye height, with idle breathing and residual bob removed
    }
    return original.call(this, x, y, z);
  };
  return {
    step<T>(idle: boolean, run: () => T): T {
      steady = idle;
      try { return run(); }
      finally { steady = false; }
    },
    dispose() { p.set = original; },
  };
}
