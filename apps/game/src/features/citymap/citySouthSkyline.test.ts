import { describe, expect, it } from "vitest";
import { isSouthSkylineTower, southBackdropPlan, southTowerParts } from "./citySouthSkyline";

describe("Sông Xanh south outlook",()=>{
  const frame={x0:-420,x1:800,z0:-470,z1:320};
  const river={id:"saigon-river",name:"Sông Sài Gòn",x0:720,x1:800,z0:-470,z1:320};
  it("keeps non-playable scenery beyond the map, off the river",()=>{
    const b=southBackdropPlan(frame,[river]);
    expect(b.buildings.length).toBeGreaterThan(100);
    for(const p of [...b.buildings,...b.ground,...b.roof]){
      expect(p.z-p.sz/2).toBeGreaterThanOrEqual(frame.z1);
      expect(p.x+p.sx/2).toBeLessThan(river.x0);
    }
    expect(b).toEqual(southBackdropPlan(frame,[river]));
  });
  it("breaks the roof silhouette without growing the original tower footprint",()=>{
    const r={x0:143,x1:160,z0:139,z1:153};
    expect(isSouthSkylineTower(r)).toBe(true);
    const parts=southTowerParts(r,9,37,"#dad6cb");
    expect(parts.windows.length).toBeGreaterThan(10);
    expect(parts.roofs.length).toBeGreaterThan(3);
    expect(parts.walls.at(-1)!.sx).toBeLessThan(4.3);
    for(const p of Object.values(parts).flat()){
      expect(p.x-p.sx/2).toBeGreaterThan(r.x0);
      expect(p.x+p.sx/2).toBeLessThan(r.x1);
      expect(p.z-p.sz/2).toBeGreaterThan(r.z0);
      expect(p.z+p.sz/2).toBeLessThan(r.z1);
      expect(p.sy).toBeGreaterThan(0);
    }
  });
});
