// Chapter 1 adapts the reference bus to its story clock. Keep the actual controller instance:
// the model, doors, traffic planner and passenger camera all share it.
import { ROUTE, type BusRouteController } from "../../testbus/openworld/simulation/transit";
import type { BusStopArrival, ChapterBusArrivalSnapshot } from "./chapterBusStopDisplay";

export interface ChapterBusRideHost {
  chapterSeconds(): number | undefined;
  ridePlayable(): boolean;
  canStartRide(): boolean;
  isMissionTrip?(): boolean;
  gameSecondsPerRealSecond(): number;
  startRide(): void;
  cancelRide(): void;
  advanceRide(seconds: number): boolean;
}

export interface ChapterBusRoad {
  /** Recompute the planner cap from the latest native pose before an additional substep. */
  replan(): { speed: number; lat: number };
  passengerSeated(): boolean;
}

const JOURNEY_SECONDS = ROUTE.rideMinutes * 60;
const FORWARD_RATE = 3;
const MAX_SUBSTEP = 1 / 30;

export function installChapterBusRide(route: BusRouteController, host: ChapterBusRideHost, road: ChapterBusRoad) {
  const destination = route.circuit.stopD("LTT_M2_NB");
  if (destination === undefined) return null;

  const update = route.update.bind(route);
  const depart = route.depart.bind(route);
  const pay = route.pay.bind(route);
  let departure: number | undefined;
  const attachedAt = host.chapterSeconds();
  let firstArrivalAt = attachedAt === undefined ? undefined : attachedAt + ROUTE.waitMinutes * 60;
  let fastForwarding = false;

  const initializeFirstArrival = (now?: number) => {
    if (firstArrivalAt === undefined && now !== undefined) firstArrivalAt = now + ROUTE.waitMinutes * 60;
    return firstArrivalAt;
  };

  route.pay = (onboard) => host.ridePlayable() && host.canStartRide() && pay(onboard);
  route.depart = (onboard, obstruction) => {
    const now = host.chapterSeconds();
    if (now === undefined || !host.ridePlayable() || !host.canStartRide() || !depart(onboard, obstruction)) return false;
    departure = now;
    fastForwarding = false;
    host.startRide();
    return true;
  };

  route.update = (dt, occupied, approachBlocked, safetySpeed, options) => {
    const now = host.chapterSeconds();
    const arrival = initializeFirstArrival(now);
    const gameRate = host.gameSecondsPerRealSecond();
    // Only the first bus needs a kick to establish the native timetable. It is not triggered by
    // the player standing near the stop, pressing E, or talking to the private driver.
    if (dt > 0 && now !== undefined && arrival !== undefined && route.phase === "waiting" &&
        !route.scheduleActive && now >= arrival - ROUTE.scheduledApproachSeconds * gameRate) {
      route.callBus(ROUTE.scheduledApproachSeconds);
    }
    if (departure === undefined || !route.rideActive || (route.phase !== "departing" && route.phase !== "driving")) {
      update(dt, occupied, approachBlocked, safetySpeed, options);
      return;
    }
    if (dt <= 0 || !host.ridePlayable()) return;
    if (route.phase === "departing") {
      // Close the real doors at their normal cadence even when the player requested fast-forward.
      update(dt, occupied, approachBlocked, safetySpeed, options);
      if (occupied.front || occupied.rear) {
        departure = undefined;
        fastForwarding = false;
        host.cancelRide();
      }
      return;
    }

    if (!road.passengerSeated()) fastForwarding = false;
    const motionDt = fastForwarding ? Math.min(dt, .1) * FORWARD_RATE : dt;
    const steps = fastForwarding ? Math.ceil(motionDt / MAX_SUBSTEP) : 1;
    const substep = motionDt / steps;
    for (let i = 0; i < steps; ++i) {
      const plan = i > 0 ? road.replan() : null;
      update(substep, occupied, approachBlocked, plan?.speed ?? safetySpeed, plan ? { ...options, lat: plan.lat } : options);
      if (route.progress >= 1) {
        // Actual curb arrival, not F or getting off, settles only the unplayed portion. Active
        // time already consumed on the bus (including waiting at red) is never charged again.
        const played = (host.chapterSeconds() ?? departure) - departure;
        const remainder = Math.max(0, JOURNEY_SECONDS - Math.max(0, played));
        if (remainder > 0 && (host.isMissionTrip?.() ?? true)) host.advanceRide(remainder);
        departure = undefined;
        fastForwarding = false;
        break;
      }
    }
  };

  const canFastForward = () =>
    departure !== undefined && !fastForwarding && route.rideActive && road.passengerSeated() &&
    (route.phase === "departing" || route.phase === "driving") && host.ridePlayable();

  return {
    canFastForward,
    fastForward() {
      if (!canFastForward()) return false;
      fastForwarding = true;
      return true;
    },
    getStopArrivals(): ChapterBusArrivalSnapshot {
      const countdown = (seconds: number): BusStopArrival => seconds > 0 ? { kind: "countdown", seconds } : { kind: "due" };
      const now = host.chapterSeconds();
      const first = initializeFirstArrival(now);
      const gameRate = host.gameSecondsPerRealSecond();
      const lyThaiTo: BusStopArrival = route.phase === "boarding" ? { kind: "arrived" }
        : route.phase === "approaching" ? { kind: "due" }
        : route.scheduleActive ? countdown(route.nextArrivalIn / ROUTE.timetableRate)
        : now !== undefined && first !== undefined && gameRate > 0 ? countdown((first - now) / gameRate)
        : { kind: "unavailable" };
      const remaining = Math.max(0, destination - route.d);
      const choLon: BusStopArrival = route.phase === "arrived" || route.phase === "complete" ? { kind: "arrived" }
        : route.rideActive && remaining < 4 ? { kind: "due" }
        : route.rideActive && route.phase === "driving" && route.speed > .45
          ? countdown(remaining / route.speed / (fastForwarding ? FORWARD_RATE : 1))
          : { kind: "unavailable" };
      return { lyThaiTo, choLon };
    },
  };
}
