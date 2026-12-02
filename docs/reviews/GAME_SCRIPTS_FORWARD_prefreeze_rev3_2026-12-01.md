# GAME_SCRIPTS_FORWARD revision 3: adversary pre-freeze read (2026-12-01)

**Pre-freeze verdict: READY_WITH_CHANGES.** Three MUST changes, each one line of code or text plus one test; no leak; the
rule tells a calibrated forecast from a clearly miscalibrated one on the real stamps (item 2). Freeze once M1-M3 are on the
branch and the main session has checked the three diffs and the new tests; another full read is not needed.

Verdict: BLOCKED

(The freeze stays blocked until M1-M3 land. After that, nothing found here stops it.)

**Top finding (M1).** The backstop is not a cap in code. `look_state` (harness lines 646-657) counts every eligible date
before the run date and stops at the first one that reaches 750, even when that date is after 2027-03-28. It falls back to
the backstop only when 750 has not been reached by the day the run happens. So when 750 lands after the backstop, which the
gate projects for any freeze after about 12-10, **D depends on the day `run` is executed**. Synthetic check (scratch
`a4_backstop.py`, exit 0; 686 games by 03-28, 7 a day after): run on 03-30 gives D = 2027-03-28 (n 686); run on 04-08 gives
D = 2027-04-07 (n 756). Rule line 6 says the right thing; the code does not do it, and no test covers it
(`test_backstop_opens_the_look_with_fewer_games` only has fewer than 750 games in total). This is the "date-dependent result"
the one-look design is meant to prevent: the runner could pick the window by picking the run day.

Reviewed: branch `agent/modeler-game-scripts-forward-3` at `bff51557` (committer time 2026-12-01T17:59:46-06:00). Rule text
sha256 `7d43301d...` (reproduced with the awk recipe). Harness `f6ab710c...` and gate output `59a52cbc...` (both
reproduced). Pins in section 10: all eleven file sha256 prefixes reproduced on the tree; `nba/parlay` and `nba/export`
show no diff between 0774cf42, a744ffcc and origin/main tonight. Harness constants are identical to rev 2 (`a7760b7d`):
N_LOOK 750, N_MIN 600, BACKSTOP 2027-03-28, B 2,000, SEED 20261110, TOL_P 0.05, MISCAL_FLOOR 0.02, D_FLOOR -0.002,
TOL_S 0.03, S_MIN 150 / 2,000, UNFORECAST_MAX 0.05. So no threshold moved after the 2023-24 history was exposed again in
rev 3. Scope: the 8 files of the task (rev 2's gate_draft.json and review carried over); no scope creep.

## Model class and playbook check
Classes: P and D audit a **quantile and distribution layer** (Normal margin and Normal total over the injury-Elo rating);
S audits a **set and joint model** (Gaussian copula plus per-script shifts, combo mode).
1. *Information or capacity:* neither is added. This is a calibration audit of numbers already served. Agreed with the rule.
2. *Enough data for this class:* nothing is fitted. The forward n is limited by the schedule (789 games after a 12-03 freeze,
   613 after a 12-31 freeze). Power is re-derived by simulation below and agrees with the analytic gate to within MC error,
   except regular, where it comes out higher (0.90 against 0.82; the 2026 regular P is lower than the 2023-24 share, so its
   variance is lower).
3. *Test valid:* yes, apart from M1 (look date) and M2 (code identity is narrower than the code that runs). Real tips, 303 of
   303. Stamps strictly before tip, and the served number reproduced exactly (item 5). Integer support is checked: the
   outcome and forecast thresholds agree on the integer grid, and regular is the exact complement of the other four. One
   shape caveat goes to the diagnostics (S6): the served close chance includes 0.026 of mass on a final margin of 0, which
   cannot happen. The class's named failure, a shape wrong at the point that matters, is covered by reliability bins and the
   slope (descriptive).
4. *Lineage and inherited guards:* combo_eval (exploratory; grind's pass was a second look), combo_math B1, rev 1 review B1
   (served `mu_t`; fixed and verified here), M2 (frozen code: partly fixed, see M2 below), M3 (real clock: fixed), M4
   (run-s order: fixed), M5 (dropped legs: fixed).
5. *Scored against:* calibration-in-the-large inside a 0.05 tolerance (P), Brier against its own window mean (D), and
   descriptive leg Brier at the DraftKings main line (S). The class check asks for "reliability at the point that matters".
   Here the point is the script threshold itself, so calibration-in-the-large of the indicator is the right primary.
   Reliability and slope are descriptive.

Class check (combo mode): "no script is calibrated" is the starting point. The rule can only turn a chance's label from
`exploratory` into a measured statement. By default it does not try to validate the shifts. Agreed.

## Checks run (season <= 2024, label-free 2026 or synthetic only; no 2025 row read; no 2026 score of a forecast game read)

| # | check | command (scratch = `/private/tmp/claude-501/-Users-devin-Downloads-nba-prediction/c4bb930f-664e-4f29-8180-df82d6549509/scratchpad/adv_scripts3/`) | n | result | pass |
|---|---|---|---|---|---|
| 1 | rule, harness, gate hashes | `awk '/^=== RESULTS BELOW ===$/{exit} {print}' docs/prereg/GAME_SCRIPTS_FORWARD.md \| shasum -a 256`; `shasum -a 256` on harness and gate json | n/a | 7d43301d / f6ab710c / 59a52cbc | pass |
| 2 | label-free forecasts on real stamps | `.venv-1/bin/python -W ignore -m research.eval.game_scripts_forward_eval forecasts --data-root <scratch>/root` (backup `nba_20261201.duckdb`, facts copied about 18:02 CST), exit 0 | 303 games | means and p10-p90 equal section 5 to 4 dp; bad tip 0; one version v2; closed-form max dev 1.1e-16 | pass |
| 3 | harness vs tonight's served export | scratch `a1_served_compare.py` (export `data/export/latest` 17:35: `combo_2026-12-01.json` game block and script p, `export.duckdb` win_probs p_home), exit 0 | 8 games | `mu_t` max diff 0.0; `mu_m` 0.0; pregame block = combo block; P(script) vs served 4-dp p: max 4.8e-5, `round(P,4)` equals the served value on 32 of 32 | pass (to the export's 4-dp precision; 1e-9 is not comparable, S2) |
| 4 | product vs bivariate P(regular) at served rho -0.016 | scratch `a2_stamps_bivariate.py`, exit 0 | 303 stamps | max \|biv - product\| **3.57e-5** (max relative 2.6e-4; mean +8.8e-6); quadrature error at rho 0: 5e-16 | pass (claim "under 1e-4" holds) |
| 5 | is the middle-cell independence real? (history only) | scratch `a6_hist_dependence.py` on the backup, seasons 2022-24, prefix 002, first 100 games of each season skipped, expanding-mean `mu_t` proxy, exit 0 | 1,130 a season | joint - product: 2022 +0.013 [-0.002, +0.028]; 2023 +0.006 [-0.008, +0.020]; 2024 -0.013 [-0.026, +0.001] (game-level bootstrap, B 2,000) | pass: no stable dependence. Rho (-0.016) does not measure this; the real \|M\|-T link (overtime) is within +-0.013 and changes sign between seasons |
| 6 | regular = exact complement on integers | read `realised` (lines 260-271), `closed_form` (243-257); mutants "drop grind from regular", "`>=` to `>`" | n/a | for integer T, `not(T >= ceil(mu_t+12)) and not(T <= floor(mu_t-12))` is `floor(mu_t-12) < T < ceil(mu_t+12)`; the forecast uses the matching +-0.5 edges; both mutants caught | pass |
| 7 | window opens after the freeze, read from git | read `freeze_et_date` (189-196), `look_state` (645), `verify_frozen` (139-166) | n/a | window = ET date strictly after the freeze commit's committer time; commit found by message, must be unique and an ancestor of HEAD | pass (committer date can be set by hand: S7) |
| 8 | backstop caps D | scratch `a4_backstop.py`, exit 0 | 1,197 synthetic games | run 03-30 -> D 03-28 (n 686); run 04-08 -> **D 04-07 (n 756)** | **FAIL (M1)** |
| 9 | which code `run` executes | read `verify_code_unchanged` (169-175), served imports | n/a | diff covers `nba/parlay`, `nba/export` and the harness only; the served path imports `nba.markets.asof`, `nba.daily.{injury,schedule,store}`, `nba.db.connect`, `nba.explain`, `nba.props.full_support`; untracked files and a foreign `PYTHONPATH` are not checked; mutant "drop nba/export from CODE_PATHS" survived the suite | **FAIL (M2)** |
| 10 | freeze deadline vs floor | `schedule_2026` on facts, games after each freeze date through 03-28 | schedule | 12-24: 666 (633 at 95% coverage); 12-28: 637 (605); 12-29: 628 (597); **12-31: 613 (582)** | **FAIL (M3)** |
| 11 | pre-freeze leak: 2026 realised scripts | gate json walk (A block: counts, P means, leg counts only); gate source (2026 reads `game_id, game_date` and `home_pts > 0` only; history `season <= 2024`); `git grep` on origin/main served code; script-count study (seasons 2025-26 never read; its example games labelled 2025-xx are season 2024); `reports/`, prior reviews | n/a | no aggregate 2026 realised-vs-P script number found anywhere. Known, allowed exposure: the combo payload's per-player `hist` `[n, k]` per script (`combo_hist.attach_hist`) is a per-team realised script count on 2026, served nightly (S1) | pass |
| 12 | `forecasts` / `status` read no outcome | read 1029-1075, 989-1018; test `test_forecasts_is_draft_only_and_reads_no_outcome` | n/a | `final` is a SQL boolean; `mu_t` reads only earlier games; output is P summaries only; refuses once RULE_SHA256 is set | pass (docstring line 30 is false: S8) |
| 13 | item 2 simulation | scratch `a3_sim.py` via `run_sims.sh` (the harness's own `family_p` / `family_d`, B 2,000, its seeds), all exit 0 | 760 games / 101 dates (12-03 freeze), 617 / 82 (12-31 freeze); 1,000-2,000 draws | table below | pass |
| 14 | tests are real pins | scratch `a5_mutants.py`: 17 single-line mutants on a copy of the tree, both test files each time | 17 | caught 9 (outcome edges, regular, P(regular), rounding, comparison-only skip, latest stamp, N_LOOK, 36 h settle, bad-tip check); **survived 8**: MISCAL_FLOOR 0.02 -> 0, TOL_P 0.05 -> 0.06, words on the game CI instead of the date CI, D's BH dropped, UNFORECAST_MAX 0.05 -> 0.5, `nba/export` dropped from CODE_PATHS, B 2,000 -> 200, SEED changed | partial (S3) |
| 15 | lint, types, tests | `.venv-1/bin/ruff check <4 files>` exit 0; `ruff format --check` exit 0; `mypy` on the two modules exit 0; `pytest -q --no-cov` on the two test files: **62 passed, exit 0** | n/a | clean | pass |

Shuffled labels, knockout and replication do not apply: no result exists and nothing is fitted. Planted future on `mu_t`
is pinned by `test_planted_future_and_other_seasons_leave_mu_t_unchanged` (and verified in the rev 1 review).

## Item 2: can a calibrated forecast pass and a miscalibrated one fail?
Real served blocks from the 303 stamps were resampled into the real post-freeze schedule. Each simulated look holds every game
through the first date that reaches the target, so the target game count is slightly exceeded. Outcomes were drawn per game
from the served chances: the margin class (blowout / close / middle) and the total class (high / low / middle). Regular is
the middle x middle cell, so the five labels have the real overlap structure. `r_date` is a latent same-night correlation on
the total (0.05 gives a date design effect of about 1.2, which matches the 2023-24 high/low design effects of 1.15-1.22).
"hist" uses the 2023 gaps (blowout -0.030, close -0.042, high -0.024, low +0.043, which imply regular +0.026), "2x" doubles
them, and "edge" puts every gap at the tolerance. MC standard error is at most 0.011 (2,000 draws) or 0.016 (1,000 draws).
Words come from the harness's `family_p` and `family_d` unchanged.

| scenario | n games / dates | draws | P(CALIBRATED) blowout / close / high / low / regular | P(MISCALIBRATED) same order | any MISCALIBRATED (family of 5) |
|---|---|---|---|---|---|
| truth, r 0 | 760 / 101 | 2,000 | 0.661 / 0.761 / 0.769 / 0.769 / 0.894 | 0.018 / 0.016 / 0.013 / 0.013 / 0.018 | 0.064 |
| **truth, r 0.05** | 760 / 101 | 2,000 | **0.679 / 0.735 / 0.615 / 0.637 / 0.901** | **0.016 / 0.015 / 0.015 / 0.013 / 0.018** | **0.065** |
| truth, r 0.05, 12-31 freeze | 617 / 82 | 1,000 | 0.518 / 0.594 / 0.453 / 0.500 / 0.815 | 0.017 / 0.010 / 0.009 / 0.016 / 0.008 | 0.053 |
| hist (2023 gaps), r 0 | 760 / 101 | 2,000 | 0.228 / 0.073 / 0.416 / 0.074 / 0.384 | 0.373 / 0.666 / 0.279 / 0.634 / 0.354 | 0.899 |
| hist (2023 gaps), r 0.05 | 760 / 101 | 2,000 | 0.220 / 0.066 / 0.332 / 0.066 / 0.370 | 0.349 / 0.671 / 0.260 / 0.548 / 0.367 | 0.866 |
| hist, r 0.05, 12-31 freeze | 617 / 82 | 1,000 | 0.184 / 0.062 / 0.239 / 0.045 / 0.331 | 0.255 / 0.543 / 0.210 / 0.435 / 0.260 | 0.788 |
| **2x hist, r 0.05** | 760 / 101 | 2,000 | **0.004 / 0.000 / 0.034 / 0.001 / 0.035** | 0.949 / 1.000 / 0.816 / 0.995 / 0.905 | 1.000 |
| 2x hist, r 0 | 760 / 101 | 2,000 | 0.004 / 0.000 / 0.032 / 0.000 / 0.038 | 0.946 / 1.000 / 0.885 / 0.998 / 0.894 | 1.000 |
| every gap at +-0.05, r 0.05 | 760 / 101 | 1,000 | 0.032 / 0.022 / 0.018 / 0.030 / 0.045 | 0.832 / 0.890 / 0.827 / 0.761 / 0.881 | 0.994 |

D family (INFORMATIVE rate): truth blowout 0.43-0.45, close 0.25, **regular 0.000 in every scenario**. Null (true chance =
window mean, `dnull`, 1,000 draws): blowout 0.000, close 0.001, regular 0.000. So D's false-positive rate is near zero, and
regular in D has no power at all (C2).

Reading:
- **A perfect forecast is falsely called MISCALIBRATED in 1.3-1.8% of looks per script and 6.5% for the family**, under the
  10% bar. BH over five dependent tests holds its level here.
- **A clearly wrong forecast (2x the 2023 gaps) is called CALIBRATED in at most 3.5% of looks** (regular and high-scoring),
  under the 20% bar. At the tolerance edge the rate is 1.8-4.5%.
- The cost is power, as the gate says: a perfect forecast earns CALIBRATED in only 62-74% of looks for the four (90% for
  regular), and 45-59% after a 12-31 freeze. The rest are INCONCLUSIVE, not failures. The app must render INCONCLUSIVE as
  "not enough games to tell" (S4).
- At the 2023 sizes (inside the 0.05 tolerance), CALIBRATED is the rule doing what it says ("within 0.05"). It is not a
  false pass.

## MUST (before the freeze)

**M1. Cap the look date at the backstop.** `research/eval/game_scripts_forward_eval.py` line 646: change
`elig = w.filter(pl.col("final") & pl.col("stamped") & (pl.col("et_date") < today))` to
`elig = w.filter(pl.col("final") & pl.col("stamped") & (pl.col("et_date") < today) & (pl.col("et_date") <= BACKSTOP))`.
Add a test: 7 games a day from 12-21 (686 through 03-28, 756 through 04-07). A run on 04-08 must give `look_date ==
BACKSTOP` and `n_at_look == 686`. Rule line 6: append "D is never later than 2027-03-28, whatever day the run happens." Why:
without the cap, the window depends on the run date, and the gate projects the backstop to bind for any freeze after about
12-10.

**M2. The look must execute the freeze commit itself, not only unchanged `nba/parlay` and `nba/export`.**
`verify_code_unchanged` (lines 169-175) should refuse unless all three of these hold:
- `git rev-parse HEAD` equals the freeze commit;
- `git status --porcelain --untracked-files=all -- nba research/eval` is empty;
- `Path(combo.__file__).resolve()` and `Path(combo_stage.__file__).resolve()` are inside `repo`.

Add one test per condition. Rule 4.1, third bullet: replace "any difference in `nba/parlay`, `nba/export` or the harness
between the freeze commit and the tree that runs" with "the tree that runs is not the freeze commit itself (HEAD equals it,
with no tracked or untracked change under `nba/` or `research/eval/`), or the served modules are imported from another tree".
Why: the served path imports `nba.markets.asof`, `nba.daily.injury/schedule/store`, `nba.db.connect`, `nba.explain` and
`nba.props.full_support`, none of which are covered. Section 10 already says to run from a detached worktree at the freeze
commit, so this only enforces what the text promises (rev 1's M2 lesson).

**M3. Move the freeze deadline from 2026-12-31 to 2026-12-28 (or earlier).** The header, the section 5 table ("yes for a
freeze on or before 12-31") and section 6 ("If the freeze has not happened by 2026-12-31") all change to 12-28. Why: 4.1
tolerates 5% `unforecast` games without voiding. A 12-31 freeze schedules 613 games through the backstop, which is 582 at
95% coverage, under the 600 floor. 12-28 gives 637 (605); 12-24 gives 666 (633). Non-negotiable 8 requires the gate to be
passable on the data the rule will run on, including the slack the rule itself allows.

## SHOULD

- **S1. Name the per-player script counts as a known exposure.** Section 8 should list it, and section 6 should allow it by
  name: the combo payload's `hist` `[n, k]` per script (`nba/parlay/combo_hist.py` `attach_hist`, `past_scripts`), served
  nightly and visible to Devin and the app. It is a per-team realised count of blowouts, close games and so on in 2026, and
  summing one full-time player per team gives the season's realised shares. With the mean P published in section 5, that is
  most of a blowout/close calibration number. Nothing can change after the freeze, so it cannot tune the rule. But
  "no session has computed 2026 script shares" should say that the app makes them computable and that nobody sums them.
- **S2. Change the export equivalence target from 1e-9 to the export's precision.** Sections 0 and 10 should say "if the
  export adds it, it must equal round(formula, 4) on every game" (or compare the unrounded value before the export rounds).
  The export rounds P(script) to 4 dp (check 3), so a 1e-9 equivalence test against the payload cannot pass.
- **S3. Pin the constants and the binding CI with tests.** One test should assert TOL_P 0.05, MISCAL_FLOOR 0.02, D_FLOOR
  -0.002, TOL_S 0.03, N_LOOK 750, N_MIN 600, BACKSTOP, B 2,000, SEED 20261110, UNFORECAST_MAX 0.05 and CODE_PATHS. A second
  test should show that a frame whose game CI lies inside +-0.05 but whose date CI does not gets INCONCLUSIVE, not
  CALIBRATED. A third should show that D's word needs `p_bh < 0.05`. Eight mutants survived the suite (check 14). The freeze
  commit pins the harness, but a pre-freeze edit to a constant would only be caught by a human reader.
- **S4. Add display wording for each word.** In section 9: INCONCLUSIVE is shown as "not enough games to tell (n, CI)",
  never as a failure. CALIBRATED for high- and low-scoring certifies a near-constant base rate (P 0.254-0.271, which is
  `sd_t` and the season's scoring level), not game-level information. No family-level summary ("the scripts are
  calibrated", "k of 5 passed") is shown without the family size and the per-script words. Under truth, P(at least one
  CALIBRATED) is 0.999 (table), so an "at least one" statement carries no information.
- **S5. Reliability bins for regular** (rule 4.2, `REL_BINS`). The bins [0, .15, .20, .25, 1] leave two of four bins empty:
  the label-free P range on 303 stamps is 0.117-0.190 (p10 0.162, p50 0.183). Use [0, .16, .18, 1], chosen from the
  label-free P distribution only. This is descriptive, but empty bins print nothing.
- **S6. Add two integer-support diagnostics to 4.2.** The forecast's mass on |M| < 0.5 (mean 0.026 on the 303 stamps, inside
  the served close chance of 0.279) and the realised overtime share. A margin of 0 cannot happen: regulation ties go to
  overtime and usually end close and high-scoring. Printing both lets a close or high-scoring miss be read correctly.
- **S7. Cross-check the freeze date.** `freeze_et_date` trusts the committer date, which can be set by hand. Refuse if the
  freeze commit's committer date is earlier than its first parent's committer date. Have the freeze's DECISIONS row carry
  the push time, and print both in results.
- **S8. Small text fixes.**
  - Harness docstring line 30 ("A `LookState` comes only from `look_state`") is false; `cmd_forecasts` builds one. Reword it.
  - The rule header asks for a re-review "returning READY_TO_FREEZE"; the review words are READY / READY_WITH_CHANGES /
    NOT_READY.
  - Rule 4.1 bullet 2 ("whose stamp is at or after the tip") can never fire, because `window_rows` already drops post-tip
    stamps, which then count as `unforecast`. Say so.
  - One stamp whose `tipoff` differs from the schedule voids every word, even if an earlier valid stamp exists. That is
    conservative and fine, but state it.

## Item 3 and 4 notes (no change required)
- The product formula is the right default (C3a). Against the served bivariate, the largest difference is 3.57e-5. The
  dependence that actually matters (overtime ties close games to high totals) is not measured by rho -0.016. On 2022-24
  history it is within +-0.013 and changes sign between seasons (check 5). If it were real, it would show up as a regular gap
  that the margin and total diagnostics do not explain, and 4.2 already prints both.
- The regular S cell under C1-b (134-157 projected against 150) keeps its pre-existing 150 floor. That floor was not chosen
  after the projection, and the projection uses only label-free counts plus exposed history. Honest as written.
- Multiplicity: P is BH over five, on MISCALIBRATED only. CALIBRATED is intersection-union per script. D is BH over three.
  S has no BH by default. Family-wise false MISCALIBRATED is 6.5% under truth. The verdict order (INTEGRITY_FAIL, then
  INSUFFICIENT_DATA, then words; CALIBRATED wins a tie with an offset printed) is coded as written (`score_games`,
  `_score_window`).
- The date CI binds. With about 100 dates the percentile bootstrap held its level in simulation (MISCALIBRATED 1.3-1.8%
  against a nominal 2.5% per tail before BH).

## Item 6: is the default narrowing right?
Yes. The script-count study found pre-game script chances barely beat base rates (-0.041 nats a game) and explain 0% of
player surprise. A word on S would certify a number that conditions on the outcome. With C1-a the rule claims only "this
chance is calibrated within 0.05".
- A pass licenses one sentence per chance: "checked on 2026-27: said x%, happened y% [CI]".
- A fail licenses showing the offset, with the label kept.

No wording in the rule lets a pass read as "scripts help player forecasts": section 1 disclaims it, section 0 keeps "if this
happens" on every panel, and section 9 limits the sentence to the chance. Residual risk: the checked chance sits beside
the player panels, so S4's display line should also say that the panels stay `exploratory`.

## Devin's choices
- **C1 family S:** recommend **(a) descriptive**. It costs nothing, and C1-b spends a BH family on a number that conditions
  on the outcome and whose regular cell is likely below its floor.
- **C2 regular in D:** recommend **(b) out (D m = 2), with regular's dBrier printed descriptively**. Regular's INFORMATIVE rate
  is 0.000 in every simulated scenario, including truth. Keeping it raises BH m from 2 to 3 for blowout and close, and buys
  nothing. "The fifth script joins every family" is symmetry, not a reason.
- **C3 P(regular):** recommend **(a) product** (max 3.6e-5 from the bivariate; no new parameter).
- **C4 look size:** recommend **(a) keep 750 / backstop**, with M1 applied. Lowering to 700 trades a little power for an
  earlier look, and the backstop already bounds the wait.
- **C5 (added): freeze deadline.** M3 sets 12-28 as the hard limit; recommend **freezing by 12-10**. Under truth, P(CALIBRATED)
  falls from 0.62-0.74 to 0.45-0.59 between a 12-03 and a 12-31 freeze (table), and after 12-10 the backstop binds.

## Priors
Section 13 states every prior as a scorable event (word probabilities per script, gap intervals, logistics), and they match
`docs/PREDICTIONS_LEDGER.md` (5bb0d50a) line for line. Against the simulation: a P(regular CALIBRATED) of 0.40 with an
expected gap of +0.020 is consistent (simulated 0.37-0.38 at +0.026). A P(blowout CALIBRATED) of 0.35 with -0.020 is
plausible (0.22 at -0.030; 0.68 at 0). Nothing to change.

## Single biggest risk if the rule is wrong
The look date is chosen by when someone runs it (M1). The next risk is a run from a tree whose unpinned modules have moved
(M2). Both are mechanical and fixed in a line each.

## Not verified
- The S-leg count under the 4a pairing (the odds store is locked by tonight's live capture); 11-29's zero legs on 10 games
  (cause unchecked by the modeler and by me).
- That the export's `mu_t` equals the harness on earlier nights. Only tonight's 8 games were compared, and every one was
  exact.
- `run-s` end to end on real data (it cannot run before the look).
- The history dependence check uses an expanding-mean `mu_t` proxy, not the app's `game_mu_t`.

## Proposed rows (drafted, not appended)
- PREDICTIONS_LEDGER scoring of the main session's prior for this read: "P(READY or READY_WITH_CHANGES, no blocker) 0.40"
  resolves to READY_WITH_CHANGES. M1 is a correctness bug in the look-date code with a one-line fix, not a design blocker,
  so the main session should score it as it reads its own wording. "P(pre-freeze leak found) 0.10" resolves to no.
- DECISIONS (after Devin rules on C1-C5): "GAME_SCRIPTS_FORWARD rev 3 pre-freeze read READY_WITH_CHANGES (M1 backstop cap,
  M2 freeze-tree identity, M3 deadline 12-28); C1 a, C2 b, C3 a, C4 a, freeze by 12-10. Reverse if: a later read finds a
  2026 aggregate exposure, or the schedule moves the 12-28 count under 632."
