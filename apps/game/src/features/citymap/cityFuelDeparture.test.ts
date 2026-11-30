import { describe, expect, it } from "vitest";
import { generateCity } from "./cityGen";
import { buildCitySurface } from "./citySurface";
import { extendTrafficGraph } from "./cityTraffic";
import { SaigonRoadGraph } from "../testbus/openworld/traffic/roadGraph";
import { fuelVehicleOccupied, planFuelDeparture } from "./cityFuelDeparture";

describe("Departure from the station",()=>{
  it("hands both bays off to the real westbound traffic edge with matching heading and paved tire paths",()=>{
    const city=generateCity(undefined,{realWorld:true});
    const surface=buildCitySurface(city,{coreAttached:true});
    const graph=new SaigonRoadGraph();
    extendTrafficGraph(graph,city,{hasAsphalt:surface.onSurface,hasSidewalk:(x,z)=>surface.onSurface(x,z,"sidewalk")});
    const origin={x:141.45,z:-94.99};
    for(const [x,z,width] of [[1.43,1.04,.85],[-1.76,.18,.37]]) {
      const plan=planFuelDeparture(origin,x,z,graph.edges.values(),surface.onSurface,width);
      expect(plan).not.toBeNull();
      expect(plan!.merge.getTangent(1).x).toBeCloseTo(-1,5);
      expect(plan!.merge.v3.x+origin.x).toBeCloseTo(plan!.target.x,5);
      expect(plan!.merge.v3.z+origin.z).toBeCloseTo(plan!.target.z,5);
      expect(plan!.target.z).toBeLessThan(-76.6);
    }
  });
  it("stops before overlapping any player or car in a rotated swept footprint",()=>{
    expect(fuelVehicleOccupied(0,0,0,2.1,.85,{x:0,z:2.41},.4)).toBe(true);
    expect(fuelVehicleOccupied(0,0,Math.PI/2,2.1,.85,{x:0,z:2.41},.4)).toBe(false);
    expect(fuelVehicleOccupied(0,0,Math.PI/2,2.1,.85,{x:2.41,z:0},.4)).toBe(true);
  });
});
