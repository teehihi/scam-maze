/** Original Megascans derivatives are supplied separately by the license holder. */
export const HOA_HUNG_QUIXEL_URL = "__scammaze-local/hoa-hung/";
export const HOA_HUNG_SURFACES = { deck: "ugiscdsew", wall: "ug3sbcady", floor: "ugtmehro" } as const;
export const HOA_HUNG_MAPS = ["Albedo", "Normal", "Roughness", "AO"] as const;
export const HOA_HUNG_MODELS = { pillar: "ukigcctfa.glb", rubble: "tgdtfg0da.glb", fragment: "tl0kcdmiw.glb" } as const;
export type HoaHungSurface = keyof typeof HOA_HUNG_SURFACES;
export const hoaHungMapFile = (id: string, kind: typeof HOA_HUNG_MAPS[number]) => `${id}_1K_${kind}.jpg`;
export const HOA_HUNG_PACK_FILES = [
  ...Object.values(HOA_HUNG_SURFACES).flatMap(id => HOA_HUNG_MAPS.map(kind => hoaHungMapFile(id, kind))),
  ...Object.values(HOA_HUNG_MODELS),
];
