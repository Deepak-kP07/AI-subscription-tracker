"use client";

import { useIsRestoring, useMutationState } from "@tanstack/react-query";
import { CloudOffIcon, RefreshCwIcon } from "lucide-react";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { watchChunkErrors } from "@/lib/core/chunk-reload";
import { flushClientErrors } from "@/lib/core/client-errors";
import { OUTBOX_KEY, useOnline } from "@/lib/core/offline";
import { cn } from "@/lib/utils";

const SW_URL = "/sw.js";

// ---- Install prompt ------------------------------------------------------------------------

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}
let deferred: InstallEvent | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function standalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

export type InstallState = "installed" | "prompt" | "ios" | "unavailable";

function installState(): InstallState {
  if (standalone()) return "installed";
  if (deferred) return "prompt";
  if (/iPhone|iPad|iPod/.test(navigator.userAgent)) return "ios";
  return "unavailable";
}

/** Whether the app can be installed here, and how. */
export function useInstall(): { state: InstallState; install: () => Promise<void> } {
  const state = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    installState,
    () => "unavailable" as InstallState,
  );
  return {
    state,
    install: async () => {
      if (!deferred) return;
      await deferred.prompt();
      await deferred.userChoice.catch(() => undefined);
      deferred = null;
      emit();
    },
  };
}

// ---- Runtime -------------------------------------------------------------------------------

/** Mounted once (app/providers.tsx): service worker, update prompt, offline status. */
export function PwaRuntime() {
  useEffect(() => watchChunkErrors(), []);
  useEffect(() => void flushClientErrors(), []);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      deferred = e as InstallEvent;
      emit();
    };
    const onInstalled = () => {
      deferred = null;
      emit();
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      const hadController = !!navigator.serviceWorker.controller;
      let shown = false;
      const onChange = () => {
        if (!hadController || shown) return;
        shown = true;
        toast("A new version of AI Account Tracker is ready", {
          duration: Infinity,
          action: { label: "Reload", onClick: () => window.location.reload() },
        });
      };
      navigator.serviceWorker.addEventListener("controllerchange", onChange);
      const register = () =>
        navigator.serviceWorker
          .register(SW_URL, { scope: "/" })
          .then((reg) => {
            const check = () => document.visibilityState === "visible" && void reg.update().catch(() => undefined);
            document.addEventListener("visibilitychange", check);
          })
          .catch(() => undefined);
      if (document.readyState === "complete") void register();
      else window.addEventListener("load", () => void register(), { once: true });
      return () => {
        navigator.serviceWorker.removeEventListener("controllerchange", onChange);
        window.removeEventListener("beforeinstallprompt", onPrompt);
        window.removeEventListener("appinstalled", onInstalled);
      };
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  return <ConnectionStatus />;
}

function ConnectionStatus() {
  const online = useOnline();
  const restoring = useIsRestoring();
  const waiting = useMutationState({
    filters: { mutationKey: OUTBOX_KEY, status: "pending" },
    select: (m) => m.state.isPaused,
  });
  const queued = waiting.length;
  const paused = waiting.filter(Boolean).length;
  const hadQueue = useRef(0);

  useEffect(() => {
    if (queued > 0) hadQueue.current = Math.max(hadQueue.current, queued);
    else if (hadQueue.current > 0 && online) {
      toast.success(hadQueue.current === 1 ? "Your change was saved" : `All ${hadQueue.current} changes were saved`);
      hadQueue.current = 0;
    }
  }, [queued, online]);

  if (restoring || (online && queued === 0)) return null;
  const changes = (n: number) => `${n} change${n === 1 ? "" : "s"}`;
  const text = !online
    ? paused > 0
      ? `Offline · ${changes(paused)} waiting to send`
      : "Offline · showing saved data"
    : `Sending ${changes(queued)}…`;

  const count = online ? queued : paused;
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed top-[calc(env(safe-area-inset-top)+3.875rem)] right-4 z-40">
      <span
        title={text}
        className={cn(
          "pointer-events-auto relative grid size-8 place-items-center rounded-full border shadow-[0_4px_16px_-6px_oklch(0.2_0.05_270/0.35)] backdrop-blur",
          online ? "border-info/30 bg-info-soft/95 text-info" : "border-warning/30 bg-warning-soft/95 text-warning",
        )}
      >
        {online ? <RefreshCwIcon className="size-4 animate-spin [animation-duration:1.6s]" aria-hidden /> : <CloudOffIcon className="size-4" aria-hidden />}
        {count > 0 && (
          <span className="absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-warning px-1 text-[10px] leading-none font-semibold text-background tabular-nums" aria-hidden>
            {count}
          </span>
        )}
        <span className="sr-only">{text}</span>
      </span>
    </div>
  );
}
