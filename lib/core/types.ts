// Types shared by the app: people and access.

export interface MemberRow {
  id: string;
  name: string;
  email: string | null; // Sign-in email (Google or email+password; hidden from non-admins)
  is_admin: boolean; // can add members and grant/remove access
  is_active: boolean;
  can_tracker?: boolean; // may use the account tracker (default true)
  created_at: string;
}

/** A person as the admin panel sees them. */
export interface AdminMember extends MemberRow {
  accountCount: number; // accounts assigned to them
  lastChangeAt: string | null; // the last change they made in the tool
  lastSignInAt: string | null; // from Google sign-in
  hasSignedIn: boolean;
  hasPassword?: boolean; // whether an email+password credential is set
}

export interface AdminMembersResponse {
  me: { id: string; name: string; email: string };
  members: AdminMember[];
}
