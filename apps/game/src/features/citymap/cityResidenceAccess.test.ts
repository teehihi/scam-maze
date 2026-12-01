import * as T from "three";
import { describe, expect, it } from "vitest";
import { DRIVE_SURFACE, makePoolWalkGeometry, makeResidenceApproachGeometry, makeResidenceDrivewayGeometry, POOL_POSTS, POOL_WALK } from "./cityResidenceAccess";
import { garageRampY, planResidenceDriveway, residenceGateApron, RESIDENCE_GARAGE, RESIDENCE_POOL } from "./cityResidenceAmenitiesPlan";
import { GATE, RESIDENCE_TOWERS } from "./cityResidencePlan";
import { planResidencePathLamps } from "./cityResidencePathLights";
import { generateCity } from "./cityGen";
import { unionResidencePaving } from "./cityResidencePaving";
import { buildCitySurface, CITY_ASPHALT_TILE_METERS } from "./citySurface";

const parcel={x0:128.95,x1:260.5385,z0:15.1708,z1:153.6852};
const ray=new T.Raycaster(undefined,new T.Vector3(0,-1,0));
function sample(mesh:T.Mesh,x:number,z:number){
  ray.ray.origin.set(x,10,z);return ray.intersectObject(mesh);
}

describe("Sông Xanh asphalt and pedestrian connections",()=>{
  it("connects every drivable lane without stacked road faces or stuck-on texture seams",()=>{
    const geo=makeResidenceDrivewayGeometry(parcel),m=new T.Mesh(geo,new T.MeshBasicMaterial());
    for(const [x,z] of [[194.45,18.2],[194.45,25.8],[184.45,27.42],[135.31,28.11],[135.24,100.17],
      [136.21,140.14],[171.44,140.45],[150.3,138.46],[173.42,112.18],[174.04,27.97]]) {
      const hits=sample(m,x,z);
      expect(hits).toHaveLength(1);
      expect(hits[0].point.y).toBeCloseTo(DRIVE_SURFACE,4);
      expect(hits[0].uv?.x).toBeCloseTo(x/CITY_ASPHALT_TILE_METERS,4);
      expect(hits[0].uv?.y).toBeCloseTo(z/CITY_ASPHALT_TILE_METERS,4);
    }
    expect(sample(m,149.7,126)).toHaveLength(0); // don't pave over the B1 opening
    const joint=sample(m,149.5,RESIDENCE_GARAGE.ramp.z1+.002)[0];
    expect(joint.point.y).toBeCloseTo(garageRampY(RESIDENCE_GARAGE.ramp.z1)-.008,3);
  });

  it("provides a clear loop with room for a car and a branch into the B1 ramp",()=>{
    const roads=planResidenceDriveway(parcel);
    const mesh = new T.Mesh(makeResidenceDrivewayGeometry(parcel),new T.MeshBasicMaterial());
    const chain = [[194.25,17.45],[194.25,27],[133.65,27],[133.65,141],[172.65,141],[172.65,27],[193.3,27],
      [172.65,27],[172.65,141],[150,141],[150,138.2]];
    const blocked: Array<{x0:number;x1:number;z0:number;z1:number}> = [
      ...RESIDENCE_TOWERS.map(({x,z})=>({x0:x-16.35,x1:x+16.35,z0:z-17.76,z1:z+17.76})),
      ...planResidencePathLamps(parcel).map(({x,z})=>({x0:x-.25,x1:x+.25,z0:z-.25,z1:z+.25})),
    ];
    for(let i=1;i<chain.length;i++){
      const [ax,az]=chain[i-1], [bx,bz]=chain[i], steps=Math.ceil(Math.hypot(bx-ax,bz-az)*2);
      for(let j=0;j<=steps;j++) {
        const x=ax+(bx-ax)*j/steps,z=az+(bz-az)*j/steps;
        for(const [dx,dz] of [[-.9,0],[.9,0],[0,-.4],[0,.4]]) {
          const xx=x+dx+.013,zz=z+dz+.017;
          expect(sample(mesh,xx,zz)).not.toHaveLength(0);
          expect(blocked.some(b=>xx>b.x0&&xx<b.x1&&zz>b.z0&&zz<b.z1)).toBe(false);
        }
      }
    }
    for(const [x,z] of [[254.5,94],[254.5,111],[254.5,132],[194.25,43]])expect(sample(mesh,x,z)).toHaveLength(0);
    expect(roads.garage.z0).toBe(RESIDENCE_GARAGE.ramp.z1);
  });

  it("opens the Calmette curb at the driveway while retaining sidewalks on both sides",()=>{
    const city=generateCity(undefined,{realWorld:true,apartmentClearance:true});
    const site=city.apartmentClearance!.parcel;
    const apron=residenceGateApron(site);
    const ground=buildCitySurface(city);
    const mesh=new T.Mesh(makeResidenceDrivewayGeometry(site),new T.MeshBasicMaterial());
    expect(ground.onSurface(GATE.x,apron.z0-.04,"asphalt")).toBe(true);
    expect(sample(mesh,GATE.x+.03,apron.z0+.01)[0].point.y).toBeCloseTo(.001,3);
    expect(sample(mesh,GATE.x+.03,apron.z0-.01)).toHaveLength(0);
    const z=apron.z0+.4;
    expect(ground.onSurface(GATE.x,z,"sidewalk")).toBe(false);
    for(const x of [apron.x0-.9,apron.x1+.9])expect(ground.onSurface(x,z,"sidewalk")).toBe(true);
    expect(ground.onSurface(GATE.x,5.1,"sidewalk")).toBe(true);
  },15000);

  it("unites crossing pavers instead of painting two faces over the same floor",()=>{
    const approach=new T.Mesh(makeResidenceApproachGeometry(parcel),new T.MeshBasicMaterial());
    for(const [x,z] of [[237.7,131.28],[228.6,131.67],[197.99,45.62]])expect(sample(approach,x,z)).toHaveLength(1);
    expect(sample(approach,174.13,72.6)).toHaveLength(0); // the marked crosswalk uses the same asphalt below
    const strips=unionResidencePaving([[[0,0],[4,0],[4,2],[0,2]],[[1,-1],[3,-1],[3,4],[1,4]]]);
    const area=strips.reduce((sum,poly)=>sum+poly.reduce((acc,[x,z],i)=>{
      const [nx,nz]=poly[(i+1)%poly.length];return acc+x*nz-z*nx;
    },0)/2,0);
    expect(area).toBeCloseTo(14); // 8 + 10 - 4
    const slanted=unionResidencePaving([[[0,0],[3,0],[3,3],[0,3]],[[-1,1],[1,-1],[4,2],[2,4]]]);
    expect(slanted.length).toBeGreaterThan(3);
  });

  it("keeps a continuous pedestrian surface from park entrance to pool deck beside the lamps",()=>{
    const geo=makePoolWalkGeometry(),m=new T.Mesh(geo,new T.MeshBasicMaterial());
    const deck=RESIDENCE_POOL.deck;
    for(const [x,z] of POOL_WALK.slice(1)) {
      const coveredByDeck=x>=deck.x0&&z<=deck.z1;
      expect(sample(m,x+.025,z)).toHaveLength(coveredByDeck?0:1);
    }
    expect(POOL_WALK[0]).toEqual([225,112]);
    const end=POOL_WALK.at(-1)!;
    expect(end[0]).toBeGreaterThan(RESIDENCE_POOL.deck.x0);
    expect(end[1]).toBeLessThan(RESIDENCE_POOL.deck.z1);
    expect(sample(m,226.12,81.63)[0].point.y).toBeCloseTo(.19,2);
    expect(sample(m,229.15,78.8)).toHaveLength(0); // the deck is the only top here
    const approach=new T.Mesh(makeResidenceApproachGeometry(parcel),new T.MeshBasicMaterial());
    expect(sample(approach,198.13,48.99)).toHaveLength(1);
    expect(sample(approach,198.13,49.01)).toHaveLength(0);
    expect(sample(approach,224.88,111.99)).toHaveLength(0);
    expect(sample(approach,224.88,112.01)).toHaveLength(1);
    for(const [x,z] of POOL_POSTS)expect(sample(m,x,z)).toHaveLength(0);
  });
});
