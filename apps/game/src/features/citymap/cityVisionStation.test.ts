import { describe, expect, it } from "vitest";
import { generateCity } from "./cityGen";
import { buildCitySurface } from "./citySurface";
import { extendTrafficGraph } from "./cityTraffic";
import { planFuelDeparture } from "./cityFuelDeparture";
import { PECHONIMEX_FUEL_BAYS } from "./cityPechonimexFuel";
import { SaigonRoadGraph } from "../testbus/openworld/traffic/roadGraph";
import { visionArrival } from "./cityVisionStation";

describe("Vision's drive-in fuel visit",()=>{
  it("starts on the real station-side westbound lane and reaches its bay facing the exit",()=>{
    const city=generateCity(undefined,{realWorld:true});
    const surface=buildCitySurface(city,{coreAttached:true});
    const graph=new SaigonRoadGraph();
    extendTrafficGraph(graph,city,{hasAsphalt:surface.onSurface,hasSidewalk:(x,z)=>surface.onSurface(x,z,"sidewalk")});
    const bay=PECHONIMEX_FUEL_BAYS.scooter, origin={x:141.45,z:-94.99};
    const safeExit=planFuelDeparture(origin,bay.x,bay.z,graph.edges.values(),surface.onSurface,bay.width/2)!;
    const route=visionArrival(bay,safeExit.target.z-origin.z,3.2);
    const start=route.getPointAt(0), finish=route.getPointAt(1);
    expect(surface.onSurface(origin.x+start.x,origin.z+start.z,"asphalt")).toBe(true);
    expect(route.getTangentAt(0).x).toBeCloseTo(-1,5);
    expect(route.getTangentAt(1).z).toBeCloseTo(1,5);
    expect(finish.x).toBeCloseTo(bay.x,5);
    expect(finish.z).toBeCloseTo(bay.z,5);
    const inside=route.getSpacedPoints(100).filter(p=>p.z<7.2);
    expect(Math.min(...inside.map(p=>p.x))-.38).toBeGreaterThan(-2.68); // pump island curb
    expect(Math.min(...inside.map(p=>p.z))-.82).toBeGreaterThan(-4.5); // keeps clear of shop
  });
});
