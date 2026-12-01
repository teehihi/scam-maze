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
