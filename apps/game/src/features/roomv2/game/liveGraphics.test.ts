import { expect, it, vi } from "vitest";
import { Engine } from "./engine";

function lightingFixture(software=false) {
  const engine = Object.create(Engine.prototype) as Engine;
  const resize=vi.fn();
  const street=vi.fn();
  const samples=() => ({samples:2,dispose:vi.fn()});
  const targets=[samples(),samples()];
  const shadowMap = {enabled:true,needsUpdate:false};
  const bloom = {enabled:true};
  const gtao = {enabled:false};
  const feet = {x:3,y:0,z:-96};
  const gl = {
    getExtension: vi.fn(() => ({UNMASKED_RENDERER_WEBGL:99})),
    getParameter: vi.fn(() => software ? "ANGLE SwiftShader" : "ANGLE Apple Metal"),
  };
  Object.assign(engine,{disposed:false,outdoors:true,renderer:{ getContext:()=>gl,shadowMap },
    composer:{renderTarget1:targets[0],renderTarget2:targets[1]},bloom,gtao, onResize:resize, outside:{setGraphicsQuality:street},pos:feet});
  return {engine,resize,street,targets,shadowMap,bloom,gtao,feet};
}

it("downgrades the current render in place, cuts real expensive passes and restores them on raising the preset", () => {
  const f = lightingFixture();
  f.engine.applyChapterGraphics("high");
  expect(f.targets.map(t=>t.samples)).toEqual([4,4]);
  expect(f.gtao.enabled).toBe(false); // This pass cannot enhance the native street.
  f.engine.applyChapterGraphics("low");
  expect(f.shadowMap.enabled).toBe(false);
  expect(f.bloom.enabled).toBe(false);
  expect(f.targets.map(t=>t.samples)).toEqual([0,0]);
  const resizeCount=f.resize.mock.calls.length;
  f.engine.applyChapterGraphics("low");
  expect(f.resize).toHaveBeenCalledTimes(resizeCount);
  f.engine.applyChapterGraphics("medium");
  expect(f.shadowMap.enabled).toBe(true);
  expect(f.bloom.enabled).toBe(true);
  expect(f.targets.map(t=>t.samples)).toEqual([2,2]);
  expect(f.engine.pos).toBe(f.feet);
  expect(f.street.mock.calls).toEqual([["high"],["low"],["medium"]]);
});

it("does not force a software renderer into expensive settings", () => {
  const f=lightingFixture(true);
  f.engine.applyChapterGraphics("high");
  f.engine.applyChapterGraphics("medium");
  expect(f.engine.chapterGraphicsCompatibility).toBe(true);
  expect(f.shadowMap.enabled).toBe(false);
  expect(f.targets.map(t=>t.samples)).toEqual([0,0]);
  expect(f.resize).toHaveBeenCalledOnce();
});
