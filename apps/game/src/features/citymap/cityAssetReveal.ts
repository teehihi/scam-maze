import * as T from "three";
import { browserFrameWork } from "../../game/world/streaming/frameWorkQueue";

export type StageCityAsset = (object: T.Object3D, publish: () => void, discard?: () => void, near?: () => boolean) => void;

interface Warmup {
  texture(texture: T.Texture): void;
  geometry(geometry: T.BufferGeometry): void;
  programs(object: T.Object3D): void | Promise<void>;
  contextLost?(): boolean;
}
interface IdleScheduler {
  schedule(run: () => void, near?: boolean): () => void;
}
type Step = { kind: "texture"; resource: T.Texture } | { kind: "geometry"; resource: T.BufferGeometry };
type Job = {
  state: "collect" | "upload" | "compile" | "compiling" | "ready";
  object: T.Object3D;
  cursor: ObjectCursor[];
  maps: Set<T.Texture>;
  buffers: Set<T.BufferGeometry>;
  materials: Set<T.Material>;
  steps: Step[];
  next: number;
  publish: () => void;
  discard?: () => void;
  near?: () => boolean;
};
type ObjectCursor = {object: T.Object3D; child: number};

/** Bounded resource discovery; even a large GLB cannot consume a whole staging call. */
function collect(job: Job) {
  const stack = job.cursor;
  const include = (value: unknown) => {
    if (value instanceof T.Texture && value.image && !job.maps.has(value)) {
      job.maps.add(value);
      job.steps.push({kind:"texture", resource:value});
    }
  };
  for (let i = 0; stack.length && i < 192; i++) {
    const cursor = stack[stack.length - 1];
    if (cursor.child === -1) {
      const node = cursor.object as T.Mesh;
      if (node.isMesh) {
        job.buffers.add(node.geometry);
        for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
          if (job.materials.has(material)) continue;
          job.materials.add(material);
          for (const value of Object.values(material)) include(value);
          const uniforms = (material as T.ShaderMaterial).uniforms;
          if (uniforms) for (const uniform of Object.values(uniforms)) include(uniform?.value);
        }
      }
      cursor.child=0;
    } else if (cursor.child < cursor.object.children.length) {
      stack.push({object:cursor.object.children[cursor.child++],child:-1});
    } else stack.pop();
  }
  if (stack.length) return false;
  for (const resource of job.buffers) job.steps.push({kind:"geometry",resource});
  job.maps.clear(); job.materials.clear(); job.buffers.clear();
  job.state = "upload";
  return true;
}

const browserIdle: IdleScheduler = {
  schedule: (run, near) => browserFrameWork.enqueue("upload", run, near),
};

export function createCityAssetReveal(warm: Warmup, scheduler = browserIdle) {
  let textures = new WeakMap<T.Texture, number>();
  let geometries = new WeakSet<T.BufferGeometry>();
  const queue: Job[] = [];
  const jobs = new Set<Job>();
  let compiling: Job | undefined;
  let pending: (() => void) | undefined;
  let disposed = false, waitingForContext = false;
  let nearbyTurns = 0, generation = 0;
  let pendingIsNear = false;
  const durations = { textureMs: 0, geometryMs: 0, programSubmitMs: 0, maxStepMs: 0 };

  function waitForContext() {
    if (warm.contextLost?.()) {
      waitingForContext = true;
      return true;
    }
    if (waitingForContext) {
      waitingForContext = false;
      textures = new WeakMap();
      geometries = new WeakSet();
      for (const job of jobs) if (job.state !== "collect") {
        job.next = 0;
        if (job.state !== "compiling") job.state = "upload";
      }
    }
    return false;
  }

  function prepare(job: Job) {
    if (job.state === "collect" && !collect(job)) { queue.push(job); return; }
    for (let cached = 0; job.next < job.steps.length && cached < 32; cached++) {
      const step=job.steps[job.next++];
      const start=performance.now();
      if (step.kind === "texture" && textures.get(step.resource) !== step.resource.version) {
        warm.texture(step.resource); textures.set(step.resource,step.resource.version);
        const ms=performance.now()-start; durations.textureMs+=ms; durations.maxStepMs=Math.max(durations.maxStepMs,ms);
        queue.push(job);
        return;
      }
      if (step.kind === "geometry" && !geometries.has(step.resource)) {
        warm.geometry(step.resource); geometries.add(step.resource);
        const ms=performance.now()-start; durations.geometryMs+=ms; durations.maxStepMs=Math.max(durations.maxStepMs,ms);
        queue.push(job);
        return;
      }
    }
    if (job.next < job.steps.length) { queue.push(job); return; }
    job.state="compile";
    if (compiling) { queue.push(job); return; }
    const start=performance.now();
    const completion=warm.programs(job.object);
    const ms=performance.now()-start; durations.programSubmitMs+=ms; durations.maxStepMs=Math.max(durations.maxStepMs,ms);
    if (!completion) {
      job.state="ready"; queue.push(job); return;
    }
    job.state="compiling"; compiling=job;
    void completion.catch(error=>console.warn("[saigon] async asset warmup failed",error)).then(()=>{
      if (disposed || !jobs.has(job)) return;
      compiling=undefined;
      job.state=job.next<job.steps.length ? "upload" : "ready";
      queue.push(job);
      schedule();
    });
  }

  function schedule() {
    if (disposed || waitForContext()) return;
    const eligible=(j:Job)=>!(compiling && j.state==="compile");
    if (!queue.some(eligible)) return;
    const near = queue.some(job => eligible(job) && job.near?.());
    if (pending) {
      if (!near || pendingIsNear) return;
      pending();
    }
    pendingIsNear = near;
    const turn = ++generation;
    pending = scheduler.schedule(() => {
      if (disposed || turn !== generation) return;
      pending = undefined;
      if (waitForContext()) return;
      const nearIndex = nearbyTurns < 3 ? queue.findIndex(job => eligible(job) && job.near?.()) : -1;
      const regularIndex = nearIndex < 0 ? queue.findIndex(job => eligible(job) && !job.near?.()) : -1;
      const index = nearIndex >= 0 ? nearIndex : regularIndex >= 0 ? regularIndex : queue.findIndex(eligible);
      if (index < 0) return;
      const [job] = queue.splice(index, 1);
      nearbyTurns = job.near?.() ? nearbyTurns + 1 : 0;
      try {
        if (job.state==="ready") {
          jobs.delete(job);
          job.publish();
        } else prepare(job);
      } catch (error) {
        console.warn("[saigon] asset warmup failed", error);
        if (job.state!=="ready") {
          // Upload failure alone is not fatal; the renderer can initialize on first draw.
          job.state="ready";
          queue.push(job);
        }
      } finally { schedule(); }
    }, near);
  }

  const stage: StageCityAsset = (object, publish, discard, near) => {
    if (disposed) { discard?.(); return; }
    const job:Job={object,publish,discard,near,state:"collect",cursor:[{object,child:-1}],maps:new Set(),
      buffers:new Set(),materials:new Set(),steps:[],next:0};
    jobs.add(job);
    queue.push(job);
    schedule();
  };

  return {
    stage, refreshPriority: schedule,
    gpuStats:()=>({...durations,pending:jobs.size,compiling:compiling!==undefined}),
    dispose() {
      disposed = true;
      pending?.(); pending = undefined;
      compiling=undefined; queue.length=0;
      const stopped=[...jobs]; jobs.clear();
      for (const job of stopped) job.discard?.();
    },
  };
}

/** Upload shared geometry/indices without drawing the city or mutating live scene visibility. */
export function createCityGeometryWarmup(renderer: T.WebGLRenderer) {
  const target = new T.WebGLRenderTarget(8, 8, { depthBuffer: false });
  const scene = new T.Scene();
  const camera = new T.Camera();
  const material = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false });
  const mesh = new T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>(undefined, material);
  const empty = mesh.geometry;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return {
    upload(geometry: T.BufferGeometry) {
      if (renderer.getContext().isContextLost()) return;
      const previous = renderer.getRenderTarget();
      const cubeFace = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
      const needsShadow = renderer.shadowMap.needsUpdate, autoClear = renderer.autoClear;
      const start = geometry.drawRange.start, count = geometry.drawRange.count;
      mesh.geometry = geometry;
      try {
        // Three uploads full buffers, but the scratch draw need only submit one triangle.
        geometry.setDrawRange(0, 3);
        renderer.autoClear = false;
        renderer.shadowMap.needsUpdate = false;
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
      } finally {
        geometry.setDrawRange(start, count);
        mesh.geometry = empty;
        renderer.autoClear = autoClear;
        renderer.shadowMap.needsUpdate = needsShadow;
        renderer.setRenderTarget(previous, cubeFace, mip);
      }
    },
    dispose() { empty.dispose(); material.dispose(); target.dispose(); },
  };
}
