import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/core/session-cookie";
import { updateSession } from "@/lib/core/supabase/middleware";

// Reachable without a session: auth handlers, offline worker, usage-report (uses personal reporter token), and ping.
const OPEN_PATHS = new Set([
  "/login",
  "/offline",
  "/auth/google",
  "/auth/login",
  "/auth/callback",
  "/auth/signout",
  "/sw.js",
  "/api/tracker/usage-report",
  "/api/ping",
]);

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (OPEN_PATHS.has(pathname)) return NextResponse.next();

  // 1. Check password-based signed session cookie first (works even without Supabase Auth / Google OAuth).
  const localSession = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (localSession) return NextResponse.next();

  // 2. Otherwise check Supabase Auth session (Google OAuth).
  let session: Awaited<ReturnType<typeof updateSession>>;
  try {
    session = await updateSession(req);
  } catch (err) {
    console.error("[auth] middleware:", err);
    const message = err instanceof Error ? err.message : "Auth is not configured";
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: message }, { status: 500 });
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "?error=not_configured";
    return NextResponse.redirect(url);
  }

  if (!session.claims) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    }
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return session.res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|webmanifest)$).*)"],
};
