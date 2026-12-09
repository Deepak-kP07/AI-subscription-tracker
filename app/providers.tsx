"use client";

import { onlineManager, QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { ThemeProvider } from "next-themes";
import { useEffect, useState } from "react";
import { PwaRuntime } from "@/components/core/pwa";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { persistOptions, registerOutbox, watchConnection } from "@/lib/core/offline";

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) onlineManager.setOnline(false);
    const qc = new QueryClient({
      defaultOptions: {
        queries: { staleTime: 5_000, retry: 1, gcTime: 24 * 60 * 60_000 },
        mutations: { retry: 0 },
      },
    });
    registerOutbox(qc);
    return qc;
  });
  const [persist] = useState(persistOptions);
  useEffect(() => watchConnection(), []);
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={persist}
        onSuccess={() => void queryClient.resumePausedMutations().then(() => queryClient.invalidateQueries())}
      >
        <TooltipProvider>{children}</TooltipProvider>
        <PwaRuntime />
        <Toaster position="bottom-center" richColors closeButton mobileOffset={{ bottom: "calc(84px + env(safe-area-inset-bottom))" }} />
      </PersistQueryClientProvider>
    </ThemeProvider>
  );
}
