import type { Metadata } from "next";
import { ProfileRoot } from "@/app/profile/profile-root";

export const metadata: Metadata = { title: "My profile", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default function MyProfilePage() {
  return <ProfileRoot memberId={null} />;
}
