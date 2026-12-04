export type ImageState = { stage: "optimized" | "source" | "fallback"; recoveryUsed: boolean };
export function initialImageState(optimize: boolean): ImageState {
  return { stage: optimize ? "optimized" : "source", recoveryUsed: false };
}
export function transitionImageState(state: ImageState, event: "error" | "recover"): ImageState {
  if (event === "recover") {
    return state.stage === "fallback" && !state.recoveryUsed
      ? { stage: "source", recoveryUsed: true } : state;
  }
  if (state.stage === "optimized") return { ...state, stage: "source" };
  if (state.stage === "source") return { ...state, stage: "fallback" };
  return state;
}
export function canOptimizePortfolioImage(src: string, storageUrl?: string): boolean {
  if (src.startsWith("/") && !src.startsWith("//")) return true;
  if (!storageUrl) return false;
  try {
    const url = new URL(src);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password &&
      url.origin === new URL(storageUrl).origin && url.pathname.startsWith("/storage/v1/object/public/");
  } catch { return false; }
}

export function scheduleImageRecovery(recover: () => void): () => void {
  let completed = false;
  const retryWhenOnline = () => {
    // Le délai écoulé hors ligne ne consomme pas l'unique récupération.
    if (completed || window.navigator.onLine === false) return;
    completed = true;
    window.clearTimeout(timer);
    window.removeEventListener("online", retryWhenOnline);
    recover();
  };
  const timer = window.setTimeout(retryWhenOnline, 15_000);
  window.addEventListener("online", retryWhenOnline);
  return () => {
    completed = true;
    window.clearTimeout(timer);
    window.removeEventListener("online", retryWhenOnline);
  };
}
