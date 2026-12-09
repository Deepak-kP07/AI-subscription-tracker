import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { authEnv } from "@/lib/core/supabase/env";

/** Resolve the public origin behind reverse proxies (Render, Vercel, custom domains) or local dev. */
export function requestOrigin(req: NextRequest): string {
  const fwdHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = fwdHost || req.headers.get("host")?.split(",")[0]?.trim();
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (host) {
    const scheme = proto || (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
    return `${scheme}://${host}`;
  }
  return req.nextUrl.origin;
}

/** Cookie-backed Supabase Auth client for route handlers. Create one per request. */
export async function authClient() {
  const { url, anonKey } = authEnv();
  const store = await cookies();
  return createServerClient(url, anonKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll(list) {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Called where cookies are read-only; the middleware refreshes the session instead.
        }
      },
    },
  });
}
