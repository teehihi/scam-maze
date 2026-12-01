// Run from apps/game after changing plaza light layout: node scripts/bakeResidenceParkFields.mjs
import { createServer } from "vite";
import { deflateSync, crc32 } from "node:zlib";
import { writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";

const width = 144, height = 208, stride = width * 3 + 1;
const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null }, appType: "custom" });
function chunk(name, data) {
  const body = Buffer.concat([Buffer.from(name),data]);
  const length = Buffer.alloc(4), checksum = Buffer.alloc(4);
  length.writeUInt32BE(data.length); checksum.writeUInt32BE(crc32(body));
  return Buffer.concat([length,body,checksum]);
}
try {
  const { RESIDENCE_PARK_BOUNDS: area, residencePlanterCanopyIrradiance, residenceParkWashAt } =
    await server.ssrLoadModule("/src/features/citymap/cityResidencePark.ts");
  for (const id of ["paver","grass","canopy"]) {
    const pixels = Buffer.alloc(height*stride);
    const header = Buffer.from([0,0,0,0,0,0,0,0,8,2,0,0,0]); // linear RGB, no color profile
    header.writeUInt32BE(width,0); header.writeUInt32BE(height,4);
    const start = performance.now();
    for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
      const wx=area.x0+(area.x1-area.x0)*(x+.5)/width, wz=area.z0+(area.z1-area.z0)*(y+.5)/height;
      const {r,g,b}=id==="canopy" ? residencePlanterCanopyIrradiance(wx,wz) : residenceParkWashAt(wx,wz,id);
      const p=y*stride+x*3+1;
      pixels[p]=Math.round(r*255); pixels[p+1]=Math.round(g*255); pixels[p+2]=Math.round(b*255);
    }
    const contents=Buffer.concat([
      Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",header),
      chunk("IDAT",deflateSync(pixels,{level:9})),chunk("IEND",Buffer.alloc(0)),
    ]);
    writeFileSync(`public/assets/saigon/park/night-field-${id}.png`,contents);
    console.log(id,contents.length, "bytes,", Math.round(performance.now()-start), "ms in baker");
  }
} finally {
  await server.close();
}
