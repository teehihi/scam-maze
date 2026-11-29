import * as T from "three";
import { describe, expect, it } from "vitest";
import { cityRiderHelmetHead, CITY_RIDER_HELMET } from "./cityRiderHelmets";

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
    for(const id of ["GRAB_3","DIST_LONG_Q9","BAOTHU","bao-thu"]){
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
