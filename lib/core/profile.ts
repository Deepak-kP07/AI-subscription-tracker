import "server-only";
import { modulesFor } from "@/lib/core/modules";
import { db } from "@/lib/core/supabase";
import type { MemberRow } from "@/lib/core/types";
import type { ProfileResponse } from "@/lib/core/profile-types";

/** A person's profile as `viewer` may see it. Only own profile or admins see email. */
export async function loadProfile(viewer: MemberRow, person: MemberRow): Promise<ProfileResponse> {
  const isMe = viewer.id === person.id;
  const full = isMe || viewer.is_admin;
  const pic = await db().from("member_profiles").select("updated_at, avatar").eq("member_id", person.id).maybeSingle();
  return {
    member: { id: person.id, name: person.name, email: full ? person.email : null, isAdmin: person.is_admin, isActive: person.is_active },
    isMe,
    full,
    modules: modulesFor(person).map((m) => m.id),
    avatarVersion: pic.error ? null : ((pic.data?.updated_at as string | undefined) ?? null),
    hasOwnPicture: !pic.error && !!pic.data?.avatar,
  };
}
