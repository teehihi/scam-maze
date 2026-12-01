import { describe, expect, it } from "vitest";
import { generateCity, type City, type CityRect, type CityStreet } from "./cityGen";
import { buildCitySurface } from "./citySurface";
import { buildCityMesh } from "./cityMesh";
import { extendTrafficGraph } from "./cityTraffic";
import { buildStreetSignPole, layoutAuthoredStreetNameSigns, layoutStreetNameSigns, streetSignName } from "./cityStreetNameSigns";
import { D32_PED_CROSSING_ID } from "./roadSpec";
import { SaigonRoadGraph } from "../testbus/openworld/traffic/roadGraph";

const mkStreet = (id: string, name: string, points: CityStreet["points"]): CityStreet =>
  ({ id, name, klass:"street", widthM:7.2, points });
const mkCity = (streets: CityStreet[]): Pick<City, "streets"|"water"|"core"> =>
  ({ streets, water:[], core: { x:0,z:0,x0:0,x1:0,z0:0,z1:0 } as City["core"] });
const overlaps = (a:CityRect,b:CityRect) => a.x0<b.x1 && b.x0<a.x1 && a.z0<b.z1 && b.z0<a.z1;

function makeCorner(isT = false) {
  const graph = new SaigonRoadGraph();
  graph.addCityIntersection({
    id:"sign-qa",name:"do not print this debug name",center:{x:510,z:-260},signalized:true,
    phaseOffset:0,nsGreenSec:18,ewGreenSec:18,amberSec:3,allRedSec:1.8,
  });
  graph.addCityEdge({
    id:"sign-qa-ew", streetName:"Đường 3/2 · nối Long Q9", axis:"ew",
    fromNode:"sign-qa",toNode:"sign-qa-right",start:{x:516,z:-260},end:{x:555,z:-260},
  });
  graph.addCityEdge({
    id:"sign-qa-ns",streetName:"Nguyễn Thị Minh Khai",axis:"ns",
    fromNode:"sign-qa",toNode:"sign-qa-up",start:{x:510,z:-264},end:{x:510,z:-310},
  });
  const surface = buildCitySurface(mkCity([
    mkStreet("east","Đường 3/2 · nối dài về phía đông",[[450,-260],[570,-260]]),
    mkStreet("north","Nguyễn Thị Minh Khai",[[510,-315],[510,isT?-260:-205]]),
  ]), { authoredBounds:[] });
  return { graph,surface };
}

describe("Saigon corner street signs", () => {
  it("keeps Vietnamese accents, strips map annotations and rejects generic labels", () => {
    expect(streetSignName("Đường 3/2 · nối Long Q9")).toBe("3/2");
    expect(streetSignName("Nguye\u0302\u0303n Thị Minh Khai")).toBe("NGUYỄN THỊ MINH KHAI");
    expect(streetSignName("Hải Thượng Lãn Ông")).toBe("HẢI THƯỢNG LÃN ÔNG");
    expect(streetSignName("Phố đi bộ Nguyễn Huệ")).toBe("NGUYỄN HUỆ");
    for (const raw of ["CTY_J_20", "Street 43", "Hẻm 109", "Đường", "Nút giao ABC", "Ngã tư A × B", "???"]) {
      expect(streetSignName(raw)).toBeNull();
    }
  });

  it("covers all four corners with two plates per pole, in the curbside furnishing strip and off reserved asphalt", () => {
    const { graph,surface } = makeCorner();
    const [s,...others] = layoutStreetNameSigns(graph,["sign-qa","sign-qa-right","sign-qa-up"],surface);
    expect(others).toHaveLength(3);
    expect(others[0].x).toBeLessThan(510);
    expect(others[0].z).toBeLessThan(-260);
    expect(new Set([s,...others].map(p=>`${Math.sign(p.x-510)}:${Math.sign(p.z+260)}`)).size).toBe(4);
    expect(s.blades).toEqual([
      {name:"3/2",axis:"ew",direction:1},
      {name:"NGUYỄN THỊ MINH KHAI",axis:"ns",direction:1},
    ]);
    expect(s.x - graph.intersections.get("sign-qa")!.center.x - 3.6).toBeCloseTo(.85,5);
    expect(surface.onSidewalkFootprint(s.footprint)).toBe(true);
    expect(surface.intersectsReservation(s.footprint)).toBe(false);
  });

  it("avoids a zebra landing and an obstructed pole at a real T corner or skips the junction", () => {
    const { graph,surface } = makeCorner(true);
    graph.addCityCrosswalk({
      id:"sign-qa-zebra",intersectionId:"sign-qa",pedAxis:"ew",parallelVehicleAxis:"ns",
      a:{x:506.4,z:-265.1},b:{x:513.6,z:-265.1},halfWidth:1.6,
    });
    const blockedEast = { x0:513.7,x1:521,z0:-272,z1:-263.7 };
    const [west] = layoutStreetNameSigns(graph,["sign-qa"],surface,[blockedEast]);
    expect(west.z).toBeLessThan(-260);
    expect(west.x).toBeLessThan(510);
    expect(overlaps(west.footprint,blockedEast)).toBe(false);
    expect(Math.hypot(west.x-506.4,west.z+265.1)).toBeGreaterThanOrEqual(2.14);
    expect(layoutStreetNameSigns(graph,["sign-qa"],surface,[
      blockedEast,{x0:496,x1:506.3,z0:-272,z1:-263.7},
    ])).toEqual([]);
  });

  it("paints continuous red/ivory bands and extends the post above the upper plate", () => {
    const bands = buildStreetSignPole(25,-90);
    expect(bands).toHaveLength(7);
    let top = .159;
    let textureBoundary = 0;
    for (const [i,g] of bands.entries()) {
      g.computeBoundingBox();
      expect(g.boundingBox!.min.y).toBeCloseTo(top,5);
      expect(g.boundingBox!.max.y-top).toBeGreaterThan(.35);
      expect((g.boundingBox!.min.x+g.boundingBox!.max.x)/2).toBeCloseTo(25,5);
      expect(g.boundingBox!.max.x-g.boundingBox!.min.x).toBeCloseTo(.10,5);
      const uv = g.attributes.uv;
      const vertical = Array.from({ length:uv.count },(_,n)=>uv.getY(n));
      expect(Math.min(...vertical)).toBeCloseTo(textureBoundary,5);
      expect(uv.getX(8)-uv.getX(0)).toBeCloseTo(1,5);
      textureBoundary = Math.max(...vertical);
      const paint = g.attributes.color;
      expect(paint.count).toBe(g.attributes.position.count);
      if (i%2===0) expect(paint.getX(0)).toBeGreaterThan(paint.getY(0)*3);
      else expect(paint.getZ(0)).toBeGreaterThan(.55);
      top=g.boundingBox!.max.y;
      g.dispose();
    }
    const upperPlateTop = .159+2.86+.40/2;
    expect(top-upperPlateTop).toBeCloseTo(.015,5);
  });

  it("adds each named authored corner without adding a midblock or turnaround sign",()=>{
    const graph=new SaigonRoadGraph();
    const ordered=[...graph.intersections.values()].filter(j=>!j.midblockPedOnly&&!j.id.startsWith("END_"));
    const signs=layoutAuthoredStreetNameSigns(graph,()=>true,[]);
    expect(signs).toHaveLength(12);
    expect([...new Set(signs.map(s=>s.junctionId))].sort()).toEqual(ordered.map(j=>j.id).sort());
    expect([...new Map(signs.map(s=>[s.junctionId,s])).values()].map(s=>s.blades.map(b=>b.name))).toEqual([
      ["3/2","LÝ THÁI TỔ"],["ĐIỆN BIÊN PHỦ","LÝ THÁI TỔ"],
      ["3/2","HẢI TRIỀU"],["ĐIỆN BIÊN PHỦ","HẢI TRIỀU"],["VINHOMES CENTRAL PARK","VEN SÔNG SÀI GÒN"],
    ]);
    const centerCurbs=[-82,-70,-153,-141,-82,-82,-153,-141,-153,-141,-300,-312];
    const bitexco=signs.filter(s=>s.junctionId==="J_HT_DBP");
    expect(new Set(bitexco.map(p=>`${Math.sign(p.x-56)}:${Math.sign(p.z+147)}`)).size).toBe(4);
    signs.forEach((sign,i)=>{
      expect(Math.abs(sign.z-centerCurbs[i])).toBeGreaterThanOrEqual(.84);
      expect(Math.abs(sign.z-centerCurbs[i])).toBeLessThanOrEqual(1.5);
    });
    expect(signs.filter(s=>s.junctionId==="J_LTT_32"&&s.z>-76)[0].x).toBeLessThan(6.8);
    for(const sign of signs)for(const {a,b,halfWidth} of graph.crosswalks.values()){
      const dx=b.x-a.x,dz=b.z-a.z;
      const t=Math.max(0,Math.min(1,((sign.x-a.x)*dx+(sign.z-a.z)*dz)/(dx*dx+dz*dz)));
      expect(Math.hypot(sign.x-a.x-t*dx,sign.z-a.z-t*dz)).toBeGreaterThanOrEqual(halfWidth+.65);
    }
    const blocked=signs[0].footprint;
    const fallbacks=layoutAuthoredStreetNameSigns(graph,()=>true,[blocked]);
    expect(fallbacks).toHaveLength(signs.length);
    expect(overlaps(fallbacks[0].footprint,blocked)).toBe(false);
    expect(layoutAuthoredStreetNameSigns(graph,()=>false,[]).map(s=>s.junctionId)).toEqual(["J_LTT_32"]);
  });

  it("places a useful number on the production city graph without asphalt, park or building overlap", () => {
    const city = generateCity(undefined,{ realWorld:true });
    const surface = buildCitySurface(city,{ coreAttached:true });
    const graph = new SaigonRoadGraph();
    const extension = extendTrafficGraph(graph,city,{
      near:{ x:0,z:-60 },hasAsphalt:surface.onSurface,hasSidewalk:(x,z)=>surface.onSurface(x,z,"sidewalk"),
    });
    const mesh = buildCityMesh(city,{surface});
    const solids = [...city.buildings.filter(b=>!b.walkable),...mesh.poleSolids,...mesh.medianSolids,
      ...mesh.utilityPoles.map(({x,z})=>({x0:x-.22,x1:x+.22,z0:z-.22,z1:z+.22}))];
    const signs = layoutStreetNameSigns(graph,extension.intersectionIds,surface,solids);
    if (process.env.SCAMAUDIT_STREET_SIGNS === "1") {
      console.info("Production corner coverage", signs.length, signs.filter(s=>s.x>130 && s.x<500 && s.z<5 && s.z>-200)
        .map(s=>({id:s.junctionId,x:s.x,z:s.z,roads:s.blades.map(b=>b.name)})));
    }
    expect(signs.length).toBeGreaterThan(25);
    const coverage = new Map<string,number>();
    for(const {junctionId} of signs)coverage.set(junctionId,(coverage.get(junctionId)??0)+1);
    expect(coverage.size).toBeGreaterThanOrEqual(39);
    expect([...coverage.values()].filter(n=>n>=2).length).toBeGreaterThan(15);
    expect(Math.max(...coverage.values())).toBe(4);
    expect(signs.some(s=>s.junctionId===D32_PED_CROSSING_ID)).toBe(false);
    for (const s of signs) {
      expect(surface.onSidewalkFootprint(s.footprint),s.junctionId).toBe(true);
      expect(surface.intersectsReservation(s.footprint),s.junctionId).toBe(false);
      expect(solids.some(r=>overlaps(r,s.footprint)),s.junctionId).toBe(false);
    }
  });
});
