import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { googleEmailFromClaims } from "@/lib/core/auth-claims";
import { safeGoogleAvatarUrl } from "@/lib/core/avatar";
import { db } from "@/lib/core/supabase";
import { authClient, requestOrigin } from "@/lib/core/supabase/server";

export const dynamic = "force-dynamic";

const DENIED_COOKIE = "tracker-denied-email";

async function clearVerifierCookies() {
  const store = await cookies();
  for (const { name } of store.getAll()) {
    if (name.startsWith("sb-") && name.endsWith("-code-verifier")) store.delete(name);
  }
}

function displayNameFromClaims(claims: Record<string, unknown> | undefined, email: string): string {
  const meta = (claims?.user_metadata ?? {}) as Record<string, unknown>;
  const raw = typeof meta.full_name === "string" ? meta.full_name : typeof meta.name === "string" ? meta.name : "";
  const cleaned = raw.trim().slice(0, 60);
  return cleaned || email.split("@")[0] || "Admin";
}

/** Google → Supabase → here. Exchanges the code, then admits active members (or auto-provisions INITIAL_ADMIN_EMAIL). */
export async function GET(req: NextRequest) {
  const origin = requestOrigin(req);
  const { searchParams } = req.nextUrl;
  const fail = (reason: string) => NextResponse.redirect(new URL(`/login?error=${reason}`, origin));

  if (searchParams.get("error")) return fail("denied");
  const code = searchParams.get("code");
  if (!code) return fail("auth_failed");

  try {
    const supabase = await authClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      console.error("[auth] exchange code:", error.message);
      return fail("auth_failed");
    }

    const { data } = await supabase.auth.getClaims();
    const email = googleEmailFromClaims(data?.claims);
    let allowed = false;

    if (email) {
      const sb = db();
      const existing = await sb
        .from("members")
        .select("id, is_active")
        .eq("email", email)
        .maybeSingle();
      if (existing.error) {
        console.error("[auth] member lookup:", existing.error);
        await supabase.auth.signOut({ scope: "local" });
        return fail("server_error");
      }
      let member = existing.data;

      // First-time bootstrap: if INITIAL_ADMIN_EMAIL matches and this email isn't in `members` yet,
      // automatically create them as an active admin so the owner can sign in without manual SQL.
      const initialAdmin = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
      if (!member && initialAdmin && email === initialAdmin) {
        const baseName = displayNameFromClaims(data?.claims as Record<string, unknown> | undefined, email);
        let ins = await sb
          .from("members")
          .insert({ name: baseName, email, is_admin: true, is_active: true, can_tracker: true })
          .select("id, is_active")
          .single();
        if (ins.error?.code === "23505") {
          ins = await sb
            .from("members")
            .insert({ name: `${baseName.slice(0, 52)} (${email.slice(0, 4)})`, email, is_admin: true, is_active: true, can_tracker: true })
            .select("id, is_active")
            .single();
        }
        if (ins.error) {
          console.error("[auth] bootstrap admin failed:", ins.error);
          await supabase.auth.signOut({ scope: "local" });
          return fail("server_error");
        }
        member = ins.data;
      }

      allowed = !!member && member.is_active;
      const picture = safeGoogleAvatarUrl(data?.claims?.user_metadata?.avatar_url ?? data?.claims?.user_metadata?.picture);
      if (allowed && member && picture) {
        const saved = await sb
          .from("member_profiles")
          .upsert({ member_id: member.id, google_avatar_url: picture }, { onConflict: "member_id" });
        if (saved.error) console.error("[auth] profile picture not saved:", saved.error.message);
      }
    }

    if (!allowed) {
      await supabase.auth.signOut({ scope: "local" });
      const res = fail("not_allowed");
      if (email) {
        res.cookies.set(DENIED_COOKIE, email, {
          httpOnly: true,
          sameSite: "lax",
          secure: origin.startsWith("https"),
          maxAge: 60,
          path: "/login",
        });
      }
      return res;
    }
    return NextResponse.redirect(new URL("/", origin));
  } catch (err) {
    console.error("[auth] callback:", err);
    return fail("auth_failed");
  } finally {
    await clearVerifierCookies();
  }
}
