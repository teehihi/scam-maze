import { describe, expect, it } from "vitest";
import { residenceB40ServiceStart } from "./cityResidenceB40";

describe("Sông Xanh rear service fence", () => {
  it("starts exactly at an existing post and replaces at most 24 m", () => {
    const west = 110;
    const east = 281;
    const existingBay = (east - west) / Math.ceil((east - west) / 4.8);
    const serviceStart = residenceB40ServiceStart(west, east);
    const baysReplaced = (east - serviceStart) / existingBay;
    expect(baysReplaced).toBeCloseTo(Math.round(baysReplaced), 10);
    expect(east - serviceStart).toBeGreaterThan(18);
    expect(east - serviceStart).toBeLessThanOrEqual(24);
    expect(serviceStart).toBeGreaterThan(west);
  });
});
