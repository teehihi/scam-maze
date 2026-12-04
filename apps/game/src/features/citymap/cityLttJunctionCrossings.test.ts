import { writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { buildStreet } from "../testbus/openworld/simulation/street";
import { buildSaigonDistricts } from "../testbus/openworld/world/saigonDistricts";
import { WorldStreamer } from "../testbus/openworld/world/WorldStreamer";
import { CURB_HEIGHT } from "../testbus/openworld/simulation/boarding";
import { LTT_EAST_LANDING, LTT_EAST_RAMP_HALF, LTT_EAST_ZEBRAS, lttEastJunctionHeightFraction } from "../testbus/openworld/simulation/lttMidblockCrossing";
import { SaigonTrafficManager } from "../testbus/openworld/traffic";
import { OpenWorldEngine } from "../testbus/openworld/world/OpenWorldEngine";
import { BUS06_ROUTE_EDGES } from "../testbus/openworld/traffic/busCircuit";
import { buildSaigonLayout } from "./cityLayoutData";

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


const specs=[
  {crosswalk:"CW_LTT_32_EW",intersection:"J_LTT_32",incoming:"D32_W_WB",outgoing:"D32_W_EB",groundZ:-79},
  {crosswalk:"CW_LTT_DBP_EW",intersection:"J_LTT_DBP",incoming:"DBP_W_WB",outgoing:"DBP_W_EB",groundZ:-150},
] as const;
const build=(junctionCrossingRamps:boolean)=>{
  const scene=new THREE.Scene();
  const traffic=new SaigonTrafficManager();
  const street=buildStreet(scene,true,undefined,noop,traffic,{lttSouthSetback:true,thdLink:true,missionHouses:true,junctionCrossingRamps});
  const district=buildSaigonDistricts(scene,new WorldStreamer(),true,noop,traffic,undefined,{cityExpansion:true,horizon:false,deferOptionalLife:true,junctionCrossingRamps});
  scene.updateMatrixWorld(true);
  return {scene,street,district,traffic};
};
type Fixture=ReturnType<typeof build>;
const cast=(root:THREE.Object3D,x:number,z:number,y=.25)=>new THREE.Raycaster(
  new THREE.Vector3(x,y,z),new THREE.Vector3(0,-1,0),
).intersectObject(root,true);
const solver=Object.getOwnPropertyDescriptor(OpenWorldEngine.prototype,"getFloorHeight")!.value as
  (this:{cityExpansion:boolean;districts:Fixture["district"];cityPedestrianGround?:()=>undefined},x:number,z:number,curY:number)=>number;
const newFloor=(fixture:Fixture,x:number,z:number)=>solver.call({cityExpansion:true,districts:fixture.district},x,z,0);
const safeRound=(n:number)=>Math.round(n*100000)/100000;
const p=LTT_EAST_LANDING;

describe("native Lý Thái Tổ east T-junction landings",()=>{
  let before:Fixture, after:Fixture;
  beforeAll(()=>{
    vi.spyOn(THREE.FileLoader.prototype,"load").mockImplementation(function(this:THREE.FileLoader){return this;});
    vi.spyOn(HTMLCanvasElement.prototype,"getContext").mockImplementation(((kind:string)=>kind==="2d"?makeCanvasContext():null) as typeof HTMLCanvasElement.prototype.getContext);
    before=build(false);after=build(true);
  },60_000);
  afterAll(()=>{
    for(const f of [before,after]){f?.district.dispose();f?.street.dispose();}
    vi.restoreAllMocks();
  });
  it("replaces only the four curb lip pockets and matches real game feet and east-branch asphalt",()=>{
    const old=before.scene.getObjectByName("ltt-native-pavement")!;
    const live=after.scene.getObjectByName("ltt-native-pavement")!;
    const meshes=(root:THREE.Object3D)=>{let count=0;root.traverse(o=>{if(o instanceof THREE.Mesh)count++;});return count;};
    expect(meshes(live)).toBe(meshes(old));
    expect(meshes(after.scene.getObjectByName("SaigonOpenWorldDistricts")!)).toBe(meshes(before.scene.getObjectByName("SaigonOpenWorldDistricts")!));
    for(const j of LTT_EAST_ZEBRAS){
      for(const side of [-1,1])for(const lateral of [-.55,-.18,0,.18,.55])for(const inset of [.07,.44,1.13,1.61]){
        const x=p.x+lateral,z=j.z+side*(p.roadHalfWidth+inset);
        expect(cast(old,x,z)[0]?.point.y).toBeCloseTo(CURB_HEIGHT,4);
        expect(cast(live,x,z)[0]?.point.y).toBeCloseTo(newFloor(after,x,z),4);
      }
      for(const side of [-1,1]){
        const face=j.z+side*p.roadHalfWidth;
        expect(cast(live,p.x,face+side*.01)[0]?.point.y).toBeLessThan(.002);
        for(const x of [p.x-.53,p.x+.53]){
          const from=new THREE.Vector3(x,.04,face-side*.35);
          const faceRay=new THREE.Raycaster(from,new THREE.Vector3(0,0,side),0,.5);
          expect(faceRay.intersectObject(live,true).some(h=>Math.abs(h.point.z-face)<.0001)).toBe(true);
        }
        const lipRay=new THREE.Raycaster(new THREE.Vector3(p.x,.04,face-side*.35),new THREE.Vector3(0,0,side),0,.36);
        expect(lipRay.intersectObject(live,true)).toHaveLength(0);
        for(const x of [4.83,6.24]){
          const z=face+side*1.19;
          expect(cast(live,x,z)[0]?.point.y).toBeCloseTo(CURB_HEIGHT,4);
          expect(newFloor(after,x,z)).toBeCloseTo(CURB_HEIGHT,4);
        }
      }
      for(const x of [p.x,18,80,j.endX-.25])for(const d of [-5.7,-2.6,2.6,5.7]){
        expect(cast(after.scene,x,j.z+d,.007).some(hit=>Math.abs(hit.point.y-.002)<.00001)).toBe(true);
        expect(newFloor(after,x,j.z+d)).toBe(0);
      }
      expect(lttEastJunctionHeightFraction(j.endX+.01,j.z)).toBeUndefined();
    }
  },30_000);
  it("keeps a swept avatar clear on the 0.8m passage and preserves buildings, signals, bus lines and approach limits",()=>{
    expect(after.street.solids).toEqual(before.street.solids);
    expect(after.street.layoutSolids).toEqual(before.street.layoutSolids);
    expect(after.district.solids).toEqual(before.district.solids);
    const broad=after.street.layoutSolids.concat(after.district.solids).filter(b=>b.x1-b.x0>=3.5&&b.z1-b.z0>=3.5);
    const city=buildSaigonLayout(broad);
    const solids=[...after.street.solids,...after.district.solids,...city.buildings.filter(b=>!b.walkable)];
    const a=after.traffic.graph,b=before.traffic.graph;
    expect(Array.from(a.edges.values())).toEqual(Array.from(b.edges.values()));
    expect(Array.from(a.crosswalks.values())).toEqual(Array.from(b.crosswalks.values()));
    for (const id of BUS06_ROUTE_EDGES) expect(a.edges.get(id)).toEqual(b.edges.get(id));
    for(const [i,j] of LTT_EAST_ZEBRAS.entries()){
      const spec=specs[i],blockers=solids.filter(q=>q.x0<p.x+.45&&q.x1>p.x-.45&&q.z0<j.z+8&&q.z1>j.z-8);
      const stops=a.intersections.get(spec.intersection)!;
      expect(stops).toEqual(b.intersections.get(spec.intersection));
      const incoming=a.edges.get(spec.incoming)!.end,outgoing=a.edges.get(spec.outgoing)!.start;
      expect(incoming).toEqual({x:8.6,z:spec.groundZ});
      expect(incoming.x-(p.x+p.stripeHalfWidth)).toBeGreaterThan(1.3);
      expect(outgoing.x).toBe(8.6);
      expect(a.crosswalks.get(spec.crosswalk)).toMatchObject({a:{x:p.x,z:j.z+6.2},b:{x:p.x,z:j.z-6.2},halfWidth:1.6});
      const poles=(f:Fixture)=>f.scene.getObjectByName("signals-"+spec.intersection)!.children.map(o=>[o.name,o.position.toArray(),o.rotation.y]);
      expect(poles(after)).toEqual(poles(before));
      for(const x of [p.x-.12,p.x,p.x+.12])for(let k=0;k<=308;k++){
        const z=j.z+(k-154)*.05;
        expect(blockers.some(q=>q.x0<x+.26&&q.x1>x-.26&&q.z0<z+.26&&q.z1>z-.26),`avatar at ${x}, ${z}`).toBe(false);
        const y=newFloor(after,x,z);
        if(k>0)expect(Math.abs(y-newFloor(after,x,z-.05))).toBeLessThan(.006);
      }
    }
  });
  it("extends just the existing two crossings on verified asphalt, below the incoming vehicle stop",()=>{
    function trace(f:Fixture,j:typeof LTT_EAST_ZEBRAS[number],extended:boolean){
      const stripes:number[][]=[];
      for(let k=-5;k<=5;k++){
        const center=j.z+k*p.stripeSpacing;
        const dx=p.stripeHalfWidth;
        const [lo,hi]=[center-p.stripeDepth/2,center+p.stripeDepth/2];
        // Probe both long ends and the full width of the separately drawn stripe.
        for(const x of [p.x-dx+.015,p.x,p.x+dx-.015])for(const z of [lo+.01,center,hi-.01]){
          const hits=cast(f.scene,x,z,.010);
          expect(hits.some(h=>Math.abs(h.point.y-.002)<.00002)).toBe(true);
          expect(hits.some(h=>Math.abs(h.point.y-.009)<.00002)).toBe(extended||Math.abs(k)<=4);
        }
        if(extended||Math.abs(k)<=4)stripes.push([p.x-dx,p.x+dx,lo,hi]);
      }
      return stripes;
    }
    const audit=LTT_EAST_ZEBRAS.map((j,i)=>({
      ...j, x:p.x, incomingX:after.traffic.graph.edges.get(specs[i].incoming)!.end.x,
      pavement:[j.z-p.roadHalfWidth,j.z+p.roadHalfWidth],
      beforeStripes:trace(before,j,false),afterStripes:trace(after,j,true),
      oldAtFace:[-1,1].map(side=>cast(before.scene.getObjectByName("ltt-native-pavement")!,p.x,j.z+side*6.01)[0].point.y),
      afterAtFace:[-1,1].map(side=>cast(after.scene.getObjectByName("ltt-native-pavement")!,p.x,j.z+side*6.01)[0].point.y),
      landingX:[p.x-LTT_EAST_RAMP_HALF,p.x+LTT_EAST_RAMP_HALF],
      landingDepth:p.rampDepth, curb:CURB_HEIGHT, sweepingSamples:927,
      heightProfile:Array.from({length:309},(_,k)=>{
        const z=j.z+(k-154)*.05;
        return [safeRound(z),Math.abs(k*.05-7.7)<p.roadHalfWidth?0:CURB_HEIGHT,safeRound(newFloor(after,p.x,z))];
      }),
    }));
    if(process.env.SCAMMAZE_LTT_JUNCTION_JSON)writeFileSync(process.env.SCAMMAZE_LTT_JUNCTION_JSON,JSON.stringify(audit,null,2));
  },30_000);
});
