# Capture heal job, backfill minors, three capture alerts: build note (2026-12-02)

Branch `agent/steward-heal` (worktree `~/Downloads/nba-wt-heal`) = `agent/steward-ops-fixes` 29ecd170 + the Kalshi backfill
module (dbf22a5d) + the sportsbook backfill module (3c6d0383), merged by the main session, plus this change. Built and tested
only: **not merged, not installed, no replay oracle, no vendor call, nothing spent.** Work label: *follows advice* (survey
`docs/reviews/capture_gaps_backfill_survey_2026-12-02.md` section 5 and 6; adversary
`docs/reviews/backfill_modules_adversary_2026-12-02.md` minors 1-7; DECISIONS 2026-12-02 15:31).

## 1. The reviewers' minors

| # | Minor | Fix | Test |
|---|---|---|---|
| 1 | Hard link bypasses both path guards | `nba/kalshi/backfill.py` `refuse_hard_links` and `nba/odds/backfill.py` `_hard_link_problem`: an existing target with `st_nlink > 1`, or with the `(st_dev, st_ino)` of a protected store under the repo's data root, is refused; a missing target is fine | `tests/kalshi/test_backfill.py::test_hard_link_to_a_live_store_is_refused`, `tests/odds/test_backfill.py::test_hard_link_to_another_writers_store_is_refused` (real `os.link` in a temp dir; each also checks the inode rule on its own) |
| 2 | Odds spend floor and mid-run cap untested (mutants O4, O5 survived) | tests only | `test_history_config_passes_the_floor_and_cap_through`, `test_server_floor_hit_mid_run_aborts`, `test_credit_cap_hit_mid_run_aborts`. Re-ran O4 (`min_server_remaining=0`) and O5 (`max_credits=10**9`) by hand: both now KILLED (2 failed each), source restored |
| 3 | Kalshi `load` / `reparse` row by row | `load_files`: rows collected per file, flushed as Arrow batches of 200,000 (`DELETE ... list_contains(request_id)` then one `INSERT OR REPLACE ... SELECT`), last file wins a shared key exactly as before, one transaction | `test_bulk_load_equals_row_by_row_and_reparse` (row-by-row reference vs batch sizes 1, 3, 10^6, loaded twice; `reparse` = `load`). Real raw (60 of 1,212 files copied to the scratchpad, read from the main checkout, written only there): 139,829 rows, bulk **1.6 s** vs row by row **254.8 s**, tables identical; about 88,000 rows/s, so the full 2.63M-row store is about 30 s (extrapolated, not run) |
| 4 | Kalshi fetch has no consecutive-failure stop | `fetch(max_consecutive_failures=3)`: three failed requests in a row that are not 429 or 401/403 stop the run as `consecutive_failures`; a success resets the count | `test_three_consecutive_404s_stop_the_fetch` |
| 5 | `prices_with_backfill` builds ATTACH by string | `sql_path_literal`: single-quoted literal with every `'` doubled, NUL refused (DuckDB's ATTACH takes no bound parameter) | `test_prices_with_backfill_takes_a_path_with_a_quote` (a real directory `devin's copy` and a file `it's_backfill.duckdb`) |
| 6, 7 | Known-at and exchange prices for readers | one paragraph in `docs/reviews/odds_backfill_plan_2026-12-02.md` section 7 | n/a |

Also added to `fetch` for the heal job (default off, existing behaviour unchanged): `deadline` (stop as `time_limit` before the
next request) and `skip` (requests the caller gave up on). Test: `test_fetch_time_limit_leaves_a_resumable_plan`.

## 2. The heal job

Files: `nba/ops/capture_heal.py`, `ops/nba_capture_heal.sh`, `ops/launchd/local.nba.capture-heal.plist`,
`configs/capture_heal.yaml`; watchdog job `capture-heal` in `nba.ops.watchdog.JOBS`; section "Capture heal job" in
`docs/DAILY_PIPELINE.md`.

**Cadence, chosen: hourly at :10, nothing inside 2 h before a tip or while a game may be live (tip .. tip + 4 h).** Why: the
holes it heals are hours to days long, so an hour of delay costs nothing, while a run during the pre-tip or live window would
compete with the live capture for the same vendors (Kalshi's unauthenticated limit is unknown) and for the stores' file locks.
:10 is clear of the pretip runs (:20, :50), the app export (:05, :35) and the prop history slots (:02 :17 :32 :47); with an
8-minute request limit it is done before :20. The survey proposed every 15 minutes; hourly is enough and touches the stores a
quarter as often. On a game day this leaves the morning and early afternoon (up to 2 h before the first tip) and the night after
last tip + 4 h.

**Config and defaults** (`configs/capture_heal.yaml`): `quiet_before_tip_min: 120`, `quiet_after_tip_min: 240`, `max_wall_s: 480`;
`kalshi.enabled: true`, `start_from: 2026-12-01T00:00:00` (the one-off covered earlier holes), `window_h: 6`,
`max_requests_per_run: 240`, `rate_per_s: 1.0`, `use_batch: true`, `settle_min: 30`; `odds.enabled: false`,
`odds.max_credits_per_day: 2000`, `odds.config: configs/odds_backfill.yaml` (stores, raw dir, state, ledger and snapshot specs
shared with the one-off, so its finished items are never bought twice).

**Each run** (module docstring has the detail): quiet window check (schedule only; an unreadable schedule also stops) -> Kalshi
(read-only look at `kalshi.duckdb` from the high-water mark, `find_gaps`, `plan`, `fetch` with the per-run cap, deadline and
give-up list, `load_files` for raw files the store does not hold yet) -> sportsbooks (targets read-only, plan, price; fetch only when
enabled, whole games while they fit today's remaining credits, the shared client's cap set to exactly that budget) -> status file.
Idempotent: raw files are keyed by the request, so a rerun of a healed hole is zero calls (tested twice: with state, and with the
state file deleted). Unhealable: a 400/404/410/422 is recorded once in `capture_heal_state.json` and skipped from then on; the hole is
reported `unhealable` once and then falls behind the high-water mark. Resumable: every finished request is on disk; the
high-water mark stays at the oldest hole with pending requests.

**How it cannot delay or block the live jobs**
- Own lock `data/ops/capture_heal_lock` (pid + process start time, the prop-history pattern); a live owner is never stolen or killed.
- It only looks at `data/ops/lock` and `heavy.lock` and skips while either is held; it takes neither.
- Quiet window: no store opened and no vendor call within 2 h of a tip or while a game may be live.
- Wall clock: no new request after 8 minutes; `SIGALRM` at 9 minutes stops the process where it is.
- Priority: `nice -n 20`, plist `Nice 20`, `ProcessType Background`, `LowPriorityIO`; no `RunAtLoad`.
- Stores: the live stores (`kalshi.duckdb`, `lineups.duckdb`, `market_asof.duckdb`, `nba.duckdb`) are opened read-only for one
  query batch each and closed at once (a DuckDB reader holds a shared file lock, so this is kept to milliseconds, and never inside
  the quiet window); it writes only `kalshi_backfill.duckdb` and `odds_backfill.duckdb`, behind the path guards.
- Its failure never reaches another job: exit 0 on every handled path; a crash is its own `rc` in its own heartbeat.

**Money**: with `odds.enabled: false` (committed) the job builds no client, reads no key, and the script passes no `--env-file`;
the plan and its credits go to the status file. Tested: `test_odds_disabled_plans_and_spends_nothing` (a client factory that would
fail the test is never called; no odds store, raw dir or ledger is created).

**Tests** (`tests/ops/test_capture_heal.py`, fixtures and fakes only): gap found and healed into the backfill store only (live table
row count unchanged); nothing new makes zero calls; vendor with nothing recorded once and not retried; quiet window before a tip and
during a game touches nothing (no store even exists); an unreadable schedule skips; the time limit leaves resumable state and the
next run finishes the hole; odds disabled spends nothing and says so; the daily credit cap (150: one 101-credit game, the second
waits; a second run the same day makes no call; the next day has a fresh budget); the watchdog sees a missing heartbeat (and is
silent when not installed); the committed defaults; the script passes the key file only when odds are on.

## 3. Three watchdog alerts (`nba/ops/watchdog.py`; one ALERTS.md line per ET day per condition, key `gameday:<ET date>:<cond>`)

| Alert | Reads | Fires when | Test |
|---|---|---|---|
| `power-battery`, `power-low` | `pmset -g batt` (source and charge; the same command the existing game-day battery check uses) and `pmset -g custom` (the "Battery Power" `sleep` value) | a tip within the next 6 h or a game that tipped within the last 4 h, AND on battery; `power-low` also when charge < 30%. The message names the charge and, if battery sleep is not 0, the `sudo pmset -b sleep 0` line. pmset is not called when no tip is near | `tests/ops/test_watchdog_capture_alerts.py::test_power_alerts_near_a_tip`, `test_power_is_not_read_far_from_a_tip`, `test_pmset_parsers` |
| `odds-auth` | today's (Mac local date) `data/ops/lineups_<YYYYMMDD>.log`, `pulls_...` and `capture_heal_...` | the first line with `DEACTIVATED_KEY` or `AuthError: HTTP 401` (the odds client's error); the alert names the file and the time stamp, never the line | `test_odds_auth_finds_the_first_refusal_without_echoing_it` |
| `heal-open` | `data/ops/heartbeat/capture-heal.status.json` | a Kalshi hole whose end is over 24 h ago with requests still pending; sportsbook open items only while `odds.enabled` is true (off, they are Devin's known choice) | `test_heal_open_gap_older_than_a_day`; `test_one_alerts_line_per_day_per_condition` runs the real `check` three times over 6 h 40 min and finds one line each |

The existing game-day battery checks are unchanged; the new power alert overlaps them on game days by design (it adds the charge,
the live-game window and the sleep setting). A crash in any of the three becomes its own `probe-<name>` alert. `tests/ops/conftest.py`
now stubs the power reader so no ops test runs pmset.

## 4. What touches the live path

- `ops/nba_capture_heal.sh` (new entrypoint: its import closure, `nba.ops.capture_heal` -> `nba.kalshi.backfill`, `nba.odds.backfill`
  (lazy), `nba.ops.watchdog` (lazy), is all `nba.*`; `tests/test_layering.py` passes with `KNOWN_EDGES` unchanged).
- `ops/launchd/local.nba.capture-heal.plist` (new; not installed).
- `nba/ops/watchdog.py` (one JobSpec, three alert functions, wired in `check`; existing tests pass unchanged).
- `nba/kalshi/backfill.py` (guard, fetch stop, bulk load, ATTACH), reached by `nba/kalshi/__main__.py`'s lazy `backfill` dispatch;
  `nba/daily/replay_season.py` imports `nba.kalshi.__main__`, so **this branch is inside the replay closure** (adversary minor 8).
- Not touched: `nba/daily`, `configs/` other than the new `capture_heal.yaml`, `uv.lock`, any model or frozen rule.

## 5. Install steps (after the oracle comes back IDENTICAL and Devin's go; Devin's terminal)

1. Merge `agent/steward-heal` into main (main session, explicit paths).
2. `cp ops/launchd/local.nba.capture-heal.plist ~/Library/LaunchAgents/ && launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/local.nba.capture-heal.plist`
3. After the next :10 outside a game window: `cat data/ops/heartbeat/capture-heal.json data/ops/heartbeat/capture-heal.status.json`.
4. Sportsbook healing stays off until Devin edits `configs/capture_heal.yaml` (`odds.enabled: true`); money is his call.

**Devin runs himself (machine setting, needs his password):** `sudo pmset -b sleep 0` (battery idle never sleeps; it does not help
a closed lid or a dead battery: AC on game days stays the rule).

## 6. Drafts (not appended)

Holdout log row (append BEFORE the oracle runs; the oracle replays 20 dates of season 2025):

| Date | What | Kind | Rows | Result |
|---|---|---|---|---|
| 2026-12-0X | replay oracle for agent/steward-heal at `<the fix-round commit after 9431bd9a>` (heal job, backfill minors, three watchdog alerts; touches ops/, launchd, nba/ops/watchdog.py and nba/kalshi/backfill.py behind nba/kalshi/__main__.py, which nba/daily/replay_season.py imports) from worktree ~/Downloads/nba-wt-heal with data/ symlinked to the main checkout data/ (read, verified with ls -la first): nba.daily.replay_season --season 2025 --max-dates 20, --source a fresh copy of the main nba.duckdb, --db and --out-dir under a scratch dir, then canonical_dump (expected 89889f6d). Authority: the standing rule that a live-path branch needs the oracle; Devin's "automatic heal job replay check" (DECISIONS 2026-12-02 15:31); the merge waits for his go. NOT between 16:30 CST and the end of tonight's games. Logged <time>, BEFORE the run | systems replay (row 52 class) | 20 dates of season 2025 | pending; result row follows |

DECISIONS row (append when the oracle result is in):

| 2026-12-0X hh:mm | Heal job branch agent/steward-heal `<the fix-round commit after 9431bd9a>`: replay oracle <IDENTICAL 89889f6d / DIFFERENT>; adversary <verdict>. If identical and Devin says go: merge; Devin installs `local.nba.capture-heal` by hand (hourly at :10, quiet 2 h before any tip and while games may be live, Kalshi heal on and free, sportsbook heal OFF with a 2,000-credit daily cap when switched on) and runs `sudo pmset -b sleep 0`. | The 11-14 key and 11-25..11-30 battery holes had no alert and no automatic repair (survey 2026-12-02). | The oracle differs; the job is seen delaying a live job or holding a live store's lock; a backfilled row is found in a live table. |

## 7. Fix round (adversary `docs/reviews/capture_heal_adversary_2026-12-02.md`, SURVIVES, 1 major and 9 minors)

Each fix has a test, and each test was checked against a hand-made mutant that undoes the fix (source restored after each;
all killed).

| Item | Fix | Test | Mutant killed |
|---|---|---|---|
| M1 (blocked odds-on) | Today's spend = the sum of `cost` over the shared `CreditLedger` per-call JSONL (`<ledger>.jsonl`, written by the client right after each paid call) whose `ts` falls on today's Central day (`ledger_spent_on`); the heal state no longer keeps a tally. The odds stage starts only with at least `odds.min_remaining_s` (180 s) left, and `run_backfill(deadline=...)` starts no new item after the run deadline, so the 9-minute alarm is not the normal stop for it | `test_interrupted_odds_run_still_counts_its_spend[alarm]` and `[error]` (the 3rd vendor call raises `HardTimeLimit` or `RuntimeError` after 71 credits were paid; the next run sees 71, buys only game 1's close for 31, and the day ends at 102 of the 150 cap; the old tally would have allowed 202); `test_odds_daily_credit_cap` (two runs one day, paid <= cap); `test_odds_stage_gets_its_own_deadline` | `spent_today = 0` (3 failed); `run_backfill` deadline check removed (1 failed) |
| m1 | `HardTimeLimit(BaseException)`; the `except HardTimeLimit: raise` lines removed | `test_hard_time_limit_is_not_swallowed_by_the_kalshi_fetch` | `HardTimeLimit(Exception)` (2 failed) |
| m2 | Give-ups are rebuilt from the WHOLE Kalshi fetch record before and after each fetch | `test_give_ups_survive_a_run_cut_short` (heal state lost after three 404s: the next run makes 1 call, not 4) | rescan before fetch removed (1 failed) |
| m4 | The odds-key alert is keyed `localday:<Mac local date>:odds-auth`, the date its log file is named by; `dedupe` keeps `localday:` keys for the local day (`watchdog.LOCAL_TZ`, None = system) | `test_odds_auth_once_per_local_day_across_midnight` (checks at 22:50, 23:10, 23:50, 00:10, 00:50 CST: one line; a refusal in the next day's log at 00:55: a second line) | ET-date key restored (2 failed) |
| m5 | `ops/nba_capture_heal.sh` writes its failure line at most once per local day (marker `data/ops/heartbeat/capture-heal.alerted` holding the date); later failures go to the log, and the heartbeat still carries each rc | `test_script_failure_alerts_once_per_local_day` (runs the real script three times with a fake `uv` exiting 3: one ALERTS line, heartbeat rc 3, lock released); `sh -n` exit 0 | marker check replaced by `true` (1 failed) |
| m6 | test only | `test_reload_with_fewer_rows_drops_the_stale_ones` (2 candles loaded, the same request re-parsed with 1: one row left) | L2, the `DELETE` in `_flush` replaced by `pass` (1 failed) |
| m8 | The cap's day is the Central day (`odds.cap_day_tz: America/Chicago`) | `test_cap_day_is_the_central_day` (17:30 and 18:30 CST, either side of 00:00Z, are one day) | UTC day restored (1 failed) |

**Known limits (left as they are, per the coordinator)**
- m3: a gap counts as healed once every request has a raw file, even when the vendor's answer parsed to 0 rows. Raw files
  are write-once, so an empty answer is final; the status does not yet separate `fetched_empty` from `healed`.
- m7: the quiet window sees only regular-season (`002`) games (the watchdog's schedule reader). On NBA Cup final, play-in and
  playoff nights the job would run through live games, until the live path learns non-002 games (noted in DAILY_PIPELINE).
- m9: `enabled: True` or `yes` is true to PyYAML but not to the script's key-file check, so the run has odds on and no key:
  it aborts with `KeyMissingError` and spends nothing (fails safe; noted in the config comment).
- New with M1: the daily cap counts every paid call in the shared backfill ledger that day, the one-off backfill's included
  (conservative: it can only spend less).

Nothing in the fix round changed the job's schedule (hourly at :10), its locking (own lock, skips on `data/ops/lock` and
`heavy.lock`), the quiet window, or what it reads from the live stores. The odds stage now also reads the backfill ledger's
JSONL, a file of the backfill tool, not a live store.

## 8. Not done or not verified

- No live vendor call: whether Kalshi's batch candle route answers without a key is still unverified (on 401 the job stops and
  says to set `kalshi.use_batch: false`). Not run against the real stores (the maintainer's step after install).
- The full 2.63M-row reparse was not timed (60-file sample only, extrapolated).
- The heal job judges sportsbook holes with the one-off's frozen-rule-shaped target query (Pinnacle T-60 props, pre-tip close);
  holes in other scheduled kinds (T-480..T-5) are not healed.
- Kalshi holes are healed only for markets whose game has a tip and teams in `lineups.duckdb` (as the one-off); events without a
  tip are listed by `find_gaps`, not healed.
- The gap alert depends on the heal job's status file: before the job is installed it is silent (the job's own stale alert covers a
  job that stops running).
- Replay oracle, adversary read and Devin's go: pending.
