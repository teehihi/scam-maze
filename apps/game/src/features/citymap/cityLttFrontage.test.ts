import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { lttSouthCurbX, lttSouthWalkBackX, LTT_SOUTH_FRONTAGE, onLttSouthShoulder } from "../testbus/openworld/simulation/lttSouthFrontage";
import { buildStreet } from "../testbus/openworld/simulation/street";
import { CURB_HEIGHT } from "../testbus/openworld/simulation/boarding";
import { SaigonTrafficManager } from "../testbus/openworld/traffic";
import { BUS06_ROUTE_EDGES } from "../testbus/openworld/traffic/busCircuit";
import { extendTrafficGraph } from "./cityTraffic";
import { buildCitySurface } from "./citySurface";
import { generateCity, type CityBuilding, type CityPoi, type CityRect } from "./cityGen";
import { retireLttRearFrontage } from "./cityLttRearFrontage";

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

const boxOverlap = (a:CityRect,b:CityRect) => a.x0<b.x1 && a.x1>b.x0 && a.z0<b.z1 && a.z1>b.z0;

describe("Lý Thái Tổ east frontage setback", () => {
  it("matches the blue duplicate row without deleting named locations, anchors or adjacent buildings",()=>{
    const row:CityBuilding={id:"infill",x0:13.7,x1:26.5,z0:67,z1:71,kind:"shop",floors:3,heightM:10,
      district:"vuon-lai",facing:"w",on:"street",street:"Lý Thái Tổ",poi:"store"};
    const market:CityBuilding={...row,id:"market",x0:30.85,x1:65.809,kind:"market",district:"an-dong",on:"anchor",anchor:"an-dong",poi:undefined};
    const venue:CityBuilding={...row,id:"venue",poi:"venue"};
    const neighbour:CityBuilding={...row,id:"other",z0:57,z1:62,poi:undefined};
    const pois:CityPoi[]=[
      { id:"store",name:"Shop",kind:"shop",x:14,z:68,district:"vuon-lai",tier:"shop" },
      { id:"venue",name:"Landmark",kind:"shop",x:14,z:68,district:"vuon-lai",tier:"venue" },
    ];
    expect(retireLttRearFrontage([row,market,venue,neighbour],pois)).toEqual({buildings:[market,venue,neighbour],pois:pois.slice(1)});
  });

  it("moves the six same visual/collision lots, blends a smooth visible curb into the straight frontage, leaves default TestBus intact",()=>{
    vi.spyOn(HTMLCanvasElement.prototype,"getContext").mockImplementation(((kind:string)=>kind==="2d"?makeCanvasContext():null) as typeof HTMLCanvasElement.prototype.getContext);
    const scene=new THREE.Scene();
    const baseline=buildStreet(new THREE.Scene(),true);
    const street=buildStreet(scene,true,undefined,undefined,undefined,{lttSouthSetback:true});
    const broad=(rs:CityRect[])=>rs.filter(r=>r.x1-r.x0>=3.5 && r.z1-r.z0>=3.5);
    expect(broad(street.layoutSolids)).toEqual(broad(baseline.solids));
    const changedLots=broad(street.solids).filter(r=>r.x0>=11 && r.x1<=22 && r.z0>=67 && r.z1<99);
    expect(changedLots).toHaveLength(6);
    for(const physical of changedLots)expect(broad(baseline.solids)).toContainEqual({
      x0:expect.closeTo(physical.x0-LTT_SOUTH_FRONTAGE.shopSetback,8),
      x1:expect.closeTo(physical.x1-LTT_SOUTH_FRONTAGE.shopSetback,8),z0:physical.z0,z1:physical.z1,
    });
    scene.updateMatrixWorld(true);
    const ray=new THREE.Raycaster(new THREE.Vector3(0,0.28,0),new THREE.Vector3(0,-1,0));
    const surfaces=(x:number,z:number)=>{
      ray.ray.origin.set(x,.28,z);
      return ray.intersectObject(scene,true).map(hit=>hit.point.y);
    };
    for(const z of [51,54,58,64,68,70,74,78,82,88,94,98]) {
      const curb=lttSouthCurbX(z);
      const road=curb*.5,walk=curb+2;
      expect(onLttSouthShoulder(road,z)).toBe(true);
      expect(onLttSouthShoulder(walk,z)).toBe(false);
      expect(surfaces(road,z)[0], `asphalt at z=${z}`).toBeCloseTo(-.001,5);
      expect(surfaces(walk,z), `sidewalk at z=${z}`).toContainEqual(expect.closeTo(CURB_HEIGHT,5));
      expect(street.solids.some(r=>boxOverlap(r,{x0:.1,x1:curb-.1,z0:z-.1,z1:z+.1}))).toBe(false);
    }
    const {taperStartZ,fullWidthZ,endZ,addedWidth}=LTT_SOUTH_FRONTAGE;
    expect(lttSouthCurbX(taperStartZ-.1)).toBe(0);
    expect(lttSouthCurbX(fullWidthZ)).toBe(addedWidth);
    const step=.1;
    for(let z=taperStartZ;z<endZ;z+=step) {
      const curb=lttSouthCurbX(z);
      expect(lttSouthCurbX(Math.min(endZ,z+step))-curb).toBeGreaterThanOrEqual(-1e-8);
      expect(lttSouthWalkBackX(z)-curb).toBeGreaterThan(4);
      expect(Math.abs(lttSouthCurbX(Math.min(endZ,z+step))-curb)).toBeLessThan(.028);
    }
    expect(lttSouthCurbX(taperStartZ+.1)).toBeCloseTo(lttSouthCurbX(taperStartZ),5);
    expect(lttSouthCurbX(fullWidthZ-.1)).toBeCloseTo(lttSouthCurbX(fullWidthZ),5);
    expect(lttSouthCurbX(endZ+.1)).toBe(0);
    baseline.dispose();
    street.dispose();
  });

  it("separates only the selected market-tree visuals without moving any solid or altering original blocks",()=>{
    vi.spyOn(HTMLCanvasElement.prototype,"getContext").mockImplementation(((kind:string)=>kind==="2d"?makeCanvasContext():null) as typeof HTMLCanvasElement.prototype.getContext);
    const opts={lttSouthSetback:true,thdLink:true,missionHouses:true,broadleafMarketPilot:true};
    const street=buildStreet(new THREE.Scene(),true,undefined,undefined,undefined,opts);
    try {
      expect(street.nativeBroadleaf.length).toBeGreaterThanOrEqual(2);
      expect(street.nativeBroadleaf.length).toBeLessThanOrEqual(4);
      for (const {tree,fallback} of street.nativeBroadleaf) {
        expect(tree.x>0||tree.x< -12.5).toBe(true);
        expect(tree.z).toBeGreaterThanOrEqual(-151);
        expect(tree.z).toBeLessThanOrEqual(-116);
        expect(street.solids.some(r=>(r.x0+r.x1)/2===tree.x&&(r.z0+r.z1)/2===tree.z)).toBe(true);
        expect(street.blocks.some(b=>b.group===fallback.parent)).toBe(true);
        expect(fallback.children.length).toBeGreaterThan(0);
      }
    } finally {
      street.dispose();
      vi.restoreAllMocks();
    }
  });

  it("limits the procedural mask to the new east frontage and keeps the Bus 06 path/stops and seam",()=>{
    const city=generateCity(undefined,{realWorld:true,urbanStandardization:true});
    const before=buildCitySurface(city,{coreAttached:true});
    const after=buildCitySurface({...city,lttSouthSetback:true},{coreAttached:true});
    expect(before.onSurface(2,90)).toBe(true);
    expect(after.onSurface(2,90)).toBe(false); // native asphalt owns this now
    expect(after.onSurface(2,110)).toBe(before.onSurface(2,110)); // Pasteur
    expect(after.onSurface(-7,91)).toBe(before.onSurface(-7,91)); // western carriageway
    const mgr=new SaigonTrafficManager(), graph=mgr.graph;
    const original=BUS06_ROUTE_EDGES.map(id=>graph.edges.get(id));
    const stops=structuredClone(mgr.busCircuit.busStops);
    const add=extendTrafficGraph(graph,city,{hasAsphalt:after.onSurface,
      hasSidewalk:(x,z)=>after.onSurface(x,z,"sidewalk")});
    expect(add.bus06Connector?.surveyTailAligned).toBe(true);
    expect(BUS06_ROUTE_EDGES.map(id=>graph.edges.get(id))).toEqual(original);
    expect(mgr.busCircuit.busStops).toEqual(stops);
  });
});
