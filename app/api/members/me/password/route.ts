import { NextResponse } from "next/server";
import { dbError, parseBody, unexpected } from "@/lib/core/api";
import { requireActor } from "@/lib/core/auth";
import { hashPassword } from "@/lib/core/password";
import { passwordChangeBody } from "@/lib/core/schemas";
import { db } from "@/lib/core/supabase";

/** Let the signed-in user set or change their own email+password credential. */
export async function POST(req: Request) {
  try {
    const auth = await requireActor();
    if (!auth.ok) return auth.res;
    const parsed = await parseBody(req, passwordChangeBody);
    if (!parsed.ok) return parsed.res;

    const { error } = await db()
      .from("member_credentials")
      .upsert(
        { member_id: auth.actor.member.id, password_hash: hashPassword(parsed.data.password), updated_at: new Date().toISOString() },
        { onConflict: "member_id" },
      );
    if (error) return dbError(error, "update password");
    return NextResponse.json({ ok: true });
  } catch (err) {
    return unexpected(err, "POST /api/members/me/password");
  }
}
