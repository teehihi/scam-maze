import { describe, expect, it } from "vitest";
import { saigonLightBalance } from "./saigonLightBalance";

describe("Saigon sunlight and sky balance", () => {
  it("gives clear sun definition without lighting shaded surfaces like direct sun", () => {
    const clear = saigonLightBalance(.75, .18, 0);
    const cloudy = saigonLightBalance(.75, .87, 0);
    expect(clear.key).toBeGreaterThan(1);
    expect(clear.sky).toBeLessThan(cloudy.sky);
    expect(clear.shadow).toBeGreaterThan(cloudy.shadow);
    expect(cloudy.key).toBeLessThan(1);
  });
  it("is continuous at twilight and doesn't boost the key or sky at night", () => {
    expect(saigonLightBalance(-.25, .72, 1)).toEqual({key:1, sky:1, shadow:.62});
    expect(Math.abs(saigonLightBalance(.06, .3, .18).key - saigonLightBalance(.061, .3, .18).key)).toBeLessThan(.01);
  });
});
