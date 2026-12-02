# Adversary review: ops fix stack `14124b74..81cfdce4` (agent/steward-ops-fixes), 2026-12-02

Verdict: WOUNDED (adversary scale). Gate line for the checklist:

Verdict: APPROVED

APPROVED means: no blocker, so it may merge to `main` after the replay oracle run comes back unchanged and Devin says go. The
two majors below are real gaps in what the new roster check can see. They do not make anything worse than `main` today. They
should be fixed in a follow-up, not passed over.

## Phone-length summary

1. Nothing here can change a forecast or the oracle dump. The changed modules are only imported by ops code and by `nba.daily report`'s health text. Every DB open is `read_only=True`.
2. Backup fix, game_lines guard, factors alert and watchdog silencing all do what they claim. 14 of 16 mutants are killed by the committed tests.
3. Major: `roster_recent` is close to blind. With 14 days of box scores deleted it still says OK 22/22. The note's "an ingest gap gives 0" is false.
4. Major: the line says "not verifiable" but `forward_predictions` does verify it. On 12-01 and 12-02 the predicted players are exactly a subset of the recent set (0 extra), and 37/46 recent players were not predicted (OUTs).
5. Minors: a malformed calendar date crashes the whole coverage run; a quoted or commented date gives a false FAIL every day; two untested guards; the stale `schedule_tz`; absent blocks stay silent.
6. Item 8: on the 12-01 and 12-02 slates, the 11-30 official files list 40 and 59 players that `recent` does not. None of them is a mover. 25 and 34 have no 2026 minutes, and 15 and 25 played for the team but not in its last 10 games.

## Blockers

None.

## Majors (fix in a follow-up; not merge-blocking because `main` today prints a false FAIL every day instead)

**M-A. `roster_recent` cannot see an ingest gap.** `nba/ops/coverage.py:275-306` (`recent_rosters`) takes each team's last 10 games
*that have box scores*. When ingest misses days, the window just slides back to older games and the count stays the same. The
docs claim otherwise in `docs/reviews/ops_fixes_2026-12-02.md:49` ("An ingest gap gives 0.") and the `RECENT_FAIL_BELOW`
comment (`coverage.py:253`). Measured on season-2026 rows copied in memory (slate 2026-12-02, 22 teams; script
`scratchpad/attack_roster.py`):

| scenario | check says | min team size |
|---|---|---|
| real | OK | 13 |
| box scores for the last 1 / 3 / 7 / 14 days deleted | OK / OK / OK / OK | 13 / 13 / 13 / 13 |
| one team's last 3 box scores deleted | OK | 13 |
| one team's whole season deleted (season-2026-only copy) | FAIL | 0 |

On the real DB even the last row cannot happen, because last season's games fill the window (no season filter, same as
predict). So FAIL is effectively unreachable. Fix: add a freshness clause in `_roster_recent_result`'s input. For each slate
team, its latest `games` row with `game_date < d` and a final score must have `player_game_stats` rows. FAIL naming the
game_id when it does not. Also correct the two comments.

**M-B. The "not verifiable" clause is wrong: stored evidence exists.** In `coverage.py:356` the line ends with "not verifiable:
that predict read this same set (recent runs store no roster record)". `forward_predictions` keeps every `player_id` per
`run_id`. For the latest player-prop run of each date (`scratchpad/attack_evidence.py`, season 2026, counts only):

| date | run | predicted | predicted not in recent | recent not predicted |
|---|---|---|---|---|
| 2026-12-01 | 75dade07ec12 | 203 (+ sentinel -1) | 0 | 37 |
| 2026-12-02 | eaeabcc0ef3b | 284 (+ sentinel -1) | 0 | 46 |

So "predict read a subset of this set" is verifiable today. Fix: add the latest pretip run's predicted set to `check_roster`.
FAIL if any predicted player (ignoring -1) is outside `recent_rosters`. WARN if `|recent − predicted|` is larger than that
run's OUT count. This also gives M-A a second tripwire.

## Minors

1. `coverage.py:269` `date.fromisoformat(m[1])`: a regex-valid but impossible date (`2026-13-01`) raises `ValueError`
   (reproduced). The caller at `coverage.py:900` sits outside `guarded(...)`, so the whole coverage run dies with a
   traceback. Fix: catch `ValueError` in `active_roster_source` and return `(None, "... not a date")`, or move the call
   inside the guarded lambda.
2. `coverage.py:249` `_THROUGH` requires a bare date. `ROSTER_OFFICIAL_THROUGH="2026-11-30"` or a trailing `# comment` is
   valid shell but returns `None` here (reproduced). After 11-30 the fallback to the official files is then a false
   `FAIL 0/N` every day; the "source unknown" text keeps it diagnosable. Fix: allow optional quotes and a trailing comment, or
   have the shell write the resolved `ROSTER` into the run record and read that instead.
3. Untested guard: dropping `s.minutes > 0` from the check's SQL (mutant M5) survives all 30 coverage tests. Only the window
   constant is pinned to predict (`tests/ops/test_coverage.py:222`). Fix: a parity test that runs
   `nba.props.forward._candidate_roster` and `recent_rosters` on the same fixture (with a DNP at 0 minutes, a traded player
   and a same-date tie) and asserts equal sets.
4. Untested guard: masking digits in the watchdog key (`watchdog.py:426`, mutant M7) survives all 20 watchdog tests. The
   docstring promise ("ended 08:16" and "ended 08:17" are one reason) is not pinned. Fix: one test with two reasons that
   differ only by digits, expecting one alert.
5. Pre-existing, not in this diff, but it weakens the new rule. The live `data/ops/schedule_tz` is `Etc/GMT+4` (UTC-4), yet
   launchd fires on Central (morning `start_ts 2026-12-02T08:00:02-0600`; app-export slots at 12:05-23:35 -0600). The
   watchdog therefore reports "daily-morning stale ... expected by 08:00" at 06:53 CST (ALERTS.md:1207, :1241). With this
   file, `_morning_due` ends the "expected" window at 06:45 CST instead of 08:45 CST. An app-export run between 06:45 and
   08:45 CST (wake or RunAtLoad) would false-alert. Devin's call: delete the file or set it to `America/Chicago`.
6. An absent block stays silent. `factors_problem` (app_export.py:291) and `game_lines_failure` (app_export.py:281) return
   None when the block is missing from the manifest. If `nba.export` ever stops writing `team_game_factors`, the "How do these
   teams play?" screen goes empty with no alert. Fix: treat "absent today, present in the export being replaced" as a problem.
7. A missing `checkpoint_log.jsonl` skips the log step silently (`ops/nba_daily.sh:333`, `[ -f ] && step`). The remote copy
   and its history survive, so nothing is lost, but a deleted local log should be one ALERTS line.
8. A persistent `locked` game_lines still freezes the export all day. That is by design and the same as the existing `lines`
   guard: both read `market_asof.duckdb` (`nba/export/build.py:387,600`), so a stuck lock freezes both regardless.

## What I verified (commands run from `/Users/devin/Downloads/nba-wt-adv-ops-fixes`, exit codes shown)

**Item 1, static read of the oracle question.** The diff touches only `docs/`, `tests/ops/`, `nba/ops/{app_export,coverage,
watchdog}.py` and `ops/nba_daily.sh`; `git diff --name-only` outside those sets is empty. Importers of `nba.ops` from
`nba/daily`, `nba/props`, `nba/export`: only `nba/daily/__main__.py:43`, which imports `watchdog.health_section`, printed to
stdout by `report` (`__main__.py:524`) and never stored. `nba/props` and `nba/export` import nothing from `nba.ops`.
`canonical_dump.py` hashes only `forward_predictions` and `forward_scores`. DuckDB opens in the changed code all go through
`coverage.connect_ro` (`read_only=True`). `app_export` opens no DuckDB. `tests/test_layering.py` is unchanged, so `KNOWN_EDGES`
stays `frozenset()`, and it passes.

**Gates** (run directly):
- `uv run --no-sync ruff check nba/ research/ tests/`: "All checks passed!", exit 0.
- `uv run --no-sync ruff format --check nba/ research/ tests/`: 1442 already formatted, exit 0.
- `uv run --no-sync mypy nba/ research/`: no issues in 801 files, exit 0.
- `uv run --no-sync pytest tests/ops tests/test_layering.py -q --no-cov`: 366 passed, exit 0. With the default addopts it
  exits 1 only on the 70% coverage gate for a subset run (3.52% total).
- `pytest tests/props/test_repl_delta.py`: 13 passed, exit 0.
- `pytest tests/props`: 227 passed in 77 s, exit 0.

**Item 2, roster.**
- (a) The check's SQL (`coverage.py:286-306`) matches `_candidate_roster` (`nba/props/forward.py:221-246`) run on
  `_build_history_scratch` (copy filter `game_date < as_of`, `forward.py:183-186`), line for line:
  - `minutes > 0`: DNPs at 0 or NULL minutes are excluded on both sides.
  - Team window is the team's last 10 games that have a played row, ties broken by `game_date DESC, game_id DESC` on both.
  - A player's latest game is taken over all teams on both sides.
  - Neither has a season filter.
  - Where they can differ:
    - OUTs: predict excludes them, the check deliberately does not.
    - DB state: predict reads the DB as of its run, the check reads it later. On 12-02 the 09:55 pretip ingest failed with a
      ConnectionError (`pretip_20261202.log:133`).
    - Traded and two-way players: both rules list a traded player under the old team until he plays for the new one, so
      they agree with each other and are both wrong there. Two-way players count wherever they played.
    - Slate-date games: excluded explicitly by the check, by the copy in predict.
- (b) Real dates through the new code (`python -m nba.ops.coverage --date D --root <main checkout>`):
  - 12-02: `roster_recent` OK 22/22 (min 13).
  - 12-01: OK 16/16 (min 13).
  - My own recomputation for 11-25, 11-20 and 11-15 (season-2026 rows): OK 18/18, 18/18, 18/18.
  - Size distribution over 268 slate team-dates (11-15 to 12-02): min 13, {13: 24, 14: 56, 15: 90, 16: 72, 17: 16, 18: 10}.
- (c) Thresholds: see M-A. Early season on season-2026-only rows: 10-22 FAIL (sizes 0, 0, 9, 13), 10-25 WARN (min 11),
  10-29 WARN (min 11). On the real DB last season's players fill the window, so early season reads as OK and is stale in
  the same way predict is. Malformed date: minors 1 and 2. The official fallback is a false FAIL every day after the window
  ends, but only when the file is malformed.
- (d) Old vs new check (`git show 14124b74:nba/ops/coverage.py`) on 11-30, 11-20, 11-10: `diff` exit 0, byte-identical
  output. On 12-02 only the roster lines differ: the old code gives `FAIL roster_files 0/22` and placement `unknown=283`, the
  new code gives `OK roster_recent 22/22` and `placed=283`.
- (e) Stored evidence exists: M-B.

**Item 3, watchdog.** I replayed the 24 real app-export skip records from 11-23 to 12-02 (parsed from
`app_export_2026112*.log`, `app_export_2026120*.log`) through `app_export_skip_alerts`, with the live `Etc/GMT+4`, with
`America/Chicago`, and with `export_date` stripped (old format). All three give identical results.
- The 7 night records (23:35 CST, `export_date` = the next ET day, reason "morning heartbeat is stale") are silent.
- Every daytime record alerts: 11-25, 11-26, 11-27, 11-28 and 11-29 "morning job has not ended", and 11-30 both "has not
  ended" and "morning data step failed: ingest".
- Of the 16 real `[watchdog] app-export skipped` lines in ALERTS.md over 11-24 to 12-02, the 13 night and early-morning
  re-alerts go away. Lines 998, 1169 and 1180 remain. The new rule adds one line on each of 11-26, 11-27 and 11-28 and a
  second distinct reason on 11-30. No real problem in the window becomes silent.
- If the morning job never runs, the 12:05 skip is after the due time and alerts. `daily-morning stale` and the game-day
  "morning job has not started" alert fire as well.
- A night skip for a reason other than the morning gate is silenced, but it cannot happen: at 23:05 and 23:35 CST the ET
  date is tomorrow, and `morning_gate` (`app_export.py:547`) refuses before any backoff check.
- DST keeps 23:05 CDT at 00:05 EDT, so the night slots still build for tomorrow.
- Digit merging: on 11-30, "started 2026-11-29 08:01" (stuck since yesterday) and "started 2026-11-30 12:25" share a key.
  The first fired at 11:54, so nothing was lost that day. The merge is not pinned by a test (minor 4).

**Item 4, factors and guard.**
- After the swap every new call is non-raising: `game_lines_failure` and `factors_problem` catch decode and type errors,
  `tips_fn` is wrapped in `except Exception`, state reads are suppressed, `_write_json` OSError is caught, and `_alert`
  never raises. The heartbeat `beat(True, 0, "ok", note)` is always reached.
- Once per date per problem: the state file's `game_lines_alerted` and `team_game_factors_alerted` lists. Mutants M11 and
  M12 (alert on every run) are killed.
- `locked` over a same-day `ok` refuses (M9 killed). Refusing every failure would freeze prop lines (M10 killed by
  `test_a_persistent_game_lines_failure_is_not_refused_but_flagged`).
- Live manifest (export 2026-12-01): `team_game_factors` ok, row_counts 1780, so no alert on the real path.

**Item 5, backup** (stubs, `scratchpad/attack_backup.py`, no network):
- If `copyto` fails with rc 1: script exit 0, heartbeat rc 1, ALERTS line `backup_checkpoint_log_drive failed (rc=1)`. The
  job fails loudly and the export is not held back (`_is_drive_backup`).
- If every rclone call fails (gdrive unreachable): all three backup steps fail, three ALERTS lines, heartbeat rc 1.
- With no log: the step is skipped, rc 0 (minor 7).
- `--immutable` still guards the snapshots. The committed real-rclone test, which ran inside `pytest tests/ops` against a
  local folder remote and made no network call, shows a tampered snapshot giving rc 6, the remote untouched, and the
  replaced log version kept in `checkpoint_log_history/`.

**Item 6, mutants** (`scratchpad/mutants.py`; each one applied, its test file run, then reverted with `git checkout`; tree
clean afterwards):

| mutant | result | test that kills it |
|---|---|---|
| M1 recent source ignored | killed | test_recent_active_with_box_evidence_ok |
| M2 slate-date box scores admitted (`<=`) | killed | test_recent_active_with_box_evidence_ok |
| M3 FAIL floor off | killed | test_recent_active_and_input_missing_fails |
| M4 through date exclusive | killed | test_active_roster_source_reads_the_script |
| M5 `minutes > 0` dropped | **survived** (30 passed) | none (minor 3) |
| M6 night skips not silenced | killed | test_export_expected_night_skip_is_silent |
| M7 digits not masked | **survived** (20 passed) | none (minor 4) |
| M8 all skips silenced | killed | test_export_daytime_skips_alert_once_with_reason_then_again_on_new_reason |
| M9 game_lines locked not refused | killed | test_a_locked_game_lines_stage_is_refused_over_a_same_day_ok |
| M10 every game_lines failure refused | killed | test_a_persistent_game_lines_failure_is_not_refused_but_flagged |
| M11 game_lines alert every run | killed | test_a_persistent_game_lines_failure_swaps_and_alerts_once_a_day |
| M12 factors alert every run | killed | test_empty_team_game_factors_swaps_and_alerts_once_a_day |
| M13 factors alert on no-game dates | killed | test_empty_team_game_factors_on_a_date_without_games_is_silent |
| M14 factors_problem never fires | killed | test_empty_team_game_factors_swaps_and_alerts_once_a_day |
| M15 log not excluded from the immutable copy | killed | test_snapshots_immutable_log_separate_and_both_exempt_from_the_export_gate |
| M16 log copied without backup-dir | killed | same |

**Item 7, `test_placebo_is_deterministic_and_draws_only_from_the_pool`.** It passes alone (13/13) and inside
`tests/props` (227/227). Nothing in this diff can reach it: it imports `nba.props.repl_delta` on a synthetic fixture
(`tests/props/test_repl_delta.py:23`), `repl_delta` imports nothing from `nba.ops`, and the diff touches no `nba/props` or
shared fixture. `_placebo` (`repl_delta.py:514-553`) is seeded per (seed, game, team) and sorts before grouping. The one
untested source of difference is polars' multi-threaded float aggregation upstream of the `r_<stat>` rates: `Series.equals`
is exact, so ULP-level differences under full-suite CPU load would fail it. That is a hypothesis. **Unresolved**: I did not
reproduce the failure, and it is unrelated to this diff.

**Item 8, the lapse costs.**
- "Movers and call-ups get no forecast until they play for the new team": true. `_candidate_roster` only knows box scores.
  Worse than stated: a mover still inside his old team's last 10 games is projected for the old team.
- "The rookie prior is off": true. `forward.py:423`, `if use_official:` gates `minute_bin_priors`, `new_team_k_multipliers`
  and `rookie_minutes_mu`, and `use_official` is False under `recent`.
- "`forward_withdrawals` stops catching movers": true. `nba/daily/pipeline.py:637` says "recent runs never withdraw".

Counts (season-2026 rows only, counts only, no outcomes):

| slate | teams | official 11-30 listed | recent | official not recent | of which: no 2026 minutes before d | of which: played for this team, outside its last 10 | of which: last played for another team | recent not official |
|---|---|---|---|---|---|---|---|---|
| 2026-12-01 | 16 | 278 | 239 | 40 | 25 | 15 | 0 | 1 |
| 2026-12-02 | 22 | 388 | 329 | 59 | 34 | 25 | 0 | 0 |

So the gap today is end-of-bench and inactive players, not movers. At the trade deadline the "another team" column is the
one that grows.

## What I did not reach

- No replay oracle. The import trace above is the static answer only.
- I did not reproduce the full-suite flake (item 7).
- I did not test real Google Drive behaviour (no rclone network calls). The `--backup-dir` same-remote constraint is
  verified only against a local folder remote.
- I did not check whether `recent − predicted` (37, 46) equals the OUT count of those runs.
- I did not review the prose of `DAILY_PIPELINE.md` line by line.
- One probe used `| tail -1` only to trim a traceback. Every pass/fail claim above was run unpiped.

## Pre-merge steps I would require

1. Replay oracle unchanged (main session), then Devin's go. The branch touches `ops/nba_daily.sh`.
2. Correct the false sentence "An ingest gap gives 0" (`docs/reviews/ops_fixes_2026-12-02.md:49`) and the comment at
   `coverage.py:253`. Doc-only, and it can ride with the merge.
3. Track M-A and M-B as one follow-up task: a freshness clause and a `forward_predictions` subset check in
   `check_roster`, plus the parity test from minor 3.
4. Minor 1 (`ValueError` crash) is a two-line fix. I would take it before merge if the steward is touching the file anyway,
   but it does not block.

## Playbook check

Model class: none. This is ops code (alerting, coverage checks, backup), not a model. The five questions:
- Information or capacity: n/a.
- Data enough: the 268 team-dates support the thresholds as a description of the current data.
- Test validity: the committed tests are valid, but two guards are untested (M5, M7), and the roster check's FAIL branch is
  unreachable on real data (M-A).
- Lineage and inherited guards: the check copies predict's roster SQL without a parity test.
- What it is scored against: the 11-23 to 12-02 ALERTS and skip records, replayed above.

## Drafted rows (not appended)

PREDICTIONS_LEDGER scoring line, if the main session logged a prior for this review: "ops fix stack adversary 2026-12-02:
no blocker; 2 majors (roster_recent blind to ingest gaps; stored predict evidence unused); 14/16 mutants killed."
