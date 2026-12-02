import type { CityBuilding, CityRect } from "./cityGen";
import type { Part } from "./cityMesh";

/** Keep commercial dressing in the near playable corridor, not on every generated lot. */
export const CITY_RETAIL_MAX_BAYS = 24;
export const CITY_RETAIL_ATLAS = { columns: 2, uPad: 8 / 1024, vPad: 5 / 1024 } as const;
export const CITY_RETAIL_DEPTH = .62;
export type RetailKind = "cafe" | "food" | "shop" | "repair";

const finishes: Record<RetailKind, { tile: number; casing: string; infill: string; fascia: string }> = {
  cafe: { tile: 0, casing: "#473e32", infill: "#665844", fascia: "#52412c" },
  food: { tile: 2, casing: "#4e372b", infill: "#716252", fascia: "#723e2c" },
  shop: { tile: 4, casing: "#3c5554", infill: "#536766", fascia: "#214d4c" },
  repair: { tile: 6, casing: "#525a5b", infill: "#444443", fascia: "#344a59" },
};

export interface CityRetailSurface {
  kind: "sign" | "display";
  tile: number;
  x: number;
  y: number; // center
  z: number;
  width: number;
  height: number;
  yaw: number;
}

export interface CityRetailBay {
  buildingId: string;
  kind: RetailKind;
  parts: Part[];
  sign: CityRetailSurface;
  display: CityRetailSurface;
  bounds: CityRect;
}

interface PlanOptions {
  offset: number;
  width: number;
  facadeHeight: number;
  variation: number;
}

/**
 * A shop bay occupies an existing ground-floor frontage only. Its wall gives the
 * recessed shelves and display panels an opaque backdrop; no new interior or collider.
 * Local +z faces the street, so shutters, signage and frames agree on every orientation.
 */
export function planCityRetailBay(building: CityBuilding, o: PlanOptions): CityRetailBay | null {
  const { width, offset, facadeHeight, variation } = o;
  if (building.anchor || building.walkable || building.shuttered || building.on !== "street" ||
    width < 3.2 || facadeHeight < 3.25 || !Object.hasOwn(finishes, building.kind)) return null;
  const kind = building.kind as RetailKind;
  const f = finishes[kind];
  const side = building.facing;
  const cx = (building.x0 + building.x1) / 2, cz = (building.z0 + building.z1) / 2;
  const alongX = side === "s" || side === "n";
  const wallX = alongX ? cx + offset : side === "e" ? building.x1 : building.x0;
  const wallZ = !alongX ? cz + offset : side === "s" ? building.z1 : building.z0;
  const outX = side === "e" ? 1 : side === "w" ? -1 : 0;
  const outZ = side === "s" ? 1 : side === "n" ? -1 : 0;
  const yaw = side === "s" ? 0 : side === "e" ? Math.PI / 2 : side === "n" ? Math.PI : -Math.PI / 2;
  const point = (x: number, d: number) => ({
    x: wallX + x * outZ + d * outX,
    z: wallZ - x * outX + d * outZ,
  });
  const a = point(-width / 2 + .045, .01), b = point(width / 2 - .045, CITY_RETAIL_DEPTH);
  const bounds = { x0: Math.min(a.x,b.x), x1: Math.max(a.x,b.x), z0: Math.min(a.z,b.z), z1: Math.max(a.z,b.z) };
  const parts: Part[] = [];
  const put = (x: number, y: number, depth: number, w: number, h: number, d: number, color: string) => {
    parts.push({ ...point(x, depth), y, sx: w, sy: h, sz: d, ry: yaw, color });
  };
  const w = width - .21;
  const stone = variation % 2 ? "#b7ab97" : "#b9b5a8";
  put(0,.045,.066,width-.09,3.25,.102,stone);
  // Recess set inside the opaque podium: all projecting pieces are trims above grade.
  put(0,.16,.133,w-.16,2.52,.066,f.casing);
  put(0,.15,.182,w-.27,2.43,.055,f.infill);
  put(0,.045,.125,w,.105,.21,"#897e6d");
  const signWidth = kind === "cafe" ? Math.min(3.35, w*.86) : Math.min(3.9,w*.96);
  const signHeight = signWidth / 7;
  const signBase = kind === "cafe" ? 2.77 : 2.70;
  const signDepth = kind === "shop" ? .235 : .192;
  put(0,signBase,signDepth-.055,signWidth+.058,signHeight+.034,.108,f.fascia);
  const sign: CityRetailSurface = {
    kind: "sign", ...point(0,signDepth+.004), y:signBase+signHeight*.51,
    width:signWidth, height:signHeight, tile:f.tile+variation%2, yaw,
  };
  // Recessed photographic display texture, not a translucent window or an enterable interior.
  // The real counter, shutter, door frames and sunshade break up the view in the foreground.
  const display: CityRetailSurface = {
    kind: "display", ...point(0,.217), y:1.385, width:w-.30, height:2.39, tile:f.tile/2, yaw,
  };

  const frame = (u:number, material=f.casing) => put(u,.16,.233,.062,2.46,.101,material);
  if (kind === "cafe") {
    // Dark slim timber storefront, side pickup counter, wood kick panel and transom.
    for (const u of [-.43,-.18,.32,.43]) frame(w*u);
    put(0,2.43,.236,w*.91,.071,.084,"#372a23");
    put(w*.235,.14,.247,w*.39,.44,.096,"#594235");
    put(-w*.29,.99,.36,w*.27,.066,.37,"#7d5c3e");
    put(-w*.29,1.056,.206,w*.23,1.27,.037,"#433831");
    put(0,2.655,.277,w*.88,.073,.53,"#40382e");
    put(0,2.612,.289,w*.70,.017,.078,"#b28a52");
  } else if (kind === "food") {
    // Open counter frontage: enamel kick tiles, menu panel and a low sunshade.
    put(0,2.624,.321,w*.99,.086,.56,"#876c55");
    put(0,2.515,.575,w*.97,.112,.048,"#81604b");
    for (const u of [-.43,-.17,.43]) frame(w*u);
    put(w*.142,.17,.26,w*.48,.834,.145,"#8a6854");
    put(w*.142,1.014,.305,w*.51,.052,.224,"#ad9c81");
    put(w*.33,1.18,.247,w*.135,.78,.027,"#bc9c71");
    put(w*.142,.47,.338,w*.415,.028,.024,"#a47d62");
  } else if (kind === "shop") {
    // Broad aluminium glazing, asymmetric pair of sliding doors, a cool backlit fascia.
    for (const u of [-.43,-.22,.07,.31,.43]) frame(w*u,"#536367");
    put(0,2.285,.236,w*.91,.065,.072,"#5d6c6c");
    put(0,2.61,.29,w*.91,.059,.39,"#4a625e");
    put(0,2.577,.321,w*.79,.023,.047,"#b6c4ac");
  } else {
    // Mechanic's largely open frontage: corrugated shutter head, painted jambs, bench.
    for (const u of [-.45,.45]) frame(w*u,"#465662");
    put(0,2.215,.228,w*.91,.391,.086,"#687579");
    for (const h of [2.25,2.34,2.43,2.52]) put(0,h,.277,w*.89,.021,.026,"#47565b");
    put(w*.245,.18,.259,w*.29,.59,.141,"#645748");
    put(w*.245,.772,.278,w*.31,.07,.178,"#756650");
    put(-w*.338,.176,.207,w*.16,1.20,.024,"#746451");
  }
  return { buildingId: building.id, kind, parts, sign, display, bounds };
}
