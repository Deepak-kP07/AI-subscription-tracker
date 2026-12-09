import { describe, expect, it } from "vitest";
import { redactMemberEmails } from "@/lib/core/members";

const members = [
  { id: "a", name: "Admin", email: "admin@x.com", is_admin: true },
  { id: "b", name: "Komal", email: "komal@x.com", is_admin: false },
  { id: "c", name: "New", email: null, is_admin: false },
];

describe("redactMemberEmails", () => {
  it("admins see every email", () => {
    expect(redactMemberEmails(members, { id: "a", is_admin: true })).toEqual(members);
  });
  it("non-admins see only their own email", () => {
    const out = redactMemberEmails(members, { id: "b", is_admin: false });
    expect(out.map((m) => m.email)).toEqual([null, "komal@x.com", null]);
  });
  it("keeps every other field and does not mutate the input", () => {
    const out = redactMemberEmails(members, { id: "b", is_admin: false });
    expect(out.map((m) => m.name)).toEqual(["Admin", "Komal", "New"]);
    expect(out[0].is_admin).toBe(true);
    expect(members[0].email).toBe("admin@x.com");
  });
});
