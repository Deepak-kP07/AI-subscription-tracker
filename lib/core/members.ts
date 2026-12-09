// Pure helpers for member data. No server-only imports, so they are unit-testable.

/** Non-admins must not see other people's sign-in emails; they keep their own. */
export function redactMemberEmails<T extends { id: string; email: string | null }>(
  members: T[],
  viewer: { id: string; is_admin: boolean },
): T[] {
  if (viewer.is_admin) return members;
  return members.map((m) => (m.id === viewer.id || m.email === null ? m : { ...m, email: null }));
}

/**
 * Where a person stands, as shown in the admin panel:
 *  - no_access: no Google email on file, so they can't sign in
 *  - inactive:  switched off
 *  - invited:   has an email and is active, but has never signed in
 *  - active:    has signed in at least once
 */
export type MemberStatus = "active" | "invited" | "inactive" | "no_access";

export function memberStatus(m: { email: string | null; is_active: boolean }, hasSignedIn: boolean): MemberStatus {
  if (!m.is_active) return "inactive";
  if (!m.email) return "no_access";
  return hasSignedIn ? "active" : "invited";
}

export interface MemberUpdate {
  name?: string;
  is_active?: boolean;
  email?: string | null;
  is_admin?: boolean;
  can_tracker?: boolean;
}

/**
 * Stops an admin from locking themselves out. Since only an admin can change anyone, and nobody can
 * demote or switch off themselves, there is always at least one working admin.
 * Returns an error message, or null when the change is fine.
 */
export function checkMemberChange(
  actor: { id: string; email: string },
  targetId: string,
  update: MemberUpdate,
): string | null {
  if (targetId !== actor.id) return null;
  if (update.is_active === false) return "You can't deactivate yourself — ask another admin to do it";
  if (update.is_admin === false) return "You can't remove your own admin role — ask another admin to do it";
  if (update.email !== undefined && update.email !== actor.email) {
    return "You can't change your own sign-in email — ask another admin to do it";
  }
  return null;
}
