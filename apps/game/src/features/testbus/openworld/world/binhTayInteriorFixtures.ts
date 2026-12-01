import { CURB_HEIGHT, rect, type Solid } from "../simulation/boarding";

type Stall = { id: string; x: number; z: number; yaw: number; width: number; depth: number; kind: "cloth" | "bakery" | "produce" | "meat" };
export type MarketModel = "produce-crate-stall" | "foam-spring-onions" | "meat" | "rau-a" | "rau-b" | "clothes-rack" | "produce" | "bakery" | "cloth" | "display-case" | "stock-shelf" | "crate" | "sack" | "apples" | "wall-fan";
export interface MarketFixture {
  model: MarketModel;
  x: number;
  y: number;
  z: number;
  yaw: number;
  width: number;
  depth: number;
  height?: number;
  /** The wall fan is mounted at its centre, unlike fixtures standing on the floor. */
  centerY?: boolean;
  solid?: boolean;
  tint?: string;
}
export interface MarketJar {
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
  stock: number;
}

function local(stall: Stall, across: number, forward: number) {
  const c = Math.cos(stall.yaw), s = Math.sin(stall.yaw);
  return { x: stall.x + c * across + s * forward, z: stall.z - s * across + c * forward };
}

/** The old stall centres and collision zones are the layout authority. Extra stock stays behind
 * each serving counter, never narrowing the three entrances or the courtyard walking loop. */
export function planBinhTayInterior(stalls: readonly Stall[]) {
  const y = CURB_HEIGHT + 0.014;
  const fixtures: MarketFixture[] = [];
  const jars: MarketJar[] = [];
  for (const [i, stall] of stalls.entries()) {
    const localFixture = (model: MarketModel, u: number, v: number, w: number, d: number, h?: number,
      elevation = y, angle = 0, solid = false, tint?: string) => {
      fixtures.push({
        model, ...local(stall,u,v), y:elevation, yaw:stall.yaw+angle,
        width:w, depth:d, height:h, solid, tint,
      });
    };
    const glassCounter = stall.kind === "bakery" && stall.id !== "A2";
    const vegetables=stall.id==="A6"?"rau-a":stall.id==="B5"?"rau-b":undefined;
    if(stall.id==="A4"){
      localFixture("clothes-rack", -.15, -.19, 1.59, .57, 1.65, y, 0, true);
    }else{
      localFixture(glassCounter ? "display-case" : vegetables ?? stall.kind, 0, glassCounter ? 0.07 : 0,
        stall.width - (glassCounter ? 0.16 : 0.08), glassCounter ? 1.06 : stall.depth - 0.08,
        glassCounter ? 1.17 : vegetables ? .64 : stall.kind==="meat" ? 1.92 : undefined,
        y, vegetables==="rau-b" ? Math.PI : 0);
    }
    if (stall.kind === "bakery" || stall.id === "B2") {
      localFixture("stock-shelf", 0, -1.71, 2.40, 0.65, 2.19, y, 0, true,
        ["#e0dbce", "#dfded2", "#cecab8"][i%3]);
    }
    if (stall.id === "B5") {
      // Restock below the shutters, behind the original low vegetable bowls.
      // The two small boxes stay in the vendor strip, not across the red aisle line.
      localFixture("produce-crate-stall", 0, -1.935, 2.57, 1.16, 1.93, y, 0, true);
      localFixture("foam-spring-onions", -1.27, -1.14, .66, .43, .53, y, .10, true);
      localFixture("foam-spring-onions", 1.32, -1.17, .62, .38, .48, y, -.21, true);
    }
    if (stall.kind === "produce") {
      // The crates and sack at the sides face slightly different angles, never floating above the stall.
      localFixture("apples", i%2===0 ? -.79 : .79, -.93, .53, .42, .31, y+.37, .09);
      localFixture("crate", i%2===0 ? -.79 : .79, -.93, .49, .48, .37, y, .09, true);
      localFixture("sack", i%2===0 ? .76 : -.76, -.95, .36, .37, .51, y, -.13, true);
    } else if (stall.kind === "cloth") {
      // Only the less prominent side of a cloth display gets folded-stock crates.
      localFixture("crate", -.65, -1.33, .56, .51, .42, y, -.04, true);
      localFixture("crate", -.65, -1.34, .48, .47, .24, y+.42, .09);
      localFixture("sack", .68, -1.32, .33, .34, .41, y, .12, true, "#dacdb7");
    }
    if (glassCounter) {
      const side = i % 2 === 0 ? 1 : -1;
      localFixture("crate", side * 0.51, 0.05, 0.59, 0.42, 0.35, y, 0.04);
      localFixture("sack", side * 0.51, 0.05, 0.42, 0.33, 0.36, y + 0.35, -0.11);
      localFixture("crate", -side * 0.49, 0.03, 0.55, 0.45, 0.28, y, -0.02);
      localFixture("sack", -side * 0.48, 0.02, 0.36, 0.33, 0.38, y + 0.28, 0.12, false, "#dcceaa");
      // The model has a lower glass bay with a tray and a full glass top.
      // Inset jars sit on the tray and a couple sample jars sit on the glass.
      const tray = 1.17 * 0.762;
      for (let row = 0; row < 2; row++) for (let j = 0; j < 9; j++) {
        if ((i === 4 && j === 4) || (i !== 4 && j === 5 && row > 0)) continue;
        const u = -0.91 + j * 0.224 + Math.sin(i * 2 + j) * 0.017;
        const v = 0.24 - row * 0.30 + Math.cos(i + j * 3) * 0.018;
        jars.push({
          ...local(stall, u, v), y: y + tray,
          radius: 0.079 + ((i + j * 7 + row * 2) % 6) * 0.003,
          height: (row ? 0.205 : 0.13) + ((i * 3 + j + row * 5) % 5) * 0.010,
          stock: (j + row * 3 + i) % 5,
        });
      }
      for (let j = 0; j < 5; j++) {
        jars.push({
          ...local(stall, side * (0.28 + j * 0.154), -0.18 + (j % 2) * 0.27),
          y: y + 1.17, radius: 0.080 + (j % 3) * 0.012,
          height: 0.145 + (j % 4) * 0.047, stock: (i + j) % 5,
        });
      }
    }
  }
  for (const z of [-147.4,-141.1,-134.9,-129.9,-123.4,-117.5,-110.6]) {
    fixtures.push({ model:"wall-fan", x:-37.98, y:3.08,z, yaw:Math.PI/2,
      width:.56,depth:.22,height:.56,centerY:true });
  }
  return { fixtures, jars };
}

export function marketFixtureSolid(fixture: MarketFixture): Solid | undefined {
  if (!fixture.solid) return undefined;
  const s = Math.abs(Math.sin(fixture.yaw)), c = Math.abs(Math.cos(fixture.yaw));
  return rect(fixture.x,fixture.z,
    fixture.depth*s+fixture.width*c,fixture.depth*c+fixture.width*s);
}
