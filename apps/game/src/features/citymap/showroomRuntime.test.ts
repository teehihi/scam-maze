import { afterEach, describe, expect, it, vi } from "vitest";
import * as T from "three";
import { generateCity, type CityRect } from "./cityGen";
import { buildCitySurface } from "./citySurface";
import { coreWorldBuildingFootprints } from "./coreWorldFootprints";
import { vinfastLotClear, VINFAST_LOT, VINFAST_X, VINFAST_BUILDING, vinfastWallColliders } from "./vinfastShowroomSite";
import { showroomLotClear } from "./cityShowroom";
import { mountVinfastShowroom } from "./cityVinfastShowroom";
import { buildSaigonDistricts } from "../testbus/openworld/world/saigonDistricts";
import { buildBoardingHouse } from "../testbus/openworld/world/boardingHouse";
import { WorldStreamer } from "../testbus/openworld/world/WorldStreamer";
import { buildStreet } from "../testbus/openworld/simulation/street";
import { SaigonTrafficManager } from "../testbus/openworld/traffic/TrafficManager";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
const noop = () => {};
const makeCanvasContext = () => ({
  canvas: { width: 1, height: 1 },
  createRadialGradient: () => ({ addColorStop: noop }),
  createLinearGradient: () => ({ addColorStop: noop }),
  createPattern: () => null,
  fillRect: noop, strokeRect: noop, clearRect: noop, beginPath: noop, closePath: noop,
  moveTo: noop, lineTo: noop, arc: noop, rect: noop, roundRect: noop, ellipse: noop,
  quadraticCurveTo: noop, bezierCurveTo: noop, setLineDash: noop, clip: noop, arcTo: noop,
  transform: noop, setTransform: noop, fill: noop, stroke: noop, save: noop, restore: noop,
  translate: noop, rotate: noop, scale: noop, drawImage: noop, putImageData: noop,
  fillText: noop, strokeText: noop, measureText: () => ({ width: 0 }),
  getImageData: (_x: number, _y: number, width: number, height: number) => ({
    data: new Uint8ClampedArray(Math.max(1, width * height * 4)), width, height,
  }),
  createImageData: (width: number, height: number) => ({
    data: new Uint8ClampedArray(Math.max(1, width * height * 4)), width, height,
  }),
}) as unknown as CanvasRenderingContext2D;


afterEach(() => vi.unstubAllGlobals());
const overlaps = (a: CityRect,b: CityRect) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
describe("runtime D32 dealerships", () => {
  it("reserves the authored public showroom without affecting streets or the stockyard", () => {
    vi.stubGlobal("Path2D", class {});
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(makeCanvasContext() as never);
    vi.spyOn(GLTFLoader.prototype, "loadAsync").mockImplementation(() => new Promise(() => {}));
    const scene = new T.Scene();
    const boarding = buildBoardingHouse(scene, noop);
    const traffic = new SaigonTrafficManager();
    const street = buildStreet(scene, true, undefined, noop, traffic);
    const d = buildSaigonDistricts(scene, new WorldStreamer(), true, noop, traffic);
    const raw=[...boarding.solidsGround,...boarding.solidsUpper,...street.solids,...d.solids];
    const mapSolidRects=raw.filter(r=>r.x1-r.x0>=3.5 && r.z1-r.z0>=3.5);
    const options={realWorld:true,protectedSolidRects:mapSolidRects,apartmentClearance:true};
    const before = generateCity(undefined,options);
    const core = coreWorldBuildingFootprints(before.core.x,before.core.z);
    const protectedSolids = [...mapSolidRects,...core];
    const surfaceOptions={protectedSolids,coreAttached:true};
    expect(vinfastLotClear(before,buildCitySurface(before,surfaceOptions),protectedSolids)).toBe(false);
    const city = generateCity(undefined,{...options,reserveVinfastShowroom:true});
    const surface = buildCitySurface(city,surfaceOptions);
    expect(city.streets).toEqual(before.streets);
    expect(city.buildings.filter(b => overlaps(VINFAST_LOT,b))).toEqual([]);
    expect(vinfastLotClear(city,surface,protectedSolids)).toBe(true);
    expect(showroomLotClear(city,surface,protectedSolids)).toBe(true);
    expect(city.buildings.filter(b=>b.anchor==="tao-dan" && b.walkable).length).toBeGreaterThan(0);
    const oldNeighbors=before.buildings.filter(b=>!b.walkable && overlaps(VINFAST_LOT,b));
    expect(oldNeighbors).toHaveLength(2);
    for(const neighbor of oldNeighbors) expect(city.buildings.find(b=>b.id===neighbor.id)).toBeDefined();
    const collisions: CityRect[] = [];
    const loaded = mountVinfastShowroom(scene, scene, true, r => collisions.push(r));
    const architecture = scene.getObjectByName("vinfast-showroom-architecture");
    expect(architecture?.children.length).toBeGreaterThan(0);
    expect(scene.getObjectByName("vinfast-showroom-display-cars")?.children).toHaveLength(0);
    for (const wall of vinfastWallColliders()) expect(collisions).toContainEqual(wall);
    const B = VINFAST_BUILDING;
    expect(collisions.some(r => r.x0 <= VINFAST_X && VINFAST_X <= r.x1 && r.z0 <= B.z0 && B.z0 <= r.z1)).toBe(false);
    loaded.dispose();
    d.dispose(); boarding.dispose();
  });
});
