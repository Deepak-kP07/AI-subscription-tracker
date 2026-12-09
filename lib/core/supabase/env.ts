/** Server-side only (no NEXT_PUBLIC_): the browser never talks to Supabase. */
export function authEnv(): { url: string; anonKey: string } {
  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error("SUPABASE_URL and SUPABASE_ANON_KEY must be set (see .env.example)");
  }
  return { url, anonKey };
}
