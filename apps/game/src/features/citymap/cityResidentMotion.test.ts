import { expect, it } from "vitest";
import * as THREE from "three";
import { CityResidentMotion, makeResidentNodClip } from "./cityResidentMotion";

it("animates the visible skeleton when the resident walks, waits, then crosses", () => {
  const model = new THREE.Group();
  const shin = new THREE.Bone();
  shin.name = "shin";
  model.add(shin);
  const idle = new THREE.AnimationClip("idle", 1, [
    new THREE.NumberKeyframeTrack("shin.rotation[x]", [0, 1], [0, 0]),
  ]);
  const walk = new THREE.AnimationClip("walk", 1, [
    new THREE.NumberKeyframeTrack("shin.rotation[x]", [0, 0.25, 0.75, 1], [0, 0.8, -0.8, 0]),
  ]);
  const mixer = new THREE.AnimationMixer(model);
  const motion = new CityResidentMotion(mixer, walk, idle, 1.25, 0);
  const step = (count: number, metersPerSecond: number) => {
    for (let i = 0; i < count; i += 1) motion.update(0.02, metersPerSecond * 0.02);
  };
  step(10, 1.25);
  expect(mixer.existingAction(walk)?.getEffectiveWeight()).toBe(1);
  expect(shin.rotation.x).toBeGreaterThan(0.5);

  step(10, 0);
  expect(mixer.existingAction(idle)?.getEffectiveWeight()).toBe(1);
  expect(shin.rotation.x).toBeCloseTo(0);

  step(12, 1.875);
  expect(mixer.existingAction(walk)?.getEffectiveTimeScale()).toBeCloseTo(1.5);
  expect(Math.abs(shin.rotation.x)).toBeGreaterThan(0.1);
});


it("uses a subtle additive nod without disabling idle, then blends into a real jog clip", () => {
  const model = new THREE.Group();
  const head = new THREE.Bone();
  head.name = "head";
  model.add(head);
  const idleAngle = 0.18;
  const idlePose = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), idleAngle).toArray();
  const idle = new THREE.AnimationClip("idle", 1, [
    new THREE.QuaternionKeyframeTrack("head.quaternion", [0, 1], [...idlePose, ...idlePose]),
  ]);
  const jog = new THREE.AnimationClip("jog", 1, []);
  const mixer = new THREE.AnimationMixer(model);
  const talk = makeResidentNodClip(model)!;
  const motion = new CityResidentMotion(mixer, undefined, idle, 1.25, 0, { talk, jog });
  for (let i = 0; i < 35; i += 1) motion.update(.02, 0, { talking: true });
  expect(head.rotation.x).toBeCloseTo(idleAngle - .13, 1);
  expect(mixer.existingAction(idle)?.getEffectiveWeight()).toBe(1);
  for (let i = 0; i < 15; i += 1) motion.update(.02, .045, { running: true });
  expect(mixer.existingAction(jog)?.getEffectiveWeight()).toBe(1);
  expect(mixer.existingAction(talk)?.getEffectiveWeight()).toBe(0);
});
