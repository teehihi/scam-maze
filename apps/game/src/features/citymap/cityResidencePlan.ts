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
export const TOWER_HALF = { x:16,z:17.5 };
export const GATE = { x:194.25, z:17.1, halfWidth:3.6 };
export type Level = typeof RESIDENCE_LEVELS[number];
type LiftState = "closed" | "opening" | "open" | "closing" | "travel";
export const LOCAL_CABIN = { x0:-1.53,x1:1.53,z0:-3.47,z1:-.12 };
export const isIn = (b:CityRect,x:number,z:number, pad=0) =>
  x>=b.x0-pad&&x<=b.x1+pad&&z>=b.z0-pad&&z<=b.z1+pad;
const rect = (x0:number,x1:number,z0:number,z1:number):CityRect => ({x0,x1,z0,z1});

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

  step(dt:number, occupied:boolean, inThreshold=false) {
    const d=Math.min(Math.max(dt,0),.1);
    if (this.mode==="opening") {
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
      if (this.t===1) { this.floor=this.dest; this.y=this.dest.y; this.mode="opening"; }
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
const unitFeatures = [
  rect(5.68,7.39,4.91,5.61),  // left kitchen cabinet
  rect(9.63,12.24,4.92,5.62), // right kitchen run
  rect(6.10,7.12,8.62,11.15), // sofa
  rect(9.02,10.59,9.25,10.01),// low living room table
  rect(9.08,10.77,6.73,7.57), // dining table
  rect(6.06,8.44,13.05,15.23),// bed
  rect(13.66,15.08,4.99,6.10),// bath vanity
  rect(14.04,15.13,7.10,7.99),// toilet
  rect(14.10,14.65,13.54,14.09), // lamp
];
export type ResidenceFloorAccess = {
  flatOpen?: boolean;
  flatDoors?: Partial<Record<ResidenceUnitId,boolean>>;
  balconyOpen?: Partial<Record<ResidenceUnitId,boolean>>;
  balconySlides?: Partial<Record<ResidenceUnitId,number>>;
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
