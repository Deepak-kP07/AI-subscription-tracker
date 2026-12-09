import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TrackerRoot } from "@/app/compose/tracker-root";
import { currentMember } from "@/lib/core/auth";
import { canUse } from "@/lib/core/modules";

export const metadata: Metadata = { title: "AI Account Tracker", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function TrackerPage() {
  // Someone without tracker access goes back to the front door, which sends them to what they can use.
  const me = await currentMember().catch(() => null);
  if (me && !canUse(me, "tracker")) redirect("/");
  return <TrackerRoot />;
}
