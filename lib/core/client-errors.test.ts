import { describe, expect, it } from "vitest";
import { describeClientError } from "@/lib/core/client-errors";

describe("describeClientError", () => {
  const at = new Date("2026-12-01T11:05:00Z");
  it("names the error, keeps the digest, and marks a failed code load as chunk", () => {
    const crash = Object.assign(new TypeError("Cannot read properties of undefined (reading 'map')"), { digest: "123" });
    expect(describeClientError(crash, at)).toMatchObject({ kind: "crash", message: "TypeError: Cannot read properties of undefined (reading 'map') (digest 123)", happenedAt: "2026-12-01T11:05:00.000Z" });
    const chunk = Object.assign(new Error("Loading chunk 812 failed."), { name: "ChunkLoadError" });
    expect(describeClientError(chunk, at).kind).toBe("chunk");
  });
  it("copes with things that aren't errors, and keeps it short", () => {
    expect(describeClientError("boom", at).message).toBe("Error: boom");
    expect(describeClientError(new Error("x".repeat(5000)), at).message.length).toBe(1000);
  });
});
