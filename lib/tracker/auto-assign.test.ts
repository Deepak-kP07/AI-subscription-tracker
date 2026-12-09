import { describe, expect, it } from "vitest";
import { describeActivity } from "@/lib/tracker/activity";
import { staleMemberships, type AccountState, type Membership } from "@/lib/tracker/auto-assign";

const now = new Date("2026-11-23T12:00:00Z");
const ago = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
const m = (member_id: string, assigned: number, reported: number | null, account_id = "a1"): Membership => ({
  account_id,
  member_id,
  assigned_at: ago(assigned),
  last_report_at: reported === null ? null : ago(reported),
});

describe("auto-assign: who comes off an account", () => {
  const busyElsewhere = new Map([["deepak", ago(0.1)]]);
  const none = new Map<string, AccountState>();
  it("someone whose Claude Code stopped reporting this account for the window", () => {
    expect(staleMemberships([m("deepak", 100, 30)], busyElsewhere, none, now, 24)).toHaveLength(1);
    expect(staleMemberships([m("deepak", 100, 3)], busyElsewhere, none, now, 24)).toHaveLength(0);
  });
  it("someone put here by hand who is busy on another account (moved)", () => {
    expect(staleMemberships([m("deepak", 48, null)], busyElsewhere, none, now, 24)).toHaveLength(1);
  });
  it("gives someone just put on an account time to start using it", () => {
    expect(staleMemberships([m("deepak", 2, null)], busyElsewhere, none, now, 24)).toHaveLength(0);
  });
  it("never touches people without automatic usage", () => {
    expect(staleMemberships([m("komal", 500, null)], busyElsewhere, none, now, 24)).toHaveLength(0);
  });
  it("a person who stopped reporting altogether keeps hand-made assignments", () => {
    expect(staleMemberships([m("rudra", 500, null)], new Map([["rudra", ago(200)]]), none, now, 24)).toHaveLength(0);
  });
  it("not while the account is exhausted: they're waiting for the reset", () => {
    const exhausted = new Map<string, AccountState>([["a1", { exhausted: true, lastReset: new Date(ago(150)) }]]);
    expect(staleMemberships([m("deepak", 100, 30)], busyElsewhere, exhausted, now, 24)).toHaveLength(0);
    expect(staleMemberships([m("deepak", 100, null)], busyElsewhere, exhausted, now, 24)).toHaveLength(0);
  });
  it("after a reset, they get the window again to come back", () => {
    const justReset = new Map<string, AccountState>([["a1", { exhausted: false, lastReset: new Date(ago(5)) }]]);
    expect(staleMemberships([m("deepak", 300, 100)], busyElsewhere, justReset, now, 24)).toHaveLength(0);
    const resetLongAgo = new Map<string, AccountState>([["a1", { exhausted: false, lastReset: new Date(ago(30)) }]]);
    expect(staleMemberships([m("deepak", 300, 100)], busyElsewhere, resetLongAgo, now, 24)).toHaveLength(1);
  });
  it("0 hours turns it off", () => {
    expect(staleMemberships([m("deepak", 100, 30)], busyElsewhere, none, now, 0)).toHaveLength(0);
  });
});

describe("auto-assign in Activity", () => {
  const base = { id: 1, account_id: "a1", member_id: "m1", member_name: "Deepak", account_email: "claude5@example.com", created_at: now.toISOString() };
  it("says why someone was put on or taken off", () => {
    expect(describeActivity({ ...base, action: "assign", details: { member_name: "Deepak", auto: true } } as never)).toBe("Deepak put on claude5@example.com: their Claude Code is using it");
    expect(describeActivity({ ...base, action: "unassign", details: { member_name: "Deepak", auto: true, reason: "moved", hours: 24 } } as never)).toBe(
      "Deepak taken off claude5@example.com: their Claude Code is using another account",
    );
    expect(describeActivity({ ...base, action: "unassign", details: { member_name: "Deepak", auto: true, reason: "stopped", hours: 24 } } as never)).toBe(
      "Deepak taken off claude5@example.com: no Claude Code report on it for 24 h",
    );
  });
});
