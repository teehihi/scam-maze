import { describe, expect, it } from "vitest";
import { CITY_PET_DIMENSIONS, cityFlyingAnimalScale, cityPetScale } from "./cityWildlifeScale";
import { wearsCitySunglasses } from "./cityNpcSunglasses";

describe("Saigon visual proportions", () => {
  it("uses each GLB's calibrated beak-to-tail length or open wingspan", () => {
    expect(cityFlyingAnimalScale("dove")! * 19.93574).toBeCloseTo(0.23, 4);
    expect(cityFlyingAnimalScale("butterfly")! * 138.17775).toBeCloseTo(0.07, 4);
    expect(cityFlyingAnimalScale("ulysses-butterfly")! * 2.34296).toBeCloseTo(0.107, 4);
    expect(cityFlyingAnimalScale("sparrow")).toBeUndefined();
    expect(cityFlyingAnimalScale("constructor")).toBeUndefined();
  });

  it("calibrates pets at the withers and keeps the cat in the requested body range", () => {
    const cat = cityPetScale("cat", .245);
    expect(cat * CITY_PET_DIMENSIONS.cat.withersUnits).toBeCloseTo(.245, 4);
    expect(cat * CITY_PET_DIMENSIONS.cat.bodyUnits).toBeGreaterThanOrEqual(.33);
    expect(cat * CITY_PET_DIMENSIONS.cat.bodyUnits).toBeLessThanOrEqual(.45);
    expect(cat * CITY_PET_DIMENSIONS.cat.tailUnits).toBeGreaterThanOrEqual(.25);
    expect(cat * CITY_PET_DIMENSIONS.cat.tailUnits).toBeLessThanOrEqual(.30);
    expect(cityPetScale("stray-dog",.67) * CITY_PET_DIMENSIONS["stray-dog"].withersUnits).toBeCloseTo(.67,4);
    expect(cityPetScale("labrador",.63) * CITY_PET_DIMENSIONS.labrador.withersUnits).toBeCloseTo(.63,4);
  });

  it("only adds the accessory to the verified Alan rig", () => {
    expect(wearsCitySunglasses("npc-alan.optimized")).toBe(true);
    expect(wearsCitySunglasses("npc-sofia.optimized")).toBe(false);
    expect(wearsCitySunglasses("npc-linmei.optimized")).toBe(false);
    expect(wearsCitySunglasses("manvn.optimized")).toBe(false);
  });
});
