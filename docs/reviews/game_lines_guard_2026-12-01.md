# game_lines swap guard (2026-12-01)

Branch `agent/steward-game-lines-guard`, worktree `~/Downloads/nba-wt-game-lines-guard`, from main 33773645.
Handoff item 7 of 2026-12-01; follows advice (adversary review of the team-markets export, finding M1 follow-up,
`origin/agent/adversary-game-lines-export:docs/reviews/game_lines_export_adversary_2026-12-01.md` lines 50-70, 178-188).
Built and checked only: not merged, nothing installed, no replay oracle run, no network.

## The gap

`nba/ops/app_export.py` `lines_regression` refused a staged export only on `manifest.lines.status`. Since 7d762d93 the
export also carries `game_lines` (capture store) and `team_game_factors` (nba.duckdb). The shared odds connection (M1,
in-branch half, on main) makes a capture-store lock hit `lines` and `game_lines` together, so the old guard already
catches that case. What it did not catch: a `game_lines`-only failure (`error:<Type>` from `fetch_raw` or
`build_rows`, or `no_table`) with prop lines `ok`. Such a stage replaced a same-day export whose `game_lines` was `ok`,
and the app showed "no market price" until a later slot rebuilt. Traces: a WARNING on the build's stderr and the
manifest status; the watchdog reads neither.

## The change

- `nba/ops/app_export.py:268` `GAME_LINES_CHOSEN = ("ok", "disabled")`: statuses that are a choice, not a failure.
- `nba/ops/app_export.py:271` `_block_status(manifest, key) -> (block present, status)`.
- `nba/ops/app_export.py:277-302` `lines_regression`: after the unchanged `lines` check, refuse when the current export
  is today's with `game_lines.status == "ok"` and the stage HAS a `game_lines` block whose status is not in
  `GAME_LINES_CHOSEN`. Message: `staged export has game_lines status 'error:RuntimeError' over a same-day export with
  game_lines 'ok'`. The `lines` message wins when both regress (it is checked first).
- The caller (`app_export.py:541-546`) is unchanged: any refusal that is not "staged manifest unreadable" is rc 2,
  handled exactly like a locked prop-lines stage (retried, then alert, last export kept, no state written).
- Module docstring (`app_export.py:27-29`) and `docs/DAILY_PIPELINE.md` (Guards, app-export section) say the same.

## Case table

| current `latest` | staged | decision | why |
|---|---|---|---|
| today, `game_lines` `ok` | `game_lines` `locked` / `error:<Type>` / `no_table` / `absent` / `not_requested` / block with no status | **refuse (rc 2)** | the targeted regression: a full table would be replaced by an empty one |
| today, `game_lines` `ok` | `game_lines` `ok` | swap | no regression |
| today, `game_lines` `ok` | `game_lines` `disabled` | swap | `--no-team-markets` is a deliberate choice (the job never passes it; a manual build might) |
| today, `game_lines` `ok` | no `game_lines` block | swap | the stage was built by code without the table (a revert of 7d762d93). Refusing would block every rebuild until midnight and starve prop lines; a revert is Devin's decision, not a failure |
| today, no `game_lines` key (built before 7d762d93) | anything | swap | nothing to protect; must not block |
| today, `game_lines` not `ok` (degraded day) | `game_lines` not `ok` | swap | a degraded day still publishes fresher prop lines |
| today, `game_lines` not `ok` | `game_lines` `ok` | swap | a recovery |
| another day, `game_lines` `ok` | `game_lines` failed | swap | the first export of a day is never held back by yesterday's |
| today, `team_game_factors` `ok` | `team_game_factors` `error:<Type>` | swap (not guarded) | see below |
| today, lines `ok` and `game_lines` `ok` | lines `locked`, `game_lines` `locked` | refuse, `lines` message | the existing guard, unchanged |

**team_game_factors: not guarded.** Its source is nba.duckdb, read on the same read-only connection as every other
table. A lock on nba.duckdb already fails the whole build (exit 2, retried), so there is no transient "factors only"
lock. What is left is `error:<Type>`: a code or data error that is deterministic for the day (or a MemoryError).
Guarding it would refuse every later slot and freeze prop lines for the rest of the day for a context panel. The
factors themselves do not change intraday (they move when games complete, overnight), so the morning export already
carries the right numbers whenever its factors stage succeeded; the cost of not guarding is an empty factors panel
after a failing re-export, visible in the manifest. Simplest right thing: no guard, no new code. If Devin wants it
loud, the follow-up is a non-blocking log line, not a refusal.

## Can the refusal starve the app of fresher prop lines?

- Slots: launchd fires at :05 and :35, hours 12-23 (24 slots); a slot rebuilds only when a pretip run (:20, :50) has
  ended since the last successful build and the last tip is ahead, so on a game day almost every slot rebuilds.
- A refusal: rc 2 per attempt, retried after 60 s while the 600 s deadline allows (a build takes 190-500 s, so 1-2
  attempts), then `FAILED rc=2; the previous export stays in place` in `data/ops/app_export_YYYYMMDD.log` (preceded by
  `refusing to swap: staged export has game_lines status '...' over a same-day export with game_lines 'ok'`), a
  `[app-export] build rc=2` line in `data/ops/ALERTS.md`, the END heartbeat `rc: 2, status: failed, reason: build rc=2`
  (watchdog `app-export:rc`), `app-export.fail.json` count +1, and no state-file write (so the next pretip run still
  triggers a rebuild).
- A transient failure costs one slot (about 30 minutes of prop-line freshness). A persistent `game_lines`-only
  failure after two failed builds backs off to one try an hour (a recorded skip; the watchdog alerts after two skips)
  and holds prop lines at the last same-day `ok` export until it clears or the slate's last tip passes. That is the
  only case where the guard reduces availability, and it is the regression the guard targets, now loud instead of
  silent. Measured value of re-exports (DAILY_PIPELINE, 11-09): at best about 165 of 409 keys get newer lines from a
  rebuild, so the freshness lost is partial.
- Not changed: the heartbeat `reason` says only `build rc=2`; the log line names `game_lines`. Naming the cause in the
  heartbeat reason would be a small follow-up if Devin wants it on the watchdog screen.
- Not guarded: `game_lines` `ok` with fewer rows than before (no row-count rule; known-at filtering legitimately
  changes counts).

## Tests (`tests/ops/test_app_export.py:588-698`)

- `test_a_failed_game_lines_stage_is_refused_over_a_same_day_ok` (6 params: `locked`, `error:RuntimeError`,
  `error:MemoryError`, `no_table`, `absent`, block with null status); asserts the message names `game_lines` and the status.
- `test_game_lines_neighbouring_cases_still_swap` (8 params: pre-table export, neither ok x2, another day, ok/ok,
  recovery, `disabled`, stage without the block).
- `test_team_game_factors_failure_does_not_block`, `test_the_lines_message_wins_when_both_regress`.
- `test_a_failed_game_lines_build_is_not_swapped_over_an_ok_export` (end to end through `run`: rc 2, one retry,
  `latest` byte-identical, state file unchanged, no stage left, log line names `game_lines`, ALERTS line, heartbeat
  rc 2 failed).
- `test_a_failed_game_lines_build_swaps_over_a_pre_game_lines_export` (end to end: rc 0, swapped).
- Without the change (`git stash` of `nba/ops/app_export.py`): the 7 refusal tests fail (6 params + end to end),
  the 11 neighbour tests pass. With it: all pass.

## Checks (run directly, exit codes read, `.venv-1` of the main checkout)

- `ruff check nba/ops/app_export.py tests/ops/test_app_export.py`: exit 0. `ruff check .`: exit 1, one I001 in
  `app/fixtures/build_export_best_real.py` (pre-existing, outside the diff).
- `ruff format --check` on the two paths: exit 0. `ruff format --check .`: exit 1, 7 pre-existing files under
  `app/fixtures/` and elsewhere outside the diff.
- `mypy` (configured `files = ["nba", "research"]`): exit 0, 801 source files. Tests are outside mypy's scope.
- `pytest tests/ops tests/test_layering.py --no-cov`: 327 passed, exit 0.
- `pytest tests/export --no-cov`: 191 passed, exit 0.
- `--no-cov` because a subset cannot meet the 70% project floor. Full suite not run (about 3 h serial).

## Replay oracle

`nba/ops/app_export.py` is **not** in the oracle's import closure. A fresh interpreter importing
`nba.daily.replay_season`, `nba.daily.canonical_dump` and `nba.daily.__main__` loads from `nba.ops` only
`nba.ops`, `nba.ops.exitcodes`, `nba.ops.live_capture`, `nba.ops.watchdog`; `nba.ops.app_export` is absent, and no
`nba.export` module loads. Nothing in `nba/daily` imports it (`grep app_export nba/daily` is empty; `ops/nba_daily.sh`
mentions it only in comments). The expected digest is therefore IDENTICAL 89889f6d. CLAUDE.md asks for the oracle on a
live-path branch regardless; not run tonight (game night).

Draft holdout-log row (log BEFORE the run; not appended):

| 2026-12-02 | replay oracle for agent/steward-game-lines-guard at <sha> (nba/ops/app_export.py lines_regression also refuses a failed game_lines stage over a same-day ok one; app_export is outside the replay closure: a fresh import of nba.daily.replay_season, canonical_dump and nba.daily.__main__ does not load nba.ops.app_export) from worktree ~/Downloads/nba-wt-game-lines-guard with data/ moved aside and symlinked to the main checkout data/ (read): nba.daily.replay_season --season 2025 --max-dates 20, --source a fresh copy of the main nba.duckdb, --db data/rehearsal/oracle_glguard.duckdb, --out-dir data/rehearsal/oracle_glguard, then canonical_dump (expected 89889f6d). Authority: the standing live-path rule; merge waits for Devin's go. Logged <time> CST, BEFORE the run | systems replay (row 52 class) | 20 dates of season 2025 | pending; result row follows |

## Morning: verify and merge

1. Read-only check of the branch: `git -C ~/Downloads/nba-prediction fetch origin && git -C ~/Downloads/nba-prediction log --oneline main..origin/agent/steward-game-lines-guard`.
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
5. The next app-export slot after the merge picks the change up (launchd runs from the main checkout); nothing to reload.

## Drafted rows (not appended)

DECISIONS (draft):

| 2026-12-0x | MERGED agent/steward-game-lines-guard <sha>: app-export swap guard also refuses a staged export whose game_lines block failed (locked, no_table, error:<Type>) over a same-day export with game_lines ok (rc 2, retried, alert, last export kept). Does not block: pre-table exports, neither ok, another day, disabled, a stage without the block (revert). team_game_factors not guarded (nba.duckdb source; a deterministic error would freeze prop lines all day for a panel that does not change intraday). Oracle <result>; ops+layering 327 passed, export 191 passed. Follows the adversary M1 follow-up. | docs/reviews/game_lines_guard_2026-12-01.md | Reversed if a persistent game_lines-only failure holds prop lines stale for more than one slot on a game day without a cause worth the trade, or if the guard refuses a swap in any case other than the targeted one. |

Contract wording (owned by the export builder, `docs/contracts/game_lines_export_v1.md:145-146`; not edited here):
replace "A `game_lines`-only failure (`error:<Type>`) is not yet guarded; the follow-up is in the build note." with
"Since 2026-12-0x the swap guard also refuses a stage whose `game_lines` failed over a same-day export whose
`game_lines` was `ok` (docs/reviews/game_lines_guard_2026-12-01.md)."
