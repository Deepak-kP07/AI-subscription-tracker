// Crash reports from people's devices: the error behind a "Something went wrong" screen goes to
// POST /api/client-errors. With no signal it waits on the device and goes with the next app start.
import { isChunkLoadError } from "@/lib/core/chunk-reload";

const KEY = "ai-tracker.client-errors";
const MAX_WAITING = 10;

export interface ClientErrorReport {
  kind: "crash" | "chunk";
  message: string;
  stack?: string;
  url: string;
  online: boolean;
  happenedAt: string;
}

/** What gets sent for an error: short enough for the API, with whether the device was online. */
export function describeClientError(err: unknown, at = new Date()): ClientErrorReport {
  const e = (err ?? {}) as { name?: unknown; message?: unknown; stack?: unknown; digest?: unknown };
  const name = typeof e.name === "string" ? e.name : "Error";
  const message = typeof e.message === "string" ? e.message : String(err);
  const digest = typeof e.digest === "string" ? ` (digest ${e.digest})` : "";
  return {
    kind: isChunkLoadError(err) ? "chunk" : "crash",
    message: `${name}: ${message}${digest}`.slice(0, 1000),
    stack: typeof e.stack === "string" ? e.stack.slice(0, 4000) : undefined,
    url: typeof location !== "undefined" ? location.pathname + location.search : "",
    online: typeof navigator !== "undefined" ? navigator.onLine : true,
    happenedAt: at.toISOString(),
  };
}

function waiting(): ClientErrorReport[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as ClientErrorReport[];
  } catch {
    return [];
  }
}

function save(list: ClientErrorReport[]) {
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX_WAITING)));
    else localStorage.removeItem(KEY);
  } catch {
    // No storage: the report is lost, the app carries on.
  }
}

async function send(list: ClientErrorReport[]): Promise<boolean> {
  try {
    const res = await fetch("/api/client-errors", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ errors: list }), keepalive: true });
    return res.ok;
  } catch {
    return false;
  }
}

/** Report a crash now, or keep it for later when there's no signal. Never throws. */
export async function reportClientError(err: unknown): Promise<void> {
  const list = [...waiting(), describeClientError(err)];
  if (navigator.onLine && (await send(list))) save([]);
  else save(list);
}

/** Send reports kept from an earlier crash with no signal (called when the app starts). */
export async function flushClientErrors(): Promise<void> {
  const list = waiting();
  if (list.length && navigator.onLine && (await send(list))) save([]);
}
