# AI Account Tracker (by Deepak): report this PC's Claude accounts' usage (weekly and 5-hour session),
# every 5 minutes while the PC is awake, and straight after it wakes (Task Scheduler).
# It asks Anthropic for the same numbers Claude Code's usage panel shows, so they are right however Claude is used:
# VS Code, Desktop, web or Terminal. It reports the default Claude Code profile and every extra one in a
# %USERPROFILE%\.claude-* folder (a second account started with CLAUDE_CONFIG_DIR), each as its own account.
# It reads Claude Code's login from the profile's .credentials.json; the login only ever goes to Anthropic, never
# to the tracker. That login lasts a few hours; when it runs out the job has Claude Code renew it
# (claude -p /usage, which spends no tokens), so nobody has to sign in again.
# Anthropic doesn't document the usage address, so it may stop working after an update: the tracker's
# "No recent report" alert will show that.
$TrackerUrl = 'https://YOUR-TRACKER/api/tracker/usage-report'
$TrackerToken = 'PASTE-YOUR-TOKEN-FROM-THE-TRACKER'
# Leave empty to use the account Claude Code is signed into (the default profile only).
$TrackerEmail = ''

function Get-Profile([string]$dir) {
  if ($dir) { return @{ dir = $dir; conf = (Join-Path $dir '.claude.json'); creds = (Join-Path $dir '.credentials.json') } }
  return @{ dir = ''; conf = (Join-Path $env:USERPROFILE '.claude.json'); creds = (Join-Path $env:USERPROFILE '.claude\.credentials.json') }
}
function Get-ClaudeEmail([string]$conf) {
  $text = $null
  try { $text = [IO.File]::ReadAllText($conf) } catch { return $null }
  $m = [regex]::Match($text, '"oauthAccount"\s*:\s*\{[^{}]*?"emailAddress"\s*:\s*"([^"]+)"')
  if ($m.Success) { return $m.Groups[1].Value }
  try { return ($text | ConvertFrom-Json).oauthAccount.emailAddress } catch { return $null }
}
function Get-Usage($usage) {
  $w = @($usage.limits | Where-Object { $_.kind -eq 'weekly_all' }) | Select-Object -First 1
  if ($w) { $pct = $w.percent; $reset = $w.resets_at } else { $pct = $usage.seven_day.utilization; $reset = $usage.seven_day.resets_at }
  $s = @($usage.limits | Where-Object { $_.kind -eq 'session' }) | Select-Object -First 1
  if ($s) { $spct = $s.percent; $sreset = $s.resets_at } else { $spct = $usage.five_hour.utilization; $sreset = $usage.five_hour.resets_at }
  if ($reset -is [datetime]) { $reset = $reset.ToUniversalTime().ToString('o') }
  if ($sreset -is [datetime]) { $sreset = $sreset.ToUniversalTime().ToString('o') }
  return @{ pct = $pct; resets_at = $reset; session_pct = $spct; session_resets_at = $sreset }
}
function Get-LoginEmail([string]$token, [int]$timeout) {
  try {
    $p = Invoke-RestMethod -Uri 'https://api.anthropic.com/api/oauth/profile' -TimeoutSec $timeout -Headers @{ Authorization = ('Bearer ' + $token); 'anthropic-beta' = 'oauth-2025-04-20' }
    if ($p.account.email) { return [string]$p.account.email }
  } catch {}
  return $null
}

$log = Join-Path $env:USERPROFILE '.claude\tracker-usage-job.log'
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
  $saved = Join-Path $env:USERPROFILE '.claude\tracker-claude-path'
  if (Test-Path $saved) {
    $c = ([string](Get-Content -Raw $saved)).Trim()
    if ($c -and (Test-Path $c)) { return $c }
  }
  $cmd = Get-Command claude -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($cmd) { return $cmd.Source }
  foreach ($c in @((Join-Path $env:USERPROFILE '.local\bin\claude.exe'), (Join-Path $env:APPDATA 'npm\claude.cmd'))) {
    if (Test-Path $c) { return $c }
  }
  $ext = Get-ChildItem -Path (Join-Path $env:USERPROFILE '.vscode\extensions\anthropic.claude-code-*\resources\native-binary\claude.exe'), (Join-Path $env:USERPROFILE '.cursor\extensions\anthropic.claude-code-*\resources\native-binary\claude.exe'), (Join-Path $env:APPDATA 'Claude\claude-code\*\claude.exe') -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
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
      $out = Join-Path $env:USERPROFILE '.claude\tracker-usage-renew.txt'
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
