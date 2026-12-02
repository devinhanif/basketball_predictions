# LINEUP_CLASS: lineup-situation classes as features of the minutes model (pre-registration DRAFT)

Status: **DRAFT, not frozen, nothing fitted.** Drafted by the modeler 2026-12-02 on branch `agent/modeler-minutes-align`.
The main session reads it with Devin and commits `prereg(LINEUP_CLASS): <sha256>` before any fit.
Season labels: 2023 = 2023-24 (select), 2024 = 2024-25 (report), 2025 = frozen holdout never loaded, 2026 = live log.
Advice or momentum: **Devin's request** ("maybe metadata classification on lineup"). Claude's advice: **do not run it**
unless the gate's premise check below shows a residual the live P(play) and minutes model do not already explain. The
record says feature groups tie or lose here, and the exploratory signal is mostly information production already uses.

## Why this rule exists
The exploratory 2023 look (`docs/reviews/minutes_alignment_2026-12-02.md` Part B; base minutes hurdle, NOT the live
P(play); classes fixed before any error was read, sha256 d7e23590) found the error concentrated in a few classes:
returning players (absent from the team's last 3+ games and not listed out: play rate 0.22 against a mean forecast P(play)
of 0.68, Brier 0.41, 4,746 rows); questionable players (play rate 0.54 against 0.88); fringe players (conditional
bias +3.9 min); teams with 2+ usual starters out (the players who played were under-forecast by 3.5 min [2.9, 4.2],
1,052 played rows). Most of that is information the live system already has in other places: the report status and
recent-role P(play) (R19, PPLAY_MINUTES_VALID T482) and the props model's vacated-minutes features. What is plausibly
new for the MINUTES model is K1 (usual starters out, as a team-level input to each teammate's minutes) and K4 (new team).

## Lineage
RECENT_ROLE / RECENT_ROLE_FULL / RECENT_ROLE_HOLDOUT (T457-T462; recent-role minutes, survives), WORKLOAD (T451, carried
by last-game minutes), PPLAY_MINUTES_VALID (T482, R19 beats production P(play)), RETURNING_TEAMMATE(_2), QUESTIONABLE_STREAK,
EXPECTED_ABSENCE, MINUTES_V2 (T162-T173; minutes gain did not reach props in 2024), F11_LINEUP_CONTEXT (T244-T251, null),
TEAM_BUDGET (harm). And the one leak that slipped through three experiments: `opp_adjusted_ridge`, a NULL pattern.

## Hypothesis
H1: adding the K1-K6 class features (definitions exactly as the note's Part B section) to the live minutes model's
conditional-minutes head lowers continuous minutes CRPS by at least 0.10 min AND carries to pts integer CRPS by at least
0.005 against the live model. H0: no change.

## Arms
- **M0:** the live minutes model as served (hurdle with the live P(play) source per row, `p_play_source`), replayed as-of.
- **M1:** M0's mu head refit with the six class features appended (K1 count 0/1/2+, K2 flag, K3 flag, K4 flag, K5 status,
  K6 role), same learner, same window, same seed; P(play) unchanged (K5 and K2 enter only the mu head; P(play) is R19's).
- Props: the stat distributions recomputed with M1 minutes through the production path (as MINUTES_V2 A1).
- Knockouts (descriptive, fixed now): M1 minus each class group one at a time (six arms).

## Metric, floor, CI, multiplicity
- Minutes: continuous CRPS of minutes given played, M1 minus M0, floor -0.10 min.
- Props: BH over 4 stats (pts, reb, ast, fg3m), integer CRPS, M1 minus M0, floor -0.005, game-clustered paired bootstrap
  (2,000, seed 0), one-sided upper bound < 0. Report season 2024 decides; 2023 must agree in sign (nothing is selected).
- Guards: |bias| <= 0.5 (pts); 80% coverage in [0.75, 0.85]; no class slice worse than +0.01.
- **Concentration guard (the opp_adjusted_ridge fingerprint):** if one class group's knockout removes more than 70% of the
  gain, the result is flagged and goes to the adversary before any label; it is not a PASS until that group's
  missingness and as-of audit is repeated by a second hand.

## Missingness audit (before any score; a fail stops the run)
- NULL-gap by realised-minutes bucket (< 10, 10-20, 20-30, 30+) for every class input: report status present vs absent;
  usual-starter flag computable vs not (a team's first 10 games); new-team history present vs not. Limit 2 pp, as
  MINUTES_HAZARD 5a.
- The report itself: share of games with any official report at T-60 (2023: 1,317 of 1,318 games have a report row), and
  the share of roster rows "not listed", by month and realised-minutes bucket.
- Planted future: replace each class input with its post-tip value (report after tip, tonight's starters, tonight's box
  membership) on a copy; the harness must refuse or the inputs must change; and shift tonight's box by one game: the
  features must not change (0 rows).
- Placebo: K1-K6 permuted across players within a team-date (derangement); the gain must vanish.

## Minimum-data gate (non-negotiable 8; class sizes measured 2026-12-02 on 2023 only, roster rows)
K1: 0 starters out 28,529 rows / 1 out 7,305 / 2+ out 1,280 (106 games); K2 returning 4,746; K3 back-to-back 5,838;
K4 new team 1,447 (688 games); K5 questionable 1,769, probable 633, available 711, doubtful 205; K6 starter 10,650,
rotation 10,560, fringe 15,904. 2024 class sizes NOT measured (2024 was not loaded today); the gate requires each slice
with >= 300 played rows in 2024 and a power half-width <= 0.005 on pts at the full 2024 n (MINUTES_V2's pts half-width
was 0.003 at 27,583 rows, so the full-sample test is powered; the slices are not).
**Premise check required before freezing (label-free on M0's inputs plus 2023 outcomes, select season only):** with the
LIVE P(play) source (R19) instead of the base hurdle, re-read the K2 and K5 Brier gaps. If R19 already closes them (as
T482 suggests), only K1 and K4 remain and the rule is redrafted with those two, or dropped.

## What each choice protects against
Fixed class definitions written before any error by class: no class tuning. P(play) untouched: no double counting of the
report. Knockouts and the concentration guard: the single-group fingerprint. Missingness audit: the NULL-pattern leak.
Planted future and box shift: as-of errors. Placebo: era or team-level shifts.

## Kill criteria
Premise check shows R19 closes K2/K5 and K1/K4 carry under 10% of squared error: drop. Any missingness gap > 2 pp: stop.
Minutes pass without props (the MINUTES_V2 pattern): recorded as a minutes-only finding, no props claim, closed.

## 2025
Never, unless it passes 2024 under every guard and Devin asks; then one logged touch.

## Playbook check
- Class: gradient-boosted trees / hurdle (features added to the minutes head).
- Information or capacity? Mostly re-expression of information production has (report, recent role); K1 at the minutes
  level and K4 are the only plausibly new parts.
- Enough data? Trees on 2-4 seasons; the small classes (K4 1,447 rows, K1 2+ 1,280) are thin for a tree to learn.
- Valid test? Real tips, played rows, integer grid, live P(play) source in both arms, placebo, planted future.
- Lineage: RECENT_ROLE, WORKLOAD, PPLAY_MINUTES_VALID, MINUTES_V2, F11; guards carried: missingness 2 pp, planted future.
- Scores against: CRPS; no market claim.

## Prior (for PREDICTIONS_LEDGER)
P(premise check leaves enough to freeze) 0.35. P(props PASS on pts in 2024 | frozen) 0.08. Expected pts delta -0.001
(80% interval -0.003 to +0.001). Expected minutes CRPS delta -0.05 min (80% interval -0.15 to 0.00).
