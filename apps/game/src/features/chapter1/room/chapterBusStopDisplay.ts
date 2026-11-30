// Chapter 1 street prop only. The route adapter supplies the ETA from its own clock and bus phase;
// the display never starts a countdown, drives the bus, or treats a missed slot as an arrival.
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { i18n } from "../../../i18n";
import { ROUTE } from "../../testbus/openworld/simulation/transit";
import { CHAPTER_BUS_DISPLAY_TEXT } from "./chapterBusStopDisplay.locale";

export type BusStopArrival =
  | { kind: "countdown"; seconds: number }
  | { kind: "due" }
  | { kind: "arrived" }
  | { kind: "unavailable" };

export interface ChapterBusArrivalSnapshot {
  lyThaiTo: BusStopArrival;
  choLon: BusStopArrival;
}

type Stop = keyof ChapterBusArrivalSnapshot;
type Language = keyof typeof CHAPTER_BUS_DISPLAY_TEXT;

export const CHAPTER_BUS_STOP_DISPLAYS = {
  lyThaiTo: { name: "chapter1-bus06-display-ly-thai-to", x: 3.78, y: 2.24, z: ROUTE.originZ + 1.12 },
  choLon: { name: "chapter1-bus06-display-cho-lon", x: 3.78, y: 2.24, z: ROUTE.destinationZ + 1.12 },
} as const;

export const CHAPTER_BUS_STOP_DISPLAY_YAW = -Math.PI / 2;
const BOARD_WIDTH = 1.61;
const BOARD_HEIGHT = .51;
const CANVAS_WIDTH = 768;
const CANVAS_HEIGHT = 244;

interface ArrivalFace {
  kind: BusStopArrival["kind"];
  text: string;
}

export function formatBusStopArrival(arrival: BusStopArrival, language: Language): ArrivalFace {
  const text = CHAPTER_BUS_DISPLAY_TEXT[language];
  if (arrival.kind !== "countdown") return { kind: arrival.kind, text: text[arrival.kind] };
  if (!Number.isFinite(arrival.seconds)) return { kind: "unavailable", text: text.unavailable };
  // Round up so the display does not promise the bus before the scheduled/observed arrival.
  const seconds = Math.ceil(arrival.seconds);
  if (seconds <= 0) return { kind: "due", text: text.due };
  const minutes = Math.floor(seconds / 60);
  return {
    kind: "countdown",
    text: `${String(minutes).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`,
  };
}

function paintFace(ctx: CanvasRenderingContext2D, stop: Stop, language: Language, face: ArrivalFace): void {
  const text = CHAPTER_BUS_DISPLAY_TEXT[language];
  ctx.fillStyle = "#071113";
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  // Front gasket, service strip, and a central warm amber LED readout, as on the shelter's equipment.
  ctx.fillStyle = "#224a3a";
  ctx.fillRect(0, 0, CANVAS_WIDTH, 59);
  ctx.fillStyle = "#17362e";
  ctx.fillRect(0, 0, 195, 59);
  ctx.fillStyle = "#7ea693";
  ctx.fillRect(195, 12, 2, 34);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = "#f6f9ed";
  ctx.font = "700 31px Arial, sans-serif";
  ctx.fillText(text.route, 26, 31);
  ctx.fillText(text[stop], 220, 31);
  ctx.fillStyle = "#161e1c";
  ctx.fillRect(16, 75, CANVAS_WIDTH - 32, 152);
  ctx.strokeStyle = "#324540";
  ctx.lineWidth = 2;
  ctx.strokeRect(17, 76, CANVAS_WIDTH - 34, 150);
  ctx.textAlign = "center";
  ctx.fillStyle = "#bdcbb9";
  ctx.font = "700 22px Arial, sans-serif";
  ctx.fillText(text.heading, CANVAS_WIDTH / 2, 101);
  ctx.fillStyle = face.kind === "unavailable" ? "#9daba4" : face.kind === "arrived" ? "#b2f298" : "#ffbf58";
  ctx.font = face.kind === "countdown" ? "800 99px monospace" : "800 49px Arial, sans-serif";
  ctx.fillText(face.text, CANVAS_WIDTH / 2, 167);
}

function mountDisplay(parent: T.Object3D, stop: Stop) {
  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 2;

  const mount = CHAPTER_BUS_STOP_DISPLAYS[stop];
  const group = new T.Group();
  group.name = mount.name;
  group.position.set(mount.x, mount.y, mount.z);
  group.rotation.y = CHAPTER_BUS_STOP_DISPLAY_YAW;
  parent.add(group);

  const housing = new T.MeshStandardMaterial({ color: 0x202c2e, roughness: .55, metalness: .45 });
  const hardware = new T.MeshStandardMaterial({ color: 0x4c5d5c, roughness: .49, metalness: .56 });
  // An illuminated surface stays legible at night without introducing another dynamic light.
  const led = new T.MeshBasicMaterial({ map: texture, toneMapped: false });
  const body = new T.Mesh(new RoundedBoxGeometry(BOARD_WIDTH + .064, BOARD_HEIGHT + .065, .13, 2, .024), housing);
  body.name = "steel-housing";
  group.add(body);
  const plate = new T.Mesh(new T.PlaneGeometry(BOARD_WIDTH, BOARD_HEIGHT), led);
  plate.name = "eta-face";
  plate.position.z = .067;
  group.add(plate);

  // Two rods hang the display below the curved shelter roof, never in the player's walking area.
  const bracketGeo = new T.BoxGeometry(.044, .362, .053);
  const padGeo = new T.BoxGeometry(.12, .036, .13);
  for (const x of [-.57, .57]) {
    const bracket = new T.Mesh(bracketGeo, hardware);
    bracket.name = "roof-bracket";
    bracket.position.set(x, .457, -.016);
    group.add(bracket);
    const pad = new T.Mesh(padGeo, hardware);
    pad.position.set(x, .649, -.016);
    group.add(pad);
  }

  let last = "";
  return {
    update(arrival: BusStopArrival, language: Language) {
      const face = formatBusStopArrival(arrival, language);
      const key = `${language}:${face.kind}:${face.text}`;
      if (key === last) return;
      last = key;
      // Canvas upload happens only when the rendered number, phase or language changes.
      paintFace(ctx, stop, language, face);
      texture.needsUpdate = true;
      group.userData.arrivalState = face.kind;
      group.userData.arrivalText = face.text;
    },
    dispose() {
      group.removeFromParent();
      body.geometry.dispose();
      plate.geometry.dispose();
      bracketGeo.dispose();
      padGeo.dispose();
      housing.dispose();
      hardware.dispose();
      led.dispose();
      texture.dispose();
    },
  };
}

function currentLanguage(): Language {
  return (i18n.resolvedLanguage ?? i18n.language) === "vi" ? "vi" : "en";
}

export function mountChapterBusStopDisplays(
  parent: T.Object3D,
  read: () => ChapterBusArrivalSnapshot,
  language: () => Language = currentLanguage,
) {
  if (typeof document === "undefined") return null;
  const lyThaiTo = mountDisplay(parent, "lyThaiTo");
  const choLon = mountDisplay(parent, "choLon");
  if (!lyThaiTo && !choLon) return null;
  const update = () => {
    const snapshot = read();
    const locale = language();
    lyThaiTo?.update(snapshot.lyThaiTo, locale);
    choLon?.update(snapshot.choLon, locale);
  };
  update();
  return {
    update,
    dispose() {
      lyThaiTo?.dispose();
      choLon?.dispose();
    },
  };
}
