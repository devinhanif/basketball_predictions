# Season time and familiarity splits, season 2023 (EXPLORATORY definitions, written before any number)

Written 2026-12-02 by the modeler for docs/reviews/odds_identity_season_midgame_2026-12-02.md part 3.
No rule, no fit, no claim. Hashed before the script is run; the hash and time go in the note.

## Walls
- Every SQL statement filters `season <= 2023`; the stored OOF parquet scan pushes `season <= 2023` down, then keeps
  `season = 2023`. Seasons 2024, 2025 and 2026 are never read (no 2024 forecast-vs-outcome, no 2025, no 2026 outcome).
- Regular season only: `game_id` prefix `002` (play-in `005` and playoffs `004` dropped).

## Rows
- Props: played player-games of 2023 (minutes > 0) present in both the stored production OOF
  (`reports/context_residual_realtip/oof_context_residual.parquet`, model `context_residual`, the walk-forward
  production forecast with real tips) and the as-of played frame of `research/scratch/slump_measurement.py::played_frame`
  (which supplies the rebuilt minutes hurdle `mu`, minutes if he plays). Inner join; counts reported.
- Game model: every 2023 regular-season game with a final score. Forecast = the as-of MOV-Elo logit of
  `nba.models.injury_elo.sequential_elo_logits` with `configs/mov_elo_tuned.yaml` params, run on all games
  `season <= 2023` (2022 is warm-up; each date predicted from strictly earlier dates). Disclosed: the five Elo
  parameters were tuned on 2022-24 walk-forward OOF (2023 included), and this is MOV-Elo, not the production
  injury-Elo (whose injury terms move log loss by about 0.008, T128). The split question is about schedule structure,
  which both share.

## Errors (per stat s in pts, reb, ast, fg3m)
- bias = y - mean (OOF `mean` column).
- abs error = |y - q50| (q50 = `q_grid[9]`).
- scaled abs error = |y - q50| / (q90 - q10) with q10 = `q_grid[1]`, q90 = `q_grid[17]` (rows with q90 - q10 <= 0
  dropped from this one metric, count reported).
- cover80 = 1 if q10 <= y <= q90 (integer outcomes; the artifact is common to all cells, so read cells relative to
  each other).
- minutes: bias_min = minutes - mu (played rows, hurdle conditional minutes; describes the hurdle, not the minutes
  the props heads use); abs error |minutes - mu|.
- Game: log loss of the home-win probability; calibration-in-the-large = mean(y_home_win - p).

## Splits
(a) Team game number: 1-based index of the player's team's regular-season game in 2023, ordered by
    (game_date, game_id). Bands 1-10, 11-20, 21-41, 42-60, 61-82. Game model: band of floor(mean of both teams' numbers).
(b) Relation of the two teams: same division; same conference not division; other conference. Divisions 2023-24
    hard-coded by NBA team id (Atlantic BOS BKN NYK PHI TOR; Central CHI CLE DET IND MIL; Southeast ATL CHA MIA ORL WAS;
    Northwest DEN MIN OKC POR UTA; Pacific GSW LAC LAL PHX SAC; Southwest DAL HOU MEM NOP SAS).
(c) Earlier meetings: number of earlier 2023 regular-season games between the same two teams with a strictly earlier
    game_date. Cells 0, 1, 2, 3+.

## Intervals
Game-clustered percentile bootstrap, 1,000 reps, seed 20261202: per cell mean, and per cell the difference
(cell mean minus mean of all other rows). Game model: same, games are the clusters.

## Reading rule (fixed now)
A split "shows something" for a series only if some cell's difference from the other rows has a 95% CI excluding 0
AND its size reaches: pts bias 0.30 points; reb/ast bias 0.15; fg3m bias 0.08; cover80 0.03; scaled abs error 0.02;
minutes bias 0.75 min; game calibration-in-the-large 0.03 or log loss 0.010. A split whose variable is already a
model input (team_game_no and n_season are production props inputs) is expected flat; a non-flat result there means
the model fails to use the input, not missing information. If nothing reaches the bar, no rule is drafted.
Multiplicity: about 13 cells x 6 series x 4 metrics are looked at; any single hit near the bar is read as noise
unless it repeats across stats or has a mechanism. Exploratory only.
