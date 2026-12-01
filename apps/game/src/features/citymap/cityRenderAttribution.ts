import type { BufferGeometry, Camera, Material, Object3D, WebGLRenderer, WebGLRenderTarget } from "three";

const SAMPLE_EVERY = 30;
const MAX_TIMING_SAMPLES = 360;
const RANK_LIMIT = 20;
const ENTITY_LIMIT = 16_384;

type Pass = "main-camera" | "shadow-map" | "reflection" | "window-backdrop" |
  "external-backdrop" | "transmission" | "shader-warmup" | "geometry-warmup" | "post-processing" | "auxiliary";
type WindowKind = "startup" | "runtime" | "background";
type Class = { site: string; category: string; group: string; asset?: string };
type Stat = { label: string; calls: number; triangles: number; cpuDirectMs: number };
type PassStat = Stat & { cpuMs: number[]; inclusiveMs: number[]; measuredSamples: number };
type GeometryUse = Stat & { passes: Map<Pass, number> };
type Sample = {
  passes: Map<Pass, { calls: number; triangles: number; cpu: number; inclusive: number; measured: boolean }>;
  objects: Map<number, GeometryUse>;
  geometries: Map<number, GeometryUse>;
  materials: Set<number>;
  classes: WeakMap<Object3D, Class>;
};
type Scope = { pass: Pass; target: WebGLRenderTarget | null; started: number; childrenMs: number };
type Targets = { mainCamera: Camera; world: Object3D; warmupCamera?: Camera;
  windowTarget?: WebGLRenderTarget; backdropTarget?: WebGLRenderTarget };
const EMPTY_CLASS = { site: "unclassified", category: "unclassified", group: "unclassified" };
const RANK_OVERFLOW = "other submitted items (ranking capacity reached)";
const byCost = (a: Stat, b: Stat) => b.triangles - a.triangles || b.calls - a.calls || a.label.localeCompare(b.label);
const byCalls = (a: Stat, b: Stat) => b.calls - a.calls || byCost(a, b);
const byCpu = (a: Stat, b: Stat) => b.cpuDirectMs - a.cpuDirectMs || byCost(a,b);

function tally<K>(map: Map<K, Stat>, key: K, label: string, calls: number, triangles: number, cpuDirectMs: number) {
  let stat = map.get(key);
  if (!stat) { stat = {label,calls:0,triangles:0,cpuDirectMs:0}; map.set(key,stat); }
  stat.calls += calls; stat.triangles += triangles; stat.cpuDirectMs += cpuDirectMs;
}
function tallyBounded(map: Map<string, Stat>, key: string, label: string, calls: number, triangles: number, cpuDirectMs: number) {
  const overflow = !map.has(key) && map.size >= ENTITY_LIMIT;
  tally(map, overflow ? RANK_OVERFLOW : key, overflow ? RANK_OVERFLOW : label, calls, triangles, cpuDirectMs);
}
function use(map: Map<number, GeometryUse>, key: number, label: string, pass: Pass, calls: number, triangles: number) {
  let entry = map.get(key);
  if (!entry) {
    entry = { label,calls:0,triangles:0,cpuDirectMs:0,passes:new Map() };
    map.set(key, entry);
  }
  entry.calls += calls;
  entry.triangles += triangles;
  entry.passes.set(pass,(entry.passes.get(pass) ?? 0)+triangles);
}
function duplicatePassTriangles(map: ReadonlyMap<number, GeometryUse>) {
  let total = 0;
  for (const entry of map.values()) {
    if (entry.passes.size < 2) continue;
    let largest = 0;
    for (const triangles of entry.passes.values()) largest = Math.max(largest,triangles);
    total += entry.triangles-largest;
  }
  return total;
}
function timeSummary(samples: readonly number[]) {
  if (!samples.length) return null;
  const ordered = [...samples].sort((a,b)=>a-b);
  const n=ordered.length;
  return { count:n, meanMs:ordered.reduce((sum,ms)=>sum+ms,0)/n,
    p95Ms:ordered[Math.ceil(n*.95)-1], maxMs:ordered[n-1] };
}
function rank(map: ReadonlyMap<unknown, Stat>, samples: number) {
  const items=[...map.values()];
  const out = (order: (a:Stat,b:Stat)=>number) => items.sort(order).slice(0,RANK_LIMIT).map(s=>({
    ...s, callsPerSample:s.calls/samples, trianglesPerSample:s.triangles/samples,
    cpuDirectMsPerSample:s.cpuDirectMs/samples,
  }));
  return { byTriangles:out(byCost), byDrawCalls:out(byCalls), byDirectSubmissionCpu:out(byCpu), tracked:items.length };
}

class AttributionWindow {
  samples = 0;
  calls = 0;
  triangles = 0;
  peakCalls = 0;
  peakTriangles = 0;
  uniqueObjects = 0;
  uniqueGeometries = 0;
  uniqueMaterials = 0;
  programCount: number | null = null;
  repeatedObjectPassTriangles = 0;
  repeatedGeometryPassTriangles = 0;
  readonly passes = new Map<Pass, PassStat>();
  readonly categories = new Map<string, Stat>();
  readonly sites = new Map<string, Stat>();
  readonly groups = new Map<string, Stat>();
  readonly materials = new Map<string, Stat>();
  readonly objects = new Map<string, Stat>();
  readonly geometries = new Map<string, Stat>();
  readonly models = new Map<string, Stat>();
  readonly passCategories = new Map<string, Stat>();
  readonly transparency = new Map<string, Stat>();

  finish(sample: Sample, programs: number | null) {
    this.samples++;
    this.uniqueObjects+=sample.objects.size;
    this.uniqueGeometries+=sample.geometries.size;
    this.uniqueMaterials+=sample.materials.size;
    this.programCount=programs;
    this.repeatedObjectPassTriangles+=duplicatePassTriangles(sample.objects);
    this.repeatedGeometryPassTriangles+=duplicatePassTriangles(sample.geometries);
    let draws=0, triangles=0;
    for (const [key,value] of sample.passes) {
      let pass=this.passes.get(key);
      if (!pass) {
        pass={label:key,calls:0,triangles:0,cpuDirectMs:0,cpuMs:[],inclusiveMs:[],measuredSamples:0};
        this.passes.set(key,pass);
      }
      pass.calls+=value.calls; draws+=value.calls;
      pass.triangles+=value.triangles; triangles+=value.triangles;
      if (value.measured) {
        const slot=pass.measuredSamples++ % MAX_TIMING_SAMPLES;
        pass.cpuMs[slot]=value.cpu; pass.inclusiveMs[slot]=value.inclusive;
      }
    }
    this.calls+=draws; this.triangles+=triangles;
    this.peakCalls=Math.max(this.peakCalls,draws);
    this.peakTriangles=Math.max(this.peakTriangles,triangles);
  }

  report() {
    if (!this.samples) return null;
    const divisor=this.samples;
    const passes=[...this.passes.values()].sort(byCost).map(p=>({
      pass:p.label,callsPerSample:p.calls/divisor,trianglesPerSample:p.triangles/divisor,
      cpuExclusiveMs:timeSummary(p.cpuMs),cpuInclusiveMs:timeSummary(p.inclusiveMs),
      cpuTimedSamples:p.measuredSamples,
    }));
    return {
      samples:divisor,
      counts: {
        drawCallsPerSample:this.calls/divisor, trianglesPerSample:this.triangles/divisor,
        peakDrawCalls:this.peakCalls, peakTriangles:this.peakTriangles,
        uniqueObjectIdsPerSample:this.uniqueObjects/divisor, uniqueGeometryIdsPerSample:this.uniqueGeometries/divisor,
        uniqueMaterialIdsPerSample:this.uniqueMaterials/divisor, rendererProgramCountLastSample:this.programCount,
        repeatedObjectPassTrianglesPerSample:this.repeatedObjectPassTriangles/divisor,
        repeatedGeometryPassTrianglesPerSample:this.repeatedGeometryPassTriangles/divisor,
      },
      passes,
      passesRankedByExclusiveCpu:passes.filter(p=>p.cpuExclusiveMs)
        .sort((a,b)=>(b.cpuExclusiveMs?.meanMs ?? 0)-(a.cpuExclusiveMs?.meanMs ?? 0))
        .map(p=>p.pass),
      categories:rank(this.categories,divisor),
      sites:rank(this.sites,divisor),
      groups:rank(this.groups,divisor),
      objects:rank(this.objects,divisor),
      materials:rank(this.materials,divisor),
      geometries:rank(this.geometries,divisor),
      models:rank(this.models,divisor),
      passCategories:rank(this.passCategories,divisor),
      transparency:rank(this.transparency,divisor),
    };
  }
}

function categoryFor(name: string) {
  if (/geometry-warmup|warmup/.test(name)) return "warmup";
  if (/sky|atmospher|cloud|rain|thunder|lightning|weather|fog/.test(name) && !/skyline/.test(name)) return "atmosphere";
  if (/pedestrian|story-npc|busstationcast|security-guard|sales-staff|lobby-people|real-npc|city-walker/.test(name)) return "npcs";
  if (/wildlife|dog|pigeon|cat-|rat-|bird|butterfl/.test(name)) return "wildlife";
  if (/vehicle|display-cars|motorbike|scooter|bus-06|taxi|traffic-car|vinfast-display/.test(name)) return "vehicles";
  if (/tree|hedge|plant|bamboo|foliage|lawn|flower|vegetation|grass/.test(name)) return "vegetation";
  if (/window|glazing|balcon|loggia|glass-pane|facade-glass/.test(name)) return "windows-balconies";
  if (/asphalt|roadway|sidewalk|paving|curb|kerb|road-surface|driveway|crosswalk|city-ground|concrete-ramp/.test(name)) return "roads-sidewalks";
  if (/furniture|bench|billboard|streetlight|street-lamp|path-lamp|lantern|streetscape/.test(name)) return "street-furniture";
  if (/pool-water|river-water|residence-pool-.*water|wet-road-reflection/.test(name)) return "water-reflective-surfaces";
  if (/residence-(?:floor|elevator|unit|suite|store|b1|glory-lobby)|room-6|interior/.test(name)) return "interior-furniture";
  if (/residence-(?:facade|tower|skyline-proxy)|authored-residential|lythaitostreethub|boarding-house/.test(name)) return "residential-buildings";
  if (/procedural-city|facade|architecture|skyline/.test(name)) return "architecture";
  return undefined;
}

export function classifyRenderObject(object: Object3D, hint?: WeakMap<Object3D, Class>): Class {
  let category: string | undefined, site: string | undefined, group: string | undefined, asset: string | undefined;
  let nearestName: string | undefined;
  for (let node:Object3D|null=object;node;node=node.parent) {
    const label=node.name;
    if (!asset) {
      const model = node.userData.renderAsset ?? node.userData.asset ?? node.userData.model;
      if (typeof model === "string" && model) asset = model;
    }
    const explicit=hint?.get(node);
    if (explicit) {
      category ??= explicit.category;
      site ??= explicit.site;
      group ??= explicit.group;
    }
    if (!label) continue;
    nearestName ??= label;
    const name=label.toLowerCase();
    const hit=categoryFor(name);
    if (hit && !category) { category=hit; group ??=label; }
    if (/song.xanh|^residence-/.test(name)) {
      const indoors = /residence-(?:unit|suite|elevator|glory-lobby|b1|floor|store)|interior/i;
      if ((!site || site === "song-xanh") && (indoors.test(name) || indoors.test(nearestName))) site = "song-xanh-interior";
      else site ??= "song-xanh";
    } else if (/showroom|vinfast/.test(name)) site ??= "vinfast-showroom";
    else if (/petrolimex|pechonimex/.test(name)) site ??= "pechonimex";
    else if (/binh-tay|chợ lớn|cho-lon/.test(name)) site ??= "binh-tay";
    else if (/authored-residential|lythaitostreethub/.test(name)) site ??= "residential-streets";
    else if (/procedural-city/.test(name)) site ??= "procedural-city";
  }
  return {site:site??EMPTY_CLASS.site,category:category??EMPTY_CLASS.category,group:group??nearestName??EMPTY_CLASS.group,asset};
}

/**
 * Capture actual Three.js WebGL draw deltas, not scene graph estimates. These
 * wrappers exist only for sampled diagnostic callbacks and restore all original
 * state before returning. Do not benchmark frame pacing with this capture on.
 */
export class CityRenderAttribution {
  private startup = new AttributionWindow();
  private runtime = new AttributionWindow();
  private background = new AttributionWindow();
  private readonly tags = new WeakMap<Object3D, Class>();
  private callbacks=0;
  private backgroundCallbacks=0;
  private active?: () => void;

  private readonly renderer: WebGLRenderer;
  private readonly targets: Targets;
  private readonly now: () => number;
  private readonly every: number;

  constructor(renderer: WebGLRenderer, targets: Targets, now=()=>performance.now(), every=SAMPLE_EVERY) {
    this.renderer=renderer; this.targets=targets; this.now=now; this.every=every;
  }

  tag(object: Object3D, site: string, category: string, group: string) { this.tags.set(object,{site,category,group}); }

  start(kind: WindowKind, forcedPass?: Pass) {
    if (this.active) return undefined;
    if (kind === "runtime" && this.callbacks++ % this.every !== 0) return undefined;
    if (kind === "background" && this.backgroundCallbacks++ % this.every !== 0) return undefined;
    const r=this.renderer, info=r.info, shadow=r.shadowMap;
    const autoReset=info.autoReset, render=r.render, direct=r.renderBufferDirect, shadowRender=shadow.render;
    info.autoReset=false;
    const bucket=this[kind], now=this.now;
    const scopes:Scope[]=[];
    const sample:Sample={passes:new Map(),objects:new Map(),geometries:new Map(),materials:new Set(),classes:new WeakMap()};
    const passSample=(pass: Pass) => {
      let entry=sample.passes.get(pass);
      if (!entry) { entry={calls:0,triangles:0,cpu:0,inclusive:0,measured:false}; sample.passes.set(pass,entry); }
      return entry;
    };
    const open=(pass: Pass, target: WebGLRenderTarget | null) => {
      const scope={pass,target,started:now(),childrenMs:0};
      scopes.push(scope);
      return scope;
    };
    const close=(scope: Scope) => {
      scopes.pop();
      const inclusive=now()-scope.started, stat=passSample(scope.pass);
      stat.measured=true; stat.inclusive+=inclusive; stat.cpu+=Math.max(0,inclusive-scope.childrenMs);
      if (scopes.length) scopes[scopes.length-1].childrenMs+=inclusive;
    };
    const passFor=(scene:Object3D,camera:Camera,target:WebGLRenderTarget|null):Pass=>{
      if (!scopes.length && forcedPass) return forcedPass;
      if (scene.name.includes("reflection") || camera.name.includes("reflection")) return "reflection";
      if (camera === this.targets.warmupCamera) return "shader-warmup";
      if (scene === this.targets.world && camera === this.targets.mainCamera) {
        if (target && target === this.targets.windowTarget) return "window-backdrop";
        if (target && target === this.targets.backdropTarget) return "external-backdrop";
        return "main-camera";
      }
      // Three's FullScreenQuad renders a bare Mesh, not the scene graph.
      if (!(scene as Object3D & { isScene?: boolean }).isScene && !scopes.length) return "post-processing";
      if (scopes.length && scene === this.targets.world && target) return "reflection";
      return "auxiliary";
    };
    r.render=(scene,camera)=>{
      const target=r.getRenderTarget();
      const scope=open(passFor(scene,camera,target),target);
      try { return render.call(r,scene,camera); } finally { close(scope); }
    };
    shadow.render=(lights,scene,camera)=>{
      if (!shadow.enabled || (!shadow.autoUpdate && !shadow.needsUpdate) || !lights.length) {
        return shadowRender.call(shadow,lights,scene,camera);
      }
      const scope=open("shadow-map",r.getRenderTarget());
      try { return shadowRender.call(shadow,lights,scene,camera); } finally { close(scope); }
    };
    // Subtract any renderBufferDirect calls triggered recursively during shader
    // setup (e.g. allocating/convolving an environment map).
    let nestedCalls=0,nestedTriangles=0,nestedMs=0;
    r.renderBufferDirect=(camera,scene,geometry,material,object,group)=>{
      const parentCalls=nestedCalls,parentTriangles=nestedTriangles,parentMs=nestedMs;
      nestedCalls=nestedTriangles=nestedMs=0;
      const started=now();
      const draws=info.render.calls, tris=info.render.triangles;
      const scope=scopes[scopes.length-1], target=r.getRenderTarget();
      const pass:Pass=scope?.pass==="shadow-map" ? "shadow-map"
        : scope && target !== scope.target ? "transmission" : scope?.pass ?? forcedPass ?? "auxiliary";
      try { return direct.call(r,camera,scene,geometry,material,object,group); }
      finally {
        const cpuDirectMs=Math.max(0,now()-started-nestedMs);
        const deltaCalls=Math.max(0,info.render.calls-draws-nestedCalls);
        const deltaTriangles=Math.max(0,info.render.triangles-tris-nestedTriangles);
        nestedCalls+=parentCalls+deltaCalls; nestedTriangles+=parentTriangles+deltaTriangles;
        if (deltaCalls > 0) {
          const row=passSample(pass);
          row.calls+=deltaCalls; row.triangles+=deltaTriangles;
          this.recordDraw(bucket,sample,pass,object,geometry,material,deltaCalls,deltaTriangles,cpuDirectMs);
        }
        // The parent must not pay for the nested submission or our bookkeeping for it.
        nestedMs=parentMs+now()-started;
      }
    };
    const finish=() => {
      if (this.active !== finish) return;
      this.active=undefined;
      r.render=render; r.renderBufferDirect=direct; shadow.render=shadowRender; info.autoReset=autoReset;
      bucket.finish(sample,info.programs?.length ?? null);
    };
    this.active=finish;
    return finish;
  }

  private recordDraw(bucket:AttributionWindow,sample:Sample,pass:Pass,object:Object3D,geometry:BufferGeometry,
    material:Material,calls:number,triangles:number,cpuDirectMs:number) {
    let cls=sample.classes.get(object);
    if (!cls) { cls=classifyRenderObject(object,this.tags); sample.classes.set(object,cls); }
    const housekeeping = pass==="post-processing" || pass.endsWith("warmup");
    const category=housekeeping ? pass : cls.category;
    tally(bucket.categories,category,category,calls,triangles,cpuDirectMs);
    tally(bucket.sites,cls.site,cls.site,calls,triangles,cpuDirectMs);
    tally(bucket.passCategories,pass+"/"+category,pass+"/"+category,calls,triangles,cpuDirectMs);
    tallyBounded(bucket.groups,cls.site+"/"+cls.group,cls.site+"/"+cls.group,calls,triangles,cpuDirectMs);
    const mapped=material as Material & { map?:{ name:string } | null };
    const materialLabel=material.name || (mapped.map?.name ? mapped.map.name+" #"+material.id : material.type+" #"+material.id);
    const geometryLabel=(geometry.name || geometry.type)+" #"+geometry.id;
    const objectLabel=(object.name || cls.group)+" #"+object.id;
    tallyBounded(bucket.objects,String(object.id),objectLabel,calls,triangles,cpuDirectMs);
    tallyBounded(bucket.geometries,String(geometry.id),geometryLabel,calls,triangles,cpuDirectMs);
    tallyBounded(bucket.materials,String(material.id),materialLabel,calls,triangles,cpuDirectMs);
    if (cls.asset) tallyBounded(bucket.models,cls.asset,cls.asset,calls,triangles,cpuDirectMs);
    const transparent=material as Material & {transmission?:number};
    const key=pass==="shadow-map" ? "shadow-material" : transparent.transmission ? "transmissive"
      : material.transparent ? "blended" : material.alphaTest > 0 ? "alpha-tested" : "opaque";
    tally(bucket.transparency,key,key,calls,triangles,cpuDirectMs);
    use(sample.objects,object.id,objectLabel,pass,calls,triangles);
    use(sample.geometries,geometry.id,geometryLabel,pass,calls,triangles);
    sample.materials.add(material.id);
  }
  reset() { this.dispose(); this.runtime=new AttributionWindow(); this.background=new AttributionWindow(); this.callbacks=this.backgroundCallbacks=0; }
  dispose() { this.active?.(); }
  report() {
    return { sampleEveryFrames:this.every, runtime:this.runtime.report(), startup:this.startup.report(),
      background:this.background.report(),
      gpuScope:"Use gpu.mainRender for asynchronous composite timings; exclusive per-pass GPU time is not measured." };
  }
}
