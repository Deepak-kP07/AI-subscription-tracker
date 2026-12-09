import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { describeActivity } from "@/lib/tracker/activity";
import { isOlderReport, movesOpenReset } from "@/lib/tracker/compute";
import { usageReportBody } from "@/lib/tracker/schemas";
import { TOKEN_PLACEHOLDER, URL_PLACEHOLDER, jobSetupCommand, setupCommand, statuslineScript, usageJobScript } from "@/lib/tracker/statusline-script";
import type { ActivityEntry } from "@/lib/tracker/types";
import { WINDOWS_JOB_REMOVE_COMMAND, statuslinePs1, usageJobPs1, windowsJobSetupCommand, windowsSetupCommand } from "@/lib/tracker/windows-scripts";

describe("scripts follow the Claude Code profile", () => {
  it("read CLAUDE_CONFIG_DIR's account and login, and send the 5-hour session", () => {
    const sh = statuslineScript("u", "t");
    expect(sh).toContain('profile "$CLAUDE_CONFIG_DIR"');
    expect(sh).toContain("shasum -a 256 | cut -c1-8");
    expect(sh).toContain("session_pct");
    expect(sh).not.toContain('"$HOME/.claude.json" 2>/dev/null)}"');
    const job = usageJobScript("u", "t");
    expect(job).toContain('for d in "$HOME"/.claude-*/');
    expect(job).toContain('export CLAUDE_CONFIG_DIR="$dir"');
    const ps = statuslinePs1("u", "t");
    expect(ps).toContain("Get-Profile $env:CLAUDE_CONFIG_DIR");
    expect(ps).toContain("session_pct");
    expect(usageJobPs1("u", "t")).toContain("-Filter '.claude-*'");
  });
});

describe("usageReportBody", () => {
  it("takes the 5-hour session, rounded, with its end time; older scripts send none", () => {
    const r = usageReportBody.parse({ email: "a@b.co", pct: 40, session_pct: 27.4, session_resets_at: "2026-11-24T09:20:00.115738+00:00" });
    expect(r.session_pct).toBe(27);
    expect(r.session_resets_at).toBe("2026-11-24T09:20:00.115Z");
    const old = usageReportBody.parse({ email: "a@b.co", pct: 40 });
    expect(old.session_pct).toBeNull();
    expect(old.session_resets_at).toBeNull();
    expect(() => usageReportBody.parse({ email: "a@b.co", pct: 40, session_pct: 120 })).toThrow();
  });
  it("lowercases the email and turns Unix seconds into an ISO time", () => {
    const r = usageReportBody.parse({ email: " Claude3@Example.com ", pct: 23.6, resets_at: 1795000000 });
    expect(r).toEqual({ email: "claude3@example.com", pct: 23.6, resets_at: new Date(1795000000 * 1000).toISOString(), session_pct: null, session_resets_at: null, via: null, exact: false, email_checked: false });
  });

  it("accepts Anthropic's reset time (microseconds, +00:00) and says which mode sent it", () => {
    const r = usageReportBody.parse({ email: "a@b.co", pct: 58, resets_at: "2026-11-21T14:59:59.855109+00:00", via: "job" });
    expect(r.resets_at).toBe("2026-11-21T14:59:59.855Z");
    expect(r.via).toBe("job");
    expect(usageReportBody.parse({ email: "a@b.co", pct: 5 }).via).toBeNull();
    expect(usageReportBody.safeParse({ email: "a@b.co", pct: 5, via: "other" }).success).toBe(false);
  });

  it("accepts an ISO reset time, null, or none", () => {
    expect(usageReportBody.parse({ email: "a@b.co", pct: 0, resets_at: "2026-11-20T06:00:00Z" }).resets_at).toBe("2026-11-20T06:00:00.000Z");
    expect(usageReportBody.parse({ email: "a@b.co", pct: 100, resets_at: null }).resets_at).toBeNull();
    expect(usageReportBody.parse({ email: "a@b.co", pct: 50 }).resets_at).toBeNull();
  });

  it("rejects out-of-range usage and bad emails", () => {
    expect(usageReportBody.safeParse({ email: "a@b.co", pct: 101, resets_at: null }).success).toBe(false);
    expect(usageReportBody.safeParse({ email: "a@b.co", pct: -1, resets_at: null }).success).toBe(false);
    expect(usageReportBody.safeParse({ email: "nope", pct: 5, resets_at: null }).success).toBe(false);
    expect(usageReportBody.safeParse({ email: "a@b.co", pct: "5", resets_at: null }).success).toBe(false);
  });
});

describe("usage_auto activity", () => {
  it("reads as a Claude Code report", () => {
    const e = { id: 1, account_id: "a", member_id: null, action: "usage_auto", details: { old: 40, new: 70 }, created_at: "", member_name: null, account_email: "claude3@example.com", account_tool: "claude" } satisfies ActivityEntry;
    expect(describeActivity(e)).toBe("Claude Code reported 40% → 70% on claude3@example.com");
    expect(describeActivity({ ...e, member_id: "m", member_name: "Deepak" })).toBe("Deepak's Claude Code reported 40% → 70% on claude3@example.com");
  });
});

describe("status line script", () => {
  it("scripts/claude-statusline.sh matches the template the setup dialog uses", () => {
    expect(readFileSync("scripts/claude-statusline.sh", "utf8")).toBe(statuslineScript(URL_PLACEHOLDER, TOKEN_PLACEHOLDER));
  });
  it("scripts/tracker-usage-job.sh matches the background job template", () => {
    expect(readFileSync("scripts/tracker-usage-job.sh", "utf8")).toBe(usageJobScript(URL_PLACEHOLDER, TOKEN_PLACEHOLDER));
  });
});

describe("setup command", () => {
  it("embeds the exact script, in its own bash, writing to the home folder", () => {
    const cmd = setupCommand("https://t.example/api/tracker/usage-report", "atk_abc");
    expect(cmd.startsWith("bash <<'TRACKER_SETUP'\n")).toBe(true);
    expect(cmd.endsWith("\nTRACKER_SETUP")).toBe(true);
    expect(cmd).toContain(`<<'TRACKER_SCRIPT'\n${statuslineScript("https://t.example/api/tracker/usage-report", "atk_abc")}TRACKER_SCRIPT\n`);
    expect(cmd).toContain('cat > "$HOME/.claude/statusline.sh"');
  });
  it("background mode embeds the exact job and registers it with launchd every 5 minutes, on wake and at login", () => {
    const cmd = jobSetupCommand("https://t.example/api/tracker/usage-report", "atk_abc");
    expect(cmd).toContain(`<<'TRACKER_JOB'\n${usageJobScript("https://t.example/api/tracker/usage-report", "atk_abc")}TRACKER_JOB\n`);
    // StartCalendarInterval (not StartInterval) so a run missed during sleep happens on wake.
    expect(cmd).not.toContain("StartInterval</key>");
    const minutes = [...cmd.matchAll(/<key>Minute<\/key><integer>(\d+)<\/integer>/g)].map((m) => Number(m[1]));
    expect(minutes).toEqual([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]);
    expect(cmd).toContain("<key>RunAtLoad</key><true/>");
    expect(cmd).toContain("command -v claude >");
    expect(cmd).toContain('launchctl bootstrap "gui/$(id -u)" "$plist"');
  });
});

describe("isOlderReport", () => {
  const reset = "2026-11-21T15:00:00.000Z";
  const auto = { usage_source: "auto", usage_pct: 56, next_reset_at: reset };
  it("ignores a lower automatic number for the same week", () => {
    expect(isOlderReport(auto, 51, reset)).toBe(true);
    expect(isOlderReport(auto, 51, "2026-11-21T15:20:00.000Z")).toBe(true); // reset time jitter
  });
  it("accepts equal or higher, a new week, or replacing a manual number", () => {
    expect(isOlderReport(auto, 56, reset)).toBe(false);
    expect(isOlderReport(auto, 60, reset)).toBe(false);
    expect(isOlderReport(auto, 3, "2026-11-28T15:00:00.000Z")).toBe(false);
    expect(isOlderReport({ ...auto, usage_source: "manual" }, 10, reset)).toBe(false);
    expect(isOlderReport(auto, 10, null)).toBe(false);
  });
});

describe("movesOpenReset", () => {
  const now = new Date("2026-11-26T09:00:00Z");
  const acc = { next_reset_at: "2026-11-28T15:00:00Z" }; // claude5: Sat 8:30 PM IST
  it("flags a different week while the stored reset is still ahead (another account's numbers)", () => {
    expect(movesOpenReset(acc, "2026-11-27T09:00:00Z", now)).toBe(true);
    expect(movesOpenReset(acc, null, now)).toBe(true);
  });
  it("accepts the same week (give or take an hour), a passed reset, or no stored one", () => {
    expect(movesOpenReset(acc, "2026-11-28T15:20:00Z", now)).toBe(false);
    expect(movesOpenReset(acc, "2026-12-05T15:00:00Z", new Date("2026-11-29T00:00:00Z"))).toBe(false);
    expect(movesOpenReset({ next_reset_at: null }, "2026-12-01T00:00:00Z", now)).toBe(false);
  });
});

describe("Windows scripts", () => {
  const url = "https://t.example/api/tracker/usage-report";
  it("repo copies match the templates", () => {
    expect(readFileSync("scripts/claude-statusline.ps1", "utf8")).toBe(statuslinePs1(URL_PLACEHOLDER, TOKEN_PLACEHOLDER));
    expect(readFileSync("scripts/tracker-usage-job.ps1", "utf8")).toBe(usageJobPs1(URL_PLACEHOLDER, TOKEN_PLACEHOLDER));
  });
  it("never contain a backtick (PowerShell's escape character) or a stray template hole", () => {
    for (const text of [windowsSetupCommand(url, "atk_a"), windowsJobSetupCommand(url, "atk_a"), WINDOWS_JOB_REMOVE_COMMAND]) {
      expect(text).not.toContain("`");
      expect(text).not.toContain("undefined");
    }
  });
  it("embed the exact scripts in a closed literal here-string, written without a BOM", () => {
    const terminal = windowsSetupCommand(url, "atk_a");
    expect(terminal).toContain(`$script = @'\n${statuslinePs1(url, "atk_a")}'@\n`);
    expect(terminal).toContain("New-Object System.Text.UTF8Encoding $false");
    expect(terminal.startsWith("& {\n") && terminal.endsWith("\n}")).toBe(true);
    const job = windowsJobSetupCommand(url, "atk_a");
    expect(job).toContain(`$script = @'\n${usageJobPs1(url, "atk_a")}'@\n`);
    expect(job).toContain("-RepetitionInterval (New-TimeSpan -Minutes 5)");
    // Nothing inside the scripts may end the here-string early.
    expect(statuslinePs1(url, "atk_a").split("\n").some((l) => l.startsWith("'@"))).toBe(false);
    expect(usageJobPs1(url, "atk_a").split("\n").some((l) => l.startsWith("'@"))).toBe(false);
  });
  it("send the token and say which mode reported", () => {
    expect(statuslinePs1(url, "atk_a")).toContain("$TrackerToken = 'atk_a'");
    expect(statuslinePs1(url, "atk_a")).toContain("via = 'statusline'");
    expect(usageJobPs1(url, "atk_a")).toContain("via = 'job'");
  });
});

describe("Windows email lookup", () => {
  const url = "https://t.example/api/tracker/usage-report";
  const scripts = [statuslinePs1(url, "atk_a"), usageJobPs1(url, "atk_a"), windowsSetupCommand(url, "atk_a")];
  it("never hands .claude.json straight to ConvertFrom-Json, which fails on keys that differ only in case", () => {
    for (const s of scripts) {
      expect(s).toContain("Get-ClaudeEmail");
      expect(s).not.toContain("'.claude.json') | ConvertFrom-Json");
    }
  });
  it("finds the email with a text match even when the file has duplicate keys", () => {
    const pattern = statuslinePs1(url, "atk_a").match(/\[regex\]::Match\(\$text, '(.+)'\)/)![1];
    const file = `{"tipsHistory":{"a":1},"TipsHistory":{"a":2},"oauthAccount":{"accountUuid":"u1","emailAddress":"Claude3@Example.com","ccOnboardingFlags":{"x":true}},"projects":{"C:/x":{"emailAddress":"wrong@x.com"}}}`;
    expect(new RegExp(pattern).exec(file)?.[1]).toBe("Claude3@Example.com");
  });
});

describe("background job renews Claude Code's login", () => {
  const url = "https://t.example/api/tracker/usage-report";
  it("asks Claude Code (no tokens spent, no saved session) when the login has 10 minutes or less left", () => {
    const mac = usageJobScript(url, "atk_a");
    expect(mac).toContain("$((expires - 600))");
    expect(mac).toContain('"$claude" -p /usage --no-session-persistence');
    const win = usageJobPs1(url, "atk_a");
    expect(win).toContain("($login.expires - 600)");
    expect(win).toContain("'-p', '/usage', '--no-session-persistence'");
  });
  it("re-reads the login after renewing, and finds the VS Code extension's claude too", () => {
    expect(usageJobScript(url, "atk_a").match(/^\s*read_login$/gm)).toHaveLength(2);
    expect(usageJobPs1(url, "atk_a").match(/^\s*\$login = Read-Login \$prof\.creds$/gm)).toHaveLength(2);
    expect(usageJobScript(url, "atk_a")).toContain(".vscode/extensions/anthropic.claude-code-*/resources/native-binary/claude");
    expect(usageJobPs1(url, "atk_a")).toContain(".vscode\\extensions\\anthropic.claude-code-*\\resources\\native-binary\\claude.exe");
  });
});

describe("reports carry the all-models weekly % (claude.ai's \"This week\"), not a per-model limit", () => {
  const url = "https://t.example/api/tracker/usage-report";
  it("marks Anthropic's own number as exact; older scripts' reports are not exact", () => {
    expect(usageReportBody.parse({ email: "a@b.co", pct: 70, exact: true }).exact).toBe(true);
    expect(usageReportBody.parse({ email: "a@b.co", pct: 70 }).exact).toBe(false);
  });
  it("picks the weekly_all row on Mac and Windows, in both modes", () => {
    for (const s of [statuslineScript(url, "atk_a"), usageJobScript(url, "atk_a")]) {
      expect(s).toContain('select(.kind == "weekly_all")');
      expect(s).toContain("exact: true");
    }
    for (const s of [statuslinePs1(url, "atk_a"), usageJobPs1(url, "atk_a")]) {
      expect(s).toContain("$_.kind -eq 'weekly_all'");
      expect(s).toContain("exact = $true");
    }
  });
  it("report as the account Anthropic names for the login, not what .claude.json says", () => {
    expect(usageReportBody.parse({ email: "a@b.co", pct: 70, exact: true, email_checked: true }).email_checked).toBe(true);
    expect(usageReportBody.parse({ email: "a@b.co", pct: 70, exact: true }).email_checked).toBe(false);
    for (const s of [statuslineScript(url, "atk_a"), usageJobScript(url, "atk_a")]) {
      expect(s).toContain("https://api.anthropic.com/api/oauth/profile");
      expect(s).toContain("jq -r '.account.email // empty'");
      expect(s).toContain("email_checked: $checked");
    }
    for (const s of [statuslinePs1(url, "atk_a"), usageJobPs1(url, "atk_a")]) {
      expect(s).toContain("Invoke-RestMethod -Uri 'https://api.anthropic.com/api/oauth/profile'");
      expect(s).toContain("email_checked = [bool]$owner");
    }
    // The job says so in its log when the two disagree.
    expect(usageJobScript(url, "atk_a")).toContain("Run /login in Claude Code to make them match.");
    expect(usageJobPs1(url, "atk_a")).toContain("Run /login in Claude Code to make them match.");
  });
  it("still falls back to Claude Code's own % (not exact) when Anthropic can't be reached", () => {
    expect(statuslineScript(url, "atk_a")).toMatch(/via: "statusline"\}'/);
    expect(statuslinePs1(url, "atk_a")).toContain("resets_at = $reset; session_pct = $spct; session_resets_at = $sreset; via = 'statusline' }");
  });
});
