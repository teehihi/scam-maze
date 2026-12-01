// Expansion-only seam: the authored 3/2 north sidewalk meets the rendered Bùi Thị Xuân approach.
export const D32_PECHONIMEX_MOUTH = { x0:113.6,x1:126.4,z0:-86.6,z1:-82 } as const;

export function onPechonimexMouth(x:number,z:number) {
  const p=D32_PECHONIMEX_MOUTH;
  return x>p.x0 && x<p.x1 && z>=p.z0 && z<=p.z1;
}

export function d32SidewalkSpans(north:boolean,cityExpansion:boolean): readonly (readonly [number,number])[] {
  if(!cityExpansion) return [[6.8,50],[62,128]];
  if(!north)return [[6.8,128]]; // Hải Triều meets 3/2 only from the north.
  const {x0,x1}=D32_PECHONIMEX_MOUTH;
  return [[6.8,50],[62,x0],[x1,128]];
}

export function d32NorthSidewalkFixtureX(x:number,cityExpansion:boolean):number|null {
  if(!cityExpansion || x<D32_PECHONIMEX_MOUTH.x0 || x>D32_PECHONIMEX_MOUTH.x1)return x;
  return x===118 ? 112.35 : x===125 ? 127.22 : null;
}
