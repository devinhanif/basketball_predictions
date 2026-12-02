# GAME_SCRIPTS_FORWARD: do the five game scripts happen as often as the app says, on the 2026-27 live log? (pre-registration)

Status: **DRAFT, revision 4 (Tue 2026-12-01 late evening CST; NOT FROZEN).** Revision 0 13:05 CST 2026-11-10; revision 1 Devin's five
choices and the harness; revision 2 the adversary pre-freeze review (B1, M2-M5, minors); revision 3 the regular game as a fifth scored
script, the fan-word labels, the new pins on `main`, family S descriptive by default; revision 4 the adversary's read of revision 3
(`docs/reviews/GAME_SCRIPTS_FORWARD_prefreeze_rev3_2026-12-01.md`, READY_WITH_CHANGES: M1-M3, S1-S8) and the choices C1-C5 with their
defaults (section 11). Nothing in this file has been scored on any game, and no 2026 script outcome has been computed by anyone for this draft
(section 8).
- **How it becomes the rule:** the main session commits `prereg(GAME_SCRIPTS_FORWARD): <sha256>` of everything above the line
  `=== RESULTS BELOW ===` (`awk '/^=== RESULTS BELOW ===$/{exit} {print}' docs/prereg/GAME_SCRIPTS_FORWARD.md | shasum -a 256`), with the
  status line changed to FROZEN in the same commit, and the harness's `RULE_SHA256` set in that same commit. Remaining before the freeze:
  Devin's choices in section 11 (C1-C5), and the main session's check of the M1-M3 diffs and their tests (the reviewer asked for no
  further full read). **Hard deadline: the freeze commit is dated 2026-12-28 (ET) or earlier**; after that the window cannot reach the
  600-game floor at the 95% coverage the rule tolerates (section 5), and the harness refuses a later freeze. **Target: freeze by
  2026-12-10**, so the look is at 750 games and not at the backstop.
- **Origin:** Devin, 2026-11-10 12:52 (DECISIONS 56adf8f7), piece 4 of "how a game can play out"; Devin 2026-11-30: the 4a fix lands first,
  then this rule freezes with the new pins; Devin 2026-12-01: the script-count study's outcome (keep four, change the labels) and a named
  regular game as a fifth scored script. **Follows advice** (Claude recommended a forward test before any script number loses its
  `exploratory` label); the fifth script is **Devin's choice** after the study. Supersedes `docs/contracts/combo_script_forward_rule_DRAFT.md`.
- **Season labels** are `games.season`. Scored: season 2026 regular-season games (game id prefix `002`) dated after the freeze. Season 2025
  is never read (section 4.4).

## 0. The five scripts (definitions, labels, display)
Every label is a function of two numbers after the game, the final margin `M` (home minus away, overtime included) and the final total `T`
(overtime included), and one number before it, the expected total `mu_t` the app serves for that game (rule line 2: the payload's value,
rounded to 2 decimals). Thresholds are unchanged from `combo_params_v1.json` definitions `{15, 5, 12.0}`.

| id (code) | fan label (display) | definition | in words |
|---|---|---|---|
| `blowout` | **Blowout** | `|M| >= 15` | someone wins by 15 or more |
| `close` | **Close game** | `|M| <= 5` | decided by 5 or fewer |
| `shootout` | **High-scoring** | `T >= ceil(mu_t + 12)` | at least 12 more points than expected tonight |
| `grind` | **Low-scoring** | `T <= floor(mu_t - 12)` | at least 12 fewer points than expected tonight |
| `regular` | **Regular game** | `6 <= |M| <= 14` and `floor(mu_t - 12) < T < ceil(mu_t + 12)` | none of the four: decided by 6 to 14, and the total less than 12 points from the expected total either way |

- **Overlaps.** Blowout and close cannot both happen; high- and low-scoring cannot both happen. A margin script and a total script can
  combine (a close high-scoring game, a low-scoring blowout): nine margin x total cells in all. **Regular is exactly the complement of the
  union of the four**, so it overlaps none of them and is the one middle cell. The five shares do not sum to 1 (the four overlap).
- **Its chance before tip.** `P(regular) = (1 - P(blowout) - P(close)) x (1 - P(shootout) - P(grind))`, the four being the served
  `combo.script_prior` values on the rounded payload block. The margin and the total are taken as independent, as each served chance already
  is one axis at a time; the served margin-total latent correlation (-0.016, `combo_params_v1.json` corr `game/margin/total`) moves this by
  under 1e-4 (test `test_served_margin_total_correlation_moves_regular_by_under_1e4`). No new parameter is fitted.
- **Display wording this rule covers.** The five fan labels above, with "these can combine, for example a close high-scoring game" beside
  the four. The chance of each script carries `exploratory` until this rule gives that script a word. **Per-script player shifts are "if
  this happens" views, not forecasts**: the app must not present a script-conditional player number as a prediction of the game; whatever
  family S shows (section 2 line 8), that wording stays. The regular game has no player shift: its "if this happens" view is the
  unconditional number.
- **Not served yet.** On `main` the payload carries the four (`scripts.{blowout, close, shootout, grind}`); `regular`, its chance and the
  fan labels are an app/export change owned elsewhere (section 10). This rule scores the formula above whether or not the app shows it by
  the look; if the export adds it, the served 4-decimal value must equal `round(formula, 4)` on every game (the export rounds P(script) to 4
  decimals; the harness's own formula is exact and is what is scored).

## 1. Hypotheses
- **H-P (primary, calibration of P(script)).** For each script s of the five, the pre-tip chance (the served `combo.script_prior` for the
  four; the product above for regular) matches how often s happens: |realised share - mean P(s)| is within 0.05.
- **H-D (secondary, does the game-to-game variation mean anything).** For blowout and close, P(s) scores better than a constant equal to
  its own window mean. Regular's chance also varies by game (through the margin), but its resolution is far below any detectable size
  (section 5); its dBrier is printed with no word (C2 default b).
- **H-S (descriptive by default; words only under Devin's alternative C1-b).** For each script, the script-conditional P(over at the main
  line | s happened) the app shows when a user picks s, against the unconditional calibrated P(over), on the legs of games that realised s.
- **Not claimed either way:** that anyone can predict the script, that script chances improve a player forecast (the script-count study
  found they do not before tip, section 12), or any edge. Scripts have no price in this rule and none is compared.

## 2. The rule in twelve lines
1. **Games.** Season 2026, game id prefix `002`, slate ET date strictly after the ET calendar date of the freeze commit's committer time
   (read from git; the main session merges with `--no-ff`). Scored iff final (`home_pts > 0 AND away_pts > 0`) and a production
   `rung0_injury_elo` `win_prob_home` row that is not `comparison_only` exists with `made_at < tipoff` where `tipoff` equals the schedule's
   real tip (facts `tips_at`). The latest such row is used. A final game without one is listed `unforecast` (the app's `rung0_mov_elo`
   fallback is not scored).
2. **Forecast: the app's number, through the served code pinned at the freeze (section 10).** `mu_m = gm.margin_mu(p_home)`;
   `mu_t = combo_hist.game_mu_t(hist_frame(combo_stage.history_rows(src, day, LIVE_SEASON)), gm, home, away, day)` per slate day (season
   2026 games only dated before the slate; the league fallback when there is none), exactly as `combo_stage.build` computes it on `main`;
   `sd_m`, `sd_t` and the five numbers from `data/parlay/joint_model.json` sha256 `a2b4c4a9` (fit 2022-24, no refit ever inside this rule).
   `mu_m`, `mu_t`, `sd_m`, `sd_t` are rounded to 2 decimals (`combo_build.build_game_payload`). P(s) = `combo.script_prior(s, game, shared)`
   on the rounded block with definitions `{15, 5, 12.0}` (`combo_params_v1.json` sha256 `1a85bb31`; `line_cal_map_v1.json` sha256
   `c46aef41`) for the four; P(regular) by section 0.
3. **Outcomes.** From the final score and the same rounded `mu_t`, by section 0's table. Overtime counts (final score).
4. **Primary metric (family P, m = 5).** Per script, `gap_s = realised share - mean P(s)` over scored games. 95% CI: percentile bootstrap
   over slate DATES (B = 2,000, seed 20261110); the game-level CI is printed beside it (each game is one row, so it is the iid CI).
5. **Primary words, per script.** CALIBRATED: the date CI lies inside [-0.05, +0.05]. MISCALIBRATED: the two-sided date-bootstrap p-value
   for gap = 0, BH-adjusted over the five scripts, is < 0.05 and |gap| >= 0.02. INCONCLUSIVE: neither. If both hold (possible only with a
   CI half-width below 0.015, not reachable this season), the word is CALIBRATED and the offset is printed beside it.
6. **One look.** At the first slate date D on which the window holds >= 750 scored games, counting only dates before the run date; run after
   every game through D is settled (final, or listed `unplayed_or_postponed` 36 h after its tip). Backstop: if 750 is not reached by
   2027-03-28, D = 2027-03-28. Below 600 scored games at D: every word is INSUFFICIENT_DATA. `run` reads the real clock only (no command
   takes a date, no function takes a clock) and opens only when the real ET and UTC dates are past D and the database itself lists games
   dated D or later. **D is never later than 2027-03-28, whatever day the run happens** (only games dated on or before the backstop count
   toward the 750). No interim look at any outcome number of this rule.
7. **Family D (m = 2: blowout, close).** dBrier = Brier(P(s)) - Brier(c_s), c_s = the window mean of P(s) over scored games
   (label-free). INFORMATIVE: dBrier <= -0.002 and the date CI upper < 0, with the one-sided p BH-adjusted over the two; else NOT_SHOWN
   (underpowered, section 5; NOT_SHOWN is not "no information"). Regular's dBrier, its date CI and raw one-sided p are printed with no word.
8. **Family S legs (descriptive by default).** DraftKings main x.5 over legs exactly as the `line_cal` export defines them on `main`
   (a88b4142, the 4a pairing: the newest two-sided non-alternate DraftKings pair received at or before the production row's
   `prop_lines.paired_through`, which is its own `made_at` or, when the row is the latest and unchanged, the newest pretip run of its model
   that covered the game; strictly before tip; `docs/contracts/line_cal_export_v1.md`), stats pts, reb, ast, fg3m, played only (DNP voided),
   on games that realised s. U = `p_over_cal`. For the four, C_s = `1 - Phi((a - mu) / sigma)`, `a = Phi^-1(1 - U)`, `(mu, sigma)` from
   `combo_params_v1.json` `script_params[(s, stat, role)]`, role `starter` iff the served `starter_rate >= 0.5`. For regular, C = U (no
   shift). Only legs the app shows conditionally enter (the drop rule of `game_scripts.best_picks`: U > 0.75, raw P at the main line >=
   0.80, or C_s > 0.75 are excluded and printed as a slice).
9. **Family S output.** Per script, printed with no word: legs, games, realised over rate, mean U, mean C_s, paired Brier C_s - U with a
   GAME-clustered 95% CI (B 2,000, seed 20261110), realised over rate - mean C_s with its game-clustered CI, by stat x role, and the
   same-player joint ratio. Under Devin's alternative C1-b (section 11) the rev 2 words apply instead: (S-i) paired Brier CI upper < 0 with
   the one-sided p BH-adjusted over the four (regular has no S-i: C = U makes it identically 0); (S-ii) gap CI inside [-0.03, +0.03];
   CONDITIONAL_CALIBRATED (S-i and S-ii), IMPROVES_BUT_OFF (S-i only), UNSHIFTED_CALIBRATED (regular, S-ii), NOT_SHOWN (else),
   INSUFFICIENT_DATA (< 150 realised games of s or < 2,000 legs).
10. **S waits for LINE_CAL_LIVE.** Family S reads DraftKings `p_over_cal` outcomes on 2026 legs, which is LINE_CAL_LIVE's S3 cell. S is
    computed only after LINE_CAL_LIVE's look is recorded (its frozen harness output `reports/prereg_line_cal_live/results.json` exists);
    if it is not, the primary run writes S as DEFERRED and `run-s` computes S later at the same D, never early.
11. **Multiplicity.** Declared families, BH within each: P (m = 5, on MISCALIBRATED), D (m = 2), and only under C1-b S (m = 4, on S-i).
    CALIBRATED, CONDITIONAL_CALIBRATED and UNSHIFTED_CALIBRATED are per-script equivalence (intersection-union) labels, so BH is not applied
    to them; the family size is stated. No word in one family depends on another.
12. **Nothing changes after the look.** No definition, threshold, parameter, band or window changes. A new question gets a new id; at most
    one pre-registered follow-up (section 9).

## 3. Why these choices (what each protects against)
| choice | protects against |
|---|---|
| forward only, after the freeze; pre-freeze 2026 games reported once at the look, labelled PRE_FREEZE, no word | a rule written by someone who could have seen the season's scoring level; the post-amendment second look that sank grind's 2023-24 label (B1) |
| frozen game model, definitions and script params; recomputed by code pinned at the freeze, run from the freeze tree | a "calibrated" label for a number tuned on the season it is judged on; a later export change silently changing what is scored |
| the served functions themselves (`history_rows`, `game_mu_t`, `build_game_payload` rounding, `script_prior`), not a re-implementation | the rev 1 failure (B1): a harness number that was not the app's number |
| comparison-only win rows skipped, as the export's `_win_p` | a later comparison row replacing the production stamp |
| latest production stamp strictly before the real tip; tip equal to the schedule | post-tip inputs; a proxy tip (BEST_PRACTICES: real tip times) |
| outcome thresholds use the same pre-tip `mu_t` | a realised definition that moves with information the forecast did not have |
| regular defined as the complement of the union of the four, from the same two numbers and thresholds | a fifth script with its own tuned thresholds; overlaps that make the five shares impossible to read together |
| P(regular) as the product of the served axis chances, no new parameter | a fifth number fitted after the script-count study looked at 2022-24 |
| tolerance 0.05 (practical floor) | a "calibrated" word for a number off by more than one game in twenty; 0.04 cannot pass this season (section 5) |
| MISCALIBRATED needs BH over five and |gap| >= 0.02 | five chances at a false alarm; a "miscalibrated" word for a gap nobody would notice |
| date-clustered CI for P and D | nightly shared conditions (scoring environment, officiating) moving several games at once; the cross-game rule of BEST_PRACTICES |
| game-clustered CI for S | legs of one game sharing minutes and pace (row-level CIs were anti-conservative) |
| one look at a declared n, a backstop, a real clock, settled dates | peeking; a test that never ends; a date-dependent result |
| the backstop caps D in code (only games dated on or before it count) | a runner choosing the window by choosing the run day (rev 3 read M1: a run on 04-08 would have scored through 04-07) |
| the look runs on the freeze commit itself, with no change under `nba/` or `research/eval/`, served modules from that tree | unpinned modules on the served path (`nba.markets`, `nba.daily`, `nba.db`, `nba.explain`, `nba.props`) or an outside `PYTHONPATH` changing the number (rev 3 read M2) |
| hard freeze deadline 2026-12-28, checked by the harness; the freeze commit's date may not precede its parent's | a rule frozen too late to reach its own floor at the coverage it tolerates (non-negotiable 8; rev 3 read M3); a hand-set commit date moving the window (S7) |
| regular out of family D, printed | a word with no power: regular reads INFORMATIVE 0.000 in every simulated scenario, including a perfect forecast (non-negotiable 8) |
| D against the window mean of P, not a base rate from another season | mixing resolution with calibration-in-the-large |
| S descriptive by default | a word on a number that cannot be pre-tip skill (it conditions on the outcome) and that the script-count study found adds nothing to a player forecast before tip; a fifth S cell (regular) projected below its own 150-game floor in two of three projections (section 5) |
| fan labels change display only | relabelling being read as a new model; any threshold drifting with the wording |
| regular season only | play-in and playoff games have different rotations and stakes; the scripts were fit on regular seasons |

## 4. Details that are fixed now
### 4.1 Integrity (any one voids every word: INTEGRITY_FAIL, results printed, no word)
- more than 5% of final window games `unforecast`;
- any scored game whose stamp `tipoff` differs from the schedule tip. This voids every word even when an earlier valid stamp exists for
  that game (conservative by choice). A stamp at or after the tip cannot reach this check: `window_rows` keeps only stamps strictly before
  their tip, so such a game counts as `unforecast` (first bullet);
- refusals before any read (no result is produced): `joint_model.json`, `combo_params_v1.json` or `line_cal_map_v1.json` not matching the
  sha256 prefixes in rule line 2; **the tree that runs is not the freeze commit itself** (HEAD equals it, with no tracked or untracked
  change under `nba/` or `research/eval/`, per `git status --porcelain --untracked-files=all`), **or the served modules
  (`nba.parlay.combo`, `combo_hist`, `combo_build`, `game_model`, `nba.export.combo_stage`, `build`) are imported from another tree**; the
  freeze commit dated after 2026-12-28 (ET), or its committer date earlier than its first parent's; a results file present, or ever
  committed anywhere in git history;
- the pinned P(s) disagreeing with a closed-form recomputation by more than 1e-9 on any game (for regular, the direct middle-cell formula
  against the product of the four served values).
- Not a void: the production win model changing version inside the window. The words are then computed on the games of the version in
  force at the freeze only (`v2`, asserted at the freeze; >= 600 needed), and the other segment is printed without words.
### 4.2 Reported with every word (descriptive, no word)
- n games, n dates, realised count and share, mean P, gap with date and game CIs, Brier, per script.
- Reliability, fixed bins: blowout P [0, .30, .35, .40, .50, 1], close P [0, .20, .25, .30, 1], regular P [0, .16, .18, 1] (chosen from the
  label-free P range on 303 stamps, 0.117-0.190): n, mean P, realised share, game CI. Calibration slope and intercept (logistic of outcome
  on logit P(s)) for blowout, close and regular, date CI. Regular's dBrier against its own window mean, date CI, raw one-sided p (no word).
- Integer support: the forecast's mean mass on a final margin of 0 (`|M| < 0.5`, mean 0.026 on the 303 stamps, inside the served close
  chance), which cannot happen (ties go to overtime), and the realised overtime share (a team's player minutes above 250). Both read a
  close or high-scoring miss.
- For high- and low-scoring (P is a constant band 0.254-0.271 by construction): mean(total - mu_t) with its date CI and sd(total - mu_t)
  against the frozen `sd_t` 18.82. These two numbers decide both scripts and half of regular; a miss is read through them.
- Slices: calendar month; the first and second half of the window (drift); |mu_m| < 5, 5-10, >= 10 for blowout, close and regular (gap per
  cell, no CI).
- The freeze commit's committer time and its first parent's, printed.
- Integrity counts and ids: final games, `unforecast` (ids) and its share, stamps with a bad tip or at/after tip (ids),
  `unplayed_or_postponed` (ids), win-model versions, the largest closed-form deviation. Under INTEGRITY_FAIL the blocks are printed with
  every word removed.
- PRE_FREEZE: the same table on 2026-10-20 through the freeze date, once, labelled, no word.
- The served-code drift since the freeze (`git diff --stat <freeze> <main at the look> -- nba/parlay nba/export`), printed: the words
  apply to the number served at the freeze.
### 4.3 Family S, descriptive (and the descriptive extras under C1-b)
- Per script and by stat x role (eight cells): legs, games, realised over rate, mean U, mean C_s, Brier of each, the two CIs of line 9.
- The unconditional gap (realised - mean U) on ALL window legs, so a map that does not transport in 2026 is not read as a script failure.
- Same-player pairs (different stats, both legs main-line overs): realised joint / copula joint under s, game-clustered CI, n pairs.
- Legs the app drops (rule line 8): the `dropped_by_app` slice. Combos of three or more legs: not scored.
### 4.4 Season 2025
Season 2025 is never read. The as-of total feature reads season-2026 games only (`history_rows` refuses any other season), as the app's
export does; every scored frame is checked to hold season 2026 only.

## 5. Minimum-data gate (non-negotiable 8), measured Tue 2026-12-01 17:50-18:05 CST on the data the rule will run on
- **Commands (label-free for 2026):** `.venv-1/bin/python -W ignore -m research.eval.game_scripts_forward_eval forecasts --data-root <root>`
  (2 s); `... status --data-root <root> --assume-freeze 2026-11-23 --s-legs` (9 s); `game_scripts_forward_gate.part_b3` and
  `s_legs_rate_from_export` (1 s). Output `reports/prereg_game_scripts_forward/gate_rev3.json` (sha256 `59a52cbc`).
- **Data version:** `<root>/nba.duckdb` = `data/backups/nba_20261201.duckdb` (the 08:10 CST morning copy, games through 2026-11-30; the
  live file was not held on a game night); `data/facts/facts.duckdb` copied 17:51 CST; `data/markets/market_asof.duckdb` read-only about
  18:00 CST; `data/export/latest/export.duckdb` of 17:35 CST; `joint_model.json` `a2b4c4a9`; `combo_params_v1.json` `1a85bb31`;
  `line_cal_map_v1.json` `c46aef41`; code `main` 0774cf42 (the scored paths are identical at a744ffcc).
- **Label-free for 2026:** no 2026 margin, total, realised script or player stat was read. The forecasts command reads earlier games'
  scores only as the app's `mu_t` input (as the nightly export does) and never a score of a game it forecasts. **No realised 2026 script
  count was computed**, for any script: high-scoring, low-scoring and regular are defined against `mu_t`, so their counts are
  forecast-relative; a blowout or close count beside the mean P of the same 303 games would be a pre-freeze calibration number. None is
  needed: the window starts after the freeze, so the counts the gate needs are post-freeze projections.

| check (2026, label-free) | measured | bar | pass |
|---|---|---|---|
| finals through 2026-11-30 | 303 of 303 scheduled through that date | n/a | n/a |
| production win stamp before the real tip (injury-Elo, not comparison-only) | 303 of 303 (100%); stamp tip equals the schedule tip on 303; one version (`v2`) | >= 95% | yes |
| P(s) on the 303 stamps through the served path (mean; p10-p90) | blowout 0.346 (0.289-0.432); close 0.279 (0.229-0.312); high-scoring 0.262 (0.256-0.269); low-scoring 0.262 (0.255-0.269); regular 0.179 (0.162-0.190), range 0.117-0.190 | blowout, close and regular vary by game | yes |
| closed-form deviation (all five) | 1.1e-16 | <= 1e-9 | yes |
| scheduled games after a freeze, through the backstop 2027-03-28 (at the 95% coverage 4.1 tolerates) | freeze 12-03: 789 (750); 12-10: 763 (725); 12-17: 720 (684); 12-24: 666 (633); 12-27: 641 (609); **12-28: 637 (605)**; 12-29: 628 (597); 12-31: 613 (582) | >= 600 at 95% (floor) | yes for a freeze on or before **12-28** (re-counted by the modeler from the facts schedule, rev 4) |
| projected date of 750 scored games (100% coverage) | freeze 12-03: 2027-03-24; 12-10: 03-27; 12-17: after the backstop (about 720 at 03-28) | before the backstop | yes for a freeze on or before 12-10; else the backstop binds |
| S legs (`line_cal` with the 4a pairing, label-free) | 1,644 legs on 35 of 45 final games 11-24 to 11-30 (36.5 per final game; rev 2 measured 16.1 before 4a); the export of 12-01 shows 38.2 per listed game, with 11-29 at 0 legs on 10 games (cause not checked) | >= 2,000 legs per script (C1-b only) | yes |

**Projected counts at the look (750 scored games; 2023-24 history with the app's season-only `mu_t`, exposed; model mean from the 2026 stamps):**
| script | 2026 games in the window so far | share: 2023 / 2024 realised, 2026 model mean | projected realised games at 750 | P family needs | S needs (C1-b only) | pass |
|---|---|---|---|---|---|---|
| blowout | 0 (window opens after the freeze) | 0.324 / 0.340, 0.346 | 243-260 | 600 scored games (all scripts share it) | 150 games, 2,000 legs (about 8,900) | P yes; S yes |
| close | 0 | 0.233 / 0.252, 0.279 | 175-209 | 600 | 150; about 6,400 legs | yes; yes |
| high-scoring | 0 | 0.238 / 0.278, 0.262 | 179-208 | 600 | 150; about 6,500 legs | yes; yes |
| low-scoring | 0 | 0.305 / 0.244, 0.262 | 183-229 | 600 | 150; about 7,500 legs | yes; yes |
| regular | 0 | 0.209 / 0.179, 0.179 | 134-157 | 600 | 150; about 4,900 legs | P yes; **S no (fails its own floor in two of three projections)** |
At the backstop with a later freeze (about 720 games) every count scales by 0.96: regular 129-150.

**History (2023-24, labelled, exposed; app's season-only `mu_t`, game model in-sample):** n 1,230 / 1,225 games, 160 / 162 dates.
| script | gap 2023 [95% date CI] | gap 2024 | sd per game | date design effect (max) | P(CALIBRATED) at 750, true gap 0 / 0.02 / 0.03 / 0.04 |
|---|---|---|---|---|---|
| blowout | -0.030 [-0.055, -0.003] | -0.018 [-0.043, +0.007] | 0.469 | 1.06 | 0.62 / 0.37 / 0.20 / 0.08 |
| close | -0.042 [-0.066, -0.016] | -0.021 [-0.046, +0.006] | 0.432 | 1.13 | 0.70 / 0.42 / 0.22 / 0.09 |
| high-scoring | -0.024 [-0.050, +0.002] | +0.015 [-0.009, +0.039] | 0.448 | 1.15 | 0.63 / 0.38 / 0.20 / 0.08 |
| low-scoring | +0.043 [+0.015, +0.072] | -0.018 [-0.041, +0.006] | 0.460 | 1.22 | 0.53 / 0.33 / 0.18 / 0.08 |
| regular | +0.032 [+0.009, +0.055] | +0.003 [-0.018, +0.024] | 0.406 | 1.04 | 0.82 / 0.51 / 0.26 / 0.10 |
- CI half-width at 600 / 750 / 900: blowout 0.039 / 0.035 / 0.032; close 0.037 / 0.033 / 0.030; high 0.039 / 0.034 / 0.031; low 0.041 /
  0.036 / 0.033; regular 0.033 / 0.030 / 0.027. At 600, P(CALIBRATED | gap 0) is 0.34 to 0.68.
- Regular is the most precise cell (lowest variance) and, in 2023-24, the one the model under-calls: blowout and close are both
  over-called, so the middle margin band (6-14) happens more often than its chance.
- **D** half-width at 750: blowout 0.0059, close 0.0027, regular 0.0009. The 2023-24 effects were blowout -0.0028 / -0.0042, close
  -0.0016 / -0.0019, regular -0.0002 / -0.0001: regular's resolution is an order of magnitude below the -0.002 floor. **Regular's D cell
  cannot pass its own gate** (INFORMATIVE 0.000 in every simulated scenario below, including truth), so under non-negotiable 8 it is not
  frozen as a word: it is printed (C2 default b), and D stays m = 2.

**Power of the words, by simulation (adversary's rev 3 read, item 2; the harness's own `family_p` / `family_d`, B 2,000, its seeds):**
real served blocks from the 303 stamps resampled into the post-freeze schedule, outcomes drawn from the served chances with the real
overlap structure, `r` a same-night correlation on the total (0.05 matches the 2023-24 date design effects). MC standard error <= 0.016.
| scenario | games / dates | P(CALIBRATED) blowout / close / high / low / regular | any MISCALIBRATED (family of 5) |
|---|---|---|---|
| a perfect forecast, r 0.05, 12-03 freeze | 760 / 101 | 0.68 / 0.74 / 0.62 / 0.64 / 0.90 | 0.065 (1.3-1.8% per script) |
| a perfect forecast, r 0.05, 12-31 freeze | 617 / 82 | 0.52 / 0.59 / 0.45 / 0.50 / 0.82 | 0.053 |
| the 2023 gaps, r 0.05 | 760 / 101 | 0.22 / 0.07 / 0.33 / 0.07 / 0.37 | 0.87 |
| twice the 2023 gaps, r 0.05 | 760 / 101 | 0.004 / 0.000 / 0.03 / 0.001 / 0.04 | 1.00 |
| every gap at +-0.05, r 0.05 | 760 / 101 | 0.02-0.05 | 0.99 |
- **A perfect forecast earns CALIBRATED in 62-74% of looks for the four and 90% for regular**; the rest are INCONCLUSIVE, not failures.
  It is falsely called MISCALIBRATED in 6.5% of looks for the family. A clearly wrong forecast (twice the 2023 gaps) earns CALIBRATED in at
  most 4% of looks. D under a perfect forecast: blowout INFORMATIVE 0.43-0.45, close 0.25, regular 0.000; under a null (true chance =
  window mean): 0.000-0.001.
- **S** (C1-b only): at 36.5 legs per game the S-ii half-width is about 0.011-0.013 (was 0.017-0.019 at 16 legs), so P(S-ii passes |
  conditional gap 0) is above 0.95 with 0.03.

**Capture audit (non-negotiable 8; one cell fails, the regular S cell under C1-b).** Game outcomes: complete for every season held
(`nba.duckdb` 2022-2026; `data/history/` 2013-2021, used by the script-count study); nothing to add. The forward volume is the schedule
(about 52 games a week); no source can add games to the 2026-27 window, and pooling another season into a forward window would break
what the window protects (it would put exposed seasons into a forward test). Repairable gaps and their cost: (a) a lower S floor for
regular (for example 120 games): free, but chosen after the projection, and the floor exists because script cells below about 150 games
gave unstable shifts in 2023-24; not proposed; (b) moving the backstop into April (about +100 games): free, but it adds the last two weeks
of rest and tanking games the scripts were not fit on; not proposed; (c) more legs per game: done by 4a, and legs are not the binding
count. **What the rule does:** under the default (S descriptive) nothing fails: no S cell has a word. Under C1-b the regular S cell keeps
its INSUFFICIENT_DATA wording when it has < 150 realised games; it is not pooled (no defensible pool exists) and not dropped (its
descriptive numbers are still printed). Every P cell passes its gate; of the D cells, blowout and close pass and regular does not (it
is out of D, C2 b).

## 6. Kill criteria and what is never done
- INTEGRITY_FAIL (4.1) voids the words. A crash before any outcome is read may be rerun; a run that read an outcome is final.
- No 2025 game scored; no refit; no change to a definition, threshold, parameter, window, look date or tolerance after the freeze.
- No aggregate realised-share-vs-P(script) number for 2026 games (before or after the freeze) is computed or shown anywhere (app, JARVIS,
  scratch, a session) before the look. Per-game display of the realised script (the live tracker) is allowed: it shows one game, not a
  calibration. Any accidental aggregate exposure is recorded in DECISIONS the day it happens, and the look still runs as declared.
- If the freeze has not happened by 2026-12-28 (ET), this rule is not frozen in this form (it cannot reach its floor at 95% coverage, and
  the harness refuses); a new backstop is a new revision before any freeze, never after.
- **Allowed, known exposure (S1):** the combo payload's per-player `hist` `[n, k]` per script (`nba/parlay/combo_hist.py` `attach_hist`,
  `past_scripts`), served nightly and visible to Devin and the app, is a per-team realised count of each script in 2026. Summing one
  full-time player per team would give the season's realised shares, and with section 5's mean P most of a blowout/close calibration
  number. It is allowed to be served and displayed per player; nobody sums it across teams before the look. If anyone does, that is an
  aggregate exposure under the clause above.

## 7. Diagnostics (descriptive, no word)
Listed in 4.2 and 4.3. The two that explain a P miss: for blowout, close and regular, the reliability bins and slope (is the spread `sd_m`
13.63 too narrow or too wide); for high- and low-scoring and regular's total half, mean and sd of total - mu_t (is the season's scoring level
off the as-of feature).

## 8. Data exposure (honest)
- **Seen before this draft:** the 2023-24 script results (`combo_eval` runs 1 and 2, the rev 0-2 gates, the adversary's reproduction,
  this revision's part B3 with the season-only `mu_t`); the script-count study (2013-2024; seasons 2025 and 2026 never read), including the
  C9 middle-cell share of 2022-23.
- **Computed by this draft on 2026 (label-free):** game counts, stamp coverage, the five P(s) on 303 stamps (means and spread), S leg
  counts under the 4a pairing.
- **Not computed by this draft:** any 2026 final margin, total, total - mu_t, realised script count, player stat or leg outcome. The
  adversary's rev 3 read (check 11) found no aggregate 2026 realised-vs-P script number anywhere.
- **Computable by anyone, not computed:** the app serves per-team realised script counts nightly (the `hist` block, section 6), so the
  season's realised shares are computable from served data; nobody has summed them, and the rule forbids it before the look.
- **Overlap:** S scores DraftKings `p_over_cal` on 2026 legs (LINE_CAL_LIVE S3); handled by rule line 10.

## 9. Lineage, playbook check, and what a result changes
**Lineage.** `combo_eval` (fd81aaf, amended 4fa66a1; all four exploratory, grind's pass a second look); adversary combo_math B1 (forward
rule, equivalence instead of "contains 1"); `joint_eval` (copula over independence, same-player only); T490 (different players
independent); T525 (script params); the rev 2 pre-freeze review (B1 the app's `mu_t`, M2 frozen code, M3 real clock, M4 run-s order, M5
dropped legs); the script-count study of 2026-12-01 (keep four, relabel; before tip script chances beat base rates by -0.041 nats per game
[-0.061, -0.022], n 1,223, and the pre-game mixture of shifts explains 0% of player surprise, about 1% with hindsight). Carried: the frozen
params, train/test separation, holdout refusal, the served-number reproduction, game-clustered bootstrap with 2,000 resamples.

**Playbook check** (docs/MODEL_PLAYBOOK.md). Classes: P and D audit a game-level distribution layer (Normal margin and total on top of the
injury-Elo rating, `game_model.py`: "quantile and distribution layers" over "ratings"); S audits the set / joint model of combo mode
(Gaussian copula plus a per-script latent shift).
1. *Information or capacity?* Neither is added: a calibration audit of numbers already served. P(script) carries only the win model's
   information and an as-of scoring level; high- and low-scoring carry none game to game (constant band); regular inherits the margin
   axis's variation only. The S shift is information only after the fact.
2. *Enough data for the class?* Nothing is fitted (five numbers on 3,951 games, script params on 2023-24). The forward test is bounded by
   the schedule: 750 games give P(CALIBRATED | gap 0) of 0.53 to 0.82 per script; the regular S cell (C1-b) is projected at 134-157 games, below 150 in two of three projections.
3. *Valid test?* Real tips (303 of 303), stamps strictly before tip, the served functions themselves, frozen inputs, integer-aware
   thresholds identical in forecast and outcome, date clustering for a cross-game question, game clustering for legs. The class's named
   failure (shape wrong where it matters while the average looks fine) is covered by reliability bins and slope. Limits: one season is one
   draw of the scoring level, which decides high, low and half of regular; no CI covers that. D is underpowered and says so; regular is
   out of D because it cannot pass. Regular's chance is a product of two axis chances, so its calibration is not independent of the other four (it
   is reported, not combined).
4. *Lineage and inherited guards.* Above. Dropped: two folds (forward replaces them), criterion (iii) as a word, S as a word (default).
5. *What it scores against.* P: calibration-in-the-large with a tolerance (Brier and reliability reported); D: Brier against the forecast's
   own mean; S: Brier and calibration at the posted DraftKings main line against the unconditional calibrated leg. No CRPS, no price.
**Class check (combo / scripts, MODEL_PLAYBOOK combo mode):** "no script is calibrated" is the starting point; close and high-scoring shifts
under-predict by about 2-3 points; the linear copula cannot represent the blowout minutes cut. This rule can turn a chance's label from
`exploratory` into a measured statement; it cannot validate the shifts as forecasts, and by default does not try.

**What a result changes** (proposals to Devin; app wiring is not this rule's):
- P CALIBRATED for s: the app may replace "exploratory" beside P(s) with "checked on 2026-27: n games, said x%, happened y% [CI]". Only the
  chance; the "if this happens" player panels stay `exploratory`. For high- and low-scoring, CALIBRATED certifies a near-constant base
  rate (P 0.254-0.271, set by `sd_t` and the season's scoring level), not game-level information, and the display says so.
- P MISCALIBRATED for s: the label stays and the app may show the measured offset ("said x%, happened y%") beside the chance.
- INCONCLUSIVE: shown as "not enough games to tell (n, CI)", never as a failure; the label stays `exploratory`. INSUFFICIENT_DATA / NOT_SHOWN:
  the label stays, with the realised share shown next to the chance.
- No family-level summary ("the scripts are calibrated", "k of 5 passed") is shown without the family size and the per-script words: a
  perfect forecast earns at least one CALIBRATED in nearly every look, so an "at least one" statement carries no information.
- D INFORMATIVE for s: the app may say the game-to-game spread of P(s) carries information; NOT_SHOWN changes nothing.
- S (default, descriptive): nothing changes in the app; the numbers go to Analyst mode. Under C1-b: CONDITIONAL_CALIBRATED or
  UNSHIFTED_CALIBRATED lets the app drop "exploratory" on that script's one- and two-leg conditional numbers inside the calibrated range
  (still "if this happens", never "forecast"); k >= 3 stays "model estimate".
- One pre-registered follow-up is allowed under a new id, chosen now: **GAME_SCRIPTS_RECENTRE** (a season-level recentring of `mu_t` and,
  for close, a refit of `sd_m`, both estimated on games before a cut date, tested forward on the 2027-28 season). No other follow-up.

## 10. Harness, pins and preconditions
- **Harness** `research/eval/game_scripts_forward_eval.py` (tests `tests/research/prereg_gates/test_game_scripts_forward_eval.py`):
  `status` (label-free counts and the projected look; `--s-legs` counts S legs through the export's own code), `forecasts` (draft only,
  refuses once `RULE_SHA256` is set: the five P(s) on real stamps through the served path, no outcome), `dryrun` (synthetic, no database),
  `run` (the one look), `run-s` (family S at the same D after LINE_CAL_LIVE's results exist; builds legs before any outcome). `run` refuses
  unless `RULE_SHA256` is set; the freeze commit (found by its message) is an ancestor of HEAD, its rule text hashes to `RULE_SHA256`, it is
  dated on or before 2026-12-28 (ET) and not before its first parent; HEAD is the freeze commit with no tracked or untracked change under
  `nba/` or `research/eval/`; the served modules load from this tree; the pinned inputs match; the look is open; and no results file exists
  or was ever committed. The thresholds, sizes, seed and code paths are pinned by `test_constants_are_the_frozen_values`.
  Every function that reads a score or a player stat of a window game requires an open look state; only season 2026 (prefix `002`) is
  ever scored.
- **Pins (main 0774cf42; scored paths identical at a744ffcc), file sha256 prefix and last commit:** `nba/parlay/combo.py` cecde51e
  (fed28fca: `script_prior`, `script_definitions`, `script_params`, `TESTED_P_MAX`, `TESTED_RAW_MAX`, `bivariate_rect`);
  `nba/parlay/game_scripts.py` a8eb54ad (529a39ef: `best_picks` drop rule, `STATUS`); `nba/parlay/combo_build.py` 00e2ac91 (766fe150:
  `build_game_payload` 2-decimal rounding); `nba/parlay/combo_hist.py` ad10af16 (305ac847: `hist_frame`, `game_mu_t`);
  `nba/parlay/game_model.py` 4d4a6d69 (12472908); `nba/export/combo_stage.py` 3a3d2241 (305ac847: `history_rows`, `_win_p`, `build`);
  `nba/export/build.py` 717d297d (0245c05d, game_lines merge 7d762d93: `_read_lines`); `nba/export/reader.py` 5a7005a9 (5fc1a360);
  `nba/export/line_cal_fields.py` 67d1bf7e and `nba/export/rung_cal_fields.py` 704a024f (a88b4142, the 4a pairing, merge caf0d942);
  `nba/parlay/line_cal.py` d3f39ba5. The game-scripts export stage arrived with c4b1ef94. The freeze commit message repeats these hashes as
  they are at the freeze; any difference from this list is re-reviewed before the freeze.
- **Running the look:** from a detached worktree at the freeze commit (`git worktree add --detach <dir> <freeze sha>`), its `data/` moved
  aside and symlinked to the production data, so the code diff check passes by construction and later export changes cannot enter.
- **At the freeze:** one commit whose subject starts `prereg(GAME_SCRIPTS_FORWARD): <RULE_SHA256>`, carrying this text with the status
  FROZEN and the harness with `RULE_SHA256` set (and `S_WORDS` set per C1); `WIN_VERSION` checked against production (`v2`); `status
  --assume-freeze <date> --s-legs` re-run (label-free) to record the S leg rate.
- **App side (not this rule's, Devin's call):** the fan labels, the regular game's chance (section 0's product), the "if this happens"
  wording and the per-word display lines of section 9. If the export adds P(regular), an equivalence test pins its 4-decimal value to
  `round(formula, 4)`.

## 11. Devin's choices
Settled 2026-11-10 and kept: **O1** look size 750, backstop 2027-03-28, floor 600; **O2** tolerance 0.05; **O3** the app's season-only
`mu_t`, rounded as the payload; **O4** family S computed only after LINE_CAL_LIVE's look (its form is now C1); **O5** window after the
freeze only. Settled 2026-12-01: the five scripts with fan labels (section 0).
Open, each with the default drafted into the text above (Devin confirms each before any freeze):
- **C1 family S.** **Default (a): descriptive** (no S word; `S_WORDS` False). Alternative (b): rev 2's words for the four (S-i BH m = 4,
  S-ii 0.03) plus regular's S-ii (UNSHIFTED_CALIBRATED), regular reading INSUFFICIENT_DATA below 150 games. Why (a): section 12.
- **C2 regular in family D.** **Default (b): out**, D m = 2 (blowout, close), regular's dBrier printed with no word: its INFORMATIVE rate is
  0.000 in every simulated scenario including a perfect forecast, and a cell that cannot pass its own gate is not frozen (non-negotiable
  8). Alternative (a): in, D m = 3 (rev 3's default), at the cost of a larger BH family for blowout and close and no power for regular.
- **C3 P(regular) construction.** **Default (a): the product of the served axis chances** (no new parameter; at most 3.6e-5 from the
  bivariate on the 303 stamps). Alternative (b): the bivariate normal with the served correlation -0.016 (`combo.bivariate_rect`).
- **C4 look size.** **Default (a): 750 with the 2027-03-28 backstop**, the backstop now a cap in code (M1). Alternative (b): 700 with the same
  backstop. Not offered: a later backstop (section 5 audit).
- **C5 freeze date.** **Default: hard deadline 2026-12-28 (ET), enforced by the harness; target 2026-12-10** (a perfect forecast's
  P(CALIBRATED) falls from 0.62-0.74 to 0.45-0.59 between a 12-03 and a 12-31 freeze, and after 12-10 the backstop binds). Alternative: an
  earlier hard deadline (for example 12-24: 666 scheduled, 633 at 95%).

## 12. Honest view (Claude, written before any 2026 outcome)
- **Is it still worth freezing?** Yes, narrowly. The chances are on every game card, labelled `exploratory`, and this is the only planned
  check of them; the harness exists, the cost is one run in late March. The script-count study changes what the rule can mean, not whether
  to run it: script chances barely beat base rates before tip, and weighting player shifts by them explains 0% of player surprise. So the
  player side (S) cannot be a forecast claim, and a word on it would invite exactly the misreading the "if this happens" wording forbids.
  Hence the default: **calibration of the five chances (P), with D (blowout and close) as an honest underpowered secondary, and regular's
  D and all of S descriptive.** The adversary's simulation supports it: under a perfect forecast the words say CALIBRATED most of the time
  and MISCALIBRATED in 6.5% of looks; under twice the 2023 gaps they almost never say CALIBRATED.
- **What a pass changes:** one sentence in the app ("checked on 2026-27: said x%, happened y%") instead of `exploratory`, for that chance
  only. **What a fail changes:** the label stays, the measured offset is shown, and GAME_SCRIPTS_RECENTRE becomes the 2027-28 question.
  Neither changes any player number, any card, or any money decision.
- **Most likely outcome:** a mix of INCONCLUSIVE and one or two CALIBRATED words, close and possibly regular flagged MISCALIBRATED
  (both moved by the margin model's over-call of blowouts and close games in 2023-24). P(pass) per script is in section 13.
- I would not run C1-b: it spends attention on a number that conditions on the outcome, its regular cell is projected below its floor, and the
  playbook already records the close and high-scoring shifts as under-predicted.

## 13. Priors (stated before any 2026 outcome; for docs/PREDICTIONS_LEDGER.md)
**Revision 4 (current; written 2026-12-01 late evening CST, before any result).** Where a line is not restated here, the revision 3 line
below stands.
- P words: unchanged from revision 3 (C2 does not touch family P).
- D (m = 2 now): P(blowout INFORMATIVE) 0.22; P(close INFORMATIVE) 0.18. Regular has no D word (C2 b), so rev 3's P(regular INFORMATIVE)
  0.01 is withdrawn, not scored. The two D lines are also corrected upward: at 750 games the 2023-24 effects (blowout -0.003 to -0.004,
  close about -0.0017) against half-widths 0.0059 and 0.0027 give roughly 0.2 each, and the adversary's simulation gives 0.43 and 0.25 for
  a perfect forecast; rev 3's 0.12 and 0.04 were too low for the evidence already on the page.
- Logistics: P(the freeze commit is dated on or before 2026-12-28) 0.75; P(freeze by the 12-10 target) 0.40; P(750 reached by the backstop)
  0.40; n scored at the look 735 (80%: 680 to 760); P(INSUFFICIENT_DATA, < 600 at D) 0.03; P(INTEGRITY_FAIL) 0.05 (unchanged);
  P(LINE_CAL_LIVE's look recorded before this look) 0.97 (unchanged).

**Revision 3 priors (superseded where revision 4 restates them; kept for scoring history):**
- P words at the look: P(blowout CALIBRATED) 0.35; P(close CALIBRATED) 0.22, P(close MISCALIBRATED) 0.35; P(high-scoring CALIBRATED)
  0.30; P(low-scoring CALIBRATED) 0.27; P(regular CALIBRATED) 0.40, P(regular MISCALIBRATED) 0.25; P(at least one of five CALIBRATED)
  0.75; P(all five CALIBRATED) 0.01; P(at least one MISCALIBRATED) 0.55.
- Expected gaps (realised - mean P; 80% intervals): blowout -0.020 (-0.045 to +0.008); close -0.030 (-0.055 to -0.005); high-scoring 0.000
  (-0.040 to +0.040); low-scoring 0.000 (-0.045 to +0.045); regular +0.020 (-0.005 to +0.045); high- and low-scoring gaps of opposite sign:
  0.80; regular's gap above zero: 0.75.
- D (superseded by revision 4): P(blowout INFORMATIVE) 0.12; P(close INFORMATIVE) 0.04; P(regular INFORMATIVE) 0.01.
- S under C1-b only (not scored if C1-a): P(CONDITIONAL_CALIBRATED) blowout 0.30, close 0.05, high-scoring 0.10, low-scoring 0.40; P(regular
  INSUFFICIENT_DATA) 0.60, P(regular UNSHIFTED_CALIBRATED) 0.30.
- Logistics (superseded by revision 4 except INTEGRITY_FAIL and LINE_CAL_LIVE): n scored at the look 745 (80%: 690 to 765); P(750 reached
  by the backstop) 0.45; P(INSUFFICIENT_DATA, < 600 at D) 0.04; P(INTEGRITY_FAIL) 0.05; P(LINE_CAL_LIVE's look recorded before this look)
  0.97; P(the freeze happens by 2026-12-31) 0.75.

## 14. Revision log
- Revision 0 (2026-11-10 13:05 CST, text e9779757): the draft with open choices.
- Revision 1 (text 840ff16b): Devin's choices O1-O5, the exposure answer, the harness.
- Revision 2 (text 563a1c67): adversary pre-freeze B1 (the app's season-only `mu_t`, payload rounding), M2-M5, minors; priors restated.
- **Revision 3 (text 7d43301d, commit bff51557): changes from revision 2.**

| what | why |
|---|---|
| fifth scored script `regular` (section 0): complement of the union of the four, chance = product of the served axis chances | Devin 2026-12-01 after the script-count study |
| fan-word labels (Blowout, Close game, High-scoring, Low-scoring, Regular game); ids unchanged in code | script-count study: change the labels, not the count; thresholds unchanged |
| display wording: per-script player shifts are "if this happens" views, not forecasts | the study's pre-game result (0% of player surprise) |
| family P m = 4 -> 5; D m = 2 -> 3 (regular added); S-i BH stays m = 4 (regular has no S-i) | the fifth script joins every family the four are in |
| family S words -> descriptive by default (C1); rev 2's S words kept as alternative C1-b, with regular's S-ii | section 12; regular's S cell is projected below its 150-game floor |
| `mu_t` computed by the served functions (`history_rows`, `hist_frame`, `game_mu_t`) instead of a harness copy | the export stage is on `main` now (c4b1ef94); B1's lesson: score the served number by its own code |
| comparison-only win rows skipped | to match the export's `_win_p` on `main` |
| S legs paired through the newest covering pretip run (4a, a88b4142); harness reads `_read_lines(...).rows` (the function now returns a `LinesBundle`) | Devin 2026-11-30: freeze with the 4a pins; rev 2's unpacking would have crashed on `main` |
| pins re-stated against main 0774cf42 (section 10); the look runs from a worktree at the freeze commit | the freeze waited for 4a; the frozen-code refusal needs a practical way to run |
| reliability bins and |mu_m| slices for regular; 4.2 prints the served-code drift since the freeze | new script; later export changes are visible, not silent |
| gate re-measured on 303 games; projection: 750 by 2027-03-24 (freeze 12-03); freeze deadline 2026-12-31 | the freeze slipped three weeks; non-negotiable 8 |
| no realised 2026 script count computed (any script) | high, low and regular counts are forecast-relative; a blowout or close count beside the same games' mean P is a calibration number |
| history (section 5) recomputed with the season-only `mu_t`; 2023 n 1,230 (regular season only, prefix `002`) | rev 2's history used the all-history feature and a wider game set |
| priors restated for five scripts (section 13) | before any result |
| the Cup slice stays dropped; PRE_FREEZE unchanged | no change |

- **Revision 4 (this text): changes from revision 3** (adversary read `docs/reviews/GAME_SCRIPTS_FORWARD_prefreeze_rev3_2026-12-01.md`,
  896c0460, READY_WITH_CHANGES).

| id | what changed | why |
|---|---|---|
| M1 | `look_state` counts only games dated on or before the backstop; rule line 6 says D is never later than 2027-03-28 | a run on 04-08 would have taken D = 04-07 with 756 games; the run day chose the window |
| M2 | refuse unless HEAD is the freeze commit, no tracked or untracked change under `nba/` or `research/eval/`, served modules load from this tree; 4.1 reworded to say exactly that | the served path imports modules outside `nba/parlay` and `nba/export`, and untracked files or another `PYTHONPATH` were not checked |
| M3 | hard deadline 2026-12-28 (ET), checked in the harness (`FREEZE_DEADLINE`); target 12-10; header, section 5, section 6 | a 12-31 freeze gives 613 scheduled, 582 at the tolerated 95% coverage, under the 600 floor; re-counted here: 12-28 gives 637 (605) |
| S1 | the per-player `hist` script counts named as an allowed, known exposure (sections 6 and 8) | they are realised 2026 per-team script counts served nightly |
| S2 | the export equivalence is to 4 decimals (`round(formula, 4)`); the harness's formula stays exact | the export rounds P(script) to 4 decimals, so 1e-9 against the payload cannot pass |
| S3 | tests pin the constants, the binding date CI, D's BH step and the 5% unforecast limit; the 8 surviving mutants are now caught | a pre-freeze edit to a threshold would have been caught only by a reader |
| S4 | display wording per word (INCONCLUSIVE as "not enough games to tell"; high/low CALIBRATED certifies a base rate; no family summary without per-script words; player panels stay `exploratory`) | a word must not be read as more than it says |
| S5 | regular's reliability bins [0, .16, .18, 1] | the rev 3 bins left two of four empty on the label-free P range |
| S6 | integer-support diagnostics: the forecast's mass on a margin of 0 and the realised overtime share | the served close chance carries 0.026 of mass on an impossible margin |
| S7 | refuse a freeze commit dated before its first parent; print both committer times | a hand-set committer date could move the window |
| S8 | harness docstring (who builds a `LookState`); header asks for the main session's check, not READY_TO_FREEZE; 4.1 says a stamp at or after tip lands in `unforecast`, and that one bad tip voids every word even with an earlier valid stamp | small inaccuracies |
| C2 | regular out of family D (default b), printed; D m = 3 -> 2 | INFORMATIVE 0.000 in every simulated scenario including truth; a cell that cannot pass its gate is not frozen |
| C5 | new choice: deadline 12-28, target 12-10 | M3 |
| power | the adversary's simulated power table in section 5 | the rule states its own power |
| priors | D and logistics restated; rev 3 lines kept, marked superseded | C2 and M3 move them |

=== RESULTS BELOW ===

(empty until the look)
