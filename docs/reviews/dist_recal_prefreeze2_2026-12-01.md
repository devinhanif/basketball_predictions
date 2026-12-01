# DIST_RECAL second pre-freeze read (rev 1), 2026-12-01

Adversary, branch `agent/adversary-dist-recal-prefreeze`. Reviewed: `docs/prereg/DIST_RECAL_DRAFT.md` at `7393df29` on
`agent/modeler-dist-recal` (rev 1, commits 42621baf, c91e4822, 7393df29, 14:01:41-14:01:57 CST), diffed against rev 0 (`978c0d4c`) and
checked item by item against `docs/reviews/dist_recal_prefreeze_2026-12-01.md` (bc3c4f95). Clock (`date`): 14:02-14:25 CST.
Devin's five choices (pooled live claim at 200 games, no 2025; M per stat; edge screens RAW labelled plus anchoring label; sportsbook-only
anchor; LADDER_CAL folded with G2b) are treated as settled. None makes the rule unsound. One has a cost that rev 1 should state (R8).

**Outcome data read: none.** Truths are synthetic: Bernoulli draws from A0's stated P(over), or from a documented miscalibration of it. No
`y`, `over` or `hit` value was selected. From the T494 arrays I read only the key names and shapes. Season 2025 was never loaded. All reads
were read-only. LINE_CAL_LIVE's look has not run: there is no result commit on `origin/main` at 14:09 CST.

Verdict: BLOCKED

**Pre-freeze word: READY_WITH_CHANGES.**
- Rev 1 fixes every blocker and major from the first read, and the sizing reproduces.
- The binding checks pass a calibrated arm at least 0.92 of the time and fail an arm as miscalibrated as RAW every time, so they are real
  checks.
- What remains is seven text items (R1-R7). Each leaves a choice open that could be made after outcomes are seen, which is why the verdict
  line says BLOCKED.
- When R1-R7 are applied as written, the rule is APPROVED for freeze with no third full read. The main session checks the diff against this
  list.
- The freeze still also needs the harness and its pre-run checks (rev 1, line 15).

## 1. Sizing table, recomputed, and what a bad arm does
Script: `/private/tmp/claude-501/-Users-devin-Downloads-nba-prediction/142d3f4b-41ae-4cbe-be67-df4c5600e5fe/scratchpad/sizing2.py`, run as
`uv run --quiet python <script>` from the repo root, unpiped, exit 0, 2 min 39 s. Rows: stored consensus t60 x.5 played legs, 62,999 legs /
1,318 games (2023) and 68,544 / 1,315 (2024). Stage 2 uses 200 random 2024 games per draw. 300 draws per cell; Monte Carlo se is about 0.015
at 0.9. Game-cluster-robust SE. The arm states A0's P(over). Four truths:
- **CAL:** truth equals the stated P(over).
- **RAW_LIKE:** truth = sigmoid(0.450 logit p + 0.083), solved so that P(over) is 4.3 pp low overall (T477) and lean-side realised minus
  stated is -0.057 (the 11-30 skill map). This implies the [0.7, 1.0] lean bin is stated 0.750 and realised 0.613; T339 measured 0.74 to
  0.56 at DK, so RAW_LIKE is, if anything, milder than RAW.
- **HALF:** half that miscalibration.
- **CANCEL:** per-stat logit shifts of ±0.19 (pts and ast up, reb and fg3m down; about ±4.5 pp), pooled mean about 0.

| check as frozen in rev 1 | CAL (modeler) | CAL (mine) | RAW_LIKE | HALF | CANCEL |
|---|---|---|---|---|---|
| S1 C1 per stat × side, CI inside ±0.03 (2023 / 2024) | 0.925 / 0.945 | 0.923 / 0.960 | 0.000 / 0.000 | 0.000 / 0.000 | 0.000 / 0.000 |
| S1 C2 pooled bins, CI inside ±0.03 | 1.00 / 1.00 | 1.000 / 0.997 | 0.000 / 0.000 | 0.000 / 0.000 | 1.000 / 0.987 |
| S1 G3 cell × side pooled over stats, point ±0.05 | 0.95 / 0.975 | 0.937 / 0.973 | 0.000 / 0.000 | 0.417 / 0.473 | 0.953 / 0.960 |
| S2 C1 pooled by side, point ±0.03 and CI inside ±0.035 | 0.98 | 0.970 | 0.000 | 0.010 | **0.970** |
| S2 C2 pooled bins, point ±0.03 | 0.96 | 0.963 | 0.000 | 0.000 | **0.973** |
| S2 G3 role × side, point ±0.05 | 1.00 | 0.997 | 0.000 | 0.840 | 1.000 |
| proposed S2 guard: per stat × side point ±0.06 (R8) | n/a | 1.000 | 0.000 | 0.877 | 0.313 |

D3 at stage 2 (±0.03, 4,195 rows per stat, iid rows, 1,000 draws). The coverage error is put in the lower tail, at its largest at τ = 0.10:

| true max deviation | 0.000 | 0.020 | 0.030 | 0.045 |
|---|---|---|---|---|
| P(pass) | 0.996 (modeler 0.9975) | 0.923 | 0.061 | 0.000 |

Reading:
- **The modeler's numbers reproduce** within Monte Carlo error. Every binding check is at least 0.92 under CAL. The thinnest are stage-1
  2023 C1 (0.923) and G3 (0.937).
- **The loosened forms still mean something.**
  - Stage-2 C1 (CI ±0.035): fails RAW_LIKE 100% and HALF 99%.
  - Stage-2 C2 (point ±0.03): fails RAW_LIKE and HALF 100%.
  - D3 ±0.03: RAW's documented coverage error is about 0.03 (q.10 covering 0.13, T136-T159 and T474), and D3 passes an error that size only
    6% of the time. It does pass a 0.02 error 92% of the time, so at stage 2 it is a gross-harm guard, not a fine one.
- **G3 alone is weak.** It passes HALF 42-84% of the time. That is expected for slices, and it is not the check that carries the verdict.
- **The real hole, a consequence of choice 1: the pooled stage-2 checks cannot see per-stat errors that cancel.**
  - CANCEL (about ±4.5 pp in opposite directions by stat) passes stage-2 C1 97% and C2 97% of the time.
  - Stage 1 catches CANCEL (per-stat C1 0.000). So this is a transport risk: the live drift splitting by stat while the pooled number stays
    honest. The screens show per-stat chances.
  - A loose per stat × side guard at point ±0.06 passes CAL 100%, fails RAW_LIKE 100% and catches CANCEL 69%. That is R8 (SHOULD). It does
    not reopen choice 1, because the claim stays pooled and the guard only blocks a split.
- **G2 and G2b at point ≤ +0.001 and CI lower ≤ 0.** By the ledger, RAW loses to L by much more than the bar: T493 DK CAL - A0 log loss is
  -0.0095, about -0.003 to -0.004 in Brier. RAW also loses to R: T494 CAL-rung - A0 is -0.0106 log loss. At SE 0.00064 a RAW-like arm
  fails both with probability about 1. An arm 0.001 Brier worse than L or R, about a 3 pp bias equivalent, passes about half the time. That
  is a no-loss bar, not a no-difference bar, and I accept the modeler's reason for not using my +0.0005 (it passes an equal arm only about
  0.78 of the time).

## 2. Parts measured only after the freeze: is each a fixed procedure?
| item | rev 1 text | leaves a choice after outcomes? | fix |
|---|---|---|---|
| G1 null and positive control (lines 119, 212-218) | "K_s >= 50", 2-sd and 0.0015 bar, stat-level positive control | **yes**: draw count ("≥"), seeds, whether S-K is scored against the real y, whether the 2023 null also governs 2024, the positive control's own pass criterion | **R1** |
| G2 / G2b SE (lines 194-199) | "harness re-measures the contrast SE on 2024 before any outcome of the arm is scored" | **yes**: a Brier-difference SE needs outcomes. Unless it is measured under synthetic y, it is set from the real outcomes it then judges | **R2** |
| G2b's comparator file (line 98) | `reports/alt_rung_cal/arrays_draftkings.npz` | **yes**: the file is untracked in git (main's `git status` lists it `??`) and unpinned, so it could be regenerated | **R3**: pin sha256 `7ce95b51ef3681bd...` (full hash in the harness), 134,462 rows, seasons 2023-24 |
| G2b binding status (lines 121, 132, 268) | listed as a check, but its fail action is "the alt-line screen keeps `rung_cal`" | **yes**: it is not said whether a G2b fail blocks HONEST_DIST or only the alt screen | **R4** |
| A0' rebuild bar (line 65) | ≤ 0.002 at the anchor on ≥ 99% of legs | fixed, but it bounds only the anchor (section 4 below) | **R5** |
| `build_features` equality (lines 84-85, 206) | "equals ... exactly" | fixed in substance; exact float equality may trip on summation order | R6 (minor): tolerance 1e-9, stop on fail |
| C2 re-sizing on each arm's own chances (lines 127-130) | re-run section 7 | the seed and draw count are not fixed | R6: 400 draws, seed 0, the same script hash as section 7 |
| S13 agreement (lines 162, 247-249) | "K and LINE_CAL at Pinnacle t60 main x.5 lines" | **yes**: which LINE_CAL number (the served DK-cell export, or LINE_CAL_LIVE's pinned function at Pinnacle) and which K (K at the Pinnacle line, or at the consensus anchor) | **R7** |

## 3. M3 in part, and G1 not applicable to M
- **Measuring G1's null after the freeze is acceptable.** The bar is defined relative to the null (2 null sd plus 0.0015), and the positive
  control is a stop condition (line 278). Once R1 fixes the draws, the seeds and the scoring, nothing is left to choose.
  - BEST_PRACTICES 2026-10-12 asks for the null before the freeze. Rev 1's own run condition (no fit before LINE_CAL_LIVE's word) rules
    that out, and that condition protects something real.
  - Disclose the deviation in section 15 as "procedure frozen, numbers after".
- **"G1 does not apply to M" is sound in substance, but the stated reason overclaims.**
  - Rev 1 says M's shuffled fit "equals" its real fit. That holds only if every row's grid is the same standardised shape, and it is not:
    the floor at 0, the integer support, the randomised PIT and the per-bucket shapes all break it. So "approximately invariant" is the
    accurate word.
  - The sound reason is different: M has no row-level input, so "learned versus generic" is not a question M can be asked. M is a generic
    map by construction. Its guard against T339's lesson (a plain shrink toward 0.5 beats learned maps at lines) is G4 against the base
    rate, plus C3 against A0'.
  - Fix (line 216): replace the invariance sentence with that reason. This is part of R1.

## 4. M6: does comparing everything with A0' stop rebuild error from favouring an arm?
- **Among K, M and P, yes.** All three are built from A0' (K from its `q_grid`, M from its PIT, P from P_A0'(over)), and C3, D1, D2 and D4
  are contrasts against A0'. Rebuild error is common to both sides.
- **Against L and R, no.**
  - L is LINE_CALIBRATION's walk-forward fit on the stored 199-point grid. At stage 2 it is the served map, whose quartiles come from the
    19-point grid.
  - R is T494's `CAL_rung`, built on A0's 199-point grid.
  - So G2 and G2b compare an A0'-based K with A0-based comparators.
  - At the anchor, the 0.002 bar limits the Brier effect to about 2 × 0.002 × 0.043, roughly 0.0002, well under G2's +0.001.
  - G2b is scored at alt rungs and D4 over ±3 s* of the anchor, where the bar says nothing. Tail extrapolation of a 19-point grid is
    exactly where a rebuild drifts.
- **R5:** extend the rebuild bar to every integer k within ±3 s* of the anchor and to every R rung row: |P_A0'(Y ≥ k) − P_A0(Y ≥ k)| ≤
  0.002 on ≥ 99%, and stop on fail. This is label-free and cheap.
- **Absolute checks (C1, C2, D3)** see rebuild error directly, equally for every arm. It cannot favour an arm, but it can flatter or sink
  all of them. The anchor bar covers C1 and C2. D3's whole-grid coverage relies on the same R5 extension.
- **R6 (also):** add one label-free harness line confirming that live `q_grid` and the history rebuild (`zq_to_quantiles` at the 19 levels)
  are the same function of (c, s). That function equality is what makes "identical in fit and live" (lines 66-67) true.

## 5. The disclosed slip
- **Opening `data/backups/nba_20261201.duckdb` read-only and reading one live forecast row's keys touches no no-peek clause.**
  - LINE_CAL_LIVE forbids "any interim look at any CAL outcome number" (its section 2, item 5). A key list holds no outcome and no CAL value,
    and the props payload carries no `line_cal` key.
  - I did the same in the first read: payload keys plus label-free counts.
- **Rev 1's own text contradicts the gate's practice.** Line 246 says "Nothing here reads a 2026 row before LINE_CAL_LIVE's look", but the
  gate (line 174) uses 2026 counts. Fix (part of R6): "no 2026 outcome, score or CAL value is read before the look; label-free counts and
  payload structure for the gate are allowed."

## 6. New in rev 1: closed questions and peeks
- **Closed questions:** none repeated.
  - M per stat honours T339's "no per-tier maps".
  - G5 makes K's win come from the anchor, not from K0 (T497).
  - b1 |zm| uses the book's disagreement, which is information T496's tail hinge did not have, so it is not a re-run.
  - G5 removes a1 and b1 together, so it cannot say which of the two carries the win. Label S9 should print the a1-only and b1-only
    knockouts (SHOULD R9).
- **Peeks:** none.
  - Stage 2 starts after LINE_CAL_LIVE's D and its run date. S13 is computed on stage-2 legs only. R uses 2023-24 arrays, which are already
    exposed seasons.
- **Verdict words:** they do not cover every case. With C1-C3 passing, a failure of G1, G2, G3 or G4 maps to no word (lines 132-134). Fold
  this into R4: "any other binding failure: NOT_HONEST (no display change)".

## Remaining MUSTs (text only; apply as written)
- **R1 (lines 119 and 212-218).**
  - Exactly 50 shuffles, seeds 1-50.
  - S-K is fitted on the shuffled residuals with the same walk-forward months and scored on the **real** y at the anchor.
  - The null is measured separately for 2023 and for 2024, each on its own season.
  - The positive control "passes" if it beats the null mean by ≥ 2 null sd and by ≥ 0.0015 in either season, which stops the rule
    unscored.
  - Replace the M invariance sentence with "not applicable: M has no row-level input; G4 and C3 guard generic shrinkage."
- **R2 (lines 194-199).** Each guard's contrast SE and P(pass | calibrated) are measured under synthetic outcomes y ~ Bernoulli(the arm's
  own stated P) on the real legs and games, 400 draws, seed 0. Real outcomes are never used to set a bar. A guard below 0.90 is
  INVALID-if-failed.
- **R3 (line 98).** Pin `reports/alt_rung_cal/arrays_draftkings.npz` by sha256 (prefix `7ce95b51ef3681bd`), 134,462 rows, seasons 2023-24,
  and stop if it differs.
  - G2b is scored on the R rows where K has a sportsbook-consensus anchor. The dropped rows are counted.
- **R4 (lines 121 and 132-134).** State whether G2b is binding for HONEST_DIST. My recommendation: binding for the alt-line screen only, so
  HONEST_DIST does not require it and a fail keeps `rung_cal`. Add the word NOT_HONEST for any other binding failure.
- **R5 (line 65).** Extend the rebuild bar to every k within ±3 s* and to every R rung row.
- **R6.**
  - `build_features` tolerance 1e-9.
  - C2 re-sizing: 400 draws, seed 0, the section-7 script hash.
  - Live `q_grid` equals the history rebuild function.
  - Line 246 reworded as in section 5.
- **R7 (lines 162 and 247-249).** S13 compares K's P(over) at the Pinnacle t60 main x.5 line with LINE_CAL computed by LINE_CAL_LIVE's
  pinned function on the same legs (bench term exactly as served), on legs where both exist. The agreement bar is |diff| ≤ 0.01 on ≥ 95%.

## SHOULDs
- **R8.** A stage-2 guard: every stat × side point gap within ±0.06. P(pass): CAL 1.000, RAW_LIKE 0.000, CANCEL 0.313. It blocks a pooled
  pass that hides per-stat drift in opposite directions. Also state the cost of choice 1 in section 5: a pooled pass does not certify any
  single stat's chance.
- **R9.** Label S9 adds the a1-only and b1-only knockouts.
- **R10.** D3's sizing at stage 2 assumes iid rows. The harness should re-size it with within-game PIT correlation measured on 2024 A0',
  an exposed season (the iid pass rate is 0.996).

## Can it be frozen before the LINE_CAL_LIVE look (M8)?
- **Not literally.** Rev 1's freeze needs a harness with the identity, planted-future, rebuild and sizing checks (line 15). None of that
  exists, and the look is due within days.
- **M8's protection already holds.** Rev 1's text was committed at 14:01 CST, before the look ran. The rule says any section edited after
  seeing LINE_CAL_LIVE's numbers gets disclosed and re-read.
- R1-R7 are procedural and do not depend on any LINE_CAL_LIVE number. If they land as rev 2 before the look, the frozen text will be
  provably independent of it.
- If the look lands first, the freeze commit lists what its author saw, as rev 1 line 11 already requires.

## What was not verified
- That K, M and K_noz fit stably, and that the G1 null is not degenerate. No fit may run yet.
- That the harness checks pass: identity, planted future, rebuild, `build_features` equality, live `q_grid` function equality.
- The true live mix of stated chances under K: C2's bins are re-sized at run time.
- D3 under within-game correlation (R10).

## Drafted rows (not appended)
- DECISIONS: "2026-12-01 | DIST_RECAL rev 1 second pre-freeze read READY_WITH_CHANGES
  (docs/reviews/dist_recal_prefreeze2_2026-12-01.md): sizing reproduces (calibrated arm ≥ 0.92 on every binding check; RAW-like arm fails
  all, 0.000); seven text fixes R1-R7 (G1 procedure, synthetic-y SEs, pin R arrays, G2b binding status, rebuild bar off the anchor, seeds
  and tolerances, S13 definition). Freeze after R1-R7 and the harness pre-run checks; no third full read. Reverses if rev 2 changes anything
  beyond R1-R10."
- PREDICTIONS_LEDGER (adversary): "P(K HONEST_DIST at stage 1 under rev 1) 0.30; P(stage-2 pooled pass while some stat × side gap exceeds
  0.05) 0.15."
