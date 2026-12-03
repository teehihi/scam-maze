import type { CartDrink, CartTurn } from "./streetCart/cartDialogue";
import { cartVendorVoiceUrl, type CartVendorCue } from "./streetCart/cartVendorVoice";
import { StreetCartDialogue } from "./streetCart/StreetCartDialogue";
import type { CartView } from "./streetCart/cartInteraction";
import { MinhChapterDialogue } from "./MinhChapterDialogue";
import { isChapterStreetPeer } from "../../../game/narrative/chapter1/chapterStreetPeers";
import { chapterStreetChoiceKeydown, chapterStreetChoicePresentation, maySelectChapterStreetReply } from "./chapterStreetChoiceInput";
import { SuperCubStopHud } from "./SuperCubStopHud";
import { isSuperCubStopDialogue } from "./chapterSuperCubDialogue";
import { useEffect, useRef, useState } from "react";
import type { ChapterTimeline } from "../world/chapterTimeline";
import type { Engine as RoomEngine } from "../../roomv2/game/engine";
import type { OutsideWorldHandle, OutsideWorldHooks } from "./outsideWorld";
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
import { mission01LinhVoiceUrl } from "../voice/mission01LinhVoice";
import { lineVoiceKey, playLineVoice, stopLineVoice } from "../device/lineVoice";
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
  openingWindowReady?: boolean;
  /** Where the player is while outside. */
  zone: string | null;
  /** District subtitle while outside (e.g. "Quận 10, TP.HCM"). */
  district?: string | null;
  /** Live weather preset outdoors. */
  weather?: WeatherPreset | null;
  /** Live Saigon GPS radar payload while outdoors (replaces indoor "No Signal" minimap). */
  radar?: SaigonRadarData | null;
  dog?: DogEncounterHud | null;
  cart?: CartView;
  chooseCart?: (turn: CartTurn, drink?: CartDrink) => void;
  scanCart?: () => boolean;
  transferCart?: () => boolean;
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
  prepareOpeningWindow = false,
  onResumeError?: (error: unknown) => void,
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
    storyContext?.chapterStreetPeers,
  ]);

  useEffect(() => {
    if (!engine || !enabled) return;
    if (import.meta.env.MODE === "test" || typeof engine.setOutside !== "function") {
      if (prepareOpeningWindow) setState(prev => ({ ...prev, openingWindowReady: true }));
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
      // Keep the executable exterior adapter out of the first-room chunk. Outdoor
      // Continue separately prewarms this same import while the room prepares.
      const hooks: OutsideWorldHooks = {
        onSnapshot: (snap, outdoors, dog, canFastForwardRide, map, cart) => {
          setState((prev) => {
            const summonPrompt = transitHostRef.current && snap.prompt === i18n.t("testbus.world.prompt.waitBus", { ns: "worlds" });
            const prompt = outdoors && !summonPrompt ? snap.prompt : null;
            const zone = outdoors ? snap.zone : null;
            const district = outdoors ? snap.district : null;
            const weather = outdoors ? snap.atmosphere.weather : null;
            const storyDialogue = outdoors ? chapterStreetChoicePresentation(snap.storyDialogue) : null;
            const ambientBark = outdoors ? snap.ambientBark : null;
            const crowdReaction = outdoors ? snap.crowdReaction : null;
            const radar: SaigonRadarData | null = outdoors
              ? {
                  position: { x: snap.position.x, z: snap.position.z },
                  headingDeg: snap.headingDeg,
                  travelMode: snap.onBus ? "vehicle" : "walk",
                  busPosition: snap.busPosition,
                  npcBlips: snap.npcBlips,
                  map,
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
              // Live HUD updates must not reopen the entry curtain after checkpoint restoration.
              resumeSettled: prev.resumeSettled,
              openingWindowReady: prev.openingWindowReady,
              outdoors,
              prompt,
              canFastForwardRide: outdoors && canFastForwardRide,
              zone,
              district,
              weather,
              radar,
              dog: outdoors ? dog ?? null : null,
              cart: outdoors ? cart : undefined,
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
        roomFirst: !resumePose,
        onOpeningWindowReady: prepareOpeningWindow ? () => {
          if (!scope.signal.aborted) setState(prev => ({ ...prev, openingWindowReady: true }));
        } : undefined,
        signal: scope.signal,
        onTransit: (event) => transitRef.current?.(event),
        onStoryReply: (npcId, replyId) => storyReplyRef.current?.(npcId, replyId) ?? undefined,
        onStoryStart: (npcId) => storyStartRef.current?.(npcId) ?? undefined,
      };
      void import("./outsideWorld")
        .then(({ attachOutsideWorld }) => scope.signal.aborted ? null : attachOutsideWorld(engine, hooks))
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
        .catch((error) => {
          if (scope.signal.aborted || engine.disposed) return;
          console.error("Outside world failed to load:", error);
          if (resumePose && onResumeError) onResumeError(error);
          else finishMissingWorld();
        });
    }, 0);
    return () => {
      scope.abort();
      window.clearTimeout(timer);
      handle?.dispose();
      handleRef.current = null;
      setState(IDLE);
    };
  }, [engine, enabled, timeline, cubBridge, resumePose, prepareOpeningWindow, onResumeError]);

  const latestDialogue = useRef(state.storyDialogue);
  latestDialogue.current = state.storyDialogue;

  const selectStoryReply = (index: number) => {
    const handle = handleRef.current;
    const shown = latestDialogue.current;
    const live = handle?.world.storyNpcs.getActiveDialogue() ?? null;
    if (!shown || (shown.npcId !== "unverified_driver" &&
        (!live || !maySelectChapterStreetReply(live, shown, index)))) return;
    handle?.selectStoryReply?.(index);
  };
  const closeStoryDialogue = () => handleRef.current?.closeStoryDialogue?.();
  const latestChoiceActions = useRef({ selectStoryReply, closeStoryDialogue });
  latestChoiceActions.current = { selectStoryReply, closeStoryDialogue };

  useEffect(() => {
    if (!engine || !enabled) return;
    const onCapture = (event: KeyboardEvent) => chapterStreetChoiceKeydown(event, {
      live: () => {
        if (!engine.outdoors) return null;
        const shown = latestDialogue.current;
        // The driver's wrong-stop exchange belongs to the chapter adapter, not the native NPC director.
        return isSuperCubStopDialogue(shown) ? shown : handleRef.current?.world.storyNpcs.getActiveDialogue() ?? null;
      },
      shown: () => latestDialogue.current,
      select: (index) => latestChoiceActions.current.selectStoryReply(index),
      close: () => latestChoiceActions.current.closeStoryDialogue(),
    });
    window.addEventListener("keydown", onCapture, true);
    return () => window.removeEventListener("keydown", onCapture, true);
  }, [engine, enabled]);

  return {
    ...state,
    selectStoryReply,
    closeStoryDialogue,
    chooseCart: (turn, drink) => handleRef.current?.cartActions?.choose(turn, drink),
    scanCart: () => handleRef.current?.cartActions?.scan() ?? false,
    transferCart: () => handleRef.current?.cartActions?.transfer() ?? false,
  };
}

export interface OutsideHudProps {
  state: OutsideWorldState;
  /** Suppresses the street prompt when the room door prompt is already displayed on screen. */
  suppressPrompt?: boolean;
  /** Keep the recorded turn mounted while the pause/settings menu hides the street HUD. */
  paused?: boolean;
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
 * Alex has recorded voice only in his internal monologue. In NPC conversations the selected
 * line is text only; play the NPC's answer immediately, even if Alex has legacy voice metadata.
 */
export function useStreetVoice(
  dialogue: ActiveStoryNpcDialogue | null,
  ambientBark: AmbientStreetBark | null,
  locale: GameLocale,
  voice: StreetVoiceSettings | undefined,
  vendorCue: CartVendorCue | null = null,
  paused = false,
): void {
  const soundOn = voice?.soundEnabled ?? true;
  const englishFallback = voice?.englishFallback ?? false;
  const lineKey = dialogue?.lineKey ?? null;
  const dialogueVoiceId = dialogue?.currentVoiceId ?? null;
  const barkVoiceId = dialogue === null ? (ambientBark?.voiceId ?? null) : null;

  const voiceId = lineKey === null ? barkVoiceId : dialogueVoiceId;
  const clipUrl = vendorCue ? cartVendorVoiceUrl(vendorCue, locale) :
    mission02VoiceUrl(voiceId, locale, englishFallback) ?? mission01LinhVoiceUrl(voiceId, locale, englishFallback);
  const key = vendorCue ? `street-cart:${vendorCue}` :
    lineKey === null ? `street-bark:${voiceId}` : `street-line:${lineKey}`;

  const lastLiveCue = useRef<{ key: string; locale: GameLocale; clipUrl: string | null } | null>(null);
  useEffect(() => {
    if (!soundOn) lastLiveCue.current = null;
    else if (!paused) lastLiveCue.current = { key, locale, clipUrl };
  }, [soundOn, paused, key, locale, clipUrl]);

  // Preserve the already-requested line and its playback position. An
  // incidental vendor invitation is not a conversation to resume after pause.
  const committed = paused ? lastLiveCue.current : { key, locale, clipUrl };
  const liveKey = committed?.key;
  const liveLocale = committed?.locale;
  const liveClip = paused && liveKey === "street-cart:callout" ? null : committed?.clipUrl;
  useEffect(() => {
    if (!soundOn || !liveKey || !liveLocale || !liveClip) return undefined;
    const scope = new AbortController();
    void playLineVoice(liveKey, "", liveLocale, liveClip, { synthetic: false, signal: scope.signal });
    return () => {
      scope.abort();
      if (lineVoiceKey() === liveKey) stopLineVoice();
    };
  }, [soundOn, liveLocale, liveKey, liveClip]);
}

/** Street prompt, cinematic district arrival banner, ambient/bump whispers, and cinema Story NPC dialogue while outside. */
export function OutsideHud({ state, suppressPrompt = false, paused = false, voice }: OutsideHudProps) {
  const { t } = useTranslation("chapter1");
  const { t: streetText } = useTranslation("worlds");
  const language = useGameLocale();
  const locale: GameLocale = language === "vi" ? "vi" : "en";
  const vendorInvite = !state.storyDialogue && !suppressPrompt && state.cart?.invitation;
  const vendorCue = state.outdoors && !state.cart?.inspectionPending ? state.cart?.turn ?? (vendorInvite ? "callout" : null) : null;
  useStreetVoice(state.storyDialogue, state.ambientBark, locale, voice, vendorCue, paused);
  if (!state.outdoors || paused) return null;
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
        hidden={Boolean(state.storyDialogue || state.cart?.turn)}
      />

      {/* Unified tactile keycap interaction prompt (never overlaps door prompt or dialogue) */}
      {prompt && !state.storyDialogue && !state.cart?.turn && !suppressPrompt && <StreetActionPrompt prompt={prompt} />}

      {!state.cart?.turn && state.cart?.invitation && !state.storyDialogue && !suppressPrompt && (
        <p role="status" className="absolute inset-x-0 bottom-[12%] mx-auto w-fit max-w-[85%] rounded-lg bg-black/70 px-4 py-2 text-center text-sm text-white">
          {state.cart.invitation}
        </p>
      )}
      {state.cart?.turn && (
        <StreetCartDialogue locale={locale} turn={state.cart.turn} drink={state.cart.drink} inspectionPending={state.cart.inspectionPending} insufficient={state.cart.insufficient} choose={state.chooseCart} />
      )}
      {/* Normal street conversations yield while the vendor is speaking. */}
      {!state.cart?.turn && ((isSuperCubStopDialogue(state.storyDialogue) || state.storyDialogue?.npcId === "unverified_driver") ? (
        <SuperCubStopHud language={locale} dialogue={state.storyDialogue} onSelectReply={state.selectStoryReply} onClose={state.closeStoryDialogue} />
      ) : state.storyDialogue && isChapterStreetPeer(state.storyDialogue.npcId) ? (
        <MinhChapterDialogue language={locale} dialogue={state.storyDialogue} onSelectReply={state.selectStoryReply} onClose={state.closeStoryDialogue} />
      ) : <CinemaNpcHud
        language={language === "vi" ? "vi" : "en"}
        dialogue={state.storyDialogue}
        ambientBark={state.ambientBark}
        crowdReaction={state.crowdReaction ?? null}
        onSelectReply={state.selectStoryReply}
        onCloseDialogue={state.closeStoryDialogue}
      />)}
    </div>
  );
}
