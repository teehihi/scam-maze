import { describe, expect, it } from "vitest";
import { analyzeRoadNetwork, connectRoadNetwork } from "./cityRoadNetwork";
import { generateCity } from "./cityGen";

const street = (id: string, klass: "street" | "alley", points: Array<[number, number]>) => ({
  id,
  name: id,
  klass,
  widthM: klass === "alley" ? 3.2 : 7.2,
  points,
});

describe("city road network", () => {
  it("detects disconnected routes and connected intersections", () => {
    const disconnected = [
      street("west", "street", [[-20, 0], [0, 0]]),
      street("east", "street", [[40, -20], [40, 20]]),
    ];
    expect(analyzeRoadNetwork(disconnected).componentCount).toBe(2);

    const crossing = [
      street("west-east", "street", [[-20, 0], [20, 0]]),
      street("north-south", "street", [[0, -20], [0, 20]]),
    ];
    expect(analyzeRoadNetwork(crossing).componentCount).toBe(1);
  });

  it("extends an open street end into a safe perpendicular intersection", () => {
    const routes = [
      street("approach", "street", [[-20, 0], [0, 0]]),
      street("crossing", "street", [[40, -20], [40, 20]]),
    ];
    const extended = connectRoadNetwork(routes, [], { maxConnections: 1 });
    expect(extended).toHaveLength(1);
    expect(routes[0].points[1]).toEqual([40, 0]);
    expect(analyzeRoadNetwork(routes).componentCount).toBe(1);
  });

  it("does not route a connection through water or protected buildings", () => {
    const routes = [
      street("approach", "street", [[-20, 0], [0, 0]]),
      street("crossing", "street", [[40, -20], [40, 20]]),
    ];
    const extended = connectRoadNetwork(routes, [{ x0: 10, x1: 20, z0: -4, z1: 4 }], { maxConnections: 1 });
    expect(extended).toHaveLength(0);
    expect(routes[0].points[1]).toEqual([0, 0]);
  });

  it("repairs the generated playable city's road graph before lots are placed", () => {
    const city = generateCity(undefined, { realWorld: true });
    const graph = analyzeRoadNetwork(city.streets);
    expect(graph.componentCount).toBe(1);
  });
});
