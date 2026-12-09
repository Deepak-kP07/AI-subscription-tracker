import { describe, expect, it } from "vitest";
import { isChunkLoadError } from "@/lib/core/chunk-reload";

describe("isChunkLoadError", () => {
  it("recognises webpack, Next, Chrome, Firefox and Safari wording", () => {
    expect(isChunkLoadError(Object.assign(new Error("Loading chunk 2733 failed."), { name: "ChunkLoadError" }))).toBe(true);
    expect(isChunkLoadError(new Error("Loading CSS chunk 12 failed."))).toBe(true);
    expect(isChunkLoadError(new TypeError("Failed to fetch dynamically imported module: https://x/_next/a.js"))).toBe(true);
    expect(isChunkLoadError(new TypeError("error loading dynamically imported module"))).toBe(true);
    expect(isChunkLoadError(new TypeError("Importing a module script failed."))).toBe(true);
  });
  it("leaves ordinary bugs alone", () => {
    expect(isChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'calls')"))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
    expect(isChunkLoadError("Loading chunk")).toBe(false);
  });
});
