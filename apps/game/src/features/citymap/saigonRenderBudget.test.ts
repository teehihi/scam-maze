import { describe,expect,it,vi } from "vitest";
import { chapterGraphicsDpr, parseSaigonQuality, readSaigonPreference, resolveSaigonRenderBudget, resolveSaigonStreetEffects, saigonDpr } from "./saigonRenderBudget";

describe("Saigon cross-device rendering budget",()=>{
  it("honors explicit quality and does not guess for browsers with unknown hints",()=>{
    const weak={memoryGiB:4,logicalCores:4};
    expect(resolveSaigonRenderBudget(undefined,false,weak)).toBe("compatibility");
    expect(resolveSaigonRenderBudget(undefined,false,{logicalCores:4})).toBe("standard");
    expect(resolveSaigonRenderBudget(undefined,false,{memoryGiB:4,logicalCores:10})).toBe("standard");
    expect(resolveSaigonRenderBudget("high",false,weak)).toBe("standard");
    expect(resolveSaigonRenderBudget("medium",false,weak)).toBe("standard");
    expect(resolveSaigonRenderBudget("low",false,{memoryGiB:16,logicalCores:24})).toBe("compatibility");
    expect(resolveSaigonRenderBudget("high",true)).toBe("compatibility");
  });
  it("caps compatibility buffer area without changing the standard DPR",()=>{
    for(const [w,h] of [[1280,720],[1920,1080],[3840,2160],[360,800],[300,0]]) {
      const dpr=saigonDpr("compatibility",w,h,3);
      expect(dpr).toBeLessThanOrEqual(1);
      expect(w*h*dpr*dpr).toBeLessThanOrEqual(921600.001);
      expect(saigonDpr("standard",w,h,3)).toBe(1.15);
    }
    expect(saigonDpr("compatibility",640,400,NaN)).toBe(1);
  });
  it("separates street effects on hardware without overriding the software fallback",()=>{
    const resolve=(q:"low"|"medium"|"high", software=false)=>resolveSaigonStreetEffects(q,resolveSaigonRenderBudget(q,software));
    expect(resolve("low")).toMatchObject({tier:"low",reflectionFrameStride:6});
    expect(resolve("medium")).toMatchObject({tier:"medium",shadowMapPixels:512,reflectionWidth:256});
    expect(resolve("high")).toMatchObject({tier:"high",shadowMapPixels:1024,reflectionWidth:384});
    for (const quality of ["low","medium","high"] as const) expect(resolve(quality,true)).toEqual(resolve("low"));
  });
  it("actually reduces the gameplay render size on 1x laptop screens",()=>{
    expect(chapterGraphicsDpr("high",1280,720,1)).toBe(1);
    expect(chapterGraphicsDpr("medium",1280,720,2)).toBe(1.05);
    expect(chapterGraphicsDpr("low",1280,720,1)).toBe(.72);
    expect(chapterGraphicsDpr("low",3840,2160,3)).toBeCloseTo(1/3);
  });
  it("selects manual URL or saved preferences and guards blocked storage",()=>{
    expect(parseSaigonQuality("ultra")).toBeUndefined();
    const read=vi.spyOn(Storage.prototype,"getItem").mockReturnValue(JSON.stringify({graphicsQuality:"medium"}));
    try{
      expect(readSaigonPreference(new URLSearchParams("quality=low"))).toBe("low");
      expect(readSaigonPreference(new URLSearchParams("hq=1"))).toBe("high");
      expect(readSaigonPreference()).toBe("medium");
      read.mockImplementation(()=>{throw Error("storage blocked");});
      expect(readSaigonPreference()).toBeUndefined();
    } finally {read.mockRestore();}
  });
});
