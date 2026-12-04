import * as T from "three";
import { beforeAll,describe,expect,it } from "vitest";
import { CURB_HEIGHT } from "../testbus/openworld/simulation/boarding";
import { placeVehicleOnRoad } from "../testbus/openworld/traffic/vehicleDynamics";
import type { VehicleAgent } from "../testbus/openworld/traffic/types";
import { buildSaigonLayout } from "./cityLayoutData";
import type { City } from "./cityGen";
import { buildCitySurface, type CitySurface, type SurfacePoint } from "./citySurface";
import { THI_NGHE_DECK,planThiNgheBridgeMedian } from "./cityThiNgheBridge";
import { hasThiNgheGrade,splitThiNghePavement,thiNgheDeckGrade,thiNgheDeckSlope,
  thiNgheVehicleFloor,thiNgheWalkerFloor,THI_NGHE_GRADE_RADIUS } from "./cityThiNgheGrade";
import { applyThiNgheMarkingGrade,buildThiNgheGradeParts } from "./cityThiNgheGradeMesh";

describe("Saigon main runtime's fitted Thị Nghè grade",()=>{
  let city: City, surface:CitySurface;
  beforeAll(()=>{
    city=buildSaigonLayout([]);
    surface=buildCitySurface(city,{coreAttached:true});
  },30_000);
  it("has a symmetric 36 cm crest, 3.72% maximum and horizontal approaches",()=>{
    expect(hasThiNgheGrade(city)).toBe(true);
    expect(hasThiNgheGrade({...city,decks:[]})).toBe(false);
    expect(thiNgheDeckGrade(-300)).toBe(.36);
    expect(thiNgheDeckGrade(-315.2)).toBeCloseTo(0,12);
    expect(thiNgheDeckGrade(-284.8)).toBeCloseTo(0,12);
    expect(thiNgheDeckSlope(-315.2)).toBeCloseTo(0,12);
    expect(thiNgheDeckSlope(-284.8)).toBeCloseTo(0,12);
    expect(thiNgheDeckSlope(-300-THI_NGHE_GRADE_RADIUS/2)).toBeCloseTo(.0372,4);
    expect(thiNgheDeckSlope(-300+THI_NGHE_GRADE_RADIUS/2)).toBeCloseTo(-.0372,4);
    expect(thiNgheDeckGrade(-317)).toBe(0);
    expect(thiNgheDeckGrade(-282)).toBe(0);
  });
  it("walks on real bridge pavement in either direction without touching water or inheriting an invisible step",()=>{
    let last=0;
    for(let i=0;i<930;i++){
      const z=-323.24+i*.05, rise=thiNgheDeckGrade(z);
      const asphalt=thiNgheWalkerFloor(surface,554.5,z,CURB_HEIGHT)??CURB_HEIGHT;
      if(i)expect(Math.abs(asphalt-last)).toBeLessThan(.002);
      last=asphalt;
      if(Math.abs(z+300)<15.2){
        expect(asphalt).toBeCloseTo(.001+rise,10);
        for(const x of [548.6,571.4])expect(thiNgheWalkerFloor(surface,x,z)).toBe(CURB_HEIGHT+rise);
        expect(thiNgheWalkerFloor(surface,573.8,z)).toBeUndefined();
      }
    }
    expect(thiNgheWalkerFloor(surface,555,-319,undefined,false)).toBe(.001);
    expect(thiNgheWalkerFloor(surface,555,-282,undefined,false)).toBe(.001);
    expect(thiNgheWalkerFloor(surface,0,-300)).toBeUndefined();
  });
  it("cuts and drapes the original pavements without moving XZ, keeping <0.2 mm interpolation error",()=>{
    const poly:SurfacePoint[]=[[540,-319],[580,-319],[580,-280],[540,-280]];
    const pieces=splitThiNghePavement(poly)!;
    const area=(pts:readonly SurfacePoint[])=>Math.abs(pts.reduce((a,p,i)=>{
      const q=pts[(i+1)%pts.length];return a+p[0]*q[1]-p[1]*q[0];
    },0))*.5;
    expect(pieces.reduce((a,p)=>a+area(p.points),0)).toBeCloseTo(area(poly),8);
    for(const {points,raised} of pieces){
      if(!raised)continue;
      expect(points.every(([x])=>x>=THI_NGHE_DECK.x0&&x<=THI_NGHE_DECK.x1)).toBe(true);
      const z0=Math.min(...points.map(p=>p[1])),z1=Math.max(...points.map(p=>p[1]));
      if(z0>=-315.2&&z1<=-284.8){
        expect(z1-z0).toBeLessThan(.401);
        expect(Math.abs(thiNgheDeckGrade((z0+z1)/2)-(thiNgheDeckGrade(z0)+thiNgheDeckGrade(z1))*.5)).toBeLessThan(.0002);
      }
    }
    expect(splitThiNghePavement(poly.map(([x,z])=>[x-400,z]))).toBeUndefined();
  });
  it("raises the real-height continuous divider along its full 27.2m without missing faces",()=>{
    const divider=planThiNgheBridgeMedian(city)!;
    const cube=new T.BoxGeometry();
    const g=buildThiNgheGradeParts(cube,[{
      x:(divider.x0+divider.x1)/2,y:.115,z:(divider.z0+divider.z1)/2,
      sx:divider.x1-divider.x0,sy:.228,sz:divider.z1-divider.z0,color:"#eeeae2",
    }]);
    const mesh=new T.Mesh(g);
    for(let z=-313.54;z<-286.4;z+=.087){
      const hits=new T.Raycaster(new T.Vector3(560,1.1,z),new T.Vector3(0,-1,0)).intersectObject(mesh);
      expect(hits[0].point.y).toBeCloseTo(.229+thiNgheDeckGrade(z),3);
    }
    g.dispose();cube.dispose();for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material])material.dispose();
  });
  it("keeps both modeled axles on grade and resets fallback rigs, without changing XZ traffic",()=>{
    const root=new T.Group(),nose=new T.Vector3(),tail=new T.Vector3();
    const v={x:554.7,z:-308,yaw:0,wheelBase:3.4,rig:{root}} as VehicleAgent;
    for(const yaw of [0,Math.PI])for(let z=-320;z<-280;z+=.071){
      v.z=z;v.yaw=yaw;
      placeVehicleOnRoad(v,thiNgheVehicleFloor);
      root.updateMatrixWorld(true);
      for(const point of [nose.set(0,0,1.7),tail.set(0,0,-1.7)]){
        point.applyMatrix4(root.matrixWorld);
        expect(Math.abs(point.y-thiNgheDeckGrade(point.z))).toBeLessThan(.0001);
      }
      expect(v.x).toBe(554.7);expect(v.z).toBe(z);expect(v.yaw).toBe(yaw);
    }
    v.z=-307;placeVehicleOnRoad(v,thiNgheVehicleFloor);
    expect(Math.abs(root.rotation.x)).toBeGreaterThan(.035);
    placeVehicleOnRoad(v);
    expect(root.position.toArray()).toEqual([554.7,0,-307]);
    expect(root.rotation.x).toBe(0);
  });
  it("moves only height and Y slope on existing paint matrices",()=>{
    const scene=new T.Group(), mesh=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshLambertMaterial(),2);
    mesh.name="city-zebra-stripes";scene.add(mesh);
    const m=new T.Matrix4().makeTranslation(554,.022,-307);mesh.setMatrixAt(0,m);
    mesh.setMatrixAt(1,new T.Matrix4().makeTranslation(0,.022,-307));
    applyThiNgheMarkingGrade(scene);
    mesh.getMatrixAt(0,m);
    expect(m.elements[12]).toBe(554);expect(m.elements[14]).toBe(-307);
    expect(m.elements[13]).toBeCloseTo(.022+thiNgheDeckGrade(-307),7);
    expect(m.elements[9]).toBeCloseTo(thiNgheDeckSlope(-307),7);
    mesh.getMatrixAt(1,m);expect(m.elements[13]).toBeCloseTo(.022,7);
  });
});
