import { afterEach, describe, expect, it, vi } from "vitest";
import { canOptimizePortfolioImage, initialImageState, scheduleImageRecovery, transitionImageState } from "@/lib/imageRecovery";

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

function browser(online: boolean) {
  const events = new EventTarget();
  const target = {
    navigator: { onLine: online },
    setTimeout: (callback: () => void, delay: number) => setTimeout(callback, delay),
    clearTimeout: (timer: ReturnType<typeof setTimeout>) => clearTimeout(timer),
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    dispatchEvent: events.dispatchEvent.bind(events),
  };
  vi.stubGlobal("window", target);
  return target;
}

describe("image recovery after an upstream outage", () => {
  it("keeps the single retry available when offline longer than the recovery timer", () => {
    vi.useFakeTimers();
    const target = browser(false);
    let recoveries = 0;
    const cleanup = scheduleImageRecovery(() => recoveries++);
    vi.advanceTimersByTime(60_000);
    expect(recoveries).toBe(0);
    target.navigator.onLine = true;
    target.dispatchEvent(new Event("online"));
    target.dispatchEvent(new Event("online"));
    expect(recoveries).toBe(1);
    cleanup();
  });
  it("cancels both the timer and online listener when the image unmounts", () => {
    vi.useFakeTimers();
    const target = browser(true);
    let recoveries = 0;
    scheduleImageRecovery(() => recoveries++)();
    vi.advanceTimersByTime(60_000);
    target.dispatchEvent(new Event("online"));
    expect(recoveries).toBe(0);
  });
  it("tries the public original before showing a replacement when optimization fails", () => {
    const original = "https://storage.test/storage/v1/object/public/projects/photo.webp";
    expect(canOptimizePortfolioImage(original, "https://storage.test")).toBe(true);
    const state = transitionImageState(initialImageState(true), "error");
    expect(state.stage).toBe("source");
  });
  it("recovers once after both the optimizer and source failed, then stops retrying", () => {
    let state = initialImageState(true);
    state = transitionImageState(transitionImageState(state, "error"), "error");
    expect(state.stage).toBe("fallback");
    state = transitionImageState(state, "recover");
    expect(state.stage).toBe("source");
    state = transitionImageState(state, "error");
    for (let index = 0; index < 100; index++) state = transitionImageState(state, "recover");
    expect(state.stage).toBe("fallback");
  });
  it("does not loop on a missing replacement file", () => {
    const fallback = transitionImageState(initialImageState(false), "error");
    expect(fallback.stage).toBe("fallback");
    expect(transitionImageState(fallback, "error")).toBe(fallback);
  });
  it("never sends external or temporary URLs through the optimizer", () => {
    for (const source of ["//outside.test/a.png", "blob:temporary", "https://outside.test/a.png", "https://storage.test/storage/v1/object/sign/cv/a.pdf?token=private"]) {
      expect(canOptimizePortfolioImage(source, "https://storage.test")).toBe(false);
    }
    expect(canOptimizePortfolioImage("/assets/photo.png")).toBe(true);
    expect(initialImageState(false).stage).toBe("source");
  });
});
