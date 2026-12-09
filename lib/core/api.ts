import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/core/supabase";

export function jsonError(status: number, message: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ error: message, ...extra }, { status });
}

type Parsed<T> = { ok: true; data: T } | { ok: false; res: NextResponse };

export async function parseBody<S extends z.ZodType>(req: Request, schema: S): Promise<Parsed<z.output<S>>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return { ok: false, res: jsonError(400, "Request body must be JSON") };
  }
  const result = schema.safeParse(body);
  if (!result.success) {
    const first = result.error.issues[0];
    return {
      ok: false,
      res: jsonError(400, first?.message ?? "Invalid request", { issues: result.error.issues }),
    };
  }
  return { ok: true, data: result.data };
}

export function parseId(id: string): string | null {
  return z.uuid().safeParse(id).success ? id : null;
}

interface DbErrorLike {
  code?: string;
  message: string;
}

/** Map Postgres/PostgREST errors to HTTP. Never leaks keys; logs the detail server-side. */
export function dbError(error: DbErrorLike, context: string) {
  console.error(`[db] ${context}:`, error);
  switch (error.code) {
    case "23505":
      return jsonError(409, "That already exists — name, email and tool + email must be unique");
    case "42703": // undefined column
    case "PGRST204": // column not found in the schema cache
      return jsonError(
        500,
        "The database needs the latest migration — run `npm run db:migrate`",
      );
    case "23503":
      return jsonError(400, "Referenced member, account or subscription does not exist");
    case "23514":
    case "22023":
    case "22P02":
      return jsonError(400, "Invalid value");
    case "P0002":
      return jsonError(404, error.message || "Not found");
    default:
      return jsonError(500, "Database error — try again");
  }
}

export function unexpected(err: unknown, context: string) {
  if (err && typeof err === "object" && "dbErr" in err) {
    return dbError((err as { dbErr: DbErrorLike }).dbErr, context);
  }
  console.error(`[api] ${context}:`, err);
  const message = err instanceof Error && err.message.includes("SUPABASE_") ? err.message : "Server error";
  return jsonError(500, message);
}

export interface ActivityInsert {
  account_id: string | null;
  member_id: string | null;
  action: string;
  details?: Record<string, unknown>;
}

export async function logActivity(rows: ActivityInsert | ActivityInsert[]) {
  const list = (Array.isArray(rows) ? rows : [rows]).map((r) => ({ details: {}, ...r }));
  if (list.length === 0) return null;
  const { error } = await db().from("activity_log").insert(list);
  return error;
}
