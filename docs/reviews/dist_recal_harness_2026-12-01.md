# DIST_RECAL harness and the before-freeze checklist (F1-F9), 2026-12-01

Modeler, branch `agent/modeler-dist-recal`, rule `docs/prereg/DIST_RECAL_DRAFT.md` rev 2 (ecae6fc1; block sha256 acb023b7). Clock
(`date`): build started after 14:15:24 CST; checklist runs 14:22:47-14:30:15 CST; this note 14:30-14:45 CST.
**No arm was fitted on real outcomes; no outcome column (`y`, `hit`, `over`) was read; no 2026 row; season 2025 never loaded.** F2's
fits use synthetic labels drawn from each row's own A0' grid. F5 refits production's own model for one 2024 month (training on earlier
box scores, as production does); the scored month's outcomes were dropped from the frame before prediction.

**Verdict: the rule is NOT ready for the freeze commit.** F1, F7 and F8 pass. F2, F3, F4, F5, F6 and F9 fail. None of those fails is a
code bug that can be fixed in the harness alone: each one says that a frozen sentence, as written, cannot hold. Each needs a wording
decision (rev 3) before freeze. Section 3 lists the decisions.

## 1. What was built
- `research/eval/dist_recal_eval.py`.
  - Loaders: the 2023-24 OOF rows, label-free (outcome column never selected), and the frozen 14-sportsbook t60 consensus (exchanges
    dropped, x.5 only). A live loader (`newest_pretip`) for `live_book_odds`.
  - Grids: the continuous grid identified as LINE_CALIBRATION does, the 19-point `q_grid`, the A0' rebuild (19 -> 199 -> production's
    `to_integer_support`), c*, s*, and the cells.
  - Arms: K (location-scale; the a = b = 0 case returns the input bit for bit), K_noz, M (randomised PIT, ECDF map), P (Platt via
    LINE_CALIBRATION's IRLS). Comparators: L (`nba.parlay.line_cal.fit_cells`) and R (the pinned T494 arrays, refused on any sha, row or
    season mismatch; `hit` is never read).
  - Walk-forward machinery: month blocks, strict window, weights by days before the block's first day.
  - Checks:
    - Game bootstrap: B 2,000, seed 0; 99% CI for D1.
    - Line checks: C1 (both stages), C2 (bins of the arm's own chance, with labelled bins), the C3 / D4 floor, D1, D3, G2 / G2b no-loss,
      G3, G4, G6.
    - G1: exactly 50 shuffles; within-(date, stat) residual shuffle.
    - R2 guard sizing under synthetic outcomes.
  - Verdict words, in the fixed order.
  - The checklist F1-F9.
  - `stage1` refuses unless the rule is frozen (sha match) and `--line-cal-live-result` names a commit touching LINE_CAL_LIVE's doc or
    reports.
- `research/eval/frozen/dist_recal_sizing_rev1.py.txt`: the section-7 sizing script, byte-identical to the scratch copy (sha256
  `db503a2406fbf922f4985915b9086888e8913126f5f96edd0ed3007cf8c63ded`). It is stored with a non-.py suffix, so lint never rewrites it;
  F9 runs it as `python -I <file>`.
- `tests/research/eval/test_dist_recal_eval.py`, 21 tests on synthetic data:
  - identity of K and M;
  - the rebuild on a linear grid;
  - survival = integer support;
  - cells;
  - the planted future (window, weights, K and M fits);
  - PIT uniformity;
  - every combination of binding failures maps to its word (stage 1, K and M: 2,048 and 512 combinations; stage 2: 512), plus named
    cases;
  - the shuffle keeps (date, stat) groups and needs exactly 50 draws;
  - the anchor drops exchanges and whole lines;
  - newest pre-tip live quote;
  - the refusal flag (5 cases) and the holdout refusal;
  - C1 / G6 on calibrated and shifted synthetic legs;
  - R2 sizing on synthetic outcomes.
- **Not built:** the stage-1 driver that assembles these pieces over the 2023-24 blocks. It would fit on real outcomes, so it waits for
  the decisions below; `stage1` refuses with a message.

## 2. F1-F9 (section 16 of rev 2)
Command for every row, from the worktree (POLARS / OMP threads capped at 4; heavy.lock taken around F3-F6):
`.venv-1/bin/python -W ignore -m research.eval.dist_recal_eval checklist --data-root /Users/devin/Downloads/nba-prediction --only <F..>`.
DB for F4-F6: `data/backups/nba_20261201.duckdb` (read-only; today's 08:10 backup, so the production writer is never contended).

| # | bar (rev 2) | measured | pass |
|---|---|---|---|
| F1 identity | K (a = b = 0) and M (G = identity) reproduce A0' exactly on all 8 stat-seasons | max abs survival difference 0.0 over 220,808 rows. The CRPS half of the sentence ("A0' at the stored grid reproduces A0's integer CRPS within the R5 bar") needs outcomes and was **not run**; see F3 for A0' vs A0 | yes (survival); CRPS clause not run |
| F2 planted future | 0 moved / all moved, every block probed | every block of both seasons and four stats: the window holds no row on or after the block start, and planted garbage leaves the window inputs identical. 16 fit probes (first and last mapped block per season x stat; synthetic labels): K and M are identical with planted garbage, and M moves under the positive control 16 / 16. **K moves under the positive control in 1 / 16.** Cause: K's frozen objective, integer CRPS, is piecewise constant in its parameters, so L-BFGS's finite-difference gradient is zero and the fit returns the identity whatever the data. K as frozen cannot be fitted | **no** |
| F3 rebuild bar | abs(P_A0'(Y >= k) - P_A0(Y >= k)) <= 0.002 on >= 99% of pairs, separately at the anchor, within +-3 s*, at every R rung | anchor 0.826 (131,463 pairs); +-3 s* band 0.545 (1,967,805); R rungs 0.808 (134,462). Max 0.025-0.030. Within one grid sample (1/199 = 0.00503): anchor 0.9997, band 0.790, rungs 0.988. The bar (0.002) is below the grid's resolution (0.005 per sample), and off the centre the 19-point interpolation (linear, end segments extrapolated) moves P(Y >= k) by several samples | **no** |
| F4 build_features | abs difference <= 1e-9 on every row | 27,583 rows (2024, pts rows; all matched): `min10` differs on 4,289 rows (max 1.73 min), `starter10` on 3,399 (max 0.12). Today's box-score data differ from the 2026-10-10 data the OOF rows were built on (current features: 84,170 rows vs the 84,052 in the OOF build log; the d872dc7 backfill and later clean-ups) | **no** (data version, not code) |
| F5 current production, one month (2024-11) | current code's grid equals the stored grid within the R5 bar on every row | rows within 0.002 on every k: pts 4,151 / 4,624, reb 4,084, ast 4,177, fg3m 4,177; max abs 0.11-0.15; centre `c` moves up to 1.47 pts. Current data also add 26 rows to the month (4,650). Same cause as F4: the stored OOF rows are not today's production on 2024 | **no** |
| F6 live q_grid function | the writing path named; agreement <= 1e-9 | writer: `nba/props/forward.py:_ctx_row` <- `predict_rows(..., QUANTILE_TAUS)` -> `ContextResidualModel.predict` (`np.quantile(z_sorted, tau19)`). History rebuild: the 199-point grid read at tau x 199 - 0.5. Same model, same rows: max abs pts 0.055, reb 0.020, ast 0.016, fg3m 0.014 (p99 0.037 / 0.008 / 0.007 / 0.010). They are different functions (an empirical quantile at tau vs interpolation between the 199 midpoints), so 1e-9 cannot hold. Against the stored OOF grid (data drift included): p99 0.54 pts | **no** |
| F7 R arrays pin | sha256 7ce95b51..., 134,462 rows, seasons {2023, 2024} | exact match; seasons 2023: 36,145, 2024: 98,317 | yes |
| F8 anchor rebuild | runs; changed-anchor count printed | 2023: books 13, no exchange present; 62,999 legs in both, 0 changed points, 1,400 only rebuilt, 4 only stored. 2024: exchanges dropped (betopenly, novig, prophetx); 68,464 in both, **816 changed points (1.2%)**, 1,851 only rebuilt, 80 only stored | yes |
| F9 sizing script | reproduces the section-7 table within +-0.03; sha recorded | sha256 db503a24... (byte-identical copy); 66 s. 21 of 22 rows within +-0.03, including every binding row. Off: G3 cell x side at 200 games (a stage-2 **label**) 0.41 vs 0.47. Cause: the script's DuckDB join has no ORDER BY, so the same seed assigns draws to different legs on each run. The script hash does not pin its numbers. Monte Carlo sd at p 0.47 with 400 draws is 0.025, so +-0.03 is about 1.2 sd | **no** (one label row) |

## 3. What has to change before freeze (each one is a rule decision, not a harness fix)
1. **K's fit objective (F2).**
   - Integer CRPS cannot be minimised by L-BFGS.
   - Option: fit K on the continuous 199-point pinball loss before integer rounding (smooth almost everywhere; analytic gradient),
     and keep scoring on integer support.
   - Option: a derivative-free optimiser on integer CRPS (Nelder-Mead / Powell, stated tolerance and iteration cap); slow.
   - Recommendation: continuous pinball for the fit, integer for the score. It is the same objective up to rounding, and it is how
     production's quantiles are built.
2. **The common grid (F3, F6).**
   - The 19-point `q_grid` loses the shape off the centre (79% of ±3 s* pairs within one sample), so D4, G2b, C2's top bin and D3
     would be judged on a distorted A0'.
   - Option: use the 199-point grid as the common object. History has it exactly (identified as now); live stores `q199` on 91.6% of
     latest pre-tip forecasts (first pre-freeze read, check 7). The rest are excluded and counted.
   - The rebuild bar then becomes "live `q199` equals production's 199-point output" (a function identity that can hold) instead of a
     19 -> 199 interpolation bar.
   - If the 19-point object is kept, the R5 bar must be restated in grid samples and its ±3 s* failure accepted. I do not recommend
     that.
3. **Data version (F4, F5).**
   - The stored 2023-24 OOF rows predate today's data: min10 drift on 15.5% of 2024 rows, a centre drift of up to 1.47 pts in one
     month.
   - Live serving uses today's data, so cells and grids would be fitted on one version and served on another (BEST_PRACTICES
     2026-10-12, "a data change re-opens every gate").
   - Option: regenerate `model_rows_{2023,2024}` on today's data (the ODDS_HISTORY `model-rows` stage; about 1-2 min per season on
     the log of 10-10, plus heavy.lock) and freeze that data version by hash.
   - Option: freeze the 10-10 data version for stage 1 and accept that stage 2 recomputes cells on today's data (disclosed).
   - Recommendation: regenerate. It is cheap and removes the mismatch.
4. **F6's bar.** Once item 2 is decided, restate F6 as the identity of the live 199-point writer with production's `predict` at
   `CRPS_TAUS` (which can be checked to 1e-9), not the 19-point interpolation.
5. **F9's determinism.**
   - Add `ORDER BY game_id, player_id, stat` to the sizing script's queries, regenerate the table, and freeze that script's hash with
     the new numbers.
   - Or widen the F9 tolerance to 3 Monte Carlo sd (about ±0.075 at p 0.5, ±0.03 near 0.95).
   - The binding rows all reproduce; this does not change any check's bar.
6. **Stage-1 cost (G1 as written).**
   - 2 seasons x 9 blocks x 4 stats x (K + K_noz + 50 shuffles + positive control) is about 3,700 K fits.
   - From the F2 probes, one objective evaluation on 27,000 rows takes about 0.1-0.2 s. Even with a smooth objective and an
     analytic gradient (about 100 iterations), a fit is about 20-40 s, so G1 alone is about 20-40 hours on this Mac.
   - Option: fit the G1 null once per season on the season's own walk-forward with one pooled window (50 fits per season), or on a
     fixed subset of blocks named now.
   - Without one of these, stage 1 cannot run in a night.

## 4. Wall time and memory (measured on the checklist; stage 1 estimated)
| run | wall | peak memory footprint |
|---|---|---|
| F7, F1, F9 | 82 s | 0.86 GB |
| F8, F3 | 18 s | 1.25 GB |
| F4, F5, F6 (features + 4 production refits) | 24 s | 0.65 GB |
| F2 (16 probes x 3 K fits + M, synthetic labels) | 123 s | 1.03 GB |
| stage 1 as frozen (estimate) | about 20-40 h, dominated by G1's 50 shuffle refits per block | about 1.5 GB per process (two seasons of pts at 199 points, a few copies); under the 3 GB cap at 1 worker |

All runs used one process (no fan-out), with threads capped at 4. Nothing was started after 17:00 CST. The heavy lock was taken and
released by every run that loaded the DB or the odds store.

## 5. Checks (unpiped)
- On the new files: `ruff check`, `ruff format --check`, `mypy`, and `pytest tests/research/eval/test_dist_recal_eval.py --no-cov`.
- On the whole repo: `ruff check .` and `ruff format --check .`.
- Exit codes are in the hand-back. Running a single file under the repo's coverage gate (70%) fails on coverage by design, so the
  targeted run uses `--no-cov`.

## 6. Drafted rows (not appended)
- DECISIONS: "2026-12-01 | DIST_RECAL harness built (agent/modeler-dist-recal); before-freeze checklist F1, F7, F8 pass; F2 (K
  unfittable under integer CRPS + L-BFGS), F3 (19-point rebuild below grid resolution, tails), F4/F5 (stored OOF rows on the 10-10 data
  version), F6 (bar unreachable by construction), F9 (sizing script row order) fail. Rule not frozen; rev 3 needs Devin's or the main
  session's choice on: K's fit objective, the 199- vs 19-point common grid, regenerating the OOF rows, F9 determinism, G1's cost.
  Reverses if: a rev 3 with those fixes passes F1-F9."

**Parked 2026-12-01 (Devin):** DIST_RECAL is parked at draft rev 2, not frozen; see the PARKED block at the top of docs/prereg/DIST_RECAL_DRAFT.md.
