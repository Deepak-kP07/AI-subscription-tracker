import { BotIcon, CheckCircle2Icon, GaugeIcon, MailIcon, ShieldXIcon, TerminalIcon } from "lucide-react";
import { cookies } from "next/headers";
import { LoginForm } from "@/app/login/login-form";
import { buttonVariants } from "@/components/ui/button";
import { ACCESS_EMAIL, APP_NAME } from "@/lib/core/invite";
import { cn } from "@/lib/utils";

const MESSAGES: Record<string, string> = {
  not_allowed: `That account isn't on the ${APP_NAME} invite list.`,
  denied: "Sign-in was cancelled. Choose your invited Google account or sign in with email and password.",
  auth_failed: "Google sign-in didn't complete. You can sign in with your email and password below, or try Google again.",
  not_configured: "Supabase isn't configured yet — fill in .env (see README.md) and restart the server.",
  server_error: "Couldn't check the invite list. Please try again in a moment.",
};

const REQUIRED_ENV = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "DATABASE_URL"] as const;

const HIGHLIGHTS = [
  { icon: BotIcon, text: "See which shared Claude & Cursor accounts are free right now" },
  { icon: TerminalIcon, text: "One-line terminal setup so Claude Code reports weekly & 5h usage automatically" },
  { icon: GaugeIcon, text: "Track renewals, billing plans, seat assignments, and access requests" },
];

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const missingEnv = REQUIRED_ENV.filter((k) => !process.env[k]?.trim());
  const denied = error === "not_allowed";
  const deniedEmail = denied ? ((await cookies()).get("tracker-denied-email")?.value ?? null) : null;
  const message = error && !denied && !(error === "not_configured" && missingEnv.length > 0) ? (MESSAGES[error] ?? MESSAGES.auth_failed) : null;

  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <section aria-hidden className="relative isolate hidden overflow-hidden bg-grid-head text-white lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div
          className="pointer-events-none absolute inset-0 -z-10"
          style={{
            background:
              "radial-gradient(40rem 26rem at 0% 0%, color-mix(in oklch, var(--brand-violet) 45%, transparent), transparent 70%), radial-gradient(36rem 24rem at 100% 100%, color-mix(in oklch, var(--brand-teal) 32%, transparent), transparent 70%)",
          }}
        />
        <span />
        <div className="grid max-w-md gap-8">
          {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
          <img src="/brand/logo-256.png" alt="" width={168} height={168} className="size-42 drop-shadow-[0_18px_40px_oklch(0.15_0.08_280/0.55)]" />
          <div className="grid gap-3">
            <p className="text-4xl font-semibold tracking-tight">{APP_NAME}</p>
            <p className="text-base text-balance text-white/75">
              Track shared AI subscriptions, live weekly &amp; 5-hour usage limits, and team seat assignments in one place.
            </p>
          </div>
          <ul className="grid gap-3">
            {HIGHLIGHTS.map((h) => (
              <li key={h.text} className="flex items-start gap-3 text-sm text-white/85">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/10 ring-1 ring-white/15">
                  <h.icon className="size-4" />
                </span>
                <span className="pt-1">{h.text}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-white/55">Invite-only workspace · Email or Google sign-in · Built by Deepak</p>
      </section>

      <section className="relative isolate flex items-center justify-center px-4 py-10 pt-safe pb-safe lg:px-12">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 opacity-70 lg:hidden dark:opacity-40"
          style={{
            background:
              "radial-gradient(40rem 22rem at 10% -5%, color-mix(in oklch, var(--brand-violet) 16%, transparent), transparent 70%), radial-gradient(36rem 22rem at 100% 105%, color-mix(in oklch, var(--brand-teal) 18%, transparent), transparent 70%)",
          }}
        />
        <div className="grid w-full max-w-sm gap-7">
          <div className="grid justify-items-center gap-4 text-center lg:hidden">
            {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
            <img src="/brand/logo-256.png" alt="" width={96} height={96} className="size-24" />
            <div className="grid gap-1">
              <p className="text-2xl font-semibold tracking-tight">{APP_NAME}</p>
              <p className="text-sm text-balance text-muted-foreground">Shared Claude &amp; Cursor accounts, usage tracking, and billing.</p>
            </div>
          </div>

          <div className="grid gap-5">
            <div className="grid gap-1.5 max-lg:sr-only">
              <h1 className="text-2xl font-semibold tracking-tight">Sign in to {APP_NAME}</h1>
              <p className="text-sm text-muted-foreground">Use your account email &amp; password, or continue with Google.</p>
            </div>
            <h1 className="sr-only lg:hidden">Sign in to {APP_NAME}</h1>

            {missingEnv.length > 0 && (
              <div role="status" className="grid gap-2 rounded-xl border border-warning/40 bg-warning-soft p-4 text-sm">
                <p className="font-medium text-warning">Setup needed before sign-in</p>
                <p className="text-foreground/85">
                  Add these keys to <code className="font-mono text-xs">.env</code> (or{" "}
                  <code className="font-mono text-xs">.env.local</code>) and run{" "}
                  <code className="font-mono text-xs">npm run db:migrate</code>, then restart the server:
                </p>
                <ul className="flex flex-wrap gap-1.5 pt-0.5">
                  {missingEnv.map((k) => (
                    <li key={k} className="rounded bg-background/80 px-2 py-0.5 font-mono text-xs ring-1 ring-border">
                      {k}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {message && (
              <p role="alert" className="rounded-xl border border-danger/25 bg-danger-soft p-3 text-sm text-danger">
                {message}
              </p>
            )}

            {denied && (
              <div role="alert" className="grid gap-3 rounded-xl border border-danger/25 bg-danger-soft p-4 text-sm">
                <p className="flex items-center gap-2 font-medium text-danger">
                  <ShieldXIcon className="size-4 shrink-0" /> This account isn&apos;t invited
                </p>
                <p className="text-foreground/85">
                  {deniedEmail ? (
                    <>
                      <strong className="font-medium break-all text-foreground">{deniedEmail}</strong> isn&apos;t on the invite list.
                    </>
                  ) : (
                    "That Google account isn't on the invite list."
                  )}{" "}
                  {ACCESS_EMAIL ? (
                    <>
                      Ask an admin or write to{" "}
                      <a href={`mailto:${ACCESS_EMAIL}?subject=${encodeURIComponent(`${APP_NAME} access`)}`} className="font-medium text-primary underline">
                        {ACCESS_EMAIL}
                      </a>
                      .
                    </>
                  ) : (
                    "Ask your workspace admin to add your email in Admin → People."
                  )}
                </p>
                {ACCESS_EMAIL && (
                  <a
                    href={`mailto:${ACCESS_EMAIL}?subject=${encodeURIComponent(`${APP_NAME} access`)}&body=${encodeURIComponent(`Hi, please give me access to ${APP_NAME}${deniedEmail ? ` for ${deniedEmail}` : ""}.`)}`}
                    className={cn(buttonVariants({ variant: "outline" }), "h-10 w-full gap-2 bg-card")}
                  >
                    <MailIcon /> Email {ACCESS_EMAIL}
                  </a>
                )}
              </div>
            )}

            <LoginForm defaultEmail={deniedEmail ?? ""} />

            <div className="relative flex items-center py-0.5">
              <div className="grow border-t" />
              <span className="mx-3 shrink text-xs text-muted-foreground">or</span>
              <div className="grow border-t" />
            </div>

            <a href="/auth/google" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-11 w-full gap-2.5 rounded-xl bg-card text-[15px]")}>
              <GoogleMark />
              {denied ? "Try another Google account" : "Continue with Google"}
            </a>

            <p className="flex items-center justify-center gap-1.5 text-center text-xs text-balance text-muted-foreground">
              <CheckCircle2Icon className="size-3.5 shrink-0 text-primary" />
              {ACCESS_EMAIL ? (
                <>
                  Need access? Contact{" "}
                  <a href={`mailto:${ACCESS_EMAIL}?subject=${encodeURIComponent(`${APP_NAME} access`)}`} className="font-medium text-foreground underline underline-offset-2">
                    {ACCESS_EMAIL}
                  </a>
                </>
              ) : (
                "Need access? Ask your workspace admin to create your account."
              )}
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}

function GoogleMark() {
  return (
    <span aria-hidden className="grid size-5 place-items-center rounded-full bg-white">
      <svg viewBox="0 0 48 48" className="size-3.5">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      </svg>
    </span>
  );
}
