import * as T from "three";
import { expect,it } from "vitest";
import { findSeat } from "./vehicleCrew";

it("uses authored axle pivots rather than an instanced rear mesh under a front wheel",()=>{
  const host=new T.Group(), car=new T.Group();
  host.add(car);
  for(const [key,x,z] of [["FL",.8,1.73],["FR",-.8,1.73],["RL",.8,-1.47],["RR",-.8,-1.47]] as const){
    const wheel=new T.Group();
    wheel.name=`wheel_${key}`;
    wheel.position.set(x,.39,z);
    car.add(wheel);
    if(key.startsWith("F")){
      const sharedDraw=new T.Object3D();
      sharedDraw.name=`wheel_R${key[1]}_mesh`;
      wheel.add(sharedDraw);
    }
  }
  const steering=new T.Object3D();
  steering.name="steering_wheel";
  steering.position.set(.37,1.18,.48);
  car.add(steering);
  const seat=findSeat(host,car,"car");
  expect(seat?.forward.toArray()).toEqual([0,0,1]);
  expect(seat?.seatSurface.x).toBeCloseTo(.37);
  expect(seat?.seatSurface.z).toBeCloseTo(.04);
});
