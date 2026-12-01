import type englishRadio from "../../../i18n/locales/en/chapter1/radio";

const audio = `${import.meta.env.BASE_URL}assets/audio/`;

/** Temporary recordings and covers can be replaced independently when the final playlist arrives.
 * Store named credits verbatim and localize only the generic or demo labels. */
type RadioLocaleKey = "radio.synthPerformance" | `radio.tracks.${keyof typeof englishRadio.radio.tracks}`;
export type RadioLabel = string | { readonly key: RadioLocaleKey };
export const RADIO_STATIONS = [
  {
    id: "afterRain",
    title: { key: "radio.tracks.afterRain" },
    src: `${audio}menu_music.mp3`,
    cover: new URL("./radio/covers/after-rain.svg", import.meta.url).href,
    author: null,
    performer: null,
    temporary: false,
  },
  {
    id: "nightDrive",
    title: { key: "radio.tracks.nightDrive" },
    src: new URL("./radio/night-drive.mp3", import.meta.url).href,
    cover: new URL("./radio/covers/night-drive.svg", import.meta.url).href,
    author: "SCAMMAZE",
    performer: { key: "radio.synthPerformance" },
    temporary: true,
  },
  {
    id: "riverside",
    title: { key: "radio.tracks.riverside" },
    src: new URL("./radio/riverside.mp3", import.meta.url).href,
    cover: new URL("./radio/covers/riverside.svg", import.meta.url).href,
    author: "SCAMMAZE",
    performer: { key: "radio.synthPerformance" },
    temporary: true,
  },
] as const;

export type RadioTrack = typeof RADIO_STATIONS[number];
export type RadioStation = RadioTrack["id"] | "off";
export const DEFAULT_RADIO_STATION: RadioTrack["id"] = "afterRain";
const STORAGE_KEY = "scammaze-radio-station";

export function radioStationFromStorage(): RadioStation {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    if (value === "off") return value;
    return RADIO_STATIONS.find(({ id }) => id === value)?.id ?? DEFAULT_RADIO_STATION;
  } catch {
    return DEFAULT_RADIO_STATION;
  }
}

export function rememberRadioStation(station: RadioStation) {
  try { window.localStorage.setItem(STORAGE_KEY, station); } catch { /* storage is optional */ }
}

export function nextRadioStation(station: RadioStation, direction: -1 | 1): RadioTrack["id"] {
  const current = RADIO_STATIONS.findIndex(({ id }) => id === station);
  if (current < 0) return RADIO_STATIONS[direction < 0 ? RADIO_STATIONS.length - 1 : 0].id;
  return RADIO_STATIONS[(current + direction + RADIO_STATIONS.length) % RADIO_STATIONS.length].id;
}
