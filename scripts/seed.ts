/**
 * Import the old Google Sheet (PRD section 8).
 *
 *   npm run seed -- data/sheet.csv --dry-run   # print the plan, write nothing
 *   npm run seed -- data/sheet.csv             # write to Supabase (.env.local)
 *
 * Safe to re-run: accounts upsert on (tool, email), subscriptions match on (tool, plan_name),
 * members match on name (case-insensitive). Usage numbers are never touched.
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { parse } from "csv-parse/sync";
import { config } from "dotenv";
import { buildSeedPlan, type SheetRow } from "@/lib/tracker/seed-parse";
import { WEEKDAYS } from "@/lib/core/time";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const file = args.find((a) => !a.startsWith("--")) ?? "data/sheet.csv";

  const text = readFileSync(file, "utf8").replace(/^﻿/, "");
  const records = parse(text, { columns: true, skip_empty_lines: true, trim: true, relax_column_count: true }) as SheetRow[];
  const headers = Object.keys(records[0] ?? {});
  const plan = buildSeedPlan(records, headers);

  console.log(`\nRead ${records.length} rows from ${file}\n`);
  console.log(`Subscriptions (${plan.subscriptions.length}):`);
  for (const s of plan.subscriptions) {
    console.log(
      `  • ${s.planName} — $${s.costUsd} monthly, renews ${s.renewalDate ?? "—"}, auto-renew ${s.autoRenew ? "yes" : "no"}, card ${s.cardName ?? "—"}${s.pendingInvoiceUsd ? `, pending $${s.pendingInvoiceUsd}` : ""}`,
    );
  }
  console.log(`\nAccounts (${plan.accounts.length}):`);
  for (const a of plan.accounts) {
    const reset = a.resetWeekday !== null ? `${WEEKDAYS[a.resetWeekday]} ${a.resetTime}` : "no reset";
    console.log(
      `  • [${a.tool}] ${a.email} — ${a.condition}, ${reset}, members: ${a.members.join(", ") || "—"}${a.notes ? `, notes: ${a.notes}` : ""} (rows ${a.sourceRows.join(", ")})`,
    );
  }
  console.log(`\nMembers referenced: ${plan.memberNames.join(", ") || "—"}`);
  if (plan.warnings.length) {
    console.log(`\nClean-up notes (${plan.warnings.length}):`);
    for (const w of plan.warnings) console.log(`  ! ${w}`);
  }

  if (dryRun) {
    console.log("\nDry run — nothing written. Re-run without --dry-run to import.\n");
    return;
  }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local");
  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const must = <T>(r: { data: T; error: { message: string } | null }, what: string): T => {
    if (r.error) throw new Error(`${what}: ${r.error.message}`);
    return r.data;
  };

  // Members
  const existing = must(await sb.from("members").select("id, name"), "load members") as { id: string; name: string }[];
  const memberId = new Map(existing.map((m) => [m.name.toLowerCase(), m.id]));
  const newNames = plan.memberNames.filter((n) => !memberId.has(n.toLowerCase()));
  if (newNames.length) {
    const created = must(
      await sb.from("members").insert(newNames.map((name) => ({ name }))).select("id, name"),
      "create members",
    ) as { id: string; name: string }[];
    for (const m of created) memberId.set(m.name.toLowerCase(), m.id);
    console.log(`\nCreated members: ${newNames.join(", ")}`);
  }

  // Subscriptions
  const existingSubs = must(
    await sb.from("subscriptions").select("id, tool, plan_name"),
    "load subscriptions",
  ) as { id: string; tool: string; plan_name: string }[];
  const subId = new Map<string, string>();
  for (const s of plan.subscriptions) {
    const row = {
      tool: s.tool,
      plan_name: s.planName,
      cost: s.costUsd,
      currency: "USD", // the CSV has no currency column; change it in the app if a plan is in rupees
      billing_cycle: "monthly",
      renewal_date: s.renewalDate,
      auto_renew: s.autoRenew,
      card_name: s.cardName,
      pending_invoice: s.pendingInvoiceUsd,
      notes: s.notes,
    };
    const match = existingSubs.find((e) => e.tool === s.tool && e.plan_name === s.planName);
    if (match) {
      must(await sb.from("subscriptions").update(row).eq("id", match.id), `update subscription ${s.planName}`);
      subId.set(s.key, match.id);
    } else {
      const created = must(
        await sb.from("subscriptions").insert(row).select("id").single(),
        `create subscription ${s.planName}`,
      ) as { id: string };
      subId.set(s.key, created.id);
    }
  }

  // Accounts
  const before = must(await sb.from("accounts").select("tool, email"), "load accounts") as { tool: string; email: string }[];
  const existed = new Set(before.map((a) => `${a.tool}:${a.email}`));
  const upserted = must(
    await sb
      .from("accounts")
      .upsert(
        plan.accounts.map((a) => ({
          tool: a.tool,
          email: a.email,
          subscription_id: subId.get(a.subscriptionKey) ?? null,
          condition: a.condition,
          reset_weekday: a.resetWeekday,
          reset_time: a.resetTime,
          notes: a.notes,
        })),
        { onConflict: "tool,email" },
      )
      .select("id, tool, email"),
    "upsert accounts",
  ) as { id: string; tool: string; email: string }[];
  const accountId = new Map(upserted.map((a) => [`${a.tool}:${a.email}`, a.id]));

  // Assignments
  const assignments = plan.accounts.flatMap((a) =>
    a.members.map((name) => ({ account_id: accountId.get(`${a.tool}:${a.email}`)!, member_id: memberId.get(name.toLowerCase())! })),
  );
  if (assignments.length) {
    must(
      await sb.from("account_members").upsert(assignments, { onConflict: "account_id,member_id", ignoreDuplicates: true }),
      "assign members",
    );
  }

  // Activity log: one "create" per newly imported account.
  const fresh = upserted.filter((a) => !existed.has(`${a.tool}:${a.email}`));
  if (fresh.length) {
    must(
      await sb.from("activity_log").insert(
        fresh.map((a) => ({ account_id: a.id, member_id: null, action: "create", details: { source: "sheet import" } })),
      ),
      "log imports",
    );
  }

  console.log(
    `\nImported: ${plan.subscriptions.length} subscriptions, ${upserted.length} accounts (${fresh.length} new), ${assignments.length} assignments.\n`,
  );
}

main().catch((err) => {
  console.error(`\nSeed failed: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
