import { describe, expect, it } from "vitest";
import { SaigonTrafficManager } from "../testbus/openworld/traffic";
import { sampleTurn } from "../testbus/openworld/traffic/roadGraph";
import { generateCity } from "./cityGen";
import { buildCitySurface } from "./citySurface";
import { extendTrafficGraph } from "./cityTraffic";
import { cityMotoTurnRanges, installCityMotoTurnGuard } from "./cityMotoTurnGuard";

describe("Lê Lợi × Tôn Đức Thắng scooter turns", () => {
  it("merges an outside scooter smoothly before it can hit the hotel corner, without shrinking straight lanes", () => {
    const city = generateCity(undefined,{realWorld:true});
    const surface = buildCitySurface(city,{coreAttached:true});
    const traffic = new SaigonTrafficManager();
    const graph = traffic.graph;
    const extension = extendTrafficGraph(graph,city,{
      near:{x:0,z:-60},
      hasAsphalt:surface.onSurface,
      hasSidewalk:(x,z)=>surface.onSurface(x,z,"sidewalk"),
    });
    traffic.registerCityIntersections(extension.intersectionIds);
    const junction = [...graph.intersections.values()].find(j =>
      Math.abs(j.center.x-400)<.01 && Math.abs(j.center.z+87.4207)<.01)!;
    expect(junction.name).toContain("Lê Lợi × Tôn Đức Thắng");
    expect(junction.turnIds).toHaveLength(6);
    const onPavement = (x:number,z:number,tx:number,tz:number,halfWidth=.44,halfLength=1.04) =>
      [-halfWidth,halfWidth].every(r=>[-halfLength,halfLength].every(f =>
        surface.onSurface(x+tx*f-tz*r,z+tz*f+tx*r)));
    const fixed = cityMotoTurnRanges(graph,surface.onSurface);
    let oldBrokenTurns = 0;
    for (const id of junction.turnIds) {
      const turn = graph.turns.get(id)!;
      const from = graph.edges.get(turn.fromEdgeId)!;
      const limits = fixed.get(id) ?? from.motoLatRange;
      if (fixed.has(id)) {
        const old = sampleTurn(turn,turn.length,from.motoLatRange[1]);
        const hotel = city.buildings.find(b=>b.id==="bd-1504")!;
        if ([-.44,.44].some(r=>[-1.04,1.04].some(f=>{
          const x=old.x+old.tx*f+old.rx*r, z=old.z+old.tz*f+old.rz*r;
          return x>hotel.x0 && x<hotel.x1 && z>hotel.z0 && z<hotel.z1;
        }))) oldBrokenTurns++;
        expect(limits[1]).toBeLessThan(from.motoLatRange[1]);
      }
      for (let i=0;i<=150;i++) {
        for (const lateral of [limits[0],0,limits[1]]) {
          const p=sampleTurn(turn,turn.length*i/150,lateral);
          expect(onPavement(p.x,p.z,p.tx,p.tz), `${turn.kind} ${id} ${lateral} ${i}`).toBe(true);
        }
      }
    }
    expect(oldBrokenTurns).toBe(2);
    expect(junction.turnIds.filter(id=>fixed.has(id))).toHaveLength(2);
    const moveId = junction.turnIds.find(id=>fixed.has(id) && graph.turns.get(id)!.kind==="right")!;
    const move = graph.turns.get(moveId)!;
    const approach = graph.edges.get(move.fromEdgeId)!;
    const original = traffic.step;
    const detach = installCityMotoTurnGuard(traffic,surface.onSurface);
    const v = traffic.spawnVehicle({id:"reported-wall-bike",edgeId:approach.id,s:approach.length-30,speed:8,
      category:"moto",latOffset:approach.motoLatRange[1],halfLength:1.02,halfWidth:.42});
    v.nextTurnId=moveId;
    v.laneChangeCooldown=8;
    const frame={dt:1/60,playerX:403.5528,playerY:.16,playerZ:-83.1312,playerYaw:0,wetness:.75};
    traffic.step(frame);
    expect(v.latOffset).toBeCloseTo(approach.motoLatRange[1],4);
    let seenTurn = false;
    let maxShift = 0;
    for (let i=0;i<1000 && v.edgeId!==move.toEdgeId;i++) {
      const prevLat = v.latOffset;
      traffic.step(frame);
      if (v.turnId===moveId) {
        seenTurn=true;
        expect(onPavement(v.x,v.z,Math.sin(v.yaw),Math.cos(v.yaw),v.halfWidth,v.halfLength)).toBe(true);
      }
      maxShift = Math.max(maxShift,Math.abs(v.latOffset-prevLat));
    }
    expect(seenTurn).toBe(true);
    expect(v.edgeId).toBe(move.toEdgeId);
    expect(maxShift).toBeLessThan(.18);
    expect(approach.motoLatRange[1]).toBeCloseTo(3.66);
    detach();
    expect(traffic.step).toBe(original);
  }, 20000);
});
