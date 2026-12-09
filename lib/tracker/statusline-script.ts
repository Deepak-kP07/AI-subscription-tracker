// The two ways a Mac reports automatic usage, both filled in by the "Set up auto usage" dialog with the
// tracker URL and the person's own token:
//  - Terminal mode: Claude Code's status line runs statusline.sh after each reply (Terminal Claude Code only).
//  - Background mode: a launchd job runs tracker-usage-job.sh every 5 minutes (and on wake and at login) and
//    asks Anthropic for the weekly % the way Claude Code's usage panel does, so it works for VS Code, Desktop
//    and web too. When Claude Code's short-lived login runs out, the job has Claude Code renew it.
// scripts/claude-statusline.sh and scripts/tracker-usage-job.sh are the same text with placeholders
// (usage-report.test.ts keeps them identical).

export const URL_PLACEHOLDER = "https://YOUR-TRACKER/api/tracker/usage-report";
export const TOKEN_PLACEHOLDER = "PASTE-YOUR-TOKEN-FROM-THE-TRACKER";

/** Where the script lives: the Mac's home folder, not the project. */
export const SCRIPT_PATH = "~/.claude/statusline.sh";

/**
 * jq: Anthropic's usage reply -> {pct, resets_at} for the all-models weekly limit, the "This week" number on
 * claude.ai's usage page (plans with per-model weekly limits list those as extra rows; they are not used),
 * plus {session_pct, session_resets_at} for the 5-hour session limit.
 */
const USAGE_JQ = `(([.limits[]? | select(.kind == "weekly_all")][0]) as $w | {pct: ($w.percent // .seven_day.utilization), resets_at: ($w.resets_at // .seven_day.resets_at)}) + (([.limits[]? | select(.kind == "session")][0]) as $s | {session_pct: ($s.percent // .five_hour.utilization), session_resets_at: ($s.resets_at // .five_hour.resets_at)})`;

/**
 * Anthropic's answer to "which account is this login?" (the call Claude Code makes itself; .account.email).
 * Claude Code's account file (.claude.json) can name a different account than the login it holds, e.g. after
 * switching accounts in another app, so reports use this email and say so (email_checked).
 */
export const PROFILE_URL = "https://api.anthropic.com/api/oauth/profile";

/**
 * Bash: which Claude Code profile to read, from a profile folder ($1; empty = the default one). People with a
 * second account start Claude Code with CLAUDE_CONFIG_DIR=~/.claude-acc2 (often an alias); that profile keeps
 * its own account file and its own Keychain login, named after a hash of the folder. Sets conf, svc, svc2, credfile.
 */
const PROFILE_FN = `profile() {
  if [ -n "$1" ]; then
    local d="\${1%/}"
    conf="$d/.claude.json"
    credfile="$d/.credentials.json"
    svc="Claude Code-credentials-$(printf '%s' "$1" | shasum -a 256 | cut -c1-8)"
    svc2="Claude Code-credentials-$(printf '%s' "$d" | shasum -a 256 | cut -c1-8)"
  else
    conf="$HOME/.claude.json"
    credfile="$HOME/.claude/.credentials.json"
    svc="Claude Code-credentials"
    svc2="$svc"
  fi
}
# The profile's login (from the Keychain, or the file Claude Code uses without one). Only ever sent to Anthropic.
read_creds() {
  security find-generic-password -s "$svc" -w 2>/dev/null || security find-generic-password -s "$svc2" -w 2>/dev/null || cat "$credfile" 2>/dev/null
}`;

export function statuslineScript(url: string, token: string): string {
  return `#!/usr/bin/env bash
# AI Account Tracker (by Deepak): show this Claude account's usage and report it automatically.
# Claude Code runs this after each reply. A report goes out when the % changes, else every 5 minutes.
# The line and the report use the all-models weekly % and the 5-hour session % from Anthropic, the numbers
# claude.ai's usage page shows. What Claude Code hands this script is only the fallback: on some plans its
# weekly % is one model's limit, and just after /login it can still be the previous account's.
# A second account started with CLAUDE_CONFIG_DIR (e.g. ~/.claude-acc2) reports as itself.
# Claude Code's login (macOS Keychain) is only ever sent to Anthropic, never to the tracker.
# The token is yours alone: it tells the tracker whose Claude Code sent the report.
TRACKER_URL="${url}"
TRACKER_TOKEN="${token}"
# Leave empty to use the account Claude Code is signed into (read on every run, so /login is handled).
TRACKER_EMAIL=""

${PROFILE_FN}
profile "$CLAUDE_CONFIG_DIR"

in=$(cat)
pct=$(jq -r '.rate_limits.seven_day.used_percentage // empty' <<<"$in" 2>/dev/null)
reset=$(jq -r '.rate_limits.seven_day.resets_at // empty' <<<"$in" 2>/dev/null)
spct=$(jq -r '.rate_limits.five_hour.used_percentage // empty' <<<"$in" 2>/dev/null)
sreset=$(jq -r '.rate_limits.five_hour.resets_at // empty' <<<"$in" 2>/dev/null)
email="\${TRACKER_EMAIL:-$(jq -r '.oauthAccount.emailAddress // empty' "$conf" 2>/dev/null)}"

# One stamp per account: "<time> <Claude Code's weekly %> <weekly %> <5-hour %> <5-hour window end>", the last
# three from Anthropic ("-" when not known yet). Per account, so switching accounts shows and reports the new one
# straight away. Send as soon as a % changes (at most every 5 s), otherwise every 5 minutes so the tracker knows
# we're alive.
stamp="$HOME/.claude/.tracker-last-sent-\${email//[^A-Za-z0-9]/_}"
now=$(date +%s)
# A sixth field, when known, is the email Anthropic gives for the login (shown on the line).
read_stamp() {
  last=0 lastpct="" weekly="" swk="" sres="" signed=""
  read -r last lastpct weekly swk sres signed 2>/dev/null < "$stamp"
  last=\${last:-0}
  [ "$lastpct" = "-" ] && lastpct=""
  [ "$weekly" = "-" ] && weekly=""
  [ "$swk" = "-" ] && swk=""
  [ "$sres" = "-" ] && sres=""
}
read_stamp
rounded=$([ -n "$pct" ] && printf '%.0f' "$pct")
srounded=$([ -n "$spct" ] && printf '%.0f' "$spct")
age=$((now - last))
due=""
if [ -n "$rounded" ] && [ "$rounded" != "$lastpct" ] && [ "$age" -ge 5 ]; then due=1; fi
if [ -n "$srounded" ] && [ -n "$swk" ] && [ "$srounded" != "$swk" ] && [ "$age" -ge 30 ]; then due=1; fi
if [ "$age" -ge 300 ]; then due=1; fi

# Anthropic's numbers for this account, as a tracker report (nothing when the login can't be read).
# The account is the one Anthropic names for this login: Claude Code's account file can name another one.
fetch_usage() {
  local login usage owner checked=false
  login=$(jq -r '.claudeAiOauth.accessToken // empty' <<<"$(read_creds)" 2>/dev/null)
  [ -z "$login" ] && return
  usage=$(curl -s -m "$1" https://api.anthropic.com/api/oauth/usage -H "Authorization: Bearer $login" -H "anthropic-beta: oauth-2025-04-20")
  owner=$(curl -s -m "$1" ${PROFILE_URL} -H "Authorization: Bearer $login" -H "anthropic-beta: oauth-2025-04-20" | jq -r '.account.email // empty' 2>/dev/null)
  if [ -n "$owner" ]; then checked=true; else owner="$email"; fi
  jq -c --arg email "$owner" --argjson checked "$checked" '${USAGE_JQ} | select(.pct != null) | {email: $email, pct, resets_at, session_pct, session_resets_at, via: "statusline", exact: true, email_checked: $checked}' <<<"$usage" 2>/dev/null
}
# A report from Anthropic -> the stamp.
save_stamp() {
  jq -r --arg now "$now" --arg r "\${rounded:--}" '[$now, $r, (.pct + 0.5 | floor | tostring), ((.session_pct // 0) + 0.5 | floor | tostring),
    ((.session_resets_at // "") | tostring | (try (sub("\\\\.[0-9]+"; "") | sub("(\\\\+00:00|Z)$"; "Z") | fromdateiso8601 | tostring) catch "-")),
    (if .email_checked then .email else "-" end)] | join(" ")' <<<"$1" > "$stamp.tmp" 2>/dev/null \\
    && mv "$stamp.tmp" "$stamp"
}
send_report() {
  curl -s -m 5 -X POST "$TRACKER_URL" -H "Authorization: Bearer $TRACKER_TOKEN" -H "Content-Type: application/json" -d "$1"
}
# What Claude Code handed us, for when Anthropic can't be asked.
fallback_report() {
  [ -z "$pct" ] && return
  jq -nc --arg email "$email" --argjson pct "$pct" --arg reset "$reset" --arg spct "$spct" --arg sreset "$sreset" \\
    '{email: $email, pct: $pct, resets_at: (if $reset == "" then null else ($reset | tonumber? // $reset) end),
      session_pct: (if $spct == "" then null else ($spct | tonumber) end),
      session_resets_at: (if $sreset == "" then null else ($sreset | tonumber? // $sreset) end), via: "statusline"}' 2>/dev/null
}

if [ -n "$email" ] && [ -n "$due" ]; then
  mkdir -p "$HOME/.claude"
  if [ -z "$weekly" ] || [ -z "$swk" ]; then
    # First time for this account (e.g. just after /login, or a new profile): ask Anthropic now (3 s at most),
    # so the line shows this account's numbers and not what Claude Code still has from the previous one.
    body=$(fetch_usage 3)
    if [ -n "$body" ]; then save_stamp "$body"; read_stamp; else echo "$now \${rounded:--} \${weekly:--} \${swk:--} \${sres:--} \${signed:--}" > "$stamp"; body=$(fallback_report); fi
    [ -n "$body" ] && (send_report "$body" >/dev/null 2>&1 &)
  else
    echo "$now \${rounded:--} \${weekly:--} \${swk:--} \${sres:--} \${signed:--}" > "$stamp"
    # In the background, so the status line never waits on the network.
    (
      body=$(fetch_usage 5)
      if [ -n "$body" ]; then save_stamp "$body"; else body=$(fallback_report); fi
      [ -n "$body" ] && send_report "$body"
    ) >/dev/null 2>&1 &
  fi
fi

# Anthropic's numbers once fetched (so this matches claude.ai and the tracker), else Claude Code's.
if [ -n "$weekly" ]; then shown="$weekly%"; elif [ -n "$pct" ]; then shown=$(printf '%.0f%%' "$pct"); else shown="–"; fi
if [ -n "$swk" ]; then
  # A finished 5-hour window is 0 until the next message starts a new one.
  if [ -n "$sres" ] && [ "$sres" -gt "$now" ] 2>/dev/null; then session="5h: $swk% · "; else session="5h: 0% · "; fi
elif [ -n "$srounded" ]; then session="5h: $srounded% · "; else session=""; fi
[ "$signed" = "-" ] && signed=""
echo "\${session}Week: $shown · \${signed:-\${email:-not signed in}}"
`;
}

export const STATUSLINE_SETTINGS = `{
  "statusLine": { "type": "command", "command": "${SCRIPT_PATH}" }
}`;

/**
 * One paste into Terminal does the whole setup: checks jq, saves the script to ~/.claude, makes it
 * runnable, and adds statusLine to ~/.claude/settings.json (keeping a .bak copy). Runs in its own
 * bash, so a failure never closes the person's Terminal window.
 */
export function setupCommand(url: string, token: string): string {
  return `bash <<'TRACKER_SETUP'
set -e
if ! command -v jq >/dev/null 2>&1; then
  echo "jq is missing. Install it first (Mac: brew install jq), then paste this again."
  exit 1
fi
mkdir -p "$HOME/.claude"
cat > "$HOME/.claude/statusline.sh" <<'TRACKER_SCRIPT'
${statuslineScript(url, token)}TRACKER_SCRIPT
chmod +x "$HOME/.claude/statusline.sh"
settings="$HOME/.claude/settings.json"
if [ -f "$settings" ]; then
  cp "$settings" "$settings.bak"
  jq '.statusLine = {"type": "command", "command": "${SCRIPT_PATH}"}' "$settings" > "$settings.tmp"
  mv "$settings.tmp" "$settings"
else
  echo '{"statusLine": {"type": "command", "command": "${SCRIPT_PATH}"}}' | jq . > "$settings"
fi
email=$(jq -r '.oauthAccount.emailAddress // empty' "\${CLAUDE_CONFIG_DIR:-$HOME}/.claude.json" 2>/dev/null)
echo "Done. Claude Code is signed in as: \${email:-unknown, run /login in Claude Code}"
echo "Restart Claude Code and type hi."
TRACKER_SETUP`;
}

// ---- Background mode (Mac) ----------------------------------------------------------------------

export const JOB_PATH = "~/.claude/tracker-usage-job.sh";
export const JOB_LOG = "~/.claude/tracker-usage-job.log";
/** Where the setup command notes which claude program it found, for the job to renew the login with. */
export const JOB_CLAUDE_PATH = "~/.claude/tracker-claude-path";
export const JOB_LABEL = "com.aitracker.usage-report";
/** Minutes between background reports. */
export const JOB_MINUTES = 5;

export function usageJobScript(url: string, token: string): string {
  return `#!/usr/bin/env bash
# AI Account Tracker (by Deepak): report this Mac's Claude accounts' usage (weekly and 5-hour session),
# every ${JOB_MINUTES} minutes while the Mac is awake, and straight after it wakes or you log in (launchd).
# It asks Anthropic for the same numbers Claude Code's usage panel shows, so they are right however Claude is used:
# VS Code, Desktop, web or Terminal. It reports the default Claude Code profile and every extra one in a
# ~/.claude-* folder (a second account started with CLAUDE_CONFIG_DIR=~/.claude-acc2), each as its own account.
# It reads Claude Code's login from the macOS Keychain; the login only ever goes to Anthropic, never to the
# tracker. That login lasts a few hours; when it runs out the job has Claude Code renew it (claude -p /usage,
# which spends no tokens), so nobody has to sign in again. Anthropic doesn't document the usage address, so it
# may stop working after an update: the tracker's "No recent report" alert will show that.
TRACKER_URL="${url}"
TRACKER_TOKEN="${token}"
# Leave empty to use the account Claude Code is signed into (the default profile only).
TRACKER_EMAIL=""

PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH" # launchd starts with a bare PATH; jq is usually from Homebrew
LOG="$HOME/.claude/tracker-usage-job.log"
log() {
  echo "$(date '+%Y-%m-%d %H:%M:%S') $*" >> "$LOG"
  tail -n 200 "$LOG" > "$LOG.tmp" 2>/dev/null && mv "$LOG.tmp" "$LOG"
}

${PROFILE_FN}
read_login() {
  local creds
  creds=$(read_creds)
  login=$(jq -r '.claudeAiOauth.accessToken // empty' <<<"$creds" 2>/dev/null)
  expires=$(jq -r '.claudeAiOauth.expiresAt // 0' <<<"$creds" 2>/dev/null)
  expires=$(( \${expires%.*} / 1000 ))
}
# The claude program: the one setup found, else the usual install places, else the newest VS Code / Cursor extension's or Claude Desktop's.
find_claude() {
  local c
  c=$(cat "$HOME/.claude/tracker-claude-path" 2>/dev/null)
  if [ -n "$c" ] && [ -x "$c" ]; then echo "$c"; return; fi
  for c in "$HOME/.local/bin/claude" "$HOME/.claude/local/claude" /opt/homebrew/bin/claude /usr/local/bin/claude "$HOME/.npm-global/bin/claude"; do
    if [ -x "$c" ]; then echo "$c"; return; fi
  done
  ls -t "$HOME"/.vscode/extensions/anthropic.claude-code-*/resources/native-binary/claude \\
    "$HOME"/.cursor/extensions/anthropic.claude-code-*/resources/native-binary/claude \\
    "$HOME/Library/Application Support/Claude/claude-code"/*/claude 2>/dev/null | head -n 1
}

# One profile: $1 = its folder, empty for the default one.
report() {
  local dir="$1" login expires claude usage body email pct spct code owner checked=false
  profile "$dir"
  email=$(jq -r '.oauthAccount.emailAddress // empty' "$conf" 2>/dev/null)
  [ -z "$dir" ] && [ -n "$TRACKER_EMAIL" ] && email="$TRACKER_EMAIL"
  local who="\${email:-\${dir:-default profile}}"
  read_login
  # Claude Code's login lasts a few hours. When it has 10 minutes or less left, let Claude Code renew it the way it
  # always does: /usage spends no tokens, and Claude Code saves the renewed login for itself and for this job.
  if [ -z "$login" ] || [ $((expires - 600)) -le "$(date +%s)" ]; then
    claude=$(find_claude)
    if [ -n "$claude" ]; then
      (
        cd "\${dir:-$HOME/.claude}" || exit
        if [ -n "$dir" ]; then export CLAUDE_CONFIG_DIR="$dir"; else unset CLAUDE_CONFIG_DIR; fi
        perl -e 'alarm shift; exec @ARGV' 90 "$claude" -p /usage --no-session-persistence
      ) >/dev/null 2>&1
      read_login
    fi
    if [ -z "$login" ]; then log "$who: no Claude Code login found. Sign in to Claude Code once (and allow Keychain access)."; return; fi
    if [ "$expires" -le "$(date +%s)" ]; then
      log "$who: Claude Code's login has run out and couldn't be renewed (claude program: \${claude:-not found}). Open Claude Code once."
      return
    fi
  fi

  usage=$(curl -s -m 15 https://api.anthropic.com/api/oauth/usage \\
    -H "Authorization: Bearer $login" -H "anthropic-beta: oauth-2025-04-20")
  # Which account this login is. Claude Code's account file can name a different one than the login it holds
  # (e.g. after switching accounts in another app): Anthropic's answer wins, so the numbers go to the right account.
  owner=$(curl -s -m 15 ${PROFILE_URL} -H "Authorization: Bearer $login" -H "anthropic-beta: oauth-2025-04-20" | jq -r '.account.email // empty' 2>/dev/null)
  unset login
  if [ -n "$owner" ]; then
    if [ -n "$email" ] && [ "$(tr '[:upper:]' '[:lower:]' <<<"$email")" != "$(tr '[:upper:]' '[:lower:]' <<<"$owner")" ]; then
      log "$who: Claude Code's account file says $email but its login is $owner, so this reports $owner. Run /login in Claude Code to make them match."
    fi
    email="$owner" checked=true
  fi
  # The all-models weekly limit ("This week" on claude.ai), not a per-model one, and the 5-hour session.
  body=$(jq -c --arg email "$email" --argjson checked "$checked" '${USAGE_JQ} | select(.pct != null) | {email: $email, pct, resets_at, session_pct, session_resets_at, via: "job", exact: true, email_checked: $checked}' <<<"$usage" 2>/dev/null)
  if [ -z "$body" ] || [ -z "$email" ]; then log "$who: Anthropic sent no weekly usage (not signed in, or the answer changed)."; return; fi
  pct=$(jq -r '.pct' <<<"$body")
  spct=$(jq -r '.session_pct // "?"' <<<"$body")
  code=$(curl -s -m 15 -o /dev/null -w '%{http_code}' -X POST "$TRACKER_URL" \\
    -H "Authorization: Bearer $TRACKER_TOKEN" -H "Content-Type: application/json" -d "$body")
  log "$email $pct% (5h $spct%) -> tracker $code"
}

report ""
for d in "$HOME"/.claude-*/; do
  [ -f "$d.claude.json" ] && report "\${d%/}"
done
`;
}

// launchd's StartInterval skips runs while the Mac sleeps; StartCalendarInterval catches up on wake.
const CALENDAR = Array.from({ length: 60 / JOB_MINUTES }, (_, i) => `<dict><key>Minute</key><integer>${i * JOB_MINUTES}</integer></dict>`).join("");

/**
 * One paste into Terminal for background mode: saves the job, notes where claude is (for renewing the
 * login), registers it with launchd (every few minutes on the clock, on wake and at login) and runs it
 * once, so the Keychain question comes up now.
 */
export function jobSetupCommand(url: string, token: string): string {
  return `bash <<'TRACKER_SETUP'
set -e
if [ "$(uname)" != "Darwin" ]; then echo "Background mode is for Macs. Use Terminal mode instead."; exit 1; fi
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v jq >/dev/null 2>&1; then
  echo "jq is missing. Install it first (brew install jq), then paste this again."
  exit 1
fi
mkdir -p "$HOME/.claude" "$HOME/Library/LaunchAgents"
cat > "$HOME/.claude/tracker-usage-job.sh" <<'TRACKER_JOB'
${usageJobScript(url, token)}TRACKER_JOB
chmod +x "$HOME/.claude/tracker-usage-job.sh"
command -v claude > "$HOME/.claude/tracker-claude-path" 2>/dev/null || rm -f "$HOME/.claude/tracker-claude-path"
if [ ! -s "$HOME/.claude/tracker-claude-path" ] && ! ls "$HOME"/.vscode/extensions/anthropic.claude-code-*/resources/native-binary/claude >/dev/null 2>&1; then
  echo "Note: Claude Code isn't installed, so the job can't renew its login when it runs out. Install it once:"
  echo "  curl -fsSL https://claude.ai/install.sh | bash"
fi
plist="$HOME/Library/LaunchAgents/${JOB_LABEL}.plist"
cat > "$plist" <<TRACKER_PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${JOB_LABEL}</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$HOME/.claude/tracker-usage-job.sh</string></array>
  <key>RunAtLoad</key><true/>
  <key>StartCalendarInterval</key><array>${CALENDAR}</array>
</dict>
</plist>
TRACKER_PLIST
launchctl bootout "gui/$(id -u)" "$plist" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$plist"
echo "Checking now. If macOS asks about \"Claude Code-credentials\", type your Mac password and click Always Allow."
bash "$HOME/.claude/tracker-usage-job.sh"
echo "$(tail -n 1 "$HOME/.claude/tracker-usage-job.log")"
echo "Done. It reports every ${JOB_MINUTES} minutes while the Mac is awake, right after it wakes, and after a restart."
TRACKER_SETUP`;
}

/** Turns background mode off and removes its files. */
export const JOB_REMOVE_COMMAND = `launchctl bootout "gui/$(id -u)" ~/Library/LaunchAgents/${JOB_LABEL}.plist 2>/dev/null; rm -f ~/Library/LaunchAgents/${JOB_LABEL}.plist ${JOB_PATH} ${JOB_LOG} ${JOB_CLAUDE_PATH}`;
