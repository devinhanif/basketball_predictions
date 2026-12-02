# Minutes alignment: team level vs player level (2026-12-02)

## Phone summary
1. Live 2026 (forecasts only): our published players' expected minutes add to 240 **+29.6** per team-game (n 644, 95% CI [+25.8, +34.0]); only 6.7% within 5 minutes.
2. Their expected points match the market's team total on average (+2.3 [+0.9, +3.7], n 506) but scatter widely (10th-90th: -14 to +22; correlation 0.35).
3. Scaling minutes to 240 makes the points disagreement worse (-9.4 [-10.4, -8.2]): the extra minutes belong to low scorers.
4. Overtime: 5.35% of games 2019-24 (n 7,595); expected team minutes 241.5; the 265/290 setups are display scenarios, not a lever.
5. 2023 exploratory: about **94% of the expected-minutes error is WHO plays, not how much the team plays**; knowing game length (hindsight) removes 2.4%.
6. The error sits with fringe players (+3.9 min bias) while starters are under-forecast (-1.7): proportional scaling moves starters the wrong way.
7. Drafts: TEAM_TOTAL_ANCHOR (display), MINUTES_BUDGET (T-30 live, variance-weighted), LINEUP_CLASS (would not run). Nothing frozen, nothing fitted.
8. Best value: anchor the app's display to the market team total; keep betting on the un-anchored model.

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

**Freeze evidence (deviation disclosed).** The brief asked for a commit before Part B; my role forbids commits, so the
definitions were frozen by hash instead: the file as first written held only the section above (plus a two-line header)
and hashed `sha256 d7e2359063dd46e7bb3d1674ebe4e3c50c5e384727ae98b5d1a901135d1b1b23` at `Wed Dec 2 13:07:25 CST 2026`;
Part B ran after that (13:09). An exact copy is `research/scratch/minutes_align_classes_as_written.md` (same sha256).
The section text above is unchanged from that copy; only this paragraph and the rest of the note were added later. The
main session can verify with `shasum -a 256 research/scratch/minutes_align_classes_as_written.md` before committing.

## Part A: how far the two levels disagree today (season 2026, forecasts and prices only)

Source: `research/scratch/minutes_align_part_a.py` -> `research/scratch/minutes_align_part_a.json`. data_version of the
export at read time `2ec0a270ef1f`; `nba.duckdb` as of 12:50 CST 2026-12-02 (read-only, no lock present).

**What is stored.** `forward_predictions` (model `props_context_residual`, the published production row) stores per
player `p_play` (production P(play), Platt-calibrated), `proj_minutes` (= mu, minutes IF he plays: `sim_minutes =
"conditional"` in `nba/props/forward.py`), `mean` (the stat mean if he plays) and `mean_uncond = p_play x mean`. So
expected minutes = `p_play x proj_minutes` and expected points = `p_play x mean`. Team ids come from
`forward_pplay_shadow` (0 rows unmatched). A player is published only if raw P(play) >= 0.5, mu >= 2 and he is within
the team's roster cap; the dropped candidates in the same runs (619 rows: 575 for P(play) < 0.5, 44 for the cap)
would add **5.3** expected minutes per team-game.

**Which forecast.** Per (game, team), the latest run made at least 60 minutes before the stored tip that covers at
least 8 of that team's players (runs are per slate and sometimes partial; 31 partial team-runs of 1-7 players were
skipped). n = 644 team-games, 322 games (2026-10-20 to 2026-12-02). Lead time of the chosen run: median 600 min,
10th percentile 100 min: in practice this is the morning run; intraday runs rarely re-forecast a whole team.

**1. Minutes sum minus 240** (game-clustered 95% CI on the mean):

| view | n | mean [CI] | median | p10 | p90 | within 5 min |
|---|---|---|---|---|---|---|
| expected (p x mu) | 644 | +29.6 [+25.8, +34.0] | +26.4 | -24.9 | +91.3 | 6.7% |
| conditional (sum of mu) | 644 | +70.9 [+66.3, +76.0] | +65.4 | +8.0 | +146.8 | 1.7% |

By number of players forecast (expected view): 13 or more, 510 team-games, mean +43.3; 12, 84, -11.7; 11, 36, -35.4;
10, 11, -44.1; 9 or fewer, 3, -88.0. The sum tracks how many players we publish more than anything else.
Roster source: before 2026-12-01, 606 team-games, 14.7 players, mean +31.2 (within 5: 6.3%); since the "recent"
source went active on 12-01, 38 team-games, 12.5 players, mean +5.6, median +10.8 (within 5: 13.2%). Two nights only and
confounded with the slate; not evidence that the source fixes it, but it is the direction expected when players outside
the last 10 games stop getting forecasts.

**2. Points: our expected sum minus the market's implied team total.** Market = sportsbook capture
(`data/markets/market_asof.duckdb` `live_book_odds`, snapshot `t60`, captured before tip), median across books of the
total (over side) and the home spread; team total = total/2 minus (home spread)/2 for home, plus for away. 253 games
(506 team-games) have both lines and a forecast; 69 games have no t60 capture. Check: the derived team total equals the
books' own `team_totals` line within 0.5 points (median difference 0.0, n 506).

| view | n | mean [CI] | median | p10 | p90 | within 5 pts | corr with market |
|---|---|---|---|---|---|---|---|
| sum of p x mean | 506 | +2.3 [+0.9, +3.7] | +1.3 | -14.2 | +21.9 | 28.7% | 0.35 |
| scaled so expected minutes sum to 240 | 506 | -9.4 [-10.4, -8.2] | -11.7 | -23.7 | +8.3 | 18.6% | 0.14 |
| sum of conditional means (no P(play)) | 506 | +17.0 | +15.1 | -2.2 | +39.4 | 13.2% | n/a |

Reading: on average the points agree; the minutes do not. The surplus minutes are carried by players with low points
per minute (fringe and doubtful-to-play players), so a proportional cut to 240 takes points from the scorers and opens
a 9-point gap. The disagreement that matters for the app is the spread (at least 20% of team-games differ from the
market by more than 10 points, since the 10th and 90th percentiles are -14 and +22) and the low correlation (0.35): our
sums barely know which team the market expects to score more.

Label-free anchor factor (TEAM_TOTAL_ANCHOR's k = market team total / our expected sum, same 506 team-games): sd
0.140 (0.095 after the [0.85, 1.15] clip), 10th-90th 0.84 to 1.14, 20.2% of team-games clipped. The scripts were
rerun at 13:26 after the type-checking edits; every Part A and Part B number is identical to the first run (only this
anchor-factor block is new).

**3. Rebounds, assists, threes.** No market team number exists: the historical odds file has only quarter and half
team totals for points, and the live capture's `team_totals` / `alternate_team_totals` are points only. None compared.

**4. Three setups by game length** (seasons 2019-2024, box-score team minutes, counts only; 2019 and 2020 are short
seasons):

| setup | games | share |
|---|---|---|
| 240 (regulation) | 7,189 | 94.65% |
| 265 (one overtime) | 363 | 4.78% |
| 290 (two overtimes) | 41 | 0.54% |
| 315 (three overtimes) | 2 | 0.03% |

n = 7,595 games; expected team minutes **241.48**; every team-game sits within 3 minutes of the 240 + 25k grid.
Pre-tip overtime chance from stored facts, without fitting: a lookup on the consensus t60 |spread| from
`data/odds/odds_history.duckdb` (2022-2024, `season <= 2024` in SQL, n 3,953 games): |spread| 0-3: 5.7% (1,001 games);
3.5-6: 6.1% (1,163); 6.5-10: 5.8% (1,105); over 10: 2.9% (684). So the budget is 240 + 27.8 x P(OT) = 241.6 for most
games and 240.8 for big mismatches: the overtime term is worth at most 1.6 team minutes. Our game model's margin
distribution could give the same number (P(|margin| at regulation = 0)), but it is not stored as a distribution in the
forward tables; not attempted.

## Part B: where the minutes error sits (season 2023 only, EXPLORATORY; no claim, nothing tuned)

Source: `research/scratch/minutes_align_part_b.py` -> `research/scratch/minutes_align_part_b.json`. Rebuilt as-of
today from `nba.duckdb` (read-only, `season <= 2023` in every SQL), not stored rows (the stored `prop_predictions` for
2023 date from 2026-10-06, before the 10-11 clean-up, so they are stale). Equivalence: on the 32,904 roster rows that are
in tonight's box, the rebuilt p and mu equal the production call exactly (max |diff| 0.0 and 0.0). Real tips for all
1,318 games (0 proxy). 37,114 roster rows (4,776 `out` rows removed), 2,636 team-games, 27,545 played rows; 652
off-roster players played (2.9 minutes per team-game, 1.2% of played minutes).

Overall (played rows): mu minus minutes bias +0.43 [+0.29, +0.58], MAE 6.13 [6.05, 6.20]; P(play) Brier 0.162 [0.158,
0.166], play rate 0.742 against mean p 0.820. The base hurdle's team sum of expected minutes exceeds 240 by +23.9 on
average (live 2026: +29.6, same direction).

**The three most informative numbers (exploratory):**
1. **Who, not how much.** Forcing each team's expected minutes to the game's ACTUAL total (hindsight) leaves 93.5% of
   the expected-minutes squared error (ratio 0.935 [0.928, 0.942], 2,636 team-games, 37,766 rows); forcing to 240
   (as-of) leaves 93.9% [93.2, 94.6]; to 241.5, 93.9%. Half of that squared error (50.4%) is roster players who did not
   play, 45.7% is the minutes of those who did, 3.9% off-roster players.
2. **Game length is worth little.** Dividing played minutes by the game's length factor (HINDSIGHT: 240/265/290) removes
   2.4% [1.8, 3.0] of the conditional-minutes squared error (27,545 played rows; 1,188 in overtime games). This is the
   ceiling of what knowing overtime in advance would buy.
3. **The error sits with the fringe, and the starters go the other way.** Fringe players: bias +3.9 min [+3.6, +4.1],
   29% of played rows and 38.0% [36.7, 39.3] of the squared error; starters: bias -1.7 [-1.9, -1.5], 36.7% of rows,
   26.8% of the error; rotation: -0.2 [-0.4, -0.0], 35.3%. Proportional scaling to a budget cuts starters further.

By class (played rows for bias; all roster rows for Brier; 95% game-clustered intervals):

| class | rows | played | P(play) mean / actual | Brier | mu bias (min) | share of sq. error |
|---|---|---|---|---|---|---|
| K1 0 starters out | 28,529 | 20,810 | 0.82 / 0.73 | 0.165 | +0.97 [+0.82, +1.11] | 72.5% |
| K1 1 out | 7,305 | 5,683 | 0.81 / 0.78 | 0.152 | -0.82 [-1.10, -0.56] | 21.8% |
| K1 2+ out (106 games) | 1,280 | 1,052 | 0.79 / 0.82 | 0.150 | -3.54 [-4.17, -2.88] | 5.7% |
| K2 returning | 4,746 | 1,051 | 0.68 / 0.22 | 0.413 [0.401, 0.425] | +6.10 [+5.63, +6.61] | 5.7% |
| K3 back-to-back | 5,838 | 4,435 | 0.82 / 0.76 | 0.162 | +0.06 [-0.28, +0.41] | 17.3% |
| K4 new team | 1,447 | 793 | 0.71 / 0.55 | 0.247 | +2.88 [+2.24, +3.54] | 3.8% |
| K5 questionable | 1,769 | 950 | 0.88 / 0.54 | 0.347 [0.326, 0.366] | +0.68 [+0.15, +1.13] | 2.8% |
| K5 doubtful | 205 | 3 | 0.86 / 0.02 | 0.746 | n/a (3 rows) | 0.0% |
| K5 probable | 633 | 588 | 0.91 / 0.93 | 0.061 | -0.03 | 1.8% |
| K6 starter | 10,650 | 10,120 | 0.95 / 0.95 | 0.050 | -1.71 [-1.91, -1.50] | 26.8% |
| K6 rotation | 10,560 | 9,397 | 0.88 / 0.89 | 0.103 | -0.21 [-0.41, -0.01] | 35.3% |
| K6 fringe | 15,904 | 8,028 | 0.69 / 0.51 | 0.276 | +3.88 [+3.64, +4.14] | 38.0% |

Caveats. The P(play) misses for K2, K4 and K5 are the BASE hurdle, which ignores the report and recent absences; the
live system uses the report and the recent-role P(play) (R19, T482: log loss -0.085), which very likely closes much of
them. These rows say where the base model is blind, not where production is. The class shares overlap (a returning
fringe player sits in K2 and K6). 2023 only; nothing here is a claim.

## Part C: drafts (text only; nothing fitted, nothing frozen)

Files: `docs/prereg/MINUTES_BUDGET.md`, `docs/prereg/TEAM_TOTAL_ANCHOR.md`, `docs/prereg/LINEUP_CLASS.md`. Lineage that
shapes all three: **TEAM_BUDGET (T446-T449) already tested the T-60 budget and HARMED** (pts +0.10 to +0.12 CRPS); its
one named follow-up is a T-30 version with inactives removed. So MINUTES_BUDGET is written as that follow-up (live T-15
lineups-known rows, variance-weighted reconciliation, one arm) and spends it. The historical seasons cannot host it
(no pre-tip inactive list; box membership is a leak); the repairable gap is the NBA game-summary inactive list for
2022-2024 (about 3,958 requests, free). TEAM_TOTAL_ANCHOR is framed as a display non-inferiority test (margin +0.002)
with a separate gain test at -0.005, betting kept on the un-anchored model; GAME_MARKET_CONTEXT's null on the same
prices as features is why the gain prior is low. LINEUP_CLASS requires a premise check with the live P(play) before it
can be frozen and is the one I would not run.

### C4a. AVG player-list refresh (short note, not a draft)
- What it would test: whether a sequence model whose player list is refreshed to the current season's players beats
  AVG_SHADOW_LIVE_2 on the players AVG has no entry for (the brief says 323 of the 602 players named in the app's data;
  I did not verify that count or how AVG serves those players today: a shared unknown entry or a FULL fallback).
  New shadow id beside AVG_SHADOW_LIVE_2 (the frozen rule's list is fixed by its procedure; never a change to it).
- Data: the live 2026 player-game sequences (possessions and stints now built nightly since 10-24), the same training
  window, a GPU refit (Colab, cost budget in `configs/cost.yaml`, exact notebook link). Scored on the live log, players
  without an AVG entry vs the arm AVG actually serves them, integer CRPS, pts first.
- Prior: information-poor players (new, few games) gain most from any population prior and least from a personal
  embedding learned on few games. P(beats the current serving on those players by >= 0.005 pts CRPS) 0.25; expected
  -0.003 (80%: -0.012 to +0.004). Worth it only because the coverage gap is large and visible in the app.

### C4b. Weighting recent games more in the monthly refit (short note, not a draft)
- What it would test: whether the monthly refit with sample weights decaying by age (one fixed half-life, e.g. 60 days)
  beats the unweighted refit on the next month's live rows.
- Data: the monthly refit inputs already used; one extra fit per month; scored on the live log, paired, pts integer CRPS.
- Prior: low. "Don't pool stale seasons equally; tuning rarely matters": HISTORY_WINDOW_2/3 harmed in 2024, ELO window
  null, 60-trial searches added nothing; the trees already see recency through their features. P(pass at -0.005) 0.07;
  expected -0.0005 (80%: -0.003 to +0.002).

### Ranking by expected value per unit of work
1. **TEAM_TOTAL_ANCHOR** (display): small work (prices exist for 2023-24 and live; the GAME_MARKET_CONTEXT harness
   reproduces A0 exactly), serves Devin's stated goal directly; the most likely outcome is "safe to show".
2. **MINUTES_BUDGET** (T-30 live, variance-weighted): moderate work (live shadow plumbing, recompute the hurdle sd at
   T15), likely null for props but settles TEAM_BUDGET's follow-up and gives the app consistent minutes.
3. **AVG list refresh** (new shadow id): heavier (GPU refit, new stamps), real coverage gain for a third to a half of
   app players, uncertain size.
4. **Recency weighting in the refit**: cheap, but the record says it will not move.
5. **LINEUP_CLASS**: would not run. The classes mostly re-express the report and recent role the live P(play) uses; the
   feature-group record here is ties and losses; and the small classes (K4 1,447 rows, K1 2+ 1,280) are thin for trees.

**I would not run LINEUP_CLASS, and I would park the recency weighting.** I would also not run any T-60 budget variant:
that is TEAM_BUDGET again.

## Priors (for docs/PREDICTIONS_LEDGER.md; stated before any result; not appended)

| Date | Rule / question | Prior stated before the result | Where written |
|---|---|---|---|
| 2026-12-02 13:2x | MINUTES_BUDGET (draft) | P(G2 label-free power gate passes) 0.45; P(PASS pts at -0.005 / frozen) 0.08; P(display non-inferiority +0.002 holds / frozen) 0.55; expected pts delta -0.001 (80%: -0.004 to +0.003) | this note; docs/prereg/MINUTES_BUDGET.md |
| 2026-12-02 13:2x | TEAM_TOTAL_ANCHOR (draft) | P(display non-inferiority holds in 2024) 0.55; P(gain PASS at -0.005) 0.07; expected pts delta -0.0005 (80%: -0.004 to +0.004) | this note; docs/prereg/TEAM_TOTAL_ANCHOR.md |
| 2026-12-02 13:2x | LINEUP_CLASS (draft) | P(premise check with live P(play) leaves enough to freeze) 0.35; P(pts PASS 2024 / frozen) 0.08; expected pts delta -0.001 (80%: -0.003 to +0.001); minutes CRPS -0.05 min (80%: -0.15 to 0.00) | this note; docs/prereg/LINEUP_CLASS.md |
| 2026-12-02 13:2x | AVG list refresh shadow (note) | P(beats current serving on unlisted players by >= 0.005 pts) 0.25; expected -0.003 (80%: -0.012 to +0.004) | this note |
| 2026-12-02 13:2x | Recency-weighted monthly refit (note) | P(pass at -0.005) 0.07; expected -0.0005 (80%: -0.003 to +0.002) | this note |

## Walls: which queries touched tables holding 2025 or 2026 rows
- Season 2025: never loaded. `games`, `player_game_stats`, `player_availability` in `nba.duckdb` hold 2025 rows; every
  Part B query filtered `g.season <= 2023` in SQL; the Part A overtime count filtered `season BETWEEN 2022 AND 2024 AND
  season <= 2024` (and 2019-2021 from `data/history`); `odds_history` (holds 2025) filtered `season <= 2024`. The
  schedule was read with `max_season=2023`. No 2025 forecast or outcome was read.
- Season 2026: forecasts and prices only. `games` read for (game_id, season, game_date, home_team, away_team), never
  the score columns; `forward_predictions`, `forward_pplay_shadow` (forecast tables), `live_book_odds` (prices), and the
  export's `teams` (names) and table schemas. Not opened: `player_game_stats` for 2026, the export's `box_scores`,
  `settled_scores`, `games` (it carries final scores), any `forward_*_scores` table. No 2026 forecast-versus-outcome
  number exists in this note.
- Season 2024: outcomes read only as overtime COUNTS (Part A item 4, with 2019-2023) and the OT rate by pre-game spread
  bucket; no 2024 forecast was compared with any outcome.

## What I could not do
- Commit and push (my role forbids commits; the class definitions were frozen by sha256 instead, see Part B). The main
  session commits the paths below.
- Part A with the R19 P(play) as primary: the published rows carry production `p_play`; the shadow's `p_play_r` exists
  but I did not build the alternative view.
- A pre-tip overtime chance from our game model's margin distribution (not stored as a distribution).
- Measure the label-free gates named in the drafts (sd of the MINUTES_BUDGET factor on live T15 rows; sd of the
  anchor factor k on 2023) and 2024 class sizes (2024 was deliberately not loaded).
- Verify the 323 / 602 AVG coverage figure or how AVG serves unlisted players.
- Part B with the live P(play) (Platt, report, R19): Part B is the base hurdle only.
