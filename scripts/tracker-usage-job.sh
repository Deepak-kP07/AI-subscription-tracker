#!/usr/bin/env bash
# AI Account Tracker (by Deepak): report this Mac's Claude accounts' usage (weekly and 5-hour session),
# every 5 minutes while the Mac is awake, and straight after it wakes or you log in (launchd).
# It asks Anthropic for the same numbers Claude Code's usage panel shows, so they are right however Claude is used:
# VS Code, Desktop, web or Terminal. It reports the default Claude Code profile and every extra one in a
# ~/.claude-* folder (a second account started with CLAUDE_CONFIG_DIR=~/.claude-acc2), each as its own account.
# It reads Claude Code's login from the macOS Keychain; the login only ever goes to Anthropic, never to the
# tracker. That login lasts a few hours; when it runs out the job has Claude Code renew it (claude -p /usage,
# which spends no tokens), so nobody has to sign in again. Anthropic doesn't document the usage address, so it
# may stop working after an update: the tracker's "No recent report" alert will show that.
TRACKER_URL="https://YOUR-TRACKER/api/tracker/usage-report"
TRACKER_TOKEN="PASTE-YOUR-TOKEN-FROM-THE-TRACKER"
# Leave empty to use the account Claude Code is signed into (the default profile only).
TRACKER_EMAIL=""

PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH" # launchd starts with a bare PATH; jq is usually from Homebrew
LOG="$HOME/.claude/tracker-usage-job.log"
log() {
  echo "$(date '+%Y-%m-%d %H:%M:%S') $*" >> "$LOG"
  tail -n 200 "$LOG" > "$LOG.tmp" 2>/dev/null && mv "$LOG.tmp" "$LOG"
}

profile() {
  if [ -n "$1" ]; then
    local d="${1%/}"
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
}
read_login() {
  local creds
  creds=$(read_creds)
  login=$(jq -r '.claudeAiOauth.accessToken // empty' <<<"$creds" 2>/dev/null)
  expires=$(jq -r '.claudeAiOauth.expiresAt // 0' <<<"$creds" 2>/dev/null)
  expires=$(( ${expires%.*} / 1000 ))
}
# The claude program: the one setup found, else the usual install places, else the newest VS Code / Cursor extension's or Claude Desktop's.
find_claude() {
  local c
  c=$(cat "$HOME/.claude/tracker-claude-path" 2>/dev/null)
  if [ -n "$c" ] && [ -x "$c" ]; then echo "$c"; return; fi
  for c in "$HOME/.local/bin/claude" "$HOME/.claude/local/claude" /opt/homebrew/bin/claude /usr/local/bin/claude "$HOME/.npm-global/bin/claude"; do
    if [ -x "$c" ]; then echo "$c"; return; fi
  done
  ls -t "$HOME"/.vscode/extensions/anthropic.claude-code-*/resources/native-binary/claude \
    "$HOME"/.cursor/extensions/anthropic.claude-code-*/resources/native-binary/claude \
    "$HOME/Library/Application Support/Claude/claude-code"/*/claude 2>/dev/null | head -n 1
}

# One profile: $1 = its folder, empty for the default one.
report() {
  local dir="$1" login expires claude usage body email pct spct code owner checked=false
  profile "$dir"
  email=$(jq -r '.oauthAccount.emailAddress // empty' "$conf" 2>/dev/null)
  [ -z "$dir" ] && [ -n "$TRACKER_EMAIL" ] && email="$TRACKER_EMAIL"
  local who="${email:-${dir:-default profile}}"
  read_login
  # Claude Code's login lasts a few hours. When it has 10 minutes or less left, let Claude Code renew it the way it
  # always does: /usage spends no tokens, and Claude Code saves the renewed login for itself and for this job.
  if [ -z "$login" ] || [ $((expires - 600)) -le "$(date +%s)" ]; then
    claude=$(find_claude)
    if [ -n "$claude" ]; then
      (
        cd "${dir:-$HOME/.claude}" || exit
        if [ -n "$dir" ]; then export CLAUDE_CONFIG_DIR="$dir"; else unset CLAUDE_CONFIG_DIR; fi
        perl -e 'alarm shift; exec @ARGV' 90 "$claude" -p /usage --no-session-persistence
      ) >/dev/null 2>&1
      read_login
    fi
    if [ -z "$login" ]; then log "$who: no Claude Code login found. Sign in to Claude Code once (and allow Keychain access)."; return; fi
    if [ "$expires" -le "$(date +%s)" ]; then
      log "$who: Claude Code's login has run out and couldn't be renewed (claude program: ${claude:-not found}). Open Claude Code once."
      return
    fi
  fi

  usage=$(curl -s -m 15 https://api.anthropic.com/api/oauth/usage \
    -H "Authorization: Bearer $login" -H "anthropic-beta: oauth-2025-04-20")
  # Which account this login is. Claude Code's account file can name a different one than the login it holds
  # (e.g. after switching accounts in another app): Anthropic's answer wins, so the numbers go to the right account.
  owner=$(curl -s -m 15 https://api.anthropic.com/api/oauth/profile -H "Authorization: Bearer $login" -H "anthropic-beta: oauth-2025-04-20" | jq -r '.account.email // empty' 2>/dev/null)
  unset login
  if [ -n "$owner" ]; then
    if [ -n "$email" ] && [ "$(tr '[:upper:]' '[:lower:]' <<<"$email")" != "$(tr '[:upper:]' '[:lower:]' <<<"$owner")" ]; then
      log "$who: Claude Code's account file says $email but its login is $owner, so this reports $owner. Run /login in Claude Code to make them match."
    fi
    email="$owner" checked=true
  fi
  # The all-models weekly limit ("This week" on claude.ai), not a per-model one, and the 5-hour session.
  body=$(jq -c --arg email "$email" --argjson checked "$checked" '(([.limits[]? | select(.kind == "weekly_all")][0]) as $w | {pct: ($w.percent // .seven_day.utilization), resets_at: ($w.resets_at // .seven_day.resets_at)}) + (([.limits[]? | select(.kind == "session")][0]) as $s | {session_pct: ($s.percent // .five_hour.utilization), session_resets_at: ($s.resets_at // .five_hour.resets_at)}) | select(.pct != null) | {email: $email, pct, resets_at, session_pct, session_resets_at, via: "job", exact: true, email_checked: $checked}' <<<"$usage" 2>/dev/null)
  if [ -z "$body" ] || [ -z "$email" ]; then log "$who: Anthropic sent no weekly usage (not signed in, or the answer changed)."; return; fi
  pct=$(jq -r '.pct' <<<"$body")
  spct=$(jq -r '.session_pct // "?"' <<<"$body")
  code=$(curl -s -m 15 -o /dev/null -w '%{http_code}' -X POST "$TRACKER_URL" \
    -H "Authorization: Bearer $TRACKER_TOKEN" -H "Content-Type: application/json" -d "$body")
  log "$email $pct% (5h $spct%) -> tracker $code"
}

report ""
for d in "$HOME"/.claude-*/; do
  [ -f "$d.claude.json" ] && report "${d%/}"
done
