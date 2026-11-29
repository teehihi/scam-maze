/** Build the owner-supplied segmented MTP T-pose scan for Saigon, without changing the source.
 *  node apps/game/scripts/optimize-saigon-mtp.cjs /path/to/mtp.glb
 */
const fs = require("node:fs");
const path = require("node:path");
const { Document, NodeIO } = require("@gltf-transform/core");
const { ALL_EXTENSIONS, EXTTextureWebP } = require("@gltf-transform/extensions");
const { compactPrimitive, dedup, meshopt, prune } = require("@gltf-transform/functions");
const { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } = require("meshoptimizer");
const sharp = require("sharp");
const { MODELS, rigScan } = require("./rig-tpose.cjs");

// Y-up scan slices, verified around cuffs, shoulder seams, waist, helmet and soles.
MODELS.mtp = {
  H: 1.18,
  pelvis: [0, .594, -.010], spine_01: [0, .665, -.018], spine_02: [0, .755, -.018],
  spine_03: [0, .865, -.014], neck_01: [0, .957, -.021], head: [0, 1.015, -.004], headTop: [0, 1.18, .015],
  clavicle: [.032, .900, -.014], shoulder: [.130, .903, -.018], elbow: [.272, .902, -.018],
  wrist: [.392, .898, -.009], handTip: [.501, .901, .003],
  hip: [.062, .579, -.015], knee: [.060, .335, .010], ankle: [.062, .061, -.014],
  ball: [.062, .031, .073], toeTip: [.062, .028, .123],
  r: { torsoLow: .093, torso: .092, neck: .032, head: .080, clavicle: .030,
    upperarm: .029, lowerarm: .025, hand: .026, thigh: .050, calf: .048, foot: .038, ball: .032 },
};
const OUT = path.resolve(__dirname, "../public/assets/saigon/scooters/mtp-rider.glb");
const BEFORE = [750, 750, 3000, 1500, 1500, 4000, 3600, 650, 450, 1150, 1000, 500];

function reducePart(prim, target, keepShape) {
  const index = new Uint32Array(prim.getIndices().getArray());
  const pos = prim.getAttribute("POSITION").getArray(), nor = prim.getAttribute("NORMAL").getArray();
  const uv = prim.getAttribute("TEXCOORD_0").getArray(), n = pos.length / 3;
  const attrs = new Float32Array(n * 5);
  // UVs and normals are weighted so the visor, shirt lettering and face keep their texture alignment.
  for (let i = 0; i < n; i++) {
    attrs.set(uv.subarray(i * 2, i * 2 + 2), i * 5);
    attrs.set(nor.subarray(i * 3, i * 3 + 3), i * 5 + 2);
  }
  const error = keepShape ? .040 : .065;
  let [out] = MeshoptSimplifier.simplifyWithAttributes(index, pos, 3, attrs, 5, [.40, .40, .22, .22, .22], null, target * 3, error, []);
  if (!keepShape && out.length > target * 6) {
    const [fallback] = MeshoptSimplifier.simplifySloppy(index, pos, 3, null, target * 3, error);
    if (fallback.length && fallback.length < out.length) out = fallback;
  }
  if (!out.length) throw new Error("MTP scan lost a body part");
  prim.getIndices().setArray(out);
  compactPrimitive(prim);
}

async function convert(sourcePath) {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder,
  });
  const source = await io.read(sourcePath);
  const root = source.getRoot();
  const nodes = root.listNodes().sort((a, b) => Number(a.getName().slice(5)) - Number(b.getName().slice(5)));
  if (nodes.length !== BEFORE.length || nodes.some((node, i) => node.getName() !== `part_${i}` || node.getMesh()?.listPrimitives().length !== 1)) {
    throw new Error("The source scan layout changed; recheck its measured joint landmarks");
  }
  const arrays = { positions: [], normals: [], uv: [], indices: [] };
  for (const [i, n] of nodes.entries()) {
    const p = n.getMesh().listPrimitives()[0];
    reducePart(p, BEFORE[i], i === 6 || i === 7 || i === 9 || i === 10);
    const positions = p.getAttribute("POSITION").getArray(), normals = p.getAttribute("NORMAL").getArray();
    const m = n.getWorldMatrix();
    const start = arrays.positions.length / 3;
    for (let j = 0; j < positions.length; j += 3) {
      for (let k = 0; k < 3; k++) {
        arrays.positions.push(m[k] * positions[j] + m[k + 4] * positions[j + 1] + m[k + 8] * positions[j + 2] + m[k + 12]);
        arrays.normals.push(m[k] * normals[j] + m[k + 4] * normals[j + 1] + m[k + 8] * normals[j + 2]);
      }
    }
    for (const x of p.getAttribute("TEXCOORD_0").getArray()) arrays.uv.push(x);
    for (const x of p.getIndices().getArray()) arrays.indices.push(start + x);
  }

  const doc = new Document(), buffer = doc.createBuffer();
  const add = (type, a) => doc.createAccessor().setType(type).setArray(a).setBuffer(buffer);
  const mat = doc.createMaterial("MTP costume and helmet");
  const original = root.listMaterials()[0];
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const texture = async (t, cap, quality) => doc.createTexture(t.getName())
    .setImage(await sharp(t.getImage()).resize({ width: cap, height: cap, fit: "inside", withoutEnlargement: true }).webp({ quality, effort: 5 }).toBuffer())
    .setMimeType("image/webp");
  mat.setBaseColorTexture(await texture(original.getBaseColorTexture(), 1024, 86));
  mat.setNormalTexture(await texture(original.getNormalTexture(), 512, 82));
  mat.setMetallicRoughnessTexture(await texture(original.getMetallicRoughnessTexture(), 512, 82));
  mat.setRoughnessFactor(original.getRoughnessFactor()).setMetallicFactor(Math.min(.30, original.getMetallicFactor()));

  const primitive = doc.createPrimitive().setMaterial(mat)
    .setAttribute("POSITION", add("VEC3", Float32Array.from(arrays.positions)))
    .setAttribute("NORMAL", add("VEC3", Float32Array.from(arrays.normals)))
    .setAttribute("TEXCOORD_0", add("VEC2", Float32Array.from(arrays.uv)))
    .setIndices(add("SCALAR", Uint32Array.from(arrays.indices)));
  const node = doc.createNode("MTP integrated helmet and outfit")
    .setMesh(doc.createMesh("MTP rider").addPrimitive(primitive));
  doc.getRoot().setDefaultScene(doc.createScene("MTP rider").addChild(node));

  const details = rigScan(doc, MeshoptSimplifier, "mtp", arrays.indices.length / 3);
  // Preserve the helmet as a rigid piece of the head. The auto-rig already handles
  // the neckline, jacket, elbows and knees with blended weights.
  const joint = node.getSkin().listJoints().findIndex(j => j.getName() === "head");
  const pos = primitive.getAttribute("POSITION");
  const skinIndex = primitive.getAttribute("JOINTS_0");
  const weight = primitive.getAttribute("WEIGHTS_0");
  for (let i = 0; i < pos.getCount(); i++) {
    if (pos.getElement(i, [0, 0, 0])[1] >= 1.044) {
      skinIndex.setElement(i, [joint, 0, 0, 0]);
      weight.setElement(i, [1, 0, 0, 0]);
    }
  }
  await doc.transform(prune(), dedup(), meshopt({ encoder: MeshoptEncoder, level: "high" }));
  const file = await io.writeBinary(doc);
  const tris = primitive.getIndices().getCount() / 3;
  if (file.length > 665_000 || tris > 32_000) throw new Error(`MTP runtime budget exceeded: ${file.length} bytes, ${tris} triangles`);
  fs.writeFileSync(OUT, file);
  console.log(`${details} | ${fs.statSync(sourcePath).size} -> ${file.length} bytes`);
}

const pathArg = process.argv[2];
if (!pathArg) throw new Error("Supply the path to the original mtp.glb scan");
convert(pathArg).catch(error => { console.error(error); process.exitCode = 1; });
