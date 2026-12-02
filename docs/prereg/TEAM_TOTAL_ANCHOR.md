# TEAM_TOTAL_ANCHOR: scale each team's player points to the market's implied team total (pre-registration DRAFT)

Status: **DRAFT, not frozen, nothing fitted.** Drafted by the modeler 2026-12-02 on branch `agent/modeler-minutes-align`.
The main session reads it with Devin and commits `prereg(TEAM_TOTAL_ANCHOR): <sha256>` before any fit.
Season labels are `games.season` (2023 = 2023-24 select, 2024 = 2024-25 report, 2025 = frozen holdout never loaded,
2026 = live forward log).
Advice or momentum: **follows Devin's goal** (team and player levels agree well enough to show both in the app);
Claude recommends it as a DISPLAY rule first, with the betting comparison kept on the un-anchored model.

## Why this rule exists
Part A of `docs/reviews/minutes_alignment_2026-12-02.md` (season 2026, forecasts and prices only): our players' expected
points summed per team minus the market's implied team total (consensus median across books at the t60 snapshot,
total/2 plus or minus spread/2) averages +2.3 points (n 506 team-games, 253 games; game-clustered 95% CI [+0.9, +3.7]);
the 10th to 90th percentile is -14.2 to +21.9; only 28.7% of team-games are within 5 points; correlation 0.35. The
derived team total matches the books' own team-total line to within 0.5 points (median 0.0). A price known before tip
is information; the app should not show a team at 112 while its players add to 130.

## Lineage
- GAME_MARKET_CONTEXT (T389-T414, frozen fd37a3f3): the T-60 spread and total as FEATURES of the props model (replace or
  add): CLOSED, null in both seasons. That is the main reason the prior below is low for a CRPS gain. This rule differs in
  kind: a constraint on the team sum, not a feature the trees may ignore.
- TEAM_BUDGET (T446-T449): a team-level constraint spread proportionally over players HARMED. The anchor is also a
  team-level factor; its harm mechanism (the excess sat with players who would not play) applies only partly, because
  the factor acts on expected points, which already include P(play).
- ODDS_HISTORY, MARKET_SHRINK, MARKET_PRIOR_RESIDUAL, MARKET_ANCHORED_PROPS: market-as-prior work on PLAYER lines; see
  their ledger rows. None used the team total.

## Hypothesis
H1 (display): anchoring does not make points forecasts worse (non-inferiority, margin +0.002 CRPS).
H2 (gain): anchoring lowers points integer CRPS by at least 0.005. H0: no change.

## Arms (one arm, one strength)
- **A0:** production context_residual points distribution, replayed as-of (the GAME_MARKET_CONTEXT harness reproduces A0
  to max |delta| 0.0 on 27,619 / 27,701 rows).
- **A1:** per team-game, `k = TT_mkt / sum_i (p_i x m_i)` over the players A0 forecasts (`m_i` the conditional mean,
  `p_i` production P(play) at the cutoff), clipped to [0.85, 1.15]; every player's points distribution scaled by `k` on the
  integer grid (TEAM_BUDGET's `scale_to_int`). Strength 1, no partial anchoring arm. Rebounds, assists and threes are NOT
  anchored: no market team number exists for them (none in the historical odds file or the live capture).
- **Price source, as-of:** history: `data/odds/odds_history.duckdb`, snapshot `t60`, markets `spreads` and `totals`,
  median point across books, `season <= 2024` in SQL. Live: `data/markets/market_asof.duckdb` `live_book_odds`, snapshot
  `t60`, the same median. A team-game without both lines keeps A0 (k = 1, intention to treat).

## Metric, floor, CI, multiplicity
- Population: played rows (minutes > 0), `n_prior >= 5`, the A0 rows of the GAME_MARKET_CONTEXT harness (same rows for
  both arms).
- Primary display test (2024): pts A1 minus A0, paired per row, integer CRPS; NON-INFERIOR iff the one-sided 95% upper
  bound < **+0.002** (game-clustered, 2,000 resamples, seed 0).
- Primary gain test (2024; m = 1, no BH needed): PASS iff delta <= **-0.005** and the one-sided upper bound < 0.
- 2023 (select season): there is nothing to select (one arm, fixed strength); 2023 is a sign check: a 2024 verdict
  stands only if the 2023 point delta has the same sign.
- Guards: |bias| <= 0.5; 80% coverage in [0.75, 0.85]; no pre-declared slice worse than +0.01.
- Placebo (must not pass): `TT_mkt` permuted across games within a date (derangement); its delta must be >= 0 with CI
  covering 0. If the placebo "improves", the gain is a level shift, not the price.
- Slices (fixed): favourite / underdog; |spread| > 10; teams with a usual starter out; role (starter / rotation / fringe).
- Market line check (secondary, descriptive): over/under log loss at DraftKings main lines, as GAME_MARKET_CONTEXT did;
  reported, never a gate.
- Forward 2026: the anchored row is logged as a shadow display row beside production and scored by the same paired
  CRPS on the live log; the market comparison (line log loss, CLV) is NEVER computed on the anchored row.

## The honest risk
The anchor imports the market's view into our forecast. Against the SAME market's player lines, an anchored model loses
whatever independent edge it had wherever player lines and the team total agree, and gains a spurious "agreement". So:
the anchored forecast is for the app's display only; every betting number stays on the un-anchored model; any ledger row
comparing an anchored forecast to a sportsbook line is invalid by construction.

## Minimum-data gate (non-negotiable 8; measured 2026-12-02, no outcome read)
- G1 coverage (measured, `research/scratch/minutes_align_part_a.py`): t60 totals in the historical file for 1,318 of
  1,318 games in 2023 and 1,315 of 1,320 in 2024; t60 spreads for 3,953 games over 2022-2024. Live 2026: 253 of 322
  games have a t60 consensus (78.6%); where the 69 missing games sit (dates, books) was not audited here.
- G2 power (not measured here; from the lineage): GAME_MARKET_CONTEXT's pts CI half-widths were about 0.0031 (2023) and
  0.0025 (2024) on the same rows. A non-inferiority margin of +0.002 passes only if the true delta is below about
  -0.0005. Live 2026 (forecasts and prices only, n 506 team-games): k has sd 0.140 unclipped, 0.095 after the clip,
  10th-90th percentile 0.84 to 1.14, and 20.2% of team-games hit the clip: far from inert live, and the clip binds
  often. **Before freezing**, the same label-free spread on 2023 forecasts and prices must be measured; if sd(k) < 0.03
  there the arm is nearly inert and the rule is dropped as uninformative.
- G3 missing-price audit: the share of team-games without a price by month and by realised-minutes bucket of their
  players must differ by <= 2 pp (the NULL-pattern lesson); measured before freeze.

## What each choice protects against
- One strength, no tuning: no selection. Clip [0.85, 1.15]: one bad line cannot move a player 30%.
- Same rows, same integer grid: the support artifact. Placebo by date: a level shift posing as information.
- Betting kept on the un-anchored model: circular edge.

## Kill criteria
Non-inferiority fails in 2024 (upper bound >= +0.002): not shown in the app; closed. Placebo passes: invalid, closed.
sd(k) < 0.03 before freeze: drop.

## 2025
Never. If it passes in 2024 and Devin wants the display row promoted, the live log is the venue, not the holdout.

## Playbook check
- Class: a constraint layer (multiplicative factor) on gradient-boosted trees' distributions.
- Information or capacity? Information: a pre-tip price. But GAME_MARKET_CONTEXT found the same price added nothing as a
  feature, so most of it is already in the model.
- Enough data? No training. Power from two full seasons of rows.
- Valid test? Real T-60 snapshots; same rows; integer grid; placebo by date; no 2025.
- Lineage: GAME_MARKET_CONTEXT (null), TEAM_BUDGET (harm by a team factor). Guards carried: clip, same rows.
- Scores against: CRPS only; the market comparison is excluded by design.

## Prior (for PREDICTIONS_LEDGER, before any result)
P(display non-inferiority holds in 2024) 0.55. P(gain PASS at -0.005) 0.07. Expected pts delta -0.0005 (80% interval
-0.004 to +0.004).

## Unstated details chosen now
Seed 0; median across books, not mean; the home spread sign as stored (negative = home favoured); `p_i` the production
P(play) at the T-60 cutoff, not R19; rows ordered by (game_id, player_id).
