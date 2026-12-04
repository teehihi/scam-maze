import { writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { plane } from "../testbus/openworld/simulation/scene-kit";
import { buildStreet } from "../testbus/openworld/simulation/street";
import { buildBoardingHouse } from "../testbus/openworld/world/boardingHouse";
import { SaigonRoadGraph } from "../testbus/openworld/traffic/roadGraph";
import { CURB_HEIGHT, ROAD_WIDTH } from "../testbus/openworld/simulation/boarding";
import { LTT_MIDBLOCK, lttMidblockHeightFraction } from "../testbus/openworld/simulation/lttMidblockCrossing";
import { ROUTE } from "../testbus/openworld/simulation/transit";
import { buildSaigonLayout } from "./cityLayoutData";
import { buildCitySurface } from "./citySurface";
import { createSaigonMinimapMap } from "../chapter1/hud/saigonMinimapMap";
import type { CityRect } from "./cityGen";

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


const oldScene=new THREE.Scene(),scene=new THREE.Scene();
let original:ReturnType<typeof buildStreet>, street:ReturnType<typeof buildStreet>;
let house:ReturnType<typeof buildBoardingHouse>;
const cast = (root:THREE.Object3D,x:number,z:number,height=.22)=>{
  const ray=new THREE.Raycaster(new THREE.Vector3(x,height,z),new THREE.Vector3(0,-1,0));
  return ray.intersectObject(root,true);
};
const pointIn=(poly:readonly (readonly [number,number])[],x:number,z:number)=>
  poly.reduce((inside,[a,b],i)=>{
    const [c,d]=poly[(i+1)%poly.length];
    return ((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)?!inside:inside;
  },false);
const insideStop=(r:CityRect)=>[ROUTE.originZ,ROUTE.destinationZ].some(z=>r.z0<z+7 && r.z1>z-7);

describe("native Lý Thái Tổ near-core canvases and crossing",()=>{
  beforeAll(()=>{
    vi.spyOn(THREE.FileLoader.prototype,"load").mockImplementation(function(this:THREE.FileLoader){return this;});
    vi.spyOn(HTMLCanvasElement.prototype,"getContext").mockImplementation(((kind:string)=>kind==="2d"?makeCanvasContext():null) as typeof HTMLCanvasElement.prototype.getContext);
    const opts={lttSouthSetback:true,thdLink:true,missionHouses:true};
    original=buildStreet(oldScene,true,undefined,noop,undefined,{...opts,midblockCrossingRamps:false});
    street=buildStreet(scene,true,undefined,noop,undefined,opts);
    house=buildBoardingHouse(scene,noop);
    oldScene.updateMatrixWorld(true);scene.updateMatrixWorld(true);
  },30_000);
  afterAll(()=>{original?.dispose();street?.dispose();house?.dispose();vi.restoreAllMocks();});

  it("gives both painted zebras genuine ramps with the same geometry and movement height",()=>{
    const old=oldScene.getObjectByName("ltt-native-pavement")!;
    const pavement=scene.getObjectByName("ltt-native-pavement")!;
    for(const z of [-98.2,-97.61,-96,-94.5,-93.78])for(const d of [.06,.28,.78,1.43]){
      for(const x of [d,-ROAD_WIDTH-d]){
        const ratio=lttMidblockHeightFraction(x,z,ROAD_WIDTH);
        expect(ratio).not.toBeUndefined();
        expect(cast(old,x,z)[0]?.point.y).toBeCloseTo(CURB_HEIGHT,4);
        expect(cast(pavement,x,z)[0]?.point.y).toBeCloseTo(ratio!*CURB_HEIGHT,4);
      }
    }
    expect(cast(pavement,.06,-96)[0]?.point.y).toBeLessThan(.01);
    expect(cast(pavement,-13.0,-96)[0]?.point.y).toBeLessThan(.021);
    const r=.26;
    for(const z of [-97.1,-96,-94.9])for(let x=-14.6;x<=1.8;x+=.18){
      expect(street.solids.some(b=>b.x0<x+r&&b.x1>x-r&&b.z0<z+r&&b.z1>z-r)).toBe(false);
    }
    // Both shelters, their boarding colliders, posted times and every other street solid are unchanged.
    expect(street.solids.filter(insideStop)).toEqual(original.solids.filter(insideStop));
    expect(street.solids.length).toBe(original.solids.length);
    const other=(r:CityRect)=>r.z0> -93 || r.z1< -99;
    expect(street.solids.filter(other)).toEqual(original.solids.filter(other));
  });

  it("never changes the shared leaf and sign texture coordinates while mapping the new sidewalks",()=>{
    const probe=plane(new THREE.Group(),[0,0,0],[1,1],new THREE.MeshBasicMaterial());
    const source=new THREE.PlaneGeometry();
    expect(Array.from(probe.geometry.getAttribute("uv").array)).toEqual(Array.from(source.getAttribute("uv").array));
    const walk=scene.getObjectByName("ltt-native-pavement")!;
    const remapped=cast(walk,5.6,-96)[0]?.uv;
    expect(remapped?.x).toBeCloseTo(5.6/6.8,3);
    expect(remapped?.y).toBeGreaterThan(0);
    source.dispose();
    probe.material.dispose();
  });

  it("paints incoming-only stop bars at the registered native stopping points",()=>{
    const graph=new SaigonRoadGraph();
    const stops=[graph.edges.get("LTT_M1_NB")!.end,graph.edges.get("LTT_M2_SB")!.end];
    expect(stops).toEqual([{x:-3.2,z:-91.4},{x:-9.6,z:-100.6}]);
    const bar=(root:THREE.Object3D,x:number,z:number)=>cast(root,x,z,.009)
      .some(hit=>Math.abs(hit.point.y-.0055)<.00002);
    for(const [i,{x,z}] of stops.entries()){
      expect(bar(oldScene,x,z)).toBe(false);
      expect(bar(scene,x,z)).toBe(true);
      expect(bar(scene,stops[1-i].x,z)).toBe(false);
      expect(bar(scene,x,LTT_MIDBLOCK.z+(z>LTT_MIDBLOCK.z?2.49:-2.49))).toBe(false);
    }
    const crosswalk=graph.crosswalks.get("CW_LTT_PED");
    expect(crosswalk).toMatchObject({a:{x:.4,z:-96},b:{x:-13.2,z:-96},halfWidth:1.7});
  });

  it("draws the real boarding-house footway and southern asphalt on Map M, not a car road through a room",()=>{
    const city=buildSaigonLayout([]);
    const surface=buildCitySurface(city,{coreAttached:true});
    const map=createSaigonMinimapMap(city,surface,[],false,undefined,true);
    const fallback=createSaigonMinimapMap(undefined,null,[]);
    const paint=(m:typeof map,k:"road"|"sidewalk",x:number,z:number)=>
      [...m.neighborhood(x,z,20)[k]].some(p=>pointIn(p,x,z));
    for(const x of [2.1,4.9,9.2,13.25,18]) {
      expect(paint(map,"sidewalk",x,-11.25)).toBe(true);
      expect(paint(map,"road",x,-11.25)).toBe(false);
    }
    expect(paint(map,"road",20.5,-18.5)).toBe(false); // old fake branch into the building
    expect(paint(map,"sidewalk",20.5,-18.5)).toBe(false);
    expect(paint(map,"road",-12.5,27)).toBe(true);
    for(const [x,z] of [[-12.5,55],[-12.5,92],[4.1,89]]){
      expect(cast(scene,x,z,.004).some(hit=>Math.abs(hit.point.y+.001)<.00005)).toBe(true);
      expect(paint(map,"road",x,z)).toBe(true);
      expect(paint(fallback,"road",x,z)).toBe(false);
    }
    expect(cast(scene,10,88).some(hit=>Math.abs(hit.point.y-CURB_HEIGHT)<.0001)).toBe(true);
    expect(paint(map,"sidewalk",10,88)).toBe(true);
    expect(paint(map,"road",10,88)).toBe(false);
    expect(paint(map,"sidewalk",3,-76)).toBe(false);
    expect(paint(map,"road",3,-76)).toBe(true);

    // Existing ground-level way out of nhà 59 reaches the original stop door-side,
    // without going through either shelter posts, the vendor stall, or a facade.
    const line=[[13.8,-11.25],[4.0,-11.25],[2.1,-10.9],[1.45,-10.9],[1.45,-2.0]];
    for(let i=1;i<line.length;i++){
      const [x0,z0]=line[i-1],[x1,z1]=line[i],n=Math.ceil(Math.hypot(x1-x0,z1-z0)/.14);
      for(let j=0;j<=n;j++){
        const x=x0+(x1-x0)*j/n, z=z0+(z1-z0)*j/n;
        expect([...street.solids,...house.solidsGround].some(b=>b.x0<x+.26&&b.x1>x-.26&&b.z0<z+.26&&b.z1>z-.26),
          `actual gate to stop at ${x},${z}`).toBe(false);
        expect(cast(scene,x,z).some(hit=>hit.point.y>=.158&&hit.point.y<=.180),
          `paving under gate to stop at ${x},${z}`).toBe(true);
      }
    }
    if(process.env.SCAMMAZE_LTT_NEARCORE_JSON){
      const view=map.neighborhood(20,-9,135);
      const stopBars=[oldScene,scene].map(root=>{
        const triangles:number[][][]=[];
        root.getObjectByName("ltt-native-paint")!.traverse(obj=>{
          if(!(obj instanceof THREE.Mesh))return;
          const g=obj.geometry,pts=g.getAttribute("position"),indices=g.index;
          const vertex=(i:number)=>new THREE.Vector3().fromBufferAttribute(pts,indices?indices.getX(i):i).applyMatrix4(obj.matrixWorld);
          for(let i=0;i+2<(indices?.count??pts.count);i+=3){
            const tri=[vertex(i),vertex(i+1),vertex(i+2)];
            if(tri.every(p=>Math.abs(p.y-.0055)<.00002&&p.z> -103&&p.z< -89))
              triangles.push(tri.map(p=>[p.x,p.z]));
          }
        });
        return triangles;
      });
      const profile=[oldScene,scene].map(root=>{
        const p=root.getObjectByName("ltt-native-pavement")!;
        return Array.from({length:361},(_,i)=>{
          const x=-15.4+i*.05;
          return [x,cast(p,x,-96)[0]?.point.y??-.001];
        });
      });
      writeFileSync(process.env.SCAMMAZE_LTT_NEARCORE_JSON,JSON.stringify({
        after:{road:[...view.road],sidewalk:[...view.sidewalk]},stopBars,profile,
        gateToStop:line, crossing:stopsData(),
      }));
    }
  },40_000);
});

function stopsData(){
  const graph=new SaigonRoadGraph();
  return ["LTT_M1_NB","LTT_M2_SB"].map(id=>graph.edges.get(id)!.end);
}
