import * as T from "three";

export type StageCityAsset = (object: T.Object3D, publish: () => void, discard?: () => void) => void;

interface Warmup {
  texture(texture: T.Texture): void;
  geometry(geometry: T.BufferGeometry): void;
  programs(object: T.Object3D): void;
}
interface IdleScheduler {
  schedule(run: () => void): () => void;
}

const browserIdle: IdleScheduler = {
  schedule(run) {
    let cancel = () => {};
    const frame = window.requestAnimationFrame(() => {
      if (typeof window.requestIdleCallback === "function") {
        const id = window.requestIdleCallback(run, { timeout: 900 });
        cancel = () => window.cancelIdleCallback(id);
      } else {
        const id = window.setTimeout(run, 0);
        cancel = () => window.clearTimeout(id);
      }
    });
    cancel = () => window.cancelAnimationFrame(frame);
    return () => cancel();
  },
};

export function createCityAssetReveal(warm: Warmup, scheduler = browserIdle) {
  const textures = new WeakMap<T.Texture, number>();
  const geometries = new WeakSet<T.BufferGeometry>();
  type Job = { steps: (() => boolean)[]; next: number; publish: () => void; discard?: () => void };
  const jobs: Job[] = [];
  let pending: (() => void) | undefined;
  let disposed = false;

  function schedule() {
    if (disposed || pending || !jobs.length) return;
    pending = scheduler.schedule(() => {
      pending = undefined;
      if (disposed) return;
      const job = jobs.shift()!;
      const preparing = job.next < job.steps.length;
      try {
        if (preparing) {
          // Cache hits are free; skip them without consuming another frame.
          while (job.next < job.steps.length && !job.steps[job.next++]()) { /* cached */ }
          // Let overlapping loads take turns instead of monopolizing the queue.
          jobs.push(job);
        } else job.publish();
      } catch (error) {
        console.warn("[saigon] asset warmup failed", error);
        if (preparing) {
          // Warming is best-effort; the first visible render is still a safe fallback.
          job.next = job.steps.length;
          jobs.push(job);
        }
      } finally {
        schedule();
      }
    });
  }

  const stage: StageCityAsset = (object, publish, discard) => {
    if (disposed) { discard?.(); return; }
    const maps = new Set<T.Texture>();
    const meshes = new Set<T.BufferGeometry>();
    const materials = new Set<T.Material>();
    object.traverse(node => {
      const mesh = node as T.Mesh;
      if (!mesh.isMesh) return;
      meshes.add(mesh.geometry);
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        if (materials.has(material)) continue;
        materials.add(material);
        for (const value of Object.values(material)) {
          if (value instanceof T.Texture && value.image) maps.add(value);
        }
      }
    });
    const steps = [
      ...Array.from(maps, texture => () => {
        if (textures.get(texture) === texture.version) return false;
        warm.texture(texture);
        textures.set(texture, texture.version);
        return true;
      }),
      ...Array.from(meshes, geometry => () => {
        if (geometries.has(geometry)) return false;
        warm.geometry(geometry);
        geometries.add(geometry);
        return true;
      }),
      () => { warm.programs(object); return true; },
    ];
    jobs.push({ steps, next: 0, publish, discard });
    schedule();
  };

  return { stage, dispose() {
    disposed = true;
    pending?.();
    pending = undefined;
    for (const job of jobs.splice(0)) job.discard?.();
  }};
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
