/**
 * Create the web runtime pickup from Tevy's pinned CC0 Crew-Cab Pickup LOD1 and
 * the authored steering wheel from LOD0. The URLs and license are in SOURCES.md.
 * Usage: node apps/game/scripts/prepare-saigon-pickup.cjs lod1.glb lod0.glb out.glb
 */
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { NodeIO } = require("@gltf-transform/core");
const { ALL_EXTENSIONS } = require("@gltf-transform/extensions");
const { copyToDocument, meshopt, prune } = require("@gltf-transform/functions");
const { MeshoptDecoder, MeshoptEncoder } = require("meshoptimizer");
const sharp = require("sharp");
async function main() {
  const [medium, high, out] = process.argv.slice(2);
  if (!medium || !high || !out) throw Error("Expected input LOD1, input LOD0 and output GLB paths.");
  const basisDir = path.resolve(path.dirname(require.resolve("three")), "../examples/jsm/libs/basis");
  const basis = vm.runInNewContext(fs.readFileSync(path.join(basisDir, "basis_transcoder.js"), "utf8") + "\nBASIS", {
    require, process, __dirname:basisDir, WebAssembly, Buffer, setTimeout, clearTimeout, console,
  });
  const wasmBinary = new Uint8Array(fs.readFileSync(path.join(basisDir, "basis_transcoder.wasm")));
  const wasm = await basis({wasmBinary});
  wasm.initializeBasis();
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder,
  });
  const [doc, detail] = await Promise.all([io.read(medium),io.read(high)]);
  const root = doc.getRoot();
  const wheel = detail.getRoot().listNodes().find(n=>n.getName()==="steering_wheel");
  const pickup = root.listNodes().find(n=>n.getName()==="pickup-truck");
  if (!wheel || !pickup) throw Error("The pinned asset is missing its cabin or steering wheel.");
  pickup.addChild(copyToDocument(doc, detail, [wheel]).get(wheel));
  const textures = new Set(root.listTextures().filter(t=>t.getMimeType()==="image/ktx2"));
  for (const tex of textures) {
    const file = new wasm.KTX2File(tex.getImage());
    try {
      if (!file.isValid() || !file.startTranscoding()) throw Error("Unexpected invalid or unsupported KTX2 image");
      const {origWidth:width,origHeight:height} = file.getImageLevelInfo(0,0,0);
      const format = 13; // Basis Universal RGBA32
      const pixels = new Uint8Array(file.getImageTranscodedSizeInBytes(0,0,0,format));
      if (!file.transcodeImage(pixels,0,0,0,format,0,-1,-1)) throw Error("KTX2 transcode failed");
      // Preserve the baked AO/normal data. Do not color-grade these channels.
      const data = await sharp(pixels,{raw:{width,height,channels:4}})
        .resize({width:256,height:256,fit:"inside",withoutEnlargement:true}).png({compressionLevel:9}).toBuffer();
      tex.setImage(data).setMimeType("image/png");
    } finally { file.close(); file.delete(); }
  }
  for (const mat of root.listMaterials()) {
    if (mat.getName()==="glass") {
      // Use a tinted transparent surface, not a second scene pass per nearby truck.
      mat.getExtension("KHR_materials_transmission")?.dispose();
      mat.setBaseColorFactor([.26,.32,.35,.30]).setRoughnessFactor(.15).setAlphaMode("BLEND");
    }
    if (mat.getName()==="light_front_body") {
      mat.setEmissiveFactor([0.075,0.072,0.066]);
      mat.getExtension("KHR_materials_emissive_strength")?.dispose();
    }
  }
  root.listExtensionsUsed().find(ext=>ext.extensionName==="KHR_texture_basisu")?.dispose();
  root.listExtensionsUsed().find(ext=>ext.extensionName==="KHR_materials_transmission")?.dispose();
  const [buffer, ...unusedBuffers] = root.listBuffers();
  for (const accessor of root.listAccessors()) accessor.setBuffer(buffer);
  for (const extra of unusedBuffers) extra.dispose();
  await doc.transform(prune(),meshopt({encoder:MeshoptEncoder,level:"medium"}));
  await io.write(out,doc);
}
main().catch(e=>{console.error(e);process.exitCode=1;});
