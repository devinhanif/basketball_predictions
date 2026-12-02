# Why the forecast stays biased for the same player, season 2023 (EXPLORATORY, no rule, no claim), 2026-12-02

**Summary (phone length)**
- As-of check: a player's running mean error over 10+ prior games predicts tonight's, but weakly: pts r 0.071 [0.055, 0.084], 0.5% of variance (n 22,445).
- The stable player effect is about 2% of points error variance (tau about 0.8 points); minutes (slow hurdle) 33%.
- It is mostly minutes and role moving: rising minutes, new starters, young improvers under-forecast; minutes cut, returning and 32+ over-forecast.
- Those causes are mostly already production inputs (min5/min40, starter10/40, gap_days) and still leave a bias: the model under-reacts to role change.
- Identity: production has none; an as-of player mean would capture at most ~0.5% of variance. ERROR_FEEDBACK (T481) already tested this idea and closed.
- SLUMP_RESID drafted (not frozen); P(pass both seasons) 0.15.

## Ledger search (before any number)
Searched docs/TEST_LEDGER.md for player effect, player embedding, embedding, player bias, random effect, per-player
calibration, target encoding, player identity, mixed model, hierarchical, error feedback. Found:
- **T481 ERROR_FEEDBACK** (frozen 443d6ef5): own recent residuals as GBM columns. Primary passed (-0.0056
  [-0.0070, -0.0042], n 110,193, 2021-24 pooled), past-only placebo equal (-0.0057), slice guard failed (ef_n < 3,
  +0.0107) -> CLOSED, "no variant". 2024 alone -0.0032. This is the directly relevant test; it was missed in today's framing.
- T443 / T445 ENSEMBLE E3, T483: era-embedding probes of the sequence models (embeddings encode era; not a player-bias test).
- T478, T485-T488 SEQ models with player identity entries (the AVG model); no per-player calibration test.
- No random-effects, target-encoding or per-player calibration test.

## Method
Definitions `research/scratch/player_bias_definitions.md`, sha256
`0fc48b7ca12370e8da729dfb477e9448b141855bfdc934d4b4d1bdefd1dffd0e`, hashed 14:26:51 CST before any number. Script
`research/scratch/player_bias.py`, output `research/scratch/player_bias.json` (sha256 `9a6064cb...`). Data: main
`nba.duckdb` read-only, every SQL `season <= 2023`; stored OOF parquet scanned with `season <= 2023`. Rows: the slump
frame, 27,619 played player-games, 551 players, 1,318 games (0 proxy tips). z = (y - q50) / (q90 - q10) of the stored
production forecast; minutes z against the rebuilt minutes hurdle (slow; its numbers describe the hurdle, not the
minutes the props heads use). Intervals: player-clustered bootstrap, 1,000 reps (Q3: 200).

## 1. As-of running bias (k >= 10 prior same-season games, strictly earlier dates; n 22,445 rows, 486 players)
| series | slope | r | R^2 (share of variance) | split-half r (435 players, >= 20 games) |
|---|---|---|---|---|
| pts | 0.28 [0.23, 0.32] | 0.071 [0.055, 0.084] | 0.0050 [0.0030, 0.0071] | 0.20 [0.11, 0.29] |
| reb | 0.21 [0.14, 0.26] | 0.049 [0.033, 0.063] | 0.0024 [0.0011, 0.0039] | 0.15 [0.05, 0.25] |
| ast | 0.14 [0.09, 0.20] | 0.034 [0.019, 0.047] | 0.0011 [0.0004, 0.0022] | 0.11 [0.01, 0.22] |
| fg3m | 0.29 [0.22, 0.35] | 0.073 [0.055, 0.093] | 0.0054 [0.0030, 0.0087] | 0.22 [0.10, 0.33] |
| minutes (hurdle) | 0.69 [0.62, 0.74] | 0.35 [0.32, 0.38] | 0.125 [0.101, 0.146] | 0.38 [0.28, 0.48] |

The post-hoc split is confirmed as-of: the bias is real and predictive, and small for the stats.

## 2. Size of the stable player effect (method of moments, players with >= 10 games, n 492, 27,365 rows)
Share of residual variance: pts 2.0% [1.5, 2.6] (tau 0.059 z, about 0.8 points at the median q90-q10 of 14.1);
reb 2.4% [1.7, 3.3]; ast 1.0% [0.5, 1.5]; fg3m 2.6% [1.8, 3.4]; minutes (hurdle) 33% [26, 39].

## 3. What the running bias is made of (pts; share of running-bias variance explained, n 22,445; as-of covariates)
| covariate | share explained (pts) | direction (mean running bias in z, overall about +0.06) | production input? |
|---|---|---|---|
| minutes trend (last 5 minus last 20) | 4.9% [3.8, 6.2] | lowest quintile +0.017, highest +0.088 | yes (min5, min10, min40, min_gap, min_gap10) |
| usage (last 20, per minute) | 4.1% [2.0, 7.6] | lowest quintile +0.020, others +0.05 to +0.08 | partly (rate_<stat>, m5..m100) |
| role change (last 15 starts vs previous 15) | 2.7% [1.9, 4.1] | became starter +0.109 (n 1,473), lost job +0.013 (n 1,449) | yes (starter10, starter40, last_starter) |
| age | 2.6% [1.2, 6.4] | 32+ +0.019, <23 +0.076 | no |
| returning (first 5 games after >= 3 missed) | 2.2% [1.3, 3.5] | +0.020 vs +0.064 | partly (gap_days, since_flag) |
| experience | 0.8% [0.2, 2.5] | rookie +0.090, second +0.053, third+ +0.056 | partly (n_prior) |
| position | 0.4% [0.0, 2.3] | flat | yes (pos_code) |
| team change (last 20 games) | 0.3% [0.0, 0.9] | +0.039 vs +0.060 | yes (since_team) |
| all jointly | 14.3% [12.8, 20.1] | | |

Other stats, joint share: reb 8.9%, ast 5.7%, fg3m 12.9% (fg3m: position alone 6.5%), minutes 15.6%. The overall mean
z is positive because points are right-skewed (mean above median); read the levels relative to each other.
About 86% of the running bias is not explained by any of these. Most of what is explained runs through inputs the
model already has: it sees the minutes trend and the new starting job and still under-reacts to them.

## 4. Direction (players with >= 20 games; mean points residual = actual minus forecast median; whole-season, descriptive)
Under-forecast players are mostly young players whose minutes grew, plus two high-usage stars (whose skew pushes the
mean above the median); over-forecast are players whose minutes were cut or who were hurt. Across 387 players, mean
z correlates with the 2023-minus-2022 minutes change at 0.55 [0.47, 0.62] (descriptive, uses the whole 2023 season)
and with age at -0.20 [-0.29, -0.12] (435 players).

| over-forecast | n | mean resid | min chg | | under-forecast | n | mean resid | min chg |
|---|---|---|---|---|---|---|---|---|
| Zach LaVine | 25 | -3.09 | -1.2 | | Cam Thomas | 66 | +5.05 | +15.1 |
| Skylar Mays | 38 | -2.76 | -20.1 | | Joel Embiid | 46 | +4.08 | -0.2 |
| Killian Hayes | 42 | -2.32 | -4.3 | | Luka Doncic | 92 | +3.86 | +2.1 |
| AJ Griffin | 20 | -2.10 | -10.9 | | Tyrese Maxey | 77 | +3.84 | +3.8 |
| Cory Joseph | 26 | -2.08 | -8.4 | | Dalano Banton | 54 | +3.48 | +10.4 |
| KJ Martin | 60 | -2.03 | -15.5 | | Jonathan Kuminga | 75 | +3.26 | +7.5 |
| Jamal Cain | 26 | -1.90 | -3.4 | | Jalen Johnson | 56 | +3.24 | +19.3 |
| Brandon Ingram | 70 | -1.83 | -1.3 | | Cam Whitmore (rookie) | 42 | +3.18 | n/a |
| Kris Dunn | 66 | -1.79 | -6.9 | | Keegan Murray | 79 | +3.07 | +4.1 |
| Keita Bates-Diop | 53 | -1.73 | -9.1 | | Alperen Sengun | 63 | +3.03 | +3.5 |

(n counts the player's 2023 rows in the frame, which include postseason games where stored.)

## 5. Would a player identity capture it?
An as-of target-encoded player mean would capture the predictable part (about 0.5% of points variance, slope 0.28),
because it is the same statistic; a fixed embedding learned on earlier seasons would mostly miss it, since the bias
is driven by this season's change in role and minutes, not by a constant player trait. Production context_residual has
no identity at all (no player_id, embedding or encoding in `stat_feature_names`; YP_FEATURES are opt-in and off).

## Walls
Season 2025 never loaded; 2024 only as row counts for the draft's gate (no forecast-vs-outcome); no 2026 outcome.
Nothing fitted.

## Playbook check
Class: diagnostic of a GBM residual model (context_residual). Information or capacity: the bias tracks role and
minutes change the model already sees, so the gap is model reaction speed, not missing information (except age).
Data: one season, 22k rows, enough for these shares. Validity: as-of by date, same rows as the slump note,
player-clustered. Lineage: ERROR_FEEDBACK T481. Scored against: residual variance, not CRPS or the line.
