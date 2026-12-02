# Adversary re-read: ops fix round `81cfdce4..29ecd170` (agent/steward-ops-fixes), 2026-12-02

Verdict: SURVIVES (adversary scale). Gate line for the checklist:

Verdict: APPROVED

`29ecd170` may merge to `main` after the replay oracle comes back unchanged and Devin says go. There are no blockers. The
minors below can be fixed in a later commit.

## Phone-length summary

1. M-A is fixed. With 1, 3, 7 or 14 days of box scores deleted, `roster_recent` now FAILs and names every team and game_id. Deleting one team's side of one game FAILs for that team only.
2. M-B is fixed. `roster_predicted` on the real 12-01 slate: 203 predicted, 0 outside the recent set, 36 not predicted. On 12-02: 283, 0, 46. A planted id FAILs.
3. On real data from 11-15 to 12-02, `roster_recent` and the gap check are OK on every slate date (17 slates, 1 date with no games). `roster_predicted` is OK on 12-01 and 12-02. It would FAIL on the official-window dates, but it never runs on those (see minor 3).
4. The roster changes are confined to `nba/ops`. All DuckDB opens are read-only, the layering test passes, and no season-2025 date can reach the new code.
5. Mutants: 9 of 11 killed. The two that survive leave untested the unscored-placeholder filter and the preseason/All-Star prefix filter in `missing_boxes`.
6. Gates: ruff 0, format 0, mypy 0, `tests/ops` + layering 383 passed. `tests/props` 227 passed on both of 2 runs. The placebo flake stays unresolved and nothing on this branch can reach it.

## Blockers

None.

## Minors

1. **Untested guard (G8):** removing `AND g.home_pts IS NOT NULL AND g.away_pts IS NOT NULL` from `missing_boxes`
   (`nba/ops/coverage.py:344`) survives all 43 coverage tests. Without that filter, a postponed game whose placeholder row is
   still in `games` (only `drop_stale_scheduled_games` removes it, and only after a successful refresh) would become the
   team's "latest finished game" and FAIL every day. There are 0 such rows in season 2026 today. Fix: one test with an
   unscored placeholder dated after the team's last scored game, expecting OK.
2. **Untested guard (G11) and one missing prefix:** replacing `_NO_BOX_PREFIXES` (`coverage.py:326`) with nothing that
   matches survives all 43 tests. The tuple also omits `006` (the NBA Cup final).
   - Seasons 2022-2024 in `games` hold only `002`/`004`/`005` ids, every one scored and with box rows.
   - So the Cup final is not stored today, and nothing breaks now.
   - If the schedule ingest ever writes a scored `006` row without a box, both finalists FAIL until their next game.
   - Fix: add `"006"` and a test for each prefix.
3. **`roster_predicted` is only valid on a `recent` date, and nothing says so.** Run directly on 11-15 to 11-30, it FAILs
   every date, with 6 to 31 "outside" players: predict used official ∪ recent there. `check_roster` only calls it in the
   `recent` branch (`coverage.py:486-492`), so live output is correct. A future caller reusing it would get false FAILs.
   Fix: one docstring line in `predicted_players` / `_roster_predicted_result`.
4. **`predicted_players([])` raises a DuckDB `ParserException` (`IN ()`, `coverage.py:368-370`).** `run()` returns before
   this on an empty slate (`coverage.py:987`), so it cannot happen live. Fix: return `{}` when `gids` is empty.
5. **One `guarded("roster")` now covers four lines.** If `predicted_players` raises (for example, a `forward_predictions`
   schema change), `roster_recent`, the gap result and placement are all replaced by one "could not compute" FAIL. Fix: give
   `roster_predicted` its own `guarded` call.
6. **The missing-log ALERTS line is once per morning *run*, not per morning.** A rerun of the morning job (11-30 had two
   runs) writes it again. This is acceptable; I note it only because the brief asked for "at most one per morning".
7. **No grace on the gap check during a long morning job.** On 11-25 and 11-29 the morning job ran until 13:09 and 14:xx.
   A pretip `coverage` run before the morning ingest finished would FAIL `roster_recent`. The steward documents the pretip
   exit 3 as informational, so this is accepted, not a defect.

## What I verified (worktree `/Users/devin/Downloads/nba-wt-adv-ops-fixes` at 29ecd170)

**Item 1, ingest gap and real dates.** Scripts: `scratchpad/reread_roster.py`, using in-memory copies of season-2026 rows
from `nba.duckdb` opened with `READ_ONLY`.

Planted gaps on the 12-02 slate (11 games, 22 teams):

| scenario | `roster_recent` | gaps named | `roster_predicted` |
|---|---|---|---|
| box scores for the last 1 day removed | FAIL | 9 teams, each with its game_id | FAIL (1 outside) |
| last 3 days removed | FAIL | 22 teams | FAIL (1 outside) |
| last 7 days removed | FAIL | 22 teams | FAIL (3 outside) |
| last 14 days removed | FAIL | 22 teams | FAIL (11 outside) |
| one team's side of its last game removed (team 1610612765, 0022600313) | FAIL | that team only | OK |
| planted predicted id 999999999 | OK | none | FAIL (1 outside) |

Real dates, functions called directly. A dash means the check does not apply on that date.

| date | games | teams | recent | gaps | predicted (would-be) | outside | not predicted |
|---|---|---|---|---|---|---|---|
| 11-15 | 9 | 18 | OK | 0 | (official window) | 22 | 22 |
| 11-16 | 8 | 16 | OK | 0 | (official) | 15 | 31 |
| 11-17 | 5 | 10 | OK | 0 | (official) | 13 | 14 |
| 11-18 | 12 | 24 | OK | 0 | (official) | 26 | 36 |
| 11-19 | 4 | 8 | OK | 0 | (official) | 13 | 8 |
| 11-20 | 9 | 18 | OK | 0 | (official) | 20 | 29 |
| 11-21 | 6 | 12 | OK | 0 | (official) | 12 | 20 |
| 11-22 | 7 | 14 | OK | 0 | (official) | 12 | 18 |
| 11-23 | 10 | 20 | OK | 0 | (official) | 31 | 28 |
| 11-24 | 3 | 6 | OK | 0 | (official) | 6 | 6 |
| 11-25 | 9 | 18 | OK | 0 | (official) | 17 | 26 |
| 11-26 | 0 | - | - | - | - | - | - |
| 11-27 | 11 | 22 | OK | 0 | (official) | 18 | 31 |
| 11-28 | 5 | 10 | OK | 0 | (official) | 14 | 9 |
| 11-29 | 10 | 20 | OK | 0 | (official) | 19 | 32 |
| 11-30 | 7 | 14 | OK | 0 | (official) | 18 | 16 |
| 12-01 | 8 | 16 | OK | 0 | **OK** | 0 | 36 |
| 12-02 | 11 | 22 | OK | 0 | **OK** | 0 | 46 |

The real CLI (`python -m nba.ops.coverage --date D --root <main checkout>`) gives:
- 12-01: `OK roster_recent 16/16 ... every slate team's latest finished game before 2026-12-01 has box rows` and
  `OK roster_predicted: 203 predicted, 0 outside; 36 not predicted (out_excluded=0)`, exit 0.
- 12-02: `OK roster_recent 22/22` and `OK roster_predicted 283, 0 outside, 46 not predicted (out_excluded=34)`, exit 3. The
  exit 3 comes from the injury FAILs for tonight's games that have not tipped yet.
- 11-30 (official): byte-identical to the pre-diff code (`diff` exit 0).

Correction to my first review: its "284 (+ sentinel -1)" for 12-02 was 283 players plus the sentinel, not 284 players.

The real-data cases the brief listed:
- **Postponed game with null scores:** excluded by the score filter. There are 0 null-score games before 12-02 in season
  2026. The filter is untested (minor 1).
- **Game finished after midnight:** `game_date` is the start date, and the 08:00 ingest loads it, so it is caught before
  the pretip runs unless the morning job runs late (minor 7).
- **Cup game or unusual prefix:** in-season Cup games carry `002` ids. `006` is absent from `games` in every season held
  (minor 2).
- **Player traded between forecast and check:** the recent set uses box scores before `d` only, so a same-day trade does
  not change it. A player predicted from a pre-ingest DB who has since played for another team would show as "outside",
  and that is a real stale forecast.
- **Two-way players:** treated identically on both sides; the parity test is
  `test_recent_rosters_equals_predicts_candidate_roster`.
- **Union of runs when a later run dropped a player:** every run of the date reads the same recent set, so a dropped
  player is still inside it and cannot FAIL. The union can only hide a run-specific outsider if another run also predicted
  that player.

**Item 2, `roster_predicted` reads.**
- It uses the `nba` connection from `connect_ro` (`read_only=True`).
- The query is `SELECT DISTINCT game_id, player_id FROM forward_predictions WHERE model_name = 'props_context_residual' AND
  game_id IN (<slate ids>) AND player_id >= 0`. It reads ids only: no `prediction` column and no outcome.
- A season-2025 date cannot reach it. `active_roster_source` returns `official` for every date on or before 2026-11-30, and
  `None` falls back to the official branch, so `predicted_players` is never called for 2025. The function itself has no
  season guard. That is acceptable because only the recent branch calls it.
- The diff adds no import outside `nba/ops`. `tests/test_layering.py` is unchanged (`KNOWN_EDGES = frozenset()`) and
  passes.
- Nothing in `nba/daily`, `nba/props` or `nba/export` imports `coverage`, so the replay closure is untouched.

**Item 3, mutants** (`scratchpad/mutants2.py`; each one applied, its test file run, then reverted; tree clean afterwards):

| mutant | result | test that kills it |
|---|---|---|
| G1 gap does not FAIL | killed | test_recent_ingest_gap_fails_naming_team_and_game |
| G2 outside-the-set not FAIL | killed | test_recent_active_with_box_evidence_ok |
| G3 impossible date raises | killed | test_bad_through_date_falls_back_without_crashing[...2026-13-01] |
| G4 quoted/commented date not parsed | killed | test_through_parses_what_the_shell_accepts |
| G5 digits not masked | killed | test_export_reasons_differing_only_in_digits_are_one_reason |
| G6 absent block silent | killed | test_absent_blocks_alert_once_a_day_on_a_date_with_games |
| G7 missing-log line removed | killed | test_no_log_step_without_a_log |
| G8 unscored placeholders counted | **survived** (43 passed) | none (minor 1) |
| G9 sentinel -1 kept | killed | test_recent_predicted_subset_ok_with_counts_and_no_run_yet |
| G10 `minutes > 0` dropped (my earlier M5) | killed | test_recent_rosters_equals_predicts_candidate_roster |
| G11 preseason/All-Star prefixes not skipped | **survived** (43 passed) | none (minor 2) |

**Item 4, `ops/nba_daily.sh`.** `sh -n ops/nba_daily.sh` exits 0. Stubbed morning runs (`scratchpad/reread_backup.py`;
stub uv and rclone, no network):

| case | script rc | heartbeat rc | failed steps | checkpoint ALERTS lines |
|---|---|---|---|---|
| directory and log present | 0 | 0 | none | 0 |
| directory present, log missing | 0 | 0 | none | 1 |
| no `data/checkpoints/` | 0 | 0 | none | 0 |

`alert` writes no step line, so the app-export gate, which reads the steps file, is unchanged.

**Item 5, gates** (run directly, outputs in files, exit codes recorded):
- `ruff check nba/ research/ tests/`: "All checks passed!", exit 0.
- `ruff format --check nba/ research/ tests/`: exit 0.
- `mypy nba/ research/`: exit 0.
- `pytest tests/ops tests/test_layering.py -q --no-cov`: 383 passed, exit 0.
- `pytest tests/props -q --no-cov`: run 1, 227 passed in 62 s, exit 0; run 2, 227 passed in 51 s, exit 0. Run 1 overlapped
  my mutant runs (CPU load). The placebo test passed in both runs; I could not reproduce the steward's 226/1.

**Placebo flake: unresolved.**
- Ten minutes of reading turned up no shared state. The fixture is module-scoped and never assigned to. `_placebo` is
  seeded per (seed, game, team) and sorts before `group_by(maintain_order=True)`. `player_cum` sorts by
  (player, date, game) before `cum_sum().over`. `asof_cum` and `asof_state` sort both sides before `join_asof`.
- The remaining candidate is polars' multi-threaded float aggregation (`group_by().agg(sum)` in `build_repl_delta`, around
  lines 432-441) feeding an exact `Series.equals`. That stays a hypothesis.
- It cannot be caused by this branch. The branch changes only `nba/ops`, `tests/ops`, `ops/nba_daily.sh` and docs, and
  `nba/props/repl_delta.py` imports nothing from them.

## What I did not reach

- No replay oracle.
- I did not reproduce the placebo failure.
- I did not compare the 36 and 46 "not predicted" counts against stored OUT lists; only the logged `out_excluded` of 0 and
  34 is shown.
- I did not read the prose of `DAILY_PIPELINE.md` or of the steward's fix-round section line by line.
- I did not test real rclone or Google Drive.

## Pre-merge steps I would require

1. Replay oracle unchanged (main session), then Devin's go. The branch touches `ops/nba_daily.sh`.
2. Nothing else blocks. Minors 1, 2 and 4 are a small follow-up commit (two tests, `"006"`, and an empty-list return);
   minors 3 and 5 are optional.

## Playbook check

Model class: none. This is ops code (coverage checks, alerting, backup), not a model. The five questions:
- Information or capacity: n/a.
- Data enough: 17 real slates and 6 planted scenarios exercised the new rules.
- Test validity: valid, with two filters untested (G8, G11).
- Lineage and inherited guards: the recent-set SQL is now pinned to predict's `_candidate_roster` by a parity test.
- What it is scored against: real `nba.duckdb` slates from 11-15 to 12-02 and planted ingest gaps.
