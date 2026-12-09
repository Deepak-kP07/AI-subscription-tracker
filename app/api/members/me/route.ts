import { NextResponse } from "next/server";
import { unexpected } from "@/lib/core/api";
import { requireActor } from "@/lib/core/auth";
import { loadProfile } from "@/lib/core/profile";
import type { MeResponse } from "@/lib/core/profile-types";

export const dynamic = "force-dynamic";

/** Me: my profile. Used by the profile menu and page. */
export async function GET() {
  try {
    const auth = await requireActor();
    if (!auth.ok) return auth.res;
    const me = auth.actor.member;
    const body: MeResponse = await loadProfile(me, me);
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return unexpected(err, "GET /api/members/me");
  }
}
