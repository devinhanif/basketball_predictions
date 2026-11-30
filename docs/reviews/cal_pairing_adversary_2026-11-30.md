# Adversary review: calibrated export fields paired through the newest covering run (queue 4a), 2026-11-30

Branch reviewed: `agent/steward-cal-pairing` tip `a88b4142` (one commit on `40ba08a6`). This review: branch
`agent/adversary-cal-pairing` (from `a88b4142`), worktree `~/Downloads/nba-wt-adv-cal-pairing`, no `data/` symlink
(all data read from APFS clones in the session scratchpad, `read_only=True` on every DuckDB connection). Builder's report:
`docs/reviews/cal_pairing_2026-11-30.md`. Live-path change (`nba/export` runs nightly via `nba/ops/app_export.py` and feeds
the app). Replay oracle not run (needs a holdout-log row; main session).

**Verdict: WOUNDED** (real, no leak found, but conditional). Every known-at check passes on an independent rebuild. The
builder's headline numbers reproduce. The condition is inherited and not stated in the report: "the forecast whose P(over)
is calibrated is unchanged at the cutoff" follows from write-on-change plus a model stamp, not from a per-key record.
This change carries that assumption from the displayed prices into the calibrated probabilities. Separately, the count
on the builder's open question is understated: it covers 180 `book_main_line` / 275 `rung_cal` values, not 23 / 121.

**Top finding:** no paired quote is at or after tip or after its key's covering cutoff (0 of 655,592 paired quotes;
0 planted post-tip quotes paired). The real risk is the inherited non-emission residual (finding M1). It now moves
`line_cal.p_over_cal` and `rung_cal` (the "worth a look" floor and the calibrated label), not only the price shown beside
a forecast.

Model class: not a model. This is data plumbing in front of a **quantile and distribution layer (recalibration at the
line)**: the frozen LINE_CALIBRATION map (T493) and the CAL-rung map (T494), served on the app card.

## Setup (commands, exit codes)

```
cd ~/Downloads/nba-prediction && git worktree add -b agent/adversary-cal-pairing ~/Downloads/nba-wt-adv-cal-pairing a88b4142   # exit 0
lsof nba.duckdb data/markets/market_asof.duckdb data/kalshi/kalshi.duckdb data/parlay/paper_trades.duckdb   # no holder (exit 1 = none)
cp -c nba.duckdb data/markets/market_asof.duckdb data/kalshi/kalshi.duckdb data/parlay/paper_trades.duckdb -> $SCRATCH/db/   # 21:08Z, exit 0
git archive 40ba08a6 nba | tar -x -C $SCRATCH/base ; git archive a88b4142 nba | tar -x -C $SCRATCH/branch
```

Clone mtimes: `nba.duckdb` 14:50 CST (20:50Z), `market_asof.duckdb` 15:02 CST. That is 30 minutes newer than the builder's
copies: my clone includes the 20:50:08Z pretip run (`1f5324887280`, AVG heartbeat ok, games_seen 7, rows_written 0).

`$SCRATCH/calstage.py` runs only the cal stage of `build_export` (`reader.forward_predictions` -> `prod_grids` ->
`fetch_quotes` -> pairing -> `rung_cal_fields.attach` -> `line_cal_fields.attach`), window 2026-11-30 lookback 7, season 2026,
the main checkout's schedule cache. It uses each tree's own call site: on base, the second pairing with
`lines_through = made_at`. It pickles every prop row and quote. Both runs exited 0:

| tree | rows | `n_rung_cal` | `n_book_main_line` | `n_line_cal` |
|---|---|---|---|---|
| base `40ba08a6` | 43,590 | 5,584 | 5,613 | 6,478 |
| branch `a88b4142` | 43,590 | 10,895 | 10,955 | 13,819 |

These equal the builder's manifest counts exactly.

## Per-check table

All counts below are descriptive counts of two code paths on the same input, with no outcome involved. Where an outcome
is involved, the line carries n and a game-clustered CI.

| # | check | command | n | result | pass |
|---|---|---|---|---|---|
| 1 | Shuffled labels | n/a: no outcome-scored claim (coverage change only) | n/a | n/a | n/a |
| 2a | Planted future | `calstage.py ... plant`: for every latest production row, a DK main pair at line 99.5 stamped cutoff + 1 us, 98.5 at tip + 1 s, 97.5 exactly at tip (bypassing `fetch_quotes`) | 6,592 latest production props x 3 planted pairs (6 quotes each) | 98.5 / 97.5 paired: **0**. 99.5 (2,672 quotes) paired only to keys whose own cutoff is later: `book_main_line` on 501 `_late` rows and 97 non-latest AVG rows of AVG-only runs. On a production row: **0**. `n_line_cal` unchanged at 13,819 | PASS |
| 2b | Lag +1 day | `calstage.py ... lag` (every `received_at` + 1 day) | 655,592 quotes | 0 paired, 0 cal values | PASS |
| 2c | Boundaries in real data | `compare.py`, tie probe | 655,592 paired quotes | `snapshot_ts == paired_through`: 0. `paired_through >= tip`: 0. Rows with `lines_through >= tipoff`: 0. Non-latest non-AVG rows extended: 0. AVG rows with `lines_through != made_at`: 0. Keys with >1 `paired_through`: 0 of 5,090 | PASS |
| 2d | Known-at vs production's confirmed window | `compare.py` audit: `rung_cal` / `line_cal` `price_at` > the latest production row's `min(lines_through, tip)` | 43,590 rows | 413 `rung_cal` on base **and** 413 on branch (identical): 394 `_late`, 4 `_t15`, 15 AVG in runs newer than production's cutoff. Pre-existing, not introduced (m3). `line_cal`: 0. `price_at` at/after tip: 0 | PASS for this diff |
| 3 | Missingness | `miss.py`: `line_cal` non-null rate on latest production rows by box group | 3,808 played / 260 min<5 / 776 DNP / 1,748 no box | played 0.141 -> 0.461; min<5 0 -> 0; DNP 0.003 -> 0.005 (2 -> 4); starter 0.243 -> 0.691; bench 0.026 -> 0.152. NULL depends only on whether a pre-cutoff quote exists (pre-tip by construction, 2a-2c) and on OUT at the cover (official report, pre-tip) | PASS |
| 3b | Outcome sanity at the paired line | `boot.py`, P(actual > `line_cal.main_line`), played rows | base 538 legs / 24 games; branch 1,755 / 38 | base 0.511 [0.458, 0.559]; branch 0.493 [0.472, 0.515] (game-clustered, B 2,000, seed 20261130). The newer lines are not "sharper" against the outcome | PASS (no asymmetry) |
| 4 | Knockout | `compare.py` "changed/gained by model x latest x primary" | 43,590 | Every change and gain is on a latest row, on a non-latest AVG row sharing a production key (question 3), or on a non-latest row carrying the per-prop `line_cal` copy (by contract). No other path | PASS |
| 5 | Replication | independent rebuild on a clone 30 min newer | 43,590 | Gains identical to the builder's (bml 5,342, rung 5,311, line 7,341); 0 lost. Day by day `line_cal` on latest production rows (base -> branch): 11-23 111->473, 11-24 0->135, 11-25 131->415, 11-27 179->536, 11-28 119->200, 11-29 0->0 (capture gap, both), 11-30 225->302. Direction holds every day | PASS |
| 6 | Integer support | n/a: nothing scored | n/a | n/a | n/a |

### Claim (5): "0 values lost, every change has a newer price_at, p_over_cal identical where the main line didn't change"

`compare.py` joins base and branch on (run, model, version, game, player, stat, made_at); the 43,590 keys are identical.

- Lost: `book_main_line` 0, `rung_cal` 0, `line_cal` 0.
- Gained: `book_main_line` 5,342, `rung_cal` 5,311, `line_cal` 7,341.
- Changed: `book_main_line` 543, `rung_cal` 2,341, `line_cal` 4,734.
- Newer `price_at`: `rung_cal` 2,341 of 2,341; `line_cal` 4,734 of 4,734.
- Same main line: `rung_cal` 1,798 (all with identical `lines`); `line_cal` 3,561 (all with identical `p_over_cal`, only
  `price_at` differs).
- New main line: `rung_cal` 543, `line_cal` 1,173.

**Confirmed.** The builder's 539 / 1,802 and 1,164 / 3,570 splits differ by 4 and 9 with the same totals. The 20:50Z run in
my clone explains this (Durant pts: builder 19:31:28Z, mine 20:32:09Z, same 20.5, same `p_over_cal` 0.4916).

### Claim (4): calibration inputs are still the production row's own

By reading, `rung_cal_fields.attach` and `line_cal_fields._one` take `row = _production_rows(props)[pk]`, the newest
`props_context_residual` non-comparison row. `counts`, `n` and `starter_rate` come from that row, and `grid` comes from
`prod_grids` (`model` column in `forward_prop_grid199` is only `props_context_residual`, 49,221 rows). AVG grids are never
read. By data (`cover.py`): 5,060 extended latest production rows have no grid199 row written between `made_at` and the
cover (4,722 own grid, 338 none), so no newer grid exists to pick. 13,825 of 13,859 cal values use the latest production row's
own-run grid. The other 34 use an older, survival-identical grid; all 34 were already in base. **PASS.**

### (2) Frozen consumers: import closure and file reads

Clean interpreter per module, `sys.path` = this worktree, `nba.export*` in `sys.modules` after import (each exit 0, unpiped):
`research.eval.line_cal_live_eval`, `line_cal_live_gate`, `best_price_forward_eval`, `best_price_forward_gate`,
`line_calibration_eval`, `teammate_sits_eval`, `nba.eval.avg_shadow_live`, `nba.eval.combo_shadow_live`,
`nba.forward.scorecard`, `nba.daily.__main__`, `nba.daily.replay_season`: **none** loads `nba.export`.

File readers:
- `git grep` for `data/export`, `export.duckdb`, `export/latest`, `book_main_line` outside `nba/export` found only:
  - `nba/markets/checkpoint_snapshot.py` and `nba/jarvis/ingame_checkpoints.py`. They read `combo_<day>.json` game blocks for
    script probabilities; no cal field reaches the snapshot.
  - `nba/parlay/combo_night.py`. This is the GAME_SCRIPTS_FORWARD CLI on a copy, and that rule is a draft.
  - `nba/ops/app_export.py` (the runner).
- No `nba/jarvis`, `nba/ops`, `nba/daily`, `nba/forward` or `nba/eval` module reads `line_cal`, `rung_cal` or
  `book_main_line` (two docstring hits).
- The LINE_CAL_LIVE frozen text names export `line_cal` as "display only ... **Not** in the scorecard".

**PASS.** The claim holds and is wider than the builder's test, which checks 4 modules (m1).

### (7) Replay closure

`nba.daily.__main__`, `nba.daily.replay_season` and `nba.daily.pipeline` load no `nba.export` module (above). The diff
touches only `nba/export/{build,line_cal_fields,rung_cal_fields}.py`, docs and tests. **Confirmed by import closure**: the
oracle cannot move. It was still not run here (holdout-log row first; main session).

### (1) Comparators against the contracts

- `book_main_line` / `rung_cal`: `main_line(qs, paired_cutoff(qs, made_at), tip)`, so `ts < cutoff and ts < tip`. This is
  strict, which matches the amended `rung_cal_export_v1.md` ("strictly before ... always strictly before tip").
- `line_cal`: cutoff + 1 us, so `ts <= cutoff`, and `< tip`. This matches `line_cal_export_v1.md` ("at or before, `<=`").
- The cutoff equals the pairing's own `through` (one value per key, verified). So the B2 overwrite can no longer happen,
  except at an exact tie (m2).

### (6) Game-scripts `max_abs_diff` 4.97e-05 -> 0.1496

`zcheck.py` measures |z| = |main line - median| / spread for `line_cal` main lines on latest production rows:

| tree | 11-30 slate, \|z\| > 1 | 11-30 slate, \|z\| <= 1 | rest of the week, \|z\| > 1 | rest of the week, \|z\| <= 1 |
|---|---|---|---|---|
| base | 0 | 225 | 1 | 539 |
| branch | 3 | 299 | 4 | 1,755 |

The three exempted entries are one player: 1628436 in 0022600317, ast / pts / reb. The model median is 1.18 / 4.44 / 4.29.
DraftKings first posted that player at 20:01:47Z, after his 19:20:09Z forecast, at 2.5 / 9.5 / 7.5, so z = 1.04 / 1.32 / 1.10.

At pts 9.5, `line_cal` gives `p_over_raw` 0.126 and `p_over_cal` 0.408. The combo grid holds the band-edge offset. That is
the documented `_explain` path: `k` outside `cal_k` is computed in `validate_payload`, not asserted.

The exemption is not hiding a pairing bug. It is hiding a real 0.15 disagreement between two app surfaces. At |z| > 1 the
`line_cal` side is the less trustworthy one: `combo_build.calibrate_surv_banded`'s own docstring says the map fattens
tails off its fit band.

The injury report gives no news for that game between the 19:20 and 20:50 runs (the 202699 OUT entry at 19:15Z preceded the
19:20 run). So this is a model-versus-market disagreement, not stale inputs (m4).

## Findings (ranked)

**No blockers.**

**M1 (major, inherited residual now reaching calibrated values; disclosure).**
- Where: `nba/export/reader.py` `forward_predictions` (unchanged, `lines_through = max(made_at, cov)`), now feeding
  `rung_cal_fields.paired_cutoff` and `line_cal_fields._one`.
- The prior review (`export_pairing_2026-11-10.md` M1) found that "a stamped run covering the game" does not imply "this
  key was re-evaluated". Only OUT got a proxy guard. The other non-emission paths have no proxy: the `min_proj_minutes` /
  `min_p_play` / roster-size thresholds, and roster changes.
- I confirmed there is still no per-key emission record. `forward_predictions`, `forward_prop_grid199`,
  `forward_avg_shadow` and `forward_pplay_shadow` are all write-on-change. The 11-30 runs wrote 868 / 149 / 52 / 120 / 0
  production rows. So none of the 7,341 gained `line_cal` values can be verified per key as "forecast unchanged at the cutoff".
- Before 4a, this residual put a fresh price beside a possibly stale forecast. Now it computes the calibrated P(over) shown as
  "calibrated (T493)" and used by the worth-a-look floor from that pair.
- The builder's report states the unchanged forecast as fact ("Known-at" section, last sentence; also the amended contract
  line "The forecast whose P(over) is used is therefore unchanged at the cutoff").
- Fix (now, docs only):
  - In `docs/reviews/cal_pairing_2026-11-30.md` "Known-at", replace "the forecast ... is unchanged at the cutoff" with
    "unchanged at the cutoff by write-on-change, given the model was stamped by that run and the player was not OUT; a key
    the covering run did not emit (threshold or roster paths, export_pairing_2026-11-10 M1) is not detected".
  - Make the same qualification in `docs/contracts/line_cal_export_v1.md` (amended bullet, sentence "The forecast whose
    P(over) is used is therefore unchanged at the cutoff") and in `docs/DESIGN_EXPORT_LINE_PAIRING.md` (B2-superseded bullet).
- Proper fix (separate task, live path, Devin's go): the per-run coverage record recommended in the 11-10 review. Its key is
  `(run_id, game_id, model, target, player_id)`, written by `nba.daily` for every key a run evaluated, and the extension
  would apply only to emitted keys.

**m1 (minor): the frozen-import test is narrower than the claim.**
- Where: `tests/export/test_cal_pairing.py` `FROZEN_HARNESSES` covers 4 modules.
- Fix: add `research.eval.line_calibration_eval`, `research.eval.teammate_sits_eval`, `nba.eval.avg_shadow_live`,
  `nba.eval.combo_shadow_live`, `nba.forward.scorecard`, `nba.daily.__main__` and `nba.daily.replay_season`. The last two
  turn the "outside the replay closure" claim into a test. All 11 pass today (above).

**m2 (minor): a quote at exactly `paired_through` is kept by the pairing but rejected by `rung_cal`'s strict `<`.**
- Where: `nba/export/rung_cal_fields.py` `main_line`, `ts < made_at`.
- The pairing kept that quote as the newest for its (book, market, line, side) and dropped the older one. So that line can
  lose a side and `rung_cal` can fall back to another line, while `line_cal` (`<=`) keeps it. The new test
  `test_a_line_after_the_cutoff_or_after_tip_never_pairs` encodes this (`book_main_line == 18.5` with a 19.5 pair at the
  cutoff).
- Real data: 0 of 655,592 (microsecond clocks from different processes). Pre-existing at `made_at` before this change.
- Fix: a sentence in `docs/contracts/rung_cal_export_v1.md` stating the tie behaviour. No code change recommended.

**m3 (minor, pre-existing, not introduced): `rung_cal` / `book_main_line` on rows outside the production run pair
production's grid with a line after production's confirmed window.**
- 413 rows on base and branch alike: `props_context_residual_late`, `_t15`, and AVG rows of AVG-only runs.
- Example: `late_20261124T235001` row, price 23:16:38Z, production made 14:00:28Z and not extended.
- The app shows primary rows only (`app/api/.../export_store.py` 312-313, 383), so this is not displayed. Record as a loose
  end; do not fix here.

**m4 (minor, display): `line_cal` is served at |z| > 1, where the map extrapolates.**
- 7 of 2,061 on the branch week (base 1). These are the source of the game-scripts exemption.
- Fix (separate, app/contract decision): add a null reason `outside_fit_band` (|z| > `combo_build.Z_BAND`) to `line_cal`, or
  have the card label it. Not part of 4a.

**m5 (minor, report accuracy; answers open question 3).**
- The non-primary, non-latest AVG rows on a shared production key carry 180 `book_main_line` values (23 changed + 157
  gained) and 275 `rung_cal` values (121 changed + 154 gained), all priced after the AVG row's own `made_at`. The report says
  23 / 121.
- Fix: correct the counts in `docs/reviews/cal_pairing_2026-11-30.md` "Stated choices" item 2.

### Decision on open question 3 (NULL those AVG rows?): **keep them, do not NULL**

Evidence:
- (a) None of the 275 `rung_cal` values is after the latest production row's cutoff, or at or after tip (audit 2d: the only
  such values are the pre-existing 413 on other-run rows).
- (b) Their calibrated numbers are functions of the latest production row (grid, survival, starter rate), not of the AVG
  forecast. So they are the prop's value at that cutoff, exactly like the per-prop `line_cal` copy the contract already puts
  on every row.
- (c) The same rows already show the extended quotes in `prop_lines` since 5fc1a360 (the same key). Nulling only the cal
  fields would make one row disagree with itself.
- (d) The app never surfaces non-primary rows (`export_store.py` 312-313, 383); `combo_stage` reads production rows only.
  Nulling would bring back a second cutoff rule (the B2 machinery) for rows nobody reads.

If Devin wants strict per-row semantics for superseded AVG rows, the right place is the pairing key: give AVG rows their own
key unless primary. That changes `prop_lines` too, so it is its own task.

## Playbook check (quantile and distribution layer: recalibration at the line)

1. **Information or capacity?** Information timing only: the same frozen maps get a newer pre-tip line. No new model
   capacity.
2. **Enough data for this class?** Not applicable. No fit; the maps are frozen (LINE_CALIBRATION a5441242, CAL-rung v1).
3. **Test valid?**
   - The relevant tests are known-at tests, and they are valid: planted post-tip quotes are refused, a +1 day lag empties
     the pairing, real-data boundaries hold, and the comparators match the contracts.
   - The one invalid inference is "forecast unchanged" without a per-key record (M1).
   - Integer support: `p_over` is read on the integer survival grid at x.5 lines, as before.
4. **Lineage.**
   - 3db5cf7f / 5fc1a360 (prop_lines covering-run pairing; review export_pairing_2026-11-10).
   - Guards carried forward: `late_` excluded from cover, per-model cover, OUT guard, AVG never lowers a production key,
     tip cap.
   - Guard dropped: B2's second pairing. That is safe because the field cutoff now equals the pairing cutoff (one per key,
     verified).
5. **Scored against?** Nothing in this change is scored. Downstream, LINE_CAL_LIVE scores from the store and the capture,
   not the export (import closure clean).
   - Class check, reliability at the line: the over rate at the paired line on played rows is 0.493 [0.472, 0.515]
     (n 1,755 / 38 games). That is no outcome asymmetry, but it is not a calibration claim.

## Inference notes

- Family: no hypothesis test, so no BH. The only outcome number (3b) is a sanity check, family of 2 (base, branch), and is not
  a claim.
- Power / MDE: with 1,755 legs over 38 games, the CI half-width is about 0.022. That is not enough to see a few-point
  calibration shift from newer lines; it is enough only to rule out a gross outcome asymmetry.
- Bootstrap: `nba/truth/bootstrap.py` does not exist; `nba/truth/` holds `metrics.py` and `walkforward.py`. The project rule
  says it is to be the only CI code, so my scratch bootstrap (`boot.py`, game-clustered, seed 20261130, B 2,000) is
  non-canonical. Flag for the steward.
- Rule integrity: no frozen rule is touched. GAME_SCRIPTS_FORWARD is a draft. The 4a change redefines its S legs (and the
  pinned `_read_lines`, `line_cal_fields.py`, `rung_cal_fields.py` hashes), so it must land before its freeze or wait until
  after its look. That is Devin's call.
- Holdout: nothing touched 2025. `Window(..., (2026,))`; the reader asserts allowed seasons.

## Code checks (unpiped, this worktree, tools from the builder worktree's `.venv`)

- `python -m pytest tests/export tests/test_layering.py --no-cov -q -p no:cacheprovider`: 185 passed, exit 0.
- `ruff check nba/ research/ tests/`: exit 0.
- `ruff format --check nba/ research/ tests/`: exit 0.
- `mypy nba/ research/`: exit 0 (799 files).
- The main checkout's `.venv` has no pytest, ruff or mypy.

## Not verified

- The replay oracle (main session; needs a holdout-log row).
- The app suites (`app/api/tests`, `app/web`). The change is value-only, with no schema change. The app reads `SELECT *`.
- The full test suite with the coverage ratchet.
- The game-scripts stage itself was not rebuilt. The exemption analysis is from `line_cal` z-scores plus the
  `combo_night._explain` code, not from a `combo_<day>.json`.
- Whether any covering run skipped a key through the threshold or roster paths (M1). No record exists to check against.

## Merge recommendation

Merge after three things: the M1 wording fixes (report, `line_cal_export_v1.md`, design note), the m5 count fix, and
preferably m1. The code is correct for what it claims. No quote at or after tip, or after the covering cutoff, reaches any
field. Planted and lagged quotes are refused. The calibration inputs are the latest production row's own. No frozen scorer
or the replay closure imports `nba.export`. An independent rebuild reproduces "0 lost, all changes newer, `p_over_cal`
identical on unchanged lines".

Keep the non-latest AVG rows as they are (do not NULL). The remaining risk is the inherited one: a covering run that did not
re-emit a key makes the calibrated P(over) on the card describe a stale forecast at a fresh line. It must be stated, not
assumed away. The coverage record that removes it is a separate live-path task.

The usual gates still apply: replay oracle IDENTICAL (main session) and Devin's live-path go. Devin also decides the
GAME_SCRIPTS_FORWARD ordering (land before freeze or wait for the look).

Verdict: APPROVED

## Drafted rows (not appended)

- DECISIONS (draft): "2026-11-30, 4a cal pairing adversary: WOUNDED / APPROVED with doc fixes. Non-latest AVG rows on a
  shared production key keep their extended `book_main_line` / `rung_cal` (180 / 275 on 11-30), not nulled. Why: no value is
  after the production cutoff or tip, the values are the prop's (production inputs), they match `prop_lines` on the same row,
  and the app never shows them. Reverses if: the app starts surfacing non-primary rows, or a per-row AVG pairing key is
  adopted."
- Ledger: none (no tested hypothesis).
