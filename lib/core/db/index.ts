import "server-only";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";

// Typed SQL with Drizzle, for new server code. Existing routes still use the Supabase client
// (lib/core/supabase.ts); both reach the same database. Needs DATABASE_URL in the environment.
// Modules pass their own schema: orm(salesSchema) — the core never imports a module.

let client: ReturnType<typeof postgres> | null = null;

export function orm<S extends Record<string, unknown>>(schema: S): PostgresJsDatabase<S> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set — add the Supabase connection string to the environment");
  // One small pool per server instance. prepare: false works with Supabase's transaction pooler too.
  client ??= postgres(url, { max: 5, prepare: false });
  return drizzle(client, { schema, casing: undefined });
}
