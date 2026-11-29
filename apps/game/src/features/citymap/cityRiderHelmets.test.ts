import * as T from "three";
import { describe, expect, it } from "vitest";
import { createCityHalfHelmet, createCityHelmetChinstrap, fitCityHelmetChin } from "./cityHalfHelmetModel";
import { cityRiderHelmetHead, CITY_RIDER_HELMET, mountCityRiderHelmets } from "./cityRiderHelmets";

function agent(id:string, category:"moto"|"car"="moto", name="mixamorigHead") {
  const root=new T.Group(), chassis=new T.Group(), crew=new T.Group(), head=new T.Bone();
  root.add(chassis);chassis.add(crew);crew.name="VehicleCrew";crew.add(head);head.name=name;
  return { id,category,rig:{root,chassis,wheels:[],wheelRadius:.25},head };
}

describe("Saigon rider helmet eligibility",()=>{
  it("finds an ordinary motorbike rider's head bone but ignores drivers",()=>{
    const bike=agent("CITY-MOTO", "moto","head");
    expect(cityRiderHelmetHead(bike)?.head).toBe(bike.head);
    expect(cityRiderHelmetHead(agent("CITY-CAR","car"))).toBeNull();
  });
  it("preserves Grab, Long Q9 and Báo Thủ and never adds a second helmet",()=>{
    for(const id of ["GRAB_3","DIST_LONG_Q9","BAOTHU","bao-thu","NINJA_BLACK"]){
      expect(cityRiderHelmetHead(agent(id))).toBeNull();
    }
    const bike=agent("CITY-MOTO");
    for(const name of ["MotorbikeHelmet",CITY_RIDER_HELMET]){
      const existing=new T.Mesh();existing.name=name;bike.head.add(existing);
      expect(cityRiderHelmetHead(bike)).toBeNull();
      existing.removeFromParent();
    }
    bike.rig.chassis.clear();
    expect(cityRiderHelmetHead(bike)).toBeNull();
  });
});

it("fits all streamed ordinary riders regardless of camera distance, without duplicating hats",()=>{
  const fleet=Array.from({length:14},(_,i)=>({...agent(`MOTO-${i}`),x:500+i,z:300}));
  const hair=new T.Mesh();hair.name="Asset_hair_hair_short02";fleet[0].head.add(hair);
  const mount=mountCityRiderHelmets(fleet as unknown as Parameters<typeof mountCityRiderHelmets>[0]);
  for(let i=0;i<9;i++)mount.update(.1);
  expect(fleet.every(unit=>unit.head.children.filter(c=>c.name===CITY_RIDER_HELMET).length===1)).toBe(true);
  expect(hair.visible).toBe(false);
  mount.dispose();
  expect(hair.visible).toBe(true);
  expect(fleet.every(unit=>!unit.head.children.some(c=>c.name===CITY_RIDER_HELMET))).toBe(true);
});

it("uses a compact shell with optional short peak",()=>{
  const plain=createCityHalfHelmet("#333333",false), visor=createCityHalfHelmet("#ffffff",true);
  plain.computeBoundingBox();visor.computeBoundingBox();
  expect(plain.boundingBox!.max.y).toBeLessThan(.125);
  expect(visor.boundingBox!.max.z-plain.boundingBox!.max.z).toBeGreaterThan(.018);
  expect(visor.boundingBox!.max.z).toBeLessThan(.19);
  plain.dispose();visor.dispose();
});


it("puts the webbing under a measured jaw instead of across the mouth",()=>{
  const jaw=new T.Vector3(0,-.035,.080);
  const mouth=new T.Vector3(0,.038,.109);
  const neck=new T.Vector3(0,-.115,-.025);
  const fitted=fitCityHelmetChin([jaw,mouth,neck],.177,-.003);
  expect(fitted.y).toBeLessThan(jaw.y);
  expect(fitted.z).toBeLessThan(jaw.z);
  const strap=createCityHelmetChinstrap(0,.082,-.004,1,1,fitted);
  strap.computeBoundingBox();
  expect(strap.boundingBox!.min.y).toBeLessThan(jaw.y);
  strap.dispose();
});
