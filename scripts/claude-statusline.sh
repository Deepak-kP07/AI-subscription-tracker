#!/usr/bin/env bash
# AI Account Tracker (by Deepak): show this Claude account's usage and report it automatically.
# Claude Code runs this after each reply. A report goes out when the % changes, else every 5 minutes.
# The line and the report use the all-models weekly % and the 5-hour session % from Anthropic, the numbers
# claude.ai's usage page shows. What Claude Code hands this script is only the fallback: on some plans its
# weekly % is one model's limit, and just after /login it can still be the previous account's.
# A second account started with CLAUDE_CONFIG_DIR (e.g. ~/.claude-acc2) reports as itself.
# Claude Code's login (macOS Keychain) is only ever sent to Anthropic, never to the tracker.
# The token is yours alone: it tells the tracker whose Claude Code sent the report.
TRACKER_URL="https://YOUR-TRACKER/api/tracker/usage-report"
TRACKER_TOKEN="PASTE-YOUR-TOKEN-FROM-THE-TRACKER"
# Leave empty to use the account Claude Code is signed into (read on every run, so /login is handled).
TRACKER_EMAIL=""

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
profile "$CLAUDE_CONFIG_DIR"

in=$(cat)
pct=$(jq -r '.rate_limits.seven_day.used_percentage // empty' <<<"$in" 2>/dev/null)
reset=$(jq -r '.rate_limits.seven_day.resets_at // empty' <<<"$in" 2>/dev/null)
spct=$(jq -r '.rate_limits.five_hour.used_percentage // empty' <<<"$in" 2>/dev/null)
sreset=$(jq -r '.rate_limits.five_hour.resets_at // empty' <<<"$in" 2>/dev/null)
email="${TRACKER_EMAIL:-$(jq -r '.oauthAccount.emailAddress // empty' "$conf" 2>/dev/null)}"

# One stamp per account: "<time> <Claude Code's weekly %> <weekly %> <5-hour %> <5-hour window end>", the last
# three from Anthropic ("-" when not known yet). Per account, so switching accounts shows and reports the new one
# straight away. Send as soon as a % changes (at most every 5 s), otherwise every 5 minutes so the tracker knows
# we're alive.
stamp="$HOME/.claude/.tracker-last-sent-${email//[^A-Za-z0-9]/_}"
now=$(date +%s)
# A sixth field, when known, is the email Anthropic gives for the login (shown on the line).
read_stamp() {
  last=0 lastpct="" weekly="" swk="" sres="" signed=""
  read -r last lastpct weekly swk sres signed 2>/dev/null < "$stamp"
  last=${last:-0}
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
  owner=$(curl -s -m "$1" https://api.anthropic.com/api/oauth/profile -H "Authorization: Bearer $login" -H "anthropic-beta: oauth-2025-04-20" | jq -r '.account.email // empty' 2>/dev/null)
  if [ -n "$owner" ]; then checked=true; else owner="$email"; fi
  jq -c --arg email "$owner" --argjson checked "$checked" '(([.limits[]? | select(.kind == "weekly_all")][0]) as $w | {pct: ($w.percent // .seven_day.utilization), resets_at: ($w.resets_at // .seven_day.resets_at)}) + (([.limits[]? | select(.kind == "session")][0]) as $s | {session_pct: ($s.percent // .five_hour.utilization), session_resets_at: ($s.resets_at // .five_hour.resets_at)}) | select(.pct != null) | {email: $email, pct, resets_at, session_pct, session_resets_at, via: "statusline", exact: true, email_checked: $checked}' <<<"$usage" 2>/dev/null
}
# A report from Anthropic -> the stamp.
save_stamp() {
  jq -r --arg now "$now" --arg r "${rounded:--}" '[$now, $r, (.pct + 0.5 | floor | tostring), ((.session_pct // 0) + 0.5 | floor | tostring),
    ((.session_resets_at // "") | tostring | (try (sub("\\.[0-9]+"; "") | sub("(\\+00:00|Z)$"; "Z") | fromdateiso8601 | tostring) catch "-")),
    (if .email_checked then .email else "-" end)] | join(" ")' <<<"$1" > "$stamp.tmp" 2>/dev/null \
    && mv "$stamp.tmp" "$stamp"
}
send_report() {
  curl -s -m 5 -X POST "$TRACKER_URL" -H "Authorization: Bearer $TRACKER_TOKEN" -H "Content-Type: application/json" -d "$1"
}
# What Claude Code handed us, for when Anthropic can't be asked.
fallback_report() {
  [ -z "$pct" ] && return
  jq -nc --arg email "$email" --argjson pct "$pct" --arg reset "$reset" --arg spct "$spct" --arg sreset "$sreset" \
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
    if [ -n "$body" ]; then save_stamp "$body"; read_stamp; else echo "$now ${rounded:--} ${weekly:--} ${swk:--} ${sres:--} ${signed:--}" > "$stamp"; body=$(fallback_report); fi
    [ -n "$body" ] && (send_report "$body" >/dev/null 2>&1 &)
  else
    echo "$now ${rounded:--} ${weekly:--} ${swk:--} ${sres:--} ${signed:--}" > "$stamp"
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
echo "${session}Week: $shown · ${signed:-${email:-not signed in}}"
