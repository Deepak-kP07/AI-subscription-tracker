"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  CopyIcon,
  MailIcon,
  MoreVerticalIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  ShieldCheckIcon,
  ShieldOffIcon,
  UserCheckIcon,
  UserXIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/core/avatar";
import { ConfirmDialog } from "@/components/core/admin/confirm-dialog";
import { SimpleSelect } from "@/components/core/simple-select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/core/client";
import { inviteMailto, inviteMessage } from "@/lib/core/invite";
import { memberStatus, type MemberStatus } from "@/lib/core/members";
import { canUse, MODULES, type ModuleId } from "@/lib/core/modules";
import { formatDateTime, formatRelative } from "@/lib/core/time";
import type { AdminMember, AdminMembersResponse } from "@/lib/core/types";
import { useAction } from "@/lib/core/use-action";
import { cn } from "@/lib/utils";

export const ADMIN_MEMBERS_KEY = ["admin", "members"] as const;

const STATUS: Record<MemberStatus, { label: string; hint: string; className: string }> = {
  active: { label: "Active", hint: "Has signed in", className: "tag-green" },
  invited: { label: "Invited", hint: "Has access, but hasn't signed in yet", className: "tag-amber" },
  inactive: { label: "Inactive", hint: "Switched off: can't sign in and isn't offered when assigning accounts", className: "bg-muted text-muted-foreground" },
  no_access: { label: "No sign-in", hint: "No Google email on file, so they can't sign in (can still be put on accounts)", className: "bg-muted text-muted-foreground ring-1 ring-border" },
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Invitee = { name: string; email: string; isAdmin: boolean; modules: ModuleId[] };
const invitee = (m: AdminMember): Invitee => ({
  name: m.name,
  email: m.email!,
  isAdmin: m.is_admin,
  modules: MODULES.filter((x) => canUse(m, x.id)).map((x) => x.id),
});

async function copyInvite(who: Invitee) {
  try {
    await navigator.clipboard.writeText(inviteMessage({ ...who, appUrl: window.location.origin }));
    toast.success(`Invite message for ${who.name} copied`);
  } catch {
    toast.error("Could not copy — use Show invite message and copy the text");
  }
}

/** Admin → People: invite team members, manage their Google sign-in emails, admin role, and active status. */
export function PeopleTab({ data }: { data: AdminMembersResponse }) {
  const { me, members } = data;
  const [search, setSearch] = useState("");
  const [show, setShow] = useState<"active" | "inactive" | "all">("active");
  const [editing, setEditing] = useState<AdminMember | "new" | null>(null);
  const [invited, setInvited] = useState<Invitee | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; description: string; confirmLabel: string; destructive: boolean; run: () => void } | null>(null);

  const memberPatch = useAction((v: { id: string; body: Record<string, unknown>; done: string }) => api(`/api/members/${v.id}`, { method: "PATCH", body: v.body }), {
    success: (v) => v.done,
    invalidate: [ADMIN_MEMBERS_KEY, ["core"]],
  });

  const needle = search.trim().toLowerCase();
  const list = members.filter((m) => {
    if (show !== "all" && m.is_active !== (show === "active")) return false;
    if (!needle) return true;
    return [m.name, m.email].some((v) => v?.toLowerCase().includes(needle));
  });

  const active = members.filter((m) => m.is_active);
  const counts: [string, number][] = [
    ["Active", active.length],
    ["Admins", active.filter((m) => m.is_admin).length],
    ["Waiting to sign in", active.filter((m) => memberStatus(m, m.hasSignedIn) === "invited").length],
    ["Inactive", members.length - active.length],
  ];

  const setActive = (m: AdminMember, on: boolean) => {
    const run = () => memberPatch.mutate({ id: m.id, body: { isActive: on }, done: on ? `${m.name} reactivated` : `${m.name} deactivated` });
    if (on) return run();
    setConfirm({
      title: `Deactivate ${m.name}?`,
      description: `${m.name} won't be able to sign in, and won't be offered when assigning accounts. Their history stays, and you can reactivate them any time.`,
      confirmLabel: "Deactivate",
      destructive: true,
      run,
    });
  };

  const actionsFor = (m: AdminMember) => {
    const isMe = m.id === me.id;
    return (
      <>
        {m.email && (
          <Button variant="ghost" size="icon-sm" title={`Copy invite message for ${m.name}`} aria-label={`Copy invite message for ${m.name}`} onClick={(e) => (e.stopPropagation(), void copyInvite(invitee(m)))}>
            <CopyIcon />
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${m.name}`} onClick={(e) => e.stopPropagation()} />}>
            <MoreVerticalIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuItem onClick={() => setEditing(m)}>
              <PencilIcon /> Edit details &amp; access
            </DropdownMenuItem>
            {m.email && (
              <>
                <DropdownMenuItem onClick={() => setInvited(invitee(m))}>
                  <MailIcon /> Show invite message
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => void copyInvite(invitee(m))}>
                  <CopyIcon /> Copy invite message
                </DropdownMenuItem>
              </>
            )}
            {!isMe && (
              <>
                <DropdownMenuSeparator />
                {m.is_admin ? (
                  <DropdownMenuItem
                    onClick={() =>
                      setConfirm({
                        title: `Remove admin from ${m.name}?`,
                        description: `${m.name} stays as a regular member but can no longer invite people or open this panel.`,
                        confirmLabel: "Remove admin",
                        destructive: true,
                        run: () => memberPatch.mutate({ id: m.id, body: { isAdmin: false }, done: `${m.name} is no longer an admin` }),
                      })
                    }
                  >
                    <ShieldOffIcon /> Remove admin
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem
                    onClick={() =>
                      setConfirm({
                        title: `Make ${m.name} an admin?`,
                        description: `${m.name} will be able to invite people, change access, manage billing plans, and use this admin panel.`,
                        confirmLabel: "Make admin",
                        destructive: false,
                        run: () => memberPatch.mutate({ id: m.id, body: { isAdmin: true }, done: `${m.name} is now an admin` }),
                      })
                    }
                  >
                    <ShieldCheckIcon /> Make admin
                  </DropdownMenuItem>
                )}
                {m.is_active ? (
                  <DropdownMenuItem onClick={() => setActive(m, false)}>
                    <UserXIcon /> Deactivate
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onClick={() => setActive(m, true)}>
                    <UserCheckIcon /> Reactivate
                  </DropdownMenuItem>
                )}
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </>
    );
  };

  const nameCell = (m: AdminMember, size: number) => (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar memberId={m.id} name={m.name} size={size} />
      <div className="grid min-w-0">
        <span className="flex flex-wrap items-center gap-1.5 font-medium">
          {m.name}
          {m.id === me.id && <span className="text-xs font-normal text-muted-foreground">(you)</span>}
          {m.is_admin && (
            <span className="inline-flex items-center gap-1 rounded-full bg-info-soft px-1.5 py-0.5 text-[11px] font-medium text-info">
              <ShieldCheckIcon className="size-3" /> Admin
            </span>
          )}
          {m.hasPassword && (
            <span className="inline-flex items-center rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
              Password
            </span>
          )}
        </span>
        <span className="truncate text-xs text-muted-foreground">{m.email ?? "No sign-in email"}</span>
      </div>
    </div>
  );

  const statusPill = (m: AdminMember) => {
    const st = STATUS[memberStatus(m, m.hasSignedIn)];
    return (
      <span title={st.hint} className={cn("rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", st.className)}>
        {st.label}
      </span>
    );
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2 text-sm">
        {counts.map(([label, n]) => (
          <span key={label} className="rounded-full border bg-card px-3 py-1">
            <span className="font-semibold tabular-nums">{n}</span> <span className="text-muted-foreground">{label}</span>
          </span>
        ))}
      </div>

      {invited && <InviteBox who={invited} onDismiss={() => setInvited(null)} />}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full min-w-0 sm:w-auto sm:max-w-xs sm:flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or email…" className="pl-8" aria-label="Search people" />
        </div>
        <SimpleSelect
          ariaLabel="Show"
          className="w-32"
          value={show}
          onChange={setShow}
          options={[
            { value: "active", label: "Active" },
            { value: "inactive", label: "Inactive" },
            { value: "all", label: "Everyone" },
          ]}
        />
        <Button onClick={() => setEditing("new")} className="ml-auto">
          <PlusIcon /> Add person
        </Button>
      </div>

      {list.length === 0 && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Nobody matches.</p>}

      <ul className="grid gap-2 md:hidden">
        {list.map((m) => (
          <li key={m.id} className={cn("grid gap-2 rounded-xl border bg-card p-3", !m.is_active && "bg-muted/50")}>
            <div className="flex items-start gap-2">
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditing(m)}>
                {nameCell(m, 36)}
              </button>
              <div className="-mt-1 -mr-1 flex shrink-0">{actionsFor(m)}</div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {statusPill(m)}
              <span className="text-xs text-muted-foreground">
                Signed in {m.lastSignInAt ? formatRelative(m.lastSignInAt) : "never"} · {m.accountCount} account{m.accountCount === 1 ? "" : "s"}
              </span>
            </div>
          </li>
        ))}
      </ul>

      {list.length > 0 && (
        <div className="overflow-x-auto rounded-xl border bg-card max-md:hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
                {["Person", "Accounts", "Status", "Last sign-in", "Last change", ""].map((h) => (
                  <th key={h} className="px-3 py-2 font-semibold whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.map((m) => (
                <tr key={m.id} onClick={() => setEditing(m)} className={cn("cursor-pointer border-b last:border-0 hover:bg-muted/40", !m.is_active && "bg-muted/50")}>
                  <td className="max-w-72 px-3 py-2">{nameCell(m, 28)}</td>
                  <td className="px-3 py-2 tabular-nums">{m.accountCount}</td>
                  <td className="px-3 py-2">{statusPill(m)}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-muted-foreground" title={m.lastSignInAt ? formatDateTime(m.lastSignInAt) : undefined}>
                    {m.lastSignInAt ? formatRelative(m.lastSignInAt) : "never"}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-muted-foreground" title={m.lastChangeAt ? formatDateTime(m.lastChangeAt) : undefined}>
                    {m.lastChangeAt ? formatRelative(m.lastChangeAt) : "never"}
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">{actionsFor(m)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        An inactive person can&apos;t sign in and isn&apos;t offered when assigning accounts. Someone without a Google email can still be put on accounts,
        but can&apos;t sign in. You can&apos;t deactivate yourself, remove your own admin role or change your own sign-in email.
      </p>

      {editing && (
        <PersonDialog
          key={editing === "new" ? "new" : editing.id}
          member={editing === "new" ? null : editing}
          me={me}
          onClose={() => setEditing(null)}
          onInvite={setInvited}
        />
      )}
      {confirm && (
        <ConfirmDialog
          title={confirm.title}
          description={confirm.description}
          confirmLabel={confirm.confirmLabel}
          destructive={confirm.destructive}
          onConfirm={confirm.run}
          onClose={() => setConfirm(null)}
        />
      )}
    </div>
  );
}

function PersonDialog({
  member,
  me,
  onClose,
  onInvite,
}: {
  member: AdminMember | null;
  me: AdminMembersResponse["me"];
  onClose: () => void;
  onInvite: (who: Invitee) => void;
}) {
  const qc = useQueryClient();
  const isMe = member?.id === me.id;
  const [name, setName] = useState(member?.name ?? "");
  const [email, setEmail] = useState(member?.email ?? "");
  const [password, setPassword] = useState("");
  const [clearPassword, setClearPassword] = useState(false);
  const [isAdmin, setIsAdmin] = useState(member?.is_admin ?? false);
  const [canTracker, setCanTracker] = useState(member ? canUse({ ...member, is_admin: false }, "tracker") : true);
  const [active, setActive] = useState(member?.is_active ?? true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setError(null);
    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedName) return setError("Enter their name");
    if (trimmedEmail && !EMAIL_RE.test(trimmedEmail)) return setError("The sign-in email doesn't look like an email address");
    if (password && password.length < 6) return setError("Password must be at least 6 characters");
    if (password && !trimmedEmail) return setError("Enter a sign-in email to set a password");

    setBusy(true);
    let invite: Invitee | null = null;
    try {
      if (member) {
        const body: Record<string, unknown> = {};
        if (trimmedName !== member.name) body.name = trimmedName;
        if (!isMe && trimmedEmail !== (member.email ?? "")) body.email = trimmedEmail;
        if (!isMe && isAdmin !== member.is_admin) body.isAdmin = isAdmin;
        if (!isMe && active !== member.is_active) body.isActive = active;
        if (canTracker !== canUse({ ...member, is_admin: false }, "tracker")) body.canTracker = canTracker;
        if (clearPassword) body.clearPassword = true;
        else if (password) body.password = password;
        if (Object.keys(body).length) await api(`/api/members/${member.id}`, { method: "PATCH", body });
      } else {
        await api<{ id: string }>("/api/members", {
          body: { name: trimmedName, email: trimmedEmail, ...(password ? { password } : {}), isAdmin, canTracker },
        });
        if (trimmedEmail) invite = { name: trimmedName, email: trimmedEmail, isAdmin, modules: isAdmin || canTracker ? ["tracker"] : [] };
      }

      toast.success(member ? `Saved ${trimmedName}` : `Added ${trimmedName}`);
      if (invite) onInvite(invite);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setBusy(false);
      void qc.invalidateQueries({ queryKey: ADMIN_MEMBERS_KEY });
      void qc.invalidateQueries({ queryKey: ["core"] });
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{member ? member.name : "Add person"}</DialogTitle>
          <DialogDescription>
            {member
              ? "Update their name, sign-in email, password, admin role, and status."
              : "Add their name, sign-in email, and an optional password (or let them sign in with Google)."}
          </DialogDescription>
        </DialogHeader>
        <form
          id="person-form"
          noValidate
          className="grid gap-4"
          onSubmit={(ev) => {
            ev.preventDefault();
            void save();
          }}
        >
          <label className="grid gap-1 text-xs text-muted-foreground">
            Name
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              autoFocus={!member}
              placeholder="Alex"
              className="h-10 text-base text-foreground sm:h-9 sm:text-sm"
            />
          </label>
          <label className="grid gap-1 text-xs text-muted-foreground">
            Sign-in email
            <Input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              inputMode="email"
              autoCapitalize="none"
              placeholder="alex@company.com (leave empty if no sign-in needed)"
              disabled={isMe}
              className="h-10 text-base text-foreground sm:h-9 sm:text-sm"
            />
          </label>
          <div className="grid gap-2">
            <label className="grid gap-1 text-xs text-muted-foreground">
              {member?.hasPassword ? "New password (optional)" : "Password (optional — for email & password login)"}
              <Input
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (e.target.value) setClearPassword(false);
                }}
                type="password"
                autoComplete="new-password"
                placeholder={member?.hasPassword ? "Leave blank to keep existing password" : "At least 6 characters"}
                disabled={clearPassword}
                className="h-10 text-base text-foreground sm:h-9 sm:text-sm"
              />
            </label>
            {member?.hasPassword && (
              <Label className="flex items-center gap-2 text-xs font-normal text-muted-foreground">
                <Checkbox
                  checked={clearPassword}
                  onCheckedChange={(v) => {
                    setClearPassword(v);
                    if (v) setPassword("");
                  }}
                />{" "}
                Remove password (Google sign-in only)
              </Label>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <Label className="flex items-center gap-2 font-normal">
              <Checkbox checked={isAdmin || canTracker} disabled={isAdmin} onCheckedChange={(v) => setCanTracker(v)} /> Account Tracker access
            </Label>
            <Label className="flex items-center gap-2 font-normal">
              <Checkbox checked={isAdmin} disabled={isMe} onCheckedChange={(v) => setIsAdmin(v)} /> Admin
            </Label>
          </div>
          {member && (
            <label className="grid gap-1 text-xs text-muted-foreground sm:max-w-60">
              Status
              <SimpleSelect
                ariaLabel="Status"
                value={active ? "active" : "inactive"}
                disabled={isMe}
                onChange={(v) => setActive(v === "active")}
                options={[
                  { value: "active", label: "Active" },
                  { value: "inactive", label: "Inactive (can't sign in)" },
                ]}
              />
            </label>
          )}
          {isMe && <p className="text-xs text-muted-foreground">Another admin has to change your sign-in email, admin role or status.</p>}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </form>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="person-form" disabled={busy}>
            {busy ? "Saving…" : member ? "Save" : email.trim() ? "Invite" : "Add person"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function InviteBox({ who, onDismiss }: { who: Invitee; onDismiss: () => void }) {
  const input = { ...who, appUrl: window.location.origin };
  const message = inviteMessage(input);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      toast.success("Invite message copied");
    } catch {
      toast.error("Could not copy — select the text and copy it");
    }
  };
  return (
    <div className="grid gap-3 rounded-xl border border-info/40 bg-info-soft p-4" aria-label="Invite message">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">Send this to {who.name}</h2>
          <p className="text-xs text-muted-foreground">Copy this invite message, or open it in your email app.</p>
        </div>
        <Button variant="ghost" size="sm" onClick={onDismiss}>
          Done
        </Button>
      </div>
      <Textarea readOnly value={message} rows={12} className="bg-background text-xs" aria-label="Invite message text" />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => void copy()}>
          <CopyIcon /> Copy message
        </Button>
        <a href={inviteMailto(input)} className="inline-flex h-7 items-center gap-1.5 rounded-[min(var(--radius-md),12px)] border bg-background px-2.5 text-[0.8rem] font-medium hover:bg-muted">
          <MailIcon className="size-3.5" /> Open in email app
        </a>
      </div>
    </div>
  );
}
