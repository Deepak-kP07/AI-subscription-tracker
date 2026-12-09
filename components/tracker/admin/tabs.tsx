"use client";

import { ActivityIcon, ArchiveIcon, BellRingIcon, GaugeIcon } from "lucide-react";
import type { AdminTab } from "@/components/core/admin/admin-panel";
import { ActivityTab } from "@/components/tracker/admin/activity-tab";
import { ArchiveTab } from "@/components/tracker/admin/archive-tab";
import { AutoUsageTab } from "@/components/tracker/admin/auto-usage-tab";
import { SettingsTab } from "@/components/tracker/admin/settings-tab";

/** The account tracker's tabs in the admin panel. */
export const trackerAdminTabs: AdminTab[] = [
  { id: "settings", label: "Alert settings", group: "Account tracker", icon: BellRingIcon, render: () => <SettingsTab /> },
  { id: "activity", label: "Activity", group: "Account tracker", icon: ActivityIcon, render: ({ members }) => <ActivityTab members={members} /> },
  { id: "auto-usage", label: "Auto usage", group: "Account tracker", icon: GaugeIcon, render: ({ members }) => <AutoUsageTab members={members} /> },
  { id: "archive", label: "Archived & hidden", group: "Account tracker", icon: ArchiveIcon, render: () => <ArchiveTab /> },
];
