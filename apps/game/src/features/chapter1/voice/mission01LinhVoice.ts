// Recorded lines for Linh's Mission 01 street conversation. The numeric stems follow the
// English/Vietnamese order in Loithoaicanthu.md; gameplay assigns each ID only to its matching
// opening, ambient callout, or selected branch response.
import type { GameLocale } from "@scammaze/shared-types";
import { MISSION01_VOICE_BASE } from "../../../config/assetPaths";
import { MISSION01_LINH_VOICE_IDS } from "../../../game/narrative/chapter1/linhVoiceIds";

const STEMS: Readonly<Record<(typeof MISSION01_LINH_VOICE_IDS)[keyof typeof MISSION01_LINH_VOICE_IDS], string>> = {
  [MISSION01_LINH_VOICE_IDS.openingBark]: "linh_01",
  [MISSION01_LINH_VOICE_IDS.opening]: "linh_02",
  [MISSION01_LINH_VOICE_IDS.askHow]: "linh_03",
  [MISSION01_LINH_VOICE_IDS.pushback]: "linh_04",
  [MISSION01_LINH_VOICE_IDS.leave]: "linh_05",
  [MISSION01_LINH_VOICE_IDS.leavingBark]: "linh_06",
  [MISSION01_LINH_VOICE_IDS.followUpLeave]: "linh_07",
  [MISSION01_LINH_VOICE_IDS.followUpStop]: "linh_08",
  [MISSION01_LINH_VOICE_IDS.followUpReport]: "linh_09",
  [MISSION01_LINH_VOICE_IDS.followUpAskHow]: "linh_10",
  [MISSION01_LINH_VOICE_IDS.followUpPushback]: "linh_11",
  [MISSION01_LINH_VOICE_IDS.phoneDetails]: "linh_12",
  [MISSION01_LINH_VOICE_IDS.noWithdrawal]: "linh_13",
  [MISSION01_LINH_VOICE_IDS.depositHesitation]: "linh_14",
  [MISSION01_LINH_VOICE_IDS.phoneDeclined]: "linh_15",
  [MISSION01_LINH_VOICE_IDS.depositPressure]: "linh_16",
  [MISSION01_LINH_VOICE_IDS.regret]: "linh_17",
  [MISSION01_LINH_VOICE_IDS.thanksReport]: "linh_18",
  [MISSION01_LINH_VOICE_IDS.depositPressureFollowUp]: "linh_19",
};
type Mission01LinhVoiceId = (typeof MISSION01_LINH_VOICE_IDS)[keyof typeof MISSION01_LINH_VOICE_IDS];

function isMission01LinhVoiceId(voiceId: string): voiceId is Mission01LinhVoiceId {
  return Object.hasOwn(STEMS, voiceId);
}

/** The recorded Linh clip in the active locale, or null when the voice ID is unknown. */
export function mission01LinhVoiceUrl(
  voiceId: string | null | undefined,
  locale: GameLocale,
  _englishFallback = false,
): string | null {
  if (!voiceId || !isMission01LinhVoiceId(voiceId)) return null;
  const stem = STEMS[voiceId];
  return `${MISSION01_VOICE_BASE}/${locale}/${stem}_${locale}.mp3`;
}
