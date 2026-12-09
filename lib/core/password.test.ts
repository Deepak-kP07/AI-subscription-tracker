import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/core/password";

describe("password hashing", () => {
  it("hashes with a random salt and verifies matching passwords", () => {
    const h1 = hashPassword("Secret123!");
    const h2 = hashPassword("Secret123!");
    expect(h1).not.toBe(h2);
    expect(h1.startsWith("scrypt:")).toBe(true);
    expect(verifyPassword("Secret123!", h1)).toBe(true);
    expect(verifyPassword("Secret123!", h2)).toBe(true);
    expect(verifyPassword("wrong", h1)).toBe(false);
  });

  it("rejects malformed stored hashes", () => {
    expect(verifyPassword("abc", "")).toBe(false);
    expect(verifyPassword("abc", "plain:abc:123")).toBe(false);
    expect(verifyPassword("abc", "scrypt:salt:short")).toBe(false);
  });
});
