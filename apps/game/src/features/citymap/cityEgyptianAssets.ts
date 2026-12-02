/** Names are kept in sync between the runtime, the loopback server and private builds. */
export const EGYPTIAN_GAMEPLAY_FILES = [
  "egyptian-robed-rigged.glb",
  "egyptian-commander-rigged.glb",
  "egyptian-resident-rigged.glb",
] as const;

export type EgyptianGameplayFile = (typeof EGYPTIAN_GAMEPLAY_FILES)[number];
