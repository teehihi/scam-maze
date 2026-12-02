/** Validate the actual private GLB and exercise it with the game's Three.js mixer in Node. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AnimationMixer, Box3, LoopOnce, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";

const input = readFileSync(process.argv[2] ?? "apps/game/.private-assets/egyptian-pedestrian-rigged.glb");
assert.equal(input.toString("ascii", 0, 4), "glTF");
const jsonEnd = 20 + input.readUInt32LE(12);
const json = JSON.parse(input.subarray(20, jsonEnd));
const [skin] = json.skins;
const [mesh] = json.meshes;
const [primitive] = mesh.primitives;
assert.equal(json.meshes.length, 1, "no extra character geometry");
assert.equal(json.materials.length, 1, "one shared textured material");
assert.equal(mesh.primitives.length, 1, "one mesh submission");
assert.equal(skin.joints.length, 16);
assert.equal(json.images.length, 1);
assert.equal(json.images[0].mimeType, "image/jpeg");
assert.deepEqual(json.animations.map((a) => a.name), ["EgyptianIdle", "EgyptianWalk"]);
assert.ok(input.length < 1_100_000);

// Geometry, animation and skinning are DOM-independent. Leave the checked image payload
// untouched in BIN; hide its references from the Node parser, which cannot decode JPEG.
delete json.images;
delete json.textures;
delete json.samplers;
delete json.materials[0].pbrMetallicRoughness.baseColorTexture;
const encoded = Buffer.from(JSON.stringify(json));
const padded = (encoded.length + 3) & ~3;
const buffer = Buffer.alloc(20 + padded + input.length - jsonEnd, 0x20);
input.copy(buffer, 0, 0, 20);
buffer.writeUInt32LE(buffer.length, 8);
buffer.writeUInt32LE(padded, 12);
encoded.copy(buffer, 20);
input.copy(buffer, 20 + padded, jsonEnd);
const { scene, animations } = await new GLTFLoader().parseAsync(buffer.buffer, "");
const model = clone(scene);
const meshNode = model.getObjectsByProperty("isSkinnedMesh", true)[0];
assert.equal(meshNode.skeleton.bones.length, skin.joints.length);
const weights = meshNode.geometry.attributes.skinWeight;
for (let i = 0; i < weights.count; i++) {
  assert.ok(Math.abs(weights.getX(i) + weights.getY(i) + weights.getZ(i) + weights.getW(i) - 1) < 0.001);
}
model.updateMatrixWorld(true);
const height = new Box3().setFromObject(model, true).getSize(new Vector3()).y;

const mixer = new AnimationMixer(model);
const before = new Vector3();
const after = new Vector3();
const leftFoot = meshNode.skeleton.getBoneByName("FootL");
const positions = new Map();
for (const clip of animations) {
  const action = mixer.clipAction(clip).setLoop(LoopOnce, 1);
  action.clampWhenFinished = true;
  action.reset().play();
  mixer.setTime(0);
  model.updateMatrixWorld(true);
  leftFoot.getWorldPosition(before);
  let lowY = Infinity, highY = -Infinity;
  let forward = Infinity, backward = -Infinity;
  for (let i = 0; i < 33; i++) {
    mixer.setTime(clip.duration * i / 32);
    model.updateMatrixWorld(true);
    const bounds = new Box3().setFromObject(model, true);
    lowY = Math.min(lowY, bounds.min.y);
    highY = Math.max(highY, bounds.min.y);
    leftFoot.getWorldPosition(after);
    forward = Math.min(forward, after.z);
    backward = Math.max(backward, after.z);
  }
  assert.ok(before.distanceTo(after) < 0.005, clip.name + " loop seam");
  assert.ok(lowY > -0.035 && highY < 0.035, clip.name + " terrain alignment");
  const forwardDistance = backward - forward;
  assert.ok(clip.name === "EgyptianIdle" ? forwardDistance < .02 : forwardDistance > .30, clip.name + " foot movement");
  positions.set(clip.name, { seconds: clip.duration, surfaceRange: [lowY, highY], forwardDistance });
  action.stop();
}
console.log(JSON.stringify({
  bytes: input.length, triangles: json.accessors[primitive.indices].count / 3, bones: skin.joints.length,
  materialCount: 1, height, animationChecks: Object.fromEntries(positions),
}, null, 2));
