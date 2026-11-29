import { describe, expect, it } from "vitest";
import { cityFlyingAnimalScale } from "./cityWildlifeScale";
import { wearsCitySunglasses } from "./cityNpcSunglasses";

describe("Saigon visual proportions", () => {
  it("uses each GLB's calibrated beak-to-tail length or open wingspan", () => {
    expect(cityFlyingAnimalScale("dove")! * 19.93574).toBeCloseTo(0.23, 4);
    expect(cityFlyingAnimalScale("butterfly")! * 138.17775).toBeCloseTo(0.07, 4);
    expect(cityFlyingAnimalScale("ulysses-butterfly")! * 2.34296).toBeCloseTo(0.107, 4);
    expect(cityFlyingAnimalScale("sparrow")).toBeUndefined();
    expect(cityFlyingAnimalScale("constructor")).toBeUndefined();
  });

  it("only fits the two affected human rigs", () => {
    expect(wearsCitySunglasses("npc-alan.optimized")).toBe(true);
    expect(wearsCitySunglasses("npc-sofia.optimized")).toBe(true);
    expect(wearsCitySunglasses("npc-linmei.optimized")).toBe(false);
    expect(wearsCitySunglasses("manvn.optimized")).toBe(false);
  });
});
