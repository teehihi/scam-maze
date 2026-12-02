/** The door stays locked while the chapter runs; `?opendoor` (testing) opens it from the start. */
export function doorForcedOpen(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return new URLSearchParams(window.location.search).has("opendoor");
  } catch {
    return false;
  }
}
