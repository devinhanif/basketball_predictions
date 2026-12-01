#!/usr/bin/env bash
# Run one browser-driving script (headless Chrome over CDP) against the fixtures API and a web dev server on spare ports,
# then stop both. The same servers as visual.sh; the script gets the base url as its first argument.
#
#   app/scripts/drive.sh app/web/scripts/slip-build-drive.mjs [--betting] [args...]
#
# Env: VISUAL_API_PORT (default 8142), VISUAL_WEB_PORT (default 5282). DRIVE_EXPORT_DIR: serve this export (read-only) instead of the fixtures.
set -euo pipefail
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
API_PORT="${VISUAL_API_PORT:-8142}"
WEB_PORT="${VISUAL_WEB_PORT:-5282}"
betting=0
SCRIPT="${1:?usage: drive.sh <script.mjs> [--betting] [args...]}"; shift
pass=()
for a in "$@"; do
  case "$a" in
    --betting) betting=1; pass+=("--betting") ;;
    *) pass+=("$a") ;;
  esac
done

die() { echo "visual.sh: $*" >&2; exit 2; }
port_busy() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }
port_busy "$API_PORT" && die "port $API_PORT is in use; set VISUAL_API_PORT"
port_busy "$WEB_PORT" && die "port $WEB_PORT is in use; set VISUAL_WEB_PORT"
[ -x "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" ] || die "Google Chrome is not installed"
[ -d "$APP_DIR/web/node_modules" ] || die "run npm ci in app/web first"
[ -d "$APP_DIR/api/.venv" ] || die "run uv sync in app/api first"

# The switch: set for these two servers only when --betting is given; an inherited value is always removed otherwise.
if [ "$betting" = 1 ]; then
  sw_api=("PH_BETTING=1"); sw_web=("VITE_PH_BETTING=1")
  echo "visual.sh: the betting switch is ON for this run"
else
  sw_api=(); sw_web=()
fi

LOG_DIR="$(mktemp -d "${TMPDIR:-/tmp}/ph-visual.XXXXXX")"
API_PID=""; WEB_PID=""
kill_tree() { local c; for c in $(pgrep -P "$1" 2>/dev/null || true); do kill_tree "$c"; done; kill "$1" 2>/dev/null || true; }
cleanup() {
  trap - EXIT INT TERM
  [ -z "$WEB_PID" ] || kill_tree "$WEB_PID"
  [ -z "$API_PID" ] || kill_tree "$API_PID"
  wait 2>/dev/null || true
  rm -f "$LOG_DIR/api.log" "$LOG_DIR/web.log"; rmdir "$LOG_DIR" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# APP_EXPORT_DIR is cleared unless DRIVE_EXPORT_DIR names an export to read (never written).
export_env=(); [ -z "${DRIVE_EXPORT_DIR:-}" ] || export_env=("APP_EXPORT_DIR=$DRIVE_EXPORT_DIR")
(cd "$APP_DIR/api" && exec env -u APP_EXPORT_DIR -u PH_PRIVATE -u PH_BETTING "APP_LIVE_DIR=$APP_DIR/fixtures/live" ${export_env[@]+"${export_env[@]}"} ${sw_api[@]+"${sw_api[@]}"} \
  uv run uvicorn parlayhitters_api.main:app --app-dir src --host 127.0.0.1 --port "$API_PORT") >"$LOG_DIR/api.log" 2>&1 &
API_PID=$!
(cd "$APP_DIR/web" && exec env -u VITE_PH_BETTING "API_ORIGIN=http://127.0.0.1:$API_PORT" ${sw_web[@]+"${sw_web[@]}"} \
  npx vite --host 127.0.0.1 --port "$WEB_PORT" --strictPort) >"$LOG_DIR/web.log" 2>&1 &
WEB_PID=$!

ok=0
for _ in $(seq 1 60); do
  if node -e 'fetch(process.argv[1],{signal:AbortSignal.timeout(2000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(2))' \
    "http://127.0.0.1:$WEB_PORT/api/health" 2>/dev/null; then ok=1; break; fi
  sleep 1
done
[ "$ok" = 1 ] || { tail -n 20 "$LOG_DIR/api.log" "$LOG_DIR/web.log" >&2; die "the servers did not come up in 60 s"; }

cd "$APP_DIR/web"
case "$SCRIPT" in /*) ;; *) SCRIPT="$(cd "$APP_DIR/.." && pwd)/$SCRIPT" ;; esac
rc=0
node "$SCRIPT" "http://127.0.0.1:$WEB_PORT/" ${pass[@]+"${pass[@]}"} || rc=$?
exit "$rc"
