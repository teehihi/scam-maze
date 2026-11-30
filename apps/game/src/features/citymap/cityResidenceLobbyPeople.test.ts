import { describe, expect, it } from "vitest";
import { lobbyVisitorSpot, RECEPTION_STAFF_POINT } from "./cityResidenceLobbyPeople";
import { canStandInTower, RESIDENCE_LEVELS } from "./cityResidencePlan";
describe("Sông Xanh lobby staff and visitor",()=>{
  const ground=RESIDENCE_LEVELS[0];
  const nav={ liftOpen:false, insideLift:false };
  it("puts the receptionist behind the counter and outside its collider",()=>{
    expect(RECEPTION_STAFF_POINT.z).toBeLessThan(5.42);
    expect(canStandInTower(ground,RECEPTION_STAFF_POINT.x,RECEPTION_STAFF_POINT.z,nav)).toBe(true);
  });
  it("keeps the entire resident loop clear of furniture and off the main lift axis",()=>{
    for(let j=0;j<=180;j++){
      const p=lobbyVisitorSpot(j/180);
      expect(p.x).toBeGreaterThan(2.9);
      expect(canStandInTower(ground,p.x,p.z,nav,.33),`route sample ${j} at ${p.x},${p.z}`).toBe(true);
    }
    expect(lobbyVisitorSpot(0).distanceTo(lobbyVisitorSpot(1))).toBeCloseTo(0);
  });
});
