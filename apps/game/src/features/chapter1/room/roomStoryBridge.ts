// Adapter between the Room v2 engine (`RoomStoryPort`) and the chapter layer (task 8.3).
// Pure TypeScript: no React and no Three.js. Type-only imports from roomv2 are erased at build time.
// The engine calls the port methods; the layer attaches handlers while it is mounted. Before
// `attach` and after `detach` every method returns a neutral default.
// See .kiro/specs/chapter-01-double-deception/design.md, "RoomStoryBridge".
import type { RoomPropId, RoomStoryCommands, RoomStoryPort } from "../../roomv2/game/outside";

/**
 * The slice of Story NPC runtime context the bridge may send back after a conversation opens.
 * Structural copy: this pure module must not import the narrative or street modules at runtime.
 */
export interface StoryContextPatch {
  chapterStreetPeers?: {
    minhPhone: boolean;
    linhPhone: "none" | "details" | "declined";
    minhReply: string | null;
    linhReply: string | null;
    minhReplies?: readonly string[];
    linhReplies?: readonly string[];
  };
  flags?: Record<string, boolean>;
}


/** Structural copy keeps this room-only bridge's import boundary independent of the street module. */
export interface TransitEvent {
  type: "wait-started" | "bus-at-stop" | "boarded" | "left-bus" | "fare-paid" | "departed" | "passed-stop" | "arrived" | "transfer-complete" | "left-empty";
  at: number;
  route: string;
  stop?: string;
  amount?: number;
  onTime?: boolean;
}

/** Wallet interface crossing into street play; no street or narrative import. */
interface RoomDogEncounterHost {
  available(): boolean;
  settle(outcome: "escaped" | "bitten", amount: number): number | null;
}

/** Coffee-cart wallet port, independent of the street implementation. */
interface RoomCartHost {
  payment(): "unpaid" | "cash-owed" | "settled" | null;
  pay(method: "cash" | "transfer"): boolean;
}

/**
 * What the layer provides while it is mounted. Every member is optional; a missing member uses the
 * same default as "not attached".
 */
export interface RoomStoryHandlers extends Partial<RoomStoryPort> {
  /** True while a chapter overlay (call, phone, laptop, journal, decision, debrief, pause) is open. */
  overlayOpen?(): boolean;
  /** A Bus 06 route event from the street: boarded, fare paid, departed, arrived, transfer done. */
  onTransit?(event: TransitEvent): void;
  transitSeconds?(): number;
  transitBalance?(): number;
  transitDebit?(amount: number): boolean;
  transitPlayable?(): boolean;
  transitCanStart?(): boolean;
  transitIsMissionTrip?(): boolean;
  transitGameRate?(): number;
  transitStarted?(): void;
  transitCancelled?(): void;
  transitAdvanceRide?(seconds: number): boolean;
  transitInProgress?(): boolean;
  superCubAvailable?(): boolean;
  superCubDepart?(): void;
  superCubArrive?(): boolean;
  superCubPending?(): boolean;
  superCubCanChoose?(choice: "walk" | "pay-extra"): boolean;
  superCubChoose?(choice: "walk" | "pay-extra"): boolean;
  superCubCancel?(): void;
  dogEncounter?: RoomDogEncounterHost;
  streetCart?: RoomCartHost;
  cartPhoneStopsWalking?(): boolean;
  /** A street NPC reply selected by the player; may return the updated story flags synchronously. */
  onStoryReply?(npcId: string, replyId: string): StoryContextPatch | void;
  /** A street NPC conversation opened; may return the updated story flags synchronously. */
  onStoryStart?(npcId: string): StoryContextPatch | void;
}

export class RoomStoryBridge implements RoomStoryPort {
  /**
   * Presentation commands of the running engine, set from `onReady(engine)` and cleared with
   * `null` when the engine is destroyed. Independent from `attach` and `detach`.
   */
  commands: RoomStoryCommands | null = null;
  /** The room host flushes this before switching screens and disposing the live world. */
  saveCheckpoint?: () => boolean;

  private handlers: RoomStoryHandlers | null = null;

  readonly transitHost = {
    chapterSeconds: () => this.handlers?.transitSeconds?.(),
    ridePlayable: () => this.handlers?.transitPlayable?.() ?? false,
    isMissionTrip: () => this.handlers?.transitIsMissionTrip?.() ?? true,
    canStartRide: () => this.handlers?.transitCanStart?.() ?? false,
    gameSecondsPerRealSecond: () => this.handlers?.transitGameRate?.() ?? 1,
    startRide: () => this.handlers?.transitStarted?.(),
    cancelRide: () => this.handlers?.transitCancelled?.(),
    advanceRide: (seconds: number) => this.handlers?.transitAdvanceRide?.(seconds) ?? false,
    wallet: {
      read: () => this.handlers?.transitBalance?.() ?? 0,
      debit: (amount: number) => this.handlers?.transitDebit?.(amount) ?? false,
    },
  };

  readonly superCubHost = {
    canStart: () => this.handlers?.superCubAvailable?.() ?? false,
    depart: () => this.handlers?.superCubDepart?.(),
    arrive: () => this.handlers?.superCubArrive?.() ?? false,
    pending: () => this.handlers?.superCubPending?.() ?? false,
    canChoose: (choice: "walk" | "pay-extra") => this.handlers?.superCubCanChoose?.(choice) ?? false,
    choose: (choice: "walk" | "pay-extra") => this.handlers?.superCubChoose?.(choice) ?? false,
    cancel: () => this.handlers?.superCubCancel?.(),
  };

  readonly dogEncounterHost: RoomDogEncounterHost = {
    available: () => this.handlers?.dogEncounter?.available() ?? false,
    settle: (outcome, amount) => this.handlers?.dogEncounter?.settle(outcome, amount) ?? null,
  };

  /** Connects the layer. A second call replaces the first handlers. */
  attach(handlers: RoomStoryHandlers): void {
    this.handlers = handlers;
  }

  /** Disconnects the layer. Safe to call when nothing is attached. */
  detach(): void {
    this.handlers = null;
  }

  get attached(): boolean {
    return this.handlers !== null;
  }

  onProp(id: RoomPropId, phase: "interact" | "inspect-ready" | "inspect-end"): void {
    this.handlers?.onProp?.(id, phase);
  }

  onInspectKey(id: RoomPropId, key: string): boolean {
    return this.handlers?.onInspectKey?.(id, key) ?? false;
  }

  onFridgeOpen(open: boolean): void {
    this.handlers?.onFridgeOpen?.(open);
  }

  label(id: string): string | null {
    return this.handlers?.label?.(id) ?? null;
  }

  inspectLines(id: string): string[] | null {
    return this.handlers?.inspectLines?.(id) ?? null;
  }

  actions(id: string): Array<{ key: string; label: string }> | null {
    return this.handlers?.actions?.(id) ?? null;
  }

  canLeaveInspect(id: string): boolean {
    return this.handlers?.canLeaveInspect?.(id) ?? true;
  }

  doorLocked(): boolean {
    return this.handlers?.doorLocked?.() ?? false;
  }

  readonly streetCart: RoomCartHost = {
    payment: () => this.handlers?.streetCart?.payment() ?? null,
    pay: (method) => this.handlers?.streetCart?.pay(method) ?? false,
  };

  cartPhoneStopsWalking(): boolean {
    return this.handlers?.cartPhoneStopsWalking?.() ?? false;
  }

  /** True while a chapter overlay is open. Hosts use it to skip their own Escape handling. */
  overlayOpen(): boolean {
    return this.handlers?.overlayOpen?.() ?? false;
  }

  /**
   * Passes a Bus 06 event from the street to the layer. The street calls this while the player is
   * out of the room; nothing happens before the layer attaches.
   */
  transit(event: TransitEvent): void {
    this.handlers?.onTransit?.(event);
  }

  transitInProgress(): boolean {
    return this.handlers?.transitInProgress?.() ?? false;
  }

  /** Passes a street NPC reply to the layer and returns its context patch. */
  storyReply(npcId: string, replyId: string): StoryContextPatch | undefined {
    return this.handlers?.onStoryReply?.(npcId, replyId) ?? undefined;
  }

  /** Passes the start of a street NPC conversation to the layer and returns its context patch. */
  storyStart(npcId: string): StoryContextPatch | undefined {
    return this.handlers?.onStoryStart?.(npcId) ?? undefined;
  }
}
