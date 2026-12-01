import { describe, expect, it, vi, beforeEach } from "vitest";
import * as T from "three";
import { buildChoLon } from "./choLon";
import { BINH_TAY, BINH_TAY_STALLS } from "./binhTayMarket";
import { marketFixtureSolid, planBinhTayInterior } from "./binhTayInteriorFixtures";
import { isWithinOpenWorld } from "./openWorldBounds";
import type { StreamChunk } from "./WorldStreamer";

/**
 * The market's furniture is real GLB geometry, not primitives.
 *
 * What this file *can* prove in Node: that `choLon.ts` asks the furniture system for the real
 * models by name, that it degrades to procedural geometry when they are absent, and that every
 * placement carries a collider sized from the model's true footprint.
 *
 * What it *cannot* prove: what the models look like. `GLTFLoader.parseAsync` does not complete
 * under jsdom (three needs fetch/Blob plumbing this environment lacks), so no renderer here has
 * ever drawn a GLB. Appearance is judged in the browser. This test guards the wiring, not the art.
 */

// jsdom gives an <canvas> with no 2D context, and `scene-kit` draws textures with one (a radial
// gradient for the contact shadow). The block under test builds no textures of its own; it only
// borrows that shadow decal. Stubbing the context here keeps the production path untouched and
// keeps this suite about geometry.
const noop = () => undefined;
const stubContext = () =>
  ({
    canvas: { width: 96, height: 96 },
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    shadowBlur: 0,
    shadowColor: "",
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    createRadialGradient: () => ({ addColorStop: noop }),
    createLinearGradient: () => ({ addColorStop: noop }),
    createPattern: () => null,
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    bezierCurveTo: noop,
    ellipse: noop,
    rect: noop,
    fill: noop,
    stroke: noop,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    drawImage: noop,
    putImageData: noop,
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(Math.max(1, w * h * 4)),
      width: w,
      height: h,
    }),
    fillText: noop,
    strokeText: noop,
    measureText: () => ({ width: 0 }),
  }) as unknown as CanvasRenderingContext2D;

if (typeof HTMLCanvasElement !== "undefined") {
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string) {
    return kind === "2d" ? stubContext() : null;
  } as unknown as HTMLCanvasElement["getContext"];
}

const has = new Map<string, boolean>();
const sizes = new Map<string, T.Vector3>();

vi.mock("../../../khupho/world/streetFurniture", async () => {
  const actual = await vi.importActual<typeof import("../../../khupho/world/streetFurniture")>(
    "../../../khupho/world/streetFurniture",
  );
  return {
    ...actual,
    hasProp: (kind: string) => has.get(kind) ?? false,
    propSize: (kind: string) => sizes.get(kind) ?? null,
    queueWorldProp: vi.fn(),
  };
});

/** The market needs a streamer, a solid list and a light list; none of them matter to furniture. */
function run(root: T.Group) {
  const chunks: StreamChunk[] = [];
  const streamer = { register: (chunk: StreamChunk) => chunks.push(chunk) };
  const handles = buildChoLon(
    root,
    streamer as unknown as Parameters<typeof buildChoLon>[1],
    [],
    [],
  );
  return { handles, chunks };
}

describe("Chợ Lớn furniture is made of real models", () => {
  beforeEach(() => {
    has.clear();
    sizes.clear();
  });

  it("queues the real low stool for every customer seat", async () => {
    has.set("stool-low", true);
    sizes.set("stool-low", new T.Vector3(0.34, 0.27, 0.34));
    const { queueWorldProp } = await import("../../../khupho/world/streetFurniture");

    const root = new T.Group();
    run(root);

    const calls = (queueWorldProp as unknown as { mock: { calls: unknown[][] } }).mock.calls;
    const stools = calls.filter((c) => c[0] === "stool-low");
    expect(stools.length).toBeGreaterThan(8);
    // The model's own 0.27 m seat height is what the queue is told; no guessed scaling.
    for (const c of stools) expect(c[5]).toBe(1);
  });

  it("queues a real motorcycle where the scooter is parked", async () => {
    has.set("bike-pcx", true);
    sizes.set("bike-pcx", new T.Vector3(0.74, 1.1, 1.94));
    const { queueWorldProp } = await import("../../../khupho/world/streetFurniture");

    run(new T.Group());

    const calls = (queueWorldProp as unknown as { mock: { calls: unknown[][] } }).mock.calls;
    expect(calls.some((c) => c[0] === "bike-pcx")).toBe(true);
  });

  it("still furnishes the market when no model loaded", async () => {
    const { queueWorldProp } = await import("../../../khupho/world/streetFurniture");

    const root = new T.Group();
    run(root);

    // A failed download must not empty the market: primitives stand in, and there are plenty.
    const calls = (queueWorldProp as unknown as { mock: { calls: unknown[][] } }).mock.calls;
    expect(calls.filter((c) => c[0] === "stool-low").length).toBe(0);
    let meshes = 0;
    root.traverse((o) => { if ((o as T.Mesh).isMesh) meshes++; });
    expect(meshes).toBeGreaterThan(200);
  });
});


describe("Bình Tây playable hall", () => {
  it("keeps the shell clear of the two surveyed roads and exposes real openings", () => {
    const root = new T.Group();
    const { handles } = run(root);
    const hall = root.getObjectByName("BinhTay-hall");
    expect(hall).toBeDefined();
    const bounds = new T.Box3().setFromObject(hall!);
    const westAlleyEastEdge = -40.893 + 3.163 / 2;
    const northAlleySouthEdge = -104.068 - 3.163 / 2;
    expect(bounds.min.x).toBeGreaterThan(westAlleyEastEdge + 0.5);
    expect(bounds.max.x).toBeLessThan(-18.5);
    expect(bounds.max.z).toBeLessThan(northAlleySouthEdge - 0.5);
    const free = (x: number, z: number) => isWithinOpenWorld(x, z) && !handles.solids.some(b =>
      x > b.x0 - 0.26 && x < b.x1 + 0.26 && z > b.z0 - 0.26 && z < b.z1 + 0.26);
    for (const gate of [BINH_TAY.entry, ...BINH_TAY.sideEntrances]) {
      // Across the façade and down the entrance, not merely a point outside a decorative door.
      for (let x = -17.0; x >= -27.7; x -= 0.05) expect(free(x, gate), `x=${x}, z=${gate}`).toBe(true);
    }
    // A clear route continues alongside the protected memorial into the open court.
    for (let z = -135.9; z <= -128.70; z += 0.05) expect(free(-28.2, z)).toBe(true);
    expect(free(-31.1, -132)).toBe(false);
    expect(free(-38.1, -128)).toBe(false);
  });

  it("retains the story checkpoint, receipt and both transit stops", () => {
    const { handles } = run(new T.Group());
    expect(handles.cobaStall.x).toBeCloseTo(-19.45, 6);
    expect(handles.cobaStall).toMatchObject({ z: -130, yaw: -Math.PI / 2 });
    expect(handles.receiptNail.x).toBeCloseTo(-21.22, 6);
    expect(handles.receiptNail.y).toBe(1.6);
    expect(handles.receiptNail.z).toBeCloseTo(-128.72, 6);
    expect(handles.busStops.map(stop => stop.z)).toEqual([-126.5, 9.4]);
    expect(handles.solids.some(b => handles.cobaStall.x >= b.x0 && handles.cobaStall.x <= b.x1 && -130 >= b.z0 && -130 <= b.z1)).toBe(false);
  });

  it("keeps wholesale stock behind the real counters with matching collision footprints", () => {
    const { handles } = run(new T.Group());
    const { fixtures, jars } = planBinhTayInterior(BINH_TAY_STALLS);
    const shelves = fixtures.filter(f => f.model === "stock-shelf");
    const counters = fixtures.filter(f => f.model === "display-case");
    expect(shelves).toHaveLength(4);
    expect(counters).toHaveLength(2);
    expect(jars.length).toBeGreaterThan(30);
    for (const f of [...shelves, ...fixtures.filter(f => f.model === "sack" && f.solid)]) {
      const bounds = marketFixtureSolid(f)!;
      expect(bounds).toBeDefined();
      expect(handles.solids).toContainEqual(bounds);
    }
    for (const jar of jars) {
      expect(counters.some(c => Math.abs(c.x - jar.x) + jar.radius < c.depth / 2
        && Math.abs(c.z - jar.z) + jar.radius < c.width / 2
        && jar.y >= c.y + c.height! * 0.76 && jar.y <= c.y + c.height!)).toBe(true);
    }
    for (const f of fixtures.filter(f => f.model === "wall-fan")) {
      expect(f.y - f.height! / 2).toBeGreaterThan(2.5);
      expect(marketFixtureSolid(f)).toBeUndefined();
    }
  });

  it("places two supplied vegetable arrangements and one rack outside the entrance lanes",()=>{
    const { handles }=run(new T.Group());
    const { fixtures }=planBinhTayInterior(BINH_TAY_STALLS);
    const stalls=fixtures.filter(f=>f.model==="rau-a"||f.model==="rau-b");
    expect(stalls.map(f=>f.model)).toEqual(["rau-a","rau-b"]);
    for(const f of stalls){
      expect(f.width).toBeLessThan(2.55);
      expect(f.depth).toBeLessThan(1.50);
      expect(f.height).toBeCloseTo(.64);
    }
    const thuanPhat=BINH_TAY_STALLS.find(s=>s.id==="B5")!;
    expect(stalls[1].yaw-thuanPhat.yaw).toBeCloseTo(Math.PI);
    const meat=fixtures.find(f=>f.model==="meat")!;
    expect(meat.height).toBeCloseTo(1.92);
    expect(meat.depth).toBeLessThan(1.50);
    const rack=fixtures.find(f=>f.model==="clothes-rack")!;
    expect(handles.solids).toContainEqual(marketFixtureSolid(rack));
    expect(BINH_TAY.sideEntrances.every(z=>Math.abs(rack.z-z)>rack.width/2+.26)).toBe(true);
  });

  it("stocks Thuận Phát behind the red aisle rather than narrowing the passage",()=>{
    const { handles }=run(new T.Group());
    const { fixtures }=planBinhTayInterior(BINH_TAY_STALLS);
    const extras=fixtures.filter(f=>f.model==="produce-crate-stall"||f.model==="foam-spring-onions");
    expect(extras).toHaveLength(3);
    for(const prop of extras){
      const solid=marketFixtureSolid(prop)!;
      expect(solid.x1).toBeLessThan(-35.55);
      expect(solid.x0).toBeGreaterThan(BINH_TAY.x0+.65);
      expect(handles.solids).toContainEqual(solid);
    }
  });

  it("registers fixture detail for on-approach hydration separately from the shell", () => {
    const { handles, chunks } = run(new T.Group());
    const props = chunks.find(c => c.id === "binh-tay-stall-detail")!;
    expect(props.hydrate).toBeTypeOf("function");
    expect(props.near).not.toBe(handles.root);
    expect(props.nearDist).toBeLessThan(70);
    expect(props.lodDist).toBe(0);
    expect(new Set(BINH_TAY_STALLS.map(stall => stall.kind)).size).toBe(4);
    expect(BINH_TAY_STALLS).toHaveLength(10);
  });
});
