// Windows versions of the two automatic-usage modes (see statusline-script.ts for the Mac ones).
// Written for Windows PowerShell 5.1, which every Windows 10/11 PC has: no jq, no PowerShell 7 syntax.
// The person pastes the setup into PowerShell. Files are written as UTF-8 without a BOM, because Claude
// Code can't read a settings.json that starts with one (PowerShell 5.1's Set-Content adds it).
// scripts/claude-statusline.ps1 and scripts/tracker-usage-job.ps1 are the same text with placeholders.
//
// Note for editing: these are TypeScript template strings, so PowerShell's escape character (the
// backtick) must never appear in them, and "${" would be read as interpolation. Use $() and quotes instead.

import { JOB_MINUTES, PROFILE_URL } from "@/lib/tracker/statusline-script";

export const WIN_TASK_NAME = "AI Tracker usage report";

/**
 * Which Claude Code profile to read, from a profile folder (empty = the default one). People with a second
 * account start Claude Code with CLAUDE_CONFIG_DIR set to a folder like %USERPROFILE%\.claude-acc2; that
 * profile keeps its own account file (.claude.json) and login (.credentials.json) there.
 */
const PS_PROFILE_FN = `function Get-Profile([string]$dir) {
  if ($dir) { return @{ dir = $dir; conf = (Join-Path $dir '.claude.json'); creds = (Join-Path $dir '.credentials.json') } }
  return @{ dir = ''; conf = (Join-Path $env:USERPROFILE '.claude.json'); creds = (Join-Path $env:USERPROFILE '.claude\\.credentials.json') }
}`;

/**
 * Reads the signed-in account's email from a profile's .claude.json. A text match first: the file can be
 * large, and it can hold keys that differ only in case, which Windows PowerShell 5.1's ConvertFrom-Json
 * rejects outright. The JSON reader is only the fallback.
 */
const PS_EMAIL_FN = `function Get-ClaudeEmail([string]$conf) {
  $text = $null
  try { $text = [IO.File]::ReadAllText($conf) } catch { return $null }
  $m = [regex]::Match($text, '"oauthAccount"\\s*:\\s*\\{[^{}]*?"emailAddress"\\s*:\\s*"([^"]+)"')
  if ($m.Success) { return $m.Groups[1].Value }
  try { return ($text | ConvertFrom-Json).oauthAccount.emailAddress } catch { return $null }
}`;

/**
 * Anthropic's usage reply -> the all-models weekly limit, the "This week" number on claude.ai's usage page
 * (plans with per-model weekly limits list those as extra rows; they are not used), and the 5-hour session.
 */
const PS_USAGE_FN = `function Get-Usage($usage) {
  $w = @($usage.limits | Where-Object { $_.kind -eq 'weekly_all' }) | Select-Object -First 1
  if ($w) { $pct = $w.percent; $reset = $w.resets_at } else { $pct = $usage.seven_day.utilization; $reset = $usage.seven_day.resets_at }
  $s = @($usage.limits | Where-Object { $_.kind -eq 'session' }) | Select-Object -First 1
  if ($s) { $spct = $s.percent; $sreset = $s.resets_at } else { $spct = $usage.five_hour.utilization; $sreset = $usage.five_hour.resets_at }
  if ($reset -is [datetime]) { $reset = $reset.ToUniversalTime().ToString('o') }
  if ($sreset -is [datetime]) { $sreset = $sreset.ToUniversalTime().ToString('o') }
  return @{ pct = $pct; resets_at = $reset; session_pct = $spct; session_resets_at = $sreset }
}`;

/**
 * Which account a login is, from Anthropic ($null when it can't say). Claude Code's .claude.json can name a
 * different account than the login in .credentials.json (seen after switching accounts in another app).
 */
const PS_OWNER_FN = `function Get-LoginEmail([string]$token, [int]$timeout) {
  try {
    $p = Invoke-RestMethod -Uri '${PROFILE_URL}' -TimeoutSec $timeout -Headers @{ Authorization = ('Bearer ' + $token); 'anthropic-beta' = 'oauth-2025-04-20' }
    if ($p.account.email) { return [string]$p.account.email }
  } catch {}
  return $null
}`;

/** Terminal mode on Windows: the status line script. */
export function statuslinePs1(url: string, token: string): string {
  return `# AI Account Tracker (by Deepak): show this Claude account's usage and report it automatically (Windows).
# Claude Code runs this after each reply. A report goes out when the % changes, else every 5 minutes.
# The line and the report use the all-models weekly % and the 5-hour session % from Anthropic, the numbers
# claude.ai's usage page shows. What Claude Code hands this script is only the fallback: on some plans its
# weekly % is one model's limit, and just after /login it can still be the previous account's.
# A second account started with CLAUDE_CONFIG_DIR reports as itself.
# Claude Code's login is only ever sent to Anthropic, never to the tracker.
# The token is yours alone: it tells the tracker whose Claude Code sent the report.
$TrackerUrl = '${url}'
$TrackerToken = '${token}'
# Leave empty to use the account Claude Code is signed into (read on every run, so /login is handled).
$TrackerEmail = ''

$ErrorActionPreference = 'SilentlyContinue'
${PS_PROFILE_FN}
${PS_EMAIL_FN}
${PS_USAGE_FN}
${PS_OWNER_FN}
$prof = Get-Profile $env:CLAUDE_CONFIG_DIR
$data = $null
try { $data = [Console]::In.ReadToEnd() | ConvertFrom-Json } catch {}
$pct = $data.rate_limits.seven_day.used_percentage
$reset = $data.rate_limits.seven_day.resets_at
$spct = $data.rate_limits.five_hour.used_percentage
$sreset = $data.rate_limits.five_hour.resets_at
$email = $TrackerEmail
if (-not $email) { $email = Get-ClaudeEmail $prof.conf }
$rounded = ''
if ($null -ne $pct) { $rounded = [string][math]::Round([double]$pct) }
$srounded = ''
if ($null -ne $spct) { $srounded = [string][math]::Round([double]$spct) }
$now = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$weekly = ''
$swk = ''
$sres = ''
$signed = ''
function Stamp-Value($v) { if ($null -eq $v -or [string]$v -eq '') { return '-' } return [string]$v }

if ($email) {
  # One stamp per account: "<time> <Claude Code's weekly %> <weekly %> <5-hour %> <5-hour window end> <login's
  # email>", the last four from Anthropic ("-" when not known yet). Per account, so switching accounts shows and
  # reports the new one straight away.
  $stamp = Join-Path $env:USERPROFILE ('.claude\\.tracker-last-sent-' + ($email -replace '[^A-Za-z0-9]', '_'))
  $last = [long]0
  $lastPct = ''
  if (Test-Path $stamp) {
    $parts = @(([string](Get-Content -Raw $stamp)).Trim() -split ' ' | ForEach-Object { if ($_ -eq '-') { '' } else { $_ } })
    $last = [long]$parts[0]
    if ($parts.Count -gt 1) { $lastPct = $parts[1] }
    if ($parts.Count -gt 2) { $weekly = $parts[2] }
    if ($parts.Count -gt 3) { $swk = $parts[3] }
    if ($parts.Count -gt 4) { $sres = $parts[4] }
    if ($parts.Count -gt 5) { $signed = $parts[5] }
  }
  $age = $now - $last
  $due = ($rounded -and ($rounded -ne $lastPct) -and ($age -ge 5)) -or ($srounded -and $swk -and ($srounded -ne $swk) -and ($age -ge 30)) -or ($age -ge 300)
  if ($due) {
    [IO.File]::WriteAllText($stamp, "$now $(Stamp-Value $rounded) $(Stamp-Value $weekly) $(Stamp-Value $swk) $(Stamp-Value $sres) $(Stamp-Value $signed)")
    $body = $null
    $login = $null
    try { $login = (Get-Content -Raw -Encoding UTF8 $prof.creds | ConvertFrom-Json).claudeAiOauth.accessToken } catch {}
    if ($login) {
      try {
        $u = Get-Usage (Invoke-RestMethod -Uri 'https://api.anthropic.com/api/oauth/usage' -TimeoutSec 3 -Headers @{ Authorization = "Bearer $login"; 'anthropic-beta' = 'oauth-2025-04-20' })
        if ($null -ne $u.pct) {
          $weekly = [string][math]::Round([double]$u.pct)
          $swk = '0'
          if ($null -ne $u.session_pct) { $swk = [string][math]::Round([double]$u.session_pct) }
          $sres = ''
          try { if ($u.session_resets_at) { $sres = [string][DateTimeOffset]::Parse([string]$u.session_resets_at).ToUnixTimeSeconds() } } catch {}
          # The account is the one Anthropic names for this login: Claude Code's account file can name another one.
          $owner = Get-LoginEmail $login 3
          $sendAs = $email
          if ($owner) { $sendAs = $owner; $signed = $owner }
          [IO.File]::WriteAllText($stamp, "$now $(Stamp-Value $rounded) $weekly $swk $(Stamp-Value $sres) $(Stamp-Value $signed)")
          $body = @{ email = $sendAs; pct = [double]$u.pct; resets_at = $u.resets_at; session_pct = $u.session_pct; session_resets_at = $u.session_resets_at; via = 'statusline'; exact = $true; email_checked = [bool]$owner } | ConvertTo-Json -Compress
        }
      } catch {}
    }
    $login = $null
    # What Claude Code handed us, for when Anthropic can't be asked.
    if (-not $body -and $null -ne $pct) { $body = @{ email = $email; pct = [double]$pct; resets_at = $reset; session_pct = $spct; session_resets_at = $sreset; via = 'statusline' } | ConvertTo-Json -Compress }
    if ($body) {
      try {
        Invoke-RestMethod -Method Post -Uri $TrackerUrl -TimeoutSec 3 -ContentType 'application/json' -Body $body -Headers @{ Authorization = "Bearer $TrackerToken" } | Out-Null
      } catch {}
    }
  }
}

# Anthropic's numbers once fetched (so this matches claude.ai and the tracker), else Claude Code's.
if ($weekly) { $shown = $weekly + '%' } elseif ($rounded) { $shown = $rounded + '%' } else { $shown = '-' }
$session = ''
if ($swk) {
  # A finished 5-hour window is 0 until the next message starts a new one.
  if ($sres -and ([long]$sres -gt $now)) { $session = '5h: ' + $swk + '% | ' } else { $session = '5h: 0% | ' }
} elseif ($srounded) { $session = '5h: ' + $srounded + '% | ' }
if ($signed) { $email = $signed }
if (-not $email) { $email = 'not signed in' }
Write-Output ($session + "Week: $shown | $email")
`;
}

/** Shared start of both setup commands: makes ~/.claude and a BOM-free UTF-8 writer. */
const PREAMBLE = `$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:USERPROFILE '.claude'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$utf8 = New-Object System.Text.UTF8Encoding $false`;

/**
 * One paste into PowerShell for Terminal mode: saves statusline.ps1 and adds statusLine to
 * ~/.claude/settings.json (keeping a .bak copy). Wrapped in & { } so an error never closes the window.
 */
export function windowsSetupCommand(url: string, token: string): string {
  return `& {
${PREAMBLE}
$script = @'
${statuslinePs1(url, token)}'@
$file = Join-Path $dir 'statusline.ps1'
[IO.File]::WriteAllText($file, $script, $utf8)
$command = 'powershell -NoProfile -ExecutionPolicy Bypass -File "' + ($file -replace '\\\\', '/') + '"'
$settingsPath = Join-Path $dir 'settings.json'
$settings = $null
if (Test-Path $settingsPath) {
  Copy-Item $settingsPath ($settingsPath + '.bak') -Force
  $text = Get-Content -Raw -Encoding UTF8 $settingsPath
  if ($text -and $text.Trim()) { $settings = $text | ConvertFrom-Json }
}
if ($null -eq $settings) { $settings = New-Object PSObject }
$settings | Add-Member -NotePropertyName statusLine -NotePropertyValue ([ordered]@{ type = 'command'; command = $command }) -Force
[IO.File]::WriteAllText($settingsPath, ($settings | ConvertTo-Json -Depth 32), $utf8)
${PS_PROFILE_FN}
${PS_EMAIL_FN}
$email = Get-ClaudeEmail (Get-Profile $env:CLAUDE_CONFIG_DIR).conf
if (-not $email) { $email = 'unknown, run /login in Claude Code' }
Write-Host ('Done. Claude Code is signed in as: ' + $email)
Write-Host 'Restart Claude Code and type hi.'
}`;
}

/** Background mode on Windows: the job Task Scheduler runs every few minutes. */
export function usageJobPs1(url: string, token: string): string {
  return `# AI Account Tracker (by Deepak): report this PC's Claude accounts' usage (weekly and 5-hour session),
# every ${JOB_MINUTES} minutes while the PC is awake, and straight after it wakes (Task Scheduler).
# It asks Anthropic for the same numbers Claude Code's usage panel shows, so they are right however Claude is used:
# VS Code, Desktop, web or Terminal. It reports the default Claude Code profile and every extra one in a
# %USERPROFILE%\\.claude-* folder (a second account started with CLAUDE_CONFIG_DIR), each as its own account.
# It reads Claude Code's login from the profile's .credentials.json; the login only ever goes to Anthropic, never
# to the tracker. That login lasts a few hours; when it runs out the job has Claude Code renew it
# (claude -p /usage, which spends no tokens), so nobody has to sign in again.
# Anthropic doesn't document the usage address, so it may stop working after an update: the tracker's
# "No recent report" alert will show that.
$TrackerUrl = '${url}'
$TrackerToken = '${token}'
# Leave empty to use the account Claude Code is signed into (the default profile only).
$TrackerEmail = ''

${PS_PROFILE_FN}
${PS_EMAIL_FN}
${PS_USAGE_FN}
${PS_OWNER_FN}

$log = Join-Path $env:USERPROFILE '.claude\\tracker-usage-job.log'
function Write-Log([string]$message) {
  Add-Content -Path $log -Value ((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + ' ' + $message)
  $lines = @(Get-Content $log)
  if ($lines.Count -gt 200) { $lines[-200..-1] | Set-Content $log }
}

function Read-Login([string]$path) {
  $creds = $null
  try { $creds = Get-Content -Raw -Encoding UTF8 $path | ConvertFrom-Json } catch {}
  return @{ token = $creds.claudeAiOauth.accessToken; expires = [math]::Floor([double]$creds.claudeAiOauth.expiresAt / 1000) }
}
# The claude program: the one setup found, else PATH, else the usual install places, else the newest VS Code / Cursor extension's or Claude Desktop's.
function Find-Claude {
  $saved = Join-Path $env:USERPROFILE '.claude\\tracker-claude-path'
  if (Test-Path $saved) {
    $c = ([string](Get-Content -Raw $saved)).Trim()
    if ($c -and (Test-Path $c)) { return $c }
  }
  $cmd = Get-Command claude -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($cmd) { return $cmd.Source }
  foreach ($c in @((Join-Path $env:USERPROFILE '.local\\bin\\claude.exe'), (Join-Path $env:APPDATA 'npm\\claude.cmd'))) {
    if (Test-Path $c) { return $c }
  }
  $ext = Get-ChildItem -Path (Join-Path $env:USERPROFILE '.vscode\\extensions\\anthropic.claude-code-*\\resources\\native-binary\\claude.exe'), (Join-Path $env:USERPROFILE '.cursor\\extensions\\anthropic.claude-code-*\\resources\\native-binary\\claude.exe'), (Join-Path $env:APPDATA 'Claude\\claude-code\\*\\claude.exe') -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if ($ext) { return $ext.FullName }
  return $null
}

# One profile: $dir = its folder, empty for the default one.
function Send-Report([string]$dir) {
  $prof = Get-Profile $dir
  $email = Get-ClaudeEmail $prof.conf
  if (-not $dir -and $TrackerEmail) { $email = $TrackerEmail }
  $who = $email
  if (-not $who) { if ($dir) { $who = $dir } else { $who = 'default profile' } }
  $login = Read-Login $prof.creds
  # Claude Code's login lasts a few hours. When it has 10 minutes or less left, let Claude Code renew it the way it
  # always does: /usage spends no tokens, and Claude Code saves the renewed login for itself and for this job.
  if (-not $login.token -or ($login.expires - 600) -le [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()) {
    $claude = Find-Claude
    if ($claude) {
      $out = Join-Path $env:USERPROFILE '.claude\\tracker-usage-renew.txt'
      $before = $env:CLAUDE_CONFIG_DIR
      if ($dir) { $env:CLAUDE_CONFIG_DIR = $dir } else { Remove-Item Env:CLAUDE_CONFIG_DIR -ErrorAction SilentlyContinue }
      $work = $dir
      if (-not $work) { $work = Join-Path $env:USERPROFILE '.claude' }
      try {
        $p = Start-Process -FilePath $claude -ArgumentList '-p', '/usage', '--no-session-persistence' -WorkingDirectory $work -NoNewWindow -PassThru -RedirectStandardOutput $out -RedirectStandardError ($out + '.err')
        if (-not $p.WaitForExit(90000)) { $p.Kill() }
      } catch {}
      if ($before) { $env:CLAUDE_CONFIG_DIR = $before } else { Remove-Item Env:CLAUDE_CONFIG_DIR -ErrorAction SilentlyContinue }
      Remove-Item $out, ($out + '.err') -ErrorAction SilentlyContinue
      $login = Read-Login $prof.creds
    }
    if (-not $login.token) { Write-Log ($who + ': no Claude Code login found. Sign in to Claude Code once.'); return }
    if ($login.expires -le [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()) {
      if (-not $claude) { $claude = 'not found' }
      Write-Log ($who + ": Claude Code's login has run out and couldn't be renewed (claude program: " + $claude + '). Open Claude Code once.')
      return
    }
  }

  try {
    $usage = Invoke-RestMethod -Uri 'https://api.anthropic.com/api/oauth/usage' -TimeoutSec 15 -Headers @{ Authorization = ('Bearer ' + $login.token); 'anthropic-beta' = 'oauth-2025-04-20' }
  } catch {
    Write-Log ($who + ': Anthropic did not answer: ' + $_.Exception.Message)
    return
  }
  # Which account this login is. Claude Code's account file can name a different one than the login it holds
  # (e.g. after switching accounts in another app): Anthropic's answer wins, so the numbers go to the right account.
  $owner = Get-LoginEmail $login.token 15
  $login = $null
  if ($owner) {
    if ($email -and ($email.ToLower() -ne $owner.ToLower())) {
      Write-Log ($who + ": Claude Code's account file says " + $email + ' but its login is ' + $owner + ', so this reports ' + $owner + '. Run /login in Claude Code to make them match.')
    }
    $email = $owner
  }
  # The all-models weekly limit ("This week" on claude.ai), not a per-model one, and the 5-hour session.
  $u = Get-Usage $usage
  if ($null -eq $u.pct -or -not $email) { Write-Log ($who + ': Anthropic sent no weekly usage (not signed in, or the answer changed).'); return }

  $body = @{ email = $email; pct = [double]$u.pct; resets_at = $u.resets_at; session_pct = $u.session_pct; session_resets_at = $u.session_resets_at; via = 'job'; exact = $true; email_checked = [bool]$owner } | ConvertTo-Json -Compress
  $note = $email + ' ' + $u.pct + '% (5h ' + $u.session_pct + '%)'
  try {
    Invoke-RestMethod -Method Post -Uri $TrackerUrl -TimeoutSec 15 -ContentType 'application/json' -Body $body -Headers @{ Authorization = "Bearer $TrackerToken" } | Out-Null
    Write-Log ($note + ' -> tracker 200')
  } catch {
    $code = $null
    if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
    Write-Log ($note + ' -> tracker ' + $code + ' ' + $_.Exception.Message)
  }
}

Send-Report ''
Get-ChildItem -Path $env:USERPROFILE -Directory -Filter '.claude-*' -ErrorAction SilentlyContinue | Where-Object { Test-Path (Join-Path $_.FullName '.claude.json') } | ForEach-Object { Send-Report $_.FullName }
`;
}

/**
 * One paste into PowerShell for background mode: saves the job and registers a Task Scheduler task
 * for the signed-in user, every few minutes, run through a headless console so no window flashes.
 * No admin rights needed. Runs the job once straight away.
 */
export function windowsJobSetupCommand(url: string, token: string): string {
  return `& {
${PREAMBLE}
$script = @'
${usageJobPs1(url, token)}'@
$job = Join-Path $dir 'tracker-usage-job.ps1'
[IO.File]::WriteAllText($job, $script, $utf8)
$claude = Get-Command claude -ErrorAction SilentlyContinue | Select-Object -First 1
if ($claude) { [IO.File]::WriteAllText((Join-Path $dir 'tracker-claude-path'), $claude.Source, $utf8) }
elseif (-not (Get-ChildItem -Path (Join-Path $env:USERPROFILE '.vscode\\extensions\\anthropic.claude-code-*\\resources\\native-binary\\claude.exe') -ErrorAction SilentlyContinue)) {
  Write-Host "Note: Claude Code isn't installed, so the job can't renew its login when it runs out. Install it once:"
  Write-Host '  irm https://claude.ai/install.ps1 | iex'
}
$action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument ('--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File "' + $job + '"')
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes ${JOB_MINUTES})
$options = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
Register-ScheduledTask -TaskName '${WIN_TASK_NAME}' -Action $action -Trigger $trigger -Settings $options -Force | Out-Null
Write-Host 'Checking now...'
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $job
Get-Content (Join-Path $dir 'tracker-usage-job.log') -Tail 1
Write-Host 'Done. It reports every ${JOB_MINUTES} minutes while the PC is awake and you are signed in, and right after it wakes.'
}`;
}

/** Turns Windows background mode off and removes its files. */
export const WINDOWS_JOB_REMOVE_COMMAND = `Unregister-ScheduledTask -TaskName '${WIN_TASK_NAME}' -Confirm:$false; Remove-Item (Join-Path $env:USERPROFILE '.claude\\tracker-usage-job.ps1'), (Join-Path $env:USERPROFILE '.claude\\tracker-usage-job.log'), (Join-Path $env:USERPROFILE '.claude\\tracker-claude-path') -ErrorAction SilentlyContinue`;

/** settings.json snippet for doing Terminal mode by hand on Windows (replace YOUR-NAME). */
export const WINDOWS_STATUSLINE_SETTINGS = `{
  "statusLine": {
    "type": "command",
    "command": "powershell -NoProfile -ExecutionPolicy Bypass -File \\"C:/Users/YOUR-NAME/.claude/statusline.ps1\\""
  }
}`;
