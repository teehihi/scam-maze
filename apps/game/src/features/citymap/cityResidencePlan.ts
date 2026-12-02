import type { CityRect } from "./cityGen";

export const RESIDENCE_TOWERS = [{ id: "A", x: 153, z: 52.5 }, { id: "B", x: 242, z: 112.5 }] as const;
export const RESIDENCE_LEVELS = [
  { id: 1, y: .16, label: "G" }, { id: 12, y: 36.14, label: "12" },
  { id: 24, y: 73.34, label: "24" }, { id: 25, y: 76.44, label: "R" },
] as const;
/** One vertical COP: the interaction ray and visible buttons use the same coordinates. */
export const LIFT_COP = [
  {id:25,label:"R",x:1.0,y:1.52,z:-3.245},
  {id:24,label:"24",x:1.0,y:1.29,z:-3.245},
  {id:12,label:"12",x:1.0,y:1.06,z:-3.245},
  {id:1,label:"G",x:1.0,y:.83,z:-3.245},
] as const;
/** Side-wall native control station: targets aligned to the source kit, facing into its cabin. */
export const AUTHORED_LIFT_COP = [
  {id:25,label:"R",x:-1.337,y:1.752,z:-.578},
  {id:24,label:"24",x:-1.337,y:1.822,z:-.578},
  {id:12,label:"12",x:-1.337,y:1.891,z:-.578},
  {id:1,label:"G",x:-1.337,y:1.545,z:-.578},
] as const;
export const TOWER_HALF = { x:16,z:17.5 };
export const GATE = { x:194.25, z:17.1, halfWidth:3.6 };
export type Level = typeof RESIDENCE_LEVELS[number];
type LiftState = "closed" | "opening" | "open" | "closing" | "travel";
export const LOCAL_CABIN = { x0:-1.53,x1:1.53,z0:-3.47,z1:-.12 };
export const isIn = (b:CityRect,x:number,z:number, pad=0) =>
  x>=b.x0-pad&&x<=b.x1+pad&&z>=b.z0-pad&&z<=b.z1+pad;
const rect = (x0:number,x1:number,z0:number,z1:number):CityRect => ({x0,x1,z0,z1});

/** The elevator shaft is a real hole through both the playable slabs and decorative storeys. */
export const RESIDENCE_SHAFT = rect(-1.81,1.81,-3.71,.105);
export function residenceRectOutsideHole(area:CityRect,hole:CityRect):CityRect[] {
  const x0=Math.max(area.x0,hole.x0),x1=Math.min(area.x1,hole.x1);
  const z0=Math.max(area.z0,hole.z0),z1=Math.min(area.z1,hole.z1);
  if(x1<=x0 || z1<=z0) return [area];
  return [rect(area.x0,x0,area.z0,area.z1),rect(x1,area.x1,area.z0,area.z1),
    rect(x0,x1,area.z0,z0),rect(x0,x1,z1,area.z1)].filter(r=>r.x1-r.x0>.001&&r.z1-r.z0>.001);
}
export function residenceDeckOutsideShaft(x:number,z:number,width:number,depth:number) {
  return residenceRectOutsideHole(rect(x-width/2,x+width/2,z-depth/2,z+depth/2),RESIDENCE_SHAFT);
}

/** Time-based door travel and cab position. The same machine drives geometry, player and prompts. */
export class ResidenceLift {
  mode: LiftState = "closed";
  floor: Level = RESIDENCE_LEVELS[0];
  y: number = this.floor.y;
  door = 0;
  rider = false;
  private dest: Level = this.floor;
  private fromY = this.y;
  private duration = 1;
  private t = 0;
  private openTime = 0;

  get destination():Level { return this.dest; }
  get waitingForDestination():boolean { return this.mode === "travel" && this.t === 1; }

  request(level:Level, board:boolean): boolean {
    if (this.mode === "travel" || this.mode === "closing" || (board && (this.mode !== "open" || this.door < .95))) return false;
    if (board && level.id === this.floor.id) {
      this.openTime=0;
      return true;
    }
    this.dest=level;
    this.rider=board;
    this.openTime=0;
    if (level.id===this.floor.id && !board) {
      this.mode=this.door>.999?"open":"opening";
    } else {
      this.mode="closing";
    }
    return true;
  }

  step(dt:number, occupied:boolean, inThreshold=false, destinationReady=true, cabinReady=true) {
    const d=Math.min(Math.max(dt,0),.1);
    if (this.mode==="opening") {
      if(!cabinReady)return;
      this.door=Math.min(1,this.door+d*1.33);
      if (this.door>=1) { this.mode="open"; this.openTime=0; this.rider=false; }
    } else if (this.mode==="open") {
      this.openTime=occupied||inThreshold?0:this.openTime+d;
      if (this.openTime>8) { this.dest=this.floor; this.mode="closing"; }
    } else if (this.mode==="closing") {
      if (inThreshold) {
        this.dest=this.floor; this.rider=false; this.mode="opening"; return;
      }
      this.door=Math.max(0,this.door-d*1.33);
      if (this.door===0) {
        if (this.dest===this.floor) { this.mode="closed"; this.rider=false; }
        else {
          this.fromY=this.y; this.t=0;
          this.duration=Math.max(1.7,Math.min(7,1.6+Math.abs(this.dest.y-this.fromY)/14));
          this.mode="travel";
        }
      }
    } else if (this.mode==="travel") {
      this.t=Math.min(1,this.t+d/this.duration);
      const eased=this.t*this.t*(3-2*this.t);
      this.y=this.fromY+(this.dest.y-this.fromY)*eased;
      if (this.t===1 && destinationReady) { this.floor=this.dest; this.y=this.dest.y; this.mode="opening"; }
    }
  }
}

const LOBBY = [
  rect(-11.7,11.7,.1,11.55),rect(-6.21,6.21,11.31,17.37),
  rect(-2.65,2.65,16.9,18.3),
];
export const STOREFRONTS = [
  {id:"coffee",side:1,center:8.65,half:2.17,vi:"Hiên Cà Phê",en:"Hiên Coffee"},
  {id:"market",side:1,center:13.45,half:2.35,vi:"GS36",en:"GS36"},
  {id:"pharmacy",side:-1,center:8.65,half:2.17,vi:"Nhà thuốc An Tâm",en:"An Tâm Pharmacy"},
  {id:"florist",side:-1,center:13.45,half:2.35,vi:"Tiệm Hoa Mộc",en:"Mộc Florist"},
] as const;
const RETAIL_AISLE = {z0:11.77,z1:17.32};
const RETAIL_THRESHOLD = {z0:16.98,z1:18.02};
const OUTSIDE_EDGE = [rect(-17,17,17.82,20.2),rect(-18,-16.12,-19,20.2),rect(16.12,18,-19,20.2),rect(-18,18,-20,-17.62)];
export const RESIDENCE_UNITS = [
  {id:"01", side:1, bank:1}, {id:"02", side:-1, bank:1},
  {id:"03", side:-1, bank:-1}, {id:"04", side:1, bank:-1},
] as const;
export type ResidenceUnit = typeof RESIDENCE_UNITS[number];
export type ResidenceUnitId = ResidenceUnit["id"];
export const UNIT_DIMENSIONS = { x0:5.64, x1:15.25, z0:4.86, z1:17.03 };
export const UNIT_LAMP = {x:14.36,z:13.85};
const CORRIDORS = [
  rect(-11.19,11.19,.07,4.72),
  rect(-10.98,-1.84,-4.72,.65), rect(1.84,10.98,-4.72,.65),
  rect(-10.2,10.2,-4.71,-3.61),
];
const FLAT = [
  rect(5.68,12.50,4.86,12.05), rect(12.65,15.20,4.86,8.10),
  rect(12.51,15.21,8.21,15.50),
  rect(5.69,10.13,12.27,15.50),
  rect(10.25,15.21,11.79,15.51),
  rect(8.56,9.67,11.99,12.34),
  rect(12.31,12.89,6.51,7.57),
  rect(6.10,14.81,15.49,17.07),
];
export const LOGGIA_DOOR = { left:11.51, right:13.23, center:12.37, z:15.50, travel:1.77 } as const;
export const LOGGIA_FURNITURE = {
  bistro:rect(7.26,8.20,15.89,16.79),
  plant:rect(14.12,14.77,16.33,16.93),
};
export const loggiaThreshold=(x:number,z:number,r=.25) =>
  x>LOGGIA_DOOR.left-r&&x<LOGGIA_DOOR.right+r&&Math.abs(z-LOGGIA_DOOR.z)<r+.075;
export function fitsLoggiaOpening(x:number,slide:number,r:number) {
  const amount=Math.max(0,Math.min(1,slide));
  const leading=LOGGIA_DOOR.left+LOGGIA_DOOR.travel*amount;
  return x>=LOGGIA_DOOR.left+r+.018 && x<=Math.min(leading,LOGGIA_DOOR.right)-r-.018;
}
export function stepLoggiaSlide(previous:number,opened:boolean,dt:number) {
  return Math.max(0,Math.min(1,previous+(opened?1:-1)*Math.min(Math.max(dt,0),.05)/.76));
}
export const easeLoggiaSlide=(travel:number)=>travel*travel*(3-2*travel);
const APT_DOORWAY = rect(7.72,9.20,4.32,5.25);
const CAR_DOORWAY = rect(-.9,.9,-.52,.59);
const ROOF = rect(-15.35,15.35,-16.85,16.85);
const POOL = rect(-13.12,3.97,-13.73,-8.25);
// Coordinates in an unmirrored unit. The same layout drives placement, material contact
// shadows and collision for all four transformed apartments on each floor.
export const SUITE_LAYOUT = {
  sofa: {x:11.35,z:10.08,w:1.00,d:2.44},
  table: {x:12.90,z:10.10,w:.72,d:.72},
  dining: {x:9.84,z:7.13,w:1.58,d:.84},
  chairs: [9.47,10.21].flatMap(x=>[6.53,7.73].map(z=>({x,z,w:.48,d:.51}))),
  armchair:{x:6.72,z:10.08,w:.92,d:.89},
  console: {x:14.925,z:10.06,w:.46,d:2.39},
  kitchenLeft: {x:6.64,z:5.24,w:1.86,d:.66},
  kitchenRight: {x:10.94,z:5.24,w:2.60,d:.68},
  shoeBench: {x:6.04,z:7.33,w:.58,d:1.26},
  plant:{x:14.48,z:12.95,w:.54,d:.56},
} as const;
const layoutFeatures=Object.values(SUITE_LAYOUT).flatMap(p=> "x" in p ? [p]:p)
  .map(p=>rect(p.x-p.w/2,p.x+p.w/2,p.z-p.d/2,p.z+p.d/2));
export const BATHROOM_DOOR = {x:12.57,z:6.485,width:1.065,height:2.36,maxAngle:Math.PI*.5} as const;
export const BATHROOM_FIXTURES=[
  rect(14.48,15.10,5.01,5.99), // vanity
  rect(14.43,15.11,6.20,6.64), // toilet
  rect(14.05,15.16,6.95,8.05), // shower and curb
];
export function bathroomDoorBlocks(x:number,z:number,angle:number,r=.25){
  const dx=x-BATHROOM_DOOR.x,dz=z-BATHROOM_DOOR.z;
  if(Math.abs(dx)>1.4||Math.abs(dz)>1.4)return false;
  const sx=Math.sin(angle),sz=Math.cos(angle);
  const distance=Math.min(BATHROOM_DOOR.width,Math.max(0,dx*sx+dz*sz));
  return (dx-distance*sx)**2+(dz-distance*sz)**2<(r+.033)**2;
}
const unitFeatures = [
  ...layoutFeatures,
  rect(6.06,8.44,13.05,15.23),// bed
  ...BATHROOM_FIXTURES,
  rect(14.10,14.65,13.54,14.09), // lamp
];
export type ResidenceFloorAccess = {
  flatOpen?: boolean;
  flatDoors?: Partial<Record<ResidenceUnitId,boolean>>;
  balconyOpen?: Partial<Record<ResidenceUnitId,boolean>>;
  balconySlides?: Partial<Record<ResidenceUnitId,number>>;
  bathroomDoorAngles?: Partial<Record<ResidenceUnitId,number>>;
  liftOpen:boolean;
  insideLift:boolean;
  shopOpen?:Record<string,boolean>;
};
export const unitAt = (x:number,z:number) => RESIDENCE_UNITS.find(u=>u.side*x>5.54&&u.bank*z>4.77);

const lobbyFixtures = [
  rect(5.29,9.40,5.42,6.66), // reception counter and cap
  rect(4.01,4.77,5.11,5.89),rect(10.01,10.77,5.11,5.89),rect(-10.30,-9.62,4.88,5.56),
  rect(-8.59,-7.53,7.27,9.97),rect(-5.78,-4.62,9.68,10.87),rect(-5.78,-4.62,6.45,7.65),
  rect(-7.02,-5.86,7.85,9.42),rect(-10.10,-9.44,11.12,11.78),
];

export function levelAt(y:number):Level | undefined {
  return RESIDENCE_LEVELS.find(l=>Math.abs(l.y-y)<1.05);
}

export function canStandInTower(level:Level,x:number,z:number,options:ResidenceFloorAccess,r=.25):boolean {
  const points = [[x-r,z],[x+r,z],[x,z-r],[x,z+r],[x,z]];
  if(level.id===25 && isIn(POOL,x,z,r)) return false;
  if(level.id===1) {
    if(lobbyFixtures.some(b=>isIn(b,x,z,r))) return false;
    for(const {side,center,half} of STOREFRONTS) {
      const u=x*side;
      if(z>12.20-r&&z<13.07+r&&u>center-half*.75-r&&u<center+half*.75+r) return false;
    }
  }
  const living = level.id===12||level.id===24;
  if(living) {
    const u=unitAt(x,z);
    if(u) {
      const ux=x*u.side, uz=z*u.bank;
      if(unitFeatures.some(b=>isIn(b,ux,uz,r))) return false;
      const bathAngle=options.bathroomDoorAngles?.[u.id];
      if(bathAngle!==undefined&&bathroomDoorBlocks(ux,uz,bathAngle,r)) return false;
      if(uz>15.54 && Object.values(LOGGIA_FURNITURE).some(b=>isIn(b,ux,uz,r))) return false;
      const opened=options.balconyOpen?.[u.id] ?? !options.balconyOpen;
      const slide=options.balconySlides?.[u.id] ?? (opened?1:0);
      if(Math.abs(uz-LOGGIA_DOOR.z)<r+.054 && !fitsLoggiaOpening(ux,slide,r)) return false;
    }
  }
  const primary = level.id===1 ? [...LOBBY,...OUTSIDE_EDGE] : level.id===25 ? [ROOF] : CORRIDORS;
  const pointOK=(x:number,z:number) => {
    if(primary.some(k=>isIn(k,x,z))) return true;
    if((options.liftOpen||options.insideLift)&&isIn(LOCAL_CABIN,x,z)) return true;
    if(options.liftOpen&&isIn(CAR_DOORWAY,x,z)) return true;
    if(level.id===1) return STOREFRONTS.some(({id,side,center,half})=>{
      const d=Math.abs(x*side-center);
      return (d<=half-.13&&z>=RETAIL_AISLE.z0&&z<=RETAIL_AISLE.z1) ||
        (options.shopOpen?.[id]===true&&d<=.624&&z>=RETAIL_THRESHOLD.z0&&z<=RETAIL_THRESHOLD.z1);
    });
    if(!living) return false;
    return RESIDENCE_UNITS.some(u=>{
      const ux=x*u.side, uz=z*u.bank;
      if(FLAT.some(k=>isIn(k,ux,uz))) return true;
      const opened=options.flatDoors?.[u.id] ?? (u.id==="01"&&options.flatOpen===true);
      return opened && isIn(APT_DOORWAY,ux,uz);
    });
  };
  return points.every(([a,b])=>pointOK(a,b));
}
