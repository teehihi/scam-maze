import { protectBitexcoJunction } from "./bitexcoJunction";
import { expect, it } from "vitest";
import { SaigonTrafficManager } from "../testbus/openworld/traffic";
it("probes the Bitexco junction with mixed traffic", () => {
for (const seed of [3, 11]) {
  const mgr = new SaigonTrafficManager();
  protectBitexcoJunction(mgr);
  (mgr as unknown as { behaviourRng: {s:number}}).behaviourRng.s=seed*7919;
  const staged=[["DBP_W_EB",18,"car"],["HT_N_SB",25,"car"],["HT_S_NB",22,"car"],["DBP_E_WB",24,"van"],["DBP_E_EB",20,"van"],["DBP_W_WB",14,"moto"],["HT_N_NB",18,"moto"],["DBP_W_EB",8,"moto"],["HT_S_SB",20,"moto"]] as const;
  let ix=0;
  for(const [edgeId,s,category] of staged) mgr.spawnVehicle({id:`v${ix++}`,category,edgeId,s,halfWidth:category==="moto"?.38:.95,halfLength:category==="moto"?1:2.3,laneIndex:ix%2 as 0|1,speed:6.5});
  for (const e of mgr.graph.edges.values()) {
    if(e.length<32) continue;
    mgr.spawnVehicle({id:`v${ix++}`,category:"moto",edgeId:e.id,s:e.length*.75,halfWidth:.38,halfLength:1,laneIndex:ix%2 as 0|1,speed:6.2});
  }
  const input={dt:.05,playerX:60,playerY:0,playerZ:-132,playerYaw:0,wetness:0};
  const still=new Map<string,number>();
  let worst = 0;
  let active=new Set<string>(), exits=0;
  for(let i=0;i<2400;i++){
    mgr.step(input);
    const inside=mgr.vehicles.filter(v=>v.turnId&&mgr.graph.turns.get(v.turnId)?.intersectionId==="J_HT_DBP");
    const next=new Set(inside.map(v=>v.id));
    for(const id of active)if(!next.has(id))exits++;
    active=next;
    for(const v of inside) {
       const sec=v.speed<.1?(still.get(v.id)??0)+.05:0;
       still.set(v.id,sec);
       worst = Math.max(worst, sec);
    }
  }
  expect(worst, `seed ${seed}: standing inside the junction`).toBeLessThan(8);
  expect(exits, `seed ${seed}: vehicles clearing the junction`).toBeGreaterThan(25);
}
},60_000)
