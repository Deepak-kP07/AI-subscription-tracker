import { NextResponse } from "next/server";
import { dbError, jsonError, unexpected } from "@/lib/core/api";
import { requireActor } from "@/lib/core/auth";
import { parseAvatarDataUrl } from "@/lib/core/avatar";
import { db } from "@/lib/core/supabase";

const notReady = (code?: string) => code === "42P01" || code === "PGRST205";
const SETUP = "Profile pictures are not set up yet — run `npm run db:migrate`";

/** Upload my own profile picture. The browser has already shrunk it to a small square. */
export async function POST(req: Request) {
  try {
    const auth = await requireActor();
    if (!auth.ok) return auth.res;
    const body = (await req.json().catch(() => null)) as { image?: unknown } | null;
    const parsed = parseAvatarDataUrl(body?.image);
    if (!parsed.ok) return jsonError(400, parsed.error);

    const updated_at = new Date().toISOString();
    const { error } = await db()
      .from("member_profiles")
      .upsert({ member_id: auth.actor.member.id, avatar: `data:${parsed.type};base64,${parsed.base64}`, updated_at }, { onConflict: "member_id" });
    if (error) return notReady(error.code) ? jsonError(500, SETUP) : dbError(error, "save picture");
    return NextResponse.json({ ok: true, version: updated_at });
  } catch (err) {
    return unexpected(err, "POST my avatar");
  }
}

/** Remove my uploaded picture; the Google one (if any) is used again. */
export async function DELETE() {
  try {
    const auth = await requireActor();
    if (!auth.ok) return auth.res;
    const updated_at = new Date().toISOString();
    const { error } = await db().from("member_profiles").update({ avatar: null, updated_at }).eq("member_id", auth.actor.member.id);
    if (error) return notReady(error.code) ? jsonError(500, SETUP) : dbError(error, "remove picture");
    return NextResponse.json({ ok: true, version: updated_at });
  } catch (err) {
    return unexpected(err, "DELETE my avatar");
  }
}
