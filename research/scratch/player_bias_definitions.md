# Player bias: definitions (fixed before any number; EXPLORATORY, season 2023 only; no rule, no claim)

Walls: every SQL statement filters `season <= 2023`; the OOF parquet is scanned with `season <= 2023`
pushed down and then `season == 2023`. No 2024 forecast-vs-outcome, no 2025 anything, no 2026 outcome.
Rows from seasons <= 2022 are used only as as-of history for covariates (minutes, starts, teams, usage).

## Rows and residuals (reuse `slump_measurement.py` loaders unchanged)
- Rows: 2023 played player-games (minutes > 0) with a stored OOF context-residual forecast and a rebuilt
  minutes-hurdle mean `mu` (the slump frame, 27,619 rows expected).
- Standardised residual z = (y - q50) / (q90 - q10) for pts, reb, ast, fg3m; minutes
  z = (minutes - mu) / std_minutes_given_played_prior (rows with missing or zero std dropped for minutes).
- Raw points residual y - q50 for the ten-and-ten table.

## Q1 as-of running bias
- Order: the player's 2023 rows by (game_date, game_id). Running bias rb_g = mean of z over his rows with
  game_date strictly earlier than g's game_date (same-date rows excluded, so nothing at or after g's tip).
  Eligible when that count k >= 10.
- Pooled OLS z_g = a + b * rb_g on eligible rows: slope b, Pearson r, R^2 (= share of residual variance).
  Intervals: player-clustered percentile bootstrap, 1,000 reps, seed 11.
- Split half: players with >= 20 rows; first half = first floor(n/2) rows, second = the rest; Pearson r of
  the two half-means across players; player bootstrap 1,000 reps. Also the shrinkage-implied expected r.

## Q2 stable player effect (method of moments)
- Players with >= 10 rows. m_i = mean z, n_i rows, s2_w = pooled within-player variance (sum of squared
  deviations / sum (n_i - 1)). tau2 = var(m_i) - mean(s2_w / n_i) (unweighted across players).
  Share = tau2 / (tau2 + s2_w). Player bootstrap 1,000 reps. tau in z units and, for pts, in points via the
  median (q90 - q10).

## Q3 what the running bias is made of (eligible rows, rb as the target)
Covariates, each strictly as-of g (from rows dated before g; current-season and earlier history):
- `min_trend`: mean minutes of his last 5 played games minus mean of his last 20 played (any season); quintile bins.
- `role_change`: starts in his last 15 box rows (played) vs the 15 before: became starter (>= 8 now, < 8
  before), lost the job (reverse), stable. 3 levels.
- `team_change`: his team in g differs from the team on any of his last 20 box rows before g. 2 levels.
  (Team in g is the box team; it is known pre-tip from the roster.)
- `experience`: season - first_season in {0, 1, 2+, unknown}.
- `age`: (game_date - birth_date) years, bins <23, 23-25, 26-28, 29-31, 32+, unknown.
- `position`: players_static.position first letter group (G, F, C, unknown). Static, mild as-of caveat.
- `usage`: (fga + 0.44 fta + tov) per minute over his last 20 played games before g; quintile bins.
- `returning`: within his first 5 played games after a gap of >= 3 missed team games (from the slump frame's
  returning flag, propagated 5 played games). 2 levels.
Share of running bias explained = R^2 of OLS rb ~ one-hot(covariate bins), per covariate, then all jointly.
Player-clustered bootstrap 200 reps (seed 13) for the pts R^2 values. n = eligible rows. Production-input
status read from `nba/props/context_residual.py::COMMON_FEATURES` and `stat_feature_names` (stated in the note).

## Q4 direction
- Per player with >= 20 rows: mean raw pts residual, mean z, n, age, experience, mean minutes trend.
  Ten most over-forecast (most negative mean residual) and ten most under-forecast. Names from nba_api's
  bundled static list (local file, no network).
- Correlation across players (>= 20 rows) of mean z with age, experience, and season minutes change
  (2023 mean minutes minus his 2022 mean, players with both); player bootstrap 1,000 reps.

## Not done
No fit of any correction; no CRPS; nothing from 2024+.
