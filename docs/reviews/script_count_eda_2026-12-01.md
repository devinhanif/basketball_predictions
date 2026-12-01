# How many ways does an NBA game play out? Script-count EDA (exploratory, no claim)

Tue 2026-12-01, modeler, branch `agent/modeler-script-count`. Scratch EDA, **no claim, no ledger row, nothing served changes.**
STEP 0 (below the top section) was written at 13:51 CST before anything was computed and is not edited; this top section and the
results were written after the run (13:54-14:03 CST).

## Phone-length

- **Natural number: about 4.** k-means held together only up to k = 4 (prediction strength 0.82, then 0.77, 0.47); the Gaussian
  mixture fits better up to 7-8 shapes, but the extra shapes do not move any player's numbers.
- **More than four does not earn its keep.** No clustering, at any k from 2 to 12, beat the information the current four already
  carry. Best cluster set: 0.86% of player-stat surprise explained, against 1.08% for the current four (combined as margin x total).
  Every k is behind, with a 95% CI below zero (2024, 1,158 games, 23,528 player-games).
- **Why:** what moves a player's line is *the total against what was expected* plus *the margin*. The clusters see pace and total,
  but not what was expected. The current four already use both.
- **Before tip, scripts add nothing to player forecasts.** Script chances beat base rates only a little (current four combined:
  -0.041 nats per game [-0.061, -0.022], n 1,223), and weighting the shifts by those chances explains 0% of player surprise.
- **Even with hindsight the effect is small:** knowing the script after the game explains about 1% of a player's surprise
  (starters: +2.4 pts in a close, high-scoring game, -2.0 in a low-scoring blowout).
- **Recommendation:** keep four. A fifth "overtime / went to the wire" script is the only new shape the data finds (5% of games),
  and it fails the cell-size check (about 63 games a season). If anything changes, change the labels, not the count.
- Example 2024-25 game per shape (k-means k = 4, the rule's pick): **Blowout:** Timberwolves 128-102 Jazz, 2025-03-16, decided by
  minute 15. **Fast and high-scoring:** Warriors 120-117 Mavericks, 2024-11-12 (the shape averages 239 points, pace 102). **Slow and low-scoring:** Pacers
  115-102 76ers, 2025-01-18. **Overtime thriller:** Hawks 119-115 Celtics (OT), 2025-01-18, 17 lead changes.

## The current four in five lines (read before the run)
1. Four overlapping flags on the final score (`nba/parlay/combo.py: script_definitions`, `combo_params_v1.json` {15, 5, 12.0}):
   blowout |margin| >= 15, close |margin| <= 5, shootout total >= ceil(mu_t + 12), grind total <= floor(mu_t - 12). A game can be
   in none, one or two of them, so together they make 9 margin x total cells.
2. Chances (`combo.script_prior`): normal tails of the game model. The margin mean comes from injury-Elo P(home) (sd 13.6), and
   mu_t from as-of team totals (sd 18.8). Blowout and close vary by game. Shootout and grind are a near-constant 0.25-0.27 band
   by construction.
3. Player shifts: a latent mean and scale per (script, stat, role) over the calibrated marginals, fit in-sample on 2023-24
   (`combo_eval` fd81aaf, amended 4fa66a1; T525). The who-sits slider is separate (T526 TEAMMATE_SITS: pts survives the attack,
   but the per-player split is unproven beyond direction).
4. Evidence: T525 found no script calibrated (grind passed only after an amendment). The review override of 2026-11-10 labels all
   four exploratory, and close and shootout shifts under-predict by about 2-3 pts (MODEL_PLAYBOOK combo check).
5. GAME_SCRIPTS_FORWARD rev 2 (text 563a1c67) is drafted and not frozen. It would score the chances (H-P, H-D) and the
   conditional legs (H-S) forward on season 2026.

---

## STEP 0 (written Tue 2026-12-01 13:51 CST from `date`, before any feature, cluster or score was computed)

Exploration under Devin's request of 2026-12-01 ("eda on seeing the max numbers of ways a game plays out using a clustering
with holdout ... i don't think it separates enough at 4"). Classified as **Devin's request** (not advice, not momentum). This is
scratch: no ledger claim, nothing served changes. Everything below is fixed now; nothing is added after results.

### Data and seasons
- Games: regular season only (`game_id` prefix `002`), seasons 2013-2021 from `data/history/nba_history.duckdb` and 2022-2024
  from the morning backup `data/backups/nba_20261201.duckdb` (a read-only copy, so no lock is taken on the live `nba.duckdb`).
  SQL filter `season <= 2024` on every query. **Season 2025 (frozen holdout) and season 2026 (GAME_SCRIPTS_FORWARD's forward
  window) are never read.** Odds rows are read with `season IN (2022, 2023, 2024)`.
- Excluded: 2019 bubble games (`game_era_flags.covid_bubble`), games without possessions or box rows.
- **Select (fit) seasons: 2013-2023. Judge (held-out) season: 2024.** The clustering never sees a 2024 game.
- Player-script shifts are estimated on **2022-2023 player-games for every arm** (same rows for clusters and for the current
  four, because the app's `mu_t` total model is only valid in the modern scoring era) and judged on 2024.

### Game-level features (12; each z-scored within its own season, so a "type" is relative to its season's league)
1. pace: possessions per team per 48 minutes (possessions table, OT minutes counted).
2. total points (final, OT included).
3. |final margin|.
4. decided time: game minute (0-48, OT continues past 48) of the last moment the score was within 5 points.
5. lead changes (count of sign changes of the margin path, ties skipped).
6. largest lead by either team.
7. three-point attempt rate: FG3A / FGA, both teams.
8. free-throw rate: FTA / FGA, both teams.
9. turnover rate: turnovers per possession, both teams.
10. overtime periods (0, 1, 2, ...).
11. garbage-time share: fraction of regulation clock in the 4th quarter with |margin| >= 20 at the start of the possession.
12. bench minutes share: minutes of non-starters / all player minutes, both teams.

### Methods and k
- Primary: Gaussian mixture, full covariance, k = 2..12, `n_init` 5, seed 20261201.
- Alternative: k-means, k = 2..12, `n_init` 10, same seed.
- Comparators ("the current four"): the four flags exactly as the app defines them (blowout |margin| >= 15; close |margin| <= 5;
  shootout total >= ceil(mu_t + 12); grind total <= floor(mu_t - 12); `mu_t` from `nba.parlay.game_model` with
  `data/parlay/joint_model.json`, the as-of total feature built from the same season's earlier games). The flags overlap, so the
  information they carry is the **9-cell partition C9 = {close, middle, blowout} x {grind, middle, shootout}**; C9 is the primary
  comparator. Also reported, descriptive: margin-only (3 cells), total-only (3 cells), each flag alone (2 cells).

### Selection criteria (all on held-out 2024)
- (a) Held-out fit: GMM mean log-likelihood per 2024 game; k-means prediction strength (Tibshirani-Walther: fit on 2024 alone,
  share of co-clustered 2024 pairs the select-fit centroids also co-assign, minimum over the 2024 clusters). BIC on select printed.
- (b) Stability: 20 bootstrap refits on resampled select games; each labels the 2024 games; adjusted Rand index against the full
  fit's 2024 labels. Stable = mean ARI >= 0.70.
- (c) Usefulness (the point). Player-games in 2024 where the player played (minutes > 0) and had >= 5 earlier played games that
  season. Residual = stat minus the player's mean over his last <= 20 earlier played games that season, for pts, reb, ast, fg3m,
  divided by the 2022-23 residual sd of its (stat, role) cell. Role = starter if his as-of share of starts in earlier games that
  season is >= 0.5, else bench. A labelling's shift table is the mean (and sd) of the standardized residual per (script, stat,
  role) on 2022-23. U = out-of-sample share of 2024 residual variance explained by the per-(script, stat, role) mean over the
  per-(stat, role) mean, averaged over the four stats. Secondary: Gaussian log-score gain per row with per-cell mean and sd.
  Differences against C9 are paired, with a **game-clustered** bootstrap (B 2,000, seed 20261201) over 2024 games.
- (c') Pre-game version of (c): the 2024 shift a pre-game forecast could apply, sum over scripts of P(script | pre-game) x shift,
  scored the same way. This is the value the app could actually deliver before tip.
- Pre-game question: multinomial logistic regression of the script label on pre-game inputs, fit on 2022-2023, judged on 2024:
  consensus T-60 total line and |home spread| (median across books, `snapshot_kind = 't60'`), the injury-Elo out-of-fold
  |P(home) - 0.5| (`data/injury_elo_v2/oof_predictions.parquet`, model rung0_injury_elo), and the app's `mu_t`. Base rates =
  2022-2023 label shares. Metric: 2024 mean log loss minus base-rate log loss, game-level bootstrap CI (each game is one row, so
  the game-clustered CI is the iid one), B 2,000. Done for the recommended k, for C9 and for each of the four flags.
- Cell sizes: player-games and games per (script, role) on 2022-23 (where shifts are estimated) and on 2024.

### Decision rule for the recommendation (fixed now)
1. Eligible k: stable (mean ARI >= 0.70).
2. Among eligible k of either method, the recommended k is the **smallest** k whose U is within 0.002 of the best eligible U
   (GMM preferred on a tie).
3. It "earns its keep over the current four" only if U(k) - U(C9) >= +0.005 (half a point of residual variance) with the
   game-clustered 95% CI lower bound > 0, and the one-sided p survives BH over the family of 22 comparisons (11 k x 2 methods).
   If not, the recommendation is to keep four game scripts (or their 9-cell information) and change only the wording.
4. Cell gate (for any draft): every (script, role) cell >= 2,000 player-games and every script >= 100 games per season in the
   shift-estimation window.

### Priors (stated before running; for the predictions ledger)
- P(some k > 4 beats the current four on (c) out of sample, by the rule 3 floor) = **0.35**. Reason: the player shift is mostly
  a minutes story (blowout rest), which |margin| and decided time already carry; pace and total move counts a little; shooting
  mix (3PA rate) is the plausible extra.
- P(the recommended labels are predictable pre-game beyond base rates, 2024 log-loss CI upper < 0) = **0.80**; but the gain is
  expected to be small (about 0.01-0.03 nats per game), mostly from |spread| and the total line. P(c') keeps more than a third of
  the oracle (c) gain = **0.15**.

---

## Results (computed 13:54-14:03 CST under STEP 0; script `research/scratch/script_count_eda.py`; tables in `reports/script_count_eda_2026-12-01/`)

Data versions: `data/backups/nba_20261201.duckdb` (08:10 CST morning backup, read-only), `data/history/nba_history.duckdb`
(2026-10-13), `data/odds/odds_history.duckdb` (seasons 2022-24 only), `data/injury_elo_v2/oof_predictions.parquet`,
`data/parlay/joint_model.json`. Games: 14,350 regular-season games kept (89 dropped: 88 bubble, 1 missing bench minutes). The
possession path reconciles with the final margin on 14,436 of 14,439 games. Select: 13,120 games (2013-2023). Judge: 1,230 games
(2024); usefulness uses the 1,158 games where some player had 5 or more earlier games. Seasons 2025 and 2026 were never read.
A second run of the usefulness stage reproduced every table byte for byte.

### (a) and (b): fit and stability (`fit_stability.csv`)
| k | GMM held-out LL / game | GMM ARI (mean, p05) | k-means prediction strength | k-means ARI |
|---|---|---|---|---|
| 2 | -10.55 | 0.98, 0.97 | 0.99 | 0.99 |
| 3 | -8.89 | 0.99, 0.97 | 0.92 | 0.75 |
| 4 | -8.32 | 0.99, 0.98 | **0.82** | 0.91 |
| 5 | -8.14 | 0.98, 0.96 | 0.77 | 0.94 |
| 6 | -8.07 | 0.95, 0.92 | 0.47 | 0.74 |
| 7 | -7.99 | 0.80, 0.74 | 0.55 | 0.86 |
| 8 | **-7.98** | 0.83, 0.80 | 0.43 | 0.72 |
| 9-12 | -8.06 to -7.98 | 0.78-0.82 | 0.23-0.47 | 0.68-0.74 |

The GMM likelihood improves steeply up to k = 4, flattens through 7-8, then stops. k-means stays above the usual 0.8
prediction-strength line only up to k = 4. From k = 3 every method isolates the same small shape: overtime or down-to-the-wire
games (about 5% of games, 13 lead changes, decided after minute 48).

### (c): usefulness on 2024, oracle (the script known after the game) (`usefulness_2024.csv`)
U is the share of 2024 player-stat residual variance (stat minus his trailing mean, standardized) explained by per-(script,
stat, role) shifts fit on 2022-23, averaged over pts/reb/ast/fg3m. The CI is a game-clustered bootstrap (B 2,000).
| labelling | U | 95% CI | U minus C9 | 95% CI |
|---|---|---|---|---|
| **C9 (the current four, combined)** | **0.0108** | [0.0090, 0.0126] | 0 | |
| best stable cluster set (k-means 11) | 0.0086 | [0.0069, 0.0104] | -0.0022 | [-0.0037, -0.0005] |
| k-means 4 (the rule's pick) | 0.0070 | [0.0056, 0.0083] | -0.0038 | [-0.0053, -0.0024] |
| GMM 5-12 (all alike) | 0.0058-0.0060 | about [0.0045, 0.0074] | about -0.0049 | about [-0.0066, -0.0031] |
| GMM 4 | 0.0048 | [0.0038, 0.0059] | -0.0060 | [-0.0076, -0.0044] |
| total only (grind / middle / shootout) | 0.0078 | [0.0064, 0.0093] | -0.0029 | [-0.0040, -0.0019] |
| margin only (close / middle / blowout) | 0.0033 | [0.0024, 0.0042] | -0.0075 | [-0.0089, -0.0060] |
| single flags: shootout / grind / blowout / close | 0.0057 / 0.0049 / 0.0033 / 0.0009 | | | |

Family: 22 cluster sets (11 k x 2 methods). Every one is below C9, and every BH-adjusted one-sided p is 1.00. The Gaussian
log-score version agrees (C9 +0.0076 nats per row; best cluster set +0.0061). By stat, C9 explains pts 2.0%, fg3m 1.0%,
ast 0.8% and reb 0.5%.
Shifts in raw units, 2022-23 (`shifts_2022_23_raw_units.csv`, starters): close and high-scoring +2.41 pts; middle margin and
high-scoring +2.11; low-scoring blowout -1.99 pts and -0.39 ast; close and low-scoring -1.09. Bench players gain in blowouts
(+0.66 to +1.47 pts).

**Rule outcome (STEP 0 decision rule):** all 20 sets with ARI >= 0.70 are eligible; the best eligible U is k-means 11 (0.0086),
and the smallest k within 0.002 of it is **k-means 4**. It does **not** earn its keep over the current four (-0.0038, CI below 0).
**Recommendation: keep four.**

### (c'): what the app could deliver before tip (`usefulness_pregame_2024.csv`)
Shifts weighted by the pre-game P(script) from the logistic model: C9 -0.0015 [-0.0020, -0.0010] (slightly harmful); k-means 4
-0.0003 [-0.0006, -0.0000]; GMM 4 -0.0001; margin only -0.0000. **Before tip, script shifts add nothing to a player's forecast
that a trailing mean does not already have.**

### Pre-game predictability (`pregame_2024.csv`)
Multinomial logistic on the T-60 consensus total line, |home spread|, injury-Elo |P(home) - 0.5| and the app's mu_t. Fit on
2022-23, judged on 2024, n = 1,223 games with every input (7 lacked a T-60 line). Log loss minus the 2022-23 base rates, per
game, 95% bootstrap CI:
| labels | base LL | model minus base |
|---|---|---|
| k-means 4 | 1.219 | -0.068 [-0.089, -0.048] |
| k-means 11 | 2.373 | -0.072 [-0.095, -0.049] |
| GMM 4 | 1.241 | -0.018 [-0.028, -0.008] |
| C9 (current four combined) | 2.143 | -0.041 [-0.061, -0.022] |
| blowout / close / shootout / grind, alone | 0.645 / 0.565 / 0.592 / 0.557 | -0.016 [-0.025, -0.007] / -0.006 [-0.013, +0.000] / -0.022 [-0.036, -0.007] / -0.019 [-0.032, -0.007] |

Scripts can be predicted before tip better than base rates, but only by 1-6% of the base log loss. Close is not shown to beat
its base rate. The shootout and grind gains come from the market total line. The app's shootout and grind chances are
near-constant by construction, so the market total is unused information there. That is a lead for a new question, not a
finding.

### Cell sizes (`cell_sizes.csv`, `cell_gate_summary.csv`; 2022-23 shift window, played player-games with >= 5 prior games)
| labelling | cells (script x role) | smallest cell | cells < 2,000 | smallest script, games per season |
|---|---|---|---|---|
| each current flag (in / out) | 4 | 5,127 | 0 | 285 |
| C9 | 18 | 1,355 | 6 | 74.5 |
| k-means 4 | 8 | 1,150 (overtime, starters) | 2 | 63 |
| k-means 11 | 22 | 1,150 | 8 | 63 |
| GMM 9-12 | 18-24 | 307 | 7-17 | 17 |
The STEP 0 cell gate (every cell >= 2,000 and every script >= 100 games per season) passes only for the current flags (and for
k = 2). Repairable gap (non-negotiable 8): shifts used 2022-23 only because the app's mu_t total model is miscalibrated before
2022. A history-valid total expectation (refit `fit_game_model` per era on 2013-21) would roughly multiply the cell counts by
five. Cost: about an hour of modeler time, CPU only. Not needed for the recommendation, since the overtime shape fails on
usefulness as well as on size.

## What GAME_SCRIPTS_FORWARD would need to change (DRAFT, nothing frozen)
- **Script count: no change (keep four).** The data gives no reason to hold the freeze for a new script set.
- **Definitions in fan words** (labels only; the thresholds are unchanged):
  - **Blowout:** someone wins by 15 or more.
  - **Close game:** decided by 5 or fewer.
  - **High-scoring:** at least 12 points more than expected tonight.
  - **Low-scoring:** at least 12 points fewer than expected.
  - Optional display line, descriptive only: "these can combine, e.g. a close high-scoring game".
- **Minimum-data gate, checked on counts:** each flag has at least 285 games per season and at least 5,127 player-games per
  (flag, role) cell over two seasons. That passes H-S's own floor of 150 realised games per script. A fifth script (overtime) would
  have about 63 games per season, about 40 by the March look; it cannot reach 150 and would read INSUFFICIENT_DATA.
- **Not in that rule:** shootout and grind chances from the market total, and 9-cell combined scripts. Each is a new id if
  wanted. My view: neither is worth it for player forecasts, given (c') = 0.

## Playbook check
- **Class:** unsupervised clustering of game outcomes, feeding the combo-mode set/joint model (MODEL_PLAYBOOK "combo mode").
- **Information or capacity?** Capacity. Clustering relabels post-game outcomes and adds no pre-tip information. The only
  information in the pre-game step (market lines, Elo) predicts scripts a little and player shifts not at all.
- **Enough data?** Yes for the clustering (13,120 games for at most 12 x 90 covariance parameters). Not for the shift cells at
  k >= 3: the overtime shape is about 1,150 player-games per role over two seasons.
- **Valid test?** Walk-forward (select <= 2023, judge 2024); same rows and the same player baseline for every arm;
  game-clustered CIs. Limits:
  - The baseline is a trailing mean, not production props, so U is an upper bound on what production could gain.
  - The metric is variance explained on a continuous scale, not integer CRPS. That is the same for every arm, so the comparison
    is fair, but it is not a CRPS number.
  - The cluster features are season-relative while C9's total is relative to the game's own expectation. This asymmetry is
    probably why C9 wins, so "no clustering beats four" holds for this feature set only. Re-clustering on relative features
    would be a new question, not run here (no variant chasing).
  - 2024's cluster features are z-scored with 2024's own season mean (declared in STEP 0).
- **Lineage:** T525 (combo_eval script params), GAME_SCRIPTS_FORWARD rev 2, T490 (cross-player independence), T526 (who-sits
  slider, separate).
- **Scored against:** residual variance explained and Gaussian log score (oracle and pre-game), and log loss against base rates.
  Not against a price.

## Priors scored (stated in STEP 0 before the run)
- P(some k > 4 beats the four on (c)) = 0.35. **Did not happen.**
- P(predictable pre-game beyond base rates) = 0.80. **Happened** for the recommended labels (k-means 4: CI upper -0.048).
- P(c') keeps more than a third of the oracle gain) = 0.15. **Did not happen** (about 0).

---

## FOLLOW-UP STEP 0 (written Tue 2026-12-01 14:09 CST from `date`, before any follow-up feature or cluster was computed)

Devin, via the coordinator: the ONE follow-up to this EDA. The question: does clustering on **expectation-relative** features
beat the current four (C9)? This line is closed after it, whatever it shows. It is exploratory, makes no ledger claim and
changes nothing served. Script: `research/scratch/script_count_eda_followup.py`. It reuses the first script's stages unchanged,
with the feature list swapped. Outputs go to `reports/script_count_eda_2026-12-01/followup/`.

**Disclosure.** 2024 has already been used once for this question (the first run above). A win here is a **lead to test, not a
result**. Seasons 2025 and 2026 are never read.

### Expectations (known before tip only; one construction for every season, 2013-2024)
- I am **not** refitting the app's mu_t model on 2013-21. Every expectation comes from a single **as-of ratings** construction
  built inside each season from that season's earlier games only (strictly earlier dates). Each team's season-to-date means are
  shrunk toward the league's season-to-date mean with a prior weight of 8 games (the app's `prior_k`).
  - Offense: points per 100 possessions.
  - Defense: points allowed per 100.
  - Pace: possessions per team per 48.
  - Game three-point attempt rate (FG3A/FGA), free-throw rate (FTA/FGA) and turnover rate (TOV per possession), each taken from
    the team's own games, both sides combined.
  - League home edge in points per 100: the season-to-date mean of home minus away points per 100, shrunk toward 0 with a weight
    of 100 games.
- **How the expected values are built:**
  - Expected pace = pace_home + pace_away - league pace.
  - Expected home points per 100 = off_home + def_away - league + edge/2.
  - Expected away points per 100 = off_away + def_home - league - edge/2.
  - Expected points = expected pace x points per 100 / 100.
  - Expected total = the sum of the two. Expected margin = home minus away.
  - Expected rates = the mean of the two teams' norms.
- Because this works the same way in every season, the fit can use all of 2013-2023.
- **Games dropped:** any game where either team has played fewer than 3 games that season (every season, fit and judge alike).
- **No market lines as inputs** to the features: lines are stored only for 2022-24, not for every season.
- **Counts:** the player-shift window stays 2022-23 for every arm (the same rows as the first run), so the cell counts are those of
  the first run, minus the few early-season games. C9 still uses the app's own mu_t, and it is scored on exactly the same games
  as the clusters (only games that have a label).

### Features (12; each z-scored within its season, as before)
1. total_rel = final total - expected total.
2. fav_surprise = (final home margin - expected home margin) x sign(expected home margin). Positive means the expected favourite
   did better than expected.
3. abs_margin_rel = |final home margin - expected home margin|.
4. abs_margin = |final margin|. Kept on purpose: resting starters responds to the actual score, not to the surprise.
5. pace_rel = pace - expected pace.
6. fg3a_rel, 7. ft_rel, 8. tov_rel: the game rate minus the two teams' mean season-to-date norm.
9. decided_min, 10. lead_changes, 11. n_ot, 12. garbage_share: within-game shape, as in the first run.
- **Each team's points relative to its expectation are not added as separate columns.** Favourite = (total_rel + fav_surprise)/2
  and underdog = (total_rel - fav_surprise)/2 exactly, so 1-2 already hold them; adding them would only double-weight them.
- **Dropped from the first run:**
  - bench minutes share: it is the player-minutes outcome itself, not a game shape;
  - largest lead: redundant with the margin features.

### Unchanged from STEP 0
- **Methods:** GMM (full covariance, n_init 5) and k-means (n_init 10), k = 2..12, seed 20261201. Stability refits: 20
  bootstraps, as in the first run.
- **Criteria:**
  - (a) held-out fit: GMM log-likelihood, k-means prediction strength;
  - (b) stability: mean ARI >= 0.70;
  - (c) usefulness against C9 with a game-clustered CI (B 2,000) and BH over the 22 cluster sets;
  - (c') the pre-game mixture;
  - pre-game predictability (the same logistic and inputs, fit on 2022-23, judged on 2024);
  - the cell gate (>= 2,000 player-games per cell, >= 100 games per script per season).
- **Decision rule:** the same. "Beats the four" needs U - U(C9) >= +0.005 with the CI lower bound > 0 and BH p < 0.05.
  - Also reported, because the coordinator asked: whether any set has U - U(C9) with its CI above zero at any size.
- **Split:** fit on 2013-2023, judge on 2024.

### Priors (stated before running)
- P(some expectation-relative cluster set beats C9 on held-out usefulness with a CI above zero, any size) = **0.30**.
  P(it also clears the +0.005 floor) = **0.05**.
- P(its pre-game mixture gain is above zero with a CI above zero) = **0.07**. The features are surprises by construction, so
  little of them should be predictable before tip.
- Expected size: the best set minus C9 between -0.002 and +0.002 (variance share). The pre-game mixture is about 0
  (|U'| < 0.0005).

---

## FOLLOW-UP RESULT (run 14:10:44-14:13:20 CST under FOLLOW-UP STEP 0; tables in `reports/script_count_eda_2026-12-01/followup/`)

**Does anything beat the four? No.** No expectation-relative cluster set, at any k from 2 to 12, by either method, explains as
much player surprise as the current four (C9). Every set is behind C9 with a 95% CI below zero.
**Does anything make script shifts useful BEFORE tip? No.** The best pre-game mixture is 0.0000 [-0.0002, +0.0002], and C9's
own pre-game mixture is slightly harmful. The line is closed.

### Data
- Games: 13,776 of 14,350 kept. Dropped: games where either team had fewer than 3 games that season.
- Select: 12,594 games (2013-2023). Judge: 1,182 games (2024).
- Usefulness rows are exactly the first run's: 1,158 games and 23,528 player-games. The usefulness filter (>= 5 prior player
  games) already excluded every dropped early-season game, so C9 is again 0.0108.
- Expectation check (`expectation_check.csv`):
  - the as-of expected total correlates 0.28-0.43 with the final total, and the expected margin 0.31-0.46 with the final
    margin, by season;
  - the expected total runs 0.3-5.5 points under the final total (it is a 48-minute expectation, and OT points are not in it).
    The within-season z-score removes that offset.
- Seasons 2025 and 2026 were never read.

### Fit and stability (`fit_stability.csv`)
- The GMM held-out log-likelihood improves up to k = 10 (-5.22 per game against -8.12 at k = 4). It is stable (ARI >= 0.70) at
  every k except 4 (0.64).
- k-means prediction strength is >= 0.8 at k = 2, 3 and 5 (0.99, 0.92, 0.86) and 0.78-0.79 at k = 4, 6 and 7. It is unstable
  from k = 9.
- 17 of the 22 sets are eligible.

### Usefulness against C9 (oracle; 2024; game-clustered bootstrap B 2,000; BH over the 22 sets)
| labelling | U | U minus C9 | 95% CI |
|---|---|---|---|
| C9 (current four combined) | 0.0108 | 0 | |
| best stable set: k-means 8 | 0.0072 | -0.0036 | [-0.0052, -0.0019] |
| k-means 9 (stable? no, ARI 0.69) | 0.0073 | -0.0035 | [-0.0050, -0.0019] |
| k-means 12 (largest U; unstable, ARI 0.62) | 0.0075 | -0.0033 | [-0.0049, -0.0016] |
| rule's pick: k-means 3 | 0.0064 | -0.0043 | [-0.0057, -0.0030] |
| GMM 9-10 (best GMM) | 0.0055 | -0.0053 | [-0.0071, -0.0036] |
| GMM 4 | 0.0048 | -0.0060 | [-0.0077, -0.0044] |

- Every set has a BH-adjusted p of 1.00, and no CI reaches above zero. The Gaussian log score agrees (C9 +0.0076 per row; best
  set +0.0048).
- The relative features did **not** close the gap. They do slightly worse than the first run's season-relative clusters (best
  0.0086).
- My reading, not tested: C9's two sharp cuts (total 12 off the expected total; margin 5 or 15) sit on exactly the two axes that
  move players. Clusters spread their attention over 12 axes, most of which (lead changes, shooting mix, turnovers, overtime)
  do not move a player's line. In every cluster the shooting-mix and turnover features sit near their expected values.

### The best stable set (k-means 8) in plain words, with one 2024-25 example each (nearest to the centre)
| shape | share of 2024 games | what happens | starters, pts vs trailing mean (2022-23) | example |
|---|---|---|---|---|
| Low-scoring grind | 16% | 16 points under the expected total, slow | -0.7 | Thunder 104-97 Heat, 2024-12-20 |
| Back-and-forth | 12% | 17 lead changes, decided at the end | +0.7 | Pistons 123-114 Raptors, 2025-01-11 |
| Underdog rout | 8% | the expected underdog wins by about 21 | -1.1 | 76ers 111-96 Pistons, 2024-11-30 |
| Favourite wins comfortably | 14% | margin about 17, decided by the 2nd quarter | -0.3 | Grizzlies 124-107 76ers, 2024-11-02 |
| Overtime thriller | 5% | OT, 22 over the expected total | +2.2 | Pistons 123-121 Heat (OT), 2024-11-12 |
| Ordinary, slow | 18% | pace 3.5 under expectation, total as expected | +0.4 | Cavaliers 122-111 Trail Blazers, 2025-03-25 |
| Favourite rout | 12% | margin about 31, decided by minute 13 | -2.0 (bench +1.2) | Mavericks 137-101 Wizards, 2024-12-05 |
| Fast and high-scoring | 16% | 14 over expected, pace +3 | +1.2 | Warriors 120-117 Mavericks, 2024-11-12 |

The rule's pick, k-means 3, is low-scoring (45%) / rout (23%) / high-scoring and close (32%). Examples:
- Pacers 115-102 Rockets, 2025-03-04;
- Warriors 126-102 Mavericks, 2025-02-23;
- Spurs 125-118 Raptors, 2025-04-13.

### Pre-game predictability (logistic on the T-60 total line, |spread|, injury-Elo, mu_t; fit 2022-23, judged on 2024, n = 1,177 games)
- k-means 8: -0.045 [-0.064, -0.027] (base 2.019).
- k-means 3: -0.019 [-0.032, -0.007].
- C9: -0.041 [-0.061, -0.020].
- Close alone: -0.005 [-0.011, +0.001]. Not shown to beat its base rate.

### Pre-game mixture of shifts (c')
| labelling | U' | 95% CI |
|---|---|---|
| k-means 8 | 0.0000 | [-0.0002, +0.0002] |
| k-means 3 | -0.0003 | [-0.0005, -0.0001] |
| GMM 4 | -0.0000 | [-0.0002, +0.0001] |
| C9 | -0.0014 | [-0.0019, -0.0010] |

None is above zero.

### Cell sizes (2022-23 shift window; gate: >= 2,000 player-games per cell, >= 100 games per script per season)
| labelling | smallest cell | cells below 2,000 | smallest script, games per season | gate |
|---|---|---|---|---|
| k-means 8 | 1,150 (overtime starters) | 3 | 63 | fails |
| k-means 3 | 4,353 | 0 | 247.5 | passes |
| GMM 4 | 1,183 | 2 | 65 | fails |
| C9 | 1,355 | 6 | 74.5 | fails |

### A frozen test
Not needed, because nothing beat C9. Had something won, 2024 is spent and 2025 is the holdout, so the only season left to
confirm it on would be the 2026-27 forward log. That would mean a forward rule, frozen before the look.

### Limits
- The expectations are weaker than the market's: correlation with the final score is only 0.3-0.45, because these are as-of team
  ratings without injuries. Noisy expectations push the relative features toward the raw ones, and that can create a null
  (MODEL_PLAYBOOK question 3).
- C9's own expectation (the app's mu_t) is no sharper for the total, and C9 still wins on usefulness.
- A market-line expectation exists only for 2022-24, so it could not be used for every fit season (FOLLOW-UP STEP 0).

### Run time (Devin's speed question)
- The whole follow-up took **2.6 minutes** wall time on 2 threads:
  - building the expectations: under 1 s (as-of ratings, no refit of the app's mu_t model, so no refit time to report);
  - clustering with 20 bootstrap refits: 2.5 minutes;
  - usefulness and pre-game stages: under 2 s.
- The slow step is the GMM bootstrap refits at k 8-12 (16-18 s per k).
- **I did not parallelise it.** At 2.6 minutes the gain is under 2 minutes, and a joblib version would need its own
  seeded-equivalence proof. It peaked well under 1 GB and finished before 14:15 CST.

### Priors scored (stated in FOLLOW-UP STEP 0)
- P(some set beats C9 with a CI above zero) = 0.30. **Did not happen** (the best is -0.0036 [-0.0052, -0.0019]).
- P(beats C9 by the +0.005 floor) = 0.05. **Did not happen.**
- P(pre-game mixture gain above zero with a CI above zero) = 0.07. **Did not happen** (the best is 0.0000 [-0.0002, +0.0002]).
- Expected size: best set minus C9 in [-0.002, +0.002]. **Missed low** (-0.0036). The pre-game mixture of about 0 was right.

**Closed.** No further script-count variants (the one follow-up is used).
