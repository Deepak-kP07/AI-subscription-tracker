// Pure helpers for reading a verified Supabase JWT. Edge-safe (no Node / next imports).

export interface AuthClaims {
  email?: unknown;
  app_metadata?: { provider?: unknown } | null;
  user_metadata?: { email_verified?: unknown } | null;
}

/**
 * The Google account email from verified claims, lowercased — or null if the session
 * did not come from Google (e.g. someone signed up with email + password on the project).
 */
export function googleEmailFromClaims(claims: unknown): string | null {
  if (!claims || typeof claims !== "object") return null;
  const c = claims as AuthClaims;
  if (c.app_metadata?.provider !== "google") return null;
  if (c.user_metadata?.email_verified === false) return null;
  if (typeof c.email !== "string") return null;
  const email = c.email.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}
