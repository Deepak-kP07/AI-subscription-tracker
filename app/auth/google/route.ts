import { NextResponse, type NextRequest } from "next/server";
import { authClient, requestOrigin } from "@/lib/core/supabase/server";

export const dynamic = "force-dynamic";

/** Starts Google sign-in on the server (PKCE verifier lands in a cookie), then sends the browser to Google. */
export async function GET(req: NextRequest) {
  const origin = requestOrigin(req);
  try {
    const supabase = await authClient();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${origin}/auth/callback`,
        skipBrowserRedirect: true,
        queryParams: { prompt: "select_account" },
      },
    });
    if (error || !data.url) throw error ?? new Error("No OAuth URL returned");
    return NextResponse.redirect(data.url);
  } catch (err) {
    console.error("[auth] start google:", err);
    const reason = err instanceof Error && err.message.includes("SUPABASE_") ? "not_configured" : "auth_failed";
    return NextResponse.redirect(new URL(`/login?error=${reason}`, origin));
  }
}
