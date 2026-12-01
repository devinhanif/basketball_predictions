# DIST_RECAL: one honest forecast. Can the stored integer-grid distribution of production props be recalibrated so that every chance at any line, every band and every simulated joint is read from it and is honest? (pre-registration)

> **PARKED 2026-12-01 (Devin). Not frozen; nothing fitted.**
> State: rule text rev 2 (block sha256 acb023b7, commit ecae6fc1); harness commit 0969b39a. Its before-freeze checklist: F1, F7 and F8
> pass; F2, F3, F4, F5, F6 and F9 fail (docs/reviews/dist_recal_harness_2026-12-01.md).
> Rev 3 was planned and NOT applied (five changes):
> - a smooth fit objective for K (continuous pinball before rounding);
> - the 199-point common grid;
> - 2023-24 OOF rows regenerated on today's data, with the comparators L and R settled;
> - a total ORDER BY in the sizing script;
> - batched fits for G1.
> Un-parks on: LINE_CAL_LIVE's verdict, and whether extending the existing line map to Pinnacle lines (LINE_CAL_LIVE section 9) covers
> most of the props that show no checked chance today.

Status: **DRAFT, revision 2. Not frozen. No map fitted, no outcome read, no row scored.** Branch `agent/modeler-dist-recal`.
- Revision 0: commit `978c0d4c`, committer time 2026-12-01 13:39:58 CST (read with `git log`). Its "written at" times were not clock
  readings and are withdrawn (review M9).
- Revision 1: written after the rev 0 commit (13:39:58 CST); `date` read Tue Dec 1 13:59:24 CST 2026 during the writing; first committed in 42621baf at 14:01:41 CST (commit times are the authoritative stamps). It applies the adversary
  pre-freeze read NOT_READY (`docs/reviews/dist_recal_prefreeze_2026-12-01.md` on `agent/adversary-dist-recal-prefreeze`, bc3c4f95): B1,
  M1-M9 and S1-S6 (what was taken and how: section 15).
- Revision 2: written after the rev 1 commits (last 7393df29, 14:01:57 CST); `date` read Tue Dec 1 14:12:31 CST 2026 during its writing; its
  commit time is the authoritative stamp. It applies the second pre-freeze read READY_WITH_CHANGES
  (`docs/reviews/dist_recal_prefreeze2_2026-12-01.md`, ed8c1de7): R1-R7 as written and the SHOULDs R8-R10 (section 15). No third full
  read: the main session checks this diff against R1-R10. LINE_CAL_LIVE's look had not run when rev 2 was written.
- **Freeze order (M8).** Revision 1 is committed before LINE_CAL_LIVE's `run` executes (at 13:59 CST its run had not happened: no result
  commit on main). The freeze may happen before or after that look; **no fit of any kind runs before LINE_CAL_LIVE's word is committed**
  (a run condition, not a freeze condition). If the freeze commit comes after the look, it lists which LINE_CAL_LIVE numbers its author saw,
  and any section edited after seeing them gets a fresh adversary read.
- **How it becomes the rule:** the main session commits the freeze as `prereg(DIST_RECAL): <sha256>` of everything above
  `=== RESULTS BELOW ===` (`awk '/^=== RESULTS BELOW ===$/{exit} {print}' docs/prereg/DIST_RECAL.md | shasum -a 256`), renaming the file to
  `DIST_RECAL.md`, after (1) every item of the before-freeze checklist (section 16) exists and passes, and (2) the main session has
  checked rev 2 against R1-R10 of the second pre-freeze read (READY_WITH_CHANGES; a hard stop).
- **Origin:** Devin, 2026-12-01: "every app screen reads numbers from one honest forecast". Follows advice in part (calibration program item
  3a); partly against my evidence (the market-free form lost once, T339), flagged before drafting.
- **Prior work:** `docs/reviews/dist_recal_prior_work_2026-12-01.md`.

## Devin's choices (all five CONFIRMED by Devin 2026-12-01, "yes" to each, relayed by the coordinator)
| # | choice | setting | status |
|---|---|---|---|
| 1 | where the claim comes from | a **pooled live claim at 200 games** (stage 2); **no 2025 touch**; per-stat and per-stat x side cells are labels at stage 2 | CONFIRMED by Devin 2026-12-01 |
| 2 | arm M | **per stat** (no cells; honours T339's "no per-tier maps") | CONFIRMED by Devin 2026-12-01 |
| 3 | edge screens | **keep RAW, labelled**; plus "anchored to the books' line; not an edge" wherever a K chance sits beside a price (alt lines, slip, Play 20 nights); label S11 | CONFIRMED by Devin 2026-12-01 |
| 4 | anchor book list | **sportsbooks only** (the frozen 2023-24 list, section 3) | CONFIRMED by Devin 2026-12-01 |
| 5 | LADDER_CAL | **folded in**, with guard G2b | CONFIRMED by Devin 2026-12-01 |
| 6 | per-stat guard at stage 2 (R8) | **G6: every stat x side point gap within +-0.06** at the 200-game look; blocks a pooled pass that hides opposite-direction per-stat drift; the claim stays pooled | ASSUMED, pending Devin (the main session recommends it and will ask him) |

## 0. Exposure (honest)
Seen by me: every ledger row on calibration and spread (T136-T159, T339, T474, T477, T489-T497, T524), the CALIBRATED_GRID results, the
LADDER_CAL / CAL_BY_TIME drafts, the headline of the 11-30 skill map (2026 RAW at consensus lines: lean hit 0.543 vs stated 0.600, n 13,984
legs / 270 games), the pre-freeze review, and the key list of one live forecast payload (no outcome). No CAL number on any 2026 row; no
LINE_CAL_LIVE window number. 2023-24 are exposed several times, so **stage 1 is selection only; the claim is stage 2.** Season 2025 never
loaded and never touched by this rule.

## 1. Why this rule looks the way it does
1. **Width is not the main problem.** The grid is nearly calibrated overall (80% coverage 0.77-0.79, T339). Temperature and Platt on the
   grid made CRPS worse and moved the 70%+ bins by nothing (T339); symmetric widening about 0 (T474).
2. **The overconfidence sits at the book's line, and the line is information.** A label-shuffled temperature beat every learned map at
   lines (T339). Maps using the book's line passed (T493; T494, 92% of the gain is the main line).
3. **The centre is low** (P(Y > line) 0.479 vs P(Y > median) 0.536, T494; P(over) 4.3 pp low, T477).
4. **Tails do not stay fixed** (T491, T495, T496).
5. **Line-local maps make screens disagree** (flat ladder off the main line, NEXT_SESSION 11-17; bands vs chances, DECISIONS 11-30 14:30).

Arms: **K**, an anchored location-scale distribution (recommended; the win must come from the book's line, guard G5); **M**, a per-stat
market-free PIT/quantile map (Devin's literal idea; CALIBRATED_GRID's one follow-up); **P**, Platt per stat x side at the line (comparator,
never a candidate).

## 2. Hypotheses
- **H1 (K).** Recentring and rescaling each row's latent distribution toward the sportsbook consensus main point gives an integer pmf that
  is honest at the line by side and by stated-chance bin, honest along the ladder, covers at its 19 quantile levels, does no CRPS harm in
  any stat, and gets its line gain from the anchor (not from per-cell location).
- **H2 (M).** The same honesty and no-harm conditions from a per-stat PIT map, with no market input.
- **Null.** Neither arm is honest without harm; only a line-local map (P or LINE_CAL) is honest at the line.
- **Not claimed:** an edge. K leans toward the book by construction (section 10).

## 3. The object (fixed for history and live alike)
**Forecast grid (M6).** The common object is the 19-point continuous quantile grid `q_grid` at tau = 0.05, 0.10, ..., 0.95.
- History: rebuilt from the OOF rows' `c`, `s` with production's `zq_to_quantiles` at the 19 levels (as LINE_CALIBRATION built its fit legs).
- Live: the stored `q_grid` of the forecast row (present in every `props_context_residual` payload read; the harness counts coverage).
  **Function equality (R6):** a label-free harness line shows that the live `q_grid` is produced by the same function of (c, s) as the
  history rebuild (`zq_to_quantiles` at the 19 levels): the code path that writes the live payload is read and named, and on 2024 OOF rows
  that path and the rebuild agree to 1e-9; stop on fail.
- 199-point quantile function: monotone piecewise-linear interpolation in tau through the 19 points, linear extrapolation of the end
  segments to tau = 0.5/199 and 1 - 0.5/199, floor 0, then production's `to_integer_support` (`nba/props/context_residual.py:65`).
- **A0'** = that rebuild with no map. Every arm is compared with A0' (so the rebuild error cannot favour an arm). The stored grid A0 is a
  label. **Rebuild bar (R5):** on 2024 OOF rows, |P_A0'(Y >= k) - P_A0(Y >= k)| <= 0.002 on >= 99% of (row, k) pairs, separately for
  (i) the anchor line, (ii) every integer k within +-3 s* of the anchor, and (iii) every R rung row (the rung's k); stop if any of the three
  fails. Label-free.
- **Centre and scale for K:** c* = q_grid at 0.50; s* = max((q_0.85 - q_0.15) / 2.073, 0.5). From the grid only, identical in fit and
  live; the model's internal components are never used.

**Rows.** Stage 1: `reports/odds_history/model_rows_{2023,2024}.parquet` (production monthly-block OOF forecasts, played rows; data version
of 2026-10-10, commit a2e7609b). Stage 2: the latest `props_context_residual` row with `made_at < tipoff` (the `forward_scores`
convention, m3), played, scored; the count of rows whose latest `made_at` is after the anchor's `received_at` is reported.

**Anchor (M2).** `research/eval/odds_history_eval.consensus_rows` applied to t60 quotes, over the frozen sportsbook list: fanduel,
draftkings, betonlineag, mybookieag, williamhill_us, betrivers, betmgm, bovada, pinnacle, fanatics, unibet_us, pointsbetus, barstool,
wynnbet. Excluded always: prophetx, novig, polymarket, kalshi, betopenly, circasports. History: the `odds_history` t60 snapshot; the
2023-24 consensus is rebuilt with this list (2024 holds novig / prophetx / betopenly quotes) and the harness prints how many anchors change
against the stored pairs. Live: `live_book_odds` snapshot `t60`, newest quote per (book, side, point) with `received_at < tipoff`. x.5
points only. **Stop unscored if the live construction differs from this text.** DraftKings and Pinnacle main lines are labels (S3) and the
books of the comparators.

**Cells (pre-tip only).** Role: starter iff `starter10` >= 0.5. Minutes band from `min10`: `<15`, `15-25`, `>=25`. Five cells B<15, B15,
B25, S<25, S25 (starter <15 merges into S<25). `starter10`, `min10` come from `nba.props.context_residual.build_features` (exponentially
weighted, half-life 10 played games, box scores strictly before the game date), the function the OOF rows came from; at stage 2 recomputed
from `player_game_stats` as of the slate date, never `starter_rate` (12.80% flip, LINE_CAL_LIVE section 0). Harness check: the recompute
equals the stored OOF `min10`, `starter10` on 2024 to an absolute tolerance of 1e-9 on every row (R6); stop on fail. Live only: minutes-uncertain iff served `p_play` < 0.9.

**Arms (same rows, same 199-point integer support).**
- **A0'** as above.
- **M (per stat, market-free).** Empirical CDF G of the randomised PIT of A0' over the fit window per stat (row order game_id, player_id,
  stat; seed 0), isotonic, clipped to [0.5/199, 1 - 0.5/199]; q'(tau) = q_A0'(G^-1(tau)), then the integer rounding.
- **K (anchored location-scale).** q'(tau) = c* + a s* + exp(b) (q(tau) - c*), a = a0[stat, cell] + a1[stat] zm, b = b0[stat, cell] +
  b1[stat] |zm|, zm = (anchor - c*)/s* clipped to [-5, 5]. Rows without an anchor use a = a0, b = b0 (K0: bands only, never a chance).
  Fit: minimise mean integer CRPS over the fit window; ridge 1.0 on a1, b1 and on cell deviations from the stat mean; L-BFGS, tol 1e-9.
  Monotone in k by construction (exp(b) > 0); G-mono is counted and must be 0.
- **K_noz (knockout for G5).** K with a1 = b1 = 0, fit the same way.
- **P (comparator).** At the anchor line: sigmoid(p0[stat, side] + p1[stat, side] logit P_A0'(over)), side by A0' lean. Line only.
- **L (comparator).** LINE_CALIBRATION's own walk-forward month-block fits at DraftKings and Pinnacle main lines (never the served map on
  its fit rows). **R (comparator).** T494's walk-forward `CAL_rung` at DraftKings alt rungs, from `reports/alt_rung_cal/arrays_draftkings.npz`,
  **pinned (R3):** sha256 `7ce95b51ef3681bd5563067326042ba6d84e695490ff578d09cc5ef5f0960f30`, 134,462 rows (2023: 36,145; 2024: 98,317),
  seasons 2023-24 only (verified by the modeler with `shasum -a 256` and a key/shape read, no outcome column, 2026-12-01). The file is
  **untracked in git** (9,383,850 bytes; not ignored); the pinned copy lives in git at that same path, added by the main session in the
  freeze commit. The harness refuses to run if the sha256, the row count or the season set differs. G2b is scored only on the R rows whose
  (game, player, stat) has a sportsbook-consensus anchor under section 3; the dropped rows are counted and printed.
- **B (base rate).** Per stat x side over the fit window.

**Fit windows.** Walk-forward by calendar month; a game never straddles fit and score. 2023: each month fit on earlier 2023 months;
identity at the stat level until the window holds >= 3,000 rows (Oct-Nov 2023 identity, 20% of 2023 rows); K cell deviations shrink to
the stat mean (no cell identity needed). 2024: each month fit on 2023 plus earlier 2024 months. Weight 0.5 ** (days before the scored
block's first day / 365) (m1). Stage 2 uses one map per arm fit on all of 2023-24, written with its sha before the window opens.

## 4. Checks: what each covers, at each stage (S3)
CIs: paired percentile bootstrap over **games** (B 2,000, seed 0); date-clustered CI printed beside line metrics; the game CI binds. n
(legs or rows, and games) with every number. "Pooled" = all four stats together, legs equally weighted.

| id | metric | stage 1 (each of 2023, 2024) | stage 2 (200-game look) | P(pass given a calibrated arm), section 7 |
|---|---|---|---|---|
| **C1** line calibration | over rate minus mean stated P(over) at the anchor, side by A0' lean | per stat x side (8 cells): 95% CI inside [-0.03, +0.03] | **pooled by side** (2 cells): point within +-0.03 and 95% CI inside [-0.035, +0.035]; per stat x side = label | 0.925 / 0.945; 2b 0.98 |
| **C2** reliability | lean-side realised minus stated, bins of the arm's own lean-side chance [0.5, 0.6), [0.6, 0.7), [0.7, 1.0], **pooled over sides and stats** | 95% CI inside [-0.03, +0.03] per bin | point within +-0.03 per bin | 1.00 / 1.00; 2b 0.96 |
| **C3** line Brier | Brier(arm) - Brier(A0') at the anchor | pooled: <= -0.0015, CI upper < 0; per stat BH (F2) = label | pooled: <= -0.0015, CI upper < 0 | superiority (power, section 7) |
| **D1** CRPS no-harm (S1) | integer CRPS(arm) - CRPS(A0'), every row | per stat: 99% CI lower <= 0 (no stat shows harm) | same, all played production rows | about 0.98 (analytic) |
| **D2** CRPS gain (word only) | same | <= -0.005, CI upper < 0, BH q < 0.05 (F1) | label | n/a (not required) |
| **D3** PIT coverage | randomised PIT coverage at the 19 levels, per stat | max abs(coverage - tau) <= 0.02 | max abs(coverage - tau) <= **0.03** | 1.00 / 1.00; 2b 0.9975 |
| **D4** ladder | threshold-averaged Brier over every integer k within +-3 s* of the anchor, arm - A0' | pooled: <= -0.0015, CI upper < 0 | pooled: same | superiority |
| **G1** shuffle (M3, R1), K only | C3 pooled of K minus each S-K; S-K = K refit, same walk-forward months, on u = (y - c*)/s* shuffled within (date, stat); exactly 50 shuffles, seeds 1-50; every S-K scored on the **real** y at the anchor; one null per season, each on its own season | real K beats its season's null mean by >= 2 null sd and by >= 0.0015, each season | not run | procedure frozen, numbers after (section 7) |
| **G2** no loss to L | Brier(arm) - Brier(L), DK and Pinnacle main lines | point <= +0.001 and CI lower <= 0 | label | about 0.94 (analytic); re-measured under R2 |
| **G2b** no loss to R (M7) | Brier(K) - Brier(R), DK alt rungs at or below the main line with raw >= 0.5 (T494's support) | point <= +0.001 and CI lower <= 0, scored only on R rows with a sportsbook-consensus anchor (dropped rows counted); **binds the alt-line screen only (R4): not required for HONEST_DIST; a fail keeps `rung_cal` on alt lines** | label (no live DK alt rungs scored here) | about 0.94 (analytic); re-measured under R2 |
| **G3** slices | over rate minus stated at the anchor | per cell x side, **pooled over stats** (10 slices): point within +-0.05 | per role x side (4): point within +-0.05; cell x side = label | 0.95 / 0.975; 2b 1.00 |
| **G4** base rate (S5) | Brier(arm) - Brier(B), pooled at the line | CI upper < 0 | point <= 0 | superiority |
| **G5** information (M4), K only | C3 pooled, K - K_noz | <= -0.0015, CI upper < 0, both seasons | label | superiority |
| **G6** per-stat drift (R8; choice 6, ASSUMED, pending Devin) | over rate minus stated at the anchor, per stat x side (8 cells) | n/a (C1 per stat x side is stricter) | every cell's point within +-0.06 | 1.000 (reviewer, 300 draws); RAW-like 0.000; opposite-direction per-stat drift (+-4.5 pp) passes 0.313 |

**Sizing rule (B1, M1).** Every equivalence check (C1, C2, D1, D3, G2, G2b, G3) has P(pass | a perfectly calibrated arm) >= 0.90 in the
frozen table of section 7. Before any arm's outcome is scored, the harness recomputes C2's bins from **the arm's own stated chances**
(label-free; K is pulled toward the book, so its [0.7, 1.0] bin will be thinner than A0's) and re-runs the section-7 simulation for those
bins **with 400 draws, seed 0, and the section-7 sizing script carried verbatim into the harness (its sha256 recorded in the freeze commit;
the scratch copy that produced the table is sha256 `db503a24...`)** (R6); a bin below 0.90 becomes a label, by that count alone.
**Guard sizing (R2):** each guard's contrast SE and P(pass | calibrated) (G2, G2b, G3, G6, D1) are measured under synthetic outcomes
y ~ Bernoulli(the arm's own stated P) on the real legs and games, 400 draws, seed 0, before any outcome of that arm is scored. **Real
outcomes are never used to set a bar.** A guard below 0.90 is INVALID-if-failed. **A fail in any check whose P(pass | calibrated) was below 0.90 in the frozen
table, or in its pre-scoring re-run, is INVALID, not NULL, and closes nothing.**

**Verdict words (applied in this order; every combination of binding failures maps to one word, R4).** Binding checks: stage 1 C1, C2,
C3, D1, D3, D4, G1 (K), G2, G3, G4, G5 (K); stage 2 C1, C2, C3, D1, D3, D4, G3, G4, G6 (if Devin keeps it). G2b is never binding for a
verdict (alt-line screen only).
1. INVALID: a failed check had P(pass | calibrated) < 0.90 in the frozen table or its pre-scoring re-run, or G1's positive control passed
   (then the rule stops). Closes nothing.
2. NOT_FIXED: C3 fails.
3. LINE_ONLY: C1, C2 and C3 pass and D1, D3 or D4 fails; or (K) G5 fails ("LINE_ONLY via K0"). No display change.
4. NOT_HONEST: any other binding failure (for example G1, G2, G3, G4 or G6 failing while C1-C3 pass). No display change.
5. HONEST_DIST: every binding check passes. HONEST_DIST_SHARPER: HONEST_DIST and D2 (stage 1 only).

**Selection (2023) and report (2024).** On 2023: K is the candidate if HONEST_DIST; else M if HONEST_DIST; else none. P is never a
candidate (if only P passes: LINE_ONLY, the evidence favours line-local maps). On 2024 the candidate must be HONEST_DIST again.

**Families.** F1 (D2): {K, M} x 4 stats = 8 per season. F2 (C3 per stat, labels): {K, M, P} x 4 = 12 per season. At stage 2 the only
superiority tests are C3 and D4 pooled for the one candidate, plus G4 point: one family of 2, BH applied. Guards and comparators are not
tests.

## 5. Stages and seasons
- **Stage 1 (selection; 2023 select, 2024 report).** Runs only after LINE_CAL_LIVE's word is committed, as the maintainer's command. Fail:
  the rule closes at stage 1 (unless INVALID). No 2025 touch at any stage (choice 1).
- **Stage 2 (the claim; live).** Window (m2): slate dates strictly after the latest of LINE_CAL_LIVE's D, LINE_CAL_LIVE's run date, this
  rule's freeze date, and the stage-1 result date (and LINE_CAL_SIDE's D and run date, if that rule is frozen). One look at the first
  settled date with >= 200 games carrying an anchored leg and >= 8,000 anchored legs (the 200 games bind; about 160 games carry 8,000
  legs); backstop 2027-03-31; real clock only; fewer than 150 games is INSUFFICIENT_DATA. Arms are computed offline at the look from
  stored forecasts and t60 quotes (no live-path change).
- **Calendar (m4).** About 50 sportsbook-consensus legs per game and 6.85 games per slate date (the reviewer's live count, 185 games,
  27 slates) put 200 games about 29 slate dates after the window opens: **about mid-January 2027** if it opens mid-December.
- **Until then the screens do not change** (section 10, "no change").
- **Cost of choice 1 (R8):** a pooled stage-2 pass does not certify any single stat's chance. Per-stat errors in opposite directions can
  cancel in the pooled checks (a +-4.5 pp split passes pooled C1 and C2 about 97% of the time); G6 blocks most such splits (it passes one
  31% of the time) without making the claim per stat.
- A display change needs HONEST_DIST at stage 2, the post-result attack, the replay oracle IDENTICAL on every frozen surface, and Devin's go.

## 6. Labels (reported, no pass word; n, games, game CI on every row)
S1 per stat x side x role x cell C1 and D1; S2 lean bins [0.8, 0.9) and [0.9, 1.0]; S3 DraftKings and Pinnacle anchors; S4 K0 on rows with
no anchor; S5 PIT histograms and PIT sd (ideal 0.2887); S6 Brier decomposition (A0', K, M, P, L, B); S7 month; S8 same-player 2-leg joint
under the copula with K or M marginals vs A0' (T525 set-up); S9 the stage-2 G5 contrast, and at both stages the a1-only (a1 = 0, b1 kept) and b1-only (b1 = 0, a1 kept) knockouts (R9); S10 rows without an anchor and their share; **S11
(S2): Brier at the anchor line of K and of A0' minus the de-vigged anchor price (sportsbook consensus), so the share of K that is the book
is published**; S12 anchor presence by played / DNP and by `p_play` < 0.9 (pulled lines mark questionable players); S13 stage-2 agreement
(R7): K's P(over) at the Pinnacle t60 main x.5 line against LINE_CAL computed by LINE_CAL_LIVE's pinned function (`CalMap.apply` at the
freeze commit bb064e7e, map sha 443743a1, bench term exactly as served) on the same legs, legs where both exist; agreement = |diff| <= 0.01
on >= 95% of them.

## 7. Minimum-data gate and sizing (non-negotiable 8), forecasts and counts only
**Counts, measured on Tue 2026-12-01 during rev 0, before its commit at 13:39:58 CST (no clock reading was taken at the time)**, script `gate_counts.py` (scratchpad; no `y`,
`minutes`, `over`, `status` value selected; `_dnp` only to keep played legs):

| check | measured (2023 / 2024) | bar | pass |
|---|---|---|---|
| OOF rows per stat | 27,619 / 27,583 (1,318 / 1,315 games); seasons 2023 / 2024 only | >= 20,000 | yes |
| cells per stat (full season) | B<15 6,367 / 6,333; B15 7,309 / 7,472; B25 1,676 / 1,721; S<25 1,454 / 1,470; S25 10,813 / 10,587 | K cells shrink to the stat mean; reported | yes |
| stat-level 2023 window | Oct 1,062, Nov 4,522 rows per stat; >= 3,000 from December | identity before | yes (20% identity) |
| anchored legs (stored consensus, t60 x.5 played) | 62,999 / 68,544 legs; DraftKings 53,247 / 53,752; Pinnacle 35,146 / 37,528 | >= 2,000 per stat per window | yes (rebuild with the frozen list re-counts) |
| live anchored legs (reviewer, sportsbook list, 10-30..11-30) | 9,162 legs / 185 games (pts 2,550, reb 2,442, ast 2,058, fg3m 2,112) | 200 games, 8,000 legs before backstop | yes (about mid-January) |

**Sizing, the reviewer's way** (B1): truth = A0's stated P(over) at the stored consensus line, outcomes **simulated** (Bernoulli), 400 draws,
game-cluster-robust SE, the real legs and games; stage 2 proxied by 200 (and 300, 400) random 2024 games, new games each draw. Smallest
cells counted per side. Script `sizing_rev1.py` (scratchpad), run Tue 2026-12-01 between 13:39:58 and 13:59:24 CST (the rev 0 commit and the next clock reading), exit 0; selects only game_id,
player_id, stat, p_model, starter10, min10.

| check as frozen | smallest cell (legs) | P(pass given calibrated) 2023 / 2024 | stage 2 at 200 games (legs about 10,400) | bar 0.90 |
|---|---|---|---|---|
| C1 per stat x side, CI inside +-0.03 | over-lean fg3m 4,159 / 4,444 | 0.925 / 0.945 | not used (per-stat CI-inside at 200 games: reviewer 0.000 pass) | yes |
| C1 pooled by side, point +-0.03 and CI inside +-0.035 | over-lean min 3,126 (200 games) | n/a | 0.98 (CI +-0.03 alone: 0.895, fails the bar; point alone 1.00) | yes |
| C2 bins pooled over sides and stats, CI inside +-0.03 | [0.7, 1.0] 5,951 / 6,045 | 1.00 / 1.00 | n/a | yes |
| C2 per side (rev 0), CI inside +-0.03 | over-lean [0.7, 1.0] 1,136 / 1,440 | 0.30 / 0.56 | n/a | **no: dropped** |
| C2 pooled, point +-0.03 | as above | n/a | 0.96 (CI inside: 0.12, dropped) | yes |
| G3 cell x side pooled over stats, point +-0.05 | B<15 over-lean 347 / 438 | 0.95 / 0.975 | 0.47 (label at stage 2) | yes (stage 1) |
| G3 role x side, point +-0.05 | bench over-lean 6,465 / 7,539 | 1.00 / 1.00 | 1.00 | yes |
| D3 max abs(cov - tau) <= 0.02 per stat | 27,583 rows per stat | 1.00 / 1.00 | 0.85 (fails the bar) | yes (stage 1) |
| D3 max abs(cov - tau) <= 0.03 per stat | about 4,000 rows per stat in 200 games | n/a | 0.9975 | yes |
| C1 per stat x side, point +-0.05 (label) | n/a | n/a | 0.98 | label |
| G6 per stat x side, point +-0.06 (R8) | n/a | n/a | 1.000 (reviewer's sizing2.py, 300 draws) | yes |

**D3 with within-game correlation (R10).** Script `d3_corr.py` (scratchpad, sha256 `a09024c4...`; reads only game_id and stat of the 2024
OOF rows; no forecast value and no outcome is needed, because a calibrated arm's randomised PIT is uniform), run Tue 2026-12-01 before
14:12:31 CST, exit 0. Within-game dependence imposed by an equicorrelated Gaussian copula per (game, stat), correlation rho; stage 2 = 200
random 2024 games per draw, 1,000 draws, seed 0; stage 1 = the full season, 200 draws. The rho grid is assumed, not measured (measuring it
needs outcomes); the ledger's own figure for different-player residual correlation in a game is within +-0.01 (T525).

| rho | 0.00 | 0.01 | 0.03 | 0.05 | 0.10 |
|---|---|---|---|---|---|
| stage 2, max abs(cov - tau) <= 0.03 | 1.000 | 0.998 | 0.988 | 0.979 | 0.908 |
| stage 1, max abs(cov - tau) <= 0.02 | 1.000 | n/r | n/r | 1.000 | 1.000 |

Every value is at or above 0.90 up to rho 0.10, ten times the ledger's figure: **the D3 bars stay as they are** (+-0.02 stage 1, +-0.03
stage 2). The table above (iid 0.9975) and this one differ only by Monte Carlo error at rho 0.

Analytic (no fitted arm exists, so no simulation is possible yet; the harness re-measures each contrast SE and pass rate under synthetic
outcomes only, per R2 in section 4, and a guard below 0.90 becomes INVALID-if-failed per M1):
- D1 at 99% two-sided, per stat, true difference 0: P(no stat shows harm) about 0.995^4 = 0.98.
- G2, G2b with Brier-difference SE about 0.00064 (T494's half-width 0.0009 on 134,462 rungs, scaled to one season): P(point <= +0.001 and
  CI lower <= 0 | equal) about 0.94 x 0.975, with both conditions moving together, about 0.94. The reviewer's +0.0005 bar gives about 0.78
  at this SE and fails B1, so it was not taken.
- Superiority checks (C3, D4, G4, G5) are not equivalence checks; their power: stage 1 pooled Brier half-width about 0.0007 per season
  (MDE about 0.0010, the -0.0015 floor binds); stage 2 pooled MDE about 0.0031 (LINE_CAL_LIVE section 5), so a K that moves the line like
  an exactly transporting LINE_CAL (-0.0085) passes C3 with power 1.00, one three-quarters as good (-0.0040) with about 0.95. G4 at stage
  2 is a point check because its MDE (about 0.003) exceeds the plausible gap over the base rate (about -0.0018, T493's C0 contrast in
  Brier units).

**Pre-run harness checks (stop unscored on any fail; the freeze-time subset is the checklist in section 16):** A0' rebuild bar at the
anchor, within +-3 s* and at every R rung (section 3, R5); `build_features` recompute equals stored `min10`, `starter10` on 2024 to 1e-9;
live `q_grid` function equality (R6); R arrays pin (R3); the frozen anchor list rebuild printed against the stored pairs; planted future (a label dated on or after a block
start moves no fit; a positive control moves it); A0 identity against **current** production code for one 2024 month (grid equality, no
outcome; review S6, commits 37ac1fda and 3c423946 touched production after a2e7609b); G1's null (below); C2 re-sizing on each arm's own
chances.

**G1 null (M3, R1): procedure frozen, numbers after.** The first stage-1 step, for each season separately (2023 on 2023, 2024 on 2024),
before any real-arm number is computed: exactly 50 shuffles, seeds 1-50, of u = (y - c*)/s* within (date, stat) (this keeps the marginal
miscalibration that generic shrinkage can fix and breaks only the row link to zm and the cells); each S-K is refit with the same
walk-forward months and scored on the **real** y at the anchor; the season's null is the mean and sd of C3 pooled over the 50.
**Positive control:** a stat-level location-scale map (no cells, no zm), scored the same way, "passes" if it beats the null mean by >= 2
null sd and by >= 0.0015 in either season; if it passes, G1 is inert and **the rule stops unscored**. The null is not measured before the
freeze because measuring it fits on real 2023-24 outcomes, which this rule forbids before LINE_CAL_LIVE's word (disclosed as a deviation
from BEST_PRACTICES 2026-10-12, section 15). **G1 is not applicable to M: M has no row-level input; G4 and C3 guard generic shrinkage.**

**Capture audit (non-negotiable 8).** Stored OOF forecasts exist for 2023-24 only; `data/history` (2019-21) holds box scores, not
forecasts; rebuilding 2021-22 OOF rows is a repairable heavy job that would help only M; stored prop lines start in 2023 and earlier free
lines do not exist. Gate passes without the repair.

**Gate: PASS on counts and on the sizing table for every binding check, with the pre-run harness checks above still to be measured.**

## 8. Why these choices (what each protects against)
| choice | protects against |
|---|---|
| fit only after LINE_CAL_LIVE's word; freeze text before its run (M8) | a second look at its legs; live numbers shaping this rule |
| K anchored, G5 knockout | generic shrinkage called calibration (T339); a win carried by K0, which is T497's closed per-cell median fix |
| one frozen sportsbook consensus for fit and live (M2) | an anchor that is half an exchange price shown beside that exchange's ask |
| c*, s*, cells from the stored grid and `build_features` (M6) | fitting on inputs that live never has (`c`, `s`, `min10` are not stored live; `starter_rate` is not `starter10`) |
| arms vs A0' | rebuild error favouring an arm |
| M per stat | breaking T339's "no per-tier maps" |
| every equivalence check sized to >= 0.90 under a calibrated arm; INVALID not NULL (B1, M1) | a perfect forecast graded NOT_FIXED and a question closed on an invalid test |
| C1 / C2 pooled at stage 2, per-stat cells as labels | claims 200 games cannot support |
| C2 bins by each arm's own chances, re-sized before scoring | a top bin sized on RAW but thinner under K |
| D1 as "no stat shows harm" (S1) | a gain requirement dressed as no-harm (point <= 0 is a coin flip) |
| G1 on shuffled residuals with a positive control (M3) | an inert shuffle that can only pass falsely |
| G2, G2b (M7) | replacing a tested map (LINE_CAL, `rung_cal`) with a worse one |
| "anchored, not an edge" labels, S11 (S2) | a K chance beside a price read as an edge |
| stage 1 selection only, the claim live | trusting a pass on exposed seasons |
| integer support for every arm | the T114-T118 artifact |

## 9. Interaction with LINE_CAL_LIVE (frozen bb064e7e, rule sha 8e492f33)
No 2026 outcome, score or CAL value is read before LINE_CAL_LIVE's look; label-free counts and payload structure for the gate are allowed
(section 7 uses them). Stage 1 reads no 2026 row; no fit runs before its word is committed. By verdict:
- **TRANSPORTS.** LINE_CAL becomes the served main-line number (its section 9). G2 binds. At the main line K replaces LINE_CAL only if S13
  shows agreement within 0.01 on >= 95% of stage-2 Pinnacle legs; otherwise the main line keeps LINE_CAL and the kink is disclosed. (S4 of
  the review: this cannot be pre-sized without a fitted K; the rule fixes the book, line and bar instead.)
- **PARTIAL (a side fails).** LINE_CAL_SIDE is that rule's reserved follow-up; P is never run live. The stage-2 window opens after
  LINE_CAL_SIDE's D and run date, so the two rules never score the same legs.
- **NOT_TRANSPORTED.** Every 2023-24-fit map inherits the risk. Stage 1 still runs; before stage 2 the serving bridge is checked
  (CAL_SERVING_CHECKS C1-C3); only stage 2 can license a display change; a live refit is LINE_CAL_LIVE's own new-id question, not this rule.
- **INSUFFICIENT_DATA.** Stage 1 waits for a word (its backstop 2027-01-31).

Other frozen rules (BEST_PRICE_FORWARD, GAME_SCRIPTS_FORWARD, FORWARD_PREREG_2026_27, FULL / AVG / COMBO shadows) score served numbers;
nothing here changes a served number before stage 2. LADDER_CAL is folded in (choice 5): carried from it are G-mono (0 by construction),
no harm inside the rung map's support (G2b), the zm knockout (now guard G5), the band +-3 spreads (D4), walk-forward comparators; replaced
are its five +-0.03 bins (C2's three sized bins; 0.8+ is unsizable, label S2) and its K-20 label shuffle (G1: exactly 50 residual shuffles, seeds 1-50);
dropped are its 2025 touch (choice 1) and its separate live look (stage 2 here).

## 10. Display consequence
Today: the book line chance (LINE_CAL at the DraftKings main line, else nothing); alt lines (`rung_cal` at or below the DK main line, else
"no checked chance at this line yet"); bands and the 20-dot plot (RAW quantile grid); the slip joint and Play 20 nights (copula over
calibrated marginals). **Until stage 2 reads (about mid-January 2027 at the earliest) none of this changes.**
- **If K is HONEST_DIST at stage 2:** the book-line chance and any alt line within +-3 s* of the anchor read K's pmf (outside: "no checked
  chance"); bands and dots are K's quantiles (filled dots equal the chance by construction); the slip joint and Play 20 nights use K
  marginals (if S8 shows a worse joint than today's, the slip keeps today's marginals and says so); alt lines keep `rung_cal` if G2b failed.
  **Every screen that shows a K chance beside a price (alt lines, slip, Play 20 nights) carries "anchored to the books' line; not an edge"
  and shows no EV from K; Play 20 nights settles at prices only where K's chance is shown as a reference.** Edge screens (desk picks, "Edge
  after fees") keep RAW, labelled (choice 3). Props with no anchor: K0 bands, no chance.
- **If M is HONEST_DIST and K is not:** the same screens read M, including props without a line.
- **Otherwise (LINE_ONLY, NOT_FIXED, INVALID, INSUFFICIENT_DATA):** no change; if LINE_CAL_LIVE is also NOT_TRANSPORTED, no model chance
  anywhere, bands only, the price as the reference.

## 11. Kill criteria, reversal clause, priors
- **Stop unscored if:** any season other than 2023-24 enters stage 1 or other than 2026 enters stage 2; any pre-run harness check fails;
  LINE_CAL_LIVE has no committed word; the anchor construction or book list differs from section 3; G1's positive control passes.
- **Kill:** no arm is HONEST_DIST on 2023 and no failing check is INVALID: close. No new cells, no window tuning, no temperature or Platt on
  the grid, no other anchor. **The follow-up spent is CALIBRATED_GRID's (T339) one follow-up, by arm M (per-stat PIT map);** after a valid
  M fail, market-free grid recalibration is closed. An INVALID result spends nothing.
- **Reversal clause.** A pass is reversed by the post-result attack (re-derivation, second seed, drop the top five player-seasons, team
  clustering, G5 knockout, shuffle), by a stage-2 word other than HONEST_DIST, or by a production change to the grid (re-check on the new
  grid). A valid fail is reversed only by new pre-tip information under a new id, never by a re-run.
- **Priors (drafted for PREDICTIONS_LEDGER, not appended):** P(K HONEST_DIST at stage 1) 0.30; P(M HONEST_DIST at stage 1) 0.05; P(LINE_ONLY
  at stage 1, including via K0) 0.35; P(any stage-1 INVALID) 0.10; P(K HONEST_DIST at stage 2 | stage 1 pass) 0.50. Expected K - A0' pooled
  line Brier -0.004 (80% interval -0.007 to -0.0015); K - K_noz -0.003 (-0.006 to 0.000); K - A0' CRPS pts -0.02 (-0.05 to 0.000), fg3m
  -0.004; M - A0' CRPS -0.001 (-0.003 to +0.001). Likeliest K failure: G5 or D3.

## 12. Choices
All five are settled (table at the top, CONFIRMED by Devin 2026-12-01). The rev-0 options 12.4 (main-line agreement rule: section 9,
default kept) and 12.5 (no 2021-22 rebuild) stay at their defaults; Devin can change either before freeze.

## 13. Playbook check (docs/MODEL_PLAYBOOK.md)
Class: **quantile and distribution layer** over the production GBM residual grid, scored as a **count model** on integer support.
1. **Information or capacity?** K adds the sportsbook consensus main point, known at least 56 minutes before tip in history and live
   (review checks 1-2); G5 makes the win come from it. M is capacity only.
2. **Enough data?** K: 48 parameters on about 63,000-69,000 anchored legs a season; M: 4 isotonic maps on about 27,600 rows per stat.
   Stage 2: enough for pooled checks only (section 7).
3. **Valid test?** Every equivalence check sized >= 0.90 for a calibrated arm; INVALID is not NULL; shuffle with a positive control;
   one anchor and one grid in fit and live; integer support; walk-forward; game-clustered CIs. Weak points: 2023-24 exposed (selection
   only); G1's null and the G2 SEs are measured by the harness, not before the freeze.
4. **Lineage.** T339 (M is its one follow-up), T474, T497 (K0 = its per-cell location; G5 guards it), T496 (b1 |zm| is near its tail
   fix; G5 and D3 guard it), T493, T494, T495, LADDER_CAL (folded; guards listed in section 9), combo mode.
5. **What it scores against.** Outcomes: line Brier and calibration, integer CRPS, PIT coverage, ladder Brier; the de-vigged anchor price
   as label S11; no edge claimed.

## 14. Commands
Harness not written. After the freeze: stage 1 on the Mac CPU outside game windows, under `mkdir data/ops/heavy.lock` (retry 120 s,
`rmdir` in `finally`), progress per month block, small artifacts first. Exact commands are written with the harness and checked for scope
(dry-run counts) before they are handed over. No 2025 command exists for this rule.

## 15. Review items: what rev 1 and rev 2 did
Rev 1 (first pre-freeze read, bc3c4f95):
| item | taken? | how |
|---|---|---|
| B1 | yes | checks resized and restated per stage (section 4); sizing table computed the reviewer's way with per-side smallest cells (section 7); C2 per side dropped (0.30 / 0.56); stage-2 C1 band +-0.035 for the CI (+-0.03 CI alone 0.895); D3 at stage 2 +-0.03; G3 cell x side a stage-2 label; C3 / D4 pooled at stage 2; bins re-sized on each arm's own chances before scoring |
| M1 | yes | INVALID clause (section 4) and in the kill criteria |
| M2 | yes | `consensus_rows` on t60 over the frozen 14-sportsbook list, history rebuilt and live; stop if it differs |
| M3 | yes, in part | residual shuffle within (date, stat), 50 draws (rev 2: exactly 50, seeds 1-50, R1), 2-sd bar, positive control; **not measured before freeze** (it fits on real 2023 outcomes, forbidden before LINE_CAL_LIVE's word); G1 does not apply to per-stat M (shuffle-invariant) |
| M4 | yes | G5 binding in both stage-1 seasons; "LINE_ONLY via K0" word |
| M5 | yes | M per stat (Devin's choice 2); kill clause names the follow-up spent |
| M6 | yes | 19-point grid as the common object, A0' rebuild bar, c*, s* from the grid, `build_features` recompute with an equality check |
| M7 | yes, bar changed | G2b added; bar point <= +0.001 and CI lower <= 0 instead of point <= +0.0005, because +0.0005 passes an equal arm only about 0.78 of the time at the expected SE (B1) |
| M8 | yes | rev 1 committed before LINE_CAL_LIVE's run; freeze-after-look disclosure rule |
| M9 | yes | rev 0 times withdrawn; rev 1 cites `date` and the commit time only |
| S1 | yes | D1 = no stat shows harm (99% CI lower <= 0) |
| S2 | yes | labels on every screen with a K chance beside a price; S11 |
| S3 | yes | section 4 table states the coverage of every check at each stage |
| S4 | in part | agreement measured at stage 2 (S13) on Pinnacle t60 main x.5 lines; cannot be pre-sized without a fitted K |
| S5 | yes | G4 sized: CI upper < 0 at stage 1, point <= 0 at stage 2 |
| S6 | yes, as a harness check | A0 identity against current code for a 2024 month before stage 1 (heavy; not run now) |
| m1-m4 | yes | weight origin, window definition, forecast definition, calendar |

Rev 2 (second pre-freeze read READY_WITH_CHANGES, ed8c1de7), applied as written unless noted:
| item | where | how |
|---|---|---|
| R1 | section 4 G1 row; section 7 "G1 null" paragraph | exactly 50 shuffles, seeds 1-50; S-K refit on the same months, scored on the real y; one null per season; positive-control pass stops the rule; M wording replaced ("M has no row-level input; G4 and C3 guard generic shrinkage") |
| R2 | section 4 "Guard sizing (R2)"; section 7 analytic paragraph | guard SEs and pass rates under synthetic y ~ Bernoulli(arm's own P), 400 draws, seed 0; real outcomes never set a bar |
| R3 | section 3, R comparator | sha256 7ce95b51ef3681bd... (full hash written), 134,462 rows (2023: 36,145; 2024: 98,317), verified by the modeler; untracked in git, the pinned copy is added at the same path in the freeze commit; G2b only on anchored R rows, dropped rows counted |
| R4 | section 4 G2b row and verdict words | G2b binds the alt-line screen only; NOT_HONEST added; words applied in a fixed order so every combination maps to one word |
| R5 | section 3, A0' rebuild bar | anchor, every k within +-3 s*, every R rung row; <= 0.002 on >= 99% each; stop on fail |
| R6 | section 3 (q_grid function equality, build_features 1e-9); section 4 sizing rule (400 draws, seed 0, script hash); section 9 first line | as written |
| R7 | section 6 S13 | K at the Pinnacle t60 line vs LINE_CAL_LIVE's pinned `CalMap.apply` (bb064e7e, map 443743a1, bench term as served), same legs, |diff| <= 0.01 on >= 95% |
| R8 | choices table row 6; section 4 G6 row; section 5 cost paragraph; section 7 table | G6 per stat x side point +-0.06 at stage 2, ASSUMED, pending Devin |
| R9 | section 6 S9 | a1-only and b1-only knockouts as labels |
| R10 | section 7 D3 correlation table | pass rate >= 0.908 up to rho 0.10 (0.998 at the ledger's rho 0.01); bars unchanged. Deviation: the reviewer asked for the correlation to be measured on 2024 A0'; that needs outcomes, so a rho grid was swept with forecasts-free simulated PITs instead |

## 16. Before freeze: checklist (all must exist and pass; the freeze commit lists each result)
| # | check | pass bar |
|---|---|---|
| F1 | A0 identity: K with a = b = 0 and M with G = identity reproduce A0' exactly; A0' at the stored grid reproduces A0's integer CRPS within the R5 bar | max abs difference 0.0 for the identity arms on all 8 stat-seasons |
| F2 | planted future: a label dated on or after a block start moves no fit; a positive control (garbage inside the window) moves every fit | 0 moved / all moved, every block probed |
| F3 | A0' rebuild bar (R5), on 2024 OOF rows | abs(P_A0'(Y >= k) - P_A0(Y >= k)) <= 0.002 on >= 99% of pairs, separately at the anchor, within +-3 s*, at every R rung |
| F4 | `build_features` equality, 2024 | abs difference <= 1e-9 on every row for `min10` and `starter10` |
| F5 | A0 vs current production code, one 2024 month (forecasts only, no outcome) | the current code's grid equals the stored OOF grid within the R5 bar on every row of that month |
| F6 | live `q_grid` function equality (R6) | the writing code path named; agreement with the rebuild <= 1e-9 on 2024 rows |
| F7 | R arrays pin (R3) | sha256 7ce95b51ef3681bd5563067326042ba6d84e695490ff578d09cc5ef5f0960f30, 134,462 rows, seasons {2023, 2024} |
| F8 | anchor rebuild with the frozen sportsbook list | runs; changed-anchor count printed against the stored pairs |
| F9 | sizing script in the harness, its sha256 recorded | reproduces the section-7 table within Monte Carlo error (+-0.03) |

=== RESULTS BELOW ===

(none)
