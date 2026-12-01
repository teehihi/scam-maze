import { describe, expect, it } from "vitest";
import { BoxGeometry, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, WebGLRenderTarget, type WebGLRenderer } from "three";
import { CityRenderAttribution, classifyRenderObject } from "./cityRenderAttribution";

function fixture(every = 1) {
  const world = new Scene();
  const camera = new PerspectiveCamera();
  const shadowCamera = new PerspectiveCamera();
  const warmupCamera = new PerspectiveCamera();
  const reflection = new Scene();
  reflection.name = "song-xanh-pool-reflection";
  const mirrorCamera = new PerspectiveCamera();
  const facade = new Mesh(new BoxGeometry(),new MeshStandardMaterial({name:"facade material"}));
  facade.name = "residence-facade-balcony";
  facade.userData.renderAsset = "fixture-facade.glb";
  world.add(facade);
  const windowTarget = new WebGLRenderTarget(), mirrorTarget = new WebGLRenderTarget(), transmissionTarget = new WebGLRenderTarget();
  let target: WebGLRenderTarget | null = null;
  let time = 0;
  let recursiveDirect = false;
  let throwAtEnd = false;
  const fullscreen = new Mesh(new BoxGeometry(),new MeshStandardMaterial());
  const gl = {
    getRenderTarget:()=>target,
    info:{ autoReset:true, programs:[{}], render:{calls:0,triangles:0} },
    shadowMap:{ enabled:true, autoUpdate:true,needsUpdate:false,
      render(_lights: unknown[], _scene: Scene, _camera: PerspectiveCamera) {
        gl.renderBufferDirect(shadowCamera,world,facade.geometry,facade.material,facade,null);
      } },
    renderBufferDirect(c:PerspectiveCamera,s:Scene,g:BoxGeometry,m:MeshStandardMaterial,o:Mesh,group:null) {
      if (recursiveDirect && c===camera) {
        // Nested direct submission hidden in a program setup callback, e.g. PMREM work.
        gl.renderBufferDirect(mirrorCamera,s,g,m,o,group);
      }
      time+=1;
      gl.info.render.calls++;
      gl.info.render.triangles+=12;
    },
    render(s:Scene|Mesh,c:PerspectiveCamera) {
      if (s===world) {
        if (!target && c===camera) {
          gl.shadowMap.render([{}],world,camera);
          target=transmissionTarget;
          gl.renderBufferDirect(c,s,facade.geometry,facade.material,facade,null);
          target=mirrorTarget;
          gl.render(reflection,mirrorCamera);
          target=null;
        }
        gl.renderBufferDirect(c,s,facade.geometry,facade.material,facade,null);
      } else {
        gl.renderBufferDirect(c,s instanceof Scene ? s : world,facade.geometry,facade.material,facade,null);
      }
      if (throwAtEnd) throw new Error("forced error");
    },
  };
  const profiler=new CityRenderAttribution(gl as unknown as WebGLRenderer,{ mainCamera:camera,world,warmupCamera,windowTarget },()=>time,every);
  return { gl,profiler,world,camera,warmupCamera, facade,fullscreen,windowTarget, recursive:()=>{recursiveDirect=true;},
    fail:()=>{throwAtEnd=true;}, setTarget:(rt:WebGLRenderTarget|null)=>{target=rt;} };
}

describe("opt-in WebGL render attribution",()=>{
  it("counts actual draws by pass and category once, and separates repeated geometry",()=>{
    const f=fixture();
    const finish=f.profiler.start("runtime")!;
    f.gl.render(f.world,f.camera);
    f.gl.render(f.fullscreen,f.camera);
    f.setTarget(f.windowTarget);
    f.gl.render(f.world,f.camera);
    f.setTarget(null);
    finish();
    const sample=f.profiler.report().runtime!;
    const byPass=Object.fromEntries(sample.passes.map(p=>[p.pass,p]));
    expect(byPass).toMatchObject({
      "main-camera": {callsPerSample:1,trianglesPerSample:12,cpuExclusiveMs:{meanMs:2},cpuInclusiveMs:{meanMs:4}},
      "shadow-map": {callsPerSample:1,trianglesPerSample:12,cpuExclusiveMs:{meanMs:1}},
      reflection: {callsPerSample:1,trianglesPerSample:12,cpuExclusiveMs:{meanMs:1}},
      transmission: {callsPerSample:1,trianglesPerSample:12,cpuExclusiveMs:null},
      "window-backdrop": {callsPerSample:1,trianglesPerSample:12},
      "post-processing": {callsPerSample:1,trianglesPerSample:12},
    });
    expect(sample.counts).toMatchObject({
      drawCallsPerSample:6, trianglesPerSample:72, uniqueGeometryIdsPerSample:1,
      uniqueMaterialIdsPerSample:1, repeatedGeometryPassTrianglesPerSample:60, repeatedObjectPassTrianglesPerSample:60,
    });
    expect(sample.categories.byTriangles[0].label).toBe("windows-balconies");
    expect(sample.materials.byDrawCalls[0].label).toBe("facade material");
    expect(sample.models.byTriangles[0].label).toBe("fixture-facade.glb");
    expect(sample.categories.byDirectSubmissionCpu[0]).toMatchObject({label:"windows-balconies",cpuDirectMsPerSample:5});
  });

  it("uses sampled windows, preserves startup through runtime reset, and restores methods even after a failed draw",()=>{
    const f=fixture(3);
    const render=f.gl.render;
    const direct=f.gl.renderBufferDirect, shadows=f.gl.shadowMap.render;
    let finish=f.profiler.start("startup")!;
    f.gl.render(f.world,f.warmupCamera);
    finish();
    expect(f.profiler.report().startup?.passes[0].pass).toBe("shader-warmup");
    finish=f.profiler.start("runtime")!;
    f.gl.render(f.world,f.camera);
    finish();
    expect(f.profiler.start("runtime")).toBeUndefined();
    expect(f.profiler.start("runtime")).toBeUndefined();
    finish=f.profiler.start("runtime")!;
    f.fail();
    expect(()=>f.gl.render(f.world,f.warmupCamera)).toThrow("forced error");
    finish();
    expect(f.gl.render).toBe(render);
    expect(f.gl.renderBufferDirect).toBe(direct);
    expect(f.gl.shadowMap.render).toBe(shadows);
    expect(f.gl.info.autoReset).toBe(true);
    expect(f.profiler.report().runtime?.samples).toBe(2);
    f.profiler.reset();
    expect(f.profiler.report().runtime).toBeNull();
    expect(f.profiler.report().startup?.samples).toBe(1);
  });

  it("does not double-count direct calls recursively triggered by one submission",()=>{
    const f=fixture();
    f.recursive();
    f.setTarget(f.windowTarget);
    const finish=f.profiler.start("runtime")!;
    f.gl.render(f.world,f.camera);
    finish();
    const report=f.profiler.report().runtime!;
    expect(report.counts).toMatchObject({drawCallsPerSample:2, trianglesPerSample:24});
    expect(report.objects.byDirectSubmissionCpu[0].cpuDirectMsPerSample).toBe(2);
  });

  it("identifies interior site independently from architectural category",()=>{
    const {facade}=fixture();
    const interior=new Scene();
    interior.name="residence-unit-floor-1";
    interior.add(facade);
    expect(classifyRenderObject(facade)).toMatchObject({category:"windows-balconies",group:"residence-facade-balcony",site:"song-xanh-interior"});
  });
});
