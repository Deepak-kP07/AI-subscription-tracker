"use client";

import dynamic from "next/dynamic";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, CameraIcon, KeyRoundIcon, LogOutIcon, MailIcon, ShieldCheckIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { HEADER_ROW } from "@/components/core/app-header";
import { Avatar } from "@/components/core/avatar";
import { ME_KEY, ProfileMenu } from "@/components/core/profile-menu";
import { ListSkeleton } from "@/components/core/states";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, signOut } from "@/lib/core/client";
import { MODULES } from "@/lib/core/modules";
import type { ProfileResponse } from "@/lib/core/profile-types";
import { cn } from "@/lib/utils";

const AvatarCropper = dynamic(() => import("@/components/core/avatar-cropper").then((m) => m.AvatarCropper), { ssr: false });

interface Viewer {
  id: string;
  name: string;
  email: string | null;
  is_admin: boolean;
}

function Row({ icon: Icon, label, children }: { icon: typeof MailIcon; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-2.5">
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
        <Icon className="size-4" />
      </span>
      <div className="grid min-w-0 flex-1 gap-0.5">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span className="text-sm font-medium break-words">{children}</span>
      </div>
    </div>
  );
}

function Card({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-2xl border bg-card p-4", className)} aria-label={title}>
      <h2 className="text-sm font-semibold">{title}</h2>
      <div className="mt-1 divide-y">{children}</div>
    </section>
  );
}

/** A person's profile page: picture, name, auto-usage setup, and sign-in account. */
export function ProfilePage({ memberId, viewer, children }: { memberId: string | null; viewer: Viewer; children?: React.ReactNode }) {
  const router = useRouter();
  const qc = useQueryClient();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const own = memberId === null || memberId === viewer.id;
  const q = useQuery({
    queryKey: own ? ME_KEY : ["core", "profile", memberId],
    queryFn: () => api<ProfileResponse>(own ? "/api/members/me" : `/api/members/${memberId}/profile`),
  });
  const p = q.data;

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["core"] });
  };
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };
  const [cropping, setCropping] = useState<File | null>(null);
  const pick = (f: File) => {
    if (!f.type.startsWith("image/")) return toast.error("Choose a photo");
    if (f.size > 25_000_000) return toast.error("That photo is too large — choose one under 25 MB");
    setCropping(f);
  };
  const saveCropped = async (image: string) => {
    await api("/api/members/me/avatar", { body: { image } });
    setCropping(null);
    toast.success("Profile picture updated");
    refresh();
  };

  const back = () => (window.history.length > 1 ? router.back() : router.push("/"));

  return (
    <>
      <header className="sticky top-0 z-30 border-b bg-background/90 pt-safe pr-safe pl-safe backdrop-blur supports-backdrop-filter:bg-background/75">
        <div className={cn(HEADER_ROW, "h-14")}>
          <Button variant="ghost" size="sm" onClick={back} className="-ml-2">
            <ArrowLeftIcon /> Back
          </Button>
          <h1 className="mr-auto truncate text-base font-semibold">{own ? "My profile" : "Profile"}</h1>
          <ProfileMenu me={viewer} />
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-3xl grid-cols-[minmax(0,1fr)] gap-4 px-4 pt-4 pb-16">
        {q.isPending && <ListSkeleton rows={4} />}
        {q.isError && (
          <div className="rounded-2xl border bg-card p-6 text-sm">
            <p className="font-medium">Couldn&apos;t open this profile</p>
            <p className="mt-1 text-muted-foreground">{q.error.message}</p>
            <Link href="/" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mt-4")}>
              Back to the app
            </Link>
          </div>
        )}

        {p && (
          <>
            <section className="overflow-hidden rounded-2xl border bg-card">
              <div
                aria-hidden
                className="h-24 w-full sm:h-28"
                style={{
                  background:
                    "linear-gradient(135deg, color-mix(in oklch, var(--brand-violet) 22%, var(--card)), color-mix(in oklch, var(--brand-teal) 20%, var(--card)))",
                }}
              />
              <div className="grid gap-3 px-4 pb-4 sm:flex sm:items-end sm:gap-4">
                <div className="relative -mt-10 w-fit sm:-mt-12">
                  <Avatar memberId={p.member.id} name={p.member.name} version={p.avatarVersion} size={96} className="ring-4 ring-card" />
                  {p.isMe && (
                    <>
                      <input
                        ref={file}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) pick(f);
                          e.target.value = "";
                        }}
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => file.current?.click()}
                        aria-label="Change photo"
                        className="absolute right-0 bottom-0 grid size-9 place-items-center rounded-full border-2 border-card bg-foreground text-background shadow outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                      >
                        <CameraIcon className="size-4" />
                      </button>
                    </>
                  )}
                </div>
                <div className="grid min-w-0 flex-1 gap-1 sm:pb-1">
                  <h2 className="text-xl leading-tight font-semibold sm:text-2xl">{p.member.name}</h2>
                  {p.member.email && <p className="truncate text-sm text-muted-foreground">{p.member.email}</p>}
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {p.member.isAdmin && (
                      <span className="tag-blue inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium">
                        <ShieldCheckIcon className="size-3" /> Admin
                      </span>
                    )}
                    {!p.member.isActive && (
                      <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                        Inactive
                      </span>
                    )}
                  </div>
                </div>
                {p.isMe && p.hasOwnPicture && (
                  <Button size="sm" variant="ghost" disabled={busy} className="w-fit" onClick={() => void run(() => api("/api/members/me/avatar", { method: "DELETE" }), "Picture removed")}>
                    Remove photo
                  </Button>
                )}
              </div>
            </section>

            {children}

            {p.isMe && (
              <Card title="Account">
                <Row icon={MailIcon} label="Signed in as">
                  {viewer.email ?? "—"}
                </Row>
                <Row icon={ShieldCheckIcon} label="Access">
                  {[...MODULES.filter((m) => p.modules.includes(m.id)).map((m) => m.label), ...(p.member.isAdmin ? ["Admin panel"] : [])].join(", ") || "None"}
                </Row>
                <PasswordRow />
                <div className="pt-3">
                  <Button variant="outline" className="w-full text-destructive sm:w-auto" onClick={() => void signOut()}>
                    <LogOutIcon /> Sign out
                  </Button>
                </div>
              </Card>
            )}
          </>
        )}
      </main>
      {cropping && <AvatarCropper file={cropping} onCancel={() => setCropping(null)} onSave={saveCropped} />}
    </>
  );
}

function PasswordRow() {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }
    setBusy(true);
    try {
      await api("/api/members/me/password", { body: { password } });
      toast.success("Login password saved");
      setPassword("");
      setOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save password");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-start gap-3 py-2.5">
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
        <KeyRoundIcon className="size-4" />
      </span>
      <div className="grid min-w-0 flex-1 gap-2">
        <span className="text-xs text-muted-foreground">Password sign-in</span>
        {open ? (
          <form onSubmit={(e) => void save(e)} className="flex flex-wrap items-center gap-2">
            <Input
              type="password"
              autoComplete="new-password"
              placeholder="New password (min 6 chars)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={busy}
              className="h-9 w-full max-w-xs text-sm"
            />
            <Button type="submit" size="sm" disabled={busy}>
              {busy ? "Saving…" : "Save"}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </form>
        ) : (
          <div>
            <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
              Set or change password
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
