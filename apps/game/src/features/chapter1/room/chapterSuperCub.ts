// The Chapter 1 cash ride uses the original rig, without changing any TestBus assets or behavior.
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { OpenWorldEngine } from "../../testbus/openworld/world/OpenWorldEngine";
import { createSuperCubStopDialogue, type SuperCubStopChoice } from "./chapterSuperCubDialogue";
import { disposeScene } from "../../testbus/openworld/simulation/scene-kit";

const BIKE = "/assets/chapter1/vehicles/super-cub-rig.glb";
const DRIVER = "/assets/testbus/ow/models/npc-driver.optimized.glb";
const HOME = new T.Vector3(4, .16, 8);
const DROP = new T.Vector3(.65, .16, -110);
const PATH = new T.CatmullRomCurve3([
  HOME, new T.Vector3(1.7, .08, 6), new T.Vector3(-1.85, 0, 2),
  new T.Vector3(-1.85, 0, -5), new T.Vector3(-1.85, 0, -104),
  new T.Vector3(-.85, 0, -108), new T.Vector3(-.68, 0, -110),
], false, "centripetal");
PATH.arcLengthDivisions = 256;
const MARKET_DROP = new T.Vector3(.65, .16, -130.6);
const MARKET_PATH = new T.CatmullRomCurve3([
  new T.Vector3(-.68, 0, -110), new T.Vector3(-1.8, 0, -115),
  new T.Vector3(-1.8, 0, -124), new T.Vector3(-.7, 0, -130.6),
], false, "centripetal");
MARKET_PATH.arcLengthDivisions = 96;

export interface SuperCubStory {
  canStart(): boolean;
  depart(): void;
  arrive(): boolean;
  pending(): boolean;
  canChoose(choice: SuperCubStopChoice): boolean;
  choose(choice: SuperCubStopChoice): boolean;
  cancel(): void;
}

/** Local (bike-relative) two-bone pose aimed at genuine grip and footpeg locations. */
function poseDriver(driver: T.Object3D) {
  const up = new T.Vector3(0, 1, 0);
  const bound = new T.Box3().setFromObject(driver, true);
  driver.scale.setScalar(1.69 / Math.max(.1, bound.max.y - bound.min.y));
  driver.updateMatrixWorld(true);
  function bone(name: string, fallback: string) {
    return driver.getObjectByName(name) ?? driver.getObjectByName("mixamorig:" + fallback);
  }
  function place(part: T.Object3D, child: T.Object3D, direction: T.Vector3) {
    if (!part.parent || direction.lengthSq() < 1e-7) return;
    const parentInverse = part.parent.getWorldQuaternion(new T.Quaternion()).invert();
    const a = child.getWorldPosition(new T.Vector3()).sub(part.getWorldPosition(new T.Vector3())).normalize().applyQuaternion(parentInverse);
    const b = direction.clone().normalize().applyQuaternion(parentInverse);
    part.quaternion.premultiply(new T.Quaternion().setFromUnitVectors(a, b));
    part.updateMatrixWorld(true);
  }
  const hips = bone("pelvis", "Hips");
  if (!hips) return false;
  const hipPos = hips.getWorldPosition(new T.Vector3());
  driver.position.add(new T.Vector3(0, .87, -.05).sub(hipPos));
  driver.updateMatrixWorld(true);
  const solve = (a: T.Object3D|undefined, b: T.Object3D|undefined, c: T.Object3D|undefined, target: T.Vector3, pole: T.Vector3) => {
    if (!a || !b || !c) return;
    const start = a.getWorldPosition(new T.Vector3());
    const joint = b.getWorldPosition(new T.Vector3());
    const end = c.getWorldPosition(new T.Vector3());
    const l1 = start.distanceTo(joint), l2 = joint.distanceTo(end);
    if (Math.min(l1,l2) < .02) return;
    const dir = target.clone().sub(start);
    const distance = T.MathUtils.clamp(dir.length(), Math.abs(l1-l2)+.002, l1+l2-.002);
    dir.normalize();
    const bend = pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const along = (l1*l1 + distance*distance - l2*l2) / (2*distance);
    const mid = dir.clone().multiplyScalar(along).addScaledVector(bend, Math.sqrt(Math.max(0,l1*l1-along*along)));
    place(a,b,mid);
    place(b,c,start.clone().addScaledVector(dir,distance).sub(b.getWorldPosition(new T.Vector3())));
  };
  for (const [side, label, x] of [["l","Left", 1],["r","Right",-1]] as const) {
    solve(bone("upperarm_"+side,label+"Arm"),bone("lowerarm_"+side,label+"ForeArm"),bone("hand_"+side,label+"Hand"),
      new T.Vector3(x*.29,1.03,.47),new T.Vector3(x*.5,-1,-.3));
    solve(bone("thigh_"+side,label+"UpLeg"),bone("calf_"+side,label+"Leg"),bone("foot_"+side,label+"Foot"),
      new T.Vector3(x*.165,.29,.02),new T.Vector3(x*.4,0,1).addScaledVector(up,.05));
  }
  return true;
}

export function mountChapterSuperCub(world: OpenWorldEngine, story: SuperCubStory, locale?: () => "vi" | "en") {
  const root = new T.Group();
  root.name = "chapter1-super-cub-ride";
  root.visible = false;
  world.outdoorRoot.add(root);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let disposed = false, ready = false, phase: "idle"|"mount"|"ride"|"dismount" = "idle";
  let front: T.Object3D|undefined, rear: T.Object3D|undefined, steer: T.Object3D|undefined;
  let driver: T.Object3D|undefined, chassis: T.Object3D|undefined, brake: T.MeshStandardMaterial|undefined;
  let head: T.Object3D|undefined, headNeutralYaw = 0;
  let parked: T.Object3D|undefined, standingDriver: T.Object3D|undefined;
  let phaseTime = 0, distance = 0, speed = 0, yaw = 0, pastYaw = 0;
  const start = new T.Vector3(), player = new T.Vector3(), point = new T.Vector3(), tangent = new T.Vector3();
  const right = new T.Vector3(), grounded = new T.Vector3(), headTarget = new T.Vector3();
  let path = PATH, length = PATH.getLength(), destination = DROP;
  let extraQueued = false, extraLeg = false;
  const conversation = createSuperCubStopDialogue(story.pending, story.canChoose, (choice) => {
    if (!story.choose(choice)) return false;
    extraQueued = choice === "pay-extra";
    return true;
  }, locale);
  const owned = new T.Group();
  root.add(owned);
  void Promise.allSettled([loader.loadAsync(BIKE), loader.loadAsync(DRIVER)]).then((loaded) => {
    const [bike, person] = loaded.map((result)=>result.status==="fulfilled" ? result.value.scene : undefined);
    if (disposed || !bike || !person) {
      if (bike) disposeScene(bike);
      if (person) disposeScene(person);
      return;
    }
    front = bike.getObjectByName("front_wheel_pivot");
    rear = bike.getObjectByName("rear_wheel_pivot");
    steer = bike.getObjectByName("steering_pivot");
    if (!front || !rear || !steer || !poseDriver(person)) { disposeScene(bike); disposeScene(person); return; }
    const box = new T.Box3().setFromObject(bike, true);
    bike.position.y = -box.min.y;
    person.position.y += bike.position.y;
    chassis = new T.Group();
    chassis.add(bike, person);
    owned.add(chassis);
    driver = person;
    head = person.getObjectByName("head") ?? person.getObjectByName("mixamorig:Head");
    headNeutralYaw = head?.rotation.y ?? 0;
    bike.getObjectByName("lamp_headlight")?.traverse((obj) => {
      if (!(obj instanceof T.Mesh)) return;
      for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) {
        if (m instanceof T.MeshStandardMaterial) { m.emissive.set(0xffecce); m.emissiveIntensity = .65; }
      }
    });
    bike.getObjectByName("lamp_taillight")?.traverse((obj) => {
      if (!(obj instanceof T.Mesh) || !(obj.material instanceof T.MeshStandardMaterial)) return;
      brake = obj.material.clone();
      brake.emissive.set(0xe11915);
      obj.material = brake;
    });
    ready = true;
  });

  function mayBoard(fromOffer = false) {
    return ready && phase === "idle" && world.playing && !world.onBus &&
      world.feet.y < .65 && world.feet.distanceTo(HOME) < (fromOffer ? 9.5 : 3.3) && story.canStart();
  }
  function step(dt: number, userYaw: number, userPitch: number) {
    if (phase === "idle") return null;
    const step = Math.min(.08, Math.max(0, dt));
    phaseTime += step;
    let ending = false;
    if (phase === "mount" && phaseTime >= 1.05) { phase = "ride"; phaseTime = 0; }
    if (phase === "ride" && step > 0) {
      const before = speed;
      const maxSpeed = Math.min(8, Math.sqrt(Math.max(0,(length-distance)*5)) + .25);
      path.getPointAt(distance/length, point);
      // Match the existing street's northbound signals; also yield to the actual vehicle ahead, including Bus 06.
      let allowed = maxSpeed;
      if (distance > 8 && distance < length-5) {
        for (const line of world.route.circuit.stopLines) {
          if (!line.signalized || line.axis !== "ns") continue;
          const p = world.route.circuit.poseAt(line.d);
          const dz = point.z-p.z;
          if (Math.abs(point.x-p.x)>4 || dz<=0 || dz>13) continue;
          const state = world.traffic.signals.getAxisState(line.intersectionId,line.axis);
          if (state.lamp==="red" || (state.lamp==="amber" && dz>4)) allowed=Math.min(allowed, Math.sqrt(4*Math.max(0,dz-1.2)));
        }
        for (const vehicle of world.traffic.vehicles) {
          const dz = point.z-vehicle.z-vehicle.halfLength;
          if (Math.abs(vehicle.x-point.x)<1.15 && dz>-.6 && dz<11) {
            allowed=Math.min(allowed,Math.max(0,vehicle.speed+Math.max(0,dz-1.6)*.8));
          }
        }
      }
      speed += T.MathUtils.clamp(allowed-speed, -7*step, 3.1*step);
      if (allowed<.01 && speed<.04) speed = 0;
      const travel = Math.min(length-distance, speed*step);
      distance += travel;
      if (front && rear) {
        front.rotation.x += travel / .261;
        rear.rotation.x += travel / .258;
      }
      if (brake) brake.emissiveIntensity = speed < before-.01 ? 1.3 : .28;
      if (distance >= length-1e-4) { phase = "dismount"; phaseTime = 0; speed = 0; }
    }
    const u = Math.min(1, distance/length);
    path.getPointAt(u, point);
    path.getTangentAt(u, tangent).normalize();
    yaw = Math.atan2(tangent.x,tangent.z);
    const deltaYaw = Math.atan2(Math.sin(yaw-pastYaw), Math.cos(yaw-pastYaw));
    const steerTarget = T.MathUtils.clamp(deltaYaw * 8,-.42,.42);
    if (steer && chassis) {
      steer.rotation.y = T.MathUtils.damp(steer.rotation.y,steerTarget,7,step);
      chassis.rotation.z = T.MathUtils.damp(chassis.rotation.z, speed > .3 ? -steerTarget*.35 : 0,5,step);
    }
    root.position.copy(point);
    root.rotation.y = yaw;
    right.set(tangent.z,0,-tangent.x).normalize();
    player.copy(point).addScaledVector(tangent,-.43);
    const mountT = T.MathUtils.smoothstep(phaseTime,0,1.05);
    if (phase === "mount") player.lerpVectors(start, player, mountT);
    if (phase === "dismount") {
      player.lerp(destination,mountT);
      if (phaseTime >= 1.05) { player.copy(destination); phase="idle"; ending=true; if (!extraLeg && story.arrive()) conversation.open(); }
    }
    const forwardYaw = yaw+Math.PI;
    const y = phase==="mount" ? userYaw+Math.atan2(Math.sin(forwardYaw-userYaw),Math.cos(forwardYaw-userYaw))*.21 :
      userYaw + (phase==="ride" ? deltaYaw : 0);
    const pitch = phase==="mount" ? T.MathUtils.lerp(userPitch, -.12*Math.sin(mountT*Math.PI), .27) : userPitch;
    pastYaw=yaw;
    // The existing world moves the camera from these feet; stepPlay receives no driving input.
    grounded.set(player.x, phase==="dismount" ? destination.y : point.y, player.z);
    if (ending) grounded.copy(destination);
    world.feet.copy(grounded);
    if (parked) parked.visible = false;
    if (standingDriver) standingDriver.scale.setScalar(.00001);
    return { yaw:y,pitch, ending, riding:!ending };
  }
  return {
    mayBoard,
    mayTalk() { return ready && story.pending() && world.feet.distanceTo(DROP) < 4; },
    get dialogue() { return conversation.dialogue; },
    closeDialogue: conversation.close,
    chooseReply: conversation.choose,
    talk() {
      if (conversation.dialogue) { conversation.advance(); return true; }
      return this.mayTalk() && conversation.open();
    },
    updateDialogue(dt: number, yaw: number) {
      if (ready && story.pending() && phase === "idle" && !root.visible) {
        root.position.copy(PATH.getPointAt(1));
        const t = PATH.getTangentAt(1);
        root.rotation.y = Math.atan2(t.x, t.z);
        root.visible = true;
      }
      conversation.step(dt);
      if (head?.parent) {
        let targetYaw = phase === "ride" ? (steer?.rotation.y ?? 0) * 0.55 : 0;
        if (conversation.dialogue && root.visible) {
          headTarget.copy(world.feet);
          headTarget.y += 1.58;
          head.parent.worldToLocal(headTarget);
          headTarget.sub(head.position);
          targetYaw = T.MathUtils.clamp(Math.atan2(headTarget.x, headTarget.z), -1.03, 1.03);
        }
        head.rotation.y = T.MathUtils.damp(head.rotation.y, headNeutralYaw + targetYaw, 7, dt);
      }
      if (!conversation.dialogue) {
        if (extraQueued && phase === "idle" && root.visible && dt > 0) {
          extraQueued = false;
          extraLeg = true;
          path = MARKET_PATH;
          length = path.getLength();
          destination = MARKET_DROP;
          start.copy(world.feet);
          phase = "mount";
          phaseTime = distance = speed = 0;
          path.getTangentAt(0, tangent);
          pastYaw = Math.atan2(tangent.x, tangent.z);
        }
        return null;
      }
      const face = Math.atan2(world.feet.x - root.position.x, world.feet.z - root.position.z);
      return yaw + Math.atan2(Math.sin(face - yaw), Math.cos(face - yaw)) * (1 - Math.exp(-dt * 8));
    },
    start() {
      if (!mayBoard(true) || !driver) return false;
      world.closeStoryDialogue();
      start.copy(world.feet);
      path = PATH; length = path.getLength(); destination = DROP; extraLeg = false;
      phase="mount"; phaseTime=0; distance=0; speed=0;
      path.getTangentAt(0,tangent);
      pastYaw=Math.atan2(tangent.x,tangent.z);
      standingDriver=world.storyNpcs.group.getObjectByName("StoryNPC_unverified_driver");
      world.outdoorRoot.traverse((o) => {
        if (o!==root && o.position.distanceToSquared(HOME)<.00001 && o.children.length===1) parked=o;
      });
      story.depart();
      root.position.copy(HOME);
      root.visible=true;
      return true;
    },
    get active() { return phase!=="idle"; },
    step,
    dispose() {
      disposed=true;
      if (phase!=="idle") story.cancel();
      if (parked) parked.visible=true;
      if (standingDriver) standingDriver.scale.setScalar(1);
      root.removeFromParent();
      disposeScene(owned);
    },
  };
}
