/** The renderer's existing lower-cost route, selected by settings or strong device hints. */
export type SaigonQualityPreference = "low" | "medium" | "high";
export type SaigonRenderBudget = "compatibility" | "standard";
interface DeviceHints { memoryGiB?: number; logicalCores?: number }
const MAX_COMPAT_PIXELS = 1280 * 720;

export function parseSaigonQuality(value: unknown): SaigonQualityPreference | undefined {
  return value==="low" || value==="medium" || value==="high" ? value : undefined;
}

export function resolveSaigonRenderBudget(quality:SaigonQualityPreference|undefined,software:boolean,hints:DeviceHints={}):SaigonRenderBudget {
  // Software is never forced into the hardware HDR path. Privacy-restricted
  // browsers may omit capabilities; missing data is not treated as weak hardware.
  if(software || quality==="low")return "compatibility";
  if(quality==="medium" || quality==="high")return "standard";
  const {memoryGiB,logicalCores}=hints;
  return memoryGiB!==undefined && memoryGiB>0 && memoryGiB<=4 &&
    logicalCores!==undefined && logicalCores>0 && logicalCores<=4 ? "compatibility" : "standard";
}

export function saigonDpr(budget:SaigonRenderBudget,width:number,height:number,deviceDpr:number):number {
  const dpr=Number.isFinite(deviceDpr) && deviceDpr>0 ? deviceDpr : 1;
  if(budget==="standard")return Math.min(dpr,1.15);
  const area=Math.max(1,width)*Math.max(1,height);
  return Math.min(dpr,1,Math.sqrt(MAX_COMPAT_PIXELS/area));
}

/** Explicit user selections (including medium) override the automatic device hint. */
export function readSaigonPreference(params?:URLSearchParams):SaigonQualityPreference|undefined {
  const requested=parseSaigonQuality(params?.get("quality"));
  if(requested)return requested;
  if(params?.get("hq")==="1")return "high";
  try {
    return parseSaigonQuality(JSON.parse(localStorage.getItem("scammaze_settings_v1")??"null")?.graphicsQuality);
  } catch { return undefined; }
}
