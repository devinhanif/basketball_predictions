# Prior work on recalibrating the props distribution, 2026-12-01 (for DIST_RECAL)

Modeler, branch `agent/modeler-dist-recal` (off main `abe0a94b`), first committed in 978c0d4c (committer time 2026-12-01 13:39:58 CST; the earlier "13:37-14:30" stamp was not a clock reading and is withdrawn); updated for DRAFT rev 1 after `date` read 13:59:24 CST. Read only rules, ledger
rows, reviews and code; no outcome data. Row counts for the gate are in `docs/prereg/DIST_RECAL_DRAFT.md` section 7.

## Five lines
1. **Market-free maps on the whole grid are closed.** Temperature and Platt per stat on the 199-point grid made CRPS worse and left the 70%+
   bins where they were (0.74 claimed, 0.56 realised); isotonic at lines gained, but a label-shuffled map gained more (T339 CALIBRATED_GRID,
   CLOSED; kill clause: no window tuning, no per-tier maps, one follow-up at most; the follow-up is unused).
2. **Spread and shape fixes are small.** Unconditional coverage is nearly right (80% at 0.77-0.79); symmetric widening about 0, lower-only
   -0.0027 pts (T474, descriptive); the pts short-minutes mixture passed both seasons (T136-T159); a per-minutes median fix was PARTIAL,
   -0.0021, overshooting two cells (T497, closed, no follow-up).
3. **Line honesty came from the book's line.** LINE_CALIBRATION (line vs median as an input) is CALIBRATED at main lines (T493, SURVIVES);
   the rung map's gain is 92% the DraftKings main line (T494, WOUNDED); model medians sit low (P(Y > line) 0.479 vs P(Y > median) 0.536).
4. **Tails do not stay fixed.** Raw ladders overconfident at 80-90% (T491); CAL legs at 0.65+ overconfident (T495) and a tail map over- and
   under-corrected in alternate seasons (T496 NOT_FIXED, closed).
5. **Open, not closed:** whether the 2023-24 line map holds live (LINE_CAL_LIVE, frozen, look due about 12-01 to 12-03) and a coherent
   ladder (LADDER_CAL, draft on agent/modeler-calibration-program); line-local maps flatten off the main line (NEXT_SESSION 11-17).

## What was tried, and how it ended
| id | what | result | status | what it means for DIST_RECAL |
|---|---|---|---|---|
| T073-T076 CTXRES_V2 | isotonic threshold calibration inside exp 1 | passed all 4 stats; the model was not kept (fg3m coverage) | history | calibration layers were never the bottleneck |
| T136-T159 LOWER_TAIL (673c14ec) | pts mixture, mondrian centre / minutes conformal | pts mixture PASS both seasons (-0.0126 / -0.0109); every mondrian arm below the -0.005 floor | closed | per-cell conformal shape fixes are about -0.001; M's prior |
| T339 CALIBRATED_GRID (43f9182c) | trailing-60-day temperature, Platt on the grid; isotonic at DK lines; shuffled control | CRPS worse (pts 2023 +0.0021); confident bins unchanged; shuffled control beat isotonic at lines in all 8 stat-seasons | **CLOSED**, one follow-up allowed | M is that follow-up; temperature / Platt on the grid are not re-tried |
| T382-T388 XGB_PTS_VS_LT | leak-free quantile pts vs production + mixture | ties | closed | distribution shape for pts is not where the gain is |
| T442 ENSEMBLE E2 | blend | gain but failed calibration (5% quantile covers 7.6%) and slices | closed | blends move tails; D3 guards it |
| T474 minutes-spread EDA | widening by role / minutes | symmetric 0; lower-only pts -0.0027; minutes path too narrow below median for <15 min (fixed by the v2 mixture) | descriptive, no rule (power) | widening alone cannot reach -0.005 |
| T477 market descriptive | P(over) at the line | 4.3 pp low [-4.7, -3.8], every stat, season, role; model picks under on 75% of legs | descriptive | the centre, not the width |
| T489 / T490 / T491 / T492 | calibration and ROI at BetRivers lines, alt parlays, DK alt ladders | fg3m OVERCONFIDENT at 70%+; parlays ~10 pts high; ladders under 50-70%, over 80-90%; never profitable | SURVIVES / WOUNDED | the ladder is not honest raw |
| T493 LINE_CALIBRATION (a5441242) | ridge logistic at main lines with z = line vs median, bench | CALIBRATED (Pinnacle CAL - raw log loss -0.0117; CAL - base rate -0.0037); fg3m 54% of the gain; a recency-only map gets half | SURVIVES; served on the card (DK cell) | the honest number at the main line today; L comparator |
| T494 ALT_RUNG_CAL (425e4153) | rung map at DK alternates, raw >= 0.5, at or below the main line | RUNG_REFIT_FIXES; 92% of the gain is the DK main line; LINE_CAL at rungs worse than raw (+0.044) | WOUNDED; served as `rung_cal` | the book line is information; K uses it |
| T495 PARLAY_JOINT_CAL | joint of CAL legs | calibrated for random tickets; top picks 3-5 pts high | WOUNDED | the joint follows the marginals; S8 |
| T496 TAIL_LEG_CAL | tail hinge | NOT_FIXED (2023 over, 2024 under) | closed | 0.8+ stays a label |
| T497 MEDIAN_BIAS (13138055) | per-minutes-cell residual quantiles | PARTIAL; CRPS -0.0021; overshoot fg3m <15, reb 15-25 | closed, no follow-up | per-cell median fixes overshoot; K shrinks cells to the stat mean |
| T517 MARKET_ANCHORED_PROPS | pooling Pinnacle with raw | model adds below the info floor beyond the market | WOUNDED | anchoring makes the number honest, not better than the price |
| T524 LINE_CAL_LIVE (8e492f33) | does the frozen map transport live (Pinnacle t60) | look due; no interim look | **FROZEN, pending** | DIST_RECAL fits nothing before its word |
| T525 combo mode | Gaussian copula over banded LINE_CAL marginals | same-player lift kept; banded grid PIT sd 0.76-0.98 (not a validated distribution) | descriptive | the slip joint today sits on a non-distribution |
| CAL_SERVING_CHECKS, CAL_BY_TIME, LADDER_CAL, PPLAY_CAL_LIVE (drafts, 11-17) | serving checks; map by line time; threshold-wise ladder; P(play) | drafts, not frozen | open | LADDER_CAL overlaps K's ladder half (Devin's choice 12.1) |
| Skill map 11-30 (7ee227c2) | 2026 RAW at consensus lines, descriptive | lean hit 0.543 vs stated 0.600 (n 13,984 / 270 games), worse at high claims; a stat x side base rate beats RAW | descriptive, no claim | same signature as T477 / T339 live; G4 carries the base rate |

## What the evidence favours
- **Temperature or Platt on the whole grid:** no (T339; costs CRPS, does not fix the confident bins).
- **Platt per stat x side at the line:** makes the line number less wrong (it is a shrink with a side term; the skill map's base-rate rule
  already beats RAW), but LINE_CAL with the line-vs-median input beat the base rate (T493 CAL - C0 -0.0037), and a line-local map cannot
  give bands, alt lines or the joint. It is arm P in the draft, a comparator, and on the live side it is LINE_CAL_SIDE's reserved follow-up.
- **Market-free PIT/quantile recalibration (rev 1: per stat, no cells, Devin 12-01; cells would be the per-tier maps T339 forbids):** the honest test of the idea as asked, but the ancestors say about -0.001 CRPS
  and no movement in the confident bins (prior 0.05 in rev 1). Worth running once, as T339's one follow-up, so the question closes.
- **An anchored distribution (K):** recommended. It uses the only input that has fixed lines here (the book's main point), keeps one
  coherent pmf for every screen, and is checked at the line, along the ladder, in coverage and on CRPS at once. Prior 0.30 for stage 1 (rev 1, with the G5 information guard);
  the likeliest failure is G5 (the gain not coming from the anchor) or D3 coverage.
- **Cost of K to say out loud:** an anchored forecast leans toward the book, so it cannot also be the model's independent view for edge
  screens; EV panels keep RAW, labelled (draft section 10).

## Not verified
- The `consensus` book's construction in `pairs_*.parquet` (read from the column only; the harness must quote it before freeze).
- Live consensus coverage and legs per game (borrowed DK figures from the 11-17 LADDER_CAL gate).
- Whether production's live row stores `c` and `s` (if not, the harness rebuilds from the 19-point `q_grid` and measures the difference).
- The origin of the "37% of posted props with no checked chance" figure (from the request; DECISIONS 11-30 cites 200 of 1,092 before 4a
  and 224 -> 300 per slate after).
