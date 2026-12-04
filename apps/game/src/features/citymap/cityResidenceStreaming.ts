import * as THREE from "three";
import type { CityRect } from "./cityGen";
import { RESIDENCE_TOWERS } from "./cityResidencePlan";

// Measuring from the parcel edge, rather than its centre, keeps every street-facing
// entrance comfortably inside the detailed range. A hysteresis band avoids oscillation.
export const RESIDENCE_PREFETCH = 116;
/** Optional approach budget applies only to progressive builds, never saved-pose validation. */
export const RESIDENCE_MAX_APPROACH_LEAD = 42;
const RESIDENCE_LOOKAHEAD_SEC = 2.5;
const RESIDENCE_MAX_PLAUSIBLE_SPEED = 34;
export const RESIDENCE_DETAIL = 78;
export const RESIDENCE_SLEEP = 105;

export function distanceFromResidence(parcel: CityRect, x: number, z: number) {
  return Math.hypot(Math.max(parcel.x0 - x, 0, x - parcel.x1), Math.max(parcel.z0 - z, 0, z - parcel.z1));
}

interface StreamOptions {
  parcel: CityRect;
  schedule: (task: () => void, urgent?: boolean) => () => void;
  build: () => void;
  /** Perform one unit of progressive build work. True only after collision and detail are committed. */
  buildStep?: () => boolean;
  showDetail: (detail: boolean) => void;
}

export function createResidenceStreaming({ parcel, schedule, build, buildStep, showDetail }: StreamOptions) {
  let built = false, detailed = false, stopped = false;
  let distance = Infinity;
  let prefetchThrough = RESIDENCE_PREFETCH;
  let cancel: (() => void) | undefined;
  let covered: { promise: Promise<boolean>; finish: (ready: boolean) => void } | undefined;
  function materialize() { build(); built = true; }
  function queue() {
    cancel = schedule(() => {
      cancel = undefined;
      if (stopped || built || distance > prefetchThrough) return;
      if (buildStep) {
        built = buildStep();
        if (!built) queue();
      } else materialize();
    });
  }
  function setDetail(next: boolean) {
    if (next === detailed) return;
    detailed = next;
    showDetail(next);
  }
  const requiredDistance = (x: number, z: number) => distanceFromResidence(parcel,x,z);
  return {
    /** Continue is covered, but layout slices still yield to paint and input. */
    prepareCovered(x: number, z: number, signal?: AbortSignal): Promise<boolean> {
      if (stopped || signal?.aborted) return Promise.resolve(false);
      if (requiredDistance(x,z) > RESIDENCE_DETAIL) return Promise.resolve(true);
      if (built) { setDetail(true); return Promise.resolve(true); }
      if (covered) return covered.promise;
      cancel?.();
      cancel = undefined;
      let resolve!: (ready: boolean) => void;
      let reject!: (reason: unknown) => void;
      const promise = new Promise<boolean>((ok, fail) => { resolve = ok; reject = fail; });
      const cleanup = () => {
        cancel?.();
        cancel = undefined;
        covered = undefined;
        signal?.removeEventListener("abort", abort);
      };
      const finish = (ready: boolean) => { cleanup(); resolve(ready); };
      const abort = () => finish(false);
      function step() {
        cancel = undefined;
        if (stopped || signal?.aborted) { finish(false); return; }
        try {
          if (buildStep) built = buildStep();
          else materialize();
          if (built) { setDetail(true); finish(true); }
          else cancel = schedule(step,true);
        } catch (error) { cleanup(); reject(error); }
      }
      covered = { promise, finish };
      signal?.addEventListener("abort",abort,{once:true});
      cancel = schedule(step,true);
      return promise;
    },
    prepare(x: number, z: number) {
      // Direct street/roof/garage checkpoints must have collision before pose validation.
      if (!stopped && requiredDistance(x,z) <= RESIDENCE_DETAIL) {
        covered?.finish(false);
        cancel?.(); cancel = undefined;
        if (!built) materialize();
        setDetail(true);
      }
    },
    update(x: number, z: number, frameSeconds?: number) {
      if (stopped || !Number.isFinite(x) || !Number.isFinite(z)) return false;
      const before = distance;
      distance = requiredDistance(x,z);
      if (covered) return detailed;
      const approachingM = before - distance;
      const speed = frameSeconds && frameSeconds > 0 && frameSeconds <= .25 ? approachingM / frameSeconds : 0;
      // Large jumps (loading, checkpoint, debug teleport) must not count as high forward speed.
      const lead = buildStep && speed > 0 && speed <= RESIDENCE_MAX_PLAUSIBLE_SPEED
        ? Math.min(RESIDENCE_MAX_APPROACH_LEAD, speed * RESIDENCE_LOOKAHEAD_SEC)
        : 0;
      const approachThrough = RESIDENCE_PREFETCH + lead;
      if (!built && distance <= (buildStep ? 0 : RESIDENCE_DETAIL)) {
        cancel?.(); cancel = undefined;
        materialize();
      }
      if (!built && !cancel && distance <= approachThrough) {
        // Keep a short approach already queued if the player lets go of the stick;
        // leaving the chosen band cancels its remaining slices.
        prefetchThrough = approachThrough;
        queue();
      } else if (cancel && distance > prefetchThrough) {
        cancel(); cancel = undefined;
      }
      setDetail(built && distance <= (detailed ? RESIDENCE_SLEEP : RESIDENCE_DETAIL));
      return detailed;
    },
    get pending() { return !stopped && !built && cancel !== undefined; },
    get built() { return built; },
    get detailed() { return detailed; },
    dispose() {
      stopped = true;
      covered?.finish(false);
      cancel?.(); cancel = undefined;
    },
  };
}

// Four textured façades remain visible on each tower from across town. No GPU shadows,
// glass sorting, garden, elevator cabin, or apartment furniture in this distance tier.
export function mountResidenceSkyline(parent: THREE.Object3D) {
  const root = new THREE.Group();
  root.name = "residence-skyline-proxy";
  parent.add(root);
  const scheme = Array.from({length:2}, (_, tower) => {
    const canvas = document.createElement("canvas");
    canvas.width = 256; canvas.height = 512;
    const c = canvas.getContext("2d")!;
    const nightCanvas = document.createElement("canvas");
    nightCanvas.width=canvas.width; nightCanvas.height=canvas.height;
    const n = nightCanvas.getContext("2d")!;
    n.fillStyle="#000"; n.fillRect(0,0,256,512);
    c.fillStyle = "#ccc7bb"; c.fillRect(0,0,256,512);
    c.fillStyle = "#b2aa9d"; c.fillRect(24,5,208,507);
    for (let floor=0; floor<23; floor++) {
      const y = 19 + floor*20;
      for (const x of [29,77,136,184]) {
        const day = (floor * 7 + x * 3 + tower * 67) % 18;
        c.fillStyle = `rgb(${88+day},${111+day},${123+day})`;
        c.fillRect(x,y,38,14);
        c.fillStyle="#414d56"; c.fillRect(x+24,y,2,14);
        c.fillStyle="#b8b4aa"; c.fillRect(x-2,y+13,43,3);
        const occupied=(Math.imul(floor+x+6*tower,374761393)>>>27)%7;
        if(occupied<2){
          n.fillStyle=occupied===0?"#bf8651":"#809aaa";
          n.fillRect(x+(occupied===0?2:18),y+2,15,10);
        }
      }
    }
    c.fillStyle="#8a8177"; c.fillRect(0,479,256,33);
    c.fillStyle="#656b6d"; c.fillRect(35,486,186,26);
    const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
    const emissiveMap = new THREE.CanvasTexture(nightCanvas);
    emissiveMap.colorSpace=THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({map,roughness:.82,emissive:"#fff",emissiveMap,emissiveIntensity:0});
  });
  const top=new THREE.MeshStandardMaterial({color:"#bab4a7",roughness:.91});
  const box = new THREE.BoxGeometry(32, 76.46, 35);
  for (const [index,tower] of RESIDENCE_TOWERS.entries()) {
    const material=scheme[index % scheme.length];
    const shell=new THREE.Mesh(box,[material,material,top,top,material,material]);
    shell.position.set(tower.x,38.23,tower.z);
    root.add(shell);
  }
  return {root, setNight(night: number) {
    const brightness=2.8*THREE.MathUtils.smoothstep(night,.24,.82);
    for(const material of scheme)material.emissiveIntensity=brightness;
  }};
}
