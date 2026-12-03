#!/bin/sh
# Launcher of the capture heal job (python -m nba.ops.capture_heal run), run by launchd hourly at :10
# (ops/launchd/local.nba.capture-heal.plist). docs/DAILY_PIPELINE.md, "Capture heal job".
# Fills holes in the live market capture after the fact, into the BACKFILL stores only (capture_mode='backfill'):
#   data/kalshi/kalshi_backfill.duckdb (Kalshi 1-minute candles; public, free, on by default)
#   data/odds/odds_backfill.duckdb     (sportsbooks; OFF unless configs/capture_heal.yaml has odds.enabled: true,
#                                       then capped by odds.max_credits_per_day)
# Never writes kalshi_prices, live_book_odds or any table a frozen rule reads. No orders.
#   heavy.lock or the daily lock held        -> skip (exit 0; <job>.skip.json counts; the 6th in a row alerts)
#   another heal run holds its lock          -> skip, never a second writer
#   a tip within 2 h, or a game may be live  -> the Python run stops at once (no store opened, no vendor call)
#   otherwise                                -> one pass, at most 8 minutes of requests (hard alarm at 9)
# The odds key (THE_ODDS_API_KEY) reaches python only through `uv run --env-file .env`, and only when odds healing is
# switched on in configs/capture_heal.yaml; this script never reads or echoes it. Runs under nice 20.
# Heartbeat data/ops/heartbeat/capture-heal.json (start, end, rc, detail); full status (healed, open, unhealable)
# data/ops/heartbeat/capture-heal.status.json (written by python). Log data/ops/capture_heal_<YYYYMMDD>.log.
# Writes also: data/ops/ALERTS.md (append; a failure at most once a local day, marker heartbeat/capture-heal.alerted),
# data/ops/capture_heal_state.json, the skip record, its lock.
# Launched by launchd through uv (TCC): never run /bin/sh on this file directly.
set -u
ROOT=${NBA_ROOT:-/Users/devin/Downloads/nba-prediction}
cd "$ROOT" || exit 1
UV=${NBA_UV:-/opt/homebrew/bin/uv}
OPS=data/ops
LOCK=$OPS/capture_heal_lock
HEAVY=$OPS/heavy.lock
DAILY=$OPS/lock
HB_DIR=$OPS/heartbeat
HB_JOB=capture-heal
STALE_NOSTART_MIN=30
mkdir -p "$OPS" "$HB_DIR"
LOG=$OPS/capture_heal_$(date +%Y%m%d).log
log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" >> "$LOG"; }
alert() { log "ALERT: $*"; echo "- $(date '+%Y-%m-%d %H:%M') [capture-heal] $*" >> "$OPS/ALERTS.md"; }

HB_START=$(date +%Y-%m-%dT%H:%M:%S%z)
hb_write() {  # hb_write <end_ts|null> <rc|null> <detail>
  [ "$1" = null ] && e=null || e="\"$1\""
  printf '{"job": "%s", "mode": "heal", "host": "%s", "start_ts": "%s", "end_ts": %s, "rc": %s, "detail": "%s"}\n' \
    "$HB_JOB" "$(hostname -s)" "$HB_START" "$e" "$2" "$3" > "$HB_DIR/$HB_JOB.json.tmp" \
    && mv "$HB_DIR/$HB_JOB.json.tmp" "$HB_DIR/$HB_JOB.json"
}
note_skip() {  # separate skip record; the run heartbeat is NOT touched (a skip never looks like a run)
  n=1
  if [ -f "$HB_DIR/$HB_JOB.skip.json" ]; then
    p=$(sed -n 's/.*"consecutive_skips": \([0-9][0-9]*\).*/\1/p' "$HB_DIR/$HB_JOB.skip.json")
    [ -n "$p" ] && n=$((p + 1))
  fi
  printf '{"job": "%s", "status": "skipped", "host": "%s", "ts": "%s", "consecutive_skips": %s, "reason": "%s"}\n' \
    "$HB_JOB" "$(hostname -s)" "$(date +%Y-%m-%dT%H:%M:%S%z)" "$n" "$1" > "$HB_DIR/$HB_JOB.skip.json.tmp" \
    && mv "$HB_DIR/$HB_JOB.skip.json.tmp" "$HB_DIR/$HB_JOB.skip.json"
  log "skipped ($n consecutive): $1"
}

# the live and heavy jobs come first: never start while they hold their locks
if [ -d "$HEAVY" ]; then note_skip "heavy.lock held"; exit 0; fi
if [ -d "$DAILY" ]; then note_skip "daily lock held"; exit 0; fi

# one heal run at a time: mkdir is atomic; the owner is its pid AND its process start time (a recycled pid has a
# different start time, so its lock is stale). A live owner is never stolen and never killed.
start_of() { ps -o lstart= -p "$1" 2>/dev/null | sed 's/^ *//; s/ *$//'; }
write_owner() { echo $$ > "$LOCK/pid"; start_of $$ > "$LOCK/start"; }
acquire_lock() {
  if mkdir "$LOCK" 2>/dev/null; then write_owner; return 0; fi
  owner=$(cat "$LOCK/pid" 2>/dev/null || true)
  if [ -n "$owner" ] && kill -0 "$owner" 2>/dev/null; then
    if [ ! -s "$LOCK/start" ]; then
      [ -n "$(find "$LOCK" -maxdepth 0 -mmin +"$STALE_NOSTART_MIN" 2>/dev/null)" ] || return 1
      why="no start time and older than $STALE_NOSTART_MIN min"
    else
      [ "$(start_of "$owner")" = "$(cat "$LOCK/start" 2>/dev/null || true)" ] && return 1
    fi
  fi
  rm -f "$LOCK/pid" "$LOCK/start"
  if rmdir "$LOCK" 2>/dev/null && mkdir "$LOCK" 2>/dev/null; then
    write_owner
    alert "cleared its own stale lock $LOCK (owner pid ${owner:-none}: ${why:-dead or recycled})"
    return 0
  fi
  return 1
}
if ! acquire_lock; then note_skip "another heal run holds $LOCK"; exit 0; fi
trap 'rc=$?; rm -f "$LOCK/pid" "$LOCK/start"; rmdir "$LOCK" 2>/dev/null; exit $rc' EXIT
trap 'exit 143' INT TERM
rm -f "$HB_DIR/$HB_JOB.skip.json"
hb_write null null "healing"

# the odds key file is passed only when odds healing is switched on (the odds: block has enabled: true)
ENVF=""
if sed -n '/^odds:/,/^[^ #]/p' configs/capture_heal.yaml | grep -q '^ *enabled: *true'; then
  [ -f "$ROOT/.env" ] && ENVF="--env-file .env"
fi
# shellcheck disable=SC2086
OUT=$(nice -n 20 "$UV" run --no-sync $ENVF python -m nba.ops.capture_heal run 2>>"$LOG")
rc=$?
[ -n "$OUT" ] && log "$OUT"
SUMMARY=$(printf '%s\n' "$OUT" | tail -n 1 | sed -n 's/.*"summary": "\([^"]*\)".*/\1/p')
if [ "$rc" -ne 0 ]; then
  # at most one failure line a local day in ALERTS.md (review m5); every failure is in the log and the heartbeat's rc,
  # which the watchdog judges with its own dedupe
  TODAY=$(date +%Y%m%d)
  if [ "$(cat "$HB_DIR/$HB_JOB.alerted" 2>/dev/null)" != "$TODAY" ]; then
    alert "heal run exited rc=$rc, see $LOG; the next hourly run retries (further failures today: log only)"
    echo "$TODAY" > "$HB_DIR/$HB_JOB.alerted"
  else
    log "heal run exited rc=$rc (already alerted today)"
  fi
  hb_write "$(date +%Y-%m-%dT%H:%M:%S%z)" "$rc" "heal failed"
  exit 0
fi
hb_write "$(date +%Y-%m-%dT%H:%M:%S%z)" 0 "${SUMMARY:-unknown}"
exit 0
