"use client";

import { useEffect, useState } from "react";
import { isChunkLoadError, reloadForNewVersion } from "@/lib/core/chunk-reload";
import { reportClientError } from "@/lib/core/client-errors";

export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  const [reloading, setReloading] = useState(false);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    console.error(error);
    void reportClientError(error);
    const noSignal = !navigator.onLine;
    setOffline(noSignal);
    if (!noSignal && isChunkLoadError(error) && reloadForNewVersion()) setReloading(true);
    const back = () => window.location.reload();
    const gone = () => setOffline(true);
    window.addEventListener("online", back);
    window.addEventListener("offline", gone);
    return () => {
      window.removeEventListener("online", back);
      window.removeEventListener("offline", gone);
    };
  }, [error]);

  const title = reloading ? "Updating AI Account Tracker…" : offline ? "You're offline" : "Something went wrong";
  const text = reloading
    ? "A new version was just released. Loading it now."
    : offline
      ? "This part of the app needs internet to open. It will reload by itself as soon as you're back online."
      : "This page hit an error. Reloading usually fixes it; if it keeps happening, tell an admin what you were doing.";

  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#fafafa", color: "#18181b" }}>
        <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 16 }}>
          <div style={{ maxWidth: 360, textAlign: "center" }}>
            <h1 style={{ fontSize: 18, margin: "0 0 8px" }}>{title}</h1>
            <p style={{ fontSize: 14, color: "#52525b", margin: "0 0 16px", lineHeight: 1.5 }}>{text}</p>
            {!reloading && (
              <button
                type="button"
                onClick={() => window.location.reload()}
                style={{ font: "inherit", fontSize: 14, fontWeight: 600, padding: "8px 16px", borderRadius: 8, border: 0, background: "#6d28d9", color: "#fff", cursor: "pointer" }}
              >
                {offline ? "Try again" : "Reload"}
              </button>
            )}
          </div>
        </main>
      </body>
    </html>
  );
}
