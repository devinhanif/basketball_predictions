# Slump measurement: definitions (fixed before any number; EXPLORATORY, no rule, no claim)

Season 2023 (2023-24) only. Not a pre-registration: nothing here is a decision rule, nothing is fitted.
Walls: every SQL statement filters `season <= 2023`; the OOF parquet is scanned with
`season <= 2023` pushed down; 2024 forecast-vs-outcome, 2025 anything, 2026 outcomes are never read.

## Forecasts
- Stat forecasts (pts, reb, ast, fg3m): the stored out-of-fold production context-residual rows,
  `reports/context_residual_realtip/oof_context_residual.parquet` (main checkout, made 2026-10-09,
  real tips, walk-forward: `made_with_data_through < game_date` on every row). Middle = the median
  of the 19-point quantile grid (index 9, q = 0.50). Scale for standardising = q90 - q10 (indices
  17 and 1). Staleness: the OOF row set is compared with today's 2023 played box rows and the
  difference is reported; rows without an OOF forecast are dropped (not imputed).
- Minutes forecast: production's minutes hurdle rebuilt strictly as-of
  (`research/scratch/minutes_align_part_b.py` loaders and state join, unchanged), `mu` = conditional
  mean minutes given he plays. It is a mean, not a median: the "below" rate for minutes is not
  expected to be 50%; the baseline is reported and the comparison is conditional vs baseline.

## Residuals (played rows only, minutes > 0)
- Stat residual r = y - q50. Below: y < q50; above: y > q50; y == q50 is neither (share reported).
- Minutes residual = minutes - mu. Below: minutes < mu.
- Points split (additive, sums to pts - q50): rate_hat = q50_pts / mu;
  minutes part = rate_hat * (minutes - mu); per-minute part = pts - rate_hat * minutes.
  Per-minute "below": pts < rate_hat * minutes.
- Standardised: stats r / (q90 - q10); minutes (minutes - mu) / std_minutes_given_played_prior
  (rows with missing or zero std dropped from the correlation only).

## Streaks
- The sequence is the player's played games in season 2023 with a forecast, in date order.
  A DNP / missed game does NOT break a streak: the question is whether performance when he plays
  repeats, and absence is a different, already-modelled channel (P(play), report tags). Long
  absences are examined separately as the "returning" slice (gap >= 3 team games, as part B).
- Cold streak of k (k = 2, 3, 4) at target game t: the k played games immediately before t were all
  "below" for that series. Hot streak: all "above". Only games strictly before t are used.
- Eligible target rows for k: rows with at least k prior played games in the sequence.
- Baseline for k: the below rate (and above rate) over all eligible rows for that k.
- Effect = P(below at t | cold k) - baseline_k, in percentage points; also the mean residual in
  stat units. Hot mirror: P(above | hot k) - baseline_above_k.

## Secondary
- Lag-1 and lag-2 Pearson correlation of standardised residuals within player (pairs of
  consecutive played games in the sequence), pooled.
- The cold-streak table restricted to rows with n_played_prior >= 20 (from the as-of minutes state,
  150-box window, earlier seasons included).
- Points cold k = 3 by role (starter / rotation / fringe as in part B), by T-60 status
  (questionable or doubtful vs other), and returning vs not.

## Inference
- Intervals: percentile bootstrap, 1000 reps, clustered by PLAYER. Reason: streak membership and
  any persistence live within a player's sequence (the k = 3 event overlaps the k = 2 event and the
  next one); game clustering would treat a player's overlapping streak rows as independent.
- Minimum n per cell: 200 target rows and 30 players; smaller cells are shown as "n too small",
  no rate.
- No multiplicity correction: nothing is a claim. Every number is exploratory.
