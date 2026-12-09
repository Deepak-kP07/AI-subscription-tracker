// The message an admin sends to someone they have just added.
// Pure, so it can be tested.
import { MODULES, type ModuleId } from "@/lib/core/modules";

export const APP_NAME = "AI Account Tracker";

/** Optional admin contact email shown on login/invite screens (from ACCESS_EMAIL / NEXT_PUBLIC_ACCESS_EMAIL). */
export const ACCESS_EMAIL = process.env.ACCESS_EMAIL?.trim() || process.env.NEXT_PUBLIC_ACCESS_EMAIL?.trim() || "";

export interface InviteInput {
  name: string;
  email: string;
  appUrl: string;
  modules?: ModuleId[];
  isAdmin?: boolean;
  contactEmail?: string;
}

const chosen = (ids: ModuleId[] = []) => MODULES.filter((m) => ids.includes(m.id));

export function inviteSubject(input?: Pick<InviteInput, "modules">): string {
  const mods = chosen(input?.modules);
  return mods.length === 1 ? `You're invited to ${APP_NAME}` : `You're invited to ${APP_NAME}`;
}

export function inviteMessage({ name, email, appUrl, modules, isAdmin, contactEmail }: InviteInput): string {
  const first = name.trim().split(/\s+/)[0] || "there";
  const mods = chosen(modules);
  const support = contactEmail ?? ACCESS_EMAIL;
  const tools =
    mods.length === 0
      ? [`You've been invited to ${APP_NAME} to manage and track shared AI accounts.`]
      : [
          `You've been invited to ${APP_NAME}:`,
          ...mods.map((m) => `• ${m.label} — ${m.pitch}`),
        ];
  return [
    `Hi ${first},`,
    "",
    ...tools,
    ...(isAdmin ? ["", "You're also an admin: you can invite people, manage subscriptions, and configure tracker settings in the Admin panel."] : []),
    "",
    "How to sign in:",
    `1. Open ${appUrl}`,
    `2. Sign in with your email (${email}) and password, OR tap “Continue with Google”`,
    "",
    `${APP_NAME} is invite only, so only your invited email will work.`,
    "",
    "Once signed in, if you use Claude Code, open “Set up auto usage” from the board or your profile to copy the one-line terminal command so your usage updates automatically.",
    "",
    support
      ? `If it doesn't let you in, reply to this message or write to ${support}.`
      : "If it doesn't let you in, reply to this message or ask your workspace admin.",
  ].join("\n");
}

/** A mailto: link that opens the admin's email app with the invite filled in. */
export function inviteMailto(input: InviteInput): string {
  return `mailto:${encodeURIComponent(input.email)}?subject=${encodeURIComponent(inviteSubject(input))}&body=${encodeURIComponent(inviteMessage(input))}`;
}
