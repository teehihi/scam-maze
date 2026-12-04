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

export interface SaigonStreetEffects {
  readonly tier: SaigonQualityPreference;
  readonly shadowMapPixels: number;
  readonly reflectionWidth: number;
  readonly reflectionHeight: number;
  readonly reflectionFrameStride: number;
}
const STREET_EFFECTS: Record<SaigonQualityPreference, SaigonStreetEffects> = {
  low: {tier:"low",shadowMapPixels:512,reflectionWidth:192,reflectionHeight:96,reflectionFrameStride:6},
  medium: {tier:"medium",shadowMapPixels:512,reflectionWidth:256,reflectionHeight:128,reflectionFrameStride:4},
  high: {tier:"high",shadowMapPixels:1024,reflectionWidth:384,reflectionHeight:192,reflectionFrameStride:3},
};
export function resolveSaigonStreetEffects(quality: SaigonQualityPreference|undefined, budget: SaigonRenderBudget) {
  // Hardware Medium retains dynamic outdoor shadows and wet reflections at a
  // lower cost; hardware High preserves the previous top-tier quality.
  return STREET_EFFECTS[budget==="compatibility" ? "low" : quality==="high" ? "high" : "medium"];
}

/** Effective lightness of the real Chapter 1 renderer, including its exterior compositor. */
export function chapterGraphicsDpr(tier:SaigonQualityPreference,width:number,height:number,deviceDpr:number):number {
  const native=Number.isFinite(deviceDpr) && deviceDpr>0 ? deviceDpr : 1;
  if(tier==="high")return Math.min(native,1.5);
  if(tier==="medium")return Math.min(native,1.05);
  // Low must render fewer pixels even on common 1× laptop panels.
  return Math.min(native*.72,.8,Math.sqrt(MAX_COMPAT_PIXELS/Math.max(1,width*height)));
}

export function isSaigonSoftwareContext(gl: Pick<WebGLRenderingContext,"getExtension"|"getParameter">):boolean {
  try {
    const debug = gl.getExtension("WEBGL_debug_renderer_info");
    return Boolean(debug && /swiftshader|llvmpipe|software|mesa offscreen/i.test(String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL))));
  } catch { return false; }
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
