#!/usr/bin/env bash
# Stage link for the worktree this script is in (whatever is built there), betting switch OFF,
# today's export (read-only). API on 127.0.0.1:8030, built app on port 4291.
# Two ways in: (1) same Wi-Fi: http://<this Mac>:4291  (2) a Cloudflare quick tunnel, tried 3 times.
# If the tunnel cannot be opened the app stays up for the Wi-Fi link. Ctrl-C stops everything.
set -uo pipefail
WT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"   # the worktree this script lives in
EXPORT_DIR="${APP_EXPORT_DIR:-$HOME/Downloads/nba-prediction/data/export/latest}"
LOG="$(mktemp -d)"
pids=()
trap 'kill "${pids[@]}" 2>/dev/null; echo stopped' EXIT

(cd "$WT/app/api" && exec env -u PH_PRIVATE -u PH_BETTING -u VITE_PH_BETTING \
  APP_EXPORT_DIR="$EXPORT_DIR" \
  uv run uvicorn parlayhitters_api.main:app --app-dir src --host 127.0.0.1 --port 8030) >"$LOG/api.log" 2>&1 &
pids+=($!)
(cd "$WT/app/web" && exec env -u VITE_PH_BETTING API_ORIGIN=http://127.0.0.1:8030 \
  __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=.trycloudflare.com \
  npx vite preview --port 4291 --host 0.0.0.0) >"$LOG/web.log" 2>&1 &
pids+=($!)

for _ in $(seq 1 60); do curl -sf -m 2 http://127.0.0.1:4291/api/health >/dev/null && break; sleep 1; done
curl -sf -m 2 http://127.0.0.1:4291/api/health >/dev/null || { echo "app did not start; logs in $LOG"; exit 1; }
echo "app up on this Mac: http://127.0.0.1:4291"

IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"
[ -n "$IP" ] && echo "WIFI LINK (phone on the same Wi-Fi): http://$IP:4291"

URL=""
for try in 1 2 3; do
  : >"$LOG/tunnel.log"
  cloudflared tunnel --url http://127.0.0.1:4291 >"$LOG/tunnel.log" 2>&1 &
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
    msg="App review link (agent/app-play-nights, betting OFF, today's export): $URL  -- temporary, ends when the Mac script stops."
    curl -s -m 10 -H 'Content-Type: application/json' \
      -d "$(python3 -c 'import json,sys; print(json.dumps({"content": sys.argv[1]}))' "$msg")" \
      "$JARVIS_DISCORD_WEBHOOK" >/dev/null && echo "posted to Discord"
  fi
else
  echo "No Cloudflare link (their service did not answer). Use the WIFI LINK above, or run this script again later."
fi
echo "Leave this running while you look; Ctrl-C to stop."
wait
