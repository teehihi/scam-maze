/**
 * Prepare owner-supplied Vario/Vision scans for the Saigon runtime.
 *   node apps/game/scripts/optimize-saigon-scooters.cjs /path/to/source-directory [vario|vision]
 *
 * The Blender exports have anonymous meshes and all pivots at the origin. After
 * rebuilding in metres (+Y up, +Z forward, tire contact on Y=0), each bike has
 * one static draw and two independent wheel draws with measured axle pivots.
 */
const fs = require("node:fs");
const path = require("node:path");
const { Document, NodeIO } = require("@gltf-transform/core");
const { ALL_EXTENSIONS, EXTTextureWebP, KHRMaterialsSpecular } = require("@gltf-transform/extensions");
const { compactPrimitive, dedup, meshopt, prune } = require("@gltf-transform/functions");
const { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } = require("meshoptimizer");
const sharp = require("sharp");

const MODELS = {
  vario: {
    front: "part_6", rear: "part_4", length: 1.90,
    fidelity: {
      // Main painted shell carries the aero creases and both Y-shaped lamps.
      // Mirrors, grips and front fender also have fine UV seams on thin panels.
      targets: { part_0: 900, part_1: 1800, part_2: 650, part_3: 650,
        part_7: 900, part_8: 650, part_11: 16000, part_15: 650 },
      limitTriangles: 52_000,
    },
  },
  vision: {
    front: "part_9", rear: "part_11", length: 1.87,
    frontTire: { axle: [0.002, 0.1425, 0.399], halfWidth: 0.032, radius: 0.146 },
    fidelity: {
      targets: { part_0: 750, part_1: 750, part_2: 650, part_4: 650,
        part_5: 1600, part_10: 14000 },
      limitTriangles: 46_000,
    },
  },
};
const OUT = path.resolve(__dirname, "../public/assets/saigon/scooters");
const MAX_BYTES = 950_000;

function rawBounds(parts) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const part of parts) {
    const attr = part.listPrimitives()[0].getAttribute("POSITION");
    const p = attr.getArray();
    for (let i = 0; i < p.length; i += 3) {
      const xyz = [p[i], -p[i + 2], p[i + 1]];
      for (let c = 0; c < 3; c++) {
        min[c] = Math.min(min[c], xyz[c]);
        max[c] = Math.max(max[c], xyz[c]);
      }
    }
  }
  return { min, max, mid: min.map((x, i) => (x + max[i]) / 2) };
}


// The Vision source has the tire/spokes and both suspension forks fused in its
// front-wheel object. Keep all lateral fork faces on the chassis; only the
// centred tire, hub and rim should rotate. Limits are measured on the source
// scan (not on the simplified geometry), so it remains reproducible.
function splitFrontTire(doc, sourceMesh, { axle, halfWidth, radius }) {
  const source = sourceMesh.listPrimitives()[0];
  const positions = source.getAttribute("POSITION").getArray();
  const srcIndices = source.getIndices();
  const wheel = [], fork = [];
  const [cx, cy, cz] = axle;
  const indices = srcIndices.getArray();
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i], b = 3 * indices[i + 1], c = 3 * indices[i + 2];
    const x = (positions[a] + positions[b] + positions[c]) / 3;
    const y = -(positions[a + 2] + positions[b + 2] + positions[c + 2]) / 3;
    const z = (positions[a + 1] + positions[b + 1] + positions[c + 1]) / 3;
    const dst = Math.abs(x - cx) <= halfWidth && Math.hypot(y - cy, z - cz) <= radius ? wheel : fork;
    dst.push(indices[i], indices[i + 1], indices[i + 2]);
  }
  if (wheel.length < 1000 || fork.length < 1000) throw new Error("Unexpected Vision front tire/fork split");
  return [wheel, fork].map((faces, i) => {
    const primitive = source.clone().setIndices(srcIndices.clone().setArray(Uint32Array.from(faces)));
    for (const semantic of source.listSemantics()) primitive.setAttribute(semantic, source.getAttribute(semantic).clone());
    compactPrimitive(primitive);
    return doc.createMesh(i === 0 ? "Vision front tire" : "Vision fixed forks").addPrimitive(primitive);
  });
}

function preparePrimitive(prim, target, error) {
  const I = new Uint32Array(prim.getIndices().getArray());
  const P = prim.getAttribute("POSITION").getArray();
  const N = prim.getAttribute("NORMAL").getArray();
  const U = prim.getAttribute("TEXCOORD_0").getArray();
  const attrs = new Float32Array((P.length / 3) * 5);
  for (let i = 0; i < P.length / 3; i++) {
    attrs.set(N.subarray(i * 3, i * 3 + 3), i * 5);
    attrs.set(U.subarray(i * 2, i * 2 + 2), i * 5 + 3);
  }
  // Authored PBR atlas UVs and the normals are strong preservation constraints.
  // Never fall back to a position-only simplifier here. Dense atlas islands for
  // matching paint, lights, tires and trim can share a tiny 3D neighborhood, so
  // matching the silhouette without considering UVs creates striped polygons.
  const [out] = MeshoptSimplifier.simplifyWithAttributes(I, P, 3, attrs, 5,
    [0.35, 0.35, 0.35, 1.15, 1.15], null, target * 3, error, []);
  if (out.length < 3) throw new Error("Unexpected empty simplified scooter part");
  if (process.env.DEBUG_SIMPLIFY) console.log(prim.getIndices().getCount() / 3, target, out.length / 3);
  prim.getIndices().setArray(out);
  compactPrimitive(prim);
}

function buildDraw(doc, buffer, material, parts, name, bikeOffset, scale, pivot, fidelity, sourceNames) {
  const arrays = { position: [], normal: [], uv: [], index: [] };
  for (const part of parts) {
    const prim = part.listPrimitives()[0];
    const tris = prim.getIndices().getCount() / 3;
    const authoredTarget = fidelity.targets[sourceNames.get(part)];
    const target = authoredTarget ?? (name.startsWith("Wheel_")
      ? 1200
      : Math.round(Math.max(230, Math.min(4400, tris * 0.005))));
    preparePrimitive(prim, target, authoredTarget ? 0.024 : 0.065);
    const P = prim.getAttribute("POSITION").getArray();
    const N = prim.getAttribute("NORMAL").getArray();
    const U = prim.getAttribute("TEXCOORD_0").getArray();
    const indexStart = arrays.position.length / 3;
    for (let i = 0; i < P.length; i += 3) {
      arrays.position.push(
        (P[i] - bikeOffset[0]) * scale - pivot[0],
        (-P[i + 2] - bikeOffset[1]) * scale - pivot[1],
        (P[i + 1] - bikeOffset[2]) * scale - pivot[2],
      );
      arrays.normal.push(N[i], -N[i + 2], N[i + 1]);
    }
    for (const uv of U) arrays.uv.push(uv);
    for (const i of prim.getIndices().getArray()) arrays.index.push(indexStart + i);
  }
  const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const geom = doc.createPrimitive()
    .setIndices(accessor("SCALAR", Uint32Array.from(arrays.index)))
    .setAttribute("POSITION", accessor("VEC3", Float32Array.from(arrays.position)))
    .setAttribute("NORMAL", accessor("VEC3", Float32Array.from(arrays.normal)))
    .setAttribute("TEXCOORD_0", accessor("VEC2", Float32Array.from(arrays.uv)))
    .setMaterial(material);
  const mesh = doc.createMesh(name).addPrimitive(geom);
  // Retain a wrapper for each axle: Meshopt is free to apply its own quantization
  // scale/offset to the child draw node without changing the runtime spin origin.
  return doc.createNode(name).setTranslation(pivot).addChild(doc.createNode(name + "_draw").setMesh(mesh));
}

async function optimize(io, source, model, spec) {
  const input = await io.read(source);
  const parts = input.getRoot().listNodes();
  if (parts.some((node) => !node.getMesh() || node.getMesh().listPrimitives().length !== 1)) {
    throw new Error("Source layout changed; check mesh part IDs and axes before exporting");
  }
  const all = parts.map((node) => node.getMesh());
  const sourceNames = new Map(parts.map(node => [node.getMesh(), node.getName()]));
  const frontSource = parts.find(node => node.getName() === spec.front)?.getMesh();
  const rear = parts.find(node => node.getName() === spec.rear)?.getMesh();
  if (!frontSource || !rear) throw new Error("Cannot identify both authored wheel meshes");
  const before = all.reduce((n, m) => n + m.listPrimitives()[0].getIndices().getCount() / 3, 0);
  const b = rawBounds(all);
  const offset = [b.mid[0], b.min[1], b.mid[2]];
  const scale = spec.length / (b.max[2] - b.min[2]);
  const doc = new Document();
  const buffer = doc.createBuffer();
  const originMaterial = input.getRoot().listMaterials()[0];
  const material = doc.createMaterial("Scooter PBR atlas")
    .setBaseColorFactor([...originMaterial.getBaseColorFactor()])
    .setMetallicFactor(originMaterial.getMetallicFactor())
    .setRoughnessFactor(originMaterial.getRoughnessFactor())
    .setNormalScale(originMaterial.getNormalScale());
  material.setDoubleSided(originMaterial.getDoubleSided());
  const originalSpecular = originMaterial.getExtension("KHR_materials_specular");
  if (originalSpecular) {
    const ext = doc.createExtension(KHRMaterialsSpecular);
    material.setExtension("KHR_materials_specular", ext.createSpecular()
      .setSpecularFactor(originalSpecular.getSpecularFactor())
      .setSpecularColorFactor([...originalSpecular.getSpecularColorFactor()]));
  }
  const addTexture = async (original, cap, quality) => {
    const image = await sharp(original.getImage()).resize({ width: cap, height: cap, fit: "inside", withoutEnlargement: true }).webp({ quality, effort: 5 }).toBuffer();
    return doc.createTexture(original.getName()).setImage(image).setMimeType("image/webp");
  };
  doc.createExtension(EXTTextureWebP).setRequired(true);
  material.setBaseColorTexture(await addTexture(originMaterial.getBaseColorTexture(), 1024, 90));
  material.setNormalTexture(await addTexture(originMaterial.getNormalTexture(), 512, 89));
  material.setMetallicRoughnessTexture(await addTexture(originMaterial.getMetallicRoughnessTexture(), 512, 87));
  const scene = doc.createScene(model);
  doc.getRoot().setDefaultScene(scene);
  const body = all.filter(m => m !== frontSource && m !== rear);
  const [front, fork] = spec.frontTire ? splitFrontTire(input, frontSource, spec.frontTire) : [frontSource];
  if (fork) body.push(fork);
  scene.addChild(buildDraw(doc, buffer, material, body, "Body", offset, scale, [0, 0, 0], spec.fidelity, sourceNames));
  for (const [name, wheel] of [["Wheel_Front", front], ["Wheel_Rear", rear]]) {
    const mid = name === "Wheel_Front" && spec.frontTire ? spec.frontTire.axle : rawBounds([wheel]).mid;
    const axle = mid.map((x, i) => (x - offset[i]) * scale);
    scene.addChild(buildDraw(doc, buffer, material, [wheel], name, offset, scale, axle, spec.fidelity, sourceNames));
  }

  await doc.transform(prune(), dedup(), meshopt({ encoder: MeshoptEncoder, level: "high" }));
  const tris = doc.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives()[0].getIndices().getCount() / 3, 0);
  const file = await io.writeBinary(doc);
  if (file.length > MAX_BYTES || tris > spec.fidelity.limitTriangles) throw new Error(`Runtime budget exceeded: ${file.length} bytes, ${tris} triangles`);
  fs.writeFileSync(path.join(OUT, model + ".glb"), file);
  console.log(`${model}: ${fs.statSync(source).size} -> ${file.length} bytes; ${before} -> ${tris} triangles; normalize=${scale.toFixed(4)} offset=${offset.map(x => x.toFixed(4))}`);
}

(async () => {
  const input = process.argv[2];
  if (!input) throw new Error("Supply the directory containing the owner-provided original vario.glb and vision.glb");
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    "meshopt.encoder": MeshoptEncoder,
    "meshopt.decoder": MeshoptDecoder,
  });
  fs.mkdirSync(OUT, { recursive: true });
  const only = process.argv[3];
  if (only && !MODELS[only]) throw new Error(`Unknown scooter variant "${only}"`);
  for (const [name, spec] of Object.entries(MODELS)) {
    if (!only || only === name) await optimize(io, path.join(input, name + ".glb"), name, spec);
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
