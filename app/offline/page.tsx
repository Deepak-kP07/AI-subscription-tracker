import type { Metadata } from "next";
import { RetryButton } from "@/app/offline/retry-button";

export const metadata: Metadata = { title: "Offline", robots: { index: false, follow: false } };
// Built once and saved by the service worker: it is what a page you haven't opened before shows
// with no signal.
export const dynamic = "force-static";

export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-6 pt-safe pb-safe">
      <div className="grid max-w-sm justify-items-center gap-5 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset, precached */}
        <img src="/brand/logo-256.png" alt="" width={56} height={56} className="size-14 opacity-90" />
        <div className="grid gap-2">
          <h1 className="text-xl font-semibold tracking-tight">You&apos;re offline</h1>
          <p className="text-sm text-balance text-muted-foreground">
            This page hasn&apos;t been opened on this device yet, so there&apos;s no saved copy. Pages you&apos;ve opened before still work, and changes
            you make there are sent when you&apos;re back online.
          </p>
        </div>
        <RetryButton />
      </div>
    </main>
  );
}
