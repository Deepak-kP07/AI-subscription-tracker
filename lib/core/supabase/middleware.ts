import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { authEnv } from "@/lib/core/supabase/env";

/**
 * Verifies the session cookie (refreshing it if the access token expired) and returns
 * the response that must carry any refreshed cookies. Edge-safe.
 */
export async function updateSession(req: NextRequest) {
  const { url, anonKey } = authEnv();
  let res = NextResponse.next({ request: req });
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll(cookies, headers) {
        for (const { name, value } of cookies) req.cookies.set(name, value);
        res = NextResponse.next({ request: req });
        for (const { name, value, options } of cookies) res.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers)) res.headers.set(key, value);
      },
    },
  });
  const { data } = await supabase.auth.getClaims();
  return { res, claims: data?.claims ?? null };
}
