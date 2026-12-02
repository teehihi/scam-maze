export const HUMANO_STATIC_FILES = ["humano-shopping-woman.glb", "humano-shopping-man.glb", "humano-arab-man.glb"] as const;
export const HUMANO_WALK_FILES = ["humano-walk-w5.glb", "humano-walk-w3.glb"] as const;
export const HUMANO_TALK_FILE = "humano-talk-st3.glb";
export const HUMANO_LISTEN_FILE = "humano-listen-sl3.glb";
export const HUMANO_GAMEPLAY_FILES = [...HUMANO_STATIC_FILES, ...HUMANO_WALK_FILES, HUMANO_TALK_FILE, HUMANO_LISTEN_FILE] as const;
