# PPLAY_INTO_PROPS_LIVE: does the holdout-confirmed P(play) (feature set R) improve the live unconditional props distribution? (pre-registration)

Status: **FROZEN (Mon Oct 12 01:22 CDT 2026) by the main session on Devin's "so lets do all of it", before any live shadow row exists (shadow code e105caf, flag off at freeze).** Earlier: **DRAFT (written Mon Oct 12 01:05 CDT 2026; revised Mon Oct 12 01:25 CDT 2026 to the shadow tables of commit e105caf), modeler.** Devin approved drafting it ("so lets do all of it", 2026-10-12). The main session reads it with Devin and commits `prereg(PPLAY_INTO_PROPS_LIVE): <sha256>` BEFORE opening night (2026-10-20) and before the first `p_play_r` row is scored. Everything above the line `=== RESULTS BELOW ===` is the rule. Freeze evidence: commit hash plus `awk '/^=== RESULTS BELOW ===$/{exit} {print}' docs/prereg/PPLAY_INTO_PROPS_LIVE.md | shasum -a 256`.
Season labels: 2025 = 2025-26 (spent for this model: HOLDOUT_ACCESS_LOG `RECENT_ROLE_HOLDOUT`), 2026 = 2026-27, the live forward log. **The verdict venue is the live 2026-27 forward log only.** Seasons 2022-2024 were used to build and rehearse the scorer and to size n; they are never the verdict and no season-2025 row was read for this draft.

## The rule in six lines
1. Source and arms: the shadow table `forward_pplay_shadow` (commit e105caf), read-only. Per (game, player) the latest row with `made_at <= tipoff - 60 min`; **prod** = `p_play_prod` (production's raw hurdle), **R** = `p_play_r`. Both arms use the SAME conditional distribution, the shadow row's `props_cond[stat].q_grid` (19 continuous quantiles at 0.05..0.95, conditional on playing), converted to integer support exactly as the stored 2023-24 components were: `to_integer_support` = `ceil(q - 0.5)`, floored at 0, running max. Only p differs, so conditional-on-playing metrics cannot move.
2. Population = every settled row (`forward_pplay_scores.status = 'scored'`, y = minutes > 0) with non-NULL `p_play_r` in (0,1) and a 19-point grid for the stat: all rostered not-OUT players with `n_played_prior >= 5`, logged by production or not (`in_prod_log` is reported, not filtered). y_u = box-score stat if played else 0.
3. Primary per stat (pts, reb, ast, fg3m): unconditional integer CRPS (point mass 1-p at 0 plus 19 integer points at weight p/19), paired R - prod, 95% game-clustered percentile bootstrap (2000 draws, seed 0), floor **-0.005**, BH over the 4 stats.
4. PASS for a stat, all of: delta <= -0.005 with CI upper < 0; BH p <= 0.05; beats the past-only placebo (the player's previous shadow `p_play_r`) by <= -0.0025 with CI upper < 0; the day-shuffle of `p_play_r` is worse than prod (CI lower > 0); no slice with n >= 300 worse by more than +0.005; integrity gates clean. Not PASS with half-width > 0.005 at the final look = INCONCLUSIVE; not PASS with half-width <= 0.005 = FAIL.
5. n_min (rows) and looks: **fg3m 2,200, ast 7,400, reb 29,700, pts unreachable (~138,000)**; one final look per stat at the first Sunday night with eligible rows >= n_min (reb and pts: end of the regular season at the latest). Kill-only interim at half n (fg3m 1,100, ast 3,700; reb and pts 14,000 rows): kill only if delta > 0 with CI lower > 0; it can never declare success.
6. One pass per stat, no reruns, no variants; a PASS is a proposal to Devin, a FAIL or kill drops `p_play_r` and closes P(play) feature work for 2026-27.

## Why these choices (what each protects against)
* **Verdict on the live log, not 2022-24 or 2025**: season 2025 is spent for this model and the walk-forward 2022-24 rows chose R's columns (RECENT_ROLE saw them); only forward rows are clean. Protects against re-reading a seen season as a verdict.
* **Unconditional integer CRPS on every row, DNP included**: P(play) only matters where the player might not play; a played-only score cannot move with p (it is structurally identical across arms). Integer grid for both arms (T114-T118: a continuous arm lost 92-126% of its "gain" to the support artifact).
* **Floor -0.005, CI upper < 0, BH over 4**: a gain too small to use, or one that is noise; four stats share the same rows and p, so the family is corrected.
* **Past-only placebo = the player's previous logged `p_play_r`** (strictly earlier row, same player): R must beat a stale copy of itself, so the gain is the current information in p, not "any smoother p". **Non-inert shuffle = `p_play_r` permuted across the players of one calendar day**: if mismatching p to players does not hurt, the scorer is blind and there is no verdict.
* **Game clustering**: players of one game share outcomes and the game-level miss (design effect 1.2-1.4 measured).
* **Slices (bench = production `proj_minutes` < 20, low availability = production `p_play` < 0.9, second night of a back-to-back from the `games` table)**: a gain concentrated where it hurts or nowhere that matters. The shadow table stores neither a starter rate nor a report tag, so bench and low-p replace the earlier starter-rate and questionable slices (chosen before any live row). Slices do not enter the BH family (guards only).
* **Interim kill-only at half n**: harm should stop early; success should not be declared on a half look (optional stopping).

## Integrity gates (any failure => no verdict for the affected rows/stat, reported)
* **Stamp**: the row used is the latest with `made_at <= tipoff - 60 min` (real tip); the writer refuses `made_at >= tipoff`, and the reader counts rows after tip (must be 0) and (game, player) pairs whose every row is later than the cutoff (excluded). If excluded pairs exceed 2% of shadow pairs the stat is INCONCLUSIVE.
* **Shadow integrity**: `p_play_prod` of every `in_prod_log` shadow row must equal `prediction->>'$.p_play'` of the production `forward_predictions` row of the same run, game and player (`stamp_and_shadow_gates`: mismatch must be 0; if nothing can be compared the gate is reported as unverifiable and the steward's byte-identical production check stands in). `p_play_r` non-NULL on >= 98% of rows whose `r_reason` is not `out_on_report` or `n_played_prior<5`, else INCONCLUSIVE.
* Rows with NULL or out-of-range `p_play_r`, a missing/short grid, or a played row without a box stat are dropped from BOTH arms and counted (`dropped_no_grid_or_box`).
* Fixed placebo and non-inert shuffle as in rule 4 (`prev_row_p`, `shuffle_p_within_day`).
* Population note: the population is all `p_play_r` rows, not the p >= 0.5 subset; this includes the low-p players the production log drops. The shadow `props_cond` grid is the shadow run's own and shared by both arms, so `in_prod_log = false` rows are scored on the same footing.

## Minimum-data gate (non-negotiable 8), measured Mon Oct 12 01:02 CDT 2026 on the real 2024 walk-forward rows, resized Mon Oct 12 01:25 CDT 2026 to the all-`p_play_r` population (`reports/prereg_pplay_into_props_live/rehearsal.json`; `.venv/bin/python -W ignore -m research.eval.pplay_into_props_live rehearse`, 17 s)
Rows = Cell-P rows of season 2024 (rostered, n_played_prior >= 5, not OUT at T-60) = the shadow population's definition: 32,838 rows, 1,320 games, 24.9 rows per game. Conditional quantiles are the stored A0 components on played rows; DNP rows use a proxy (that player's most recent earlier played row's quantiles), so effect sizes are descriptive. Arms: production raw `p_raw` vs walk-forward R `p_R`.
* n for a 95% clustered half-width <= 0.005 is `(1.96 * sd_row * sqrt(deff) / 0.005)^2`. Full population: sd_row / deff = pts 0.799 / 1.40, reb 0.368 / 1.42, ast 0.191 / 1.29, fg3m 0.109 / 1.19 -> **pts 137,690, reb 29,648, ast 7,257, fg3m 2,185** rows. Frozen n_min (rounded up): fg3m 2,200, ast 7,400, reb 29,700. (The first draft's reb 29,700 came from the p >= 0.5 subset and is superseded.) Season supply at ~25 rows per game is ~1,230 games x 25 = ~30,800 rows, so reb arrives at the very end and pts never (half-width at season end ~0.0105; pts can PASS, never FAIL).
* **Week reached** (opening night Tue 2026-10-20 = week 1, 49 games per week; Sunday of week k = 2026-10-25 + 7(k-1)). Base: 25 rows per game (measured, recent roster), i.e. 1,225 rows per week, and a 2-week burn-in because R needs `n_played_prior >= 5` (an assumption: if prior-season games count, there is no burn-in): **fg3m 3.8 -> week 4 (Sun 2026-11-15); ast 8.0 -> week 9 (Sun 2026-12-20); reb 26.2 -> week 27 (~2027-04-25, after the regular season probably ends, so reb's look is the end-of-season look with ~29,000 rows); pts never.** Optimistic: no burn-in and 34 rows per game until the official-roster cut on 2026-11-04, then 25: fg3m week 2, ast week 6, reb week 24. The official roster (30-38 per game) adds mostly deep-bench players with small deltas; I did not measure their variance, so n_min is not reduced for them. Half-n looks (base): fg3m ~week 3 (Sun 2026-11-08), ast ~week 6 (Sun 2026-11-29), reb/pts 14,000 rows ~week 14 (Sun 2027-01-24).
* Descriptive 2024 rehearsal (NOT evidence; R's columns were chosen after seeing 2023-24): R - prod unconditional CRPS: pts -0.1033 [-0.1132, -0.0932], reb -0.0499 [-0.0545, -0.0455], ast -0.0207 [-0.0231, -0.0184], fg3m -0.0105 [-0.0117, -0.0092]. Past-only placebo (R vs previous-row p_R) -0.061 / -0.027 / -0.012 / -0.0056; shuffle minus prod +0.405 / +0.148 / +0.083 / +0.036; bench (n 20,382) -0.110 / -0.056 / -0.023 / -0.012; second night (n 5,472) -0.105 / -0.056 / -0.018 / -0.010. The effect is far above the floor in 2024, so the question is the half-width.
* The comparator is production's raw hurdle p (log loss 0.342, ECE ~0.14 per `forward.py`); a Platt-calibrated production p was not shipped because the map hurts. This is a comparison with what production does, not with the best possible P(play) model.
* Reader: `research.eval.pplay_into_props_live.load_live / score_live / stamp_and_shadow_gates` against these tables, tested on an in-memory fixture (latest pre-cutoff row, NULL-R and no-grid drops, DNP zeroing, integer support, shuffle alive). Not yet run on live rows (the tables are empty until the flag is on).

## Secondary (descriptive, cannot rescue or fail the primary): decision score
`docs/DECISION_SCORING.md` at the DraftKings T-60 price (and T-30 if captured), legs whose side depends on playing. A sportsbook voids a prop when the player does not play, so P(over) conditional on playing sets the side and p_play cannot change it; p changes only whether a leg clears the threshold on the **void-aware EV** `p_arm * (p_side * decimal_odds - 1) - fee` (staked unit returned, profit 0, on a void). Arms differ only in p; thresholds 0, 2, 5, 10% as in DECISION_SCORING; reported per stat with n bets, ROI, game-clustered CI; below 300 bets "insufficient sample". Whether DraftKings voids every DNP leg is my understanding of standard house rules and is not verified here; the shadow stores only conditional grids, so P(over) at a line comes from `props_cond`; if a leg's production P(over) is the unconditional `p_ge_uncond` instead, the secondary is not computed and that is reported. Expected: tiny n and CIs straddling 0 (the 2026-10-11 descriptive run: ROI -0.8% [-1.5%, +0.1%] at 2%).

## Kill / stop criteria
* Interim kill (rule 5), final FAIL (rule 4), or a failed integrity gate on > 2% of rows: drop `p_play_r` from the daily path; P(play) feature work is closed for 2026-27. A new question gets a new id.
* No new arm, window, floor or stat set after any result is seen.

## Unstated details chosen before scoring
Ties and clipping: p clipped to [1e-6, 1 - 1e-6]; K = 19 quantile points; percentile bootstrap, seed 0, 2000 draws; "played" = minutes > 0 as in `RR.build_frame`; weeks counted from Tue 2026-10-20; BH by `bh_adjust` over the 4 final p-values (a stat finalised early keeps its frozen p; the family is corrected when all four have a final look).

=== RESULTS BELOW ===

(not run)

### Looks of 2026-12-02 (appended by the main session 2026-12-02 15:52 CST; files at agent/modeler-minutes-align 6f716f54: reports/prereg_pplay_into_props_live/look_2026-12-02.md and the two JSON files)

```
2026-12-02 (modeler; record before any count: DECISIONS 2026-12-02 15:37, priors PREDICTIONS_LEDGER, commit b0046d09).
Rule text sha256 3a305482... verified 15:37 CST; scorer unchanged since 4d8a1c7b (scoring-path functions source-identical;
the only changes to imported modules, 3c423946, are outside the scoring path). Data: copy of nba.duckdb made 15:38:35 CST,
read-only; run at f7d4e670 (agent/modeler-minutes-align) with research/eval/pplay_into_props_live_look.py, a wrapper over the
frozen load_live / stamp_and_shadow_gates / score_live; seed 0, 2,000 game-clustered draws; one pass per stat, no rerun.
Look timing read: "eligible rows at the Sunday night" = rows settled (forward_pplay_scores.scored_at) by Sunday 23:59 CT; each
late look is rebuilt on the rows settled by its own Sunday. Eligible rows settled by Sunday (fg3m = ast): 10-25 1,035; 11-01
2,301; 11-08 3,539; 11-15 4,981; 11-22 6,254; 11-29 7,218; today 7,842 (311 games).
Integrity gates (whole shadow table): rows after tip 0; late-only pairs 1 / 10,618; prod-p mismatches 0 / 14,019; p_play_r
coverage 21,328 / 21,328; dropped 0. Clean.
fg3m FINAL look (due Sun 2026-11-01, run 31 days late), n 2,301 rows / 90 games: R - prod unconditional integer CRPS -0.0143
[-0.0193, -0.0103] (half-width 0.0045), raw p 0.0005 (frozen; BH over the four is computed when all four have a final look; 4 x p
= 0.0020 <= 0.05, so the BH condition holds whatever the others give); placebo -0.0081 [-0.0121, -0.0044]; day-shuffle +0.0260
[+0.0164, +0.0354]; slices bench n 876 -0.0184, low-p n 1,217 -0.0180, second night n 413 -0.0222 (all CI upper < 0).
VERDICT fg3m: PASS (a proposal to Devin, rule item 6).
ast KILL-ONLY INTERIM (due Sun 2026-11-15, run 17 days late; the final is not yet due: 7,218 < 7,400 settled at Sun 11-29),
n 4,981 rows / 197 games: R - prod -0.0253 [-0.0320, -0.0188]; placebo -0.0152 [-0.0212, -0.0097]; shuffle +0.0793
[+0.0692, +0.0894]; bench n 1,962 -0.0259, low-p n 2,634 -0.0322, second night n 868 -0.0469 (all CI upper < 0).
VERDICT ast interim: CONTINUE (no kill; an interim cannot declare success). ast final look: night of Sun 2026-12-06.
pts and reb: not due, not read. No season-2025 row was read.
Files: reports/prereg_pplay_into_props_live/look_{fg3m,ast}_2026-12-02.json, look_2026-12-02.md.
```
