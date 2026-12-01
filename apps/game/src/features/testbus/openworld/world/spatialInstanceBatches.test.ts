import { describe, expect, it } from "vitest";
import { spatialInstanceBatches } from "./spatialInstanceBatches";

describe("spatial instance batches", () => {
  it("preserves every instance by reference, including negative and boundary coordinates", () => {
    const west = {x:-.2,z:0,shore:"west"}, east = {x:0,z:0,shore:"east"};
    const far = {x:18,z:0,shore:"far"}, near = {x:17.9,z:0,shore:"near"};
    const offStreet = {x:0,z:-.1,shore:"south"};
    expect(spatialInstanceBatches([west,east,far,near,offStreet],18)).toEqual([[west],[east,near],[far],[offStreet]]);
    expect(spatialInstanceBatches([east,near],18)[0][0]).toBe(east);
  });

  it("falls back to unpartitioned input on a bad cell size or non-finite position", () => {
    const bad = [{x:0,z:0},{x:Infinity,z:5}];
    expect(spatialInstanceBatches(bad,18)).toEqual([bad]);
    expect(spatialInstanceBatches(bad,0)[0]).toBe(bad);
  });
});
