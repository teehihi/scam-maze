import { AssetLoadError } from "./loadingErrors";
import type { ChapterAssetKind } from "../chapters/chapterRegistry";
import { assetVerificationPrefixBytes } from "./assetVerification";

export type FetchLike = (url: string, init: { signal: AbortSignal }) => Promise<Response>;

export interface ByteProgress {
  loadedBytes: number;
  /** Null when the server does not report a usable size. */
  totalBytes: number | null;
}

/**
 * Reads the size the response body will have once decoded, or null if it cannot be known.
 * Content-Length describes the encoded size, so it is ignored for compressed responses.
 */
function readDecodedLength(response: Response): number | null {
  const encoding = response.headers.get("content-encoding");
  if (encoding && encoding.toLowerCase() !== "identity") return null;
  const header = response.headers.get("content-length");
  if (header === null) return null;
  const length = Number(header);
  return Number.isFinite(length) && length >= 0 ? length : null;
}

export function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name: unknown }).name === "AbortError"
  );
}

/**
 * Drains a manifest asset through the normal HTTP cache, keeping only the bytes that
 * format validation actually reads. Geometry/image payloads are decoded by the real loaders.
 */
export async function fetchAssetProbe(
  url: string,
  kind: ChapterAssetKind,
  options: {
    fetchImpl: FetchLike;
    signal: AbortSignal;
    onProgress: (progress: ByteProgress) => void;
  },
): Promise<{ prefix: ArrayBuffer; byteLength: number }> {
  const { fetchImpl, signal, onProgress } = options;

  let response: Response;
  try {
    response = await fetchImpl(url, { signal });
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw new AssetLoadError("network", `Request failed for ${url}.`);
  }

  signal.throwIfAborted();
  if (response.status === 404 || response.status === 410) {
    void response.body?.cancel().catch(() => undefined);
    throw new AssetLoadError("asset-missing", `${url} returned HTTP ${response.status}.`);
  }
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined);
    throw new AssetLoadError("network", `${url} returned HTTP ${response.status}.`);
  }

  const totalBytes = readDecodedLength(response);
  onProgress({ loadedBytes: 0, totalBytes });

  try {
    if (!response.body) {
      const buffer = await response.arrayBuffer();
      signal.throwIfAborted();
      onProgress({ loadedBytes: buffer.byteLength, totalBytes: buffer.byteLength });
      return { prefix: buffer, byteLength: buffer.byteLength };
    }

    const reader = response.body.getReader();
    const cancelReader = () => { void reader.cancel(signal.reason).catch(() => undefined); };
    signal.addEventListener("abort",cancelReader,{once:true});
    try {
      let prefix = new Uint8Array(assetVerificationPrefixBytes(kind));
      let filled = 0, loadedBytes = 0;
      let prefixSized = kind === "image";
      for (;;) {
        signal.throwIfAborted();
        const { done, value } = await reader.read();
        signal.throwIfAborted();
        if (done) break;
        let offset = 0;
        while (filled < prefix.byteLength && offset < value.byteLength) {
          const take = Math.min(prefix.byteLength - filled, value.byteLength - offset);
          prefix.set(value.subarray(offset,offset+take),filled);
          filled += take;
          offset += take;
          if (!prefixSized && filled === prefix.byteLength) {
            prefixSized = true;
            const wanted = assetVerificationPrefixBytes(kind,prefix.buffer);
            if (wanted > filled) {
              const larger = new Uint8Array(wanted);
              larger.set(prefix);
              prefix = larger;
            }
          }
        }
        loadedBytes += value.byteLength;
        onProgress({ loadedBytes, totalBytes });
      }
      onProgress({ loadedBytes, totalBytes: loadedBytes });
      return { prefix: filled === prefix.byteLength ? prefix.buffer : prefix.slice(0,filled).buffer, byteLength:loadedBytes };
    } finally {
      signal.removeEventListener("abort",cancelReader);
      reader.releaseLock();
    }
  } catch (error) {
    if (isAbortError(error) || signal.aborted) throw error;
    throw new AssetLoadError("network", `Download of ${url} was interrupted.`);
  }
}
