import { beforeAll,describe,expect,it } from "vitest";
import { createSaigonMinimapMap } from "../chapter1/hud/saigonMinimapMap";
import { BEN_SONG_CONNECTOR_ID, BEN_SONG_CONNECTOR_WIDTH, benSongConnectorFloor, planBenSongConnector } from "./cityBenSongConnector";
import { BUI_THI_XUAN_ID, BUI_THI_XUAN_WIDTH } from "./cityBuiThiXuan";
import { buildSaigonLayout } from "./cityLayoutData";
import { buildCitySurface, type SurfacePoint } from "./citySurface";

let city:ReturnType<typeof buildSaigonLayout>, surface:ReturnType<typeof buildCitySurface>;
beforeAll(()=>{
  city=buildSaigonLayout([]);
  surface=buildCitySurface(city);
},30_000);

const contains=(x:number,z:number,p:readonly SurfacePoint[])=>{
  let inside=false;
  for(let i=0,j=p.length-1;i<p.length;j=i++){
    const [a,b]=p[i],[c,d]=p[j];
    if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)inside=!inside;
  }
  return inside;
};

describe("Bến sông south curb handoff to Bùi Thị Xuân",()=>{
  it("connects the same dry asphalt in the rendered tiles and Map M without moving the banks or the adjoining street",()=>{
    const connector=city.streets.find(s=>s.id===BEN_SONG_CONNECTOR_ID)!;
    const bui=city.streets.find(s=>s.id===BUI_THI_XUAN_ID)!;
    expect(connector.widthM).toBe(BEN_SONG_CONNECTOR_WIDTH);
    expect(bui.widthM).toBe(BUI_THI_XUAN_WIDTH);
    expect(connector.points[0]).toEqual([64,-295.6]);
    expect(connector.points.at(-1)).toEqual([112.685,-286]);
    const map=createSaigonMinimapMap(city,surface,[]).neighborhood(84,-296,65);
    const painted=(x:number,z:number)=>[...map.road].some(p=>contains(x,z,p));
    for(const z of [-300.01,-299.99,-298,-295.61,-295.59,-294]){
      for(const x of [60.45,64,67.55]){
        expect(painted(x,z),`paved Bến mouth ${x},${z}`).toBe(true);
        expect(benSongConnectorFloor(surface.onSurface,x,z,.18)).toBe(0);
      }
    }
    expect([...map.sidewalk].some(p=>contains(64,-298,p))).toBe(false);
    expect([...map.sidewalk].some(p=>contains(60,-298,p))).toBe(true);
    expect([...map.sidewalk].some(p=>contains(68,-298,p))).toBe(true);
    for(let i=1;i<connector.points.length;i++){
      const [x,z]=connector.points[i-1],[xx,zz]=connector.points[i];
      const dx=xx-x,dz=zz-z,l=Math.hypot(dx,dz);
      for(let a=.06;a<l-.02;a+=.24)for(const t of [-3.5,0,3.5]){
        const u=x+a*dx/l-t*dz/l,v=z+a*dz/l+t*dx/l;
        expect(painted(u,v),`connector ${u},${v}`).toBe(true);
      }
    }
  });
  it("refuses to open a connector across a new protected or generated lot",()=>{
    const protectedBounds=[{x0:80,x1:87,z0:-290,z1:-281}];
    const streets=city.streets.filter(s=>s.id!==BEN_SONG_CONNECTOR_ID);
    expect(planBenSongConnector({...city,streets,protectedBounds,propBounds:p=>({x0:p.x-.3,x1:p.x+.3,z0:p.z-.3,z1:p.z+.3})})).toBeUndefined();
  });
});
