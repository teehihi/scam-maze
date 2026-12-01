/** The 3/2 boulevard's commercialTower[4]; do not apply to the reused sign at Landmark Park. */
export const SAIGON_COFFEE_SITE = { x:77,z:-99,width:15,depth:15,height:48 } as const;
export const SAIGON_COFFEE_PODIUM_HEIGHT = 6.8;
/** Both the glass shop and the open terrace are under the original tower podium roof. */
export const SAIGON_COFFEE_SHELTER = {
  x0:69.2,x1:84.8,z0:-106.8,z1:-91.19,y:6.8,
} as const;
export const isSaigonCoffeeTower=(expanded:boolean,x:number,z:number)=>
  expanded && x===SAIGON_COFFEE_SITE.x && z===SAIGON_COFFEE_SITE.z;
