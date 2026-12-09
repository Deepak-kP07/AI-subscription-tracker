import { NoAccess } from "@/components/core/no-access";
import { ProfilePage } from "@/components/core/profile-page";
import { TrackerProfileSection } from "@/components/tracker/profile-section";
import { currentMember } from "@/lib/core/auth";
import { canUse } from "@/lib/core/modules";

export async function ProfileRoot({ memberId }: { memberId: string | null }) {
  const me = await currentMember().catch(() => null);
  if (!me) return <NoAccess known={false} />;
  const viewer = { id: me.id, name: me.name, email: me.email, is_admin: me.is_admin };
  return (
    <ProfilePage memberId={memberId} viewer={viewer}>
      {canUse(me, "tracker") && (memberId === null || memberId === me.id || me.is_admin) && (
        <TrackerProfileSection memberId={memberId ?? me.id} own={memberId === null || memberId === me.id} />
      )}
    </ProfilePage>
  );
}
