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
