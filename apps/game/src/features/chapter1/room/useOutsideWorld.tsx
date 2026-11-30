import { SuperCubStopHud } from "./SuperCubStopHud";
import { isSuperCubStopDialogue } from "./chapterSuperCubDialogue";
import { useEffect, useRef, useState } from "react";
import type { ChapterTimeline } from "../world/chapterTimeline";
import type { Engine as RoomEngine } from "../../roomv2/game/engine";
import { attachOutsideWorld, type OutsideWorldHandle, type OutsideWorldHooks } from "./outsideWorld";
import type { ActiveStoryNpcDialogue, AmbientStreetBark } from "../../testbus/openworld/simulation/storyNpcs";
import type { CrowdReactionBark } from "../../testbus/openworld/simulation/humanPresence";
import type { WeatherPreset } from "../../testbus/openworld/world/AtmosphereSystem";
import type { TransitEvent } from "../../testbus/openworld/simulation/transit";
import { CinemaNpcHud } from "../../testbus/openworld/CinemaNpcHud";
import { DistrictArrivalBanner, StreetActionPrompt } from "../../testbus/openworld/StreetHudElements";
import type { SaigonRadarData } from "../hud/SaigonMinimap";
import type { StoryNpcRuntimeContext } from "../../../game/narrative/chapter1/storyCast";
import type { GameLocale } from "@scammaze/shared-types";
import { i18n, useGameLocale } from "../../../i18n";
import { mission02VoiceUrl } from "../voice/mission02Voice";
import { lineVoiceKey, playLineVoice, stopLineVoice, subscribeLineVoice } from "../device/lineVoice";
import { useTranslation } from "react-i18next";
import type { DogEncounterHud } from "./saigonDog/dogEncounter";


export interface OutsideWorldState {
  /** The street is live around the room (the door can open onto it). */
  ready: boolean;
  /** The player is out of the room. */
  outdoors: boolean;
  /** The street's action prompt while outside ("[E] Lên xe buýt ..."). */
  prompt: string | null;
  canFastForwardRide?: boolean;
  /** The exterior resume finished (success or safe apartment fallback). */
  resumeSettled?: boolean;
  /** Where the player is while outside. */
  zone: string | null;
  /** District subtitle while outside (e.g. "Quận 10, TP.HCM"). */
  district?: string | null;
  /** Live weather preset outdoors. */
  weather?: WeatherPreset | null;
  /** Live Saigon GPS radar payload while outdoors (replaces indoor "No Signal" minimap). */
  radar?: SaigonRadarData | null;
  dog?: DogEncounterHud | null;
  /** Active street Story NPC conversation when talking outside. */
  storyDialogue: ActiveStoryNpcDialogue | null;
  /** Ambient street callout when passing near a Story NPC. */
  ambientBark: AmbientStreetBark | null;
  /** Crowd shoulder-bump or personal-space reaction from any living pedestrian. */
  crowdReaction?: CrowdReactionBark | null;
  /** Choose a branching reply option (0..2) in active outside conversation. */
  selectStoryReply?: (index: number) => void;
  /** Close active outside conversation. */
  closeStoryDialogue?: () => void;
}

const IDLE: OutsideWorldState = {
  ready: false,
  outdoors: false,
  prompt: null,
  zone: null,
  district: null,
  weather: null,
  radar: null,
  dog: null,
  storyDialogue: null,
  ambientBark: null,
  crowdReaction: null,
};

/**
 * Plugs the Saigon open world around a built room engine once it is running (1.2 s later, so the room's first
 * frames stay smooth). Not in tests (no WebGL). Disposed with the engine or when `enabled` turns false.
 */
export function useOutsideWorld(
  engine: RoomEngine | null,
  enabled: boolean,
  storyContext?: Partial<StoryNpcRuntimeContext>,
  onTransit?: (event: TransitEvent) => void,
  onStoryReply?: (npcId: string, replyId: string) => Partial<StoryNpcRuntimeContext> | void,
  onStoryStart?: (npcId: string) => Partial<StoryNpcRuntimeContext> | void,
  transitHost?: OutsideWorldHooks["transitHost"],
  dogEncounterHost?: OutsideWorldHooks["dogEncounterHost"],
  timeline?: ChapterTimeline,
  cubBridge?: import("./roomStoryBridge").RoomStoryBridge,
  resumePose?: OutsideWorldHooks["resumePose"],
): OutsideWorldState {
  const [state, setState] = useState<OutsideWorldState>(IDLE);
  const handleRef = useRef<OutsideWorldHandle | null>(null);
  const latestCtxRef = useRef(storyContext);
  latestCtxRef.current = storyContext;
  // The route lives longer than any render, so the handler is read through a ref.
  const transitHostRef = useRef(transitHost);
  transitHostRef.current = transitHost;
  const dogEncounterHostRef = useRef(dogEncounterHost);
  dogEncounterHostRef.current = dogEncounterHost;
  const transitRef = useRef(onTransit);
  transitRef.current = onTransit;
  const storyReplyRef = useRef(onStoryReply);
  storyReplyRef.current = onStoryReply;
  const storyStartRef = useRef(onStoryStart);
  storyStartRef.current = onStoryStart;

  useEffect(() => {
    if (handleRef.current && storyContext) {
      handleRef.current.world.setStoryContext(storyContext);
    }
  }, [
    storyContext?.elapsedMinutes,
    storyContext?.thesisProgress,
    storyContext?.fatigue,
    storyContext?.money,
    storyContext?.flags,
  ]);

  useEffect(() => {
    if (!engine || !enabled) return;
    if (import.meta.env.MODE === "test" || typeof engine.setOutside !== "function") {
      if (resumePose) {
        engine.finishCheckpointRestore?.(null);
        setState((prev) => ({ ...prev, resumeSettled: true }));
      }
      return;
    }
    let handle: OutsideWorldHandle | null = null;
    const scope = new AbortController();
    const finishMissingWorld = () => {
      if (!resumePose || scope.signal.aborted || engine.disposed) return;
      engine.finishCheckpointRestore(null);
      setState((prev) => ({ ...prev, resumeSettled: true }));
    };
    const timer = window.setTimeout(() => {
      void attachOutsideWorld(engine, {
        onSnapshot: (snap, outdoors, dog, canFastForwardRide) => {
          setState((prev) => {
            const summonPrompt = transitHostRef.current && snap.prompt === i18n.t("testbus.world.prompt.waitBus", { ns: "worlds" });
            const prompt = outdoors && !summonPrompt ? snap.prompt : null;
            const zone = outdoors ? snap.zone : null;
            const district = outdoors ? snap.district : null;
            const weather = outdoors ? snap.atmosphere.weather : null;
            const storyDialogue = outdoors ? snap.storyDialogue : null;
            const ambientBark = outdoors ? snap.ambientBark : null;
            const crowdReaction = outdoors ? snap.crowdReaction : null;
            const radar: SaigonRadarData | null = outdoors
              ? {
                  position: { x: snap.position.x, z: snap.position.z },
                  headingDeg: snap.headingDeg,
                  busPosition: snap.busPosition,
                  npcBlips: snap.npcBlips,
                  dogThreat: dog?.marker,
                  zone: snap.zone,
                  district: snap.district,
                }
              : null;

            if (
              !outdoors &&
              prev.ready &&
              !prev.outdoors &&
              prev.prompt === null &&
              prev.zone === null &&
              prev.storyDialogue === null &&
              prev.ambientBark === null &&
              prev.crowdReaction === null &&
              prev.radar === null
            ) {
              return prev;
            }
            return {
              ready: true,
              outdoors,
              prompt,
              canFastForwardRide: outdoors && canFastForwardRide,
              zone,
              district,
              weather,
              radar,
              dog: outdoors ? dog ?? null : null,
              storyDialogue,
              ambientBark,
              crowdReaction,
            };
          });
        },
        transitHost: transitHostRef.current,
        dogEncounterHost: dogEncounterHostRef.current,
        cubBridge,
        timeline,
        resumePose,
        signal: scope.signal,
        onTransit: (event) => transitRef.current?.(event),
        onStoryReply: (npcId, replyId) => storyReplyRef.current?.(npcId, replyId) ?? undefined,
        onStoryStart: (npcId) => storyStartRef.current?.(npcId) ?? undefined,
      })
        .then((h) => {
          if (!h) { finishMissingWorld(); return; }
          if (scope.signal.aborted) h.dispose();
          else {
            handle = h;
            handleRef.current = h;
            if (latestCtxRef.current) h.world.setStoryContext(latestCtxRef.current);
            setState((prev) => prev.ready && !resumePose ? prev : { ...prev, ready: true, resumeSettled: true });
          }
        })
        .catch((error) => { console.error("Outside world failed to load:", error); finishMissingWorld(); });
    }, resumePose ? 0 : 1200);
    return () => {
      scope.abort();
      window.clearTimeout(timer);
      handle?.dispose();
      handleRef.current = null;
      setState(IDLE);
    };
  }, [engine, enabled, timeline, cubBridge, resumePose]);

  const selectStoryReply = (index: number) => {
    handleRef.current?.selectStoryReply?.(index);
  };
  const closeStoryDialogue = () => {
    handleRef.current?.closeStoryDialogue?.();
  };

  const isClosing = Boolean(state.storyDialogue?.closing);

  useEffect(() => {
    if (!state.outdoors || !state.storyDialogue) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === "Digit1") {
        handleRef.current?.selectStoryReply?.(0);
      } else if (e.code === "Digit2") {
        handleRef.current?.selectStoryReply?.(1);
      } else if (e.code === "Digit3") {
        handleRef.current?.selectStoryReply?.(2);
      } else if (e.code === "Escape") {
        handleRef.current?.closeStoryDialogue?.();
      } else if (e.code === "KeyE" && isClosing) {
        e.preventDefault();
        handleRef.current?.closeStoryDialogue?.();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [state.outdoors, Boolean(state.storyDialogue), isClosing]);

  return {
    ...state,
    selectStoryReply,
    closeStoryDialogue,
  };
}

export interface OutsideHudProps {
  state: OutsideWorldState;
  /** Suppresses the street prompt when the room door prompt is already displayed on screen. */
  suppressPrompt?: boolean;
  /** Sound settings of the chapter: the recorded street voice obeys them. */
  voice?: StreetVoiceSettings;
}

/** What the street voice needs from the player's settings. */
export interface StreetVoiceSettings {
  soundEnabled: boolean;
  englishFallback: boolean;
}

/**
 * Plays the recorded clip of the street line on screen, when the line has one. The subtitles are
 * always shown by `CinemaNpcHud`; a line without a recording simply stays silent, and a new line
 * replaces the one playing (one voice at a time).
 *
 * After a reply, Alex says the reply he picked first (when it is recorded) and the NPC answers when
 * he has finished: the two clips run one after the other on the one line channel, never together.
 * An unrecorded reply is the written echo only, and the NPC answers at once as before.
 */
export function useStreetVoice(
  dialogue: ActiveStoryNpcDialogue | null,
  ambientBark: AmbientStreetBark | null,
  locale: GameLocale,
  voice: StreetVoiceSettings | undefined,
): void {
  const soundOn = voice?.soundEnabled ?? true;
  const englishFallback = voice?.englishFallback ?? false;
  const lineKey = dialogue?.lineKey ?? null;
  const dialogueVoiceId = dialogue?.currentVoiceId ?? null;
  const replyVoiceId = dialogue?.lastPlayerReplyVoiceId ?? null;
  const barkVoiceId = dialogue === null ? (ambientBark?.voiceId ?? null) : null;

  useEffect(() => {
    if (!soundOn) return undefined;
    if (lineKey === null && barkVoiceId === null) return undefined;
    const voiceId = lineKey === null ? barkVoiceId : dialogueVoiceId;
    const clipUrl = mission02VoiceUrl(voiceId, locale, englishFallback);
    // Alex's reply belongs to a conversation line only, never to a passing bark.
    const replyUrl = lineKey === null ? null : mission02VoiceUrl(replyVoiceId, locale, englishFallback);
    if (clipUrl === null && replyUrl === null) return undefined;
    const key = lineKey === null ? `street-bark:${voiceId}` : `street-line:${lineKey}`;
    const replyKey = `${key}:alex`;
    let cancelled = false;
    let unsubscribe: (() => void) | null = null;
    const answer = () => {
      if (cancelled || clipUrl === null) return;
      void playLineVoice(key, "", locale, clipUrl, { synthetic: false });
    };
    if (replyUrl === null) answer();
    else {
      void playLineVoice(replyKey, "", locale, replyUrl, { synthetic: false }).then((result) => {
        if (cancelled) return;
        // The reply clip could not play: the NPC answers straight away.
        if (result === "none" || lineVoiceKey() !== replyKey) {
          if (lineVoiceKey() === null) answer();
          return;
        }
        unsubscribe = subscribeLineVoice(() => {
          const now = lineVoiceKey();
          if (now === replyKey) return;
          unsubscribe?.();
          unsubscribe = null;
          // Alex finished; another line that took the channel meanwhile keeps it.
          if (now === null) answer();
        });
      });
    }
    return () => {
      cancelled = true;
      unsubscribe?.();
      const now = lineVoiceKey();
      if (now === key || now === replyKey) stopLineVoice();
    };
  }, [soundOn, englishFallback, locale, lineKey, dialogueVoiceId, replyVoiceId, barkVoiceId]);
}

/** Street prompt, cinematic district arrival banner, ambient/bump whispers, and cinema Story NPC dialogue while outside. */
export function OutsideHud({ state, suppressPrompt = false, voice }: OutsideHudProps) {
  const { t } = useTranslation("chapter1");
  const { t: streetText } = useTranslation("worlds");
  const language = useGameLocale();
  const locale: GameLocale = language === "vi" ? "vi" : "en";
  useStreetVoice(state.storyDialogue, state.ambientBark, locale, voice);
  if (!state.outdoors) return null;
  const dog = state.dog;
  const prompt = state.canFastForwardRide
    ? `[F] ${t("busRide.fastForward")}`
    : state.prompt ?? (dog?.canProvoke ? `[E] ${t("dogEncounter.provoke")}` : null);
  return (
    <div className="pointer-events-none absolute inset-0 z-[40]" data-testid="outside-hud">
      {/* Smooth GTA/RDR2-style location arrival banner (auto-fades cleanly after ~3.8s) */}
      <DistrictArrivalBanner
        zone={state.zone}
        district={state.district === streetText("testbus.world.district.d10ToD1") ? null : state.district}
        weather={state.weather ?? null}
        hidden={Boolean(state.storyDialogue)}
      />

      {/* Unified tactile keycap interaction prompt (never overlaps door prompt or dialogue) */}
      {prompt && !state.storyDialogue && !suppressPrompt && <StreetActionPrompt prompt={prompt} />}

      {/* Cinema dialogue, player-line echo, speaking cadence, and pedestrian bump whispers */}
      {isSuperCubStopDialogue(state.storyDialogue) ? (
        <SuperCubStopHud language={locale} dialogue={state.storyDialogue} onSelectReply={state.selectStoryReply} onClose={state.closeStoryDialogue} />
      ) : <CinemaNpcHud
        language={language === "vi" ? "vi" : "en"}
        dialogue={state.storyDialogue}
        ambientBark={state.ambientBark}
        crowdReaction={state.crowdReaction ?? null}
        onSelectReply={state.selectStoryReply}
        onCloseDialogue={state.closeStoryDialogue}
      />}
    </div>
  );
}
