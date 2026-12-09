import { describe, expect, it } from "vitest";
import { AVATAR_MAX_BYTES, initials, parseAvatarDataUrl, safeGoogleAvatarUrl } from "./avatar";

describe("profile pictures", () => {
  it("accepts a small JPEG, PNG or WebP data URL", () => {
    expect(parseAvatarDataUrl("data:image/jpeg;base64,/9j/4AAQ")).toEqual({ ok: true, type: "image/jpeg", base64: "/9j/4AAQ" });
    expect(parseAvatarDataUrl("data:image/png;base64,iVBORw0KGgo=").ok).toBe(true);
  });
  it("refuses anything else", () => {
    expect(parseAvatarDataUrl(null).ok).toBe(false);
    expect(parseAvatarDataUrl("https://example.com/a.jpg").ok).toBe(false);
    expect(parseAvatarDataUrl("data:image/svg+xml;base64,PHN2Zz4=").ok).toBe(false); // SVG can carry scripts
    expect(parseAvatarDataUrl("data:text/html;base64,PGI+").ok).toBe(false);
    expect(parseAvatarDataUrl('data:image/jpeg;base64,AAAA" onerror="x').ok).toBe(false);
    expect(parseAvatarDataUrl("data:image/jpeg;base64," + "A".repeat(Math.ceil((AVATAR_MAX_BYTES * 4) / 3) + 8)).ok).toBe(false);
  });
  it("only keeps Google-hosted https pictures from a sign-in", () => {
    expect(safeGoogleAvatarUrl("https://lh3.googleusercontent.com/a/abc=s96-c")).toBe("https://lh3.googleusercontent.com/a/abc=s96-c");
    expect(safeGoogleAvatarUrl("http://lh3.googleusercontent.com/a/abc")).toBeNull();
    expect(safeGoogleAvatarUrl("https://evil.example/googleusercontent.com/a.png")).toBeNull();
    expect(safeGoogleAvatarUrl("https://googleusercontent.com.evil.example/a.png")).toBeNull();
    expect(safeGoogleAvatarUrl(undefined)).toBeNull();
  });
  it("makes initials", () => {
    expect([initials("Komal Reddy"), initials("Deepak"), initials("  a b c "), initials("")]).toEqual(["KR", "D", "AC", "?"]);
  });
});
