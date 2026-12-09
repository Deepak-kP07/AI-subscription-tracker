import { describe, expect, it } from "vitest";
import { ACTIVITY_GROUPS, describeActivity, redactActivityDetails } from "@/lib/tracker/activity";
import { inviteMailto, inviteMessage, inviteSubject } from "@/lib/core/invite";
import { checkMemberChange, memberStatus } from "@/lib/core/members";
import type { ActivityEntry } from "@/lib/tracker/types";

describe("memberStatus", () => {
  it("inactive wins, then no email, then invited vs active", () => {
    expect(memberStatus({ email: "a@x.com", is_active: false }, true)).toBe("inactive");
    expect(memberStatus({ email: null, is_active: true }, false)).toBe("no_access");
    expect(memberStatus({ email: "a@x.com", is_active: true }, false)).toBe("invited");
    expect(memberStatus({ email: "a@x.com", is_active: true }, true)).toBe("active");
    expect(memberStatus({ email: null, is_active: false }, false)).toBe("inactive");
  });
});

describe("checkMemberChange (an admin can't lock themselves out)", () => {
  const me = { id: "me", email: "me@x.com" };
  it("lets an admin change anyone else", () => {
    expect(checkMemberChange(me, "other", { is_active: false, is_admin: false, email: null })).toBeNull();
  });
  it("blocks deactivating yourself, removing your own admin role, or changing your own email", () => {
    expect(checkMemberChange(me, "me", { is_active: false })).toMatch(/deactivate yourself/);
    expect(checkMemberChange(me, "me", { is_admin: false })).toMatch(/own admin role/);
    expect(checkMemberChange(me, "me", { email: "new@x.com" })).toMatch(/own sign-in email/);
    expect(checkMemberChange(me, "me", { email: null })).toMatch(/own sign-in email/);
  });
  it("still lets you rename yourself, stay admin or stay active, and re-save the same email", () => {
    expect(checkMemberChange(me, "me", { name: "New Name" })).toBeNull();
    expect(checkMemberChange(me, "me", { is_admin: true, is_active: true })).toBeNull();
    expect(checkMemberChange(me, "me", { email: "me@x.com" })).toBeNull();
  });
});

describe("invite message", () => {
  const input = { name: "Komal Sharma", email: "komal@gmail.com", appUrl: "https://tracker.example.com" };
  it("tells them where to go and which Google account to use", () => {
    const m = inviteMessage(input);
    expect(m).toContain("Hi Komal,");
    expect(m).toContain("https://tracker.example.com");
    expect(m).toContain("komal@gmail.com");
    expect(m).toContain("Continue with Google");
    expect(m).toContain("Set up auto usage");
  });
  it("builds a mailto link with the subject and body encoded", () => {
    const link = inviteMailto(input);
    expect(link.startsWith("mailto:komal%40gmail.com?subject=")).toBe(true);
    expect(decodeURIComponent(link.split("body=")[1])).toBe(inviteMessage(input));
  });
  it("copes with a blank name", () => {
    expect(inviteMessage({ ...input, name: "  " })).toContain("Hi there,");
  });
  it("includes tracker details and optional contact email", () => {
    const m = inviteMessage({ ...input, modules: ["tracker"], contactEmail: "admin@example.com" });
    expect(m).toContain("AI Account Tracker");
    expect(m).not.toContain("You're also an admin");
    expect(m).toContain("admin@example.com");
  });
  it("tells admins they are admins", () => {
    expect(inviteMessage({ ...input, modules: ["tracker"], isAdmin: true })).toContain("You're also an admin");
  });
  it("builds a clean invite subject", () => {
    expect(inviteSubject({ modules: ["tracker"] })).toBe("You're invited to AI Account Tracker");
    expect(inviteSubject()).toBe("You're invited to AI Account Tracker");
  });
});

const entry = (over: Partial<ActivityEntry>): ActivityEntry => ({
  id: 1,
  account_id: null,
  member_id: "m1",
  action: "member_edit",
  details: {},
  created_at: "2026-11-11T10:00:00Z",
  member_name: "Deepak",
  account_email: null,
  account_tool: null,
  ...over,
});

describe("activity wording for people and access", () => {
  const edit = (before: object, after: object) =>
    describeActivity(entry({ details: { member_name: "Komal", before, after } }));
  it("says what changed in plain words", () => {
    expect(edit({}, { is_admin: true })).toBe("Deepak made Komal an admin");
    expect(edit({}, { is_admin: false })).toBe("Deepak removed admin from Komal");
    expect(edit({}, { is_active: false })).toBe("Deepak deactivated Komal");
    expect(edit({}, { is_active: true })).toBe("Deepak reactivated Komal");
    expect(edit({}, { email: "k@x.com" })).toBe("Deepak set Komal's sign-in email");
    expect(edit({}, { email: null })).toBe("Deepak cleared Komal's sign-in email");
    expect(edit({ name: "Komal S" }, { name: "Komal" })).toBe("Deepak renamed Komal S to Komal");
    expect(edit({}, { is_admin: true, is_active: true })).toBe("Deepak made Komal an admin, reactivated Komal");
  });
  it("describes an invite", () => {
    expect(describeActivity(entry({ action: "member_create", details: { member_name: "Komal", is_admin: true } }))).toBe(
      "Deepak added Komal as an admin",
    );
    expect(describeActivity(entry({ action: "member_create", details: { member_name: "Komal" } }))).toBe("Deepak added Komal");
  });
});

describe("redactActivityDetails", () => {
  const withEmails = {
    action: "member_edit",
    details: { member_name: "Komal", before: { email: "old@x.com", name: "K" }, after: { email: "new@x.com", is_admin: true }, email: "top@x.com" },
  };
  it("removes sign-in emails from people-related entries", () => {
    const out = redactActivityDetails(withEmails);
    expect(JSON.stringify(out)).not.toContain("@x.com");
    expect(out.details.member_name).toBe("Komal");
    expect((out.details.after as Record<string, unknown>).is_admin).toBe(true);
  });
  it("leaves other entries untouched", () => {
    const usage = { action: "usage_update", details: { old: 1, new: 2 } };
    expect(redactActivityDetails(usage)).toBe(usage);
  });
});

describe("activity groups", () => {
  it("never share an action between groups, and 'all' is empty", () => {
    expect(ACTIVITY_GROUPS[0]).toMatchObject({ value: "all", actions: [] });
    const all = ACTIVITY_GROUPS.flatMap((g) => g.actions);
    expect(new Set(all).size).toBe(all.length);
  });
});
