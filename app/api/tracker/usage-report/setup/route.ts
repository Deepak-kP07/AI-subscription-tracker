import { NextResponse } from "next/server";
import { unexpected } from "@/lib/core/api";
import { requireModule } from "@/lib/core/auth";
import { reportUrl, reporterToken } from "@/lib/tracker/auto-usage";

export const dynamic = "force-dynamic";

/** The signed-in person's status line settings for the setup dialog. Makes their token the first time. */
export async function POST(req: Request) {
  try {
    const auth = await requireModule("tracker");
    if (!auth.ok) return auth.res;
    const token = await reporterToken(auth.actor.member.id);
    return NextResponse.json({ url: reportUrl(req), token }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return unexpected(err, "POST /api/tracker/usage-report/setup");
  }
}
