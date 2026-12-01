# DIST_RECAL: one honest forecast. Can the stored integer-grid distribution of production props be recalibrated so that every chance at any line, every band and every simulated joint is read from it and is honest? (pre-registration)

Status: **DRAFT, revision 0, written by the modeler Tue 2026-12-01 13:37-14:30 CST (clock read by `date`), branch
`agent/modeler-dist-recal` off main `abe0a94b`. Not frozen. No map fitted, no outcome read, no row scored. Not reviewed by the adversary.**
- **How it becomes the rule:** the main session commits `prereg(DIST_RECAL): <sha256>` of everything above `=== RESULTS BELOW ===`
  (`awk '/^=== RESULTS BELOW ===$/{exit} {print}' docs/prereg/DIST_RECAL.md | shasum -a 256`) after (1) LINE_CAL_LIVE's one look has
  returned a word (section 9), (2) Devin settles section 12, (3) a harness exists with the identity, planted-future and synthetic tests of
  section 7, and (4) an adversary pre-freeze read returns READY (a hard stop, BEST_PRACTICES 2026-10-12). The file is renamed
  `DIST_RECAL.md` in the freeze commit.
- **Origin:** Devin, 2026-12-01, through the main session: "every app screen reads numbers from one honest forecast". **Follows advice in
  part** (the CALIBRATION_EVERYWHERE plan and the 11-17 calibration program asked for whole-distribution calibration, item 3a), **and is
  partly against my evidence** (section 1: the market-free version of this idea has already lost once, T339). I flag that before drafting.
- **Prior work:** `docs/reviews/dist_recal_prior_work_2026-12-01.md` (what was tried, how it ended, what is closed).
- **Season labels:** `games.season`. Stage 1: 2023 (select) and 2024 (report), stored out-of-fold rows only. Stage 2a: season 2025, one
  logged touch, only on Devin's yes (section 5). Stage 2b: season 2026 live rows after LINE_CAL_LIVE's look. Nothing else.

## 0. Exposure (honest)
Seen by me before writing: every ledger row on calibration and spread (T136-T159, T339, T474, T477, T489-T497, T524), the CALIBRATED_GRID
results, the LADDER_CAL / CAL_BY_TIME drafts, and the headline of the 11-30 skill map (2026 RAW at consensus lines: lean hit 0.543 vs
stated 0.600, n 13,984 legs / 270 games, worse at high stated chances; a stat x side base-rate rule beats RAW on log loss). No CAL number
on any 2026 row; no LINE_CAL_LIVE window number. 2023 and 2024 are exposed several times (T339, T477, T491, T493, T494, T497), so
**stage 1 is selection only; a claim can only come from stage 2.** Season 2025 never loaded.

## 1. Why this rule looks the way it does (the evidence in five lines)
1. **Width is not the main problem.** Unconditionally the grid is nearly calibrated (80% coverage 0.77-0.79, T339; PIT q.10 0.10-0.13,
   T136-T159). Temperature and Platt on the whole grid made CRPS worse and moved the 70%+ bins by nothing (0.74 claimed, 0.56 realised,
   before and after; T339). Symmetric widening is about 0 on CRPS; lower-only widening -0.0027 pts (T474).
2. **The overconfidence sits at the book's line, and the line is information.** At a posted line, a confident claim means the model
   disagrees with the book, and the book is usually closer. A label-shuffled temperature beat every learned map at lines (T339): generic
   shrinkage, not learned calibration. Maps that use the book's line as an input passed: LINE_CALIBRATION (T493, z = line vs median),
   the rung map (T494, 92% of the gain is the book main line).
3. **The centre is low.** P(Y > book line) 0.479 vs P(Y > A0 median) 0.536 (T494); P(over) 4.3 pp low at the line (T477); a per-minutes
   fix of the median helped CRPS only -0.0021 and overshot two cells (T497).
4. **Tails are unstable.** Tail-only fixes over- and under-corrected in alternate seasons (T496); raw ladders are underconfident at 50-70%
   and overconfident at 80-90% (T491).
5. **Line-local maps make screens disagree.** LINE_CAL applied off the main line flattens the ladder ("56% for 18+, 44% for 32+",
   NEXT_SESSION 11-17); the 11-30 range panel drew bands from a calibrated curve that is flat outside its range (DECISIONS 11-30 14:30).

So the draft tests Devin's idea in the two forms the evidence allows, and the "simple" alternative beside them:
- **K, anchored distribution (my recommendation):** a location-scale map of each row's whole latent distribution, using the book's main
  point as information. One coherent pmf; every screen reads it.
- **M, market-free PIT/quantile recalibration by role x minutes cell:** Devin's literal idea, and the one follow-up CALIBRATED_GRID's kill
  clause allows ("one follow-up at most"). If it fails, market-free grid recalibration is closed for good.
- **P, Platt per stat x side at the line:** the simple alternative. Line-only (no bands, no joint), a comparator, never a candidate.

## 2. Hypotheses
- **H1 (K).** Recentring and rescaling each row's latent distribution toward the book's main point gives an integer pmf whose P(over) at the
  main line is honest by stat and side, whose ladder is honest within +-3 spreads, whose 19 quantiles cover at their nominal levels, and
  whose integer CRPS is no worse than RAW in any stat.
- **H2 (M).** The same honesty and no-harm conditions, without the book's line, from a per-(stat, role x minutes cell) PIT map.
- **Null.** Neither arm is honest at the line in every stat x side cell without CRPS harm; line honesty needs a line-local map (P or
  LINE_CAL), and the screens cannot all read one distribution.
- **Not claimed either way:** an edge. An anchored forecast is pulled toward the book by construction (section 10).

## 3. The object
**Rows (stage 1).** `reports/odds_history/model_rows_{2023,2024}.parquet`: production `props_context_residual` monthly-block out-of-fold
forecasts, played rows only (no DNP), 199-point integer grid `p_ge`, latent centre `c` and scale `s`, `starter10`, `min10`. These reproduce
production exactly (meta `a0_ok`, CRPS diff 0.0 for all 8 stat-seasons). Data version: the 2026-10-10 rows (commit a2e7609b); 2024 differs
from today's production by one data commit (d872dc7, 118 rows; T493-T496 note). **Lines:** `data/ops/model_clv_pairs/pairs_{2023,2024}.parquet`,
snapshot `t60`, x.5 lines, played legs. Anchor book = `consensus` main point (section 12.2, default), DraftKings and Pinnacle as labelled
rows.

**Cells (fixed now, from pre-tip fields only).** Role: starter iff `starter10` >= 0.5. Minutes band from `min10` (recent-minutes average):
`<15`, `15-25`, `>=25`. Five cells (starter `<15` has 7 / 15 rows a season and merges into starter `<25`): **B<15, B15, B25, S<25, S25.**
Live only (2b): minutes-uncertain iff served `p_play` < 0.9 (not stored historically; the OOF rows are played rows).

**Arms (all on the same rows, all scored on the same 199-point integer support).**
- **A0 RAW:** the stored pmf.
- **M (market-free PIT map).** Per stat x cell: the empirical CDF G of the randomised PIT of RAW over the fit window (row order game_id,
  player_id, stat; seed 0), isotonic, clipped to [0.5/199, 1 - 0.5/199]; recalibrated quantile q'(tau) = q_RAW(G^-1(tau)) on the continuous
  latent grid, then the production integer rounding. Identity for a cell with fewer than 1,000 fit rows (counted, section 7).
- **K (anchored location-scale).** On the continuous latent grid before integer rounding: q'(tau) = c + s (a + (q(tau) - c)/s * exp(b)),
  with a = a0[stat, cell] + a1[stat] zm and b = b0[stat, cell] + b1[stat] |zm|, zm = (anchor point - c)/s clipped to [-5, 5]. Rows with no
  anchor use a = a0, b = b0 (the anchor-free part of K is reported as K0; it is not a separate candidate). Fit by minimising mean integer
  CRPS over the fit window, ridge 1.0 on a1, b1 and on cell deviations from the stat mean; L-BFGS, tolerance 1e-9.
- **P (line-local Platt, comparator).** At the anchor line only: sigmoid(p0[stat, side] + p1[stat, side] logit RAW P(over)), side by RAW
  lean. No pmf, no bands, no joint.
- **L (LINE_CALIBRATION walk-forward, comparator).** The frozen LINE_CALIBRATION harness's own month-block fits (each 2024 month fit on
  2023 plus earlier 2024 months), DraftKings and Pinnacle main lines. Never the served map on its own fit rows.
- **Controls.** S-K and S-M: K and M fitted on within-date label-shuffled windows (K 20 shuffles each). B: base rate per stat x side
  (T493's C0; the skill map's dumb rule).

**Fit windows.** Walk-forward by calendar month; never by row; a game never straddles fit and score. 2023 (select): each month fit on
earlier 2023 months; identity at the stat level until the window holds >= 3,000 rows (Oct and Nov 2023 are identity; counted in section
7). 2024 (report): each month fit on all of 2023 plus earlier 2024 months. Weights 0.5 ** (age_days / 365).

## 4. Metrics, floors, CIs, multiplicity
All CIs: paired percentile bootstrap over **games** (B 2,000, seed 0); a date-clustered CI printed beside each line metric (same-night
line moves); the game CI binds. n (rows or legs, and games) printed with every number.

| id | metric | pass (per arm, per season) | family |
|---|---|---|---|
| **C1 line calibration by stat x side** | at the anchor main x.5 line: realised over rate minus mean stated P(over), in each of 8 cells (4 stats x RAW-lean side) | every cell's 95% CI inside [-0.03, +0.03] | intersection (no BH) |
| **C2 reliability by stated-chance bin** | lean-side realised minus stated, pooled over stats, bins [0.5, 0.6), [0.6, 0.7), [0.7, 1.0] per side | every bin's CI inside [-0.03, +0.03] | intersection |
| **C3 line Brier** | Brier(arm) - Brier(A0) at the anchor line, legs equally weighted | <= **-0.0015**, CI upper < 0, BH q < 0.05 | F2: {K, M, P} x 4 stats = 12 per season |
| **D1 integer CRPS no-harm** | CRPS(arm) - CRPS(A0), every row, per stat | point <= 0 and CI upper <= +0.001 in all 4 stats | intersection |
| **D2 integer CRPS gain (word only)** | same | <= **-0.005**, CI upper < 0, BH q < 0.05 | F1: {K, M} x 4 = 8 per season |
| **D3 PIT coverage** | randomised PIT (fixed order) coverage at the 19 stored levels 0.05..0.95, per stat | max abs(coverage - tau) <= 0.02 | intersection |
| **D4 ladder** | threshold-averaged Brier over every integer k within +-3 spreads of the anchor point (LADDER_CAL P1), arm - A0 | <= -0.0015, CI upper < 0 | intersection |
| **G1 control** | S-K, S-M: C3 pooled | the real arm beats its shuffled control by >= 0.0015 in 19 of 20 shuffles | guard |
| **G2 no loss to the tested map** | Brier(arm) - Brier(L) at DraftKings and Pinnacle main lines | point <= +0.0005 | guard |
| **G3 slices** | D1 and C1 by role (starter / bench) and minutes band (5 cells) | no slice x stat with CRPS CI lower > 0; no slice x side point gap beyond +-0.05 | guard |
| **G4 base rate** | Brier(arm) - Brier(B) pooled at the line | CI upper < 0 | guard |

Why these floors: -0.0015 Brier is LINE_CAL_LIVE's floor (the Brier value of a 4 pp bias near p 0.45), carried; +-0.03 is LINE_CAL_LIVE's
side band and LADDER_CAL's bin band; -0.005 CRPS is the project floor (reported as a word, not required, because the aim is honesty without
harm, and T339 showed maps that widen cost CRPS); +0.001 no-harm is a fifth of the floor. The top bin is [0.7, 1.0], not [0.8, 0.9]: 2024
holds 334 DraftKings legs at 0.8+ (half-width about 0.045, wider than the band), so 0.8+ is a label (section 6), never a pass check.

**Verdict words (per arm, per season).** HONEST_DIST: C1-C3, D1, D3, D4 and G1-G4 pass. HONEST_DIST_SHARPER: HONEST_DIST and D2.
LINE_ONLY: some arm's C1-C3 pass but D1, D3 or D4 fails (honest at lines, not as a distribution). NOT_FIXED: C3 fails.

**Selection (2023) and report (2024).** On 2023: if K is HONEST_DIST it is the candidate; else if M is, M is; else no candidate. P is
never a candidate (it is not a distribution); if only P passes, the stage-1 word is LINE_ONLY and the evidence favours line-local maps.
On 2024 the candidate must be HONEST_DIST again. Both seasons required. Everything else is a label.

## 5. Stages and seasons
- **Stage 1 (selection, 2023 select / 2024 report).** Runs only after LINE_CAL_LIVE's look has returned a word (section 9), as the
  maintainer's command. Fail: the rule closes at stage 1 (no 2025 touch, no live look).
- **Stage 2a (optional; one logged 2025 touch, Devin's choice 12.3, my default NO).** Only the selected arm, refit on all of 2023-24
  (`fit_through` 2025-06-30, map sha written before the run), scored on production's 2025-26 replay forecasts with t60 anchor lines from
  `odds_history`. Never-evaluated model (the map is new); inputs exposed at 2025 main lines (T480, REPLAY_2025_26), disclosed. The
  archivist logs the HOLDOUT_ACCESS_LOG row first; I never load 2025.
- **Stage 2b (the claim; live).** Production rows scored by `forward_scores` (played; DNP voided), season 2026, slates strictly after the
  later of: this rule's freeze, the stage-1 result, LINE_CAL_LIVE's look, and LINE_CAL_SIDE's look if one is frozen (section 9). Arms are
  computed offline at the look from stored forecasts (no live-path change). One look at the first settled date with >= 200 games with an
  anchored leg and >= 8,000 anchored legs; backstop 2027-03-31; real clock only; fewer than 150 games is INSUFFICIENT_DATA. Same checks;
  plus the live minutes-uncertainty slice (`p_play` < 0.9) in G3.
- **A display change needs HONEST_DIST at 2b** (and 2a not NOT_FIXED, if run), an adversary post-result attack, the replay oracle IDENTICAL
  on every frozen surface, and Devin's go.

## 6. Labels (reported, no pass word; n, games, game CI on every row)
S1 per stat x side x role x minutes cell C1 and D1; S2 lean bins [0.8, 0.9) and [0.9, 1.0] (thin; never a check); S3 DraftKings and
Pinnacle anchors in place of consensus; S4 K0 (anchor-free part of K) on rows with no anchor line; S5 PIT histograms and PIT sd (ideal
0.2887); S6 Brier decomposition (reliability, resolution, uncertainty) for A0, K, M, P, L; S7 month; S8 the same-player 2-leg joint with
the copula over K or M marginals vs over A0 (T525 setup), realised / stated (a check of the slip number, not a word); S9 zm knockout
(K with a1 = b1 = 0) to show how much is the book; S10 rows without any anchor: share and their K0 / M coverage.

## 7. Minimum-data gate (non-negotiable 8), counts only, measured Tue 2026-12-01 13:40-14:05 CST
Script: scratchpad `gate_counts.py` (DuckDB in-memory over the parquet files; selects no `y`, `minutes`, `over` or `status` value; `_dnp`
used only to count played legs). Output kept in the report, not committed.

| check | measured (2023 / 2024) | bar | pass |
|---|---|---|---|
| OOF rows per stat | 27,619 / 27,583 (1,318 / 1,315 games); seasons asserted 2023 / 2024 only | >= 20,000 | yes |
| cells per stat (full season) | B<15 6,367 / 6,333; B15 7,309 / 7,472; B25 1,676 / 1,721; S<25 1,454 / 1,470; S25 10,813 / 10,587 | >= 1,000 in the 2024 fit window (all of 2023 plus) | yes (smallest 1,454, S<25, at the first 2024 block) |
| 2023 walk-forward cells | months fit before reaching 1,000 rows: S25 Dec, B<15 Dec, B15 Dec, B25 Mar, S<25 Mar | identity until 1,000, counted | yes (B25, S<25 identity Oct-Feb in 2023: 58% and 61% of their 2023 rows; select-season weakness disclosed) |
| stat-level 2023 window | Oct 1,062 / Nov 4,522 rows per stat; >= 3,000 from the Dec block | identity before | yes (Oct-Nov identity, 20% of 2023 rows) |
| anchored legs, t60 x.5 played | consensus 62,999 / 68,544; DraftKings 53,247 / 53,752 (pts 14,354 / 15,882, reb 15,052 / 14,748, ast 9,650 / 10,574, fg3m 14,191 / 12,548); Pinnacle 35,146 / 37,528 | >= 2,000 per stat per fit window | yes |
| anchor coverage of OOF rows (any book) | pts 16,373 / 17,993; reb 16,268 / 17,595; ast 15,660 / 16,926; fg3m 14,698 / 16,030 distinct legs (53-65% of rows) | reported | n/a |
| C1 cells (DraftKings legs; consensus larger) | under-lean / over-lean: pts 10,170 / 4,184 and 10,812 / 5,070; reb 10,760 / 4,292 and 10,155 / 4,593; ast 6,940 / 2,710 and 7,285 / 3,289; fg3m 10,146 / 4,045 and 9,418 / 3,130 | half-width < 0.03 | yes: smallest cell 2,710 legs, half-width about 1.96 x sqrt(0.25 / 2,710) x sqrt(1.3) = 0.021 |
| C2 bins (DraftKings, pooled stats, 2024) | lean [0.5, 0.6) 33,880; [0.6, 0.7) 16,051; [0.7, 1.0] 3,821 (0.8+ only 334: label) | half-width < 0.03 | yes: [0.7, 1.0] about 0.015 |
| D1 / D2 power | CRPS CI half-widths on these rows from prior arms: location-scale maps (T339) about 0.0007; mixture-type shape changes (T136-T148) pts 0.0046, reb 0.0020, ast 0.0011, fg3m 0.0008 | D2 MDE at 80% power <= 0.005 | yes for reb / ast / fg3m; **pts borderline** (about 0.0066 if K moves rows like the mixture did); D2 is a word, not required |
| C3 power | T494 / LADDER_CAL arithmetic: Brier half-width about 0.0007 on about 1,300 games; per stat about 0.0014 | MDE <= 0.0015 per stat | yes pooled; per stat close (BH applied) |
| live 2b (borrowed, not re-measured) | DraftKings main legs 49 per game at t60, coverage 0.64 (LADDER_CAL gate, 11-17); consensus coverage not measured live | 200 games, 8,000 legs before the backstop | projected about early February 2027 if the window opens mid-December; **re-count with the harness `status` command before freeze** |
| A0 identity | harness check: K with a = b = 0 and M with G = identity reproduce A0's integer CRPS to 0.0 on all 8 stat-seasons | exact | to be measured by the harness |
| planted future | a label dated on or after a block start moves no fit; a positive control moves it | exact | to be measured by the harness |

**Capture audit (non-negotiable 8, second half).** Stored OOF forecasts exist for 2023-24 only. `data/history` (2019-21) holds box scores,
not forecasts: building 2021-22 OOF rows is a repairable gap (re-run the production OOF on the warm frame, as F1_WARM_WINDOW did; heavy,
maintainer's Mac, about an hour or more, not timed) that would help M's 2023 select step and the thin cells (B25, S<25); it cannot help K,
because stored prop lines start in 2023 (`odds_history`), and earlier prop lines are not free. The gate passes without the repair. Devin's
choice 12.5.

**Gate: PASS on counts for stage 1, with two open harness checks (identity, planted future) and the live re-count for 2b.**

## 8. Why these choices (what each protects against)
| choice | protects against |
|---|---|
| fitted only after LINE_CAL_LIVE's look | a second look at its legs; drafting the display around a map the live test may reject |
| K uses the book's main point | calling generic shrinkage "calibration" (T339's shuffled control won); ignoring the one input that fixed lines (T493, T494) |
| one location-scale family, fit on CRPS | a ladder that contradicts its own bands (line-local maps flatten off-line, 11-17); a map that is honest at one line and wrong elsewhere |
| M as the single market-free arm | spending CALIBRATED_GRID's one follow-up twice; variant chasing (no temperature, no Platt-on-grid, no window tuning) |
| cells from pre-tip `starter10`, `min10` only | slicing on realised minutes (an outcome) |
| walk-forward by month; L never on its own fit rows | scoring fitted rows; a flattered comparator |
| C1 by stat x side with side fixed by RAW | an average that hides the broken side (unders, T477) |
| D1 no-harm in every stat, D3 coverage | a map that buys line honesty by ruining the distribution the bands and dots are drawn from |
| shuffled controls G1, base rate G4 | a "calibration" that is only shrinkage toward 0.5 |
| G2 no loss to LINE_CAL | replacing a tested map with a worse one at the main line |
| top bin [0.7, 1.0], 0.8+ as a label | a check the data cannot pass (334 legs) |
| stage 1 selection only, the claim live | trusting a pass on seasons exposed six times |
| integer support for every arm | the T114-T118 artifact |

## 9. Interaction with LINE_CAL_LIVE (frozen bb064e7e, rule sha 8e492f33; one look due about 12-01 to 12-03)
This rule reads no 2026 row before LINE_CAL_LIVE's look; stage 1 reads no 2026 row at all; **no fit of any kind runs before the look's
verdict is committed.** By verdict:
- **TRANSPORTS.** LINE_CALIBRATION is honest live at Pinnacle's main line and, per its section 9, becomes the served main-line number. DIST_RECAL
  then competes with a passing map: G2 (no loss to L) binds as written, and a display switch at the main line needs DIST_RECAL's chance to
  agree with LINE_CAL within 0.01 on >= 95% of 2b legs (S-label measured at the look); otherwise the main line keeps LINE_CAL and the kink is
  disclosed (Devin's choice 12.4).
- **PARTIAL (a side fails).** LINE_CAL_SIDE is that rule's one reserved follow-up (Platt-family side term, forward on the next 200 games).
  Arm P here is a historical comparator only and is never run live. DIST_RECAL's 2b window opens after LINE_CAL_SIDE's look so the two rules
  never score the same legs; C1's side cells stay binding. If the failing slice is bench (P6), G3's role slice is reported first in the result.
- **NOT_TRANSPORTED.** The 2023-24 line map did not hold on live legs (drift or a serving mismatch; LINE_CAL_LIVE cannot tell which unless
  D0 ran). Every 2023-24-fit map, including K and M, inherits that risk. Consequences: (1) stage 1 still runs (it is selection); (2) before
  2b, the serving bridge is checked (`starter10` vs `starter_rate`, quartile source, line time; CAL_SERVING_CHECKS C1-C3); (3) 2a is not a
  substitute: only 2b can license a display change; (4) a live refit on 2026 legs is LINE_CAL_LIVE's own new-id question (no earlier than
  400 games) and is not this rule.
- **INSUFFICIENT_DATA** (fewer than 150 games at its backstop 2027-01-31). DIST_RECAL waits for that word; stage 1 does not run before it.

Other frozen rules: BEST_PRICE_FORWARD, GAME_SCRIPTS_FORWARD, FORWARD_PREREG_2026_27, FULL/AVG shadows and COMBO_STOCKS_SHADOW score served
numbers; nothing here changes a served number before 2b, so none of them is touched. LADDER_CAL (draft, not frozen) asks the ladder half of
this question with a threshold-wise map anchored on the DraftKings main line: Devin's choice 12.1.

## 10. Display consequence
Screens today: the book line chance (LINE_CAL at the DraftKings main line, else nothing); alt lines (rung_cal at or below the DK main line,
else "no checked chance at this line yet"); the range bands and the 20-dot plot (the RAW quantile grid, with filled dots matched to the
calibrated chance); the slip joint (in-browser Gaussian copula over calibrated marginals); Play 20 nights (the same simulation).
- **If K passes 2b (HONEST_DIST):** every one of those screens reads K's pmf: the chance at the posted line and at any alt line within +-3
  spreads of the anchor (outside: "no checked chance"), the bands and dots (quantiles of the same pmf, so the filled dots equal the chance by
  construction), the slip joint and Play 20 nights (copula over K marginals; S8 must not show a worse joint than today's, else the slip keeps
  today's marginals and says so). Props with no anchor line show K0 bands only and no chance, unless S4 shows K0 honest (then a new rule).
  **EV / edge screens (desk picks, "Edge after fees") keep RAW, labelled:** K is pulled toward the book, so an edge read from K against the
  same book is partly circular. Devin's choice 12.6.
- **If M passes 2b and K does not:** the same screens read M, including props with no line (M needs none). Unlikely (section 11).
- **If only P (or nothing) passes, or 2b fails:** no change. Chances only where LINE_CAL / rung_cal exist and LINE_CAL_LIVE allows them;
  bands from the RAW grid labelled "model range, not a checked chance"; "no checked chance at this line yet" elsewhere; Play 20 nights only on
  legs with a checked chance. If LINE_CAL_LIVE is also NOT_TRANSPORTED: no model chance anywhere, bands only, Pinnacle's price as the reference
  (LINE_CAL_LIVE section 9 proposal).

## 11. Kill criteria, reversal clause, priors
- **Stop unscored if:** any season other than 2023-24 enters stage 1; A0 identity fails; planted future moves a fit; LINE_CAL_LIVE has not
  returned a word; the anchor definition differs from the frozen text.
- **Kill:** no arm is HONEST_DIST on 2023: close. No new cells, no window tuning, no temperature or Platt on the grid, no other anchor.
  This is CALIBRATED_GRID's one follow-up: after it, market-free grid recalibration is closed whatever M does.
- **Reversal clause.** A pass (stage 1 or 2) is reversed by the post-result attack (re-derivation, second seed, drop the top five
  player-seasons, team clustering, zm knockout, shuffle), by a 2b result that is not HONEST_DIST, or by a production change to the grid (the
  map must be re-checked on rows of the new grid). A fail is reversed only by new pre-tip information under a new id (for example a T-30
  lineups-aware grid), never by a re-run of this one.
- **Priors (drafted for PREDICTIONS_LEDGER, not appended):** P(K HONEST_DIST in stage 1) 0.35; P(M HONEST_DIST in stage 1) 0.07; P(only
  P passes, LINE_ONLY) 0.35; P(K HONEST_DIST at 2b | stage 1 pass) 0.45. Expected K - A0 line Brier -0.004 (80% interval -0.007 to
  -0.0015); expected K - A0 integer CRPS pts -0.02 (80% -0.05 to 0.000), fg3m -0.004; expected M - A0 CRPS -0.001 (80% -0.003 to +0.001).
  Most likely failing check for K: D3 coverage or the C2 [0.7, 1.0] bin (T495, T496).

## 12. Devin's choices before freeze (defaults marked)
1. **LADDER_CAL and DIST_RECAL:** *default: fold LADDER_CAL into this rule* (K answers the ladder question with a coherent pmf; LADDER_CAL's
   P1 is D4 here). Alternative: keep both, freeze LADDER_CAL first, and drop D4 here.
2. **Anchor book:** *default consensus t60 main point* (53-65% of rows vs 35-58% for DraftKings). Alternative: DraftKings only (the tested
   lineage of T493 / T494).
3. **2025 touch (stage 2a):** *default no*; 2b is the claim. Alternative: one logged touch for the selected arm only.
4. **Main line after a pass if LINE_CAL also passes live:** *default K everywhere if within 0.01 on 95% of legs, else LINE_CAL at the main
   line with the kink disclosed.*
5. **Repair the 2021-22 OOF gap before stage 1:** *default no* (gate passes; it would help only M).
6. **EV screens:** *default keep RAW, labelled.* Alternative: K everywhere, with "anchored to the book" on edge panels.
7. **Keep M at all:** *default yes* (it is Devin's literal idea and closes T339's follow-up). Alternative: drop M; the rule tests K only.

## 13. Playbook check (docs/MODEL_PLAYBOOK.md)
Class: **quantile and distribution layer** over the production GBM residual grid, scored as a **count model** on integer support.
1. **Information or capacity?** K adds information (the book's main point, known before tip). M adds none: it is capacity, and its
   ancestors (T339, T474, T497) found about -0.001 to -0.003 CRPS and no movement in confident bins.
2. **Enough data?** K: 4 stats x (2 x 5 cell + 2) = 48 parameters on about 53,000-69,000 anchored legs and 110,000 rows a season. M: 20
   isotonic maps, the smallest cell 1,454 fit rows at 2024's first block; thin in 2023 (B25, S<25 identity until March).
3. **Valid test?** Integer support for every arm; walk-forward by month; comparators never on fitted rows; played rows only (the screens
   multiply by P(play) separately); pre-tip cells; game-clustered CIs. Weak points: 2023-24 exposed (selection only); the live minutes
   slice has no historical twin; the live grid is stored as 19 points (the harness must show the 19-point rebuild against the 199 grid on
   2024 rows before freeze, as LINE_CAL_LIVE did: 0.00022).
4. **Lineage.** T339 (grid temperature/Platt/isotonic: closed; M is its one follow-up), T474 (widening, descriptive), LOWER_TAIL
   T136-T159 (pts mixture passed), T497 (per-minutes median, partial), T493 (LINE_CAL), T494 (rung map; the book line is the gain), T491,
   T495, T496 (tails unstable), LADDER_CAL draft, combo mode (copula over banded LINE_CAL marginals, PIT sd 0.76-0.98). Guards carried:
   shuffled control (T339), base rate C0 (T493), no-loss to the tested map (LADDER_CAL), monotone ladder by construction.
5. **What it scores against.** Line Brier and calibration at the anchor line (stat x side, bins), integer CRPS and PIT coverage for the
   whole distribution, threshold-averaged Brier for the ladder; prices are not scored, no edge is claimed.

## 14. Commands
Harness not written. After the freeze: stage 1 on the Mac CPU, outside game windows, under `mkdir data/ops/heavy.lock` (retry 120 s, `rmdir`
in `finally`), progress per month block, small artifacts first. 2a additionally needs the archivist's committed HOLDOUT_ACCESS_LOG row and
Devin's yes. Exact commands are written with the harness and checked for scope (dry-run counts) before they are handed over.

=== RESULTS BELOW ===

(none)
