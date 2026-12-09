"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/core/client";

/** Shown when a signed-in person can't use the tracker yet. Rechecks by itself, so it opens once an admin fixes it. */
export function NoAccess({ known }: { known: boolean }) {
  useEffect(() => {
    const t = setInterval(() => window.location.reload(), 15_000);
    return () => clearInterval(t);
  }, []);
  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <div className="max-w-md rounded-xl border bg-card p-6 text-sm">
        <h1 className="mb-2 font-semibold">{known ? "Tracker access is turned off for you" : "You're not on the team list"}</h1>
        <p className="text-muted-foreground">
          {known
            ? "Ask an admin to switch on Account Tracker access in Admin panel → People."
            : "Ask an admin to add your Google email in Admin panel → People."}{" "}
          This page rechecks every 15 seconds and opens by itself.
        </p>
        <Button className="mt-4" size="sm" variant="outline" onClick={() => void signOut()}>
          Sign out
        </Button>
      </div>
    </main>
  );
}
