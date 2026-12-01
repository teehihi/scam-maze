import { describe, expect, it } from "vitest";
import { buildCityMesh } from "./cityMesh";
import type { City, CityStreet } from "./cityGen";
import { buildCitySurface, type SurfacePoint } from "./citySurface";
import { buildCityStreetscape } from "./cityStreetscape";
import { allowedGeneratedProp, boundsAt, makeClearanceIndex, makeRoadMouthIndex, planCrossingLandings } from "./cityRoadFurnitureClearance";

const avenue:CityStreet={id:"AV",name:"Avenue",widthM:21.2,klass:"avenue",points:[[0,0],[150,0]]};
const crossing={a:{x:65,z:-12.2},b:{x:65,z:12.2},halfWidth:1.55};
function synthetic(streets:CityStreet[]= [avenue]){
  return {
    streets,water:[],decks:[],buildings:[],props:[],districts:[],blocks:[],parks:[],anchors:[],
    pois:[],frame:{x0:-160,x1:160,z0:-150,z1:150},metrics:{anchorsServedByRealWorld:[]},
    core:{streetId:"OTHER",x0:0,x1:0,z:0,entrances:[]},
  } as unknown as City;
}

describe("generated pedestrian landing clearance",()=>{
  const city=synthetic();
  const surface=buildCitySurface(city,{authoredBounds:[]});
  const land=planCrossingLandings([crossing],surface);

  it("finds both real asphalt edges, joins the sidewalk and reserves accurate ramp/median geometry",()=>{
    expect(land.landings).toHaveLength(2);
    expect(land.landings[0].edge.z).toBeCloseTo(-10.6,2);
    expect(land.landings[1].edge.z).toBeCloseTo(10.6,2);
    expect(land.rampAt(65,10.607)).toBeCloseTo(0,2);
    expect(land.rampAt(65,11.625)).toBeCloseTo(.5,2);
    expect(land.rampAt(65,12.648)).toBeCloseTo(1,2);
    expect(land.rampAt(65,14)).toBeUndefined();
    expect(land.hitsLanding(boundsAt(65,11.5,.4))).toBe(true);
    expect(land.hitsCrossing(boundsAt(65,0,.6))).toBe(true);
    expect(land.onCrossing(65,0)).toBe(true);
    expect(land.onCrossing(67,0)).toBe(false);
    expect(land.hitsLanding(boundsAt(67.3,11.5,.32))).toBe(false);
    const cuts=land.crossingCuts({x:0,z:0},1,0,150);
    expect(cuts).toHaveLength(1);
    expect(cuts[0][0]).toBeCloseTo(62.58,5);
    expect(cuts[0][1]).toBeCloseTo(67.42,5);
    const poly:SurfacePoint[]=[[62,10.6],[68,10.6],[68,13.4],[62,13.4]];
    const pieces=land.splitSidewalk(poly);
    expect(pieces.ramps).toHaveLength(1);
    expect(pieces.flat.length).toBeGreaterThan(0);
  });

  it("does not turn an invalid or building-blocked crossing into a median opening",()=>{
    const obstructed=buildCitySurface(city,{
      authoredBounds:[],protectedSolids:[{x0:60,x1:70,z0:10.5,z1:14}],
    });
    expect(planCrossingLandings([crossing],obstructed).landings).toHaveLength(0);
    const noPavement={a:{x:65,z:-50},b:{x:65,z:50},halfWidth:1.5};
    expect(planCrossingLandings([noPavement],surface).landings).toHaveLength(0);
  });

  it("rejects props by footprint (including those centred outside asphalt), not every courtyard prop",()=>{
    expect(allowedGeneratedProp({kind:"tree",x:65,z:11.5,rot:0,streetId:"AV"},surface,land)).toBe(false);
    expect(allowedGeneratedProp({kind:"moto",x:52,z:10.85,rot:Math.PI/2,streetId:"AV"},surface,land)).toBe(false);
    expect(allowedGeneratedProp({kind:"bin",x:46,z:11.4,rot:0,streetId:"AV"},surface,land)).toBe(true);
    expect(allowedGeneratedProp({kind:"tree",x:65,z:21,rot:0},surface,land)).toBe(true);
  });

  it("removes curb barriers at both ends in the render plan",()=>{
    const {kerbs}=buildCityStreetscape(city,surface,{crossings:land});
    const sides=kerbs.filter(k=>Math.abs(k.z)>10);
    expect(sides.length).toBeGreaterThan(2);
    expect(sides.every(k=>Math.abs(k.x-65)-k.sx/2>=crossing.halfWidth)).toBe(true);
  });

  it("cuts both rendered and collidable island spans without removing the rest of the median",()=>{
    // Outside the real authored world exclusions used by the cityMesh renderer.
    const shifted=synthetic([{...avenue,points:[[1000,400],[1150,400]]}]);
    const shift=(p:{x:number;z:number})=>({x:p.x+1000,z:p.z+400});
    const surface=buildCitySurface(shifted,{authoredBounds:[]});
    const land=planCrossingLandings([{...crossing,a:shift(crossing.a),b:shift(crossing.b)}],surface);
    const {medians,medianSolids,kerbs}=buildCityMesh(shifted,{surface,streetCrossings:land});
    expect(medians).toHaveLength(2);
    expect(medianSolids).toHaveLength(2);
    expect(kerbs).toHaveLength(4);
    expect(medianSolids.every(r=>!land.hitsCrossing(r))).toBe(true);
  });
});

describe("local street planning index",()=>{
  it("deduplicates rectangles spanning many cells and handles negative world coordinates",()=>{
    const a={x0:-80,x1:80,z0:-.02,z1:.02},b={x0:-110,x1:-100,z0:100,z1:120};
    const ix=makeClearanceIndex([a,b]);
    expect(ix.query({x0:-100,x1:100,z0:-5,z1:5})).toEqual([a]);
    expect(ix.hits(boundsAt(-71,0,.2))).toBe(true);
    expect(ix.hits(boundsAt(-90,0,.2))).toBe(false);
  });

  it("detects a T junction and diagonal mouth without considering unrelated streets",()=>{
    const city=synthetic([avenue,
      {id:"T",name:"T branch",klass:"street",widthM:7.2,points:[[28,0],[28,31]]},
      {id:"Y",name:"Y branch",klass:"street",widthM:7.2,points:[[49,-30],[89,0]]},
      {id:"F",name:"Far",klass:"street",widthM:7.2,points:[[130,500],[130,530]]},
    ]);
    const {segments}=buildCitySurface(city,{authoredBounds:[]});
    const cuts=makeRoadMouthIndex(segments).cuts(segments[0]);
    expect(cuts).toHaveLength(2);
    expect(cuts.some(([start,end])=>start<28&&end>28)).toBe(true);
    expect(cuts.some(([start,end])=>start<89&&end>89)).toBe(true);
  });
});
