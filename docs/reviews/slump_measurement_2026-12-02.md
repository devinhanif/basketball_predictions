# Slump measurement, season 2023 (EXPLORATORY, no rule, no fit, no claim), 2026-12-02

**Summary (phone length)**
- After 3 straight games under our points median, the next game is under 57.0% of the time vs 50.0% (n 3,833, +7.0 pp [+5.3, +8.6], player-clustered). Same shape for reb, ast; threes +16 pp.
- Most of it is not a slump: those players run ~55% under all season (a persistent per-player bias). The part a streak adds beyond the player's own season rate is +1.8 pp [+1.1, +2.6] (post-hoc, not as-of).
- In points that is -0.71 points of mean residual [-0.89, -0.53] after a 3-game cold run; hot runs mirror it (+7.6 pp over).
- Errors repeat weakly: lag-1 correlation of standardised residuals 0.05-0.07 for the four stats.
- Not concentrated in a role (starter / rotation / fringe all about +5.5 pp); the questionable-tag cell is too small (n 118).
- Verdict: the forecasts mostly absorb slumps; what is left is mostly a slow per-player bias, worth at most one pre-registered residual-correction test (my P(pass) 0.20).

## What was measured
Definitions fixed before any number: `research/scratch/slump_measurement_definitions.md`, sha256
`f1a6f16c4cf1b06ed20f2465e356e56ae48d51bcc43ac4e958d18a60f3cdc59e`, 14:14:52 CST. Script
`research/scratch/slump_measurement.py`, output `research/scratch/slump_measurement.json`
(sha256 `8382eda3...`). Data: `nba.duckdb` (main checkout, read-only, `season <= 2023` in SQL), the
stored OOF context-residual rows `reports/context_residual_realtip/oof_context_residual.parquet`
(made 2026-10-09, walk-forward: `made_with_data_through < game_date` on every row; scanned with
`season <= 2023`). Rows: 27,619 played player-games, 551 players, 1,318 games. Staleness: today's box
has 28,197 played 2023 rows; 508 (1.8%) have no OOF row and are dropped (not imputed); 0 OOF rows lack
a box row. 0 games used a proxy tip. Minutes forecast: production's minutes hurdle rebuilt as-of with
part B's loaders (`minutes_align_part_b.py`), 70 played rows without prior state dropped.

Choices: a DNP does not break a streak (the question is performance when he plays; absence is
modelled separately; long absences are the "returning" slice). Intervals: player-clustered bootstrap
(1000 reps), because streak rows overlap within a player's sequence. Minimum cell: 200 rows and 30
players. Median ties (y == q50) count as neither: pts 0.07%, reb 0.08%, ast 0.26%, fg3m 6.0%.

## 1. Next-game under rate after k straight games under the forecast median
(cond vs baseline over eligible rows; diff in pp, player-clustered 95% CI)

| series | k=2 | k=3 | k=4 |
|---|---|---|---|
| pts | 55.5 vs 50.1, +5.4 [+4.3, +6.5], n 7,082 | 57.0 vs 50.0, +7.0 [+5.3, +8.6], n 3,833 | 58.3 vs 50.0, +8.3 [+6.1, +10.6], n 2,132 |
| reb | 54.9 vs 50.1, +4.8 [+3.7, +5.9], n 7,071 | 57.0 vs 50.0, +7.0 [+5.4, +8.6], n 3,785 | 58.3 vs 49.9, +8.4 [+6.2, +10.8], n 2,101 |
| ast | 55.0 vs 50.1, +4.9 [+3.9, +5.9], n 6,999 | 56.9 vs 50.0, +6.9 [+5.3, +8.4], n 3,741 | 57.6 vs 50.0, +7.6 [+5.3, +9.8], n 2,071 |
| fg3m | 63.0 vs 50.6, +12.4 [+11.0, +13.8], n 7,775 | 66.8 vs 50.4, +16.4 [+14.5, +18.1], n 4,764 | 71.3 vs 50.3, +21.0 [+18.8, +23.2], n 3,099 |
| minutes (hurdle mu) | 73.8 vs 50.4, +23.4 [+21.8, +24.8], n 9,002 | 77.8 vs 50.1, +27.7 [+25.9, +29.3], n 6,468 | 80.6 vs 49.9, +30.6 [+28.8, +32.5], n 4,894 |
| pts per minute | 57.1 vs 50.9, +6.2 [+5.0, +7.4], n 7,189 | 59.1 vs 50.8, +8.2 [+6.3, +10.1], n 3,980 | 61.6 vs 50.9, +10.7 [+8.0, +13.2], n 2,267 |

The medians are calibrated (baselines 49.9-50.9%). Hot mirror (k=3, next game over): pts +7.6
[+6.1, +9.2], reb +3.5 [+1.9, +5.0], ast +5.3 [+3.8, +6.8], fg3m +13.6 [+11.4, +15.9] (baseline over
rate 43.5% because of ties), minutes +25.6 [+23.7, +27.5]. Mean residual after a k=3 cold run, minus
baseline: pts -0.71 [-0.89, -0.53], reb -0.29 [-0.36, -0.21], ast -0.18 [-0.23, -0.13], fg3m -0.15
[-0.18, -0.12], minutes -4.8 [-5.2, -4.5]. Restricted to n_played_prior >= 20: unchanged (pts +7.0
[+5.3, +8.6], n 3,621).

Lag correlation of standardised residuals (pooled, player-clustered): lag 1 pts 0.070 [0.057, 0.082],
reb 0.058 [0.045, 0.071], ast 0.048 [0.036, 0.061], fg3m 0.068 [0.053, 0.085], minutes 0.46
[0.43, 0.50]; lag 2 pts 0.047, reb 0.037, ast 0.028, fg3m 0.051, minutes 0.40 (n about 27,000 pairs,
546 players).

**Post-hoc (not in the definitions; whole-season, so NOT as-of; descriptive only).** k=3 cold rows'
next-game under rate vs the same player's season under rate excluding the target and the 3 streak
games: pts 57.1 vs 55.2, +1.8 [+1.1, +2.6] (n 3,812); reb +2.1 [+1.4, +2.7]; ast +1.9 [+1.2, +2.6];
fg3m +3.4 [+2.7, +4.1]; minutes +6.7 [+6.0, +7.4]. About three quarters of the streak effect is "the
forecast is off for this player all season", one quarter is short-run persistence (or within-season
drift in role, which looks the same).

## 2. Minutes vs per-minute production (points, k=3 cold)
Points residual -0.71 vs baseline splits into a minutes part -0.90 [-1.03, -0.77] and a per-minute
part +0.19 [+0.06, +0.33]. Read this with care: the minutes projection here is the minutes HURDLE's
mean (trailing 150 box rows), which is slow (its own lag-1 error correlation is 0.46) and is not what
the props heads use (they carry min5/min10/last-start columns). Against that slow projection the
minutes part is overstated and the per-minute part is a remainder, so the honest reading is only:
the points streak co-moves with minutes much more than with efficiency. The OOF file does not store
the props model's internal minutes, so a clean split against the minutes the props actually assume
was not possible here. The per-minute "below" series alone also shows +8.2 pp at k=3, so efficiency
streaks exist too (largely the same per-player bias).

## 3. Role and known causes (points, k=3 cold)
starter +5.6 [+2.6, +8.3] (n 1,102); rotation +5.5 [+2.0, +9.1] (n 1,059); fringe +5.9 [+3.9, +8.0]
(n 1,672; fringe baseline 55.9% under). Questionable or doubtful at T-60: n 118, below the minimum.
Returning from >= 3 missed team games: +3.9 [-0.7, +8.7] (n 283); not returning +7.1 [+5.4, +8.8]. No
concentration in a role or after a known cause.

## 4. Verdict
The forecasts mostly absorb slumps: after three straight unders the next game is under about 57% of
the time instead of 50%, and three quarters of that is a slow per-player bias rather than a slump.
What is left is small in reader units: about 7 points of chance at the median (pts, reb, ast; 16 for
threes) and -0.7 points of mean (reb -0.3, ast -0.2, threes -0.15), with lag-1 error correlation near
0.06, which caps a linear residual correction at well under 1% of variance. That is enough to justify
at most one pre-registered test of a running per-player residual correction (I put P(pass at a
-0.005 CRPS floor, 2023 and 2024) at 0.20, because r = 0.07 implies a CRPS gain of the order of the
floor and the house record for recency add-ons is ties).

Main session priors: P(pts effect >= 5 pp with CI excluding 0) 0.30 -> it happened (+7.0
[+5.3, +8.6]) on the naive measure, but not on the slump-specific part (+1.8). P(minutes carries
more than per-minute) 0.60 -> yes on this measure, with the slow-hurdle caveat in section 2.

## 5. Sketch of the test (not a draft file)
SLUMP_RESID (if Devin wants it). Hypothesis: an as-of exponentially weighted mean of a player's own
recent standardised residuals (half-life of a few games, shrunk to 0 by count) shifts the props median
and improves integer-support CRPS. Feature: `ewm_resid_<stat>` built from OOF residuals strictly
before tonight, OOF-of-OOF (the residual must come from a forecast made without tonight and without
that game's own outcome in training), no same-game anything. Arms: production context-residual (A0) vs
A0 + a one-parameter shift `b * ewm_resid` with `b` fit on 2023 only; integer support for both arms.
Select 2023, report 2024 (game-clustered CI, floor -0.005 CRPS, BH over {pts, reb, ast, fg3m}),
forward 2026 in the live log; no 2025 touch unless it passes 2024. Missingness audit: first-k games
of a season and players returning from absence have no residual history; impute 0 and report CRPS by
history length, plus a past-only placebo (residuals of a random strictly earlier game) as the null.
Planted-future test: changing outcomes on or after tonight must not move tonight's feature. Main risk:
the per-player bias is a slow role drift the existing min5/min10 columns already half-carry, so the
honest comparator includes them (it does: they are in A0).

## Ledger search (before any number)
Searched docs/TEST_LEDGER.md for streak, slump, hot hand, momentum, autocorrelation, lagged residual,
form, trend, cold. No test of streaks or of error autocorrelation. Related: T455-T458 and T462-T469,
T473 (RECENT_ROLE / RECENT_ROLE_FULL: last-game and recent minutes improve P(play) and points; T484
calls this "current-form information"); T284-T299 (ROUTER_TIME_WEIGHTED: recency baselines worse than
production; "cold" there means cold-start, not slump); T466-T471 (SEQ sequence models over recent
games). None conditions on the forecast's own past errors.

## Walls
Season 2025 and 2024 never loaded (SQL `season <= 2023`, parquet scan `season <= 2023`); no 2024
forecast-vs-outcome number computed; no 2026 outcome read. Nothing fitted.
