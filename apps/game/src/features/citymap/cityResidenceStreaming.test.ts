import { describe, expect, it, vi } from "vitest";
import { createResidenceStreaming, distanceFromResidence } from "./cityResidenceStreaming";

const parcel = {x0:100,x1:200,z0:100,z1:200};
function setup() {
  const queue = new Set<() => void>();
  const build = vi.fn();
  const showDetail = vi.fn();
  const stream = createResidenceStreaming({
    parcel, build, showDetail,
    schedule(task) { queue.add(task); return () => { queue.delete(task); }; },
  });
  return {stream, build, showDetail, queue, flush: () => {
    for (const task of queue) { queue.delete(task); task(); }
  }};
}

describe("Sông Xanh distance tiers", () => {
  it("measures the edge and keeps distant world entry from constructing any residence interiors", () => {
    const {stream,build,queue} = setup();
    expect(distanceFromResidence(parcel,150,50)).toBe(50);
    stream.prepare(-60,-40);
    expect(stream.update(-60,-40)).toBe(false);
    expect(queue.size).toBe(0);
    expect(build).not.toHaveBeenCalled();
  });
  it("prefetches in the approach band, keeps the detailed tier stable, and reuses mounted assets after returning", () => {
    const {stream,build,showDetail,queue,flush} = setup();
    expect(stream.update(2,150)).toBe(false);
    expect(queue.size).toBe(1);
    stream.update(4,150);
    expect(queue.size).toBe(1);
    flush();
    expect(build).toHaveBeenCalledTimes(1);
    expect(showDetail).not.toHaveBeenCalled();
    expect(stream.update(35,150)).toBe(true);
    expect(stream.update(2,150)).toBe(true);
    expect(stream.update(-16,150)).toBe(false);
    expect(stream.update(2,150)).toBe(false);
    expect(stream.update(35,150)).toBe(true);
    expect(showDetail.mock.calls).toEqual([[true],[false],[true]]);
    expect(build).toHaveBeenCalledTimes(1);
  });
  it("cancels an abandoned approach and materializes synchronously for a saved or debug pose", () => {
    const {stream,build,showDetail,queue,flush} = setup();
    stream.update(2,150);
    stream.update(150,-40);
    expect(queue.size).toBe(0);
    flush();
    expect(build).not.toHaveBeenCalled();
    stream.update(2,150);
    stream.prepare(110,140);
    expect(queue.size).toBe(0);
    expect(stream.built).toBe(true);
    expect(stream.detailed).toBe(true);
    expect(build).toHaveBeenCalledTimes(1);
    expect(showDetail.mock.calls).toEqual([[true]]);
  });
  it("cancels work when the map is disposed", () => {
    const {stream,build,queue,flush} = setup();
    stream.update(2,150);
    stream.dispose();
    expect(queue.size).toBe(0);
    stream.prepare(110,140);
    expect(stream.update(110,140)).toBe(false);
    flush();
    expect(build).not.toHaveBeenCalled();
  });
});

describe("Sông Xanh progressive staging", () => {
  function staged() {
    const queue = new Set<() => void>();
    let count=0;
    const buildStep = vi.fn(()=>++count>=3);
    const build = vi.fn(()=>{ while (!buildStep()) {} });
    const showDetail = vi.fn();
    const stream = createResidenceStreaming({parcel,build,buildStep,showDetail,schedule(task) {
      queue.add(task);
      return () => {queue.delete(task);};
    }});
    function frame() {
      for(const task of [...queue]) {queue.delete(task);task();}
    }
    return {queue,build,buildStep,showDetail,stream,frame};
  }

  it("runs one stage per scheduled slot and keeps the exterior proxy until real detail is committed", () => {
    const {stream,frame,build,buildStep,showDetail}=staged();
    expect(stream.update(10,150)).toBe(false);
    expect(stream.pending).toBe(true);
    frame();
    expect(buildStep).toHaveBeenCalledTimes(1);
    expect(stream.update(35,150)).toBe(false);
    frame();
    expect(buildStep).toHaveBeenCalledTimes(2);
    expect(showDetail).not.toHaveBeenCalled();
    frame();
    expect(stream.pending).toBe(false);
    expect(stream.update(35,150)).toBe(true);
    expect(build).not.toHaveBeenCalled();
    expect(showDetail).toHaveBeenCalledOnce();
  });

  it("yields one covered Continue slice at a time and publishes detail only after colliders", async () => {
    const {stream, frame, buildStep, build, showDetail, queue} = staged();
    const ready = stream.prepareCovered(150,150);
    expect(stream.prepareCovered(150,150)).toBe(ready);
    expect(buildStep).not.toHaveBeenCalled();
    expect(stream.update(150,150)).toBe(false); // Covered frame updates cannot drain the generator.
    for (let i=1; i<=2; i++) {
      frame();
      expect(buildStep).toHaveBeenCalledTimes(i);
      expect(queue.size).toBe(1);
      expect(showDetail).not.toHaveBeenCalled();
    }
    frame();
    expect(await ready).toBe(true);
    expect(stream.detailed).toBe(true);
    expect(build).not.toHaveBeenCalled();
    expect(showDetail).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("aborts covered work and doesn't build any far-away residences to restore a save", async () => {
    const {stream, frame, buildStep, queue} = staged();
    expect(await stream.prepareCovered(-90,-90)).toBe(true);
    expect(queue.size).toBe(0);
    const abort = new AbortController();
    const ready = stream.prepareCovered(150,150,abort.signal);
    frame();
    abort.abort();
    expect(await ready).toBe(false);
    expect(queue.size).toBe(0);
    frame();
    expect(buildStep).toHaveBeenCalledOnce();
    expect(stream.detailed).toBe(false);
  });

  it("starts a fast approach before the ordinary radius, then pauses again outside its cap", () => {
    const {stream,frame,build,buildStep,showDetail}=staged();
    expect(stream.update(-48,150,.1)).toBe(false); // 148m from the west edge.
    expect(stream.pending).toBe(false);
    expect(stream.update(-46,150,.1)).toBe(false); // 20m/s inbound, but no detail yet.
    expect(stream.pending).toBe(true);
    frame();
    expect(buildStep).toHaveBeenCalledOnce();
    expect(build).not.toHaveBeenCalled();
    expect(showDetail).not.toHaveBeenCalled();
    stream.update(-60,150,.1);
    expect(stream.pending).toBe(false);
    frame();
    expect(buildStep).toHaveBeenCalledOnce();
  });

  it("does not treat a map teleport or a stale time step as an approaching vehicle", () => {
    const {stream,build}=staged();
    stream.update(-220,150,.1);
    stream.update(-45,150,.1);
    expect(stream.pending).toBe(false);
    stream.update(-43,150,.8);
    expect(stream.pending).toBe(false);
    stream.update(-15,150,.1);
    expect(stream.pending).toBe(true); // Ordinary radius still starts normal progressive work.
    expect(build).not.toHaveBeenCalled();
  });

  it("pauses an abandoned approach and completes the same pending work before validating a saved spawn", () => {
    const {stream,frame,build,buildStep,showDetail,queue}=staged();
    stream.update(10,150);
    frame();
    stream.update(-200,150);
    expect(stream.pending).toBe(false);
    expect(queue.size).toBe(0);
    frame();
    expect(buildStep).toHaveBeenCalledTimes(1);
    stream.prepare(150,150);
    expect(build).toHaveBeenCalledOnce();
    expect(buildStep).toHaveBeenCalledTimes(3);
    expect(showDetail).toHaveBeenCalledWith(true);
  });
});
