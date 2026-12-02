import * as THREE from "three";

const START_SPEED = 0.12;
const STOP_SPEED = 0.07;
const BLEND_SECONDS = 0.16;

/** Small additive head nods when the base asset has no natural talking loop. */
export function makeResidentNodClip(model: THREE.Object3D): THREE.AnimationClip | undefined {
  let head: THREE.Bone | undefined;
  model.traverse((node) => {
    if (!head && node instanceof THREE.Bone && /^(?:.*[:_.]|mixamorig)?head$/i.test(node.name)) head = node;
  });
  if (!head) return undefined;
  const axis = new THREE.Vector3(1, 0, 0), q = new THREE.Quaternion();
  const values = [0, 0, -0.13, 0.025, -0.07, 0, 0, 0.045, 0]
    .flatMap((angle) => q.setFromAxisAngle(axis, angle).toArray());
  // Match the idle clip's named bone binding so the additive sample is accumulated on top of it.
  const binding = THREE.PropertyBinding.sanitizeNodeName(head.name) === head.name ? head.name : head.uuid;
  return new THREE.AnimationClip(
    "city-talking-nod", 4.1,
    [new THREE.QuaternionKeyframeTrack(`${binding}.quaternion`, [0, 0.48, 0.7, 0.9, 1.05, 1.26, 2.75, 3.05, 4.1], values)],
    THREE.AdditiveAnimationBlendMode,
  );
}

/** Blend locomotion using actual ground displacement, including approaches to a crosswalk. */
export class CityResidentMotion {
  readonly mixer: THREE.AnimationMixer;
  private readonly strideSpeed: number;
  private readonly walkAction?: THREE.AnimationAction;
  private readonly idleAction?: THREE.AnimationAction;
  private readonly jogAction?: THREE.AnimationAction;
  private readonly talkAction?: THREE.AnimationAction;
  private readonly additiveTalk: boolean;
  private walking = false;
  private walkWeight = 0;
  private jogWeight = 0;
  private talkWeight = 0;

  constructor(
    mixer: THREE.AnimationMixer,
    walk: THREE.AnimationClip | undefined,
    idle: THREE.AnimationClip | undefined,
    strideSpeed: number,
    phase: number,
    clips: { jog?: THREE.AnimationClip; talk?: THREE.AnimationClip } = {},
  ) {
    this.mixer = mixer;
    this.strideSpeed = strideSpeed;
    this.additiveTalk = clips.talk?.blendMode === THREE.AdditiveAnimationBlendMode;
    if (clips.jog) {
      this.jogAction = mixer.clipAction(clips.jog).setLoop(THREE.LoopRepeat, Infinity).setEffectiveWeight(0).play();
      this.jogAction.time = clips.jog.duration * phase;
    }
    if (clips.talk) {
      this.talkAction = mixer.clipAction(clips.talk).setLoop(THREE.LoopRepeat, Infinity).setEffectiveWeight(0).play();
      this.talkAction.time = clips.talk.duration * phase;
    }
    if (walk) {
      this.walkAction = mixer.clipAction(walk).setLoop(THREE.LoopRepeat, Infinity).setEffectiveWeight(0).play();
      this.walkAction.time = walk.duration * phase;
    }
    if (idle) {
      this.idleAction = mixer.clipAction(idle).setLoop(THREE.LoopRepeat, Infinity).play();
      this.idleAction.time = idle.duration * phase;
    }
  }

  update(dt: number, distance: number, behavior: { running?: boolean; talking?: boolean } = {}): void {
    if (dt <= 0) return;
    const speed = distance / dt;
    this.walking = speed > (this.walking ? STOP_SPEED : START_SPEED);
    const step = Math.min(1, dt / BLEND_SECONDS);
    this.walkWeight = THREE.MathUtils.clamp(this.walkWeight + (this.walking ? step : -step), 0, 1);

    // Set the base action weight each tick. fadeIn only multiplies the existing weight,
    // so it cannot recover a walk action initialized with an effective weight of zero.
    const shouldJog = this.jogAction && behavior.running && speed > 1.25;
    this.jogWeight = THREE.MathUtils.clamp(this.jogWeight + (shouldJog ? step : -step), 0, 1);
    this.walkAction?.setEffectiveWeight(this.walkWeight * (1 - this.jogWeight))
      .setEffectiveTimeScale(THREE.MathUtils.clamp(speed / this.strideSpeed, 0, 2.2));
    this.jogAction?.setEffectiveWeight(this.walkWeight * this.jogWeight)
      .setEffectiveTimeScale(THREE.MathUtils.clamp(speed / 2.25, 0, 1.45));
    const stationary = 1 - this.walkWeight;
    const shouldTalk = this.talkAction && behavior.talking;
    this.talkWeight = THREE.MathUtils.clamp(this.talkWeight + (shouldTalk ? step : -step), 0, 1);
    this.idleAction?.setEffectiveWeight(stationary * (this.additiveTalk ? 1 : 1 - this.talkWeight));
    this.talkAction?.setEffectiveWeight(stationary * this.talkWeight);
    this.mixer.update(dt);
  }
}
