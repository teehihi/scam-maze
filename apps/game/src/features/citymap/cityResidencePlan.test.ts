import {describe,expect,it} from "vitest";
import {canStandInTower,ResidenceLift,RESIDENCE_LEVELS,RESIDENCE_UNITS,UNIT_DIMENSIONS,SUITE_LAYOUT,LOCAL_CABIN,LIFT_COP,STOREFRONTS,LOGGIA_DOOR,loggiaThreshold,stepLoggiaSlide,easeLoggiaSlide} from "./cityResidencePlan";

const [ground,middle,top,roof]=RESIDENCE_LEVELS;
const step=(lift:ResidenceLift,n:number)=>{for(let i=0;i<n;i++)lift.step(.05,true);};
describe("residential lift and navigation",()=>{
  it("calls a closed cab, holds for entry, and takes the player continuously between levels only after door close",()=>{
    const lift=new ResidenceLift();
    expect(lift.request(ground,false)).toBe(true);step(lift,30);
    expect(lift.door).toBe(1);
    expect(lift.request(top,true)).toBe(true);step(lift,8);
    expect(lift.y).toBe(ground.y);step(lift,38);
    expect(lift.door).toBe(0);expect(lift.y).toBeGreaterThan(ground.y);
    expect(lift.request(middle,false)).toBe(false);
    step(lift,180);
    expect(lift.floor).toBe(top);expect(lift.door).toBe(1);
    expect(lift.request(ground,true)).toBe(true);step(lift,210);
    expect(lift.floor).toBe(ground);expect(lift.door).toBe(1);
  });
  it("keeps the floor and cabin doors closed while the cabin appearance resolves",()=>{
    const lift=new ResidenceLift();
    lift.request(ground,false);
    for(let i=0;i<60;i++)lift.step(.05,false,false,true,false);
    expect(lift.mode).toBe("opening");
    expect(lift.door).toBe(0);
    expect(lift.request(middle,true)).toBe(false);
    step(lift,25);
    expect(lift.door).toBe(1);
    expect(lift.request(middle,true)).toBe(true);
  });
  it("holds closed at the intended floor only while the destination is still being prepared",()=>{
    const lift=new ResidenceLift();
    lift.request(ground,false);step(lift,30);
    expect(lift.request(middle,true)).toBe(true);
    for(let i=0;i<240;i++)lift.step(.05,true,false,false);
    expect(lift.y).toBe(middle.y);
    expect(lift.floor).toBe(ground);
    expect(lift.waitingForDestination).toBe(true);
    expect(lift.door).toBe(0);
    expect(lift.rider).toBe(true);
    expect(lift.request(roof,true)).toBe(false);
    lift.step(.05,true,false,true);
    expect(lift.floor).toBe(middle);
    expect(lift.mode).toBe("opening");
    expect(lift.waitingForDestination).toBe(false);
    step(lift,20);
    expect(lift.door).toBe(1);
  });
  it("does not add travel time when the landing is ready before reaching the floor",()=>{
    const ready = new ResidenceLift(), delayed = new ResidenceLift();
    for(const lift of [ready,delayed]){
      lift.request(ground,false);step(lift,30);lift.request(middle,true);
    }
    for(let i=0;i<140;i++){
      ready.step(.05,true);
      delayed.step(.05,true,false,i>=35);
      expect(delayed.y).toBe(ready.y);
      expect(delayed.door).toBe(ready.door);
    }
    expect(delayed.mode).toBe("open");
  });
  it("aligns each reachable physical control with exactly one playable level",()=>{
    expect(LIFT_COP.map(c=>c.id).sort((a,b)=>a-b)).toEqual(RESIDENCE_LEVELS.map(f=>f.id));
    expect(new Set(LIFT_COP.map(c=>c.y)).size).toBe(4);
    for(const c of LIFT_COP){
      expect(c.x).toBeGreaterThan(LOCAL_CABIN.x0);
      expect(c.x).toBeLessThan(LOCAL_CABIN.x1);
      expect(c.z).toBeGreaterThan(LOCAL_CABIN.z0);
      expect(c.z).toBeLessThan(-2.8);
    }
  });
  it("reopens for someone straddling the doors before departure",()=>{
    const l=new ResidenceLift();l.request(ground,false);step(l,30);l.request(top,true);
    l.step(.05,true,true);step(l,30);expect(l.floor).toBe(ground);expect(l.mode).toBe("open");
  });
  it("uses the door opening, not a whole floor collision box",()=>{
    const shut={ flatOpen:false,liftOpen:false,insideLift:false};
    expect(canStandInTower(ground,0,17.7,shut)).toBe(true);
    expect(canStandInTower(ground,11.9,11.4,shut)).toBe(false);
    expect(canStandInTower(middle,8.4,4.74,shut)).toBe(false);
    expect(canStandInTower(middle,8.4,4.74,{...shut,flatOpen:true})).toBe(true);
    expect(canStandInTower(middle,0,.01,shut)).toBe(false);
    expect(canStandInTower(middle,0,.01,{...shut,liftOpen:true})).toBe(true);
    expect(canStandInTower(roof,0,-10,shut)).toBe(false);
    expect(canStandInTower(roof,-15.4,9,shut)).toBe(false);
  });
  it("gives the plan four working, separately locked homes and a real circulation core",()=>{
    expect(RESIDENCE_UNITS).toHaveLength(4);
    expect((UNIT_DIMENSIONS.x1-UNIT_DIMENSIONS.x0)*(UNIT_DIMENSIONS.z1-UNIT_DIMENSIONS.z0)).toBeCloseTo(116.95,0);
    for(const u of RESIDENCE_UNITS) {
      const a=8.48*u.side, b=4.74*u.bank;
      expect(canStandInTower(middle,a,b,{liftOpen:false,insideLift:false})).toBe(false);
      expect(canStandInTower(middle,a,b,{liftOpen:false,insideLift:false,flatDoors:{[u.id]:true}})).toBe(true);
      expect(canStandInTower(middle,12.35*u.side,15.55*u.bank,{liftOpen:false,insideLift:false,balconyOpen:{[u.id]:false}})).toBe(false);
      expect(canStandInTower(middle,12.35*u.side,15.55*u.bank,{liftOpen:false,insideLift:false,balconyOpen:{[u.id]:true}})).toBe(true);
      expect(canStandInTower(middle,9.25*u.side,14*u.bank,{liftOpen:false,insideLift:false})).toBe(true);
    }
  });

  it("keeps the furnished kitchen, bedroom and loggia reachable without walking through seating",()=>{
    for(const level of [middle,top])for(const unit of RESIDENCE_UNITS) {
      const options={liftOpen:false,insideLift:false,flatDoors:{[unit.id]:true},balconyOpen:{[unit.id]:true}};
      const stand=(x:number,z:number)=>canStandInTower(level,x*unit.side,z*unit.bank,options);
      for(const item of [SUITE_LAYOUT.sofa,SUITE_LAYOUT.dining,SUITE_LAYOUT.armchair, ...SUITE_LAYOUT.chairs]){
        expect(stand(item.x,item.z)).toBe(false);
      }
      for(const route of [
        [[8.45,4.64],[8.45,8.76],[9.05,9.38],[9.10,13.90]],
        [[8.45,5.95],[11.6,5.95]],
        [[8.45,8.76],[9.77,9.15],[9.89,11.65],[10.61,11.65],[10.61,12.20],[12.37,12.30],[12.37,15.9]],
      ]) for(let i=1;i<route.length;i++){
        const [x0,z0]=route[i-1]!,[x1,z1]=route[i]!;
        const steps=Math.ceil(Math.hypot(x1-x0,z1-z0)/.1);
        for(let j=0;j<=steps;j++){
          const x=x0+(x1-x0)*j/steps,z=z0+(z1-z0)*j/steps;
          expect(stand(x,z),`apartment ${unit.id}, level ${level.id}, (${x.toFixed(2)},${z.toFixed(2)})`).toBe(true);
        }
      }
    }
  });

  it("keeps the redesigned reception and waiting area solid but the lift route clear",()=>{
    const shut={liftOpen:false,insideLift:false};
    for(let z=.48;z<18.0;z+=.4) expect(canStandInTower(ground,0,z,shut)).toBe(true);
    for(const [x,z] of [[7.35,6.05],[-8.06,8.62],[-6.44,8.63],[-5.2,10.27],[4.39,5.50],[-9.77,11.45]]) {
      expect(canStandInTower(ground,x,z,shut)).toBe(false);
    }
    expect(canStandInTower(ground,0,-.12,shut)).toBe(false);
    expect(canStandInTower(ground,0,-.12,{...shut,liftOpen:true})).toBe(true);
  });

  it("keeps each shophouse independent, with an openable entrance and unblocked central lobby",()=>{
    for(const s of STOREFRONTS) {
      const x=s.side*s.center;
      expect(canStandInTower(ground,x,17.49,{liftOpen:false,insideLift:false})).toBe(false);
      expect(canStandInTower(ground,x,17.49,{liftOpen:false,insideLift:false,shopOpen:{[s.id]:true}})).toBe(true);
      expect(canStandInTower(ground,x,14.61,{liftOpen:false,insideLift:false})).toBe(true);
      expect(canStandInTower(ground,x,12.62,{liftOpen:false,insideLift:false})).toBe(false);
    }
    expect(canStandInTower(ground,0,17.8,{liftOpen:false,insideLift:false})).toBe(true);
  });

  it("keeps the slider closed until its moving leaf really clears the walkable gap",()=>{
    const x=LOGGIA_DOOR.center,z=LOGGIA_DOOR.z;
    for(const u of RESIDENCE_UNITS) {
      const stand=(amount:number)=>canStandInTower(top,x*u.side,z*u.bank,{
        liftOpen:false,insideLift:false,balconySlides:{[u.id]:amount},
      });
      expect(stand(.42)).toBe(false);
      expect(stand(.92)).toBe(true);
      expect(canStandInTower(top,x*u.side,17.05*u.bank,{liftOpen:false,insideLift:false})).toBe(false);
    }
    expect(loggiaThreshold(x,z)).toBe(true);
    expect(loggiaThreshold(x,z+.65)).toBe(false);
    let value=0;
    for(let i=0;i<16;i++)value=stepLoggiaSlide(value,true,.05);
    expect(easeLoggiaSlide(value)).toBe(1);
  });

});
