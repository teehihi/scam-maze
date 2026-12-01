import { afterEach, describe, expect, it, vi } from "vitest";
import { browserFrameWork } from "./frameWorkQueue";

function clock(){
  let id=0;
  const coalesced=new Map<number,FrameRequestCallback>();
  const idle=new Map<number,IdleRequestCallback>();
  vi.stubGlobal("requestAnimationFrame",(cb:FrameRequestCallback)=>{coalesced.set(++id,cb);return id;});
  vi.stubGlobal("cancelAnimationFrame",(k:number)=>coalesced.delete(k));
  vi.stubGlobal("requestIdleCallback",(cb:IdleRequestCallback)=>{idle.set(++id,cb);return id;});
  vi.stubGlobal("cancelIdleCallback",(k:number)=>idle.delete(k));
  vi.useFakeTimers({toFake:["setTimeout","clearTimeout"]});
  return { frame(stamp:number){
    const listeners=[...coalesced.values()];
    coalesced.clear();
    listeners.forEach(cb=>cb(stamp));
    const waits=[...idle.values()];
    idle.clear();
    waits.forEach(cb=>cb({didTimeout:false,timeRemaining:()=>9}));
    vi.runOnlyPendingTimers();
  }, coalesced };
}
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});

describe("shared frame preparation gate",()=>{
  it("launches only one costly turn per visual frame across queues and does not starve ambient",()=>{
    const {frame,coalesced}=clock();
    const order:string[]=[];
    browserFrameWork.enqueue("ambient",()=>order.push("ambient"));
    browserFrameWork.enqueue("hydrate",()=>order.push("hydrate"));
    for(let i=0;i<5;i++)browserFrameWork.enqueue("upload",()=>order.push("upload"),true);
    expect(coalesced.size).toBe(1);
    for(let f=1;f<=7;f++){
      frame(f*16);
      expect(order).toHaveLength(f);
    }
    expect(order).toEqual(["upload","upload","upload","ambient","upload","upload","hydrate"]);
    expect(browserFrameWork.stats().uploads).toBe(0);
  });
  it("backs off over a slow frame with a bound and invalidates cancelled browser callbacks",()=>{
    const {frame,coalesced}=clock();
    const calls=vi.fn();
    browserFrameWork.enqueue("ambient",calls);
    const cancel=browserFrameWork.enqueue("ambient",calls);
    frame(16);frame(70);frame(120);
    expect(calls).toHaveBeenCalledOnce();
    frame(170);
    expect(calls).toHaveBeenCalledTimes(2);
    cancel();
    const remove=browserFrameWork.enqueue("upload",calls,true);
    const queued=[...coalesced.values()][0];
    remove();
    queued(184);
    frame(184);
    expect(calls).toHaveBeenCalledTimes(2);
  });
});
