import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { dbError, jsonError, parseBody, unexpected } from "@/lib/core/api";
import { verifyPassword } from "@/lib/core/password";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, signSessionToken } from "@/lib/core/session-cookie";
import { db } from "@/lib/core/supabase";
import { requestOrigin } from "@/lib/core/supabase/server";

export const dynamic = "force-dynamic";

const loginBody = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")),
  password: z.string().min(1, "Enter your password").max(128),
});

/** Email + password sign-in against `members` + `member_credentials`. */
export async function POST(req: NextRequest) {
  try {
    const parsed = await parseBody(req, loginBody);
    if (!parsed.ok) return parsed.res;
    const { email, password } = parsed.data;

    const sb = db();
    const { data: member, error: memErr } = await sb
      .from("members")
      .select("id, email, is_active")
      .eq("email", email)
      .maybeSingle();
    if (memErr) return dbError(memErr, "look up member");
    if (!member) return jsonError(401, "Invalid email or password");
    if (!member.is_active) return jsonError(403, "This account is deactivated — ask an admin to reactivate it");

    const { data: cred, error: credErr } = await sb
      .from("member_credentials")
      .select("password_hash")
      .eq("member_id", member.id)
      .maybeSingle();
    if (credErr) return dbError(credErr, "check credentials");
    if (!cred || !verifyPassword(password, cred.password_hash as string)) {
      return jsonError(401, "Invalid email or password");
    }

    const token = await signSessionToken({ memberId: member.id as string, email });
    const res = NextResponse.json({ ok: true, redirectTo: "/" });
    res.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: requestOrigin(req).startsWith("https"),
      maxAge: SESSION_TTL_SECONDS,
      path: "/",
    });
    return res;
  } catch (err) {
    return unexpected(err, "POST /auth/login");
  }
}
