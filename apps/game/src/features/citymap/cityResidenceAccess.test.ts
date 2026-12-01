import * as T from "three";
import { describe, expect, it } from "vitest";
import { DRIVE_SURFACE, makePoolWalkGeometry, makeResidenceDrivewayGeometry, POOL_POSTS, POOL_WALK } from "./cityResidenceAccess";
import { garageRampY, RESIDENCE_GARAGE, RESIDENCE_POOL } from "./cityResidenceAmenitiesPlan";
import { CITY_ASPHALT_TILE_METERS } from "./citySurface";

const parcel={x0:128.95,x1:260.5385,z0:15.1708,z1:153.6852};
const ray=new T.Raycaster(undefined,new T.Vector3(0,-1,0));
function sample(mesh:T.Mesh,x:number,z:number){
  ray.ray.origin.set(x,10,z);return ray.intersectObject(mesh);
}

describe("Sông Xanh asphalt and pedestrian connections",()=>{
  it("connects every drivable lane without stacked road faces or stuck-on texture seams",()=>{
    const geo=makeResidenceDrivewayGeometry(parcel),m=new T.Mesh(geo,new T.MeshBasicMaterial());
    for(const [x,z] of [[194.45,18.2],[194.45,25.8],[194.45,33.42],[135.31,28.11],[135.24,100.17],
      [136.21,140.14],[197.44,140.45],[150.3,138.46],[255.42,140.18],[255.04,27.97]]) {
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

  it("keeps a continuous pedestrian surface from park entrance to pool deck beside the lamps",()=>{
    const geo=makePoolWalkGeometry(),m=new T.Mesh(geo,new T.MeshBasicMaterial());
    for(const [x,z] of POOL_WALK.slice(1,-1))expect(sample(m,x+.025,z)).not.toHaveLength(0);
    expect(POOL_WALK[0]).toEqual([225,112]);
    const end=POOL_WALK.at(-1)!;
    expect(end[0]).toBeGreaterThan(RESIDENCE_POOL.deck.x0);
    expect(end[1]).toBeLessThan(RESIDENCE_POOL.deck.z1);
    expect(sample(m,229.15,78.8)[0].point.y).toBeCloseTo(.189,2);
    for(const [x,z] of POOL_POSTS)expect(sample(m,x,z)).toHaveLength(0);
  });
});
