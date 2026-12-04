import { BEN_SONG_CONNECTOR_ID } from "./cityBenSongConnector";
import { describe,it,expect,beforeAll } from "vitest";
import { BUI_THI_XUAN_ID,BUI_THI_XUAN_WIDTH,BUI_THI_XUAN_BANK_WALK,isBuiThiXuanBank,planBuiThiXuanBank } from "./cityBuiThiXuan";
import { buildSaigonLayout } from "./cityLayoutData";
import { buildCitySurface } from "./citySurface";
import { generateCity } from "./cityGen";
import { createSaigonMinimapMap } from "../chapter1/hud/saigonMinimapMap";
import { sidewalkWidthOf } from "./roadSpec";

const options={realWorld:true,apartmentClearance:true,reserveVinfastShowroom:true,urbanStandardization:true,lttSouthSetback:true,
  waterfrontPilot:true,lttPerimeterLink:true,thiNgheBridgeCleanup:true,thiNgheSouthCollector:true,thiNgheNorthCollector:true,shortPedestrianLinks:true,lttLandmarkBypass:true};
let before:ReturnType<typeof generateCity>,live:ReturnType<typeof buildSaigonLayout>;
let surf:ReturnType<typeof buildCitySurface>;
beforeAll(()=>{
  before=generateCity(undefined,options);
  live=buildSaigonLayout([]);
  surf=buildCitySurface(live);
},30_000);

describe("uniform Bùi Thị Xuân asphalt beside the canal",()=>{
  it("keeps the original endpoints, named places and water without adopting a narrower road class",()=>{
    const a=before.streets.find(s=>s.id===BUI_THI_XUAN_ID)!;
    const b=live.streets.find(s=>s.id===BUI_THI_XUAN_ID)!;
    expect(isBuiThiXuanBank(a)).toBe(false);
    expect(isBuiThiXuanBank(b)).toBe(true);
    expect(b.widthM).toBe(BUI_THI_XUAN_WIDTH);
    expect(b.widthM).toBe(a.widthM);
    expect(b.klass).toBe(a.klass);
    expect([b.points[0],b.points.at(-1)]).toEqual(a.points);
    expect(live.streets.filter(s=>s.id!==b.id&&s.id!==BEN_SONG_CONNECTOR_ID)).toEqual(before.streets.filter(s=>s.id!==a.id));
    expect(live.water).toEqual(before.water);
    expect(live.buildings.filter(b=>b.anchor)).toEqual(before.buildings.filter(b=>b.anchor));
    expect(live.pois.filter(p=>p.tier==="venue")).toEqual(before.pois.filter(p=>p.tier==="venue"));
  });
  it("composes the full width and both sidewalks into streamed surface tiles and passes the lane footprints to Map M",()=>{
    const street=live.streets.find(s=>s.id===BUI_THI_XUAN_ID)!;
    const {points}=street;
    expect(sidewalkWidthOf(street)).toBe(BUI_THI_XUAN_BANK_WALK);
    for(let i=2;i<points.length-1;i++){
      const [ax,az]=points[i-1],[bx,bz]=points[i],dx=bx-ax,dz=bz-az,l=Math.hypot(dx,dz);
      for(let d=.1;d<l-.05;d+=.25){
        for(const off of [-6.32,-3.2,0,3.2,6.32]){
          expect(surf.onSurface(ax+d*dx/l-off*dz/l,az+d*dz/l+off*dx/l),`asphalt ${i}:${d} @ ${off}`).toBe(true);
        }
        for(const off of [-7.12,7.12]){
          const x=ax+d*dx/l-off*dz/l,z=az+d*dz/l+off*dx/l;
          expect(surf.onSurface(x,z,"sidewalk")||surf.onSurface(x,z),`sidewalk ${i}:${d} @ ${off}`).toBe(true);
        }
      }
    }
    const map=createSaigonMinimapMap(live,surf,[]);
    expect(map.findRenderedStreet?.({x:113,z:-297})).toEqual("Bùi Thị Xuân");
    expect(surf.onSurface(120.1,-299)).toBe(false);
  });
  it("falls back without paving through a new protected reservation in the detour",()=>{
    expect(planBuiThiXuanBank({...before,protectedBounds:[{x0:109,x1:114,z0:-307,z1:-302}],
      propBounds:p=>({x0:p.x-.3,x1:p.x+.3,z0:p.z-.3,z1:p.z+.3})})).toBeUndefined();
  });
});
