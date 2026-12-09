// Edge-safe signed session cookie for email/password sign-in (Web Crypto HMAC-SHA256).

export const SESSION_COOKIE = "ai_tracker_session";
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days

export interface SessionPayload {
  sub: string;
  email: string;
  exp: number;
}

function sessionSecret(): string | null {
  return (
    process.env.AUTH_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    null
  );
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str: string): Uint8Array | null {
  try {
    const pad = str.length % 4 === 0 ? "" : "=".repeat(4 - (str.length % 4));
    const bin = atob(str.replace(/-/g, "+").replace(/_/g, "/") + pad);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  const raw = new TextEncoder().encode(secret);
  return crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function signSessionToken(
  input: { memberId: string; email: string },
  nowSec = Math.floor(Date.now() / 1000),
): Promise<string> {
  const secret = sessionSecret();
  if (!secret) throw new Error("AUTH_SECRET or SUPABASE_SERVICE_ROLE_KEY must be set to sign sessions");
  const payload: SessionPayload = { sub: input.memberId, email: input.email, exp: nowSec + SESSION_TTL_SECONDS };
  const encoded = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await hmacKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(encoded));
  return `${encoded}.${toBase64Url(new Uint8Array(sig))}`;
}

export async function verifySessionToken(
  token: string | undefined,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<SessionPayload | null> {
  if (!token) return null;
  const secret = sessionSecret();
  if (!secret) return null;
  const dot = token.indexOf(".");
  if (dot <= 0 || dot === token.length - 1) return null;
  const encoded = token.slice(0, dot);
  const sigBytes = fromBase64Url(token.slice(dot + 1));
  if (!sigBytes) return null;
  try {
    const key = await hmacKey(secret);
    const ok = await crypto.subtle.verify("HMAC", key, new Uint8Array(sigBytes), new TextEncoder().encode(encoded));
    if (!ok) return null;
    const rawJson = fromBase64Url(encoded);
    if (!rawJson) return null;
    const parsed = JSON.parse(new TextDecoder().decode(rawJson)) as Partial<SessionPayload>;
    if (typeof parsed.sub !== "string" || typeof parsed.email !== "string" || typeof parsed.exp !== "number") return null;
    if (parsed.exp <= nowSec) return null;
    return { sub: parsed.sub, email: parsed.email, exp: parsed.exp };
  } catch {
    return null;
  }
}
