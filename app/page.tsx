import { redirect } from "next/navigation";
import { NoAccess } from "@/components/core/no-access";
import { currentMember } from "@/lib/core/auth";
import { homeFor } from "@/lib/core/modules";

export const dynamic = "force-dynamic";

export default async function Home() {
  const me = await currentMember().catch(() => null);
  const home = me ? homeFor(me) : null;
  if (home) redirect(home);
  return <NoAccess known={!!me} />;
}
