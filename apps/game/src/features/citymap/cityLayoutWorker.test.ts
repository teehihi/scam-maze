import { describe, expect, it, vi } from "vitest";
import { requestCityLayout } from "./cityLayoutWorker";

function fakeWorker() {
  return { onmessage: null, onerror: null, onmessageerror: null, terminate: vi.fn(), postMessage: vi.fn() } as const;
}

describe("city layout worker lifetime", () => {
  it("does not start a worker for an already abandoned navigation", async () => {
    const controller = new AbortController();
    const createWorker = vi.fn(fakeWorker);
    controller.abort();
    await expect(requestCityLayout([], { signal: controller.signal, createWorker })).rejects.toHaveProperty("name", "AbortError");
    expect(createWorker).not.toHaveBeenCalled();
  });

  it("terminates immediately on cancellation without waiting for a reply", async () => {
    const controller = new AbortController();
    const worker = fakeWorker();
    const promise = requestCityLayout([], { signal: controller.signal, createWorker: () => worker });
    controller.abort();
    await expect(promise).rejects.toHaveProperty("name", "AbortError");
    expect(worker.postMessage).toHaveBeenCalledOnce();
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(worker.onmessage).toBeNull();
  });

  it("times out and releases a stuck worker", async () => {
    vi.useFakeTimers();
    try {
      const worker = fakeWorker();
      const pending = requestCityLayout([], { timeoutMs: 50, createWorker: () => worker });
      const verify = expect(pending).rejects.toThrow("timed out");
      await vi.advanceTimersByTimeAsync(50);
      await verify;
      expect(worker.terminate).toHaveBeenCalledOnce();
    } finally { vi.useRealTimers(); }
  });

  it("releases a worker even when browser postMessage throws", async () => {
    const worker = fakeWorker();
    worker.postMessage.mockImplementation(() => { throw new Error("clone blocked"); });
    await expect(requestCityLayout([], { createWorker: () => worker })).rejects.toThrow("clone blocked");
    expect(worker.terminate).toHaveBeenCalledOnce();
  });
});
