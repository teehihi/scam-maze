import * as T from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { CharacterAssetCache } from "../../../player/runtime/CharacterAssetCache";

function keepLeftArm(mesh: T.SkinnedMesh, shoulder: T.Object3D) {
  const geometry = mesh.geometry;
  const joints = geometry.getAttribute("skinIndex");
  const weights = geometry.getAttribute("skinWeight");
  const index = geometry.index;
  if (!joints || !weights || !index) return null;
  const left = mesh.skeleton.bones.map((bone) => {
    for (let parent: T.Object3D | null = bone; parent; parent = parent.parent) {
      if (parent === shoulder) return true;
    }
    return false;
  });
  const marked = new Uint8Array(joints.count);
  for (let vertex = 0; vertex < joints.count; vertex++) {
    let weight = 0;
    for (let k = 0; k < 4; k++) {
      if (left[joints.getComponent(vertex, k)]) weight += weights.getComponent(vertex, k);
    }
    marked[vertex] = weight > .5 ? 1 : 0;
  }
  const keep: number[] = [];
  const cropped = geometry.clone();
  cropped.clearGroups();
  const groups = geometry.groups.length ? geometry.groups : [{ start: 0, count: index.count, materialIndex: 0 }];
  for (const group of groups) {
    const start = keep.length;
    for (let j = group.start; j < group.start + group.count; j += 3) {
      const a = index.getX(j), b = index.getX(j + 1), c = index.getX(j + 2);
      if (marked[a] && marked[b] && marked[c]) keep.push(a, b, c);
    }
    if (keep.length > start) cropped.addGroup(start, keep.length - start, group.materialIndex);
  }
  cropped.setIndex(keep);
  return cropped;
}

export async function loadCartLeftHand() {
  const gltf = await CharacterAssetCache.loadArmsModel();
  const arms = clone(gltf.scene);
  const bones = new Map<string, T.Object3D>();
  const materials: T.Material[] = [];
  const geometries: T.BufferGeometry[] = [];
  arms.traverse((node) => {
    bones.set(node.name, node);
    if (node.name.includes("Background")) node.visible = false;
    if (node instanceof T.Mesh) {
      const own = (m: T.Material) => { const copy = m.clone(); materials.push(copy); return copy; };
      node.material = Array.isArray(node.material) ? node.material.map(own) : own(node.material);
      node.frustumCulled = false;
      node.castShadow = false;
    }
  });
  const find = (name: string) => [...bones].find(([id]) => id.startsWith(name.replaceAll(".", "") + "_"))?.[1];
  const mixer = new T.AnimationMixer(arms);
  const clip = gltf.animations.find((animation) => animation.name === "rig|Idle");
  if (clip) { mixer.clipAction(clip).play(); mixer.setTime(.42); }
  const forearmRoot = find("DEF-forearm.L");
  if (forearmRoot) arms.traverse((node) => {
    if (!(node instanceof T.SkinnedMesh)) return;
    const onlyLeft = keepLeftArm(node, forearmRoot);
    if (!onlyLeft?.index?.count) { onlyLeft?.dispose(); node.visible = false; return; }
    node.geometry = onlyLeft;
    geometries.push(onlyLeft);
  });
  for (const name of ["thumb", "f_index", "f_middle", "f_ring", "f_pinky"]) {
    const finger = find(`DEF-${name}.01.L`);
    if (finger) finger.rotateX(name === "thumb" ? .08 : .20);
    if (name !== "thumb") find(`DEF-${name}.02.L`)?.rotateX(.46);
  }
  arms.updateMatrixWorld(true);
  const at = (n: string) => find(n)?.getWorldPosition(new T.Vector3());
  const wristBone = find("DEF-hand.L");
  const wrist = at("DEF-hand.L"), middle = at("DEF-f_middle.01.L");
  const elbow = at("DEF-forearm.L");
  const index = at("DEF-f_index.01.L"), pinky = at("DEF-f_pinky.01.L");
  if (!forearmRoot || !wristBone || !wrist || !elbow || !middle || !index || !pinky || !geometries.length) {
    mixer.stopAllAction();
    mixer.uncacheRoot(arms);
    arms.traverse((object) => { if (object instanceof T.SkinnedMesh) object.skeleton.dispose(); });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    return null;
  }
  function basis(up: T.Vector3, front: T.Vector3) {
    const y = up.normalize();
    const x = new T.Vector3().crossVectors(y, front).normalize();
    const z = new T.Vector3().crossVectors(x, y);
    return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z));
  }
  const fingers = middle.clone().sub(wrist);
  const palmNormal = new T.Vector3().crossVectors(index.sub(pinky), fingers).normalize();
  const forearm = basis(wrist.clone().sub(elbow), palmNormal);
  const armTarget = basis(new T.Vector3(.22, .91, -.36), new T.Vector3(.82, 0, -.56));
  const armRotation = armTarget.multiply(forearm.invert());
  // First keep the forearm rising from the bottom of the screen. Then aim only
  // the wrist/hand around the cup. Rotating the entire arm to align the fingers
  // can put Alex’s elbow above the cup and cut it off visibly against the scene.
  const palmBasis = basis(fingers, palmNormal);
  const gripTarget = basis(new T.Vector3(.48, .48, .73), new T.Vector3(.88, 0, -.46));
  const gripDelta = armRotation.clone().invert().multiply(gripTarget).multiply(palmBasis.invert());
  const maxBend = T.MathUtils.degToRad(56);
  const limitedGrip = new T.Quaternion().rotateTowards(gripDelta, maxBend);
  const parentFrame = wristBone.parent?.getWorldQuaternion(new T.Quaternion()) ?? new T.Quaternion();
  wristBone.quaternion.premultiply(parentFrame.clone().invert().multiply(limitedGrip).multiply(parentFrame));
  arms.updateMatrixWorld(true);

  const grip = wristBone.getWorldPosition(new T.Vector3()).lerp(at("DEF-f_middle.01.L") ?? middle, .57);
  const root = new T.Group();
  root.name = "coffee-cart-alex-left-hand";
  const mount = new T.Group();
  mount.quaternion.copy(armRotation);
  mount.position.copy(grip.applyQuaternion(armRotation).negate());
  mount.add(arms);
  root.add(mount);
  root.visible = false;
  return { root, dispose() {
    root.removeFromParent();
    mixer.stopAllAction();
    mixer.uncacheRoot(arms);
    arms.traverse((object) => { if (object instanceof T.SkinnedMesh) object.skeleton.dispose(); });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
  } };
}
