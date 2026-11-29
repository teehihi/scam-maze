import * as THREE from "three";

const START_SPEED = 0.12;
const STOP_SPEED = 0.07;
const BLEND_SECONDS = 0.16;

/** Blend locomotion using actual ground displacement, including approaches to a crosswalk. */
export class CityResidentMotion {
  readonly mixer: THREE.AnimationMixer;
  private readonly strideSpeed: number;
  private readonly walkAction?: THREE.AnimationAction;
  private readonly idleAction?: THREE.AnimationAction;
  private walking = false;
  private walkWeight = 0;

  constructor(
    mixer: THREE.AnimationMixer,
    walk: THREE.AnimationClip | undefined,
    idle: THREE.AnimationClip | undefined,
    strideSpeed: number,
    phase: number,
  ) {
    this.mixer = mixer;
    this.strideSpeed = strideSpeed;
    if (walk) {
      this.walkAction = mixer.clipAction(walk).setLoop(THREE.LoopRepeat, Infinity).setEffectiveWeight(0).play();
      this.walkAction.time = walk.duration * phase;
    }
    if (idle) {
      this.idleAction = mixer.clipAction(idle).setLoop(THREE.LoopRepeat, Infinity).play();
      this.idleAction.time = idle.duration * phase;
    }
  }

  update(dt: number, distance: number): void {
    if (dt <= 0) return;
    const speed = distance / dt;
    this.walking = speed > (this.walking ? STOP_SPEED : START_SPEED);
    const step = Math.min(1, dt / BLEND_SECONDS);
    this.walkWeight = THREE.MathUtils.clamp(this.walkWeight + (this.walking ? step : -step), 0, 1);

    // Set the base action weight each tick. fadeIn only multiplies the existing weight,
    // so it cannot recover a walk action initialized with an effective weight of zero.
    this.walkAction?.setEffectiveWeight(this.walkWeight)
      .setEffectiveTimeScale(THREE.MathUtils.clamp(speed / this.strideSpeed, 0, 2.2));
    this.idleAction?.setEffectiveWeight(1 - this.walkWeight);
    this.mixer.update(dt);
  }
}
