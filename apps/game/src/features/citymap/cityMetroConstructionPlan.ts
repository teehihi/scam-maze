import { CONSTRUCTION_KIND } from "./cityConstructionLots";
import type { CityBuilding } from "./cityGen";

type SiteMaterial = "concrete" | "ground" | "fence" | "yard";

export type SitePart = {
  x: number; y: number; z: number;
  w: number; h: number; d: number;
  material: SiteMaterial;
  color: string;
  quixel?: "floor" | "deck" | "column" | "rubble";
};

export function hasMetroConstructionVisual(b: CityBuilding): boolean {
  if (b.kind === CONSTRUCTION_KIND) return Math.min(b.x1-b.x0, b.z1-b.z0)>=8;
  return b.kind === "metro-site" && b.anchor === "metro-hoa-hung" &&
    b.x1 - b.x0 >= 15 && b.z1 - b.z0 >= 12;
}

/** Layout the kit facing local -Z, then turn it toward the serving street. */
export function constructionOrientation(b: CityBuilding) {
  const yaw = b.kind !== CONSTRUCTION_KIND ? 0 : {n:0, s:Math.PI, w:Math.PI/2, e:-Math.PI/2}[b.facing];
  const side = Math.abs(yaw) === Math.PI / 2;
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const w = side ? b.z1 - b.z0 : b.x1 - b.x0, d = side ? b.x1 - b.x0 : b.z1 - b.z0;
  const cos = Math.round(Math.cos(yaw)), sin = Math.round(Math.sin(yaw));
  const point = (x:number,z:number) => ({x:cx + x*cos + z*sin,z:cz - x*sin + z*cos});
  return {yaw, side, cx, cz, w, d, point};
}
export function metroConstructionParts(b: CityBuilding): SitePart[] {
  if (!hasMetroConstructionVisual(b)) return [];
  const {w:actualW,d:actualD,side,point} = constructionOrientation(b);
  const w = Math.max(15,actualW), d = Math.max(12,actualD);
  const sx = actualW / w, sz = actualD / d;
  const sy = Math.min(1,b.kind === CONSTRUCTION_KIND ? b.heightM/7 : 1);
  const neighborhood = b.kind === CONSTRUCTION_KIND;
  const out: SitePart[] = [];
  const part = (x: number, y: number, z: number, w: number, h: number, d: number,
    color: string, material: SitePart["material"] = "concrete", quixel?: SitePart["quixel"]) =>
    out.push({...point(x*sx,z*sz), y:y*sy, w: side ? d*sz : w*sx, h:h*sy,
      d: side ? w*sx : d*sz, color, material, quixel});

  // Staged casting: a complete first deck, a shorter second section and exposed column starters.
  const fw = Math.min(15.8, w * .65), fd = Math.min(10, d - 3.2);
  const x0 = -.11 * w, z0 = (neighborhood ? .07 : .10) * d;
  part(0, -.045, 0, w - .6, .073, d - .6, "#c0ae92", "ground");
  part(x0, .03, z0, fw + .45, .19, fd + .30, "#c8c6ba", "concrete", "floor");
  part(x0, 3.20, z0, fw, .25, fd, "#d0cec2", "concrete", "deck");
  part(x0 - fw / 6, 6.38, z0, fw * 2 / 3, .22, fd, "#d8d4c7", "concrete", "deck");
  for (let i = 0; i < 4; i++) {
    const x = x0 + (i / 3 - .5) * (fw - 1.0);
    for (const zs of [-1, 1]) {
      const z = z0 + zs * (fd / 2 - .58);
      part(x, .22, z, .48, 3.12, .48, i % 2 ? "#d2cec2" : "#c8c4b9", "concrete", "column");
      part(x, 3.45, z, .45, i === 3 ? 1.4 : 3.07, .44, "#d2cfc4", "concrete", i !== 3 ? "column" : undefined);
      const starter = i === 3 ? 4.85 : 6.63;
      for (const dx of [-.12,.12]) for (const dz of [-.12,.12]) {
        part(x + dx, starter, z + dz, .025, .47 + ((i + zs + 2) % 3) * .12, .025, "#4a392d", "yard");
      }
    }
    part(x, 2.96, z0, .36, .26, fd - .75, "#978d81", "concrete", "deck");
    if (i < 3) part(x, 6.14, z0, .34, .24, fd - .75, "#a09688", "concrete", "deck");
  }
  for (const zs of [-1, 1]) {
    part(x0, 2.94, z0 + zs * (fd / 2 - .58), fw - .44, .27, .36, "#ada49a", "concrete", "deck");
    part(x0 - fw / 6, 6.10, z0 + zs * (fd / 2 - .58), fw * 2 / 3 - .28, .29, .36, "#a89f92", "concrete", "deck");
  }

  // The closed return and an intermittent rear wall create contrast beneath the open deck.
  part(x0 - fw * .42, .22, z0 + 1.35, .23, 2.72, fd * .62, "#c3c2b7");
  part(x0 - fw * .19, .22, z0 + fd * .40, fw * .54, 2.73, .25, "#c9c6b7");
  for (let i = 0; i < 13; i++) {
    const n = ((i * 7 + 3) % 13) / 13;
    const size = .11 + n * .18;
    part(x0 + fw * (.18 + .16 * n), .221, z0 - fd * (.27 - ((i * 5) % 13) / 39),
      size * 1.25, .045 + .12 * n, size, i % 3 ? "#bfbbaa" : "#a19b8d", "concrete", "rubble");
  }

  // One half-height brick infill bay leaves the other openings visibly unfinished.
  const wallW = fw * .235, brickD = .22;
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 6; col++) {
      const bw = wallW / 6;
      const offset = row % 2 ? .42 * bw : 0;
      const x = x0 - fw * .36 + col * bw + offset;
      part(x, .22 + row * .19, z0 + fd / 2 - .77, bw - .025, .167, brickD,
        ["#865841","#985f47","#95593f","#8a5741"][(col * 5 + row * 3) % 4], "yard");
    }
  }

  // The original solid lot still blocks entry. Show a real perimeter at that boundary
  // instead of leaving an invisible wall after replacing the old enclosed mass.
  const panel = (x: number, z: number, width: number, depth: number, index: number) => {
    const tint = ["#5a7777", "#577272", "#607d7b"][index % 3];
    part(x, .11, z, width, 2.14, depth, tint, "fence");
  };
  const fenceX = w / 2 - .11, fenceZ = d / 2 - .11;
  for (const side of [-1, 1]) {
    const frontage = side * fenceZ + (neighborhood && side === -1 ? .64 : 0);
    const count = Math.ceil((w - .2) / 3.0), pitch = (w - .16) / count;
    for (let i = 0; i < count; i++) {
      const x = (i + .5) * pitch - (w - .16) / 2;
      panel(x, frontage, pitch - .032, .062, i);
    }
    const returnCount = Math.ceil((d - .2) / 3.0), returnPitch = (d - .20) / returnCount;
    for (let i = 0; i < returnCount; i++) {
      const z = (i + .5) * returnPitch - (d - .20) / 2;
      panel(side * fenceX, z, .062, returnPitch - .032, i + 1);
    }
    part(0, .02, frontage, w - .15, .15, .16, "#81786b");
    part(side * fenceX, .02, 0, .16, .15, d - .16, "#81786b");
  }

  // Keep stacks off the frontage: pallets, formwork sheets and steel stock read over the barrier.
  for (let i = 0; i < 5; i++) {
    part(w * .30, .12 + i * .105, -d * .19, Math.min(2.7,w*.35), .07, 1.02, i % 2 ? "#87704f" : "#6d5539", "yard");
  }
  for (let i = 0; i < 7; i++) {
    part(w * .31, .17, .5 + i * .08, 3.05, .037, .029, "#45372f", "yard");
  }
  return out;
}
