# SLUMP_RESID: shift the props forecast by a shrunk as-of running mean of the player's own standardised errors (pre-registration DRAFT)

Status: **DRAFT, not frozen, nothing fitted.** Drafted by the modeler 2026-12-02 on branch `agent/modeler-minutes-align`.
The main session reads it with Devin and commits `prereg(SLUMP_RESID): <sha256>` of everything above
`=== RESULTS BELOW ===` before any fit. Season labels are `games.season` (2023 = 2023-24 select, 2024 = 2024-25 report,
2025 = frozen holdout never loaded, 2026 = live forward log).

**Advice or momentum: Devin's request ("do both"), against the modeler's lean.** Read the lineage first: this is the
same hypothesis as ERROR_FEEDBACK, which was CLOSED on 2026-10-13 (T481) "no Stage 2, no 2025 touch, no variant".
Freezing this is either (a) the one pre-registered follow-up the house rules allow for a closed line, which then closes
the line for good, or (b) a Devin override. Either way it needs a DECISIONS line saying which, before the freeze.
The modeler's recommendation: freeze only as (a), and only if Devin accepts that a pass at 2024 is unlikely (prior below).

## Why this rule exists
`docs/reviews/slump_measurement_2026-12-02.md` and `docs/reviews/player_bias_2026-12-02.md` (EXPLORATORY, season 2023
only, definitions hashed before computing): the production points forecast runs persistently low or high for the same
player within a season. As-of: a player's running mean standardised points residual over at least 10 prior games
predicts tonight's with slope 0.28 [0.23, 0.32], r 0.071 [0.055, 0.084], R^2 0.005 (n 22,445 rows, 486 players,
player-clustered). The stable between-player share of residual variance is 2.0% [1.5%, 2.6%] for points (method of
moments, 492 players). Under-forecast players are mostly young players whose minutes grew (season-to-season minutes
change correlates 0.55 [0.47, 0.62] with the player's mean residual, 387 players).

## Lineage (playbook question 4)
- **ERROR_FEEDBACK (T481, frozen 443d6ef5): the same idea as five GBM columns** (own residuals l3/l5/l10 against a
  report-free base, PIT l5, count). Stage 1 (2021-2024 pooled) primary PASSED (-0.0056 [-0.0070, -0.0042], n 110,193),
  past-only placebo equally good (-0.0057), **slice guard FAILED** (ef_n < 3: +0.0107 > +0.01) -> CLOSED. 2024 alone
  -0.0032 (under the floor). The equal placebo is consistent with a slow per-player bias, not a slump.
- **What differs here, and the honest problem with it.** (i) A post-hoc shift with a fixed, pre-stated shrinkage instead
  of tree columns: no learned weight, so nothing can be overfit; (ii) residuals against the production forecast itself
  (OOF), season-to-date only; (iii) rows with fewer than 10 prior games get no shift. Point (iii) is exactly the slice
  that failed ERROR_FEEDBACK: choosing it after seeing that failure is result-informed design. It is stated here so
  the reader can discount it; the slice guard below is kept, and it is applied to the 10-14 prior-games bucket, the
  thinnest one the arm touches.
- RECENT_ROLE / RECENT_ROLE_FULL (T455-T473), SEQ models (T466-T471, T478): recency and current-form information is
  already in production through min5/min10/min40, starter10/40, m5..m100. This arm only adds the forecast's own errors.
- Player identity: production `context_residual` has NO player id, embedding or target encoding (feature list
  `nba/props/context_residual.py::stat_feature_names`). The AVG sequence model's identity table (653 players) is a
  separate model and is not involved.

## Hypothesis
H1: shifting the production points distribution by a shrunk as-of running mean of the player's own season-to-date
standardised residuals lowers integer-grid CRPS by at least 0.005. H0: no change.

## Arms (one arm, one strength)
- **A0:** production `context_residual` OOF distribution as stored in
  `reports/context_residual_realtip/oof_context_residual.parquet` (walk-forward, `made_with_data_through < game_date`),
  19-point quantile grid mapped to integer support by the production readout (`nba/props/full_support.py`, the same
  function for both arms).
- **A1:** for player i at game g of season s, let H = his rows in season s with an A0 forecast, `minutes > 0`, and
  `game_date < date(g)` (strictly earlier calendar date). k = |H|. For each h in H, z_h = (y_h - q50_h) / (q90_h - q10_h)
  from A0's stored grid of h. rb = mean(z_h). Shift
  `delta_g = w(k) * rb * (q90_g - q10_g)`, `w(k) = k / (k + k0)` if k >= 10 else 0.
  k0 is fixed now per stat from the 2023 method-of-moments share (k0 = (1 - share) / share, rounded):
  **pts 49, reb 40, ast 102, fg3m 38.** Every quantile of A0's grid at g moves by delta_g; then the same integer readout.
  No fitted parameter. No other arm.
- Population: played rows (`minutes > 0`) with an A0 row; rows with k < 10 are kept with delta = 0 (intention to
  treat: the metric is over ALL A0 rows, so the arm cannot win by dropping rows).

## As-of guarantee (the hazard this arm carries)
- Residual of game h is usable at g only if `date(h) < date(g)` (calendar date, ET). Same-day games are excluded
  even if h tipped earlier, because a player has at most one row per date (asserted in the harness) and because the
  live box may not be final at g's T-60.
- The forecast of h is A0's OOF row made with data through < date(h); it never saw h's outcome or anything after.
  Therefore z_h uses only A0(h) and y_h, both known after h ends and before date(g).
- Late stat corrections: the backtest uses today's corrected box (not replayable as-of; the NBA's corrections are
  rare and small; reported as a count of rows whose stored value changed if the raw parquet history allows it,
  otherwise stated as unmeasured). Forward shadow: the stored box value at the stamp time of g's forecast is used and
  logged with its ingest time; a correction after the stamp never moves a stored forecast.
- **Planted-future test (ships with the harness):** setting every outcome with `date >= date(g)` to a random value
  leaves delta_g bitwise unchanged on the fixture and on 2023; adding a planted same-day row changes nothing.
- **Missingness audit:** k is a function of games played with an A0 row; a row lacks an A0 forecast when the player had
  fewer than 5 prior played games, so k is driven by played history, not by outcome. Report CRPS(A1 - A0) by k bucket
  (0-9 [identically 0 by construction], 10-14, 15-29, 30+) and by whether his previous game was a DNP; report the share
  of rows with k >= 10 per season. A dependence of the gain on DNP-adjacent rows beyond the k buckets is a red flag.
- **Knockout / placebos (each stage, pts):** (P1) shuffled-player placebo: rb taken from a random other player with the
  same k bucket on the same date (seed 0, K = 50 draws); A1 - P1 must be <= -0.003 and A1 - A0 <= null mean - 2 null sd.
  (P2) a gain larger than -0.03 (six times the floor, about four times the modeler's upper prior) is treated as a leak
  until the planted-future and missingness audits are re-run by the adversary.

## Metric, floor, CI, multiplicity
- Primary: points integer-grid CRPS, A1 - A0, paired per row. **Pass in a season: point <= -0.005 AND game-clustered
  95% CI upper < 0** (percentile bootstrap, 2,000 draws, seed 0); the date-clustered CI is reported beside it and must
  also have upper < 0.
- Secondary family: reb, ast, fg3m, BH over m = 3 at q 0.05 on the game-clustered p-values; labels "improves" / "worse"
  / "no label"; they carry no pass.
- **Select 2023, report 2024.** The rule passes only if pts passes in 2023 AND 2024. 2023 is not clean (the
  exploratory work that motivated this looked at 2023 residuals and fixed k0 from them); 2024 is the real test.
- Guards (each season, pts): coverage at tau 0.10/0.20/0.80/0.90 not worse than A0 by > 0.01; slices (n >= 300) not
  worse than A0 by > +0.01: k bucket 10-14, starter / bench (last_starter), rookies, returning (first 5 games after >= 3
  missed team games), questionable-tagged at T-60; placebo P1 and null as above.
- No 2025 touch from this rule. A pass is a production PROPOSAL for the forward log only (Devin's decision).

## Forward shadow (2026, not a holdout)
If 2023 and 2024 pass: A1 logged beside production on 2026 forward rows from the freeze date, scored at season end on
the same metric (game-clustered CI). If either fails: no shadow.

## Minimum-data gate (measured 2026-12-02 on the stored OOF parquet, row counts only for 2024)
| season | A0 pts rows | games | players | rows with k >= 10 | games with an eligible row | dates |
|---|---|---|---|---|---|---|
| 2023 | 27,619 | 1,318 | 551 | 22,445 | 1,174 | 189 |
| 2024 | 27,583 | 1,315 | 551 | 22,371 | 1,171 | 195 |

Gate: >= 20,000 A0 rows, >= 1,000 games, >= 15,000 rows with k >= 10, per season. Both pass. Power: ERROR_FEEDBACK's
pooled half-width was 0.0014 on 110,193 rows, so one season's is about 0.0028; a true effect of -0.005 passes about half
the time, a true -0.003 rarely. That is what the floor means; it is stated so a null is read as "smaller than 0.005",
not "zero". Data audit (non-negotiable 8): the stored OOF covers 2023-2024 only; history seasons (2019-2022) have no
production OOF forecast, and building one is a separate harness (the ERROR_FEEDBACK base, about a day); not needed
because the gate passes.

## What would make us drop it
Fails 2023 or 2024 primary; any guard fails; placebo P1 as good as A1 (then it is a population effect, not a player
one); a planted-future change moves any delta. Any of these closes the player-error line entirely (this is its last
pre-registered follow-up).

## Playbook check (docs/MODEL_PLAYBOOK.md)
- Class: quantile/distribution layer (a location shift on a GBM's quantiles), not a new model.
- Information or capacity: information of a weak kind (the player's own realised errors, known before tip); no new
  pre-tip fact about tonight. Playbook record: re-expressions of recency mostly tie.
- Enough data: no fitted parameter; k0 fixed from one season. Yes.
- Test valid: integer support both arms (same readout); real-tip OOF; played rows; power stated (detects about 0.005,
  not 0.003); placebo and null as above; comparator is production with its recency columns, so it carries what
  production has.
- Lineage: ERROR_FEEDBACK (closed on a slice guard); guards carried forward (placebo, null, slices, coverage); the
  report-free base dropped because this arm shifts production's own forecast.
- Scored against: CRPS of the whole distribution; a pass says nothing about P(over) at the line (T477).

## Priors (to PREDICTIONS_LEDGER before any result)
| quantity | prior |
|---|---|
| P(pts passes 2023 and 2024) | 0.15 |
| P(pts passes 2023) | 0.35 |
| pts A1 - A0, 2024 | -0.003, 80% interval [-0.006, +0.000] |
| P(slice guard fails) | 0.15 |

=== RESULTS BELOW ===
