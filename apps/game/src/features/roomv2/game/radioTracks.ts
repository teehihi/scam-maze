const audio = `${import.meta.env.BASE_URL}assets/audio/soundtrack/`;

export const DOG_CHASE_CUE = `${audio}running-from-sth.mp3`;

interface ProductionCredits {
  recording?: string;
  mixMaster?: string;
}

function radioTrack<Id extends string>(
  id: Id, title: string, file: string, author: string, performer: string | null = null,
  production: ProductionCredits = {},
) {
  return { id, title, src: `${audio}${file}.mp3`, cover: `${audio}${file}.webp`, author, performer, ...production };
}

/** Credits are authored names, shared by both localizations. */
export const RADIO_STATIONS = [
  radioTrack("trickOrTrust", "Trick or Trust", "trick-or-trust", "Men Le"),
  radioTrack("welcomeToScammaze", "Welcome to the SCAMMAZE", "welcome-to-the-scammaze", "Men Le"),
  radioTrack("blueHours", "Blue Hours", "blue-hours", "Men Le"),
  radioTrack("nuocHoa", "Nước Hoa", "nuoc-hoa", "Nart, Diizy, Lay", "Nart, Diizy, Lay, Kiper T"),
  radioTrack("baTriNghe", "Ba Tri Nghệ", "ba-tri-nghe", "Low, Nart", "Low, Nart", {
    recording: "IPAN studio",
    mixMaster: "Nart",
  }),
] as const;

export type RadioTrack = typeof RADIO_STATIONS[number];
export type RadioStation = RadioTrack["id"] | "off";
export const DEFAULT_RADIO_STATION: RadioTrack["id"] = "trickOrTrust";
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
