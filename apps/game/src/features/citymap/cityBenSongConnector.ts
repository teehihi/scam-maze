import { BUI_THI_XUAN_ID, hitsRect, isBuiThiXuanBank, polygonsFor } from "./cityBuiThiXuan";
import type { City, CityProp, CityRect, CityStreet } from "./cityGen";

export const BEN_SONG_CONNECTOR_ID = "ben-song-bui-thi-xuan";
export const BEN_SONG_CONNECTOR_WIDTH = 7.2;
export const BEN_SONG_CONNECTOR_WALK = 1.05;
export const BEN_SONG_CENTER_X = 64;
export const BEN_SONG_LANDING = {x0:60.4,x1:67.6,z0:-300,z1:-295.6} as const;
export const BEN_SONG_SOUTH_WALK = {x0:5.2,x1:96,z0:-300,z1:-295.6} as const;
export const BEN_SONG_WALK_FLANKS: readonly CityRect[] = [
  {...BEN_SONG_SOUTH_WALK,x1:BEN_SONG_LANDING.x0},
  {...BEN_SONG_SOUTH_WALK,x0:BEN_SONG_LANDING.x1},
];

const TURN_RADIUS = 8;
const CORNER_Z = -286;
const BUI_JOIN: [number,number] = [112.685,CORNER_Z];
const ROAD_CENTRE: [number,number][] = [
  [BEN_SONG_CENTER_X,BEN_SONG_LANDING.z1],
  [BEN_SONG_CENTER_X,CORNER_Z-TURN_RADIUS],
  ...Array.from({length:12},(_,i):[number,number]=>{
    const angle=(i+1)*Math.PI/24;
    return [BEN_SONG_CENTER_X+TURN_RADIUS*(1-Math.cos(angle)),CORNER_Z-TURN_RADIUS+TURN_RADIUS*Math.sin(angle)];
  }),
  BUI_JOIN,
];

const envelope = polygonsFor(ROAD_CENTRE,BEN_SONG_CONNECTOR_WIDTH*.5+BEN_SONG_CONNECTOR_WALK+.01);
const near = (r:CityRect) => r.x1>58&&r.x0<118&&r.z1>-296&&r.z0<-279;
const hits = (r:CityRect) => near(r)&&envelope.some(p=>hitsRect(p,r));

type Input = Pick<City,"streets"|"water"|"buildings"|"props"> & {
  protectedBounds: readonly CityRect[];
  propBounds: (p:CityProp)=>CityRect;
};
export const hasBenSongConnector = (streets: readonly Pick<CityStreet,"id">[]) =>
  streets.some(street=>street.id===BEN_SONG_CONNECTOR_ID);

/** Plans only the new neighbourhood link. Native Bến asphalt and the two frontage
 * sidewalks are not moved; its own mouth is opened only after the layout succeeds. */
export function planBenSongConnector({streets,water,buildings,props,protectedBounds,propBounds}:Input) {
  const bui=streets.find(s=>s.id===BUI_THI_XUAN_ID);
  if(!bui||!isBuiThiXuanBank(bui)||hasBenSongConnector(streets))return;
  // Join on the actual landward bend, never at the old projected canal centreline.
  const [ax,az]=bui.points[4],[bx,bz]=bui.points[5];
  const centreX=ax+(bx-ax)*(BUI_JOIN[1]-az)/(bz-az);
  if(Math.abs(centreX-BUI_JOIN[0])>.01 ||
     [...water,...protectedBounds,...buildings].some(hits))return;
  const connector: CityStreet = {
    id: BEN_SONG_CONNECTOR_ID, name:"Đường nối Bến sông",
    klass:"street", widthM:BEN_SONG_CONNECTOR_WIDTH, points:ROAD_CENTRE.map(([x,z])=>[x,z]),
  };
  return {streets:[...streets,connector],props:props.filter(prop=>!hits(propBounds(prop)))};
}

export function inBenSongLanding(x:number,z:number): boolean {
  const p=BEN_SONG_LANDING;
  return x>=p.x0&&x<=p.x1&&z>=p.z0&&z<=p.z1;
}

type OnSurface = (x:number,z:number,kind?:"sidewalk"|"asphalt")=>boolean;

/** Ground query comes from the same ready surface and the native curb opening. */
export function benSongConnectorFloor(onSurface:OnSurface,x:number,z:number,curb:number):number|undefined {
  if(inBenSongLanding(x,z)||(x>=0&&x<=96&&z>=-312&&z<=-300))return 0;
  if(x<58||x>121||z< -295.6||z> -278)return;
  if(onSurface(x,z,"asphalt"))return 0;
  if(onSurface(x,z,"sidewalk"))return curb;
}
