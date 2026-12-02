# game_lines swap guard (2026-12-01)

Branch `agent/steward-game-lines-guard`, worktree `~/Downloads/nba-wt-game-lines-guard`, from main 33773645.
Handoff item 7 of 2026-12-01; follows advice (adversary review of the team-markets export, finding M1 follow-up,
`origin/agent/adversary-game-lines-export:docs/reviews/game_lines_export_adversary_2026-12-01.md` lines 50-70, 178-188).
Built and checked only: not merged, nothing installed, no replay oracle run, no network.

Two commits: 39970ba5 refused every failed `game_lines` status over a same-day `ok`. Rev 2 (this note) narrows the
refusal to the transient `locked` and makes every other failure swap and alert once a day, because rev 1 would trade a
silent empty team-markets panel for a whole day of stale prop lines (the main content) on a persistent `error:<Type>`.

## The gap

`nba/ops/app_export.py` `lines_regression` refused a staged export only on `manifest.lines.status`. Since 7d762d93 the
export also carries `game_lines` (capture store) and `team_game_factors` (nba.duckdb). The shared odds connection (M1,
in-branch half, on main) makes a capture-store lock hit `lines` and `game_lines` together, so the old guard already
catches the usual lock. What it did not catch, and what nobody heard about: a `game_lines`-only failure
(`error:<Type>` from `fetch_raw` or `build_rows`, or `no_table`) with prop lines `ok`. Such a stage replaced a same-day
export whose `game_lines` was `ok`, and the app showed "no market price". Traces: a WARNING on the build's stderr and
the manifest status; the watchdog reads neither.

## The change (rev 2)

- `nba/ops/app_export.py:269` `GAME_LINES_CHOSEN = ("ok", "disabled")`: statuses that are a choice, never alerted.
- `nba/ops/app_export.py:271` `GAME_LINES_TRANSIENT = "locked"`: the one status refused.
- `nba/ops/app_export.py:280` `game_lines_failure(export) -> str | None`: the status of a present, failed
  `game_lines` block (anything but `ok`/`disabled`, including a block with no status), else None.
- `nba/ops/app_export.py:290-315` `lines_regression`: after the unchanged `lines` check, refuse only when the current
  export is today's with `game_lines` `ok` and the stage's `game_lines` is `locked`. Message: `staged export has
  game_lines status 'locked' over a same-day export with game_lines 'ok'`. rc 2 via the unchanged caller: retried,
  then alert, last export kept, no state written.
- `nba/ops/app_export.py:563-602` (after a successful swap): `game_lines_failure(latest)`; if failed, the log gets
  `game_lines status 'error:RuntimeError': team markets are empty in today's export; prop lines published`, the END
  heartbeat `reason` carries the same text (status stays `ok`, rc 0), and `data/ops/ALERTS.md` gets
  `[app-export] game_lines status 'error:RuntimeError': team markets are empty in today's export; prop lines published`
  only if that status is not yet in `game_lines_alerted` of the existing state file for today. The state file
  (`app-export.state.json`, already written after every swap) gains that one list key, carried forward within the
  export date and reset by a new date. No new file, no new mechanism.
- Module docstring (`app_export.py:27-30`) and `docs/DAILY_PIPELINE.md` (Guards, app-export section) say the same.

## Case table (rev 2)

| current `latest` | staged `game_lines` | decision | alert |
|---|---|---|---|
| today, `ok` | `locked` | **refuse (rc 2)**, retried; after the retries `build rc=2` alert as today | the existing failed-run alert |
| today, `ok` | `error:<Type>` / `no_table` / `absent` / `not_requested` / block with no status | **swap** (prop lines fresh, panel empty) | once per export date per status; heartbeat reason every such slot |
| today, `ok` | `ok` | swap | none |
| today, `ok` | `disabled` (`--no-team-markets`) | swap | none (a choice) |
| today, `ok` | no `game_lines` block (code without the table, a revert) | swap | none |
| before the table (no `game_lines` key) | any, incl. `locked` | swap | once/day/status if the stage failed |
| today, not `ok` (degraded day) | not `ok`, incl. `locked` | swap | once/day/status (already alerted earlier today: none) |
| today, not `ok` | `ok` (recovery) | swap | none; heartbeat reason cleared |
| another day | any failed status, incl. `locked` | swap (the day's first export) | once for today, even if yesterday alerted the same status |
| `team_game_factors` `ok` | `team_game_factors` `error:<Type>` | swap (not guarded) | none (see below) |
| lines `ok`, `game_lines` `ok` | lines `locked`, `game_lines` `locked` | refuse, `lines` message (unchanged guard) | existing failed-run alert |

The alert is slightly broader than the brief ("over a same-day ok"): it fires on ANY swapped-in export whose
`game_lines` failed, including the day's first export and a day that never had `ok`. That is the same rule with
fewer conditions, and those cases were just as silent. It can add at most one alert line per failed status per day; it
never blocks anything.

**team_game_factors: not guarded, not alerted.** Its source is nba.duckdb on the same read-only connection as every
other table; a lock there already fails the whole build (exit 2, retried). What is left is a deterministic
`error:<Type>` for the day; refusing would freeze prop lines for a panel whose numbers do not change intraday. If Devin
wants it loud, the same once-a-day alert is a three-line follow-up.

## Availability

- The guard now refuses only `locked` over a same-day `ok`. With the shared odds connection, a `game_lines`-only lock
  should not happen (both read on one connection); a lock that hits both is refused by the old `lines` guard anyway.
  Cost of a refusal: one slot (about 30 minutes) of prop-line freshness, exactly as for a locked prop-lines store.
- Every other failed status swaps, so prop lines are never held back by `game_lines`. In no case is the export less
  available than before this branch.
- Slots: :05 and :35, hours 12-23 (24 a day); a slot rebuilds after a pretip run (:20, :50) has ended, so on a game
  day almost every slot rebuilds and a persistent `game_lines` error is re-evaluated each time (one alert, then quiet).

## Where it is visible

- `data/ops/ALERTS.md`: one line per failed status per export date. This is the loud channel.
- `data/ops/app_export_YYYYMMDD.log`: one line every slot that publishes a failed `game_lines`.
- `data/ops/heartbeat/app-export.json` `reason`: the same text every such slot; cleared on a clean swap.
- **Caveat:** `nba.ops.watchdog` does not read a heartbeat's `reason` (it reads `rc`, staleness and the skip
  reason), so the reason is a trace for whoever opens the JSON, not a watchdog alert. Making the watchdog surface it is
  a watchdog change I did not make.
- If the state-file write fails (OSError, already logged), the next slot can alert once more; bounded by one line per slot.

## Tests (`tests/ops/test_app_export.py:588-790`)

- `test_a_locked_game_lines_stage_is_refused_over_a_same_day_ok` (exact message, names `game_lines`).
- `test_a_persistent_game_lines_failure_is_not_refused_but_flagged` (6 statuses: no refusal, `game_lines_failure` names it).
- `test_game_lines_neighbouring_cases_still_swap` (9: pre-table x2, neither ok x2, another day, ok/ok, recovery, disabled, no block).
- `test_chosen_or_missing_game_lines_is_not_a_failure` (3), `test_team_game_factors_failure_does_not_block`,
  `test_the_lines_message_wins_when_both_regress`.
- End to end through `run` (never sleeps for real):
  `test_a_locked_game_lines_build_is_not_swapped_over_an_ok_export` (rc 2, one retry, `latest` byte-identical, state
  unchanged, log line, `build rc=2` alert, heartbeat failed);
  `test_a_persistent_game_lines_failure_swaps_and_alerts_once_a_day` (6 statuses: rc 0, swapped, exactly one alert with
  the exact text, heartbeat reason names the status; a second slot the same day: still one alert);
  `test_game_lines_alerts_once_per_status_and_survive_a_recovery` (error, recovery clears the reason, the same error
  again: no new alert, a new status: its own alert; state list `["error:RuntimeError", "no_table"]`);
  `test_the_first_export_of_a_day_with_failed_game_lines_alerts` (yesterday's alert does not silence today's);
  `test_a_failed_game_lines_build_swaps_over_a_pre_game_lines_export`; `test_an_export_without_game_lines_never_alerts_about_them`.
- Without the change (rev-1 `app_export.py` from 39970ba5 in place, same tests): 18 failed, 14 passed, exit 1. The
  failures are every swap-and-alert test (rev 1 refused those statuses) and every test of `game_lines_failure` (absent
  in rev 1). With rev 2: all pass.

## Checks (run directly, exit codes read, `.venv-1` of the main checkout)

- `ruff check nba/ops/app_export.py tests/ops/test_app_export.py`: exit 0 (`ruff check .`: exit 1, one pre-existing
  I001 in `app/fixtures/build_export_best_real.py`, outside the diff).
- `ruff format --check` on the two paths: exit 0 (`.`: exit 1, 7 pre-existing files outside the diff).
- `mypy` (configured `files = ["nba", "research"]`): exit 0, 801 source files. Tests are outside mypy's scope.
- `pytest tests/ops tests/test_layering.py --no-cov`: 341 passed, exit 0.
- `pytest tests/export --no-cov`: 191 passed, exit 0.
- `--no-cov` because a subset cannot meet the 70% project floor. Full suite not run (about 3 h serial).

## Replay oracle

`nba/ops/app_export.py` is **not** in the oracle's import closure. A fresh interpreter importing
`nba.daily.replay_season`, `nba.daily.canonical_dump` and `nba.daily.__main__` loads from `nba.ops` only
`nba.ops`, `nba.ops.exitcodes`, `nba.ops.live_capture`, `nba.ops.watchdog`; `nba.ops.app_export` is absent, and no
`nba.export` module loads. Nothing in `nba/daily` imports it (`ops/nba_daily.sh` mentions it only in comments). Rev 2
adds no import. Expected digest IDENTICAL 89889f6d. CLAUDE.md asks for the oracle on a live-path branch regardless;
not run tonight (game night).

Draft holdout-log row (log BEFORE the run; not appended):

| 2026-12-02 | replay oracle for agent/steward-game-lines-guard at <sha> (nba/ops/app_export.py: lines_regression refuses a locked game_lines stage over a same-day ok; any other failed game_lines status swaps and alerts once a day via the app-export state file; app_export is outside the replay closure: a fresh import of nba.daily.replay_season, canonical_dump and nba.daily.__main__ does not load nba.ops.app_export) from worktree ~/Downloads/nba-wt-game-lines-guard with data/ moved aside and symlinked to the main checkout data/ (read): nba.daily.replay_season --season 2025 --max-dates 20, --source a fresh copy of the main nba.duckdb, --db data/rehearsal/oracle_glguard.duckdb, --out-dir data/rehearsal/oracle_glguard, then canonical_dump (expected 89889f6d). Authority: the standing live-path rule; merge waits for Devin's go. Logged <time> CST, BEFORE the run | systems replay (row 52 class) | 20 dates of season 2025 | pending; result row follows |

## Morning: verify and merge

1. `git -C ~/Downloads/nba-prediction fetch origin && git -C ~/Downloads/nba-prediction log --oneline main..origin/agent/steward-game-lines-guard` (two commits).
2. Re-run checks in the worktree (no pipes):
   `cd ~/Downloads/nba-wt-game-lines-guard && ~/Downloads/nba-prediction/.venv-1/bin/python -m ruff check nba/ops/app_export.py tests/ops/test_app_export.py; echo $?`
   then `... -m ruff format --check nba/ops/app_export.py tests/ops/test_app_export.py; echo $?`, `... -m mypy; echo $?`,
   `... -m pytest tests/ops tests/test_layering.py --no-cov -q; echo $?`, `... -m pytest tests/export --no-cov -q; echo $?`.
3. Oracle (after the holdout row above is logged): in the worktree, `mv data data.tracked && ln -s ~/Downloads/nba-prediction/data data && ls -la data`, then
   `uv run python -m nba.daily.replay_season --season 2025 --source nba.duckdb --db data/rehearsal/oracle_glguard.duckdb --out-dir data/rehearsal/oracle_glguard --max-dates 20`
   and `uv run python -m nba.daily.canonical_dump --db data/rehearsal/oracle_a.duckdb --db data/rehearsal/oracle_glguard.duckdb`.
   Expect IDENTICAL 89889f6d; a different hash means do not merge. Afterwards `rm data && mv data.tracked data`.
4. With Devin's go and no pipeline job running (`lsof nba.duckdb`, `ls data/ops/app_export_lock`):
   `git -C ~/Downloads/nba-prediction merge --no-ff agent/steward-game-lines-guard`, then rerun step 2 on main.
5. The next app-export slot after the merge picks it up (launchd runs from the main checkout); nothing to reload. The
   first post-merge swap rewrites the state file with the new key; an older state file without it reads as "nothing
   alerted yet".

## Drafted rows (not appended)

DECISIONS (draft):

| 2026-12-0x | MERGED agent/steward-game-lines-guard <sha>: app-export refuses a staged export whose game_lines is locked over a same-day export with game_lines ok (rc 2, retried, as for locked prop lines). Any other failed game_lines status (error:<Type>, no_table, ...) is swapped in so prop lines stay fresh, named in the heartbeat reason and alerted in ALERTS.md once per export date per status (state file game_lines_alerted). Rev 1 (refuse every failure) was dropped before merge: a persistent error would have held prop lines stale all day for one panel. team_game_factors not guarded. Oracle <result>; ops+layering 341 passed, export 191 passed. Follows the adversary M1 follow-up. | docs/reviews/game_lines_guard_2026-12-01.md | Reversed if a game_lines error proves transient in practice (then refusing it for a slot is cheaper than an empty panel), or if the alert repeats within a day for one status. |

Contract wording (owned by the export builder, `docs/contracts/game_lines_export_v1.md:145-146`; not edited here):
replace "A `game_lines`-only failure (`error:<Type>`) is not yet guarded; the follow-up is in the build note." with
"Since 2026-12-0x the app-export job refuses a stage whose `game_lines` is `locked` over a same-day export whose
`game_lines` was `ok` (retried). Any other failure (`error:<Type>`, `no_table`, ...) is published, so prop lines stay
fresh, with an empty table, and alerted once per export date per status in `data/ops/ALERTS.md`
(docs/reviews/game_lines_guard_2026-12-01.md)."
