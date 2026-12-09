import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/core/session-cookie";
import { authClient, requestOrigin } from "@/lib/core/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const supabase = await authClient();
    await supabase.auth.signOut({ scope: "local" });
  } catch (err) {
    console.error("[auth] sign out:", err);
  }
  const res = NextResponse.redirect(new URL("/login", requestOrigin(req)), 303);
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
