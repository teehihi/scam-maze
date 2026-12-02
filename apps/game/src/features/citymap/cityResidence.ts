import { openResidenceLiftSelector } from "./cityResidenceLiftSelector";
import type { StageCityAsset } from "./cityAssetReveal";
import { createResidenceSuiteAssets } from "./cityResidenceSuiteAssets";
import { prepareResidenceAmenities } from "./cityResidenceAmenities";
import { garageCheckpoint, garageCollision, garageFloorAt } from "./cityResidenceAmenitiesPlan";
import { createResidenceLobbyPeople } from "./cityResidenceLobbyPeople";
import { createResidenceLobby } from "./cityResidenceLobby";
import { createResidencePlants } from "./cityResidencePlants";
import * as T from "three";
import { i18n } from "../../i18n";
import type { OpenWorldEngine } from "../testbus/openworld/world/OpenWorldEngine";
import type { CityRect } from "./cityGen";
import { GATE, BATHROOM_DOOR, bathroomDoorBlocks, LOCAL_CABIN, LIFT_COP, AUTHORED_LIFT_COP, RESIDENCE_LEVELS, RESIDENCE_TOWERS, RESIDENCE_UNITS, STOREFRONTS, UNIT_LAMP, LOGGIA_DOOR, easeLoggiaSlide, loggiaThreshold, stepLoggiaSlide, ResidenceLift, canStandInTower, isIn, levelAt, unitAt, type Level, type ResidenceUnitId } from "./cityResidencePlan";
import { mountTower, mountResidenceGround, residenceMaterials } from "./cityResidenceVisual";
import { createResidenceFixtureAssets } from "./cityResidenceFixtureAssets";
import { prepareResidencePark } from "./cityResidencePark";
import { residencePlazaSeatAt } from "./cityResidencePlazaBenches";
import { mountResidenceGate, RESIDENCE_GUARD_POINT, RESIDENCE_GATE_BOOTH } from "./cityResidenceGate";

const copy = (vi:string,en:string) => i18n.language === "vi" ? vi : en;
const LEVEL_LABEL = (id:number) => id===1 ? copy("Tầng trệt","Ground floor") : id===25 ? copy("Sân thượng","Roof terrace") : copy(`Tầng ${id}`,`Level ${id}`);

interface ApartmentState { door:boolean; lamp:boolean; balcony:boolean; balconySlide:number; bathOpen:boolean; bathAngle:number }
interface Target {x:number;y:number;z:number;text:string;run:()=>void}

function closestFacing(targets:Target[],feet:T.Vector3,yaw:number,pitch:number) {
  const direction = { x:-Math.sin(yaw)*Math.cos(pitch), y:Math.sin(pitch), z:-Math.cos(yaw)*Math.cos(pitch) };
  let best:Target|undefined, score=Infinity;
  for(const t of targets) {
    const a=t.x-feet.x,b=t.y-feet.y-1.62,c=t.z-feet.z;
    const d=Math.hypot(a,b,c);
    if(d>2.6||d<.001) continue;
    const dot=(a*direction.x+b*direction.y+c*direction.z)/d;
    if(dot<.39) continue;
    const rank=(1-dot)*3+d*.11;
    if(rank<score) {score=rank;best=t;}
  }
  return best;
}

export function mountCityResidence(parent:T.Object3D, parcel:CityRect, software:boolean, register:(r:CityRect)=>void, stage?:StageCityAsset, lowPoolDetail=false) {
  const work=buildCityResidenceStages(parent,parcel,software,register,stage,lowPoolDetail);
  for(;;){
    const step=work.next();
    if(step.done)return step.value;
  }
}

/** Coalesce cheap sections into one frame, but stop after an already completed section spends the build budget. */
const RESIDENCE_BUILD_SLICE_MS = 8;
export function* prepareCityResidence(parent:T.Object3D, parcel:CityRect, software:boolean, register:(r:CityRect)=>void, stage?:StageCityAsset, lowPoolDetail=false) {
  const sections=buildCityResidenceStages(parent,parcel,software,register,stage,lowPoolDetail);
  let completed=false;
  try {
    let started=performance.now();
    for(;;){
      const section=sections.next();
      if(section.done){completed=true;return section.value;}
      if(performance.now()-started>=RESIDENCE_BUILD_SLICE_MS){
        yield;
        started=performance.now();
      }
    }
  } finally {
    if(!completed)sections.return(undefined as never);
  }
}

function* buildCityResidenceStages(parent:T.Object3D, parcel:CityRect, software:boolean, register:(r:CityRect)=>void, stage?:StageCityAsset, lowPoolDetail=false) {
  const root=new T.Group();root.name="saigon-song-xanh-residences";
  parent.add(root);
  const pendingCleanup: (()=>void)[]=[];
  let transferred=false;
  try {
  const m=residenceMaterials(software);
  pendingCleanup.push(()=>{m.cabWall.map?.dispose();m.cabWall.dispose();m.cabFloor.map?.dispose();m.cabFloor.normalMap?.dispose();m.cabFloor.dispose();});
  yield;
  const plants=createResidencePlants(root,stage);
  const lobby=createResidenceLobby(root,stage);
  pendingCleanup.push(()=>lobby.dispose());
  const suiteAssets=createResidenceSuiteAssets(root,stage);
  pendingCleanup.push(()=>suiteAssets.dispose());
  const fixtures=createResidenceFixtureAssets(root,stage);
  pendingCleanup.push(()=>fixtures.dispose());
  type TowerSpec=(typeof RESIDENCE_TOWERS)[number];
  const makeTower=(spec:TowerSpec)=>({
    spec, view:mountTower(root,spec,m,software,plants.place,lobby.register,suiteAssets.populate,fixtures),
    lift:new ResidenceLift(),
    apartments: new Map([12,24].map(level=>[level,Object.fromEntries(RESIDENCE_UNITS.map(u=>
      [u.id,{door:false,lamp:true,balcony:false,balconySlide:0,bathOpen:false,bathAngle:0}])) as Record<ResidenceUnitId,ApartmentState>])) ,
    shops:{} as Record<string,boolean>,
    lastDisplay:"",
  });
  const towers: ReturnType<typeof makeTower>[]=[];
  for(const spec of RESIDENCE_TOWERS){
    towers.push(makeTower(spec));
    yield;
  }
  const lobbyPeople=createResidenceLobbyPeople(software);
  pendingCleanup.push(()=>lobbyPeople.dispose());
  const lobbyResidents=new Set<typeof towers[number]>();
  let activeSelector:{tower:typeof towers[number];close:()=>void}|undefined;
  function openFloorSelector(t:typeof towers[number]) {
    if(activeSelector)return;
    const close=openResidenceLiftSelector({
      current:t.lift.floor,
      title:copy("Chọn tầng","Select a floor"),
      hint:copy("↑ / ↓ Chọn   ·   Enter Xác nhận   ·   Esc Đóng","↑ / ↓ Select   ·   Enter Confirm   ·   Esc Close"),
      currentLabel:copy("Hiện tại","Current"),
      label:f=>LEVEL_LABEL(f.id),
      onSelect:f=>{
        if(!t.lift.request(f,true))return false;
        if(f.id!==t.lift.floor.id&&(f.id===12||f.id===24))suiteAssets.prefetch();
        return true;
      },
      onClose:()=>{activeSelector=undefined;},
    });
    activeSelector={tower:t,close};
  }
  // Shared lights only; place them at actual openings/fixtures inside the active suite.
  const indoorFill=new T.PointLight("#fff1df",0,17,2);
  indoorFill.name="residence-indoor-fill";indoorFill.visible=false;
  const suiteCeilingFill=new T.PointLight("#fff1dc",0,8.5,2);
  suiteCeilingFill.name="residence-suite-fixed-ceiling-fill";
  suiteCeilingFill.visible=false;
  root.add(indoorFill,suiteCeilingFill);
  const park=yield* prepareResidencePark(root,software,register,stage);
  pendingCleanup.push(()=>park.dispose());
  yield;
  const gate=mountResidenceGate(root,parcel,software);
  const pathLights=mountResidenceGround(root,parcel,m,software,register);
  yield;
  const amenities=yield* prepareResidenceAmenities(root,parcel,m,software,plants.place,register,stage,lowPoolDetail);
  pendingCleanup.push(()=>amenities.dispose());
  yield;
  let gateOpen=false, gateMove=0, gateHold=0;
  const fences: CityRect[] = [
    {x0:parcel.x0+.86,x1:GATE.x-GATE.halfWidth,z0:GATE.z-.09,z1:GATE.z+.09},
    {x0:GATE.x+GATE.halfWidth,x1:parcel.x1-.86,z0:GATE.z-.09,z1:GATE.z+.09},
    {x0:parcel.x0+.86,x1:parcel.x0+1.14,z0:GATE.z,z1:parcel.z1-.86},
    {x0:parcel.x1-1.14,x1:parcel.x1-.86,z0:GATE.z,z1:parcel.z1-.86},
    {x0:parcel.x0+.86,x1:parcel.x1-.86,z0:parcel.z1-1.14,z1:parcel.z1-.86},
    {x0:189.75,x1:190.63,z0:16,z1:18.23},{x0:197.87,x1:198.75,z0:16,z1:18.23},
    RESIDENCE_GATE_BOOTH,
  ];
  fences.forEach(register);
  // Traffic and exterior crowds treat the towers as solid footprints. The player's optional
  // interior controller above these bounds owns the real doors and floor-by-floor movement.
  for(const {spec:{x,z}} of towers) register({x0:x-16,x1:x+16,z0:z-17.5,z1:z+17.5});
  const gateBarrier:CityRect = {x0:GATE.x-GATE.halfWidth,x1:GATE.x+GATE.halfWidth,z0:GATE.z-.10,z1:GATE.z+.10};
  const cabinAt = (x:number,z:number) => LOCAL_CABIN.x0+.18<x && x<LOCAL_CABIN.x1-.18 && LOCAL_CABIN.z0+.16<z && z<-.54;
  const structureAt=(x:number,z:number,padding=0)=>towers.find(t=>
    Math.abs(x-t.spec.x)<=16.04+padding && Math.abs(z-t.spec.z)<=17.55+padding);
  const towerLayer = (t:typeof towers[number],level:Level,x:number,z:number) => {
    const cab = cabinAt(x,z);
    const a=t.apartments.get(level.id);

    if(level.id===25&&z<-.24&&z>-4.0&&Math.abs(x)<1.98&&!cab&&
      !(Math.abs(x)<.9&&Math.abs(level.y-t.lift.y)<.05&&t.lift.door>.91)) return false;
    return canStandInTower(level,x,z,{
      flatDoors:a ? Object.fromEntries(RESIDENCE_UNITS.map(u=>[u.id,a[u.id].door])) : undefined,
      balconySlides:a ? Object.fromEntries(RESIDENCE_UNITS.map(u=>[u.id,easeLoggiaSlide(a[u.id].balconySlide)])) : undefined,
      bathroomDoorAngles:a ? Object.fromEntries(RESIDENCE_UNITS.map(u=>[u.id,a[u.id].bathAngle])) : undefined,
      liftOpen:Math.abs(level.y-t.lift.y)<.035 && t.lift.door>.895,
      insideLift:cab && Math.abs(level.y-t.lift.y)<.035,
      shopOpen:t.shops,
    });
  };
  const nearGate = (x:number,z:number)=>Math.abs(x-GATE.x)<GATE.halfWidth+.42&&Math.abs(z-GATE.z)<.65;
  const tryOpen = ()=>{gateHold=22;gateOpen=true;};
  function targets(feet:T.Vector3):Target[] {
    const res:Target[]=[];
    const t=structureAt(feet.x,feet.z,2.6), level=levelAt(feet.y);
    if(!t || !level) {
      if(feet.y>1) return res;
      if(Math.hypot(feet.x-GATE.x,feet.z-GATE.z)<4) {
        res.push({x:GATE.x,y:1.36,z:GATE.z,text:gateOpen?copy("Cổng đang mở","Gate is open"):copy("[E] Nhờ bảo vệ mở cổng","[E] Ask security to open the gate"),run:tryOpen});
      }
      res.push({x:RESIDENCE_GUARD_POINT.x,y:1.61,z:RESIDENCE_GUARD_POINT.z,
        text:copy("[E] Bảo vệ · Mở cổng","[E] Security · Open the gate"),run:tryOpen});
      return res;
    }
    const x=feet.x-t.spec.x,z=feet.z-t.spec.z,y=level.y;
    const target=(a:number,b:number,c:number,text:string,run:()=>void)=>res.push({x:t.spec.x+a,y:y+b,z:t.spec.z+c,text,run});
    if (t.lift.rider && (t.lift.mode==="travel"||t.lift.mode==="closing")) return res;
    if(cabinAt(x,z)&&Math.abs(t.lift.y-y)<.035) {
      if(t.lift.mode==="open") {
        const panel=t.view.hasAuthoredLift()?AUTHORED_LIFT_COP:LIFT_COP;
        // All physical buttons share the same action. The player aims at the panel,
        // then chooses a floor in a legible overlay instead of aiming at tiny buttons.
        for(const p of panel)target(p.x,p.y,p.z,copy("[Click / E] Chọn tầng","[Click / E] Select a floor"),()=>openFloorSelector(t));
      }
    } else if (z>=.05) {
      const status=t.lift.mode==="travel" ? copy("Thang máy đang tới","Elevator arriving")
        : t.lift.mode==="opening"&&!t.view.elevatorAppearanceSettled() ? copy("Đang chuẩn bị cabin…","Preparing the cabin…")
        : t.lift.floor.id===level.id && t.lift.door>.89 ? copy("Thang máy · Mời vào","Elevator · Enter the cab")
        : copy("[E] Gọi thang máy","[E] Call elevator");
      target(1.93,1.29,.27,status,()=>t.lift.request(level,false));
      target(.02,1.45,.075,status,()=>t.lift.request(level,false));
    }
    if(level.id===1) for(const store of STOREFRONTS) {
      const sx=store.center*store.side;
      const name=copy(store.vi,store.en);
      target(sx,1.24,17.55,t.shops[store.id]?copy(`[E] Đóng cửa · ${name}`,`[E] Close · ${name}`):
        copy(`[E] Mở cửa · ${name}`,`[E] Open · ${name}`),()=>{
        if(!t.shops[store.id]||Math.abs(x-sx)>.67||Math.abs(z-17.5)>.39)
          t.shops[store.id]=!t.shops[store.id];
      });
    }
    const a=t.apartments.get(level.id);
    if(a) for(const u of RESIDENCE_UNITS) {
      const s=a[u.id], ux=x*u.side, uz=z*u.bank;
      target(8.43*u.side,1.22,4.78*u.bank,s.door?copy(`[E] Đóng cửa căn ${level.id}${u.id}`,`[E] Close apartment ${level.id}${u.id}`):
        copy(`[E] Mở cửa căn ${level.id}${u.id}`,`[E] Open apartment ${level.id}${u.id}`),
        ()=>{if(!s.door||ux<7.59||ux>9.31||Math.abs(uz-4.77)>.37) s.door=!s.door;});
      if(ux>10.4&&ux<15.2&&uz>5.3&&uz<8.5){
        const {x:bx,z:bz,width}=BATHROOM_DOOR;
        const open=s.bathOpen;
        const targetX=bx+Math.sin(s.bathAngle)*(width-.12);
        const targetZ=bz+Math.cos(s.bathAngle)*(width-.12);
        target(targetX*u.side,1.10,targetZ*u.bank,open?copy("[E] Đóng cửa phòng tắm","[E] Close bathroom door"):
          copy("[E] Mở cửa phòng tắm","[E] Open bathroom door"),()=>{s.bathOpen=!s.bathOpen;});
      }
      if(ux>5.56&&uz>4.85){
        target(UNIT_LAMP.x*u.side,1.24,UNIT_LAMP.z*u.bank,s.lamp?copy("[E] Tắt đèn","[E] Turn off lamp"):copy("[E] Bật đèn","[E] Turn on lamp"),()=>{s.lamp=!s.lamp;});
        target(LOGGIA_DOOR.center*u.side,1.16,LOGGIA_DOOR.z*u.bank,s.balcony?copy("[E] Đóng cửa ban công","[E] Close balcony door"):copy("[E] Mở cửa ban công","[E] Open balcony door"),
          ()=>{if(!s.balcony||!loggiaThreshold(ux,uz)) s.balcony=!s.balcony;});
      }
    }
    return res;
  }

  const hooks:NonNullable<OpenWorldEngine["cityStructure"]> = {
    benchAt: residencePlazaSeatAt,
    floorAt(x,z,y) {
      const garage=garageFloorAt(x,z,y);
      if(garage!==undefined) return garage;
      const t=structureAt(x,z,.28);
      if(!t) return;
      if(t.lift.rider && cabinAt(x-t.spec.x,z-t.spec.z)) return t.lift.y;
      return levelAt(y)?.y;
    },
    resolve(nx,nz,feet) {
      const garage=garageCollision(nx,nz,feet);
      if(garage) return garage;
      if(feet.y<1 && gateMove<.91 && isIn(gateBarrier,nx,nz,.265))
        return {x:nx,z:feet.z};
      const t=structureAt(feet.x,feet.z,1.3)??structureAt(nx,nz,1.3);
      if(!t) return;
      const x=feet.x-t.spec.x,z=feet.z-t.spec.z;
      if(t.lift.rider && (t.lift.mode==="travel"||t.lift.mode==="closing")) return {x:feet.x,z:feet.z};
      const l=levelAt(feet.y);
      if(!l) return {x:feet.x,z:feet.z};
      const allow=(a:number,b:number)=> {
        if(l.id===1&&(Math.abs(a)>16.30 || Math.abs(b)>17.76)) return true;
        return towerLayer(t,l,a,b);
      };
      const ax=nx-t.spec.x, az=nz-t.spec.z;
      const rx=allow(ax,z)?ax:x, rz=allow(rx,az)?az:z;
      return {x:rx+t.spec.x,z:rz+t.spec.z};
    },
    step(dt,feet) {
      const d=Math.min(.05,Math.max(0,dt));
      if (gateOpen) {
        gateHold-=d;
        if (gateHold<=0 && !nearGate(feet.x,feet.z)) gateOpen=false;
      } else if (nearGate(feet.x,feet.z)&&gateMove>.7) {
        gateOpen=true;gateHold=2;
      }
      gateMove=T.MathUtils.clamp(gateMove+(gateOpen?d:-d)/1.15,0,1);
      for(const t of towers) {
        const x=feet.x-t.spec.x,z=feet.z-t.spec.z;
        const sameY=Math.abs(feet.y-t.lift.y)<.38;
        const cab=cabinAt(x,z), occupied=sameY&&cab;
        if(activeSelector?.tower===t && (!occupied || t.lift.mode!=="open"))activeSelector.close();
        const threshold=sameY&&Math.abs(x)<1&&z>=-.57&&z<.43;
        const riding=t.lift.rider&&cab;
        const destinationReady = !riding || t.view.interior.has(t.lift.destination.id);
        const cabinReady=t.lift.mode!=="opening" || t.view.elevatorAppearanceSettled(true);
        t.lift.step(d,occupied,threshold,destinationReady,cabinReady);
        if(riding) feet.y=t.lift.y;
        const current=levelAt(feet.y)?.id;
        for(const [floor,apt] of t.apartments) for(const u of RESIDENCE_UNITS) {
          const state=apt[u.id], occupied=current===floor&&loggiaThreshold(x*u.side,z*u.bank);
          if(!state.balcony && state.balconySlide>0 && occupied) state.balcony=true;
          state.balconySlide=stepLoggiaSlide(state.balconySlide,state.balcony,d);
          const want=state.bathOpen?BATHROOM_DOOR.maxAngle:0;
          if(state.bathAngle!==want){
            const next=T.MathUtils.damp(state.bathAngle,want,10,d);
            if(current!==floor||!bathroomDoorBlocks(x*u.side,z*u.bank,next))
              state.bathAngle=Math.abs(next-want)<.001?want:next;
          }
        }
      }
    },
    prompt(feet,yaw,pitch) {
      const t=structureAt(feet.x,feet.z,.35);
      if(t?.lift.rider && cabinAt(feet.x-t.spec.x,feet.z-t.spec.z) &&
        (t.lift.mode==="travel" || t.lift.mode==="closing")) return t.lift.waitingForDestination
          ? copy("Đang chuẩn bị tầng…","Preparing the landing…")
          : copy("Đang di chuyển…","Elevator in motion…");
      return closestFacing(targets(feet),feet,yaw,pitch)?.text;
    },
    interact(feet,yaw,pitch) {
      if(activeSelector)return true;
      const q=closestFacing(targets(feet),feet,yaw,pitch);
      q?.run();
      return Boolean(q);
    },
    checkpoint(x,y,z) {
      const garage=garageCheckpoint(x,y,z);
      if(garage!==undefined) return garage;
      const t=structureAt(x,z);
      if(!t) return;
      const a=x-t.spec.x,b=z-t.spec.z,l=levelAt(y);
      if(!l || Math.abs(y-l.y)>.23 || isIn(LOCAL_CABIN,a,b,.2)) return false;
      // Physical doors and furnishings are also the authority for checkpoint validation.
      return towerLayer(t,l,a,b);
    },
  };

  transferred=true;
  return { hooks, prefetchPool(camera:T.Vector3){park.prefetch(camera);amenities.prefetchPool(camera);}, dispose(){activeSelector?.close();park.dispose();amenities.dispose();suiteAssets.dispose();fixtures.dispose();m.cabWall.map?.dispose();m.cabWall.dispose();m.cabFloor.map?.dispose();m.cabFloor.normalMap?.dispose();m.cabFloor.dispose();lobby.dispose();lobbyPeople.dispose();}, update(dt:number, night:number,camera:T.Vector3,sun?:T.Vector3,cloud?:number) {
    park.update(night,camera,sun?.y);
    amenities.update(dt,night,camera,sun,cloud);
    pathLights.update(night);
    plants.update(camera);
    if (camera.y < 12 && towers.some(({spec}) => Math.hypot(camera.x-spec.x,camera.z-spec.z)<62)) lobby.prefetch();
    lobby.update(camera);
    lobbyPeople.update(dt,camera);
    gate.update(dt,gateOpen,night);
    m.glow.emissiveIntensity=.62+night*1.42;
    const lit=structureAt(camera.x,camera.z);
    const activeLevel=levelAt(camera.y-1.62);
    const inMovingCab=lit && cabinAt(camera.x-lit.spec.x,camera.z-lit.spec.z) &&
      Math.abs(camera.y-1.62-lit.lift.y)<.44;
    const roomFillActive=Boolean(lit && camera.y>1 && (activeLevel?.id!==25||inMovingCab));
    indoorFill.visible=roomFillActive;
    suiteCeilingFill.visible=false;
    if(lit && roomFillActive) {
      const activeSuite=!inMovingCab && (activeLevel?.id===12||activeLevel?.id===24)
        ?unitAt(camera.x-lit.spec.x,camera.z-lit.spec.z):undefined;
      indoorFill.color.set("#fff1df");
      indoorFill.position.set(camera.x*.25+lit.spec.x*.75, camera.y+1.1,camera.z*.72+lit.spec.z*.28);
      indoorFill.intensity=software?12:18+night*12;
      if(inMovingCab) {
        indoorFill.position.set(lit.spec.x,camera.y+.72,lit.spec.z-1.44);
        indoorFill.intensity=12.5;
      } else if(activeSuite) {
        indoorFill.position.set(lit.spec.x+12.04*activeSuite.side,activeLevel!.y+2.33,lit.spec.z+14.75*activeSuite.bank);
        indoorFill.color.set("#dceaff");
        indoorFill.intensity=10+31*(1-night);
        suiteCeilingFill.visible=true;
        suiteCeilingFill.position.set(lit.spec.x+9.68*activeSuite.side,activeLevel!.y+2.53,lit.spec.z+7.83*activeSuite.bank);
        suiteCeilingFill.intensity=16+12*night;
      }
    } else indoorFill.intensity=0;
    for(const t of towers) {
      t.view.updateNight(night);
      const a=Math.hypot(camera.x-t.spec.x,camera.z-t.spec.z);
      const gateDistance=Math.hypot(camera.x-GATE.x,camera.z-GATE.z);
      const visibleThreshold=software?36:54;
      const cabinY=t.lift.y;
      const insideThisCab=cabinAt(camera.x-t.spec.x,camera.z-t.spec.z)&&Math.abs(camera.y-1.62-cabinY)<.44;
      const cabinTravel=insideThisCab&&(t.lift.mode==="travel"||t.lift.mode==="closing"&&t.lift.door<.06);
      if(insideThisCab&&t.lift.rider&&(t.lift.mode==="travel"||t.lift.mode==="closing")) {
        t.view.prepareLevelSlice(t.lift.destination.id);
      }
      t.view.car.visible=insideThisCab || a<visibleThreshold && Math.abs(camera.y-1.62-cabinY)<4;
      // Avoid requesting the cab while it is merely in ground-level distance bands outside.
      if(t.view.car.visible&&(insideThisCab || a<15))t.view.prepareElevatorAppearance();
      t.view.car.position.y=cabinY;
      t.view.setCarDoor(t.lift.door);
      const actual=t.lift.mode==="travel"?`${Math.max(1,Math.min(24,1+Math.round(cabinY/3.10)))}`:t.lift.floor.label;
      if(actual!==t.lastDisplay) {t.lastDisplay=actual;t.view.elevatorText(actual);}
      for (const f of RESIDENCE_LEVELS) {
        const shouldDraw=!cabinTravel&&(f.id===25 ? a<190
          : f.id===1 ? a<visibleThreshold && (camera.y<11||gateDistance<8)
          : a<visibleThreshold && Math.abs(camera.y-1.62-f.y)<2.88);
        const v=t.view.interior.get(f.id)??(shouldDraw?t.view.ensureLevel(f.id):undefined);
        if(!v)continue;
        const floor=v.floor;
        floor.visible=shouldDraw;
        if(shouldDraw&&f.id===1&&!lobbyResidents.has(t)){
          lobbyResidents.add(t);lobbyPeople.register(floor,t.spec.id==="A"?0:1);
        }
        if(!shouldDraw)continue;
        const doorAmount=Math.abs(cabinY-f.y)<.03?t.lift.door:0;
        v.setDoor(doorAmount);
        if(v.shops) for(const store of STOREFRONTS) {
          const door=v.shops.get(store.id);
          if(door) door.position.x=T.MathUtils.damp(door.position.x,
            store.side*(store.center+(t.shops[store.id]?1.18:0)),9,dt);
        }
        const apt=t.apartments.get(f.id);
        if(!apt||!v.units) continue;
        const light=v.units.get("01")!.lamp;
        light.intensity=0;light.visible=false;
        for(const u of RESIDENCE_UNITS) {
          const view=v.units.get(u.id)!, state=apt[u.id];
          // Only draw interiors in the half of the floor near the player, or as seen through the corridor door.
          const localX=camera.x-t.spec.x,localZ=camera.z-t.spec.z;
          const inRoom=localX*u.side>5.54&&localZ*u.bank>4.74;
          const facingPortal=Math.hypot(localX-8.44*u.side,localZ-4.78*u.bank)<(software?8.5:13);
          const visibleFromOutside=Math.abs(localZ)>=16.92 && Math.sign(localZ)===u.bank && Math.sign(localX)===u.side;
          view.group.visible=floor.visible&&(inRoom||(state.door&&facingPortal)||visibleFromOutside);
          view.entry.visible=floor.visible&&(facingPortal||inRoom);
          if(view.entry.visible&&Math.hypot(localX-8.47*u.side,localZ-4.8*u.bank)<5.5)view.prepareEntryAppearance();
          if(view.group.visible)view.furnish();
          const ux=localX*u.side, uz=localZ*u.bank;
          const nearBathroom=view.group.visible&&Math.abs(camera.y-f.y-1.62)<2.1&&ux>10.4&&ux<15.2&&uz>4.8&&uz<9.05;
          if(nearBathroom)view.prepareBathroom();
          view.bathDoor.rotation.y=state.bathAngle;
          view.door.rotation.y=T.MathUtils.damp(view.door.rotation.y,state.door?-1.63:0,9,dt);
          view.balcony.position.x=LOGGIA_DOOR.center+LOGGIA_DOOR.travel*easeLoggiaSlide(state.balconySlide);
          const close=Boolean(view.group.visible&&Math.abs(camera.y-f.y)<4&&
            (camera.x-t.spec.x)*u.side>5.56 && (camera.z-t.spec.z)*u.bank>4.86);
          if(state.lamp&&close) {
            // Reuse the shared proximity light; the closed WC is physically separated from the living space.
            const inBath=ux>12.57&&uz>4.9&&uz<8.09;
            if(inBath) light.position.set(13.85*u.side,2.48,6.54*u.bank);
            else light.position.set(UNIT_LAMP.x*u.side,1.41,UNIT_LAMP.z*u.bank);
            light.intensity=inBath?12:software?6.1:9.1;light.visible=true;
          }
          view.lampShade.emissiveIntensity=state.lamp?1.65:.07;
        }
      }
    }
  }};
  } finally {
    // The owning mount disposes the detached scene graph even if this build never finished.
    if(!transferred)for(const cleanup of pendingCleanup.reverse())cleanup();
  }
}
