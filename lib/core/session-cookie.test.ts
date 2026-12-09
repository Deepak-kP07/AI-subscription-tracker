import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { signSessionToken, verifySessionToken } from "@/lib/core/session-cookie";

describe("session cookie signing", () => {
  const prev = process.env.AUTH_SECRET;
  beforeEach(() => {
    process.env.AUTH_SECRET = "test-secret-key-for-vitest";
  });
  afterEach(() => {
    if (prev === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prev;
  });

  it("signs and verifies a valid session token", async () => {
    const tok = await signSessionToken({ memberId: "m1", email: "a@b.com" }, 1000);
    await expect(verifySessionToken(tok, 1500)).resolves.toEqual({ sub: "m1", email: "a@b.com", exp: 1000 + 30 * 24 * 60 * 60 });
  });

  it("rejects tampered, malformed, or expired tokens", async () => {
    const tok = await signSessionToken({ memberId: "m1", email: "a@b.com" }, 1000);
    await expect(verifySessionToken(tok + "x", 1500)).resolves.toBeNull();
    await expect(verifySessionToken("bad", 1500)).resolves.toBeNull();
    await expect(verifySessionToken(tok, 1000 + 30 * 24 * 60 * 60 + 1)).resolves.toBeNull();
  });
});
