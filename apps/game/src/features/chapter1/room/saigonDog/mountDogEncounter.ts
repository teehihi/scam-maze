import type { Object3D } from "three";
import type { OpenWorldEngine } from "../../../testbus/openworld/world/OpenWorldEngine";
import { CITY_STRAY_ACTOR, setCityStrayBark, setCityStrayPose } from "../../../citymap/cityStrayControl";
import { worldDogCollision, type DogTraversal } from "../../../citymap/dogStaticCollision";
import { DogEncounter, type DogEncounterHost } from "./dogEncounter";

const SFX_PATH = import.meta.env.BASE_URL + "assets/saigon/encounters/";

function play(audio: HTMLAudioElement, muted: boolean) {
  if (muted) return;
  audio.currentTime = 0;
  void audio.play().catch(() => { /* Browser may deny playback until the first game gesture. */ });
}

/** A stock street prompt always owns E; the room door is prioritized by Room v2. */
export function routeOutsideDogInteraction(
  world: Pick<OpenWorldEngine, "hudPrompt" | "interact">,
  dog?: { interact(): boolean },
): void {
  if (world.hudPrompt !== null || dog?.interact() !== true) world.interact();
}

/** Use the actual animated strays already mounted by the main Saigon expansion. */
export function mountGameplayDogEncounter(world: OpenWorldEngine, host: DogEncounterHost) {
  const bark = new Audio(SFX_PATH + "stray-dog-bark.mp3");
  const cash = new Audio(SFX_PATH + "escape-cash.mp3");
  const bitten = new Audio(SFX_PATH + "stray-dog-bite-loss.mp3");
  const effects = [bark, cash, bitten];
  for (const audio of effects) audio.preload = "auto";
  bark.volume = .62;
  cash.volume = .54;
  bitten.volume = .58;
  const pauseEffects = () => { for (const audio of effects) audio.pause(); };
  let muted = false;
  let wasPaused = false;
  const isPaused = () => host.isPaused?.() === true;
  const dogs = new Map<string, Object3D>();
  let barkingActor: Object3D | undefined;
  const clearBarkPose = () => {
    if (barkingActor) setCityStrayBark(barkingActor, false);
    barkingActor = undefined;
  };
  const encounter = new DogEncounter(host, {
    bark: (id) => {
      clearBarkPose();
      barkingActor = dogs.get(id);
      if (barkingActor) setCityStrayBark(barkingActor, true);
      play(bark, muted);
    },
    cash: () => play(cash, muted),
    bitten: () => play(bitten, muted),
  });
  let wildlifeRoot: Object3D | undefined;
  let repeatFind = 0;
  let controlled: Object3D | undefined;

  const collision = worldDogCollision(world);
  const canTravel: DogTraversal = (from, to) => collision.clear(from, to);
  const hasLineOfSight: DogTraversal = (from, to) => collision.clear(from, to, 0);

  const findDogs = (dt: number) => {
    repeatFind -= dt;
    if (repeatFind > 0) return;
    repeatFind = .65;
    wildlifeRoot ??= world.outdoorRoot.getObjectByName("saigon-wildlife");
    if (!wildlifeRoot) return;
    for (const actor of wildlifeRoot.getObjectsByProperty("name", CITY_STRAY_ACTOR)) {
      dogs.set(actor.uuid, actor);
    }
  };

  const syncPose = () => {
    const posed = encounter.pose;
    const next = posed ? dogs.get(posed.dogId) : undefined;
    if (controlled && controlled !== next) setCityStrayPose(controlled, null);
    if (next && posed) setCityStrayPose(next, posed.pose);
    controlled = next;
  };

  return {
    get hud() {
      const hud = encounter.hud;
      return isPaused() && hud.canProvoke ? { ...hud, canProvoke: false } : hud;
    },
    update(dt: number, outdoors: boolean) {
      if (isPaused()) {
        if (!wasPaused) { pauseEffects(); clearBarkPose(); }
        wasPaused = true;
        return; // Keep the pursuit and marker where they were; this isn't an indoor exit.
      }
      wasPaused = false;
      if (outdoors) findDogs(dt);
      const snap = world.lastSnapshot;
      const groundedStreet = outdoors && !world.onBus && world.feet.y < 1.2;
      const eligible = groundedStreet && host.available() && world.playing && !snap?.activeModal && !snap?.storyDialogue;
      const visibleDogs = [];
      for (const [id, actor] of dogs) {
        const p = actor.position;
        if (actor.visible && Math.hypot(p.x - world.feet.x, p.z - world.feet.z) < 45) {
          visibleDogs.push({ id, position: { x: p.x, z: p.z } });
        }
      }
      const wasChasing = Boolean(encounter.hud.marker);
      encounter.update(dt, { outdoors: groundedStreet, player: world.feet, interactable: eligible, dogs: visibleDogs, canTravel, hasLineOfSight });
      syncPose();
      if (!groundedStreet || (wasChasing && !encounter.hud.marker)) {
        if (barkingActor) bark.pause();
        clearBarkPose();
      }
    },
    interact() {
      if (isPaused() || !encounter.interact()) return false;
      // Lock the bracing pose immediately, before the next ambient wildlife frame.
      syncPose();
      return true;
    },
    setMuted(value: boolean) {
      muted = value;
      if (value) pauseEffects();
    },
    dispose() {
      if (controlled) setCityStrayPose(controlled, null);
      clearBarkPose();
      dogs.clear();
      pauseEffects();
      for (const audio of effects) audio.removeAttribute("src");
    },
  };
}
