// Profile pictures: what an uploaded picture must look like, and initials for when there is none. Pure.

export const AVATAR_MAX_BYTES = 80_000; // the browser shrinks the photo to about 10 KB before sending

/** Accepts only a small JPEG / PNG / WebP data URL. Returns the image type and bytes, or an error message. */
export function parseAvatarDataUrl(value: unknown): { ok: true; type: string; base64: string } | { ok: false; error: string } {
  if (typeof value !== "string") return { ok: false, error: "No picture was sent" };
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!m) return { ok: false, error: "The picture must be a JPEG, PNG or WebP image" };
  const bytes = Math.floor((m[2].length * 3) / 4);
  if (bytes > AVATAR_MAX_BYTES) return { ok: false, error: "That picture is too large — choose a smaller one" };
  return { ok: true, type: m[1], base64: m[2] };
}

/** Only https pictures from Google's own image host are saved from a sign-in. */
export function safeGoogleAvatarUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 600) return null;
  try {
    const u = new URL(value);
    return u.protocol === "https:" && /(^|\.)googleusercontent\.com$/.test(u.hostname) ? u.toString() : null;
  } catch {
    return null;
  }
}

/** "Komal Reddy" -> "KR", "Deepak" -> "D". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts[parts.length - 1][0] ?? "") : "")).toUpperCase() || "?";
}

/** A steady colour per person, so the same name always gets the same circle. */
export function avatarHue(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360;
  return h;
}
