# Capture heal job: adversary review (2026-12-02)

Verdict: APPROVED

**Adversary verdict: SURVIVES** for the committed configuration (`odds.enabled: false`). One claim is **WOUNDED**: the
sportsbook daily credit cap does not survive the job's own hard alarm or an unexpected exception (M1). That path is
unreachable while odds healing is off, so it blocks *switching odds on*, not the merge. No merge blockers. The whole
branch may go to the replay oracle and then to Devin's go.

Reviewed `03cd659e..9431bd9a` on `agent/adversary-heal` (= `agent/steward-heal`), worktree `~/Downloads/nba-wt-adv-backfill`.
Clock: start 15:48:46 CST, last check before writing 16:00:45 CST. No vendor call, no key read, no launchctl, no oracle,
nothing scored, no season 2025. The live stores were read only as APFS clones (`cp -c`, mtime the same before and after)
and the logs were opened read-only.

## Phone summary

1. Cannot block a live job. It holds read-only locks for 2 to 620 ms, and the live writers wait 20 to 30 s for a lock.
   It is quiet on game days from 2 h before the first tip until 4 h after the last.
2. Odds off really does spend nothing. No client is built, no key is read, no `--env-file` is passed, and no odds
   store is created (checked on clones of the real stores: 107 requests, 5,595 credits planned, 0 spent).
3. Bulk load is exact. Rebuilding from all 1,212 real raw files gives 2,629,093 rows, identical row for row to the
   real store, in 48 s. Reloading on top of that store changes nothing.
4. Alerts on real history: power fired on every battery day from 11-25 to 12-01. The odds-auth alert fired on
   exactly 11-14, 11-15 and 11-16 and nowhere else from 11-01 to 12-02. Neither alert text carries a key or a log line.
5. Mutants: 22 of 23 killed. The survivor was dropping the DELETE before a reload (test gap, minor m6).
6. Fix before odds goes on: the daily credit tally is lost when the 9-minute alarm or an unexpected error interrupts an odds run (M1).

## Blockers (merge)

None.

## Major (blocks `odds.enabled: true`, not the merge)

**M1. The daily credit cap can be bypassed after an interrupted odds run.** `nba/ops/capture_heal.py:369-373` reads
today's spend only from `capture_heal_state.json`. `:431` updates it only after `run_backfill` returns normally, and
`run()` writes the state at `:537` only after `heal_odds` returns. `run_backfill` has no deadline. An odds stage that
starts late (for example at 7:59 after a long Kalshi backlog) is cut off by the SIGALRM `HardTimeLimit`, which escapes
`_one` (it catches only `EventMatchError, RequestRejected, UnreachableError`) and `run_backfill`'s
`(CreditBudgetExceeded, AuthError, KeyMissingError)`. The same happens with any exception that is not a `HistoryError`
(for example a DuckDB error writing the odds store). In those cases the credits are spent and written to the
`CreditLedger`, but the heal tally never sees them. The next hourly run gets the full 2,000 again. Each run is still
capped at `chosen_cost`, but the daily cap becomes about 2,000 per run instead of per day.
**Fix**: work out `spent_today` from the shared ledger's per-call JSONL (`CreditLedger.calls_path`, one line per paid
call, timestamped), not from the run report. Also pass the remaining wall time to `run_backfill` as a deadline, or skip
the odds stage when less than about 3 minutes remain. Test: a client that raises `HardTimeLimit` after one paid call,
then a second run the same day must see that spend.

## Minors

- **m1. The hard alarm is swallowed inside the Kalshi fetch.** `capture_heal.py:453`:
  `class HardTimeLimit(Exception)`. `nba/kalshi/backfill.py:667` (`except Exception as exc:  # classify ...`) catches
  it if it fires during a vendor call, records the request as failed (status None, so it is retried later and not
  given up), and goes on. The deadline check then stops the loop, so the run still ends. But after that there is no
  hard stop for `load_files` or the odds stage's `_connect_ro` (up to 60 x 2 s per store). There is no live impact,
  because every write goes to the job's own stores. **Fix**: `class HardTimeLimit(BaseException)`. The
  `except HardTimeLimit: raise` lines in `run()` then become unnecessary.
- **m2. A give-up is not durable across the alarm.** `capture_heal.py:252-255` records 4xx give-ups only from JSONL
  lines after this run's `offset`. When the alarm cuts the run, the state is never written. The next run's offset is
  past those lines, so the same 404s are fetched again (about 3 extra calls, then the three-failure stop). **Fix**: rebuild
  `kalshi_gave_up` from the whole fetch JSONL every run (`_outcomes_since(state_path, 0)`), or write the state in a `finally`.
- **m3. "Healed" with zero rows.** `capture_heal.py:299-305` counts a gap as healed once every request has a raw file
  on disk, even when the vendor's answer parsed to 0 rows (shown with a fake vendor that returns `{"markets": []}`:
  `healed=1, rows_loaded=0`). Raw files are write-once per request, so an empty answer is also final. **Fix**: count
  the rows per request in `kalshi_backfill_prices` and report `fetched_empty` separately from `healed`.
- **m4. The odds-auth dedupe key and the file use different calendars.** `nba/ops/watchdog.py:972` keys the alert by
  the ET date of `now`, but the log file is chosen by the Mac's local (Central) date. From 23:00 to 23:59 CST the key
  moves to the next ET day while the file is still today's. The same failure then writes a second ALERTS line, and the
  next day's first refusal is masked by dedupe. The replay shows it: the local 11-14 failure gets key
  `gameday:2026-11-15:odds-auth`. **Fix**: key on `local_day`.
- **m5. Every failing hour adds an ALERTS line.** `ops/nba_capture_heal.sh:98` appends to `data/ops/ALERTS.md` on
  every non-zero rc. A config or import error gives up to 24 lines a day, outside the watchdog's dedupe. **Fix**:
  alert once per local day through a marker file, or leave it to the watchdog, which already sees `rc` in the heartbeat.
- **m6. Test gap: the DELETE before a reload is unguarded.** Mutant L2 replaced
  `con.execute(f"DELETE FROM {TABLE} WHERE list_contains(?, request_id)", [req_ids])` with `pass`
  (`nba/kalshi/backfill.py`, `_flush`, the line under `if req_ids:` at :840). It survived: 25 of 25 tests passed. A
  reparse whose new parse drops rows would leave stale rows. **Fix**: add a test that loads a request, reparses it with
  fewer rows, and asserts the dropped rows are gone.
- **m7. The quiet window cannot see non-regular-season games.** `schedule_tips` uses `watchdog.todays_tips`, which
  keeps only `REGULAR_SEASON_PREFIX = "002"` ids. On the real season files, both the cache and the live tips parquet
  hold 1,226 rows, all `002`. On the NBA Cup final (`006`), play-in (`005`) and playoff (`004`) nights the job would
  run hourly through live games. Today the live Kalshi poll uses the same reader (`poll15.py:1043`), so nothing of ours
  is live then either, and nothing collides now. **Fix**: when the live path learns non-002 games, check that the heal
  job follows. Until then, write this down in DAILY_PIPELINE as a known limit.
- **m8. The daily cap is per UTC day.** `capture_heal.py:369`: `day = now_u.date()` rolls over at 18:00 CST, so one
  Central day can hold two caps (a 17:10 and an 18:10 run on a day with no games). **Fix**: use the ET date, or say
  "per UTC day" in `configs/capture_heal.yaml`.
- **m9. `enabled: True` / `yes` is read differently by the shell and by Python.** The shell's `grep '^ *enabled: *true'`
  misses them, but PyYAML reads them as true. The result is a Python run with odds on and no key, which aborts with
  `KeyMissingError` and spends nothing. This fails safe. Note it in the config comment.

## What I verified (commands, counts)

**1. Live-job safety (APFS clones of `kalshi.duckdb`, `lineups.duckdb`, `market_asof.duckdb` (6.5 GB), `nba.duckdb`;
heal `run()` with a recording fake vendor, `adv_heal_run.py`)**
- Read-only hold per run, measured over 4 runs: `kalshi.duckdb` 17-102 ms (open through `find_gaps`), `lineups.duckdb`
  1 ms, `nba.duckdb` 1-3 ms, `market_asof.duckdb` 352-622 ms.
- Writers' lock waits (code): kalshi snapshot `connect_with_retry(max_wait_s=20)`, lineups `connect_lineups` 10 x 3 s,
  market_asof `open_store` 6 x 5 s, nba.duckdb `connect_with_retry` 180 s. Every heal hold is at least 30 times shorter
  than the shortest writer wait.
- The kalshi-snapshot job (StartInterval 900 s) drifts about 44 s per run (real `snapshot.log`: 20:00:50Z, 20:16:34Z,
  20:32:17Z ...) and holds its write connection about 80 s. So in about 8% of hours it holds the lock at :10. Heal's
  `open_read_only` then retries 6 x 2 s and, if the lock is still held, records a Kalshi stream error and retries next
  hour. The live job loses nothing.
- Locks: wrapper skips on `data/ops/heavy.lock` / `data/ops/lock` (directories, checked once at start); own `mkdir` lock
  with pid and start time. Daily morning 08:00-08:20 (real heartbeat), so the 08:10 slot skips. Pretip ran 3.5 min
  (15:50:02-15:53:28), so it is clear by :10. Heal ends by about :19 (alarm at max_wall_s + 60 = 540 s after Python
  starts), before pretip's :20.
- Quiet window on the real schedule (`quiet_reason` over `schedule_tips`, every :10 slot):

  | ET game day | tips (CST) | heal runs at :10 of (CST hours) | quiet |
  |---|---|---|---|
  | 12-01 | 7 games, 18:00-22:00 | 1-15 | 0, 16-23 |
  | 12-02 | 5 games, 18:00-21:30 | 2-15 | 0, 1, 16-23 |
  | 12-03 | 3 games, 18:30-21:00 | 2-16 | 0, 1, 17-23 |

  What else runs in a heal slot (:10-:19): kalshi-snapshot (drifting, see above), lineups every 300 s, pulls and jarvis
  every 120 s, watchdog every 600 s, kalshi-candles and live-capture-start every 600 s, reporters every 300 s. None of
  them takes `data/ops/lock`. Calendar jobs: app-export at :05 and :35 (12:05-23:35), prop history at :02 :17 :32 :47
  (repo plist; not installed), pretip at :20 and :50 (09:20-22:50), morning at 08:00. Every comparison is in UTC with
  aware datetimes, and the plist fires on the minute alone, so the Etc/GMT+4 `schedule_tz` cannot shift it. An
  unreadable schedule skips (mutant H6 killed). A postponed game left in the cache makes the window quiet with no
  game, which is the safe direction.
- Priority: `nice -n 20` in the script, plus plist `Nice 20`, `ProcessType Background`, `LowPriorityIO`, no `RunAtLoad`.
  Every handled path exits 0. `main()` returns 0 even on `HardTimeLimit`.

**2. Money**: with odds off, `heal_odds` returns at `:392` before any client or ledger exists. A client factory that
raises was never called in 6 runs on the clones. `rglob("*odds*")` under the scratch root found nothing created. The
script adds `--env-file .env` only when `sed -n '/^odds:/,/^[^ #]/p' | grep '^ *enabled: *true'` matches. The odds
modules read the key only in `read_key()`, at client construction. With odds on: whole games in tip order while each
fits, the client's `max_credits` set to `ledger.spent() + chosen_cost`, and the floor passed through by `history_config`
(mutants O4 and O5 killed). The cross-run tally fails under M1.

**3. Alert replay** (`adv_alert_replay.py`, the real `evaluate_power` / `evaluate_odds_auth`, real tips, real logs):
- Power: from `pmset -g log` (2,884 power-source lines; the log keeps only 2026-11-25 16:02 to 12-02 10:06 CST), with
  `evaluate_power` called every 10 min (973 ticks). Fired `power-battery` on 11-25, 26, 27, 28, 29, 30 and 12-01, and
  `power-low` on 11-27 (26%), 11-28 (14%), 11-29 (4%) and 11-30 (1%). There was one line per ET day per condition
  (keys are unique per day). 12-02 was silent up to 10:06 CST, which is outside the 6 h window before the 19:00 ET tip.
  AC-day silence could not be shown on real history: every day in the retained log has battery samples (11-25 to 11-29
  are 100% battery). The AC branch returns `[]` before reading anything else, and the unit test covers it.
- Odds-auth over local days 11-01 to 12-02: fired on 11-14, 11-15 and 11-16 (each naming `lineups_2026111{4,5,6}.log`)
  and on no other day. The text holds only the file name and a timestamp, with no key and no log content. The keys
  shift a day (m4).

**4. Backfill fixes, mutants** (`adv_mutants.py`, each reverted with `git checkout`; the tree was clean after): 22 of 23
killed. K1/K1b/K1c (Kalshi hard link: nlink, inode, guard not called), O1/O1b/O1c (odds the same), O4 floor, O5 cap,
L1 first-file-wins, L3 last batch not flushed, F1 three-failure stop, F2 success not resetting, F3 deadline, F4 skip,
Q1 quote not doubled, Q2 NUL accepted, H1 odds client while off, H2 daily tally ignored, H3 quiet window off, H4 give-up
not recorded, H5 high-water mark skipping pending, H6 schedule error ignored. **Survived: L2** (m6).
**Rebuild**: `kbf.load(<main>/data/raw, <worktree>/data/_adv_scratch/rebuild_backfill.duckdb)` gave 1,212 files and
2,629,093 rows in 48.0 s. Per vendor_ts date (20 dates; the earlier review's 18 counted raw directory dates) the row
counts and the row hash are the same as a copy of the real store, and `EXCEPT ALL` is 0 rows in both directions.
**Reload** on top of the full store (every row deleted and inserted again in one transaction): 89.1 s, count and hash
unchanged, and DuckDB raised no constraint error.

**5. Idempotence and give-up** (on the clones, fake vendor): run 1 with all 404s found 3 gaps and planned 44 requests.
It made 3 calls, stopped as `consecutive_failures`, recorded 3 give-ups, and set the mark to `2026-12-01T15:21:55` (the
oldest gap still pending). Run 2 made 3 new calls and gave up 3 more (6 total), and retried none of the first 3. Run 3
with a succeeding vendor made 38 calls (44 - 6 given up): 1 gap healed, 1 unhealable, 0 open, mark moved to the newest
live snapshot `2026-12-02T21:03:35`. Run 4 made 0 calls and found 0 gaps.

**6. Replay closure**: after `import nba.daily.replay_season`, none of `nba.ops.capture_heal`, `nba.kalshi.backfill`,
`nba.odds.backfill`, `nba.ops.watchdog` or `nba.kalshi.__main__` is loaded. `replay_season.py:239` imports
`is_real_kalshi_db` from `nba.kalshi.__main__` inside a function. That module imports `backfill` only for
`argv[0] == "backfill"` (line 110). It loads `client`, `ingest`, `snapshot` and `aliases`, none of which this diff
touches. The watchdog changes reach the daily path only through `health_section`, which uses `evaluate()` (not the
three new checks) and feeds the report text, not `forward_predictions` or `forward_scores`. Nothing in this diff can
change the canonical dump. `tests/test_layering.py` is unchanged (KNOWN_EDGES unchanged) and passes.

**7. Gates** (worktree, unpiped): `ruff check nba/ research/ tests/` exit 0. `ruff format --check nba/ research/
tests/` exit 0. `mypy nba/ research/` "no issues found in 804 source files", exit 0. `sh -n ops/nba_capture_heal.sh`
exit 0. `plutil -lint ops/launchd/local.nba.capture-heal.plist` OK, exit 0.
`pytest tests/ops tests/kalshi tests/odds tests/test_layering.py --no-cov` 873 passed, exit 0.

## Not reached

- `docs/DAILY_PIPELINE.md` and the build note were read only far enough to check the claims above. I did not
  proofread their prose.
- Actually running the shell wrapper (its lock-steal path and the ENVF sed with a real file) was not done. Only the
  repo tests cover it.
- The odds-on path against the real `odds_backfill.yaml` ledger, and whether `run_backfill` re-plans a request the heal
  job excluded as errored. If it does, its pre-check refuses the run with no spend, which could keep refusing every
  hour. This is unverified.
- The behaviour of the real Kalshi vendor (empty or partial candle answers for a closed window). The fake vendor stood in for it.
- The power alert as the real watchdog sees it: the replay assumes the Mac was awake at every 10-minute tick.

## Pre-oracle and pre-install steps (for the main session and Devin; I did not run any)

1. Merge `agent/steward-heal` into a candidate. Run the replay oracle. It must say UNCHANGED (nothing here can reach
   the dump, per check 6).
2. Devin's go. Install the plist by hand per its header comment, with `odds.enabled: false` as committed.
3. Before the first scheduled run, do one by-hand run outside the quiet window
   (`uv run --no-sync python -m nba.ops.capture_heal run`). Read `data/ops/heartbeat/capture-heal.status.json`: the
   Kalshi stream should show gaps from 2026-12-01 onward, and the odds stream should show "spent 0".
4. Watch two watchdog cycles for `capture-heal` heartbeat freshness and the three new alerts.
5. Before `odds.enabled: true`, fix M1 (and m1 and m8 with it) and re-review that diff.

## Playbook check (docs/MODEL_PLAYBOOK.md)

Model class: none. This is an ops job (data capture repair), with no fitted model and no forecast.
- Information or capacity: information. It fills holes in the market history. It changes no feature, rule or forecast.
- Enough data for this class: n/a. The only data claim, the rebuild, was checked on all 2,629,093 rows.
- Test validity: mutants reached 22 of 23 of the claimed guards. Every fact was checked on real files (clones, logs,
  pmset), not only fixtures.
- Lineage and inherited guards: the backfill path guards (name, symlink, now hard link), the `capture_mode='backfill'`
  separation, the shared odds client's cap and floor, and the watchdog schedule reader (whose 002 filter is inherited,
  m7).
- What it is scored against: nothing. It writes only the backfill stores, which no frozen rule reads.

## Drafted rows (not appended)

- DECISIONS (draft): "2026-12-02 capture heal job: adversary SURVIVES with odds off. Odds healing stays off until the
  daily tally is derived from the credit ledger (review M1). Reverse if a re-review of that fix passes."
