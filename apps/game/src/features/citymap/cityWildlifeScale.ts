/**
 * Physical scale in meters. These GLBs have different native units, and a wing's
 * height in the bind pose does not say anything about its open wingspan.
 */
export const CITY_FLYING_ANIMAL_MEASUREMENTS = {
  // Bill to tail along Z in the bind pose. Use the smaller 23 cm city-dove size.
  dove: { meters: 0.23, modelUnits: 19.93574 },
  // The creator does not identify the species; use a medium garden butterfly's 7 cm span.
  // Wings measured tip-to-tip along X at their widest in metarig|3.
  butterfly: { meters: 0.07, modelUnits: 138.17775 },
  // Papilio ulysses: ~106–108 mm wingspan (James Cook University). Measured in the fly clip.
  "ulysses-butterfly": { meters: 0.107, modelUnits: 2.34296 },
} as const;

export function cityFlyingAnimalScale(kind: string): number | undefined {
  if (!Object.hasOwn(CITY_FLYING_ANIMAL_MEASUREMENTS, kind)) return undefined;
  const { meters, modelUnits } = CITY_FLYING_ANIMAL_MEASUREMENTS[kind as keyof typeof CITY_FLYING_ANIMAL_MEASUREMENTS];
  return meters / modelUnits;
}
