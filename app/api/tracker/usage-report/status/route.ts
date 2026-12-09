import { NextResponse } from "next/server";
import { jsonError, parseId, unexpected } from "@/lib/core/api";
import { requireModule } from "@/lib/core/auth";
import { autoUsageStatuses } from "@/lib/tracker/auto-usage";

export const dynamic = "force-dynamic";

/**
 * ?member=<id>: one person's automatic usage status (your own, or anyone's for an admin).
 * No member: everyone who has been on a Claude account, or set it up (admins only).
 */
export async function GET(req: Request) {
  try {
    const auth = await requireModule("tracker");
    if (!auth.ok) return auth.res;
    const me = auth.actor.member;
    const raw = new URL(req.url).searchParams.get("member");
    if (raw) {
      const id = parseId(raw);
      if (!id) return jsonError(400, "Invalid member id");
      if (id !== me.id && !me.is_admin) return jsonError(403, "Only admins can see other people's setup");
      const [status] = await autoUsageStatuses([id]);
      return NextResponse.json(status);
    }
    if (!me.is_admin) return jsonError(403, "Admins only");
    return NextResponse.json(await autoUsageStatuses());
  } catch (err) {
    return unexpected(err, "GET /api/tracker/usage-report/status");
  }
}
