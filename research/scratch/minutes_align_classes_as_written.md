# Minutes alignment: team level vs player level (2026-12-02)

(Summary, Part A, Part C and the priors table are filled in after Part B's class definitions were fixed; see below.)

## Part B class definitions (fixed BEFORE any Part B error was computed)

Written 2026-12-02 13:08 CST, before any 2023 minutes error by class existed. Its sha256 is recorded in the
"Freeze evidence" line under Part B. Exploratory only: these classes are not a frozen rule.

Unit: one player x team-game in season 2023 (2023-24) on the as-of roster. Every input below is known 60 minutes
before the real tip (`nba.features.game_tipoff`, `tip_et`; report `as_of <= tip_et - 60 min`); tonight's box score is
read only as the target.

- **As-of roster** (mirrors the live "recent" roster source): players with at least one appearance (minutes > 0) in
  the team's previous 10 games, minus players listed `out` on the latest official report at T-60 (production does not
  forecast them). Players who played tonight but were not on this roster are counted separately as **off-roster**
  (their forecast is zero minutes by construction).
- **K1 usual starters out (team level):** number of usual starters (started at least 7 of the team's previous 10
  games) listed `out` or `doubtful` on the latest official report at T-60: `0`, `1`, `2+`.
- **K2 returning player (player level):** on the as-of roster, not listed out, and absent (no minutes > 0) from each of
  the team's previous 3 or more games. (A player absent for more than 10 team games is off-roster, see above.)
- **K3 back-to-back (team level):** the team played on the previous calendar day (schedule only).
- **K4 new team (player level):** fewer than 5 earlier appearances with tonight's team and at least one earlier
  appearance with another team in the data held (2022-23 onward in `nba.duckdb`).
- **K5 own report status (player level):** latest official status at T-60: `doubtful`, `questionable`, `probable`,
  `available`, or `not listed`. (`out` rows are removed with the roster rule.)
- **K6 role (player level):** `starter` (started at least 7 of the team's previous 10 games); `rotation` (not a
  starter, appeared in at least 5 of the previous 10, mean minutes per appearance at least 15); `fringe` (everyone else
  on the roster).

Forecast: production's minutes hurdle (`nba.props.minutes.build_minutes_features(use_game_context=False)` +
`predict_minutes`, the same call TEAM_BUDGET used as "production minutes"), rebuilt strictly as-of for every roster
row (features over the player's own previous 150 games, so a roster player absent from tonight's box gets the same
features he would have had; no box membership is used). `p` = P(play), `mu` = minutes if he plays,
`e = p x mu` = expected minutes. Not the Platt/R19 P(play) now served live, and no official-roster override; stated
as a limitation.

Quantities (all exploratory, game-clustered bootstrap, 1,000 resamples of games):
1. Play miss: Brier of `p` against played (minutes > 0), by class.
2. Minutes error for players who played: `mu - minutes`; bias, MAE, RMSE, and each class's share of the total squared
   error.
3. Game length (HINDSIGHT, a ceiling, not a feature): the same errors after multiplying played minutes by
   `240 / team minutes` (team minutes rounded to 240, 265, 290, ...).
4. Who vs how much: expected-minutes error `e - minutes` over roster rows plus off-roster players; squared error
   before and after scaling each team's `e` to (a) the game's actual team minutes (HINDSIGHT) and (b) 240 (as-of).

Seasons read: `season <= 2023` in SQL (2022 as history, 2023 scored). Season 2024 is not loaded at all; 2025 and 2026
are never loaded.
