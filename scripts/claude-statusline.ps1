# AI Account Tracker (by Deepak): show this Claude account's usage and report it automatically (Windows).
# Claude Code runs this after each reply. A report goes out when the % changes, else every 5 minutes.
# The line and the report use the all-models weekly % and the 5-hour session % from Anthropic, the numbers
# claude.ai's usage page shows. What Claude Code hands this script is only the fallback: on some plans its
# weekly % is one model's limit, and just after /login it can still be the previous account's.
# A second account started with CLAUDE_CONFIG_DIR reports as itself.
# Claude Code's login is only ever sent to Anthropic, never to the tracker.
# The token is yours alone: it tells the tracker whose Claude Code sent the report.
$TrackerUrl = 'https://YOUR-TRACKER/api/tracker/usage-report'
$TrackerToken = 'PASTE-YOUR-TOKEN-FROM-THE-TRACKER'
# Leave empty to use the account Claude Code is signed into (read on every run, so /login is handled).
$TrackerEmail = ''

$ErrorActionPreference = 'SilentlyContinue'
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
  $stamp = Join-Path $env:USERPROFILE ('.claude\.tracker-last-sent-' + ($email -replace '[^A-Za-z0-9]', '_'))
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
