"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangleIcon, CheckCircle2Icon, CopyIcon, LoaderIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/core/client";
import { formatRelative } from "@/lib/core/time";
import {
  JOB_MINUTES,
  JOB_PATH,
  JOB_REMOVE_COMMAND,
  SCRIPT_PATH,
  STATUSLINE_SETTINGS,
  jobSetupCommand,
  setupCommand,
  statuslineScript,
} from "@/lib/tracker/statusline-script";
import type { AutoUsageStatus } from "@/lib/tracker/types";
import {
  WINDOWS_JOB_REMOVE_COMMAND,
  WINDOWS_STATUSLINE_SETTINGS,
  statuslinePs1,
  windowsJobSetupCommand,
  windowsSetupCommand,
} from "@/lib/tracker/windows-scripts";
import { cn } from "@/lib/utils";

type Mode = "terminal" | "background";
type Os = "mac" | "windows";

/** Best guess at the computer this page is open on. Anything that isn't Windows gets the Mac (bash) scripts. */
function detectOs(): Os {
  if (typeof navigator === "undefined") return "mac";
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = nav.userAgentData?.platform || nav.platform || nav.userAgent;
  return /win/i.test(platform) ? "windows" : "mac";
}

const OS_LABEL: Record<Os, string> = { mac: "Mac", windows: "Windows" };

const copy = (text: string, what: string) =>
  navigator.clipboard.writeText(text).then(
    () => toast.success(`${what} copied`),
    () => toast.error("Could not copy"),
  );

function Snippet({ text, what, collapsed }: { text: string; what: string; collapsed?: boolean }) {
  return (
    <div className="relative min-w-0">
      {/* Long lines wrap inside the box (copying still gives the exact text), so the dialog never scrolls sideways. */}
      <pre
        className={cn(
          collapsed ? "max-h-28" : "max-h-64",
          "w-full overflow-y-auto rounded-md border bg-muted p-3 pr-11 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap",
        )}
      >
        {text}
      </pre>
      <Button variant="ghost" size="icon-sm" className="absolute top-1.5 right-1.5" aria-label={`Copy ${what.toLowerCase()}`} onClick={() => copy(text, what)}>
        <CopyIcon />
      </Button>
    </div>
  );
}

const Code = ({ children }: { children: React.ReactNode }) => <code className="font-mono text-[0.9em] break-all">{children}</code>;

export const VIA_LABEL: Record<"statusline" | "job", string> = { statusline: "Terminal", job: "background job" };

/** Live "has a report arrived?" line, so people see the setup work without leaving the dialog. */
function ConnectionLine({ memberId, mode }: { memberId: string; mode: Mode }) {
  const q = useQuery({
    queryKey: ["tracker", "auto-usage", memberId],
    queryFn: () => api<AutoUsageStatus>(`/api/tracker/usage-report/status?member=${memberId}`),
    refetchInterval: 5_000,
  });
  const s = q.data;
  if (!s) return null;
  // A report with no `via` came from the first Terminal script, so it never counts for background mode.
  const fromThisMode = mode === "terminal" ? s.lastVia !== "job" : s.lastVia === "job";
  const ageMin = s.lastReportAt ? (Date.now() - new Date(s.lastReportAt).getTime()) / 60_000 : Infinity;
  if (mode === "background" && fromThisMode && ageMin > JOB_MINUTES * 3) {
    return (
      <p className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning-soft p-3 text-sm">
        <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-warning" />
        <span>
          The background job last reported {formatRelative(s.lastReportAt!)}, but it should report every {JOB_MINUTES} minutes. Paste
          step 2 again to restart it.
        </span>
      </p>
    );
  }
  if (s.connected && s.lastReportAt && fromThisMode) {
    return (
      <p className="flex items-start gap-2 rounded-md border border-success/40 bg-success-soft p-3 text-sm">
        <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-success" />
        <span>
          Connected. Last report {formatRelative(s.lastReportAt)} for <strong>{s.lastEmail}</strong>
          {s.lastVia && ` (${VIA_LABEL[s.lastVia]})`}
          {!s.lastEmailKnown && " — that email isn't an account in the tracker, so nothing on the board changed"}.
        </span>
      </p>
    );
  }
  return (
    <p className="flex items-center gap-2 rounded-md border bg-muted/50 p-3 text-sm text-muted-foreground">
      <LoaderIcon className="size-4 shrink-0 animate-spin motion-reduce:animate-none" />
      {mode === "terminal"
        ? "Waiting for a report from Terminal Claude Code. Start claude in your terminal and type hi."
        : "Waiting for the background job. The setup command runs it once straight away."}
    </p>
  );
}

function TerminalSetup({ url, token, os }: { url: string; token: string; os: Os }) {
  const win = os === "windows";
  const file = win ? "%USERPROFILE%\\.claude\\statusline.ps1" : SCRIPT_PATH;
  return (
    <div className="grid min-w-0 gap-4">
      <p className="text-muted-foreground">
        Updates the board after every message you send in <strong>Claude Code in the Terminal</strong>. Uses only what Claude Code
        supports. Claude Code in VS Code and Claude Desktop don&apos;t run it, so use the VS Code &amp; Desktop mode if you mostly work
        there.
      </p>
      <ol className="grid min-w-0 list-decimal gap-3 pl-5 marker:text-muted-foreground">
        {!win && (
          <li>
            If you don&apos;t have <Code>jq</Code>: <Code>brew install jq</Code>
          </li>
        )}
        <li className="min-w-0 space-y-2 [&>span]:block">
          <span>
            {win ? (
              <>
                Open <strong>PowerShell</strong> (Start menu → PowerShell, not as administrator) and paste this. It saves the script to{" "}
                <Code>{file}</Code> and switches it on in <Code>%USERPROFILE%\.claude\settings.json</Code>
              </>
            ) : (
              <>
                Open the <strong>Terminal</strong> app (any folder, not the project) and paste this. It saves the script to{" "}
                <Code>{file}</Code> in your Mac&apos;s home folder and switches it on in <Code>~/.claude/settings.json</Code>
              </>
            )}{" "}
            (your old settings are kept as <Code>settings.json.bak</Code>).
          </span>
          <Snippet text={win ? windowsSetupCommand(url, token) : setupCommand(url, token)} what="Setup command" collapsed />
        </li>
        <li>
          Start <Code>claude</Code> in {win ? "PowerShell or Windows Terminal" : "the Terminal"} and type <strong>hi</strong>. The bottom
          line shows &ldquo;Week: 23%{win ? " |" : " ·"} you@example.com&rdquo;.
        </li>
      </ol>
      <details className="min-w-0 rounded-md border p-3 [&_summary]:cursor-pointer">
        <summary className="font-medium">Do it by hand instead</summary>
        <ol className="mt-3 grid min-w-0 list-decimal gap-3 pl-5 marker:text-muted-foreground">
          <li className="min-w-0 space-y-2 [&>span]:block">
            <span>
              Save this as <Code>{file}</Code>
              {win ? (
                <> (that is <Code>C:\Users\your-name\.claude\statusline.ps1</Code>):</>
              ) : (
                <> (that is <Code>/Users/your-name/.claude/statusline.sh</Code>):</>
              )}
            </span>
            <Snippet text={win ? statuslinePs1(url, token) : statuslineScript(url, token)} what="Script" />
          </li>
          {!win && (
            <li className="min-w-0 space-y-2 [&>span]:block">
              <span>Make it runnable:</span>
              <Snippet text={`chmod +x ${SCRIPT_PATH}`} what="Command" />
            </li>
          )}
          <li className="min-w-0 space-y-2 [&>span]:block">
            <span>
              Add this to <Code>{win ? "%USERPROFILE%\\.claude\\settings.json" : "~/.claude/settings.json"}</Code>, merged with what is
              already there{win && <>, with your Windows user name in place of YOUR-NAME</>}:
            </span>
            <Snippet text={win ? WINDOWS_STATUSLINE_SETTINGS : STATUSLINE_SETTINGS} what="Settings" />
          </li>
        </ol>
      </details>
    </div>
  );
}

function BackgroundSetup({ url, token, os }: { url: string; token: string; os: Os }) {
  const win = os === "windows";
  return (
    <div className="grid min-w-0 gap-4">
      <p className="text-muted-foreground">
        For when you use <strong>Claude Code in VS Code, Claude Desktop or the web</strong>. Every {JOB_MINUTES} minutes your computer
        asks Anthropic for your weekly usage, the same number Claude Code&apos;s usage panel shows, and sends it to the board. It runs
        even when Claude isn&apos;t open.
      </p>
      <ol className="grid min-w-0 list-decimal gap-3 pl-5 marker:text-muted-foreground">
        {!win && (
          <li>
            If you don&apos;t have <Code>jq</Code>: <Code>brew install jq</Code>
          </li>
        )}
        <li className="min-w-0 space-y-2 [&>span]:block">
          <span>
            {win ? (
              <>
                Open <strong>PowerShell</strong> (not as administrator) and paste this. It saves the job to{" "}
                <Code>%USERPROFILE%\.claude\tracker-usage-job.ps1</Code>, adds a Task Scheduler task that runs it every {JOB_MINUTES}{" "}
                minutes without opening a window (and straight after the PC wakes), and runs it once now.
              </>
            ) : (
              <>
                Open the <strong>Terminal</strong> app and paste this. It saves the job to <Code>{JOB_PATH}</Code>, sets it to run every{" "}
                {JOB_MINUTES} minutes (also straight after the Mac wakes and after a restart), and runs it once now.
              </>
            )}
          </span>
          <Snippet text={win ? windowsJobSetupCommand(url, token) : jobSetupCommand(url, token)} what="Setup command" collapsed />
        </li>
        {win ? (
          <li>
            The job reads Claude Code&apos;s login from <Code>%USERPROFILE%\.claude\.credentials.json</Code> and sends it only to
            Anthropic, never to the tracker.
          </li>
        ) : (
          <li>
            If macOS asks whether <strong>security</strong> may use &ldquo;Claude Code-credentials&rdquo;, type your Mac password and
            click <strong>Always Allow</strong>. That is Claude Code&apos;s login: the job reads it and sends it only to Anthropic, never
            to the tracker.
          </li>
        )}
      </ol>
      <div className="grid gap-1 rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
        <p>
          Good to know: Anthropic doesn&apos;t document this address, so a Claude update could stop it working. The board&apos;s
          &ldquo;No recent report&rdquo; alert would show that within a day.
        </p>
        <p>
          Claude Code&apos;s login lasts a few hours. When it runs out, the job has Claude Code renew it (with no tokens used), so it keeps
          reporting even on days you don&apos;t open Claude. You only sign in again if you sign out of Claude Code. It needs Claude Code
          installed (the VS Code extension counts); if you only use Claude Desktop, the setup prints a one-line install.
        </p>
      </div>
      <details className="min-w-0 rounded-md border p-3 [&_summary]:cursor-pointer">
        <summary className="font-medium">Turn this mode off</summary>
        <div className="mt-3 grid gap-2">
          <span>Paste this in {win ? "PowerShell" : "Terminal"}. It stops the job and removes its files.</span>
          <Snippet text={win ? WINDOWS_JOB_REMOVE_COMMAND : JOB_REMOVE_COMMAND} what="Command" />
        </div>
      </details>
    </div>
  );
}

/** A small two-or-more-button switch (radio group). Used for the computer type and the mode. */
function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  hint,
}: {
  label: string;
  value: T;
  options: { value: T; label: React.ReactNode; ariaLabel?: string }[];
  onChange: (v: T) => void;
  hint?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="w-full text-xs font-medium text-muted-foreground sm:w-32 sm:shrink-0">{label}</span>
      <div role="radiogroup" aria-label={label} className="inline-flex max-w-full rounded-lg border bg-muted/40 p-0.5">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            aria-label={o.ariaLabel}
            onClick={() => onChange(o.value)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring sm:text-sm",
              value === o.value ? "bg-background text-foreground shadow-sm ring-1 ring-border" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}

/**
 * How someone's Claude account reports its weekly usage by itself. Terminal mode (default): Claude
 * Code's status line after each reply. Background mode: a job every few minutes, for VS Code / Desktop.
 * Both send the person's own token, so the tracker knows who reported.
 */
export function AutoUsageDialog({ memberId, onClose }: { memberId: string; onClose: () => void }) {
  const [mode, setMode] = useState<Mode>("terminal");
  const [detected] = useState<Os>(detectOs);
  const [os, setOs] = useState<Os>(detected);
  const q = useQuery({
    queryKey: ["tracker", "usage-report-setup", memberId],
    queryFn: () => api<{ url: string; token: string }>("/api/tracker/usage-report/setup", { method: "POST" }),
    staleTime: Infinity,
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl [&>*]:min-w-0">
        <DialogHeader>
          <DialogTitle>Set up automatic usage</DialogTitle>
          <DialogDescription>
            Your Claude account&apos;s weekly usage updates on the board by itself. The number already includes everything: Terminal, VS
            Code, Desktop, web and mobile. Once per computer, about a minute.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-2 rounded-lg border p-3">
          <Segmented
            label="Your computer"
            value={os}
            onChange={setOs}
            options={[
              { value: "mac", label: "Mac" },
              { value: "windows", label: "Windows" },
            ]}
            hint={os === detected ? "detected" : `looks like a ${OS_LABEL[detected]}`}
          />
          <Segmented
            label="Where you use Claude"
            value={mode}
            onChange={setMode}
            options={[
              {
                value: "terminal",
                ariaLabel: "Terminal (recommended)",
                label: (
                  <>
                    Terminal
                    <span className="rounded-full bg-success-soft px-1.5 py-px text-[10px] leading-4 font-semibold text-success">Recommended</span>
                  </>
                ),
              },
              { value: "background", label: "VS Code & Desktop" },
            ]}
          />
        </div>

        <div className="grid min-w-0 gap-4 text-sm">
          {q.isPending && <p className="text-muted-foreground">Loading…</p>}
          {q.isError && <p className="text-destructive">{q.error.message}</p>}
          {q.data &&
            (mode === "terminal" ? (
              <TerminalSetup url={q.data.url} token={q.data.token} os={os} />
            ) : (
              <BackgroundSetup url={q.data.url} token={q.data.token} os={os} />
            ))}
          {q.data && <ConnectionLine memberId={memberId} mode={mode} />}
        </div>

        <div className="grid gap-1 border-t pt-3 text-xs text-muted-foreground">
          <p>The scripts carry your own token, so the tracker knows the report came from you. Don&apos;t share them.</p>
          <p>
            Switching accounts with /login is handled: both modes read the signed-in account every time. The old account keeps its last
            number until its weekly reset. You can use both modes; the board keeps the newest number.
          </p>
          <p>Linux: the Mac Terminal mode works too. Cursor accounts stay manual.</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
