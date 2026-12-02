#!/usr/bin/env bash
# Stage link for the worktree this script is in, betting switch OFF, today's export (read-only). API on 127.0.0.1:8030, built app on port 4291.
#
# It never serves a build it did not make: it builds the switch-OFF bundle itself (VITE_PH_BETTING=0, SET in the build's environment, because a
# variable that is merely unset can still be filled in from a git-ignored app/web/.env.local; the app reads the switch as on only when it is "1") into a temp directory (not app/web/dist,
# so a later test build in the worktree cannot change what a running stage serves), scans that bundle for every string in
# app/web/src/betting/markers.json, and refuses to start if one is there. It also refuses to start if 8030 or 4291 is already taken, and says which
# process holds it.
#
# Two ways in: (1) same Wi-Fi: http://<this Mac>:4291  (2) a Cloudflare quick tunnel, tried 3 times.
# If the tunnel cannot be opened the app stays up for the Wi-Fi link. Ctrl-C stops everything.
# A Discord post is made only if JARVIS_DISCORD_WEBHOOK is already set in the environment (never written anywhere).
set -uo pipefail
WT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"   # the worktree this script lives in
EXPORT_DIR="${APP_EXPORT_DIR:-$HOME/Downloads/nba-prediction/data/export/latest}"
API_PORT=8030
WEB_PORT=4291
LOG="$(mktemp -d)"
DIST="$LOG/dist"
pids=()
failed=0
# The log dir holds the tunnel log with the public URL: removed on exit, kept (and its path printed) only after a failure.
cleanup() {
  [ "${#pids[@]}" -gt 0 ] && kill "${pids[@]}" 2>/dev/null
  rm -rf "$DIST"
  if [ "$failed" = 1 ]; then echo "stopped; logs kept in $LOG"; else rm -rf "$LOG"; echo stopped; fi
}
trap cleanup EXIT
die() { failed=1; echo "$*" >&2; exit 1; }

# --- the two ports must be free: a health check that passes against someone else's server would publish that server
holder() { lsof -nP -iTCP:"$1" -sTCP:LISTEN 2>/dev/null | awk 'NR>1 {printf "%s (pid %s, user %s)\n", $1, $2, $3}' | sort -u | head -3; }
ports_free() {
  local busy=0 port who
  for port in "$API_PORT" "$WEB_PORT"; do
    who="$(holder "$port")"
    if [ -n "$who" ]; then echo "port $port is already in use by: $who" >&2; busy=1; fi
  done
  [ "$busy" = 0 ] || { echo "not starting: stop that process, or it is another stage that is already serving." >&2; return 1; }
}
ports_free || exit 1

# --- build the switch-OFF bundle here, into a temp directory, and check it
echo "building the switch-OFF bundle into $DIST ..."
(cd "$WT/app/web" && env VITE_PH_BETTING=0 npx tsc --noEmit && env VITE_PH_BETTING=0 npx vite build --outDir "$DIST" --emptyOutDir --logLevel warn \
  && node scripts/precache.mjs "$DIST") >"$LOG/build.log" 2>&1 || die "build failed; log in $LOG/build.log"
(cd "$WT/app/web" && node scripts/check-bundle-markers.mjs "$DIST") || die "not starting: the bundle carries betting markers"

ports_free || { failed=1; exit 1; }   # the build was long: check again just before launching
(cd "$WT/app/api" && exec env -u PH_PRIVATE -u PH_BETTING -u VITE_PH_BETTING \
  APP_EXPORT_DIR="$EXPORT_DIR" \
  uv run uvicorn parlayhitters_api.main:app --app-dir src --host 127.0.0.1 --port "$API_PORT") >"$LOG/api.log" 2>&1 &
api_pid=$!
pids+=("$api_pid")
(cd "$WT/app/web" && exec env -u VITE_PH_BETTING API_ORIGIN="http://127.0.0.1:$API_PORT" \
  __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=.trycloudflare.com \
  npx vite preview --outDir "$DIST" --port "$WEB_PORT" --strictPort --host 0.0.0.0) >"$LOG/web.log" 2>&1 &
web_pid=$!
pids+=("$web_pid")

ok=0
for _ in $(seq 1 60); do
  kill -0 "$api_pid" 2>/dev/null && kill -0 "$web_pid" 2>/dev/null || break   # one of ours died: the port may be answered by something else
  curl -sf -m 2 "http://127.0.0.1:$WEB_PORT/api/health" >/dev/null && { ok=1; break; }
  sleep 1
done
[ "$ok" = 1 ] || die "app did not start; logs in $LOG"
# the listeners must be the processes this script started (or their children), not something that took the port meanwhile
ours() { # ours <port> <root pid>: is a listener on the port a descendant of the pid?
  local p q seen=0
  for p in $(lsof -nP -t -iTCP:"$1" -sTCP:LISTEN 2>/dev/null | sort -u); do
    seen=1
    q="$p"
    while [ -n "$q" ] && [ "$q" != 1 ] && [ "$q" != 0 ]; do
      [ "$q" = "$2" ] && continue 2
      q="$(ps -o ppid= -p "$q" 2>/dev/null | tr -d ' ')"
    done
    return 1
  done
  [ "$seen" = 1 ]
}
ours "$WEB_PORT" "$web_pid" && ours "$API_PORT" "$api_pid" || die "not serving: port $API_PORT or $WEB_PORT is held by a process this script did not start"
echo "app up on this Mac: http://127.0.0.1:$WEB_PORT"

IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"
[ -n "$IP" ] && echo "WIFI LINK (phone on the same Wi-Fi): http://$IP:$WEB_PORT"

URL=""
for try in 1 2 3; do
  : >"$LOG/tunnel.log"
  cloudflared tunnel --url "http://127.0.0.1:$WEB_PORT" >"$LOG/tunnel.log" 2>&1 &
  tpid=$!
  for _ in $(seq 1 45); do
    URL="$(grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' "$LOG/tunnel.log" | head -1 || true)"
    [ -n "$URL" ] && break
    kill -0 "$tpid" 2>/dev/null || break
    sleep 1
  done
  if [ -n "$URL" ]; then pids+=("$tpid"); break; fi
  kill "$tpid" 2>/dev/null
  echo "tunnel try $try failed: $(tail -1 "$LOG/tunnel.log" | cut -c1-120)"
  sleep 3
done

if [ -n "$URL" ]; then
  echo "LINK (anywhere): $URL"
  if [ -n "${JARVIS_DISCORD_WEBHOOK:-}" ]; then
    branch="$(git -C "$WT" rev-parse --abbrev-ref HEAD 2>/dev/null || echo this-worktree)"
    msg="App review link ($branch, betting OFF, today's export): $URL  -- temporary, ends when the Mac script stops."
    python3 -c 'import json,sys; print(json.dumps({"content": sys.argv[1]}))' "$msg" >"$LOG/msg.json"
    # the webhook address goes to curl on stdin (a config line), never on its command line, where `ps` would show it
    printf 'url = "%s"\n' "$JARVIS_DISCORD_WEBHOOK" | curl -s -m 10 -K - -H 'Content-Type: application/json' --data @"$LOG/msg.json" >/dev/null && echo "posted to Discord"
    rm -f "$LOG/msg.json"
  fi
else
  echo "No Cloudflare link (their service did not answer). Use the WIFI LINK above, or run this script again later."
fi
echo "Leave this running while you look; Ctrl-C to stop."
wait
