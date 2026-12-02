import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { CityAmbientBehavior, CITY_LOCAL_SOCIAL_SITES } from "./cityAmbientBehavior";
import { addCityPedestrianPopulation } from "./cityPedestrians";
import { generateCity, type CityRect } from "./cityGen";
import { extendTrafficGraph } from "./cityTraffic";
import { SaigonTrafficManager } from "../testbus/openworld/traffic";

const inRect = (rect: CityRect, x: number, z: number) => x >= rect.x0 && x <= rect.x1 && z >= rect.z0 && z <= rect.z1;

function fixture() {
  const traffic = new SaigonTrafficManager();
  const brain = traffic.pedestrians;
  const a = brain.registerSidewalkWalker({ id: "a", x: 2.3, z: -8, baseSpeed: 0, canCross: false, activity: "talking" });
  const b = brain.registerSidewalkWalker({ id: "b", x: 2.3, z: -9.36, baseSpeed: 0, canCross: false, activity: "talking" });
  const mission = brain.registerSidewalkWalker({ id: "mission", x: 2.3, z: 10, baseSpeed: 0, canCross: false });
  const vendor = brain.registerSidewalkWalker({ id: "vendor", x: 4.3, z: -4, baseSpeed: 0, canCross: false, activity: "vendor" });
  const partners = new Map([["a", "b"], ["b", "a"]]);
  const actualRoof = CITY_LOCAL_SOCIAL_SITES[0].roof;
  const imaginaryAcrossRoad = { x0: -10, x1: -6, z0: -10, z1: -7 };
  const colliders = [
    { x0: 3.18, x1: 3.72, z0: -0.47, z1: 1.01 },
    { x0: 3.18, x1: 3.72, z0: 1.26, z1: 2.74 },
    { x0: 1.84, x1: 1.99, z0: -2.46, z1: -2.31 },
  ];
  const sidewalk = { x0: 0.5, x1: 5.8, z0: -11, z1: 11 };
  const options = { onSidewalk: (x: number, z: number) => inRect(sidewalk, x, z) || x <= -5,
    solidRects: colliders, coverRects: [actualRoof, imaginaryAcrossRoad] };
  const system = new CityAmbientBehavior([a, b, vendor], partners, options);
  const run = (seconds: number, rain: number, each?: () => void) => {
    for (let i = 0; i < seconds * 30; i += 1) {
      system.update(1 / 30, 0, -4, rain);
      brain.update(1 / 30, 20, 40, []);
      each?.();
    }
  };
  return { brain, a, b, mission, vendor, system, run, options, actualRoof };
}

describe("Saigon ambient conversations and rain shelter", () => {
  it("uses paired facing in a dry conversation without moving either person", () => {
    const { a, b, mission, system, run } = fixture();
    run(1, 0);
    expect(system.getMood(a.id)).toBe("chat");
    expect(system.getMood(b.id)).toBe("chat");
    expect(a.z).toBe(-8);
    expect(b.z).toBe(-9.36);
    expect(Math.cos(a.yaw)).toBeLessThan(-0.98);
    expect(Math.cos(b.yaw)).toBeGreaterThan(0.98);
    expect(mission.sidewalkIntent).toBeUndefined();
  });

  it("ends the conversation, runs to distinct physical cover, holds through drizzle, then returns", () => {
    const { a, b, system, vendor, mission, run, options, actualRoof } = fixture();
    run(1, 0);
    run(0.5, 0.36);
    expect(system.getMood("a")).toBe("rushing");
    expect(system.getMood("b")).toBe("rushing");
    expect(a.speed).toBeGreaterThan(1.2);
    expect(a.sidewalkIntent?.target).not.toBe(b.sidewalkIntent?.target);
    run(12, 0.36, () => {
      for (const agent of [a, b]) {
        expect(agent.x).toBeGreaterThan(0.5);
        expect(options.solidRects.some((o) => inRect(o, agent.x, agent.z))).toBe(false);
      }
    });
    for (const agent of [a, b]) {
      expect(system.getMood(agent.id)).toBe("under-cover");
      expect(inRect(actualRoof, agent.x, agent.z)).toBe(true);
      expect(agent.speed).toBe(0);
    }
    expect(vendor.sidewalkIntent).toBeUndefined();
    expect(mission.sidewalkIntent).toBeUndefined();
    run(1, 0);
    expect(system.getMood("a")).toBe("under-cover");
    run(18, 0);
    expect(a.z).toBeCloseTo(-8, 0);
    expect(b.z).toBeCloseTo(-9.36, 0);
    expect(system.getMood("a")).not.toBe("returning");
    expect(system.getMood("b")).not.toBe("returning");
  });

  it("cannot run through a blocked pavement or cross an unsignalized road looking for a roof", () => {
    const { brain, a, b, options } = fixture();
    const system = new CityAmbientBehavior([a, b], new Map(), {
      ...options, solidRects: [...options.solidRects, { x0: 0, x1: 6, z0: -6, z1: -5.7 }],
    });
    for (let i = 0; i < 200; i += 1) {
      system.update(0.05, 0, -6, 1);
      brain.update(0.05, 20, 40, []);
    }
    expect(system.getMood("a")).toBe("normal");
    expect(system.getMood("b")).toBe("normal");
    expect(a.sidewalkIntent).toBeUndefined();
    expect(b.sidewalkIntent).toBeUndefined();
  });

  it("does not interrupt an existing zebra crossing already in progress", () => {
    const { system, a, run } = fixture();
    a.phase = "crossing";
    // Planner does not issue new goals to non-sidewalk phases.
    for (let i = 0; i < 10; i += 1) system.update(0.05, 0, -6, 1);
    expect(a.sidewalkIntent).toBeUndefined();
    a.phase = "sidewalk";
    run(1, 1);
    expect(system.getMood(a.id)).toBe("rushing");
  });

  it("mounts local pairs under the existing crowd count and reads live weather through the population", () => {
    const traffic = new SaigonTrafficManager();
    const city = generateCity(undefined, { realWorld: true });
    const extension = extendTrafficGraph(traffic.graph, city, { near: { x: 0, z: -60 } });
    const scene = new THREE.Group();
    const site = CITY_LOCAL_SOCIAL_SITES[0];
    const pop = addCityPedestrianPopulation(traffic, city, extension, scene, {
      software: true, maxWalkers: 0, maxGathering: 2, maxRealNpcVisuals: 0,
      ambient: {
        localSites: [site], solidRects: [], coverRects: [site.roof],
        onSidewalk: (x, z) => inRect(site.sidewalk, x, z),
      },
    });
    expect(pop.count).toBe(2);
    expect(pop.plan.spawns[0].partnerId).toBe(pop.plan.spawns[1].id);
    expect(pop.plan.spawns[1].partnerId).toBe(pop.plan.spawns[0].id);
    for (let i = 0; i < 90; i += 1) {
      pop.update(0.05, 0, -5, i < 15 ? 0 : 1);
      traffic.pedestrians.update(0.05, 0, -11, []);
      if (i === 14) expect(pop.behaviorCounts().chatting).toBe(2);
    }
    expect(pop.behaviorCounts().sheltered + pop.behaviorCounts().rushing).toBe(2);
    pop.dispose();
    expect(traffic.pedestrians.agents.length).toBe(0);
  });
});
