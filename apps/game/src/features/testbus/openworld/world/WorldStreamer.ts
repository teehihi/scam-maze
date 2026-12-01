import { tr } from "../strings";
import * as T from "three";
import { ROOM_ANCHOR, STAIR } from "./boardingHouse";
import { ROOM } from "../room/apartment";
import { browserFrameWork } from "../../../../game/world/streaming/frameWorkQueue";

export interface StreamChunk {
  id: string;
  name: string;
  district: string;
  cx: number;
  cz: number;
  near: T.Object3D;
  lod?: T.Object3D;
  nearDist: number;
  lodDist: number;
  alwaysVisible?: boolean;
  state?: "near" | "lod" | "culled";
  hydrate?: (signal: AbortSignal) => Promise<void>;
  hydrated?: boolean;
  hydrating?: boolean;
}

export interface StreamingStats {
  zone: string;
  district: string;
  activeNear: number;
  activeLod: number;
  culled: number;
  totalChunks: number;
  landmarksReady: number;
}

interface StreamScheduling {
  now(): number;
  launch(run: () => void, near: boolean): () => void;
  maxHydrations?: number;
}
const defaultScheduling:StreamScheduling={
  now:()=>performance.now(),
  launch:(run,near)=>browserFrameWork.enqueue("hydrate",run,near),
};

export type HydrationMeasurement = (queuedAt: number, startedAt: number, finishedAt: number,
  outcome: "ok" | "failed" | "aborted") => void;

interface HydrationCandidate { chunk:StreamChunk; score:number; near:boolean }
const MAX_PREDICTION_M=40;
const within=(distance2:number,radius:number)=>radius>0&&distance2<=radius*radius;

export class WorldStreamer {
  private chunks: StreamChunk[] = [];
  private hysteresis = 10;
  public landmarksReady = 0;
  private readonly active = new Map<StreamChunk,AbortController>();
  private readonly failures = new WeakMap<StreamChunk,{ n:number; until:number }>();
  private candidates: HydrationCandidate[] = [];
  private cancelLaunch: (()=>void) | undefined;
  private launchNear=false;
  private launchGeneration=0;
  private disposed=false;
  private motion: { x:number; z:number; at:number; vx:number; vz:number } | undefined;
  private readonly maxHydrations:number;
  private readonly scheduling:StreamScheduling;
  private measureHydration?: HydrationMeasurement;
  private candidateSince?: WeakMap<StreamChunk,number>;

  constructor(scheduling:StreamScheduling=defaultScheduling) {
    this.scheduling=scheduling;
    this.maxHydrations=Math.max(1,Math.min(4,scheduling.maxHydrations??2));
  }

  profileHydration(record: HydrationMeasurement) {
    this.measureHydration=record;
    this.candidateSince=new WeakMap();
  }

  hydrationStats() {
    return { queued:this.candidates.length, inFlight:this.active.size, limit:this.maxHydrations };
  }

  dispose() {
    if(this.disposed)return;
    this.disposed=true;
    this.launchGeneration++;
    this.cancelLaunch?.();
    this.cancelLaunch=undefined;
    this.candidates=[];
    for(const [chunk,controller] of this.active){controller.abort();chunk.hydrating=false;}
    this.active.clear();
    this.chunks=[];
  }

  private scheduleHydration() {
    if(this.disposed || this.active.size>=this.maxHydrations || !this.candidates.length) return;
    const near=this.candidates[0].near;
    if(this.cancelLaunch){
      if(!near||this.launchNear)return;
      this.cancelLaunch();
    }
    this.launchNear=near;
    const generation=++this.launchGeneration;
    this.cancelLaunch=this.scheduling.launch(()=>{
      if(this.disposed||generation!==this.launchGeneration)return;
      this.cancelLaunch=undefined;
      // Pick using the latest camera position, not the frame that first enqueued the callback.
      const item=this.candidates.shift();
      if(!item||this.active.size>=this.maxHydrations)return;
      const {chunk}=item;
      const controller=new AbortController();
      const observe=this.measureHydration;
      const startedAt=observe ? this.scheduling.now() : 0;
      const queuedAt=this.candidateSince?.get(chunk) ?? startedAt;
      this.candidateSince?.delete(chunk);
      let outcome: "ok" | "failed"="ok";
      chunk.hydrating=true;
      this.active.set(chunk,controller);
      let result:Promise<void>;
      try {result=Promise.resolve(chunk.hydrate!(controller.signal));}
      catch(error){result=Promise.reject(error);}
      void result.then(()=>{
        if(!controller.signal.aborted){chunk.hydrated=true;this.failures.delete(chunk);}
      },(error:unknown)=>{
        outcome="failed";
        if(controller.signal.aborted)return;
        const n=(this.failures.get(chunk)?.n??0)+1;
        this.failures.set(chunk,{n,until:this.scheduling.now()+Math.min(30_000,1250*2**n)});
        console.warn(`[world] Chunk hydration failed: ${chunk.id}`,error);
      }).finally(()=>{
        observe?.(queuedAt,startedAt,this.scheduling.now(),controller.signal.aborted?"aborted":outcome);
        if(this.active.get(chunk)!==controller)return;
        this.active.delete(chunk);
        chunk.hydrating=false;
        this.scheduleHydration();
      });
      this.scheduleHydration();
    },near);
  }

  register(chunk: StreamChunk) {
    if(this.disposed)return;
    chunk.state = "culled";
    this.chunks.push(chunk);
  }

  getZone(x: number, y: number, z: number): { zone: string; district: string } {
    const rx0 = ROOM_ANCHOR.x + ROOM.x0;
    const rx1 = ROOM_ANCHOR.x + ROOM.x1;
    const rz0 = ROOM_ANCHOR.z + ROOM.z0;
    const rz1 = ROOM_ANCHOR.z + ROOM.z1;

    if (y >= 2.8 && x >= rx0 - 0.15 && x <= rx1 + 0.15 && z >= rz0 - 0.15 && z <= rz1 + 0.15) {
      return { zone: tr("zone.room"), district: tr("district.building") };
    }
    if (x >= STAIR.xBottom - 0.4 && x <= STAIR.xTop + 0.3 && z >= STAIR.z0 - 0.2 && z <= STAIR.z1 + 0.2 && y > 0.35 && y < 3.08) {
      return { zone: tr("zone.stairs"), district: tr("district.building") };
    }
    if (y >= 2.8 && x >= 13.0 && x <= 32.0 && z >= -19.5 && z <= -12.0) {
      return { zone: tr("zone.hallway"), district: tr("district.building") };
    }
    if (x >= 13.0 && x <= 32.0 && z >= -19.5 && z <= -6.4) {
      return { zone: tr("zone.courtyard"), district: tr("district.d10") };
    }
    if (x >= 4.8 && x < 13.2 && z >= -12.7 && z <= -9.8) {
      return { zone: tr("zone.alley"), district: tr("district.d10") };
    }
    if (Math.hypot(x - 94, z + 186) < 58) {
      return { zone: tr("zone.bitexco"), district: tr("district.d1") };
    }
    if (Math.hypot(x - 26, z + 356) < 76) {
      return { zone: tr("zone.landmark81"), district: tr("district.binhThanh") };
    }
    if (x > 12 && Math.abs(z + 76) < 22) {
      return { zone: tr("zone.hamNghi"), district: tr("district.d10ToD1") };
    }
    if (x > 12 && Math.abs(z + 147) < 22) {
      return { zone: tr("zone.dienBienPhu"), district: tr("district.d1ToBinhThanh") };
    }
    if (Math.abs(z) < 12 && x >= -14 && x <= 7) {
      return { zone: tr("zone.lyThaiToStop"), district: tr("district.d10") };
    }
    if (Math.abs(z + 128) < 18 && x >= -16 && x <= 8) {
      return { zone: tr("zone.choLonStop"), district: tr("district.d5") };
    }
    if (z < -190) {
      return { zone: tr("zone.riverside"), district: tr("district.binhThanh") };
    }
    return { zone: tr("zone.lyThaiTo"), district: tr("district.d10Hcmc") };
  }

  /**
   * Bỏ hẳn chế độ LOD: mọi ô luôn ở trạng thái `near`, mọi nhóm LOD bị ẩn.
   *
   * Dùng khi thế giới này được đặt **bên trong** một cảnh khác, nơi camera là camera bay của thành
   * phố (nhìn từ 100–300 m chứ không phải từ mặt đất 1,7 m). Ở khoảng cách đó bản LOD — vốn chỉ là
   * khối tối giản — hiện ra thành tháp đen giữa phố. Hình học đầy đủ của map thật chỉ 268 000 tam
   * giác nên bật hết vẫn rẻ hơn cái giá phải nhìn tháp đen.
   */
  forceNear(): void {
    for (const c of this.chunks) {
      c.alwaysVisible = true;
      c.state = "near";
      c.near.visible = true;
      if (c.lod) c.lod.visible = false;
    }
  }

  update(px: number, py: number, pz: number, software: boolean): StreamingStats {
    let activeNear = 0;
    let activeLod = 0;
    let culled = 0;
    const scale = software ? 0.68 : 1.0;

    const now=this.scheduling.now(), prevMotion=this.motion;
    let vx=0,vz=0;
    if(prevMotion){
      const elapsed=Math.max(.017,(now-prevMotion.at)*.001);
      const dx=px-prevMotion.x,dz=pz-prevMotion.z;
      // Reset prediction on debug teleport and skip a huge velocity after a tab switch.
      if(elapsed<.25&&dx*dx+dz*dz<400){
        const blend=Math.min(.55,elapsed*10);
        vx=prevMotion.vx+(dx/elapsed-prevMotion.vx)*blend;
        vz=prevMotion.vz+(dz/elapsed-prevMotion.vz)*blend;
      }
    }
    this.motion={x:px,z:pz,at:now,vx,vz};
    const speed=Math.hypot(vx,vz);
    const look=speed>0?Math.min(2.5,MAX_PREDICTION_M/speed):0;
    const tx=px+vx*look,tz=pz+vz*look;
    const candidates: HydrationCandidate[] = [];

    for (const c of this.chunks) {
      const dx=px-c.cx,dz=pz-c.cz,dist2=dx*dx+dz*dz;
      const nearThreshold = c.nearDist * scale;
      const lodThreshold = c.lodDist * (software ? 0.85 : 1.0);
      const prefetch = Math.max(nearThreshold, lodThreshold) + 80;
      let hydrateEligible=false;
      if(c.hydrate&&!c.hydrated&&!c.hydrating&&(this.failures.get(c)?.until??0)<=now){
        const dist=Math.sqrt(dist2);
        const predicted=Math.hypot(tx-c.cx,tz-c.cz);
        if(Math.min(dist,predicted)<prefetch){
          // Favour nearby real geometry, then upcoming chunks in the player's direction.
          const near=dist<=nearThreshold;
          const score=Math.min(dist,predicted+18);
          candidates.push({chunk:c,score,near});
          hydrateEligible=true;
          if(this.candidateSince&&!this.candidateSince.has(c))this.candidateSince.set(c,now);
        }
      }

      if(!hydrateEligible)this.candidateSince?.delete(c);

      const prev = c.state ?? "culled";
      let next: "near" | "lod" | "culled" = prev;
      if(c.alwaysVisible)next="near";
      else if (prev === "near") {
        if (!within(dist2,nearThreshold + this.hysteresis)) next = within(dist2,lodThreshold) ? "lod" : "culled";
      } else if (prev === "lod") {
        if (within(dist2,nearThreshold - this.hysteresis)) next = "near";
        else if (!within(dist2,lodThreshold + this.hysteresis)) next = "culled";
      } else {
        if (within(dist2,nearThreshold)) next = "near";
        else if (within(dist2,lodThreshold)) next = "lod";
      }
      c.state = next;
      const nearVisible=next==="near"||(next==="lod"&&!c.lod), lodVisible=next==="lod";
      if(c.near.visible!==nearVisible)c.near.visible=nearVisible;
      if(c.lod&&c.lod.visible!==lodVisible)c.lod.visible=lodVisible;
      if(next==="near")activeNear++;
      else if(next==="lod")activeLod++;
      else culled++;
    }
    candidates.sort((a,b)=>Number(b.near)-Number(a.near)||a.score-b.score);
    this.candidates=candidates;
    if(!candidates.length&&this.cancelLaunch){this.launchGeneration++;this.cancelLaunch();this.cancelLaunch=undefined;}
    else this.scheduleHydration();

    const { zone, district } = this.getZone(px, py, pz);
    return {
      zone,
      district,
      activeNear,
      activeLod,
      culled,
      totalChunks: this.chunks.length,
      landmarksReady: this.landmarksReady,
    };
  }
}
