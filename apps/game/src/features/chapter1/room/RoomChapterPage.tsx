/**
 * RoomChapterPage: the main Chapter 1 page for New Game and Continue.
 * See .kiro/specs/chapter-01-double-deception/design.md, "Flow", and Requirements 1.1, 1.2, 1.3,
 * 1.5, 1.6, 17.6 and 17.7.
 *
 * It embeds `RoomV2Page` (no standby: the room starts at once) with a stable `RoomStoryBridge`
 * and mounts a `RoomChapterLayer` for this single session. The layer
 * owns the store, the HUD, the overlays and the checkpoint saver; a session restored by the
 * loader (`session.restored`) is replayed by the layer's store. This page adds the host pause menu
 * (Escape, settings, return to menu), which it skips while a chapter overlay is open.
 */
import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChapterTimeline } from "../world/chapterTimeline";
import { useTranslation } from "react-i18next";
import { prefetchStreetStarter } from "../../../game/loading/gameAssetCache";
import { LoadingScreen } from "../../../components/ui/LoadingScreen";
import { SceneTransition } from "../../../components/ui/SceneTransition";
import { NewGameDisclaimer } from "../../loading/NewGameDisclaimer";
import { waitForRoomEntry } from "../../roomv2/game/roomEntryTimeout";
import { AssetLoadError, createLoadingError, type LoadingError } from "../../../game/loading/loadingErrors";
import type { GameSettings } from "@scammaze/shared-types";
import type { ChapterSession } from "../../../game/chapters/chapterSession";
import type { SaveGameSource } from "../../../game/saves/saveGame";
import { isPlacedPlayerPose } from "../../../game/saves/playerPlacement";
import { SettingsModal } from "../../menu/SettingsModal";
import { PrologueHud, ProloguePauseMenu } from "../../prologue/PrologueHud";
import type { Engine as RoomEngine, UIState as RoomUI } from "../../roomv2/game/engine";
import type { StoryNpcRuntimeContext } from "../../../game/narrative/chapter1/storyCast";
import { AnchoredPrompt } from "../hud/AnchoredPrompt";
import { RoomChapterLayer } from "./RoomChapterLayer";
import { consumeRoomPreload, discardRoomPreload, peekReadyRoom } from "./roomPreloader";
import { RoomStoryBridge } from "./roomStoryBridge";
import { OutsideHud, useOutsideWorld } from "./useOutsideWorld";
import { StreetCartScanner } from "./streetCart/StreetCartScanner";

const RoomV2Page = lazy(() => import("../../roomv2").then((module) => ({ default: module.RoomV2Page })));

export interface RoomEntryStatus {
  phase: "room" | "street" | "ready";
  error: LoadingError | null;
}

export interface RoomChapterPageProps {
  /** The app keeps its original loading curtain over this very instance until preparation finishes. */
  entryCurtain?: boolean;
  /** Cached New Game skips the loading artwork but still covers the live room with the notice. */
  warmNewGame?: boolean;
  onEntryStatus?: (status: RoomEntryStatus) => void;
  session: ChapterSession;
  settings: GameSettings;
  onUpdateSettings: (updates: Partial<GameSettings>) => void;
  /** The main menu's hover blip, reused by the pause menu. */
  onHoverSound?: () => void;
  onReturnToMenu: () => void;
  /** Where checkpoints are written. Defaults to this device's local storage (the layer's default). */
  saveSource?: SaveGameSource;
}

export const RoomChapterPage: React.FC<RoomChapterPageProps> = ({
  session,
  settings,
  onUpdateSettings,
  onHoverSound,
  onReturnToMenu,
  saveSource,
  entryCurtain = false,
  warmNewGame = false,
  onEntryStatus,
}) => {
  // One bridge per page, created once, so the engine and the layer always share the same port.
  // A room built ahead on the main menu (same quality and language) is adopted; its bridge is the one
  // the engine was built with. Without one, the page builds the room itself, as before.
  const [preloaded] = useState(() => peekReadyRoom(settings.graphicsQuality === "high" ? "high" : "low", settings.language));
  const [bridge] = useState(() => preloaded?.bridge ?? new RoomStoryBridge());
  const [timeline] = useState(() => new ChapterTimeline());
  useEffect(() => {
    // Nothing to adopt: cancel a build still in progress so it cannot leave a second renderer behind.
    if (!preloaded) discardRoomPreload();
  }, [preloaded]);
  const [engineReady, setEngineReady] = useState(false);
  const [entryError, setEntryError] = useState<LoadingError | null>(null);
  const [entryAttempt, setEntryAttempt] = useState(0);
  const [showWarmNotice, setShowWarmNotice] = useState(warmNewGame);
  const [warmNoticeAccepted, setWarmNoticeAccepted] = useState(false);
  const markWarmNoticeAccepted = useCallback(() => setWarmNoticeAccepted(true), []);
  const finishWarmNotice = useCallback(() => setShowWarmNotice(false), []);
  const entryCovered = entryCurtain || showWarmNotice;
  const { t: tLoading } = useTranslation("loading");
  const resumingActiveCheckpoint = session.origin === "saved-game" && session.restored?.state.status === "playing";
  const [introFinished, setIntroFinished] = useState(resumingActiveCheckpoint);
  const finishIntro = useCallback(() => setIntroFinished(true), []);
  const [roomUI, setRoomUI] = useState<RoomUI | null>(null);
  const mapToggle = useState(false);
  const [paused, setPaused] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Settings is opened from Pause and keeps the game paused until Resume.
  // The render loop must see the keystroke before React commits the menu.
  const dogPaused = useRef(false);
  const dogEncounterHost = useMemo(() => ({
    ...bridge.dogEncounterHost,
    isPaused: () => dogPaused.current,
  }), [bridge]);
  const engineRef = useRef<RoomEngine | null>(null);
  const firstFrameScope = useRef<AbortController | null>(null);
  useEffect(() => () => firstFrameScope.current?.abort(), []);
  // The Saigon open world around the room: live through the window and the open door, walkable with no cut.
  const [roomEngine, setRoomEngine] = useState<RoomEngine | null>(null);
  const [storyContext, setStoryContext] = useState<Partial<StoryNpcRuntimeContext> | undefined>(undefined);
  // Flush before the outside hook detaches the world. The saver may run again during layer
  // cleanup, but the layer retains this last exact standing pose after commands are detached.
  useEffect(() => () => {
    bridge.saveCheckpoint?.();
    bridge.commands = null;
  }, [bridge]);

  const savedPose = session.origin === "saved-game" && isPlacedPlayerPose(session.restored?.pose)
    ? session.restored.pose : undefined;
  const outsidePose = savedPose?.placement.space === "saigon" ? savedPose : undefined;
  // For New Game, use the notice as the exterior's work window. Indoor
  // Continue still presents the restored room first; outdoor Continue is unchanged.
  const [prepareOpeningWindow] = useState(() => session.origin === "new-game" && (entryCurtain || warmNewGame));
  useEffect(() => {
    if (!prepareOpeningWindow) return;
    // Share the same downloads with attachOutsideWorld. Don't wait for the
    // room renderer to finish before beginning the exterior's module/asset I/O.
    void import("./outsideWorld").then(({ prewarmOpeningWindow }) => prewarmOpeningWindow()).catch(() => {});
  }, [prepareOpeningWindow]);
  const roomPresented = !entryCovered && engineReady;
  const roomStarted = roomPresented && !!roomUI?.started && introFinished;
  const outside = useOutsideWorld(
    roomEngine,
    Boolean(outsidePose) || roomPresented || (prepareOpeningWindow && engineReady),
    storyContext,
    (event) => bridge.transit(event),
    (npcId, replyId) => bridge.storyReply(npcId, replyId),
    (npcId) => bridge.storyStart(npcId),
    bridge.transitHost,
    dogEncounterHost,
    timeline,
    bridge,
    outsidePose,
    prepareOpeningWindow,
  );
  const [cartScannerActive, setCartScannerActive] = useState(false);
  const scannerAligned = outside.cart?.canScan === true;
  const scanCartRef = useRef(outside.scanCart);
  scanCartRef.current = outside.scanCart;
  useEffect(() => {
    if (!cartScannerActive) return;
    if (!outside.outdoors || paused || settingsOpen) { setCartScannerActive(false); return; }
    // Keep the aiming window open if the geometry changes during the read.
    if (!scannerAligned) return;
    const scan = window.setInterval(() => {
      if (scanCartRef.current?.()) setCartScannerActive(false);
    }, 360);
    return () => window.clearInterval(scan);
  }, [cartScannerActive, outside.outdoors, paused, scannerAligned, settingsOpen]);
  const openCartScanner = useCallback(() => setCartScannerActive(true), []);
  const closeCartScanner = useCallback(() => setCartScannerActive(false), []);
  const aimCartScanner = useCallback((dx: number, dy: number) => engineRef.current?.aimStreetScanner(dx, dy), []);
  const restoringStreet = Boolean(outsidePose && !outside.resumeSettled);
  const readyToPlay = engineReady && !restoringStreet && (!prepareOpeningWindow || outside.openingWindowReady === true);
  useEffect(() => {
    onEntryStatus?.({ phase: readyToPlay ? "ready" : engineReady ? "street" : "room", error: entryError });
  }, [engineReady, entryError, onEntryStatus, readyToPlay]);
  const returnToMenu = useCallback(() => {
    bridge.saveCheckpoint?.();
    onReturnToMenu();
  }, [bridge, onReturnToMenu]);

  // The chapter happens in the apartment, whatever scene a new or old session names.
  const layerSession = useMemo<ChapterSession>(() => ({ ...session, sceneId: "apartment" }), [session]);

  const handleEntryError = useCallback((error: unknown) => {
    setEntryError(createLoadingError(error instanceof AssetLoadError ? error.code : "webgl-init",
      error instanceof Error ? error.message : undefined));
  }, []);

  useEffect(() => {
    if (!prepareOpeningWindow || !engineReady || outside.openingWindowReady || entryError) return;
    const timer = window.setTimeout(() => {
      handleEntryError(new AssetLoadError("stalled", "The opening street view did not render in time."));
    }, 60_000); // Failure guard only. A ready window releases the notice immediately after reading time.
    return () => window.clearTimeout(timer);
  }, [engineReady, entryError, handleEntryError, prepareOpeningWindow, outside.openingWindowReady]);

  const handleReady = useCallback(
    (engine: RoomEngine) => {
      engineRef.current = engine;
      bridge.commands = engine;
      if (outsidePose) engine.holdStreetCheckpoint?.(outsidePose);
      else if (savedPose?.placement.space === "room-607") engine.finishCheckpointRestore?.(savedPose);
      const publishReady = () => {
        if (engineRef.current !== engine || engine.disposed) return;
        setEngineReady(true);
        setRoomEngine(engine);
      };
      // The exterior host itself waits after applying the saved street camera. For an indoor save,
      // the first live frame at the actual restored angle is enough.
      if (!outsidePose && engine.waitForCheckpointFrame) {
        if (session.origin === "new-game") {
          // If WebGL stops before this frame arrives, reveal Retry / Back instead of leaving
          // the disclaimer up forever. Cancel the frame listener on retry or unmount.
          firstFrameScope.current?.abort();
          const scope = new AbortController();
          firstFrameScope.current = scope;
          void waitForRoomEntry(engine.waitForCheckpointFrame(scope.signal), scope.signal).then(() => {
            if (!scope.signal.aborted) publishReady();
          }).catch((error: unknown) => {
            if (scope.signal.aborted || engineRef.current !== engine) return;
            scope.abort();
            handleEntryError(error);
          });
        } else {
          void engine.waitForCheckpointFrame().then(publishReady);
        }
      } else publishReady();
    },
    [bridge, handleEntryError, outsidePose, savedPose, session.origin],
  );

  const soundOn = settings.soundEnabled;
  useEffect(() => {
    engineRef.current?.audio.setMuted(entryCovered || !soundOn);
  }, [entryCovered, soundOn, engineReady]);

  const playing = !entryCovered && readyToPlay && !!roomUI?.started && !roomUI.ended;
  const resumedControls = useRef<RoomEngine | null>(null);
  useEffect(() => {
    if (!resumingActiveCheckpoint || !playing || !roomEngine || resumedControls.current === roomEngine) return;
    resumedControls.current = roomEngine;
    if (!bridge.overlayOpen()) roomEngine.resumeCheckpointControls();
  }, [bridge, resumingActiveCheckpoint, playing, roomEngine]);


  useEffect(() => {
    if (!roomStarted || outsidePose || paused) return;
    const scope = new AbortController();
    void prefetchStreetStarter(scope.signal);
    return () => scope.abort();
  }, [roomStarted, outsidePose, paused]);

  const openPause = useCallback(() => {
    dogPaused.current = true;
    timeline.setHostPaused(true);
    engineRef.current?.setCursorMode(true);
    if (document.pointerLockElement) document.exitPointerLock();
    setPaused(true);
  }, [timeline]);

  const resume = useCallback(() => {
    dogPaused.current = false;
    timeline.setHostPaused(false);
    setSettingsOpen(false);
    setPaused(false);
    engineRef.current?.lock();
  }, [timeline]);

  const inStreetDialogue = Boolean(outside.outdoors && (outside.storyDialogue || outside.cart?.turn));

  // Release pointer lock & free cursor cleanly while talking to a street Story NPC so the player
  // can both press [1]/[2]/[3] and hover/click replies without swinging the camera off the speaker.
  const prevStreetDialogueRef = useRef(false);
  useEffect(() => {
    const wasTalking = prevStreetDialogueRef.current;
    prevStreetDialogueRef.current = inStreetDialogue;
    if (inStreetDialogue && !wasTalking) {
      engineRef.current?.setCursorMode(true);
      if (document.pointerLockElement) document.exitPointerLock?.();
    } else if (!inStreetDialogue && wasTalking) {
      engineRef.current?.setCursorMode(false);
    }
  }, [inStreetDialogue]);

  // Escape closes an active outdoor NPC conversation first; otherwise opens/closes the host pause menu.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.key !== "Escape" || cartScannerActive) return;
      if (inStreetDialogue) {
        event.preventDefault();
        outside.closeStoryDialogue?.();
        return;
      }
      if (settingsOpen || bridge.overlayOpen()) return;
      if (paused) {
        event.preventDefault();
        resume();
      } else if (playing) {
        event.preventDefault();
        openPause();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bridge, cartScannerActive, inStreetDialogue, openPause, outside, paused, playing, resume, settingsOpen]);

  const showRoomLoading = !entryCurtain && (!showWarmNotice || !!entryError) &&
    (Boolean(entryError) || (!engineReady && (!preloaded || entryAttempt > 0 || preloaded.engine.disposed)) || restoringStreet);
  const cursorMode = !!roomUI?.cursorMode;
  const showResume = playing && !mapToggle[0] && !paused && !inStreetDialogue && !cartScannerActive && !roomUI?.locked && !cursorMode && !roomUI?.inspecting;

  return (
    <div className="absolute inset-0 bg-black" data-testid="room-chapter-page">
      <Suspense fallback={<div className="h-full w-full bg-black" aria-busy="true" />}>
        <RoomV2Page
          key={entryAttempt}
          settings={settings}
          onBackToMenu={returnToMenu}
          embedded
          prepareEntry
          entryCurtain={entryCovered}
          onPreparationError={handleEntryError}
          story={bridge}
          preloaded={entryAttempt === 0 ? preloaded?.engine : undefined}
          onAdopted={consumeRoomPreload}
          onUI={setRoomUI}
          renderPrompt={(label, anchor) => <AnchoredPrompt label={label} anchor={anchor} />}
          hideCrosshair={inStreetDialogue || cartScannerActive}
          onReady={handleReady}
          overlay={
            <RoomChapterLayer
              session={layerSession}
              settings={settings}
              bridge={bridge}
              saveSource={saveSource}
              engineReady={readyToPlay && !entryCovered}
              clockPaused={paused || settingsOpen}
              timeline={timeline}
              onOpenSettings={openPause}
              onReturnToMenu={returnToMenu}
              onHoverSound={onHoverSound}
              outsideDoor={outside.ready}
              outdoors={outside.outdoors}
              outsideRadar={outside.radar ?? null}
              streetMapState={mapToggle}
              outsideDog={outside.dog ?? null}
              cartTalking={Boolean(outside.cart?.turn)}
              cartReceipt={outside.cart?.showReceipt === true}
              cartScannerActive={cartScannerActive}
              onCloseCartScanner={closeCartScanner}
              cartBank={(outside.cart?.bank || cartScannerActive) && outside.transferCart ? {
                scanned: outside.cart?.scanned === true,
                paid: outside.cart?.paid === true,
                onOpenScanner: openCartScanner,
                onTransfer: outside.transferCart,
              } : undefined}
              hideHud={inStreetDialogue || cartScannerActive}
              onIntroBegin={finishIntro}
              onStoryContext={setStoryContext}
            />
          }
        />
      </Suspense>

      {/* Normally the menu's chapter loader already staged the renderer. This also covers a lost
          preload context or a direct chapter mount without one, with the same retry/menu paths. */}
      {showRoomLoading && (
        <div className="absolute inset-0 z-50">
          <LoadingScreen
            eyebrow={tLoading(session.origin === "saved-game" ? "continueEyebrow" : "newGameEyebrow")}
            chapterTitle={tLoading(session.origin === "saved-game" ? "continueTitle" : "newGameTitle")}
            loadingStage={tLoading(engineReady && restoringStreet ? "resumeScene.street" : "resumeScene.room")}
            progress={null}
            error={entryError}
            onCancel={entryError ? undefined : returnToMenu}
            onBackToMenu={returnToMenu}
            onRetry={() => {
              firstFrameScope.current?.abort();
              setEntryError(null);
              setEngineReady(false);
              setRoomEngine(null);
              setEntryAttempt((value) => value + 1);
            }}
          />
        </div>
      )}

      {showWarmNotice && !entryError && (
        <SceneTransition visible={!(readyToPlay && warmNoticeAccepted)} fadeIn={false} durationMs={280}
          className="z-50" onHidden={finishWarmNotice}>
          <NewGameDisclaimer onRead={markWarmNoticeAccepted}
            onCancel={readyToPlay && warmNoticeAccepted ? undefined : returnToMenu} />
        </SceneTransition>
      )}

      {playing && !paused && !inStreetDialogue && (
        // The chapter layer draws the map, the status ring, the clock and cash itself.
        <PrologueHud objective={null} prompt={null} showResume={showResume} cursorMode={cursorMode} crosshair={false} mouseKeyHint={false} />
      )}

      {playing && !paused && cartScannerActive && (
        <StreetCartScanner vi={settings.language === "vi"} aligned={scannerAligned} onAim={aimCartScanner} onClose={closeCartScanner} />
      )}
      {playing && !cartScannerActive && (
        <OutsideHud
          state={outside}
          paused={paused}
          suppressPrompt={Boolean(roomUI?.prompt)}
          voice={{ soundEnabled: settings.soundEnabled, englishFallback: settings.englishVoiceFallback }}
        />
      )}
      {paused && !settingsOpen && (
        <ProloguePauseMenu
          onHoverSound={onHoverSound}
          onResume={resume}
          onOpenSettings={() => setSettingsOpen(true)}
          onReturnToMenu={returnToMenu}
          note={null}
        />
      )}
      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={onUpdateSettings}
      />
    </div>
  );
};
