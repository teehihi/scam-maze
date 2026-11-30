/**
 * Chapter 1 host for the Saigon open world and its city expansion around Room 6.07.
 *
 * The open world shares the room's renderer. Every room frame it runs and draws the street from the room camera
 * (colour + depth); the room composites itself over it, so through the open door and the open window the player
 * sees the live street and walks out and back in with no cut. Nothing inside the room changes: the room engine
 * keeps its props, story port and UI, and only gains a real door and a real outside.
 */
import { mountGameplayDogEncounter } from "./saigonDog/mountDogEncounter";
import type { DogEncounterHost, DogEncounterHud } from "./saigonDog/dogEncounter";
import { loadStreetFurniture } from "../../khupho/world/streetFurniture";
import type { Engine as RoomEngine } from "../../roomv2/game/engine";
import type { OpenWorldEngine, OpenWorldSnapshot } from "../../testbus/openworld/world/OpenWorldEngine";
import type { TransitHost, TransitEvent } from "../../testbus/openworld/simulation/transit";
import type { StoryNpcRuntimeContext } from "../../../game/narrative/chapter1/storyCast";
import type { mountSaigonCity } from "../../citymap/mountSaigonCity";

export interface OutsideWorldHooks {
  /** HUD data (about 8 times a second). `outdoors` is true while the player is out of the room. */
  onSnapshot: (snap: OpenWorldSnapshot, outdoors: boolean, dog?: DogEncounterHud) => void;
  /** Only Chapter 1 supplies its wallet; no dog challenge in the standalone preview. */
  dogEncounterHost?: DogEncounterHost;
  /** Bus 06 events from the route controller, for the chapter store. */
  onTransit?: (event: TransitEvent) => void;
  transitHost?: Pick<TransitHost, "chapterSeconds" | "wallet">;
  /** A street NPC reply selected by the player; the host may return updated narrative context. */
  onStoryReply?: (npcId: string, replyId: string) => Partial<StoryNpcRuntimeContext> | void;
  /** A street Story NPC conversation opened; the host may return updated narrative context synchronously. */
  onStoryStart?: (npcId: string) => Partial<StoryNpcRuntimeContext> | void;
}

export interface OutsideWorldHandle {
  readonly world: OpenWorldEngine;
  dispose(): void;
}

/** The door stays locked while the chapter runs; `?opendoor` (testing) opens it from the start. */
export function doorForcedOpen(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return new URLSearchParams(window.location.search).has("opendoor");
  } catch {
    return false;
  }
}

/** Builds the open world around the room. Resolves null where it cannot start (the room keeps its own city). */
export async function attachOutsideWorld(room: RoomEngine, hooks: OutsideWorldHooks): Promise<OutsideWorldHandle | null> {
  const container = room.renderer.domElement.parentElement;
  if (!container) return null;
  const { OpenWorldEngine: World } = await import("../../testbus/openworld/world/OpenWorldEngine");
  let world: OpenWorldEngine;
  let dog: ReturnType<typeof mountGameplayDogEncounter> | undefined;
  try {
    await loadStreetFurniture();
    world = new World(container, (snap) => {
      if (dog) hooks.onSnapshot(snap, room.outdoors, dog.hud);
      else hooks.onSnapshot(snap, room.outdoors);
    }, {
      renderer: room.renderer,
      viewTarget: room.cityRT,
      clockHours: () => (room.storyClockSeconds === null ? null : room.storyClockSeconds / 3600),
      onDoor: () => room.toggleOutsideDoor(),
      onThunder: (intensity) => room.outsideThunder(intensity),
      onTransit: hooks.onTransit,
      transitHost: hooks.transitHost,
      onStoryReply: hooks.onStoryReply,
      onStoryStart: hooks.onStoryStart,
    });
  } catch (error) {
    console.error("Outside world failed to start, keeping the built-in city:", error);
    return null;
  }
  if (hooks.dogEncounterHost) dog = mountGameplayDogEncounter(world, hooks.dogEncounterHost);
  // Dev-only handle for the browser console and automated checks; never set in production builds.
  const debugWindow = window as unknown as { __outsideWorld?: OpenWorldEngine };
  if (import.meta.env.DEV) debugWindow.__outsideWorld = world;
  let city: ReturnType<typeof mountSaigonCity> | null = null;
  let disposed = false;
  let citySeconds = 0;
  let cancelCityMount: (() => void) | undefined;
  const updateCity = (dt: number) => {
    if (!city) return;
    const safeDt = Math.min(.05, Math.max(0, dt));
    citySeconds += safeDt;
    city.update(safeDt, citySeconds, dt);
  };
  room.setOutside({
    stepView: (dt, pose) => {
      world.stepView(dt, pose);
      updateCity(dt);
      dog?.update(dt, false);
    },
    enterPlay: (eye, yaw, pitch) => world.enterPlay(eye, yaw, pitch),
    stepPlay: (dt, input) => {
      const out = world.stepPlay(dt, input);
      updateCity(dt);
      dog?.update(dt, !out.inRoom);
      return out;
    },
    interact: () => {
      if (world.hudPrompt !== null || !dog?.interact()) world.interact();
    },
    confirm: () => world.confirmRide(),
    setMuted: (muted) => {
      world.setStreetMuted(muted);
      dog?.setMuted(muted);
    },
    backdrop: () => world.backdrop,
    exposure: () => 1.26 + 0.16 * world.atmosphere.state.nightFactor,
    rainAmount: () => world.atmosphere.state.rainIntensity,
    daylight: () => 1 - world.atmosphere.state.nightFactor,
  });
  // Attach the original room/street bridge first. The city can load after the
  // room is interactive, and a slow/failed city asset never blocks the chapter.
  void import("../../citymap/mountSaigonCity").then(({ mountSaigonCity: mount }) => {
    if (disposed) return;
    const attachCity = () => {
      if (disposed) return;
      try { city = mount(world); }
      catch (error) { console.error("Saigon expansion failed to attach, keeping the original street:", error); }
    };
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(attachCity, { timeout: 1500 });
      cancelCityMount = () => window.cancelIdleCallback(id);
    } else {
      const id = window.setTimeout(attachCity, 32);
      cancelCityMount = () => window.clearTimeout(id);
    }
  }).catch((error: unknown) => {
    if (!disposed) console.error("Saigon expansion failed to load, keeping the original street:", error);
  });
  return {
    world,
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelCityMount?.();
      room.setOutside(null);
      dog?.dispose();
      city?.dispose();
      if (debugWindow.__outsideWorld === world) delete debugWindow.__outsideWorld;
      world.dispose();
    },
  };
}
