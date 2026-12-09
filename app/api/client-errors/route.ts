import { NextResponse } from "next/server";
import { z } from "zod";
import { parseBody, unexpected } from "@/lib/core/api";
import { requireActor } from "@/lib/core/auth";
import { db } from "@/lib/core/supabase";

export const dynamic = "force-dynamic";

const body = z.object({
  errors: z
    .array(
      z.object({
        kind: z.enum(["crash", "chunk"]),
        message: z.string().max(1000),
        stack: z.string().max(4000).optional(),
        url: z.string().max(500),
        online: z.boolean(),
        happenedAt: z.iso.datetime(),
      }),
    )
    .min(1)
    .max(10),
});

/** Crash reports from signed-in people's devices (lib/core/client-errors.ts). */
export async function POST(req: Request) {
  try {
    const auth = await requireActor();
    if (!auth.ok) return auth.res;
    const parsed = await parseBody(req, body);
    if (!parsed.ok) return parsed.res;
    const ua = (req.headers.get("user-agent") ?? "").slice(0, 300);
    const { error } = await db()
      .from("client_errors")
      .insert(
        parsed.data.errors.map((e) => ({
          member_id: auth.actor.member.id,
          kind: e.kind,
          message: e.message,
          stack: e.stack ?? null,
          url: e.url,
          user_agent: ua,
          online: e.online,
          happened_at: e.happenedAt,
        })),
      );
    if (error) throw Object.assign(new Error("save client errors"), { dbErr: error });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return unexpected(err, "POST /api/client-errors");
  }
}
