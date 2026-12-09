"use client";

// Offline support for every module, in three parts:
//   1. Data: React Query's cache is saved on the device (IndexedDB), so screens opened before
//      still show their last data with no signal. Finance and admin data are never saved.
//   2. Changes: writes made through useOutboxMutation wait in a queue while offline (even if the
//      app is closed) and are sent, in order, once the device is back online.
//   3. Sign-out clears both, plus the pages the service worker saved.
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { onlineManager, useMutation, type MutateOptions, type QueryClient, type UseMutationOptions } from "@tanstack/react-query";
import type { PersistedClient, PersistQueryClientOptions } from "@tanstack/react-query-persist-client";
import { del, get, set } from "idb-keyval";
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { ApiError, api } from "@/lib/core/client";

const STORE_KEY = "ai-tracker.query-cache";
/** Bump when a saved data shape changes incompatibly. Dropping the cache also drops waiting changes. */
const CACHE_VERSION = "1";
const MAX_AGE = 7 * 24 * 60 * 60_000;

/** Query keys whose data must never be written to the device. */
const NEVER_SAVED = new Set(["finance", "admin", "activity"]);

/** The key every queued write shares; its default mutationFn sends it after a reload. */
export const OUTBOX_KEY = ["outbox"] as const;

/** A write described as data, so it can be saved and replayed without the screen that made it. */
export interface OutboxRequest {
  path: string;
  method: "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  /** Shown in "N changes waiting", e.g. "Call logged". */
  label: string;
}

const sendRequest = <R>(r: OutboxRequest) => api<R>(r.path, { method: r.method, body: r.body });

/** No signal (fetch threw, not an HTTP error): worth trying again; the server said no: don't. */
const retryNetwork = (count: number, err: unknown) => !(err instanceof ApiError) && count < 3;

/** A saved query with no data (an answer that never arrived) would crash its screen on every reload. */
const hasData = (data: unknown) => data !== null && data !== undefined;

/** Reads the saved cache, leaving out queries with no data (saved by older versions). Waiting changes are kept. */
export function restoreCache(saved: string): PersistedClient {
  const client = JSON.parse(saved) as PersistedClient;
  const queries = client.clientState?.queries;
  if (Array.isArray(queries)) client.clientState.queries = queries.filter((q) => q.state.status !== "success" || hasData(q.state.data));
  return client;
}

export function persistOptions(): Omit<PersistQueryClientOptions, "queryClient"> {
  return {
    persister: createAsyncStoragePersister({
      storage: typeof indexedDB === "undefined" ? undefined : { getItem: (k) => get(k), setItem: (k, v) => set(k, v), removeItem: (k) => del(k) },
      key: STORE_KEY,
      throttleTime: 1500,
      deserialize: restoreCache,
    }),
    maxAge: MAX_AGE,
    buster: CACHE_VERSION,
    dehydrateOptions: {
      shouldDehydrateQuery: (q) => q.state.status === "success" && hasData(q.state.data) && !NEVER_SAVED.has(String(q.queryKey[0])),
      shouldDehydrateMutation: (m) => m.state.isPaused,
    },
  };
}

/** Lets queued writes be sent after a reload, when the screen that made them is gone. */
export function registerOutbox(qc: QueryClient) {
  qc.setMutationDefaults(OUTBOX_KEY, {
    mutationFn: (v: unknown) => sendRequest(v as OutboxRequest),
    retry: retryNetwork,
    retryDelay: (n) => Math.min(1000 * 2 ** n, 15_000),
  });
}

type Vars<V> = OutboxRequest & { vars: V };

/** Offline as the app sees it: the browser said so and the server really can't be reached (watchConnection). */
const isOffline = () => !onlineManager.isOnline();

/**
 * useMutation for a write that should survive being offline. `toRequest` turns the screen's
 * variables into a plain request; the callbacks still receive the screen's own variables, so
 * optimistic updates keep working while the change waits in the queue.
 *
 * Offline, the change is queued and the screen carries on at once: a per-call `onSuccess` (and
 * mutateAsync) gets `queuedResult(v)` — a stand-in for the server's answer — so forms close and
 * reset as they do online. The real answer replaces it when the change is sent.
 */
export function useOutboxMutation<V, R = unknown, C = unknown>(opts: {
  toRequest: (v: V) => OutboxRequest;
  queuedResult?: (v: V) => R;
  onMutate?: (v: V) => Promise<C> | C;
  onSuccess?: (data: R, v: V, ctx: C | undefined) => unknown;
  onError?: (err: Error, v: V, ctx: C | undefined) => unknown;
  onSettled?: (data: R | undefined, err: Error | null, v: V, ctx: C | undefined) => unknown;
}) {
  const m = useMutation<R, Error, Vars<V>, C>({
    mutationKey: OUTBOX_KEY,
    mutationFn: (x) => sendRequest<R>(x),
    retry: retryNetwork,
    retryDelay: (n) => Math.min(1000 * 2 ** n, 15_000),
    onMutate: opts.onMutate ? (x) => opts.onMutate!(x.vars) : undefined,
    onSuccess: (d, x, c) => opts.onSuccess?.(d, x.vars, c),
    onError: (e, x, c) => opts.onError?.(e, x.vars, c),
    onSettled: (d, e, x, c) => opts.onSettled?.(d, e, x.vars, c),
  } as UseMutationOptions<R, Error, Vars<V>, C>);
  const wrap = (v: V): Vars<V> => ({ ...opts.toRequest(v), vars: v });
  const queue = (x: Vars<V>) => {
    m.mutate(x);
    toast(`${x.label} · saved on this device`, { description: "It will be sent when you're back online." });
    return opts.queuedResult?.(x.vars) as R;
  };
  return {
    ...m,
    variables: m.variables?.vars,
    mutate: (v: V, o?: MutateOptions<R, Error, Vars<V>, C>) => {
      const x = wrap(v);
      if (!isOffline()) return m.mutate(x, o);
      const r = queue(x);
      void o?.onSuccess?.(r, x, undefined as C, undefined as never);
      void o?.onSettled?.(r, null, x, undefined as C, undefined as never);
    },
    mutateAsync: async (v: V, o?: MutateOptions<R, Error, Vars<V>, C>) => {
      const x = wrap(v);
      return isOffline() ? queue(x) : m.mutateAsync(x, o);
    },
    /** Pending only while actually sending: a queued change doesn't keep the form busy. */
    isPending: m.isPending && !m.isPaused,
  };
}

/** Removes everything this app saved on the device: data, waiting changes and saved pages. */
export async function clearDeviceData() {
  await del(STORE_KEY).catch(() => undefined);
  if (typeof caches !== "undefined") {
    const names = await caches.keys().catch(() => [] as string[]);
    await Promise.all(names.filter((n) => n.startsWith("ai-tracker-")).map((n) => caches.delete(n)));
  }
}

// ---- Online / offline ----------------------------------------------------------------------
//
// The browser's own "offline" can be wrong: some browsers (and VPNs, or a laptop waking up) report no
// connection while the internet works. Believed blindly, the app stops fetching, shows old saved data
// and parks every change "waiting to send" for good. So "offline" is checked with a real request,
// and checked again every few seconds until the server answers.

const RECHECK_MS = 15_000;

/** True when the server answers, whatever the browser says. */
export async function serverReachable(timeoutMs = 6000): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`/api/ping?t=${Date.now()}`, { cache: "no-store", signal: ctrl.signal });
    return res.status < 500;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Keeps React Query's online state true to the server, not just to the browser. Returns a stop function. */
export function watchConnection(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const check = async () => {
    clearTimeout(timer);
    const ok = await serverReachable();
    if (stopped) return;
    onlineManager.setOnline(ok);
    if (!ok) timer = setTimeout(() => void check(), RECHECK_MS);
  };
  const onOnline = () => {
    clearTimeout(timer);
    onlineManager.setOnline(true);
  };
  // React Query hears "offline" too and pauses; this check turns it back on if the server answers.
  const onOffline = () => void check();
  window.addEventListener("online", onOnline);
  window.addEventListener("offline", onOffline);
  if (navigator.onLine === false || !onlineManager.isOnline()) void check();
  return () => {
    stopped = true;
    clearTimeout(timer);
    window.removeEventListener("online", onOnline);
    window.removeEventListener("offline", onOffline);
  };
}

/** True while the app can reach the server (see watchConnection). */
export function useOnline(): boolean {
  return useSyncExternalStore(
    (cb) => onlineManager.subscribe(cb),
    () => onlineManager.isOnline(),
    () => true,
  );
}
