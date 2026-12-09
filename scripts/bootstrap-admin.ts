/**
 * Create or promote an admin member (and optionally set a login password) from the command line.
 *
 *   npm run admin:add -- --email "you@gmail.com" --name "Your Name" --password "YourPassword"
 */
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { hashPassword } from "../lib/core/password";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

function arg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  const prefix = `${flag}=`;
  const eq = process.argv.find((a) => a.startsWith(prefix));
  return eq ? eq.slice(prefix.length) : undefined;
}

async function main() {
  const email = arg("--email")?.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error('Usage: npm run admin:add -- --email "you@gmail.com" [--name "Your Name"] [--password "Secret"]');
    process.exit(1);
  }
  const name = (arg("--name")?.trim() || email.split("@")[0] || "Admin").slice(0, 60);
  const password = arg("--password");
  if (password !== undefined && password.length < 6) {
    console.error("Password must be at least 6 characters.");
    process.exit(1);
  }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env first.");
    process.exit(1);
  }

  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: existing, error: findErr } = await sb.from("members").select("id, name, email").eq("email", email).maybeSingle();
  if (findErr) throw findErr;

  let memberId: string;
  if (existing) {
    const { error: upErr } = await sb
      .from("members")
      .update({ is_admin: true, is_active: true, can_tracker: true })
      .eq("id", existing.id);
    if (upErr) throw upErr;
    memberId = existing.id as string;
    console.log(`Updated ${existing.name} (${email}) as active admin.`);
  } else {
    const { data: created, error: insErr } = await sb
      .from("members")
      .insert({ name, email, is_admin: true, is_active: true, can_tracker: true })
      .select("id, name, email")
      .single();
    if (insErr) throw insErr;
    memberId = created.id as string;
    console.log(`Created admin ${created.name} (${created.email}).`);
  }

  if (password) {
    const { error: credErr } = await sb
      .from("member_credentials")
      .upsert({ member_id: memberId, password_hash: hashPassword(password), updated_at: new Date().toISOString() }, { onConflict: "member_id" });
    if (credErr) throw credErr;
    console.log("Password saved. You can now sign in with email + password at /login.");
  }
}

main().catch((err) => {
  const msg = err instanceof Error ? err.message : typeof err === "object" && err && "message" in err ? String((err as { message: unknown }).message) : JSON.stringify(err);
  console.error("Failed to bootstrap admin:", msg);
  process.exit(1);
});
