import React, { lazy, Suspense, useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from "react";
import { LayeredMenuBackdrop, shouldUseMenuCapture } from "../features/menu/LayeredMenuBackdrop";
import { MainMenuOverlay } from "../features/menu/MainMenuOverlay";
import { MenuStartupLoading } from "../features/loading/MenuStartupLoading";
import { ChapterLoadingFlow } from "../features/loading/ChapterLoadingFlow";
import { ChapterPlaceholder } from "../features/chapter/ChapterPlaceholder";
import type { RoomEntryStatus } from "../features/chapter1/room/RoomChapterPage";
import type { ContinueAvailability } from "../features/menu/MainMenuOverlay";
import { DEFAULT_CHAPTER_ID, getChapter } from "../game/chapters/chapterRegistry";
import { readContinueAvailability } from "./continueAvailability";
import { createNewChapterSession, type ChapterSession } from "../game/chapters/chapterSession";
import { useInstantNewGame } from "./useInstantNewGame";
import type { ChapterLoadRequest } from "../game/loading/chapterLoader";
import { checkBasicWebGLSupport } from "../game/loading/deviceCapabilities";
import { createLocalStorageSaveSource } from "../game/saves/saveGame";
import type { GameSettings } from "@scammaze/shared-types";
import { applyLocale, i18n } from "../i18n";
import { loadPreviewWorldLocales } from "../i18n/previewWorldLocales";
import { loadSettings, saveSettings } from "./settingsStorage";

// The menu scene preloads its 3D street and sky. Keep those requests out of direct game-world routes.
const GameCanvas = lazy(() => import("../game/core/GameCanvas").then(module => ({ default: module.GameCanvas })));

// Standalone playgrounds and map previews must not ride along with the menu or Chapter 1.
const TestMovePage = lazy(async () => {
  const [, module] = await Promise.all([loadPreviewWorldLocales("testmove"), import("../features/testmove")]);
  return { default: module.TestMovePage };
});
const UEHPage = lazy(async () => {
  const [, module] = await Promise.all([loadPreviewWorldLocales("ueh"), import("../features/ueh")]);
  return { default: module.UEHPage };
});
const HuePage = lazy(async () => {
  const [, module] = await Promise.all([loadPreviewWorldLocales("hue"), import("../features/hue")]);
  return { default: module.HuePage };
});

// The Mekong world is large (its own procedural builders plus the ambient-occlusion pass), so it
// is only downloaded when someone opens /mientay; the menu does not pay for it.
const MientayPage = lazy(async () => {
  const [, module] = await Promise.all([loadPreviewWorldLocales("mientay"), import("../features/mientay")]);
  return { default: module.MientayPage };
});

// The two prototype worlds below are standalone engines that are not part of the story chapters
// yet. They are only downloaded when someone opens /khupho or /roomv2.
const KhuphoPage = lazy(() => import("../features/khupho").then((module) => ({ default: module.KhuphoPage })));
// Bản đồ Sài Gòn sinh tự động (`cityGen`) — chunk riêng, chỉ tải khi mở /saigon.
const CityPage = lazy(() => import("../features/citymap/CityPage").then((module) => ({ default: module.CityPage })));
// `/saigon` chạy trên **chính** `OpenWorldEngine` của `/testbus` (xem `SaigonEnginePage`); bản
// `CityPage` cũ vẫn giữ để đối chiếu/render offline và dùng khi `?engine=0`.
const SaigonEnginePage = lazy(() =>
  import("../features/citymap/SaigonEnginePage").then((module) => ({ default: module.SaigonEnginePage })),
);
const TestBusPage = lazy(() => import("../features/testbus").then((module) => ({ default: module.TestBusPage })));
const RoomV2Page = lazy(() => import("../features/roomv2").then((module) => ({ default: module.RoomV2Page })));
// Chapter 1 starts in Alex’s room for both New Game and Continue.
const RoomChapterPage = lazy(() =>
  import("../features/chapter1/room/RoomChapterPage").then((module) => ({ default: module.RoomChapterPage })),
);

/** `window.localStorage` itself can throw (for example when storage is blocked). */
function getBrowserStorage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

type Screen =
  | { kind: "menu" }
  | { kind: "chapter-loading"; request: ChapterLoadRequest }
  | { kind: "chapter"; session: ChapterSession; warmNewGame?: boolean };

const saveSource = createLocalStorageSaveSource();

function readSavedContinueAvailability(): ContinueAvailability {
  return readContinueAvailability(saveSource);
}

/** Translator for the room's own strings (namespace `worlds`), used when the room is built before its page mounts. */
function translateRoomText(key: string, options?: Record<string, unknown>): string {
  return (i18n.t as unknown as (k: string, o?: object) => string)(key, { ...options, ns: "worlds" });
}
type AppRoute = "menu" | "testmove" | "ueh" | "hue" | "mientay" | "khupho" | "roomv2" | "testbus" | "saigon";

function getAppRoute(): AppRoute {
  if (typeof window === "undefined") return "menu";
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  if (path.startsWith("/testmove") || hash.includes("testmove")) return "testmove";
  if (path.startsWith("/ueh") || hash.includes("ueh")) return "ueh";
  if (path.startsWith("/hue") || hash.includes("hue")) return "hue";
  if (path.startsWith("/mientay") || hash.includes("mientay")) return "mientay";
  if (path.startsWith("/khupho") || hash.includes("khupho")) return "khupho";
  if (path.startsWith("/roomv2") || hash.includes("roomv2")) return "roomv2";
  if (path.startsWith("/testbus") || hash.includes("testbus")) return "testbus";
  // Bản đồ Sài Gòn SINH TỰ ĐỘNG (`cityGen`) — khác hoàn toàn world dựng tay ở `/testbus`.
  if (path.startsWith("/saigon") || hash.includes("saigon")) return "saigon";
  return "menu";
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<AppRoute>(() => getAppRoute());
  const [sceneReady, setSceneReady] = useState(false);
  // Without WebGL the canvas shows its own fallback, so the startup screen would never finish.
  const [showLoading, setShowLoading] = useState(() => checkBasicWebGLSupport());
  const [sceneError, setSceneError] = useState<string | null>(null);
  const [screen, setScreen] = useState<Screen>({ kind: "menu" });
  const [continueAvailability, setContinueAvailability] = useState(readSavedContinueAvailability);

  const [settings, setSettings] = useState<GameSettings>(() => loadSettings(getBrowserStorage()));
  const audioSettingsRef = useRef(settings);
  audioSettingsRef.current = settings;

  // Before paint, so every route (menu, chapter and the world pages) follows the language setting.
  useLayoutEffect(() => {
    applyLocale(settings.language);
  }, [settings.language]);

  useEffect(() => {
    const handleLocationChange = () => {
      setRoute(getAppRoute());
    };

    window.addEventListener("popstate", handleLocationChange);
    window.addEventListener("hashchange", handleLocationChange);
    return () => {
      window.removeEventListener("popstate", handleLocationChange);
      window.removeEventListener("hashchange", handleLocationChange);
    };
  }, []);

  const navigateTo = (newRoute: AppRoute) => {
    const targetPath =
      newRoute === "testmove"
          ? "/testmove"
          : newRoute === "ueh"
            ? "/ueh"
            : newRoute === "hue"
              ? "/hue"
              : newRoute === "mientay"
                ? "/mientay"
                : newRoute === "khupho"
                  ? "/khupho"
                  : newRoute === "roomv2"
                    ? "/roomv2"
                    : newRoute === "testbus"
                      ? "/testbus"
                      : newRoute === "saigon"
                        ? "/saigon"
                        : "/";
    window.history.pushState(null, "", targetPath);
    setRoute(newRoute);
  };

  const handleUpdateSettings = (updates: Partial<GameSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...updates };
      // A failed write (for example a full quota) is ignored; the new settings still apply.
      saveSettings(getBrowserStorage(), next);
      return next;
    });
  };

  const handleSceneReady = useCallback(() => {
    setSceneReady(true);
  }, []);

  const handleLoadingFinished = useCallback(() => {
    setShowLoading(false);
  }, []);

  const handleSceneError = useCallback((message: string) => {
    setSceneError(message);
  }, []);

  // Functional updates make repeated clicks harmless: only the first transition applies.
  const startChapterLoading = useCallback((request: ChapterLoadRequest) => {
    setScreen((prev) => (prev.kind === "menu" ? { kind: "chapter-loading", request } : prev));
  }, []);

  const startNewGameLoading = useCallback(() => {
    startChapterLoading({ kind: "new-game", chapterId: DEFAULT_CHAPTER_ID });
  }, [startChapterLoading]);

  // A warm room skips the loading bar, not the New Game disclaimer or true live-frame gate.
  const enterNewGameDirect = useCallback(() => {
    const chapter = getChapter(DEFAULT_CHAPTER_ID);
    if (!chapter) {
      startNewGameLoading();
      return;
    }
    setScreen((prev) => (prev.kind === "menu" ? { kind: "chapter", session: createNewChapterSession(chapter), warmNewGame: true } : prev));
  }, [startNewGameLoading]);

  const directNewGameAllowed =
    !!getChapter(DEFAULT_CHAPTER_ID)?.gameplayAvailable;
  const instantNewGame = useInstantNewGame({
    enabled: route === "menu" && screen.kind === "menu" && !showLoading && directNewGameAllowed,
    available: route === "menu" && screen.kind === "menu" && directNewGameAllowed,
    quality: settings.graphicsQuality === "high" ? "high" : "low",
    language: settings.language,
    translate: translateRoomText,
    onEnterDirect: enterNewGameDirect,
    onFallback: startNewGameLoading,
  });

  const handleStartNewGame = useCallback(() => {
    instantNewGame.requestNewGame();
  }, [instantNewGame]);

  const handleContinue = useCallback(() => {
    startChapterLoading({ kind: "continue" });
  }, [startChapterLoading]);

  const [stagedResume, setStagedResume] = useState<ChapterSession | null>(null);
  const [resumeEntryStatus, setResumeEntryStatus] = useState<RoomEntryStatus | undefined>();
  const stageResume = useCallback((session: ChapterSession | null) => {
    setResumeEntryStatus(undefined);
    setStagedResume(session);
  }, []);
  const handleEnterChapter = useCallback((session: ChapterSession) => {
    setStagedResume(null);
    setScreen((prev) => {
      if (prev.kind !== "chapter-loading") return prev;
      return { kind: "chapter", session };
    });
  }, []);

  const roomPreloadRequest = useMemo(() => ({
    quality: settings.graphicsQuality === "high" ? "high" as const : "low" as const,
    language: settings.language,
    translate: translateRoomText,
  }), [settings.graphicsQuality, settings.language]);
  const handleReturnToMenu = useCallback(() => {
    setStagedResume(null);
    setResumeEntryStatus(undefined);
    setScreen({ kind: "menu" });
    setContinueAvailability(readSavedContinueAvailability());
  }, []);

  // Keep the same live room mounted through the original curtain for New Game and Continue.
  const roomUnderCurtain = screen.kind === "chapter-loading";
  const roomSession = screen.kind === "chapter" ? screen.session : roomUnderCurtain ? stagedResume : null;
  const audioContextRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const musicGainRef = useRef<GainNode | null>(null);
  const ambientGainRef = useRef<GainNode | null>(null);
  const sfxGainRef = useRef<GainNode | null>(null);
  const musicSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const ambientSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const musicBufferRef = useRef<AudioBuffer | null>(null);
  const ambientBufferRef = useRef<AudioBuffer | null>(null);
  const hoverBufferRef = useRef<AudioBuffer | null>(null);
  const ambientFadedInRef = useRef<boolean>(false);
  const onMenuScreen = route === "menu" && screen.kind === "menu";
  // The chapter room owns its sound; the menu’s copy fades out.
  const inChapter = screen.kind === "chapter";
  const onMenuScreenRef = useRef(onMenuScreen);
  // Continue can stage a live radio behind the curtain. Cut the menu source
  // during the screen handoff, including any unfinished menu fade-in.
  useLayoutEffect(() => {
    onMenuScreenRef.current = onMenuScreen;
    if (onMenuScreen) return;

    const ctx = audioContextRef.current;
    const gain = musicGainRef.current?.gain;
    if (ctx && gain) {
      gain.cancelScheduledValues(ctx.currentTime);
      gain.setValueAtTime(0, ctx.currentTime);
    }
    const source = musicSourceRef.current;
    musicSourceRef.current = null;
    if (source) {
      source.stop();
      source.disconnect();
    }
  }, [onMenuScreen]);

  const playHoverSound = useCallback(() => {
    const ctx = audioContextRef.current;
    const buf = hoverBufferRef.current;
    const sfxGain = sfxGainRef.current;
    if (!ctx || !buf || !sfxGain || !settings.soundEnabled) return;

    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }

    try {
      const source = ctx.createBufferSource();
      source.buffer = buf;
      source.connect(sfxGain);
      source.start(0);
    } catch {
      // Ignore rapid collision errors
    }
  }, [settings.soundEnabled]);

  const startMusicSource = useCallback(() => {
    const ctx = audioContextRef.current;
    const buf = musicBufferRef.current;
    const gainNode = musicGainRef.current;
    if (!onMenuScreenRef.current || !ctx || !buf || !gainNode || musicSourceRef.current) return;

    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }

    try {
      const source = ctx.createBufferSource();
      source.buffer = buf;
      source.loop = true; // Hardware sample-accurate gapless loop (0ms stutter)
      source.connect(gainNode);
      source.start(0);
      musicSourceRef.current = source;

      // Smooth fade-in from loading screen (ramp up over 3.0s)
      const { soundEnabled, musicVolume } = audioSettingsRef.current;
      const targetGain =
        soundEnabled && onMenuScreenRef.current
          ? Math.max(0, Math.min(1, musicVolume * 0.28))
          : 0;
      gainNode.gain.cancelScheduledValues(ctx.currentTime);
      gainNode.gain.setValueAtTime(0, ctx.currentTime);
      gainNode.gain.linearRampToValueAtTime(targetGain, ctx.currentTime + 3.0);
    } catch (err) {
      console.warn("Web Audio BGM source start error:", err);
    }
  }, []);

  const startAmbientSource = useCallback(() => {
    const ctx = audioContextRef.current;
    const buf = ambientBufferRef.current;
    const gainNode = ambientGainRef.current;
    if (!ctx || !buf || !gainNode || ambientSourceRef.current) return;

    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }

    try {
      const source = ctx.createBufferSource();
      source.buffer = buf;
      source.loop = true; // Hardware sample-accurate gapless loop (0ms stutter)
      source.connect(gainNode);
      source.start(0);
      ambientSourceRef.current = source;
    } catch (err) {
      console.warn("Web Audio ambient source start error:", err);
    }
  }, []);

  const handleToggleSound = useCallback(() => {
    const nextSoundEnabled = !settings.soundEnabled;
    handleUpdateSettings({ soundEnabled: nextSoundEnabled });

    const ctx = audioContextRef.current;
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }

    if (nextSoundEnabled) {
      startMusicSource();
      startAmbientSource();
    }
  }, [settings.soundEnabled, handleUpdateSettings, startMusicSource, startAmbientSource]);

  // Menu-only audio owns one setup per visit to the app shell. Mute changes gain, not resources.
  useEffect(() => {
    if (typeof window === "undefined" || route !== "menu") return;
    const initialAudio = audioSettingsRef.current;
    const controller = new AbortController();

    const AudioCtxClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxClass) return;

    const ctx = new AudioCtxClass();

    // Master Gain
    const masterGain = ctx.createGain();
    const initialMasterGain = initialAudio.soundEnabled ? 1.0 : 0;
    masterGain.gain.setValueAtTime(initialMasterGain, ctx.currentTime);
    masterGain.connect(ctx.destination);

    // BGM Gain (starts silent, then follows the selected music volume)
    const musicGain = ctx.createGain();
    musicGain.gain.setValueAtTime(0, ctx.currentTime);
    musicGain.connect(masterGain);

    // Street Ambient Gain (starts silent, then fades in when the scene is revealed)
    const ambientGain = ctx.createGain();
    ambientGain.gain.setValueAtTime(0, ctx.currentTime);
    ambientGain.connect(masterGain);

    // SFX Gain (for button hover and UI interaction, prominent punch)
    const sfxGain = ctx.createGain();
    const initialSfxGain = initialAudio.soundEnabled ? Math.max(0, initialAudio.sfxVolume * 1.5) : 0;
    sfxGain.gain.setValueAtTime(initialSfxGain, ctx.currentTime);
    sfxGain.connect(masterGain);

    audioContextRef.current = ctx;
    masterGainRef.current = masterGain;
    musicGainRef.current = musicGain;
    ambientGainRef.current = ambientGain;
    sfxGainRef.current = sfxGain;

    let mounted = true;

    // Load & decode Button Hover SFX
    fetch("/assets/audio/button_hover.mp3", { signal: controller.signal })
      .then((res) => res.arrayBuffer())
      .then((data) => ctx.decodeAudioData(data))
      .then((decodedBuffer) => {
        if (!mounted) return;
        hoverBufferRef.current = decodedBuffer;
      })
      .catch((err) => {
        if (mounted) console.warn("Failed to decode hover SFX:", err);
      });

    // Load & decode BGM (menu_music.mp3 - chill theme)
    fetch("/assets/audio/menu_music.mp3", { signal: controller.signal })
      .then((res) => res.arrayBuffer())
      .then((data) => ctx.decodeAudioData(data))
      .then((decodedBuffer) => {
        if (!mounted) return;
        musicBufferRef.current = decodedBuffer;
        if (mounted && audioSettingsRef.current.soundEnabled) {
          startMusicSource();
        }
      })
      .catch((err) => {
        if (mounted) console.warn("Failed to decode BGM audio:", err);
      });

    // Load & decode Street Ambient (menu_ambient.mp3 - District 4 Saigon street chatter)
    fetch("/assets/audio/menu_ambient.mp3", { signal: controller.signal })
      .then((res) => res.arrayBuffer())
      .then((data) => ctx.decodeAudioData(data))
      .then((decodedBuffer) => {
        if (!mounted) return;
        ambientBufferRef.current = decodedBuffer;
        if (mounted && audioSettingsRef.current.soundEnabled) {
          startAmbientSource();
        }
      })
      .catch((err) => {
        if (mounted) console.warn("Failed to decode street ambient audio:", err);
      });

    const unlockOnGesture = () => {
      if (ctx.state === "suspended") {
        ctx.resume().then(() => {
          if (mounted && audioSettingsRef.current.soundEnabled) {
            startMusicSource();
            startAmbientSource();
          }
        }).catch(() => {});
      } else if (mounted && audioSettingsRef.current.soundEnabled) {
        startMusicSource();
        startAmbientSource();
      }
    };

    window.addEventListener("pointerdown", unlockOnGesture, { passive: true });
    window.addEventListener("click", unlockOnGesture, { passive: true });
    window.addEventListener("keydown", unlockOnGesture, { passive: true });
    window.addEventListener("touchstart", unlockOnGesture, { passive: true });

    return () => {
      mounted = false;
      controller.abort();
      window.removeEventListener("pointerdown", unlockOnGesture);
      window.removeEventListener("click", unlockOnGesture);
      window.removeEventListener("keydown", unlockOnGesture);
      window.removeEventListener("touchstart", unlockOnGesture);

      try {
        musicSourceRef.current?.stop();
        ambientSourceRef.current?.stop();
        ctx.close();
      } catch {}

      audioContextRef.current = null;
      masterGainRef.current = null;
      musicGainRef.current = null;
      ambientGainRef.current = null;
      sfxGainRef.current = null;
      musicSourceRef.current = null;
      ambientSourceRef.current = null;
      musicBufferRef.current = null;
      ambientBufferRef.current = null;
      hoverBufferRef.current = null;
      ambientFadedInRef.current = false;
    };
  }, [route, startMusicSource, startAmbientSource]);

  // Ambient fade-in when scene becomes ready and loading finishes
  useEffect(() => {
    const ambientGain = ambientGainRef.current;
    const ctx = audioContextRef.current;
    if (!ambientGain || !ctx) return;

    if (sceneReady && !showLoading && route === "menu") {
      const targetAmbient = settings.soundEnabled && !inChapter ? Math.max(0, Math.min(1, settings.sfxVolume * 0.25)) : 0;
      if (!ambientFadedInRef.current) {
        ambientGain.gain.cancelScheduledValues(ctx.currentTime);
        if (targetAmbient === 0) {
          ambientGain.gain.setValueAtTime(0, ctx.currentTime);
        } else {
          ambientGain.gain.setValueAtTime(0, ctx.currentTime);
          ambientGain.gain.linearRampToValueAtTime(targetAmbient, ctx.currentTime + 2.0);
        }
        ambientFadedInRef.current = true;
      } else if (targetAmbient === 0) {
        ambientGain.gain.cancelScheduledValues(ctx.currentTime);
        ambientGain.gain.setValueAtTime(ambientGain.gain.value, ctx.currentTime);
        ambientGain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.05);
        ambientGain.gain.setValueAtTime(0, ctx.currentTime + 0.051);
      } else {
        ambientGain.gain.setTargetAtTime(targetAmbient, ctx.currentTime, 0.06);
      }
    }
  }, [sceneReady, showLoading, route, inChapter, settings.soundEnabled, settings.sfxVolume]);

  // Reactive volume, route & mute synchronization with click-free 60ms transitions
  useEffect(() => {
    const masterGain = masterGainRef.current;
    const musicGain = musicGainRef.current;
    const sfxGain = sfxGainRef.current;
    const ctx = audioContextRef.current;
    if (!masterGain || !musicGain || !ctx) return;

    // Master gain controls overall on/off and route gating
    const targetMaster = route === "menu" && settings.soundEnabled ? 1.0 : 0;
    masterGain.gain.setTargetAtTime(targetMaster, ctx.currentTime, 0.06);

    if (musicSourceRef.current && onMenuScreen) {
      const targetMusic = settings.soundEnabled ? Math.max(0, Math.min(1, settings.musicVolume * 0.28)) : 0;
      musicGain.gain.cancelScheduledValues(ctx.currentTime);
      musicGain.gain.setTargetAtTime(targetMusic, ctx.currentTime, 0.06);
    }

    if (sfxGain) {
      const targetSfx = settings.soundEnabled ? Math.max(0, settings.sfxVolume * 1.5) : 0;
      sfxGain.gain.setTargetAtTime(targetSfx, ctx.currentTime, 0.06);
    }

    if (targetMaster > 0) {
      startMusicSource();
      startAmbientSource();
    }
  }, [route, onMenuScreen, settings.soundEnabled, settings.musicVolume, settings.sfxVolume, startMusicSource, startAmbientSource]);

  // Global keyboard shortcuts (e.g. 'M' for mute when in menu)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }

      if (e.key === "m" || e.key === "M") {
        handleToggleSound();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleToggleSound]);


  // Route: /testmove -> 3D First Person Movement & Combat Testing Playground
  if (route === "testmove") {
    return (
      <Suspense fallback={<div className="h-screen w-screen bg-[#13111f]" aria-busy="true" />}>
        <TestMovePage settings={settings} onBackToMenu={() => navigateTo("menu")} />
      </Suspense>
    );
  }

  // Route: /UEH or /ueh -> Procedural 3D UEH Campus with First-Person Arms Viewmodel
  if (route === "ueh") {
    return (
      <Suspense fallback={<div className="h-screen w-screen bg-[#171a24]" aria-busy="true" />}>
        <UEHPage settings={settings} onBackToMenu={() => navigateTo("menu")} />
      </Suspense>
    );
  }

  // Route: /hue or /HUE -> Procedural 3D Huáº¿ Heritage World (Cá»‘ ÄÃ´ Huáº¿)
  if (route === "hue") {
    return (
      <Suspense fallback={<div className="h-screen w-screen bg-[#0b0e0c]" aria-busy="true" />}>
        <HuePage settings={settings} onBackToMenu={() => navigateTo("menu")} />
      </Suspense>
    );
  }

  // Route: /mientay -> Procedural 3D Mekong Delta world (Miá»n TÃ¢y sÃ´ng nÆ°á»›c)
  if (route === "mientay") {
    return (
      <Suspense fallback={<div className="h-screen w-screen bg-[#0b0e0c]" aria-busy="true" />}>
        <MientayPage
          settings={settings}
          onBackToMenu={() => navigateTo("menu")}
        />
      </Suspense>
    );
  }

  // Route: /khupho -> Prototype Vietnamese neighborhood (alley, tube houses, shops)
  if (route === "khupho") {
    return (
      <Suspense fallback={<div className="h-screen w-screen bg-[#0d1117]" aria-busy="true" />}>
        <KhuphoPage settings={settings} onBackToMenu={() => navigateTo("menu")} />
      </Suspense>
    );
  }

  // Route: /roomv2 -> Prototype player apartment ("After the Rain")
  if (route === "roomv2") {
    return (
      <Suspense fallback={<div className="h-screen w-screen bg-black" aria-busy="true" />}>
        <RoomV2Page settings={settings} onBackToMenu={() => navigateTo("menu")} />
      </Suspense>
    );
  }

  // Route: /saigon -> the procedurally generated Sài Gòn (cityGen): 4.300 buildings, real massing
  if (route === "saigon") {
    return (
      <Suspense fallback={<div className="h-screen w-screen bg-[#10141c]" aria-busy="true" />}>
        {new URLSearchParams(window.location.search).get("engine") === "0" ? (
          <CityPage onBackToMenu={() => navigateTo("menu")} />
        ) : (
          <SaigonEnginePage onBackToMenu={() => navigateTo("menu")} />
        )}
      </Suspense>
    );
  }

  // Route: /testbus -> Prototype Saigon bus stop and Route 06 ride with the game's own characters
  if (route === "testbus") {
    return (
      <Suspense fallback={<div className="h-screen w-screen bg-black" aria-busy="true" />}>
        <TestBusPage settings={settings} onBackToMenu={() => navigateTo("menu")} />
      </Suspense>
    );
  }
  // Route: / -> Original Main Menu Scene & Overlay
  return (
    <div className="relative w-screen h-screen overflow-hidden select-none bg-[#13111f]">
      {/* Keep the menu for Cancel during loading, not for the whole gameplay session.
          A paused render loop still retains its WebGL context and resident GPU assets. */}
      {(screen.kind === "menu" || screen.kind === "chapter-loading") && <Suspense fallback={null}>
        {checkBasicWebGLSupport() && shouldUseMenuCapture(settings.graphicsQuality,
          typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse) and (hover: none)").matches)
          ? <LayeredMenuBackdrop paused={screen.kind !== "menu"} motion={settings.reducedMotion} onReady={handleSceneReady} />
          : <GameCanvas
          settings={settings}
          onSceneReady={handleSceneReady}
          onSceneError={handleSceneError}
          paused={screen.kind !== "menu"}
        />}
      </Suspense>}

      {/* HTML / React Menu Overlay */}
      {screen.kind === "menu" && (
        <MainMenuOverlay
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onToggleSound={handleToggleSound}
          onHoverSound={playHoverSound}
          onStartNewGame={handleStartNewGame}
          onContinue={handleContinue}
          continueAvailability={continueAvailability}
        />
      )}

      {screen.kind === "chapter-loading" && (
        <ChapterLoadingFlow
          prepareRoom={roomPreloadRequest}
          request={screen.request}
          onStageResume={roomUnderCurtain ? stageResume : undefined}
          resumeStatus={resumeEntryStatus}
          onEnterChapter={handleEnterChapter}
          onBackToMenu={handleReturnToMenu}
        />
      )}

      {/* The playable chapter adopts the room prepared by the curtain. */}
      {roomSession &&
        (getChapter(roomSession.chapterId)?.gameplayAvailable ? (
          <div key="chapter" className="absolute inset-0 z-40">
            <Suspense fallback={<div className="h-full w-full bg-black" aria-busy="true" />}>
              <RoomChapterPage
                session={roomSession}
                entryCurtain={roomUnderCurtain}
                warmNewGame={screen.kind === "chapter" && screen.warmNewGame}
                onEntryStatus={roomUnderCurtain ? setResumeEntryStatus : undefined}
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                onHoverSound={playHoverSound}
                onReturnToMenu={handleReturnToMenu}
                saveSource={saveSource}
              />
            </Suspense>
          </div>
        ) : (
          <ChapterPlaceholder session={roomSession} onBackToMenu={handleReturnToMenu} />
        ))}
      {/* Startup screen for the menu's own 3D scene */}
      {showLoading && (
        <MenuStartupLoading
          sceneReady={sceneReady}
          sceneError={sceneError}
          onFinished={handleLoadingFinished}
        />
      )}
    </div>
  );
};
