import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  discardRoomPreload,
  getRoomPreloadError,
  getRoomPreloadMilestone,
  getRoomPreloadStatus,
  peekReadyRoom,
  startRoomPreload,
  subscribeRoomPreload,
  type RoomPreloadRequest,
} from "../chapter1/room/roomPreloader";
import type { RoomEntryStatus } from "../chapter1/room/RoomChapterPage";
import { isPlacedPlayerPose } from "../../game/saves/playerPlacement";
import { LoadingScreen } from "../../components/ui/LoadingScreen";
import { SceneTransition } from "../../components/ui/SceneTransition";
import { getChapter } from "../../game/chapters/chapterRegistry";
import type { ChapterSession } from "../../game/chapters/chapterSession";
import type { ChapterLoaderDeps, ChapterLoadRequest } from "../../game/loading/chapterLoader";
import { useTranslation } from "react-i18next";
import {
  describeChapterStage,
  formatFileCount,
  type LoadingTextContext,
} from "../../game/loading/loadingStrings";
import { useChapterLoader } from "../../game/loading/useChapterLoader";
import { useGameLocale } from "../../i18n";
import { CHAPTER_LOADING_MIN_DISPLAY_MS } from "./loadingHold";
import { shouldShowLoadingScreen, useMinimumDisplayTime } from "./useMinimumDisplayTime";
import { useContinueProgress } from "./useContinueProgress";
import { NewGameDisclaimer } from "./NewGameDisclaimer";

/** Minimum time the chapter loading screen stays visible, even when the load is instant. */
export { CHAPTER_LOADING_MIN_DISPLAY_MS };

interface ChapterLoadingFlowProps {
  request: ChapterLoadRequest;
  /** Called once, after the loading screen has faded out with a ready session. */
  onEnterChapter: (session: ChapterSession) => void;
  /** Called once, after the loading screen has faded out because the player left. */
  onBackToMenu: () => void;
  deps?: ChapterLoaderDeps;
  /**
   * Extra work that must finish before the screen fades out, for example building the first 3D
   * scene behind it. Its progress is added to the bar and its line shown once the files are in.
   */
  hold?: LoadingHold | null;
  /** Direct apartment entry. The one hidden renderer prepared here is adopted by the room page. */
  prepareRoom?: RoomPreloadRequest;
  /** Stage the live room under this curtain and fade only after the actual viewport draws. */
  onStageResume?: (session: ChapterSession | null) => void;
  resumeStatus?: RoomEntryStatus;
}

export interface LoadingHold {
  /** 0..1 */
  progress: number;
  /** Text of the current step, already translated. */
  stage: string;
  done: boolean;
}

/** Share of the bar that belongs to the files when there is extra work (`hold`). */
const FILES_SHARE = 0.55;

/** Connects the chapter loader to the loading screen and the fade transition. */
export const ChapterLoadingFlow: React.FC<ChapterLoadingFlowProps> = ({
  request,
  onEnterChapter,
  onBackToMenu,
  deps,
  hold = null,
  prepareRoom,
  onStageResume,
  resumeStatus,
}) => {
  const roomEntry = prepareRoom !== undefined;
  const loadRequest = useMemo<ChapterLoadRequest>(() => roomEntry ? { ...request, entryScene: "room" } : request, [request, roomEntry]);
  const { snapshot, retry, cancel } = useChapterLoader(loadRequest, deps);
  const preloadStatus = useSyncExternalStore(subscribeRoomPreload, getRoomPreloadStatus, getRoomPreloadStatus);
  const preloadMilestone = useSyncExternalStore(subscribeRoomPreload, getRoomPreloadMilestone, getRoomPreloadMilestone);
  const leaveRequested = useRef(false);
  const [leavingToMenu, setLeavingToMenu] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const handedToChapter = useRef(false);
  const [noticeAccepted, setNoticeAccepted] = useState(false);
  const markNoticeAccepted = useCallback(() => setNoticeAccepted(true), []);
  const [stagedSession, setStagedSession] = useState<ChapterSession | null>(null);
  const { t } = useTranslation(["loading", "common"]);
  const { t: tChapters } = useTranslation("chapters");
  const locale = useGameLocale();
  const text: LoadingTextContext = { t, locale };

  // Presentation-only hold so a fast (cached) load is still readable. Restarts on Retry.
  const minElapsed = useMinimumDisplayTime(request.kind === "continue" && onStageResume ? 0 : CHAPTER_LOADING_MIN_DISPLAY_MS, attempt);

  const session = snapshot.stage === "ready" ? snapshot.session : null;
  const pose = session?.restored?.pose;
  const outdoorRestore = request.kind === "continue" && onStageResume !== undefined &&
    isPlacedPlayerPose(pose) && pose.placement.space === "saigon";
  const needsRoom = Boolean(prepareRoom && session && getChapter(session.chapterId)?.gameplayAvailable);
  const roomReady = Boolean(needsRoom && prepareRoom && preloadStatus === "ready" &&
    peekReadyRoom(prepareRoom.quality, prepareRoom.language, outdoorRestore));
  const stageRoom = needsRoom && onStageResume !== undefined;
  const roomStaged = stageRoom && stagedSession === session;
  const roomPrepared = roomReady || roomStaged; // the warm slot is consumed when the staged page adopts it.
  const error = snapshot.error ?? (needsRoom && preloadStatus === "failed" ? getRoomPreloadError() : null) ??
    (roomStaged ? resumeStatus?.error ?? null : null);
  const entryReady = !stageRoom || (roomStaged && resumeStatus?.phase === "ready");
  const needsNotice = request.kind === "new-game" && stageRoom;
  // Once basic chapter loading has had its moment, swap to a static disclaimer without
  // uncovering the staged scene. The playable room's first rendered frame still owns entry.
  const showNotice = needsNotice && minElapsed && !error;
  const ready = session !== null && (!needsRoom || roomPrepared) && entryReady &&
    (!needsNotice || noticeAccepted) && !error && (hold === null || hold.done);
  const visible = shouldShowLoadingScreen({
    done: ready,
    minElapsed,
    bypassed: leavingToMenu,
  });

  const showContinueEstimate = request.kind === "continue" && roomEntry && onStageResume !== undefined;
  const preparingFirstFrame = needsRoom && (roomStaged || preloadMilestone === "first-frame" || preloadMilestone === "ready");
  const estimate = useContinueProgress(
    showContinueEstimate && !ready && !error && !leavingToMenu
      ? resumeStatus?.phase === "street" ? "street" : preparingFirstFrame ? "first-frame" : needsRoom ? "room" : "save"
      : null,
    attempt,
  );

  useEffect(() => {
    if (needsRoom && prepareRoom && !leavingToMenu) startRoomPreload({ ...prepareRoom, outdoorRestore });
  }, [needsRoom, prepareRoom, leavingToMenu, attempt, outdoorRestore]);
  useEffect(() => {
    if (!stageRoom || !onStageResume || !session || !roomReady || roomStaged || leavingToMenu) return;
    setStagedSession(session);
    onStageResume(session);
  }, [leavingToMenu, onStageResume, roomStaged, roomReady, session, stageRoom]);
  useEffect(() => {
    if (stageRoom && outdoorRestore) {
      // Parallel warm-up uses the same module and furniture promise as the actual exterior attach.
      void import("../chapter1/room/outsideWorld").then(({ prewarmStreetCheckpoint }) => prewarmStreetCheckpoint()).catch(() => {});
    }
  }, [outdoorRestore, stageRoom]);

  // Normal fade hands the prepared renderer to RoomChapterPage. Other unmounts cancel an
  // outstanding build; never tear down a renderer that already belongs to the chapter.
  useEffect(() => () => {
    if (roomEntry && !handedToChapter.current && getRoomPreloadStatus() === "building") discardRoomPreload();
  }, [roomEntry]);

  const handleRetry = useCallback(() => {
    if (leaveRequested.current || handedToChapter.current) return;
    if (roomEntry) discardRoomPreload();
    onStageResume?.(null);
    setStagedSession(null);
    setNoticeAccepted(false);
    retry();
    setAttempt((value) => value + 1);
  }, [onStageResume, retry, roomEntry]);

  // Leaving (Cancel, Escape, Return to menu) skips the hold.
  const handleBack = useCallback(() => {
    if (leaveRequested.current || handedToChapter.current) return;
    leaveRequested.current = true;
    cancel();
    if (roomEntry) discardRoomPreload();
    // A cancelled Continue should fade back to the menu scene, not reveal the unfinished save.
    onStageResume?.(null);
    setLeavingToMenu(true);
  }, [cancel, onStageResume, roomEntry]);

  const handleHidden = useCallback(() => {
    if (handedToChapter.current) return;
    if (leavingToMenu) {
      handedToChapter.current = true;
      onBackToMenu();
    } else if (session && ready) {
      handedToChapter.current = true;
      onEnterChapter(session);
    }
  }, [leavingToMenu, session, ready, onBackToMenu, onEnterChapter]);

  // The loading screen never names the chapter (no number, title or subtitle), so the player is
  // not told in advance what the story is about. Chapter data is still used for asset text.
  const chapter = snapshot.chapter ?? (request.kind === "new-game" ? getChapter(request.chapterId) : undefined) ?? null;
  const isNewGame = request.kind === "new-game";
  const eyebrow = isNewGame ? t("loading:newGameEyebrow") : t("loading:continueEyebrow");
  const title = isNewGame ? t("loading:newGameTitle") : t("loading:continueTitle");
  const subtitle = isNewGame ? t("loading:newGameSubtitle") : t("loading:continueSubtitle");
  const filesStageText =
    snapshot.stage === "loading-assets" && chapter && snapshot.currentAssetId && snapshot.currentAssetText
      ? tChapters(`${chapter.id}.assets.${snapshot.currentAssetId}`, { defaultValue: snapshot.currentAssetText })
      : describeChapterStage(snapshot, text);
  const detail =
    snapshot.stage === "loading-assets" && snapshot.filesTotal > 0
      ? formatFileCount(snapshot.filesCompleted, snapshot.filesTotal, text)
      : undefined;
  const filesProgress = snapshot.stage === "loading-assets" ? snapshot.progress : snapshot.stage === "ready" ? 1 : null;
  // With extra work the bar is files first, then the scene; the scene's line is shown once the files are in.
  const progress =
    showContinueEstimate && !error
      ? ready ? 1 : estimate
      : roomEntry && !error
      ? roomPrepared && entryReady ? 1 : null
      : hold === null || error
        ? filesProgress
        : (filesProgress ?? 0) * FILES_SHARE + Math.min(1, Math.max(0, hold.progress)) * (1 - FILES_SHARE);
  const roomStageText = preparingFirstFrame
    ? t("loading:resumeScene.firstFrame")
    : preloadMilestone === "modules"
      ? t("loading:resumeScene.roomFiles")
      : t("loading:resumeScene.room");
  const stageText = showContinueEstimate
    ? (ready ? t("loading:resumeScene.ready")
      : resumeStatus?.phase === "street" ? t("loading:resumeScene.street")
      : needsRoom ? roomStageText : filesStageText)
    : needsRoom && (!roomPrepared || !entryReady)
      ? roomStageText
      : hold !== null && session !== null && !hold.done ? hold.stage : filesStageText;

  return (
    <SceneTransition visible={visible} fadeIn={false} onHidden={handleHidden} className="z-50"
      durationMs={showContinueEstimate ? 340 : undefined}>
      {showNotice ? (
        <NewGameDisclaimer onRead={markNoticeAccepted} onCancel={visible && !leavingToMenu ? handleBack : undefined} />
      ) : (
        <LoadingScreen
          eyebrow={eyebrow}
          chapterId={chapter?.id}
          chapterTitle={title}
          subtitle={subtitle}
          loadingStage={stageText}
          ready={ready && !visible && !leavingToMenu}
          estimate={showContinueEstimate && !ready && !error}
          progress={progress}
          progressDetail={detail}
          error={error}
          onRetry={handleRetry}
          onBackToMenu={handleBack}
          onCancel={error ? undefined : handleBack}
        />
      )}
    </SceneTransition>
  );
};
