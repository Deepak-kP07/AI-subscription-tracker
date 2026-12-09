import type { Metadata } from "next";
import { AdminRoot } from "@/app/admin/admin-root";

export const metadata: Metadata = { title: "Admin panel", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default function AdminPage() {
  return <AdminRoot />;
}
