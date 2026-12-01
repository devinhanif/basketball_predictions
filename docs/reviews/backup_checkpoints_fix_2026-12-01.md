# backup_checkpoints_drive: rc 6 every morning since 2026-11-20 (fix, 2026-12-01)

Branch `agent/steward-backup-checkpoints` (worktree `~/Downloads/nba-wt-backup-fix`). Follows advice: the main
session's 12-01 morning-failure finding. Build and check only: not merged, nothing installed, no network, no oracle run.

## Cause

`ops/nba_daily.sh` (morning) copied all of `data/checkpoints` with `rclone copy --immutable`. The directory holds the
write-once look snapshots AND `checkpoint_log.jsonl`, which `nba/daily/checkpoint.py` (`write_checkpoint`, `open("a")`)
appends one line to per recorded look. Append-only by design since the writer landed (ce113ade, 2026-10-09); the
`--immutable` copy landed the same day (ba1e5ce5). The conflict stayed latent until a second look existed:

* 2026-11-03 06:00:41: look L14 writes its snapshots and creates the log (1 line). The remote had no log, so
  `--immutable` uploaded it. 11-03 to 11-19: `end backup_checkpoints_drive rc=0` every morning.
* 2026-11-20 08:00:20: look L30 writes its snapshots and appends line 2. First failure, `morning_20261120.log`:

```
2026/11/20 08:16:28 ERROR : checkpoint_log.jsonl: Source and destination exist but do not match: immutable file modified
2026/11/20 08:16:45 NOTICE: Failed to copy: immutable file modified
[2026-11-20 08:16:45] end backup_checkpoints_drive rc=6
```

* rc 6 on every morning since (11-21 .. 11-24, 11-26, 11-27, 11-29, 11-30, 12-01). 11-25 and 11-28 show rc 1
  instead: `dial tcp: lookup www.googleapis.com: no such host` (no network at that moment), not this bug.
* On 11-20, 11-30 and 12-01 this was the only step that set the job's rc; on 11-29 `ingest` also ended rc 5.

**Snapshots were never modified.** `stat` birth time equals mtime for all 22 snapshot files (11 at
2026-11-03 06:00:41, 11 at 2026-11-20 08:00:20, each one second-aligned with its look). Only
`checkpoint_log.jsonl` differs (born 11-03 06:00:41, modified 11-20 08:00:20). So the guard never had a real
snapshot change to catch; it caught only the log, which it should never have covered.

## The diff in words

1. `backup_checkpoints_drive`: same command plus `--exclude /checkpoint_log.jsonl` (anchored to the root). Snapshots keep
   `--immutable`.
2. New step `backup_checkpoint_log_drive` (only if the log exists): `rclone copyto --backup-dir
   gdrive:nba_backups/checkpoint_log_history --suffix "-<YYYYMMDDTHHMMSS>" --suffix-keep-extension
   data/checkpoints/checkpoint_log.jsonl gdrive:nba_backups/checkpoints/checkpoint_log.jsonl`. The name matches
   `backup_*_drive`, so the app-export gate treats it like every other Drive copy.
3. `docs/DAILY_PIPELINE.md`: a paragraph under "Morning job order"; `tests/ops/test_backup_checkpoints.py` new.

**Why `--backup-dir`, not a plain overwrite or a dated copy per day.** A plain `copyto` would let a truncated or
empty local log replace the remote one without a trace. A dated `copyto` every morning makes a new remote file each
day even when nothing changed. `--backup-dir` writes nothing when the log is unchanged (rclone skips identical files,
so no history file), and when it changed, rclone first moves the old remote version into `checkpoint_log_history/` and
then uploads the new one. Every version the remote has held is kept; nothing is ever deleted. That is about one
history file per look (a handful per season, under 1 KB each). The seconds in the suffix mean two changes on one day
cannot collide. Drive supports the server-side move this needs; that part is not tested against Drive (no network).

## Local reproduction (no network; a local dir stands in for `gdrive:`)

Script: `/private/tmp/claude-501/-Users-devin-Downloads-nba-prediction/c4bb930f-664e-4f29-8180-df82d6549509/scratchpad/steward_backup/repro.sh <work dir>`,
rclone v1.75.1 (`/opt/homebrew/bin/rclone`). Source: two L14 snapshot files and a one-line log.

| case | command | rc |
|---|---|---|
| day 1, empty remote | old `copy --immutable src remote/checkpoints` | 0 |
| (a) after appending to the log | old command | **6**, `checkpoint_log.jsonl: Source and destination exist but do not match: immutable file modified` (same message as production) |
| (b) same state | new snapshot step / new log step | 0 / 0; remote log has 2 lines; `checkpoint_log_history/checkpoint_log-20261202T081600.jsonl` holds the old 1-line version |
| (b2) rerun, nothing changed | both new steps | 0 / 0; still 1 history file |
| (c) a snapshot rewritten | new snapshot step | **6**, `L14_2026-11-02_pairs_win.parquet: ... immutable file modified`; remote copy unchanged |
| (d) local log truncated to 0 bytes | new log step | 0; remote current log is empty, but both earlier versions (1 and 2 lines) are in history |

The same behaviour is pinned in `tests/ops/test_backup_checkpoints.py::test_real_rclone_on_a_local_remote`, which runs
the real `ops/nba_daily.sh morning` three times with a stub uv and an rclone wrapper mapping `gdrive:` to a temp dir
(skipped where rclone is not installed, e.g. CI). Against the old script, 2 of the 3 new tests fail (checked by
reverting the script temporarily).

## Checks (worktree, `.venv-1`, each run directly)

* `bash -n ops/nba_daily.sh`: exit 0
* `ruff check nba/ research/ tests/`: exit 0
* `ruff format --check nba/ research/ tests/`: exit 0 (1442 files)
* `mypy nba/ research/`: exit 0 (801 files)
* `pytest tests/ops --no-cov -q`: 297 passed, exit 0
* `pytest tests/test_layering.py --no-cov -q`: 15 passed, exit 0 (no Python changed; no edge moved)

## Item 5: should a failed Drive copy fail the morning job and make app-export skip?

How it works today: `step` sets `HB_RC` to any non-informational rc, so the END heartbeat carries the worst step rc
(the script itself exits 0). The watchdog (`nba/ops/watchdog.py`) raises `daily-morning last run exited rc=<rc>` until
the next run. The app-export gate (`nba/ops/app_export.py`, `_is_drive_backup`, DECISIONS 2026-10-14 20:31 A1)
already **ignores** failed `backup_*_drive` steps, so a failed Drive copy cannot make the export skip.

**Correction to the brief:** the app-export skips on 11-30 and 12-01 were not caused by this step:

* 11-30 11:54 `morning job has not ended (started 2026-11-29 08:01)`: the 11-29 run lasted until 11-30 11:59
  (`postgame_load` 4.6 h, then `data_snapshot` from 11-29 13:42 to 11-30 11:56; the Mac was probably asleep).
* 11-30 12:05 `morning data step failed: ingest` (11-29 `ingest` rc 5); 12:35 `morning job has not ended` (the
  11-30 run started 12:25).
* "12-01" 23:05 and 23:35 CST on 11-30 (= after midnight ET) `morning heartbeat is stale`: the gate wants a
  morning END on the Eastern date, which had just rolled over. By design.
* 12-01 17:05 CST: export ok.

**My view: keep it as it is.** An off-machine copy is only useful while it is current, and the heartbeat rc is the only
thing that says it is not. The alert was right all 11 days; the gap was that nobody followed it up, not the
alert itself. Turning it into an `advisory_step` would hide the next real backup failure (or a snapshot
genuinely being modified, which is what `--immutable` is for) behind a green watchdog. No proposal built.

## Morning steps for the main session

* **Oracle closure:** `ops/nba_daily.sh` is not in the replay oracle's closure. `nba.daily.replay_season` calls
  the Python entry points directly (its only `subprocess.run` starts its own worker chunk), and names
  `ops/nba_daily.sh` only in a comment about the slot minutes. The change is in the morning backup block, after every
  data step, and no Python changed. So the hash cannot move. I recommend merging without an oracle run; the
  "live path needs the oracle" rule is written for code the replay executes. That call is Devin's.
* **If the oracle is run anyway**, holdout-log row draft (append BEFORE the run):
  `| 2026-12-02 | replay oracle for agent/steward-backup-checkpoints at <sha> (ops/nba_daily.sh morning Drive-copy block only; outside the replay closure, no Python changed) from worktree ~/Downloads/nba-wt-backup-fix with data/ symlinked to the main checkout data/ (read): nba.daily.replay_season --season 2025 --max-dates 20 --no-lock, --source <copy of main nba.duckdb>, --db <scratch>/oracle_bk.duckdb, --out-dir <scratch>/oracle_bk, then canonical_dump (expected 89889f6d). Authority: standing live-path rule; merge waits for Devin's go. Logged <time> CST, BEFORE the run | systems replay (row 52 class) | 20 dates of season 2025 | pending; result row follows |`
* **Merge** (after Devin's go, from the main checkout, outside a job window):
  `git -C /Users/devin/Downloads/nba-prediction merge --no-ff agent/steward-backup-checkpoints`
  (or `git fetch origin && git merge --no-ff origin/agent/steward-backup-checkpoints`).
* **Verify the next morning run** (`data/ops/morning_<YYYYMMDD>.log`):
  `grep -E "end backup_checkpoint(s|_log)_drive" data/ops/morning_20261202.log` should show
  `end backup_checkpoints_drive rc=0` and `end backup_checkpoint_log_drive rc=0`. `data/ops/heartbeat/daily-morning.steps`
  should have `backup_checkpoint_log_drive 0 ok`, and `daily-morning.json` should have `"rc": 0` unless another step fails.
  The first run moves the remote 1-line log (L14 only) into history: `/opt/homebrew/bin/rclone lsl gdrive:nba_backups/checkpoint_log_history`
  should list one `checkpoint_log-<ts>.jsonl`, and `rclone cat gdrive:nba_backups/checkpoints/checkpoint_log.jsonl` 2 lines.

## Not verified / loose ends (recorded, not chased)

* Not run against Drive (no network by instruction): `--backup-dir` on Drive needs a server-side move, which Drive
  supports. A Drive failure shows as a non-zero `backup_checkpoint_log_drive` rc and an alert, never as silent loss.
* Unknown whether the L30 snapshots reached Drive on 11-20 despite the error. rclone usually copies the other files
  and reports the one error, but the NOTICE log level does not list copies. The first fixed run uploads whatever is
  missing; `--immutable` still refuses anything that differs.
* `data/checkpoints/descriptive/` (written only by `nba.daily checkpoint --descriptive`, which replaces its own files)
  would hit the same `--immutable` refusal if it ever existed. It does not exist and the morning job never runs
  `--descriptive`; not excluded.
* The 11-29 morning run took 28 h (`data_snapshot` 22 h). That is a separate item, not looked into here.
* The rclone shared-client-id retirement NOTICE is Devin's separate known item.
