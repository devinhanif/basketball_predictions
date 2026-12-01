# Calibrated export fields paired through the newest covering pretip run (build queue 4a, 2026-11-30)

Branch `agent/steward-cal-pairing` (worktree `~/Downloads/nba-wt-cal-pairing`), base `40ba08a6` (contains `82056644`).
Build only: not committed by the builder, not merged, no launchd change, nothing run against the live DBs. Devin's go to
build: 2026-11-30 ("okay, do all of that"); why: DECISIONS 2026-11-30 14:55 (alt lines in the app). Classification:
*follows advice* (the covering-run fix named in `game_scripts_merge_ready_2026-11-17.md` section 3a and the
GAME_SCRIPTS_FORWARD capture audit).

## Change

`book_main_line`, `rung_cal` and `line_cal` now read the same quote rows as `prop_lines` and cut at the cutoff those
rows were paired through (`prop_lines.paired_through`), instead of a second pairing at each row's own `made_at`
(the 5fc1a360 "B2" rule).

- `nba/export/build.py`: `_read_lines` returns one `LinesBundle` (the covering-run pairing); the second old-rule
  pairing is removed; the call site feeds `lines.rows` to `rung_cal_fields.attach` and `line_cal_fields.attach`.
- `nba/export/rung_cal_fields.py`: new `paired_cutoff(quotes, made_at)` = the min `paired_through` of one run's
  quotes (one value per key by construction; falls back to `made_at`); `attach` passes it to `main_line`
  (still strict `<`, still `< tipoff`).
- `nba/export/line_cal_fields.py`: `_one` cuts at `paired_cutoff(...) + 1 us` (still `<=`, still `< tipoff`).
- Docs: `docs/DESIGN_EXPORT_LINE_PAIRING.md` (B2 bullet superseded), `docs/contracts/line_cal_export_v1.md` and
  `docs/contracts/rung_cal_export_v1.md` (cutoff wording).
- Tests: new `tests/export/test_cal_pairing.py` (7 tests); `tests/export/test_line_pairing.py` B2 test rewritten for
  the new rule (`test_cal_rows_are_the_extended_rows`).

Not changed: `nba/export/reader.py` (sha256 `5a7005a9`, unchanged: `newest_cover`, per-model cover, `late_` exclusion,
OUT guard, AVG-never-lowers rule, the tip cap), the calibration inputs (newest production row's persisted grid,
`p_ge_full`, stored `starter_rate`, 19-point `q_grid`), the maps, `nba/parlay/*`.

### Known-at

A quote reaches a cal field only if `pair_quotes` paired it: `received_at <= lines_through` and `< tipoff` and
`< commence_time`, with `lines_through = max(made_at, newest covering run)` only for a latest row whose model was
stamped by a non-`late_` pretip run on the game's ET date strictly before tip, and the player not OUT on the official
report at that run; else `made_at`. The field then applies its own comparator against that same cutoff (`<` for
`book_main_line`/`rung_cal`, `<=` for `line_cal`) and `< tipoff`. So no line after the tip or after the covering run
can pair, and the forecast whose P(over) is calibrated (the newest production row) is unchanged at the cutoff by write-on-change, given the model was stamped by that run and the player was not OUT; a key the covering run did not emit (threshold or roster paths, export_pairing_2026-11-10 M1) is not detected. The per-run coverage record (`(run_id, game_id, model, target, player_id)` in `nba.daily`) is the proper fix; separate task, live path, Devin's go.

Stated choices (made before the rebuild):
1. **AVG primary rows** take the cutoff of their production counterpart's run (`lines_run_id`), i.e. the quotes the
   card already shows under 5fc1a360 ("an AVG primary card shows the production run's quotes, so it shows the extended
   prices too"). An AVG-only run (no production row in that run) keeps `lines_through = made_at` as before.
2. **Non-primary, non-latest AVG rows that share a production run** follow that run's cutoff too (they read the same
   key). On 11-30 these rows carry 180 `book_main_line` values (23 changed + 157 gained) and 275 `rung_cal` values (121 changed + 154 gained; adversary m5 corrected the builder's 23 / 121, which counted changed values only), all display-only on rows the app does not
   show as primary; the calibrated value on them is computed from the latest production row, unchanged at the cutoff.
   Keeping them on the old cutoff would need the second pairing back (the B2 overwrite), so it was not done. Devin decided
   2026-11-30: keep them as is.
3. Comparators kept as they were (`<` vs `<=`), so a row whose cutoff did not move gets exactly its old value.

### `_read_lines` and the GAME_SCRIPTS_FORWARD pin

Yes, this change alters `nba.export.build._read_lines`: `inspect.getsource` sha256 `0adab9b4...` (base) ->
`fead7df2...` (`fead7df231aad5b76a5f5bbf5a640e8d298d9848e87a9de7744dc43c94330d22`). It also changes two files in the
proposed family-S pin list: `nba/export/line_cal_fields.py` `307af69b -> 67d1bf7e`, `nba/export/rung_cal_fields.py`
`0d318c83 -> 704a024f`. GAME_SCRIPTS_FORWARD is not frozen (no `prereg(GAME_SCRIPTS_FORWARD)` commit; DECISIONS
2026-11-10 16:29 "freeze waits"), so no frozen rule is changed. But this IS the section 3a change that "redefines the S
legs" (11-30 game scripts: main lines 225 -> 302, priced picks 147 -> 141): per that review it must land before the
freeze or wait until after the look. Devin decided 2026-11-30: 4a lands before GAME_SCRIPTS_FORWARD freezes.

## Frozen consumers checked

| rule (status) | reads export `line_cal` / `rung_cal` / `book_main_line` / `_read_lines`? | verdict |
|---|---|---|
| LINE_CAL_LIVE (FROZEN 2026-10-29) | No. Scorer `research/eval/line_cal_live_eval.py` + gate import `nba.parlay.line_cal`, `nba.parlay.top_source`, `nba.forward.scorecard`; its pins are those files and the map. Export `line_cal` is named as a display consumer only ("Not in the scorecard"). | unchanged: pinned files byte-identical (`line_cal.py` d3f39ba5, `top_source.py` 483e512c, `scorecard.py` c14fd862) |
| BEST_PRICE_FORWARD (FROZEN 2026-11-09) | No. Scorer `research/eval/best_price_forward_eval.py` + gate import `nba.parlay.line_cal`, `nba.parlay.top_source`, `nba.parlay.config`; Pinnacle p_cal from the store and the capture. | unchanged |
| LINE_CALIBRATION (frozen a5441242) | No (map fit offline, `research/eval/line_calibration_eval.py`). | unchanged |
| COMBO_STOCKS_SHADOW (FROZEN 2026-10-14) | No (shadow tables written by the daily job). | unchanged |
| AVG_SHADOW_LIVE / AVG_SHADOW_LIVE_2 (FROZEN) | No (scores `forward_avg_scores`). | unchanged |
| TEAMMATE_SITS (FROZEN) | No (mentions nba/export wiring as later work). | unchanged |
| ALT_RUNG_CAL, TAIL_LEG_CAL, PARLAY_JOINT_CAL, COMBO_LINE_CAL (DRAFT, not frozen) | historical seasons only; not the export | n/a |
| GAME_SCRIPTS_FORWARD (DRAFT, not frozen) | Would pin `_read_lines`, `line_cal_fields.py`, `rung_cal_fields.py` | changes S legs; see above |

Test `test_frozen_scorers_do_not_import_the_export` imports the frozen scorers/gates and the replay entrypoints (11 modules, adversary m1) in a clean
interpreter and asserts no `nba.export` module is loaded.

## Rebuild of the 11-30 export (scratch copies, read-only)

APFS clones (`cp -c`) of `nba.duckdb` (mtime 14:20 CST), `data/markets/market_asof.duckdb` (14:32), `kalshi.duckdb`,
`paper_trades.duckdb`, taken 20:48Z with no writer holding any of them (`lsof` empty); same args both sides
(`--date 2026-11-30 --no-sits`, explicit `--db/--odds-db/--kalshi-db/--paper-db` to the copies), outputs in the session
scratchpad, never in `data/export/latest`. Base code vs branch code; a second branch build after the final edit was
row-identical. Descriptive counts of two code paths on the same input; no outcome, so no CI.

| count | before | after |
|---|---|---|
| manifest `n_rung_cal` (all 43,590 rows, 7-day window) | 5,584 | 10,895 |
| manifest `n_book_main_line` | 5,613 | 10,955 |
| manifest rung `no_book_line` | 37,977 | 32,635 |
| manifest rung `no_lines_in_support` | 29 | 60 |
| manifest `n_line_cal` | 6,478 | 13,819 |
| manifest line `no_book_line` | 37,112 | 29,771 |
| `n_line_cal_distinct` / `n_props_distinct` | 765 / 6,592 | 2,061 / 6,592 |
| slate 11-30, latest production rows (872): with `rung_cal` | 224 | 300 |
| slate 11-30, latest production rows: with `line_cal` / `book_main_line` | 225 / 225 | 302 / 302 |
| slate 11-30 primary rows (812 AVG + 60 fallback): with `rung_cal` | 224 | 300 |
| Jabari Smith Jr. (1631095) pts, production row made 18:20:07Z, latest | `rung_cal` NULL (`no_book_line`) | `rung_cal` main 14.5, price_at 19:31:28Z, 8 lines; `line_cal` p_over_cal 0.4808 |

Jabari's row is paired through 20:20:12Z (the newest covering run), tip 00:30Z. Kevin Durant (201142) pts, re-made
19:20:09Z: before main 20.5 at 18:30:57Z, after main 20.5 at 19:31:28Z, same p_over_cal 0.4916.
(The brief's 200 of 1,092 came from a different export build; the figures above are this copy's.)

Row-level diff (43,590 rows joined on run, model, version, game, player, stat, made_at): **0 values lost**; gained
`book_main_line` 5,342, `rung_cal` 5,311, `line_cal` 7,341; changed values all have a newer `price_at` (rung 539 new
main line / 1,802 same line; line_cal 1,164 new main line / 3,570 same line, all 3,570 with identical `p_over_cal`).
Every changed `book_main_line`/`rung_cal` row is a latest row except non-primary AVG rows of choice 2 (180 / 275 values including gained ones).
Known-at audit on the after export (24,714 `price_at` values): 0 at or after tip, 0 `rung_cal` at or after its key's
`paired_through`, 0 `line_cal` after the newest production row's `paired_through`, 0 extended on a non-latest
production row; every key has exactly one `paired_through`.

Game-scripts stage on the same builds: validation errors 0 both; main lines checked 225 -> 302; `max_abs_diff`
4.97e-05 -> 0.1496, from 3 entries exempted as `main_line_rung_outside_calibrated_band` (the documented exemption in
`combo_night._explain`: the new main line sits outside the stored grid's calibrated band); priced picks 147 -> 141,
all `no_positive_ev_found`.

## Checks (unpiped, exit codes)

- `ruff check nba/ research/ tests/`: exit 0. `ruff format --check nba/ research/ tests/`: exit 0 (1,438 files).
- `mypy nba/ research/`: exit 0 (799 files).
- `pytest tests/export tests/test_layering.py --no-cov`: 185 passed, exit 0.
- `pytest tests/parlay tests/jarvis tests/ops tests/eval --no-cov`: 1,353 passed, 3 skipped, exit 0 (539 s).
- Full suite with the coverage ratchet not run (two-process CI split; main session or CI).
- New tests fail on the base code (5 of 7; the two that pass there are the post-cutoff refusal and the frozen-import check).

## Replay oracle: not run (stopped at the gate)

`nba.export` is outside the replay closure: importing `nba.daily.replay_season` and `nba.daily.__main__` loads no
`nba.export` module, and nothing under `nba/daily` references it (one docstring). The diff touches only `nba/export`,
docs and tests, so the oracle cannot move. It was still not run because it replays season 2025 and needs a
HOLDOUT_ACCESS_LOG row first, which this role may not write, and because it is a maintainer run. Drafted row and
commands are in the hand-back.

## Not done

- Committed by the main session as a88b4142; adversary WOUNDED, no blocker (`cal_pairing_adversary_2026-11-30.md`); M1, m1, m2, m5 applied. Not merged.
- The parlay panel (`top_source`) still cuts at `prod.made_at`, so the card can now show a DraftKings line the panel
  lacks (contract non-parity (a) amended). Not aligned here.
- GAME_SCRIPTS_FORWARD freeze ordering (above) is Devin's call.
