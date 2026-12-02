# MINUTES_BUDGET: reconcile each team's lineups-known minutes to its game-length budget (pre-registration DRAFT)

Status: **DRAFT, not frozen, nothing fitted.** Drafted by the modeler 2026-12-02 on branch `agent/modeler-minutes-align`.
The main session reads it with Devin and commits `prereg(MINUTES_BUDGET): <sha256>` before any fit; until then no arm
exists. Everything above `=== RESULTS BELOW ===` (absent until freeze) is the rule.
Season labels are `games.season` (2023 = 2023-24, 2024 = 2024-25, 2025 = frozen holdout, never loaded; 2026 = the
live season, judged only by the forward log).
Advice or momentum: **Devin's request** ("do 3 set ups, one for 240, one for 265 and one for 290"). Claude's advice
on it: run it only as the T-30 follow-up TEAM_BUDGET named, never again at T-60 (see Lineage). If Devin wants the
T-60 version anyway, that is a Devin's override and gets a DECISIONS line.

## Why this rule exists
The game model and the props models do not know about each other. In the live log (season 2026, forecasts only;
`docs/reviews/minutes_alignment_2026-12-02.md` Part A) the expected minutes our published players add up to are
+29.6 minutes over 240 per team-game on average (n 644 team-games, 322 games, game-clustered 95% CI [+25.8, +34.0];
10th to 90th percentile -24.9 to +91.3; only 6.7% within 5 minutes). The app cannot show a team and its players side by
side while the players' minutes add to 270.

## Lineage (read first)
- **TEAM_BUDGET (T446-T449, frozen e43ca3c3): CLOSED, HARM.** Raking production's T-60 minutes to the team budget
  made every stat worse in both seasons (pts +0.10 to +0.12 CRPS). Its verdict: "the budget belongs at T-30, after
  inactives and starters are confirmed"; what would reverse it: "a T-30 version fed confirmed lineups (inactives removed
  before the budget is applied), frozen as a new rule." **This rule is that follow-up and spends it.** If it fails, the
  budget question is closed for good.
- TEAM_USAGE_CAP (T509): stopped at its gate. MINUTES_V2 (T162-T173), MINUTES_HAZARD(_2) (T300-T314): minutes gains did
  not carry to props. LINEUPS_KNOWN (T085-T090, T522): T-30 lineups are the one lever that moved props.
- Exploratory 2023 look (Part B of the note; base hurdle, not the live P(play); NOT a claim): forcing each team's
  expected minutes to the game's ACTUAL total (hindsight) removes only 6.5% of the expected-minutes squared error
  (ratio 0.935 [0.928, 0.942], 2,636 team-games); forcing to 240 removes 6.1%; knowing the game's length removes 2.4%
  [1.8, 3.0] of the conditional-minutes squared error. About 94% of the error is WHO plays, not HOW MUCH the team plays.
  Expect a small effect.

## Hypothesis
H1: at the lineups-known run, reconciling each team's player minutes to the team budget by the variance-weighted rule
below lowers integer-grid CRPS of points by at least 0.005 against the same run un-reconciled. H0: no change.

## Arms (one arm; the comparator is the run it modifies)
- **T15 (comparator):** the stored `props_context_residual_t15` row (lineups known, inactives removed), as served.
- **R1 (the arm):** the same row with the reconciliation applied before the stat distribution is formed:
  1. Budget `B = 240 + 27.8 x p_OT`, where `p_OT` is a fixed lookup on the consensus T-60 |spread| (0.058 if |spread| <= 10,
     0.029 above; counts from 2022-2024, 3,953 games, note Part A) and 27.8 = 25 x 1.111 extra periods per OT game (2019-24,
     406 OT games). B is 240.8 to 241.6: the OT term is at most 1.6 minutes. If no spread exists, `p_OT` = 0.0535 (2019-24).
  2. Expected minutes `e_i = p_i x mu_i` over the players the run forecasts; variance `v_i = p_i (s_i^2 + mu_i^2) - e_i^2`
     (`s_i` the hurdle's conditional sd).
  3. **Capped variance-weighted reconciliation** (the diagonal minimum-trace/WLS projection of hierarchical forecasting):
     `e_i' = e_i + (v_i / sum v) (B - sum e)`, each `e_i'` bounded to `[0, 48 p_i]`; any excess from a bound is
     re-spread over the unbounded players in proportion to `v_i`, until the team sums to B (at most 20 passes).
  4. `p_i` is held fixed (P(play) is the report's and the lineups' job); `mu_i' = e_i' / p_i`; the player's stat
     distribution is scaled by `f_i = mu_i' / mu_i`, clipped to [0.8, 1.25], on the integer grid with TEAM_BUDGET's
     `scale_to_int` (same function for every row).
- **Display views (not scored):** "if regulation / if one overtime / if two overtimes" multiply each `mu_i'` by
  240/B, 265/B, 290/B. They are scenarios for the app, never a forecast, and carry no claim.

**Why variance-weighted and not proportional (the one design choice).** Proportional raking moves every player by the
same percentage, so a 30-minute starter absorbs as much of the cut as a 6-minute fringe player. In the exploratory 2023
look the excess sat with fringe players (conditional bias +3.9 min, 29% of played rows, 38% of the squared error) while
starters were UNDER-forecast (-1.7 min); proportional raking cuts the starters further, which is consistent with
TEAM_BUDGET's harm. The variance-weighted rule moves each player by his own uncertainty, which is largest for the
uncertain fringe and questionable players. A second arm (proportional) is not added: it is TEAM_BUDGET T1 at a later
time and would only re-ask a closed question. Disclosure: this choice used 2023 exploratory looks, so 2023 is not a clean
selection season; there is nothing to select (one arm, constants fixed above).

## Venue, metric, floor, CI
- **Venue: the live 2026 forward log only.** The historical seasons cannot host a valid T-30 test: there is no historical
  inactive list (T090), and the box-score membership that would stand in for it is a leak (BEST_PRACTICES: "box-score
  membership is a leak"). Select 2023 / report 2024 are therefore n/a for the verdict (gate below).
- Population: season 2026, `002` games, a stored T15 row at its cutoff, the player played (minutes > 0), `n_prior >= 3`;
  conditional on playing, exactly as the T15 scorer. Intention to treat: a team-game where R1 cannot be built (missing
  spread is not a failure; missing `s_i` is) uses T15 (delta 0).
- **Primary (m = 1):** pts, R1 minus T15, paired per row, integer CRPS (`nba.daily.lt_live.integer_crps`, the same function
  for both arms). PASS iff the point delta <= **-0.005** and the one-sided 95% upper bound < 0 under BOTH the
  game-clustered and the date-clustered bootstrap (2,000 resamples, seed 0).
- **Secondary (BH over exactly 3):** reb, ast, fg3m R1 minus T15, same scoring; labels improves / harms / no difference.
- **Display non-inferiority (separate question, stated now):** R1 may be shown in the app as the display forecast if
  pts R1 minus T15 has a one-sided 95% upper bound below **+0.002** at the final look, even without a PASS. The betting
  comparison always stays on the un-reconciled T15 row.
- Calibration guards per stat (fail = no PASS): |bias| <= 0.5 for pts; 80% coverage in [0.75, 0.85] on the integer pmf.
- Slices (reported, fixed now): role (starter / rotation / fringe as in the note's K6), usual starters out (0 / 1 / 2+),
  questionable players, OT games (HINDSIGHT slice, descriptive only).
- Looks: interim Sun 2027-01-10 (report only, no stop for success; stop for harm if the pts one-sided lower bound > +0.01),
  final Sun 2027-03-07 or the first Sunday after with the gate's n.

## Minimum-data gate (non-negotiable 8; measured 2026-12-02 13:1x CST, forecasts only, no outcome read)
- G1 live rows: `forward_predictions` `props_context_residual_t15` holds 6,277 pts rows over 226 games (2026-10-20 to
  2026-12-02). The number that PLAYED is an outcome and was not read. At the current rate (about 143 rows a day,
  6,277 over 44 days) the season adds roughly 13,000-14,000 more rows by early March.
- G2 power: NOT measured. The only paired-delta spread on record for a budget factor is TEAM_BUDGET T1 (pts 2023 CI
  half-width 0.0105 at 27,619 rows), which implies a half-width near 0.02 at 7,000 rows: far too wide for a -0.005 floor.
  A smaller factor gives a smaller spread. **Label-free check required before freezing:** compute the R1 factor `f_i` on
  the stored live T15 rows (forecast inputs only) and the sd of `f_i`; the rule is frozen only if sd(f) <= 0.05 (a quarter
  of TEAM_BUDGET's 0.18-0.21), else it is underpowered for the season and is redrafted as a display-only rule. The stored
  T15 rows do not carry `s_i`; the harness must recompute it from the hurdle at the T15 cutoff (a code path that exists
  for the T-60 run).
- G3 data audit before any gate is declared failed: every season held (2019-2024 in history and `nba.duckdb`) lacks a
  pre-tip inactive list. Repairable: the NBA game-summary "inactive players" table for 2022-2024 (about 3,958 game
  requests, free, roughly 2-3 hours at polite rates; post-game publication of a list fixed before tip, so a proxy with
  the same caveat as the box-score starters in LINEUPS_KNOWN). With it, a historical proxy version is possible under a
  NEW id, never as an amendment here.

## What each choice protects against
- One arm, constants fixed: no selection on the season that informed the design.
- Comparator = the same lineups-known run: the gain cannot come from lineups (TEAM_BUDGET's T-60 vs T-30 confusion).
- Integer grid for both arms: the support artifact of T114-T118.
- Game and date clustering: same-night correlation across games.
- p held fixed: the arm cannot quietly become a P(play) model.
- Clip [0.8, 1.25]: no single row is moved more than TEAM_BUDGET allowed.
- Live-only venue: no proxy inactives, no box-membership leak.

## Kill criteria and what would make us drop it
- G2 fails (sd(f) > 0.05): no live test; display-only redraft or drop.
- Harm stop at the interim; or FAIL at the final: the budget question is CLOSED (TEAM_BUDGET's one follow-up is spent).
- If the label-free factor shows B - sum(e) is mostly from players the T15 run already removed, the arm is inert: drop.

## 2025
Never touched. This rule never earns a 2025 touch: its venue is the live log.

## Playbook check
- Class: a reconciliation layer over gradient-boosted trees and a hurdle minutes model (a constraint, no new fit).
- Information or capacity? Neither new information nor capacity: a consistency constraint. The information it relies
  on (inactives and starters) is the T15 run's. Expect small.
- Enough data? No training. The question is power on one live season (G2).
- Valid test? Real tips; played rows; integer grid for both arms; comparator holds the same information; no proxy.
- Lineage: TEAM_BUDGET (harm at T-60; follow-up spent here), TEAM_USAGE_CAP (gate), MINUTES_V2 / MINUTES_HAZARD (minutes
  gains did not reach props). Guards carried: clip, integer grid, same-row comparator.
- Scores against: CRPS of the whole integer distribution, not a market line; no betting claim.

## Prior (for PREDICTIONS_LEDGER, written before any result)
P(G2 gate passes) 0.45. P(PASS at the floor | frozen) 0.08. P(display non-inferiority holds | frozen) 0.55. Expected pts
delta -0.001 (80% interval -0.004 to +0.003).

## Unstated details chosen now
Seed 0; 2,000 bootstrap resamples; rows ordered by (game_id, player_id) before any PIT; `p_OT` lookup and 27.8 fixed;
B computed once per team-game from the T-60 spread even when the T15 run is later.
