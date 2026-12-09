import { NextResponse } from "next/server";
import { jsonError, parseId, unexpected } from "@/lib/core/api";
import { requireActor } from "@/lib/core/auth";
import { parseAvatarDataUrl, safeGoogleAvatarUrl } from "@/lib/core/avatar";
import { db } from "@/lib/core/supabase";

export const dynamic = "force-dynamic";

/**
 * A team member's profile picture, for anyone signed in: the one they uploaded, else their Google
 * picture, else 404 (the page then shows their initials).
 */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireActor();
    if (!auth.ok) return auth.res;
    const id = parseId((await ctx.params).id);
    if (!id) return jsonError(400, "Invalid member id");

    const { data, error } = await db().from("member_profiles").select("avatar, google_avatar_url").eq("member_id", id).maybeSingle();
    if (error || !data) return new NextResponse(null, { status: 404 });

    const own = parseAvatarDataUrl(data.avatar);
    if (own.ok) {
      return new NextResponse(Buffer.from(own.base64, "base64"), {
        headers: { "Content-Type": own.type, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" },
      });
    }
    const google = safeGoogleAvatarUrl(data.google_avatar_url);
    if (google) return NextResponse.redirect(google, { status: 302, headers: { "Cache-Control": "private, max-age=3600" } });
    return new NextResponse(null, { status: 404 });
  } catch (err) {
    return unexpected(err, "GET avatar");
  }
}
