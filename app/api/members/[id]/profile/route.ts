import { NextResponse } from "next/server";
import { dbError, jsonError, parseId, unexpected } from "@/lib/core/api";
import { requireActor } from "@/lib/core/auth";
import { loadProfile } from "@/lib/core/profile";
import { db } from "@/lib/core/supabase";
import type { MemberRow } from "@/lib/core/types";

export const dynamic = "force-dynamic";

/** A colleague's profile. Everyone on the team can look; private HR details are for them and admins. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireActor();
    if (!auth.ok) return auth.res;
    const id = parseId((await ctx.params).id);
    if (!id) return jsonError(400, "Invalid member");
    const { data, error } = await db().from("members").select("*").eq("id", id).maybeSingle();
    if (error) return dbError(error, "load member");
    const person = data as MemberRow | null;
    // Switched-off people are only visible to admins.
    if (!person || (!person.is_active && !auth.actor.member.is_admin)) return jsonError(404, "That person is not on the team");
    return NextResponse.json(await loadProfile(auth.actor.member, person), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return unexpected(err, "GET /api/members/:id/profile");
  }
}
