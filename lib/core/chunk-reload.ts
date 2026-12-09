// After a deploy, a tab still running the old version asks for code files that the new deployment no
// longer has (404 → ChunkLoadError) and the page crashes. Reloading picks up the new version. We reload
// at most once a minute per tab, so a real outage can't put the page in a reload loop.

const KEY = "ai-tracker.chunk-reload-at";
const MIN_GAP_MS = 60_000;

/** A failed load of the app's own code, as webpack, Next and browsers word it. */
export function isChunkLoadError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const { name, message } = err as { name?: unknown; message?: unknown };
  const text = `${typeof name === "string" ? name : ""} ${typeof message === "string" ? message : ""}`;
  return /ChunkLoadError|Loading (CSS )?chunk [\w-]+ failed|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed/i.test(
    text,
  );
}

/** Reload once to get the new version. Returns false (and does nothing) if we already did so in the last minute. */
export function reloadForNewVersion(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < MIN_GAP_MS) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    // No sessionStorage (private mode): still reload; the browser's own loop protection applies.
  }
  window.location.reload();
  return true;
}

/** For code loaded outside React rendering (dynamic imports in click handlers): reload on a chunk failure. */
export function watchChunkErrors(): () => void {
  const onError = (e: ErrorEvent) => {
    if (isChunkLoadError(e.error ?? { message: e.message })) reloadForNewVersion();
  };
  const onRejection = (e: PromiseRejectionEvent) => {
    if (isChunkLoadError(e.reason)) reloadForNewVersion();
  };
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  };
}
