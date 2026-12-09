"use client";

import { AdminPanel } from "@/components/core/admin/admin-panel";
import { trackerAdminTabs } from "@/components/tracker/admin/tabs";

export function AdminRoot() {
  return <AdminPanel tabs={trackerAdminTabs} homeHref="/tracker" />;
}
