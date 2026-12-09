import { describe, expect, it } from "vitest";
import { googleEmailFromClaims } from "@/lib/core/auth-claims";

const google = { app_metadata: { provider: "google" }, user_metadata: { email_verified: true } };

describe("googleEmailFromClaims", () => {
  it("returns the lowercased Google email", () => {
    expect(googleEmailFromClaims({ ...google, email: "  Deepak@Example.com " })).toBe("deepak@example.com");
  });
  it("rejects non-Google sessions", () => {
    expect(googleEmailFromClaims({ email: "a@b.co", app_metadata: { provider: "email" } })).toBeNull();
    expect(googleEmailFromClaims({ email: "a@b.co", app_metadata: {} })).toBeNull();
    expect(googleEmailFromClaims({ email: "a@b.co" })).toBeNull();
  });
  it("rejects an explicitly unverified email, accepts a missing flag", () => {
    expect(googleEmailFromClaims({ ...google, email: "a@b.co", user_metadata: { email_verified: false } })).toBeNull();
    expect(googleEmailFromClaims({ email: "a@b.co", app_metadata: { provider: "google" } })).toBe("a@b.co");
  });
  it("rejects missing or malformed emails and junk input", () => {
    expect(googleEmailFromClaims({ ...google })).toBeNull();
    expect(googleEmailFromClaims({ ...google, email: "not-an-email" })).toBeNull();
    expect(googleEmailFromClaims({ ...google, email: 42 })).toBeNull();
    expect(googleEmailFromClaims(null)).toBeNull();
    expect(googleEmailFromClaims("x")).toBeNull();
  });
});
