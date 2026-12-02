# What is likely to help, player identity, time in season, and mid-game forecasting (modeler, 2026-12-02)

Written 15:15-15:40 CST (`date`). Branch `agent/modeler-minutes-align`. Drafts and plans only: nothing frozen, nothing fitted behind a
rule, nothing committed. Every 2026 number below is a **count of forecasts or decisions**; no 2026 outcome was read.

## Summary (phone length)
1. Above 50%: the T-15 lineup arm, the P(play) shadow that reads the injury tag, the line calibration, FULL, the late-report shadow and the integer arm (a scoring convention, not skill). That is the whole list.
2. Live production still ignores the questionable/doubtful tag: doubtful players get a 0.85 chance to play (57 rows), questionable 0.87 (407). The P(play) shadow gives 0.18 and 0.73. Its fg3m and ast looks look due since mid-November, and I found no record that either was read.
3. T-30 can't be promoted under the frozen rule: 0 of 298 games logged (Wilson upper bound 0.013 against a 0.70 gate). T-15 logged 240 of 296 (0.81 [0.76, 0.85]); its first real look (L60) is about early January.
4. Identity: AVG, the only model with player identity, has no embedding for anyone who started in 2023 or later. That is 52% of live rows and 24% of rows forecast at 15+ points. My first-ranked fix is a refreshed-vocabulary shadow, drafted as `AVG_VOCAB_REFRESH` (P(PASS) 0.20).
5. Time in season (2023, exploratory): in team games 1-10 the forecast intervals are too wide (pts 80% coverage 0.84) and points are slightly over-forecast (-0.28). Division and earlier meetings show nothing, and the game model shows nothing anywhere. The model already takes team game number as an input, so this is calibration, not missing information. Rule sketched, recommend PARK.
6. Mid-game: a build order below, with arithmetic first and a model only after it is fixed and tested. The November draft's four blockers are answerable in text plus one pinned fit.

---

## Part 1. What has better than even odds of helping

### Ledger search (before any claim)
Searched TEST_LEDGER, DECISIONS, docs/prereg, docs/reviews for: T-30, t30, T-15, t15, lineups_known, late report, LATE_REPORT, pplay,
p_play, questionable, doubtful, tag, LINE_CAL, FULL_SHADOW, AVG_SHADOW, integer, LT, TEAM_TOTAL, TEAM_BUDGET, ERROR_FEEDBACK,
MINUTES_BUDGET, LINEUP_CLASS, SLUMP. Found: LINEUPS_KNOWN T085-T090 (+ red team T096/T097, WOUNDED), T522 LINEUPS_KNOWN_REBASE and
T522-a (WOUNDED: numbers stand, reading does not), FORWARD_PREREG_2026_27 (frozen e323aa48), FORWARD_T15_2026_27 (frozen 5c0dec6d),
DECISIONS 2026-10-22 16:0x (T-30 feed confirms both fives at T-30 in 0/14 games), PPLAY_CONTEXT T316-T317 (gain is the tag),
PPLAY_MINUTES_VALID T482 (PRODUCTION_BEATEN) and T484 (WOUNDED), PPLAY_INTO_PROPS_LIVE (frozen 3a305482), QUESTIONABLE_CASCADE
T503 (stopped at gate), INTEGER_QUANTILES T124-T127, LOWER_TAIL T136-T159, RECENT_ROLE_FULL T467-T473, SEQ_FULL_MIX_RT T478-T480,
LINE_CALIBRATION T493, LINE_CAL_LIVE T524, TEAMMATE_SITS T526/T526-a, TEAM_BUDGET T446-T449 (CLOSED, harm), ERROR_FEEDBACK T481
(CLOSED), LATE_REPORT built and merged 11-08 (DECISIONS 2026-11-02 19:44, 21:01; 2026-11-08 22:39), no scoring rule for it.

### Live counts used below (read-only `nba.duckdb`, 15:20-15:23 CST, forecasts and decisions only)
- `forward_t30_decisions`, regular season: **298 skipped, 0 logged** (254 `starters_block_expected` with 0 starters both sides, 12
  `lineup_not_confirmed`, 11 `run_after_tipoff`, rest similar), 40 dates.
- `forward_t15_decisions`: **240 logged / 56 skipped** (share 0.811, Wilson 95% [0.762, 0.851]); logged on 39 dates; 25,108 rows.
- `forward_late_decisions`: 143 logged (117 with lineups known) / 7 skipped, from 2026-11-10; 14,412 rows.
- Production P(play) by the tag on the latest official report known at the row (report `as_of` is ET, `made_at` UTC; aligned by
  -4 h before 2026-11-01 06:00 UTC, -5 h after; latest pts row with `made_at <= tip - 60 min`):

| tag at T-60 | rows | games | production mean P(play) (median) | share >= 0.95 | P(play) shadow R mean (rows) |
|---|---|---|---|---|---|
| not listed | 9,544 | 322 | 0.826 (0.864) | 0.22 | 0.842 (8,581) |
| questionable | 407 | 214 | 0.865 (0.909) | 0.31 | 0.727 (405) |
| probable | 92 | 64 | 0.862 | 0.28 | 0.874 (90) |
| available | 111 | 91 | 0.800 | 0.16 | 0.869 (111) |
| doubtful | 57 | 46 | 0.852 (0.883) | 0.16 | 0.180 (52) |

History for scale (docs/research/questionable_status_scope_2026-10-15.md via NEXT_SESSION, not re-derived): questionable players
play 0.51, doubtful 0.02, probable 0.93. So **the 97-99% for tagged players in today's catalogue is not fixed live**: production
removes only OUT players (T484) and its P(play) ignores the tag. The consumer layer refuses OUT players (merge 2026-11-08); doubtful
is still priced. The fix exists as a shadow; what is missing is its look.

### Table A. Above 50% to help (ranked)
"Help" is stated per row; the kinds are not mixed.

| # | what | help means | P | evidence on record | state | between it and production |
|---|---|---|---|---|---|---|
| 1 | INT arm: integer quantiles for reb/ast/fg3m | pinball19 at -0.005 (scoring convention, **not skill**) | 0.90 | T124-T126 2023: -0.0115 / -0.0166 / -0.0243, n 27,619, CI ±0.0004 | shadow, FORWARD_PREREG; L30 checkpoint written 2026-11-19 (not read by me) | its eligible look, red team, Devin; a promotion only adopts the output convention |
| 2 | P(play) shadow R (reads the tag and DNP streaks) into props | unconditional CRPS at -0.005 (fg3m, ast); P(play) log loss | 0.80 (fg3m and ast pass); pts unreachable (n about 138,000) | T482 2023: -0.0854 [-0.0910, -0.0801] log loss, n 33,295 / 1,318 games; 2024 -0.0922; T484 WOUNDED (gain real; never-dressed players unscored; live arm is the 2022-start R) | shadow under PPLAY_INTO_PROPS_LIVE (3a305482); fg3m n_min 2,200 (projected 2026-11-15), ast 7,400; **no record of either look being read**; 10,305 scored rows exist (count only) | run the due looks under the rule (scorer `research/eval/pplay_into_props_live.py`), adversary, replay oracle, Devin's go |
| 3 | LINE_CAL_LIVE: the frozen line map on P(over) | calibration (Brier at the line, floor -0.0015) | 0.75 (TRANSPORTS or PARTIAL; prior on record 0.50 + 0.30) | T493: CAL minus raw log loss -0.0117 [-0.0139, -0.0096], n 37,528 legs / 1,260 games (2024); live label-free: raw P(over) 0.413 vs Pinnacle 0.485 on 1,787 legs | frozen (8e492f33), look due about 2026-12-01; waiting on Devin's yes to the heartbeat reading (DECISIONS 2026-12-01 17:13) | the look, then lifting the display lock, Devin |
| 4 | T-15 lineup arm (pts, reb) | integer CRPS at -0.005 vs T-60 production | 0.70 pts, 0.55 reb | T085/T086 (T-30, 2024): pts -0.0412 [-0.0475, -0.0346], reb -0.0182; T522 planning range pts [-0.020, -0.042]; T522-a: in late-resolved games (17-18% of rows) the pessimistic arm is worse, +0.0319 [+0.0152, +0.0488] | shadow, FORWARD_T15 (5c0dec6d); logged share 0.81 [0.76, 0.85] passes the 0.70 gate; L60 needs 60 dates and 5,000 pairs (39 logged dates now; projected 12-22 in the rule, my estimate early January) | L60, red team, Devin, replay oracle (nba/daily is live path) |
| 5 | FULL shadow (recent-role columns) | pts integer CRPS vs the LT arm at -0.005 | 0.60 | T473 (2025): FULL minus A0 -0.0116 [-0.0159, -0.0076], n 28,173 / 1,321 (not a pass: shuffled-label guard fired); T521-a positive control FULL - A0 -0.0083; prior on record 0.78 | shadow, frozen; interim 7,300 rows, final 14,600 (about Feb 2027) | the final look, red team, Devin |
| 6 | LATE_REPORT shadow (T-15 report, OUT and doubtful excluded) | integer CRPS on games whose report changed after T-60 | 0.60 on that slice; well under 0.5 that the whole-population effect reaches -0.005 | none scored; same mechanism as the two production wins (official report) | built, merged, logging (143 games); **no scoring rule** | a rule frozen before anyone reads its outcomes, then its look |
| 7 | TEAM_TOTAL_ANCHOR | display agreement only (non-inferiority), not accuracy | 0.55 (its draft prior; gain PASS 0.07) | none (draft) | draft, today | freeze, run (2023 select / 2024 report), Devin |

Honest note: rows 1 and 7 are not forecast skill. The list of real accuracy wins above 50% is short: rows 2, 4 and 5, and LT if its
power holds (below).

### Table B. Best ideas below 50% (so the gap is visible)
| what | help means | P | evidence | state |
|---|---|---|---|---|
| LT arm (pts short-minutes mixture), forward | pts CRPS at -0.005 | 0.45 | 2023 -0.0126 [-0.0172, -0.0080], 2024 -0.0109 [-0.0155, -0.0061]; heavy-tailed, least powered arm | shadow; "no claim before END expected" |
| AVG_SHADOW_LIVE_2 (AVG vs FULL) | pts CRPS at -0.005 | 0.25 (prior on record 0.45) | T478 -0.0133 [-0.0158, -0.0109]; **7,913 of 17,072 live pts rows flagged `stale_model`** (count only) | shadow; look about 2027-01-10; stale rows push it toward INCONCLUSIVE |
| In-game line model vs arithmetic (INGAME_LINE_CAL_FWD) | log loss at strike, -0.005 | 0.25 | T508-attack: -0.0024 vs fair GLM overall, -0.004 to -0.007 at minute 30+ | draft, NOT_READY (4 blockers) |
| AVG_VOCAB_REFRESH (part 2) | cold-slice pts CRPS | 0.20 | none | draft today |
| SLUMP_RESID | pts CRPS both seasons | 0.15 | T481 lineage (closed) | draft |
| Early-season scale (part 3 sketch) | pts CRPS at -0.005 | 0.10 | part 3 exploratory | sketch, PARK |
| MINUTES_BUDGET / LINEUP_CLASS | pts CRPS at -0.005 | 0.08 / 0.08 | TEAM_BUDGET T449 harm | drafts |
| T-30 arm | promote-candidate | 0.01 | 0/298 logged | shadow; cannot pass its gate |

### What in the minutes-miss catalogue is knowable before tip and not yet used
Shares are hindsight squared-error shares on the base hurdle (2023), they overlap, and they describe; they are not features.
- **Tagged questionable/doubtful who sat (1b 13.9%, 12 3.2%) and returners who sat (2a 10.7%):** knowable at T-60. Production
  ignores them; the P(play) shadow R uses tag and DNP streaks (T484: the gain is current-form information). **Covered by a shadow, not
  live.** The lever is the overdue PPLAY_INTO_PROPS_LIVE looks.
- **Untagged late scratches (1a 24.3%), rest nights (10, 0.4%), fringe players listed inactive (part of 3, 27.2%):** knowable around
  T-30 from the inactive list. The T-15 arm already drops listed-inactive players ("8 listed-inactive excluded" is a typical reason
  string). **Covered by T-15**, not by T-30.
- **New starters (5a 7.0%, 5b 0.8%):** T-15 starters. Covered by T-15.
- **Starter on a short-handed team (4, 0.4%):** TEAMMATE_SITS (T526; pts SURVIVES), display pending (O2).
- **New team (6, 4.3%):** partly in production (`since_team`); T500/T504/T512 found movers underpowered.
- **Blowout, overtime, fouls (7, 8, 9: 6.0%, 3.7%, 1.5%) and most of "unexplained" (11, 21.7%):** only knowable in the game (part 4).
Nothing knowable at T-60 or T-30 is missing an arm. What's missing is the decisions on arms that already exist.

### "Putting the T-30 forecast in production", exactly
1. **Not allowed before the rule's looks:** changing the T-30 arm, its gate, its comparator or its family (FORWARD_PREREG section 5 and
   non-negotiable 4), or reading any of its results early. Its future after this season needs a DECISIONS row and a new rule.
2. **It cannot pass anyway:** 0 of 298 games logged; the feed confirms both fives about 17 minutes before tip (median, DECISIONS
   2026-10-22). The promote-candidate gate needs a logged-share Wilson lower bound of at least 0.70; ours has an upper bound of 0.013.
3. **T-15 changes the question:** the same model run 15 minutes later logs 81% of games [0.76, 0.85], clears the share gate, and is
   frozen with its own family (FORWARD_T15). Its first efficacy look, L60 (pts, reb), needs 60 dates and 5,000 pairs: early January
   at the current pace. So the real question is "T-15 in production?"
4. **Display path (allowed now, Devin's call):** the app can show the T-15 row labelled "updated with confirmed lineups, not yet
   tested", next to the T-60 forecast. Showing it promotes nothing and doesn't touch what's scored, as long as the T-60 rows keep
   being written and scored. The LINE_CAL display lock still applies to chances shown beside outcomes.
5. **Promotion path:** a promote-candidate at L60 or later (floor -0.005, CI, BH, guards, share gate), then a red-team attack, Devin's
   decision, a replay oracle on the live path, and an install that keeps writing T-60 production rows for the remaining looks of
   every other arm. The direction tripwire (pts more negative than -0.041) triggers an audit, not a stop; T522-a puts an honest fire
   at 0.45-0.65 at one look.

---

## Part 2. Player identity done properly

### Ledger search
Searched for: player effect, player embedding, embedding, target encoding, player identity, player_id, random effect,
hierarchical, mixed model, error feedback, young pick, F9, pedigree, age, AS_OF_IDENTITY, SEASON_BOUNDARY, ROLE_CHANGEPOINT, vocab.
Found: **F9_YOUNG_PICK_PRIOR T184** (stopped at its gate: draft-pick coverage 77.9% vs 90% needed, missingness gap 13.4 pp);
**F9b T185-T201** (ran; null: slice S pts 2023 -0.0029 [-0.0195, +0.0143], n 948; overall pts 2023 -0.0022 [-0.0049, +0.0006],
2024 -0.0015 [-0.0038, +0.0009]; no harm); **T181** rookie pedigree screen (minutes, provisional); **T481 ERROR_FEEDBACK** (closed;
pts -0.0056 [-0.0070, -0.0042] pooled 2021-24, slice guard failed); **T443/T483** (era probes flagged the sequence embeddings);
**T478/T479** (AVG PASS, SURVIVES); **T485-T488** (sequence model wants more data); **T515 SEASON_BOUNDARY** (draft; age is its
only new information); **ROLE_CHANGEPOINT** (parked 10-23, architecture); **AS_OF_IDENTITY** gate (waiting on Devin since 10-29;
content not re-read). No test of a shrunk player target encoding, of raw ids, or of the AVG vocabulary.

**Why YP_FEATURES is off:** it is F9's column set (`nba/props/context_residual.py` `YP_FEATURES`, `young_pick="off"`). F9 stopped at
its own gate (T184), and its one follow-up F9b ran on the fixed data and failed gate 1 for every stat in both seasons (T186-T201).
It stays in code, opt-in, byte-identical when off.

### New fact found today (counts only)
AVG's `vocab.json` (653 ids, same sha `68542e03` in the Oct, Nov and incoming Dec bundles) contains **no player with first season
2023 or later**. Under it, played regular-season rows outside the vocabulary are 2.1% in 2022 (547 / 25,892), 14.9% in 2023
(3,941 / 26,393), 28.5% in 2024 (7,495 / 26,302) (row counts only). Live 2026: 5,338 of 10,212 forecast rows (52%, 313 players); 395
of the 1,660 rows forecast at 15+ points (24%, 31 players). Not verified: whether the offline T478 chain had the same gap (T486 says
coverage of 2023-24 test rows was "unchanged (4 of 27,619 rows)", which suggests the offline vocabulary was wider). If so, the live AVG
is not the model that passed T478 for these players. Steward check, read-only, first.

### Options
| option | can capture | cannot capture | hazards | test it needs |
|---|---|---|---|---|
| **Refreshed embedding in a new sequence shadow** (AVG_R) | a named player's own history pattern for players AVG now treats as unknown (half of live rows) | the stable trait is small (2% of pts error variance); thin embeddings for 5-30-game players | era leakage (T483), memorising, train/serve vocab skew, GPU cost | cold-slice contrast vs AVG, warm-slice guard, planted-future vocab assert, era probe |
| **As-of target encoding shrunk by games played** | the predictable running bias (r 0.071, about 0.5% of pts variance, slope 0.28; ceiling about the floor) | role changes faster than the running mean moves | as-of leakage, early-season noise (the T481 failure slice), **closed lineage**: a variant of T481 and near SLUMP_RESID | would need Devin's explicit override of the T481 close; knockout, missingness audit, unseen-player slice |
| **Descriptors** (age, experience, draft slot, YoY minutes change, role-change speed) | age (2.6% of the explained running bias; not in production); YoY role shift | mostly already in production (min5/min40/starter10/gap_days); F9b null | NULL patterns by draft status (F9's gate failure), truncated experience (DB starts 2022) | missingness audit by draft status, placebo descriptor, era probe n/a |
| **Raw ids in the GBM** | nothing beyond the target encoding, done worse | cold start (no row for new players), memorisation of season-specific roles | leaks the training season's role into later seasons | knockout and unseen-player slice; expected to fail |

**Ranking:** (1) refreshed embedding (AVG_R): the only identity form that has passed a test (T478), and today it's missing for
half the live rows. (2) Descriptors, folded into SEASON_BOUNDARY (T515) rather than a new rule; P(pass) about 0.08. (3) Shrunk target
encoding: largest expected size but closed by T481. Drafting it would be variant-chasing unless Devin overrides. (4) Raw ids:
never.

**Draft:** `docs/prereg/AVG_VOCAB_REFRESH.md` (DRAFT, sha256 `9273cf04...`, 15:26:06 CST). Arm AVG_R = 0.5 SEQc_R + 0.5 FULL, where
SEQc_R differs from SEQc only by a vocabulary rebuilt at each monthly fit (5+ played games through `fit_through`). Primary: cold-slice
pts AVG_R minus AVG, floor -0.005, one-sided game-clustered bound, one final look at 3,000 eligible cold rows (gate passes on live
supply if the build lands by about 2027-02-20). Priors: expected -0.003 (80% -0.010 to +0.003); P(PASS) 0.20, P(FAIL) 0.25,
P(INCONCLUSIVE) 0.55; warm-guard failure 0.10.

### The AVG player-list refresh as a separate shadow (half page)
AVG_SHADOW_LIVE_2 is frozen with its vocabulary, weights schedule and gate; none of that changes. The refresh runs as a second table
(`forward_avgr_shadow`) written by the same pretip call after the AVG row. It uses the same chain, seeds and gate, and only the
vocabulary differs. The AVG look on about 2027-01-10 reads AVG only. The refresh's look reads AVG_R against AVG on the players AVG
can't name, and checks that players it can name are not hurt. Three things must happen first, in order: (a) a read-only steward
check of whether the live vocabulary matches the offline T478 procedure (if not, that is a live defect to report, and the refresh
becomes the repair candidate, still as a shadow); (b) Devin's GPU go with the committed rule, the cost.yaml budget (45 + 20 a month
T4-minutes) and the exact notebook link; (c) a replay oracle, because the pretip path changes. Waiting for the AVG look first is the
safe default: if AVG ends INCONCLUSIVE from its stale rows (46% of pts rows so far), a refresh of it is worth less.

---

## Part 3. Time in season and familiarity (season 2023, EXPLORATORY)

### Ledger search
Searched for: division, conference, familiar, rematch, revenge, previous meeting, head-to-head, early season, season phase, first 15,
team_game_no, month. Found: **F10A_RIVALRY** (division and historical rivals for questionable players' P(play): closed at the gate
2026-10-11, MDE 5.0-8.9 points vs a 4-point floor; `div_rival` and `hist_rival` are logged in the live P(play) shadow for a future
rule at 300+ events); **T476** (descriptive: early bottom-5 teams' players over-forecast in Oct-Nov, -0.92 [-1.53, -0.26] pts, n 920);
**T474** (tail shape by role); "first 15 team games" is a G2 slice of AVG_SHADOW_LIVE_2. No test of earlier-meeting counts.

**Inputs the models already take:** production props `team_game_no`, `n_season`, `n_prior`, `gap_days`, rest/b2b (both teams),
`exp_margin`; no division, conference or meeting count. AVG: `team_game_no` in its gate context. Game model: MOV-Elo ratings with
season regression plus injury terms; no game number, division or meeting count.

### Method
Definitions `research/scratch/season_familiarity_definitions.md`, **sha256 `7e9f25a3f162b327...`, hashed 15:17:43 CST before any
number**. Script `research/scratch/season_familiarity.py`; output `research/scratch/season_familiarity.json` (sha256 `406a6abb...`;
re-run after a lint-only edit gave the identical hash). Every SQL `season <= 2023`; OOF parquet scan with `season <= 2023` pushed
down; regular season only. Props: stored production OOF (`context_residual`, real tips) for played rows, n **25,815 / 1,230 games**.
Game model: as-of MOV-Elo (`sequential_elo_logits`, tuned params; tuned on 2022-24 OOF so 2023 is in-sample for 5 parameters;
not the injury-Elo), n 1,230 games. Intervals: game-clustered bootstrap, 1,000 reps. Each cell is shown as its difference from all
other rows. The bars (fixed before running) were pts bias 0.30, reb/ast 0.15, fg3m 0.08, cover80 0.03, scaled abs error 0.02,
minutes 0.75, game calibration 0.03 or log loss 0.010.

### Results (difference from the rest [95% CI]; bold = CI excludes 0 and reaches the bar)
| split | cell | n | pts bias | reb bias | pts cover80 (rest 0.80) | pts scaled abs err | minutes bias (hurdle) | game log loss (n games) |
|---|---|---|---|---|---|---|---|---|
| team game | 1-10 | 2,997 | -0.28 [-0.47, -0.09] | **-0.20 [-0.31, -0.11]** | **+0.046 [+0.031, +0.060]** | **-0.038 [-0.047, -0.028]** | -0.73 [-1.14, -0.32] | +0.031 [-0.016, +0.077] (153) |
| | 11-20 | 3,122 | -0.09 | **-0.17 [-0.26, -0.06]** | +0.005 | -0.004 | -0.35 | -0.015 (148) |
| | 21-41 | 6,717 | +0.14 | +0.07 | **-0.030 [-0.043, -0.017]** | +0.022 [+0.013, +0.030] | -0.52 | -0.031 (316) |
| | 42-60 | 6,035 | -0.08 | +0.11 [+0.04, +0.18] | -0.006 | +0.001 | -0.25 | +0.016 (287) |
| | 61-82 | 6,944 | +0.13 | +0.03 | +0.009 | -0.001 | **+1.31 [+0.97, +1.64]** | +0.007 (326) |
| relation | division | 5,121 | -0.12 [-0.30, +0.05] | +0.03 | -0.006 | +0.002 | -0.04 | -0.019 [-0.067, +0.029] (244) |
| | conference | 11,242 | +0.05 | -0.05 | +0.002 | +0.001 | -0.05 | +0.016 (534) |
| | other conf | 9,452 | +0.02 | +0.04 | +0.002 | -0.002 | +0.08 | -0.004 (452) |
| earlier meetings | 0 | 9,039 | -0.07 | -0.12 [-0.18, -0.05] | +0.012 | -0.013 | -0.58 [-0.86, -0.28] | -0.022 (435) |
| | 1 | 9,181 | -0.02 | +0.05 | -0.014 | +0.008 | -0.06 | +0.012 (435) |
| | 2 | 4,463 | +0.04 | +0.06 | +0.006 | +0.002 | +0.44 | +0.001 (212) |
| | 3+ | 3,132 | +0.13 | +0.05 | -0.004 | +0.008 | **+0.78 [+0.30, +1.29]** | +0.019 (148) |

Other stats: fg3m in games 1-10 cover80 +0.037 [+0.021, +0.052], scaled error -0.023; reb 1-10 cover80 +0.026; ast flat (largest
division bias -0.064, under its bar). Game calibration-in-the-large: no cell's CI excludes 0 (largest 42-60, -0.057 [-0.119, +0.003]).

### Verdict
- **Division and conference: nothing**, for every stat and for the game model. No rule.
- **Earlier meetings: nothing of its own.** The minutes pattern (0 meetings under, 3+ over) follows the calendar: third meetings
  come late in the season, when the slow minutes hurdle under-predicts the rotation (61-82: +1.31). The stats do not move. No rule.
- **Time in season: something, but the model already has the input.** In a team's first 10 games the props intervals are too wide
  (pts 80% coverage 0.84 vs 0.80; reb, fg3m the same way) and points and rebounds are slightly over-forecast (pts -0.28, just
  under its bar; reb -0.20, over it). In games 21-41 points intervals run slightly narrow. This is consistent with T476. Because
  `team_game_no` and `n_season` are inputs, this is a calibration/scale issue, not missing information. The game model shows nothing
  (n 148-326 games per cell; underpowered for anything under about 0.05 log loss).

### Rule sketch (half page; recommend PARK)
`EARLY_SEASON_SCALE`: a Mondrian conformal step that recalibrates the scale head's residual quantiles separately for team games
1-10, 11-41 and 42-82 (the LOWER_TAIL Mondrian machinery, T136-T159, keyed on season phase instead of minutes). Select 2023, report
2024, integer CRPS pts primary (reb, ast, fg3m BH over 3), floor -0.005, game-clustered CI. Guards: coverage in [0.75, 0.85] per
band; no stat worse by +0.002; planted future (bands from as-of team game number only). Gate: 2023 band 1-10 has 2,997 pts rows / 1,230
games, so it is fine for coverage, but the CRPS gain from fixing a 4-point coverage miss on 12% of rows is small. My expected
whole-population pts delta is -0.001 (80% -0.003 to 0.000), and P(PASS) is 0.10. Prior evidence against: CALIBRATED_GRID T339
(temperature and Platt maps made CRPS worse) and MEDIAN_BIAS T497 (partial, overshoots cells). **PARK:** worth doing only as a
display fix ("early-season ranges are wider than needed"), not as a skill claim.

---

## Part 4. Mid-game forecasting, thought through (plan, not a rule)

### What exists (ledger and branches searched: in-game, live, PBP_GPT, halftime, quarter, remaining, checkpoint, INGAME)
- **PBP_GPT T082-T084** (2024): play-by-play GPT lost live win log loss at all 4 checkpoints (+0.020 to +0.038). For remaining
  pts/reb/ast it **lost to the pro-rated recency NegBin in 8 of 12 cells** and won 2 (Q4-5min pts -0.095, ast -0.012).
- **IN_GAME_LINE_MODEL T508**: PASS against league-rate baselines (pts -0.0410 vs B0, n 700,781 rows). The attack found **94% of the gain
  was baseline weakness**: against a fair per-checkpoint player-aware GLM the edge is -0.0024 [-0.0031, -0.0018] (pts 2023), and
  -0.004 to -0.007 at minute 30+. Below the floor.
- **INGAME_WINPROB_V2 T513**: stage 1 frozen, gate passed (fouls, timeouts, on-floor fives 100% from plays and stints).
- **INGAME_LINE_CAL_FWD** (draft on `agent/modeler-live-model` e3029f9b) and its review on `agent/adversary-ingame-rule` 7ed9b097:
  **NOT_READY, 4 blockers**: B1 the calibrated baseline A1e has no definition, code or coefficients (and the old undamped Newton
  fitter diverged in T508); B2 the binding set leaves out the lineage's fair GLM (glm_e per checkpoint), for a wrong reason; B3 the
  logging path (scorer, store, halftime modules, jarvis.yaml values) is not pinned; B4 the one look is not closed (window end, refusing
  early runs, results marker, backstop). Also: the checkpoint store has logged every 5 game-minutes since 2026-11-10 with no frozen
  rule; rows before a freeze are burned.

### Checkpoints: end of Q1 (12 min), halftime (24), end of Q3 (36)
Why these: they are real stoppages (the market reprices, a person can act, the 15-minute halftime break most of all); rotations reset
at period starts (starters open each half), so remaining minutes are most predictable right at a boundary; and the box score is
consistent at a period end (no half-counted possession; ESPN's integer MIN is least wrong there). The existing 5-minute store stays,
for slices and for the INGAME_LINE_CAL_FWD question (minutes 30/35/40), which is a different question.

### What is known at each, from data we actually capture
Live capture `data/raw/live_<date>/espn_summary/<event>/<UTC>.json.gz` about once a minute (field names read; no values): per player
`MIN, PTS, FG, 3PT, FT, REB, AST, TO, STL, BLK, OREB, DREB, PF, +/-` and flags `active, starter, didNotPlay, reason, ejected`; plays
with `period, clock, homeScore, awayScore, type, participants, wallclock, scoringPlay, shootingPlay`; `winprobability`; `header`
status; `seasonseries`; `injuries`; `pickcenter/odds`. Plus Kalshi orderbook and trades. History: `possessions`, `stints`, `shots`,
`shot_events` in `nba.duckdb` (2022-24) and `data/history` (2019-21); T508 reconstructed 2019-24 at 0.954-0.993 completeness.
- **All three:** minutes so far, stat so far, fouls (PF), score margin and clock, who has appeared, starter flag, ejection, a
  mid-game exit (no stint since period k), overtime only after Q4 (period > 4).
- **On-floor five:** from substitution plays live (not a captured field); from `stints` historically.

### Which catalogue types each checkpoint resolves (hindsight shares, overlapping, base hurdle)
- **End of Q1:** late scratches and sat-after-all (1a 24.3%, 1b 13.9%, 12 3.2%, 2a 10.7%, 10 0.4%), starting jobs (5a 7.0%, 5b 0.8%).
  Most of this is also known at tip, and T-15 already captures much of it. Also an early injury exit (part of 9).
- **Halftime:** adds fringe phantom minutes (3, 27.2%: a fringe player with 0 minutes at half rarely gets many), most foul trouble
  (9, 1.5%), the start of a blowout (7, 6.0%), and much of "unexplained" (11, 21.7%: the bench player playing 40 is visible by half).
- **End of Q3:** blowout rest (7) almost fully, late foul-outs. Overtime (8, 3.7%) is never known before the end of Q4.
Read: by halftime most of the minutes error that pre-game information cannot reach is visible. That is the honest case for
mid-game forecasting: it is information, not architecture.

### The baseline any model must beat (exact)
- **B_pace (naive, for display only):** final = current + current x (48 - e) / e, with e the team clock minutes elapsed. It
  ignores minutes, fouls and margin. T084 shows the recency-based version of this family beat a GPT in 8 of 12 cells.
- **B_arith (the binding baseline, = INGAME draft A1r):** remaining minutes r = clip(mu_pre x (48 - e) / 48, 0, 48 - e)
  (mu_pre = the pre-game minutes-if-he-plays), set to 0 if ejected or fouled out (PF = 6), and to 0 for a starter with no
  stint since the previous period in a game with |margin| < 20 (left the game). Rate = (24 x rate_pre + m x rate_game) / (24 + m)
  per minute; remaining stat ~ NegBin(mean rate x r, VMR per stat from T508); P(final >= k) = P(remaining >= k - current). No fitted
  parameter beyond T508's pinned VMRs.
- **B_glm (the fair learned baseline, = the T508 attack's glm_e, per checkpoint):** logistic on [logit B_arith, logit B0 league-rate,
  logit B1 pre-game, log1p(need)], fitted on 2019-2022 history per stat and checkpoint, damped optimizer with asserted convergence,
  coefficients pinned by sha before any freeze. A model "helps" only if it beats the better of B_arith and B_glm.

### How the four November blockers are answered
- **B1:** no undefined baseline. B_arith has no fitted parameters. B_glm is defined above, fitted once with L-BFGS-B and asserts
  (|a| < 20, 0 < b < 20, `max(season) <= 2024`), and its coefficient file's sha goes into the freeze commit.
- **B2:** B_glm is in the binding set by construction; the playbook check names the inputs the model has that the baselines lack
  (fouls, starter flag), which are legitimate in-game information.
- **B3:** the freeze records the sha256 of the scorer, store, halftime and checkpoint modules and the jarvis.yaml values. A row
  logged under a changed pinned path voids the look unless the adversary certified the change row-neutral by replay first.
- **B4:** one look on slate date D (the first date with >= 240 games and >= 30 dates after the freeze, computed from counts only);
  rows after D are never scored; the scorer refuses before D + 2 and refuses if results exist; dry runs use synthetic outcomes; a
  backstop date ends it INSUFFICIENT_SAMPLE.

### How it is tested on past play-by-play, and scored live
- **History:** seasons 2019-2024 regular season, select 2023, report 2024 (a rule reads 2024; nothing here did). As-of: a checkpoint
  row uses only plays with (period, clock) at or before the checkpoint, and stints truncated there (T508's truncation identity: 0
  differing rows); pre-game inputs as of T-60 with the real tip. **Hazards:** box-score minutes are only safe at an exact period
  end; substitutions stamped at the checkpoint clock must be ordered; `didNotPlay` can be set after the game, so "not yet appeared"
  must come from plays, not that flag; ESPN's MIN is an integer and the feed lags about 67 s; overtime rows must keep OT in the
  outcome for every arm alike.
- **Live:** the checkpoint store already logs every 5 game-minutes. A new rule freezes first; rows before it are burned. Scored by
  log loss of P(final >= k) at the Kalshi strike and by integer CRPS of the remaining stat, paired, game- and date-clustered.

### What the app may show
- **Before any test passes:** facts only. Minutes, stat, fouls, on the floor or not, the pre-game forecast labelled "pre-game", and
  "needs k more". No chance, no projection labelled as ours. B_pace may appear only as plain arithmetic ("at this pace: 24"), with no
  probability attached.
- **After a pass:** the tested chance with its calibration band and the checkpoint it was tested at; nothing between checkpoints
  unless those were tested too.

### Build order, with priors
1. Pin the dataset spec and the two baselines (B_arith code, B_glm fit file) on history; no model. P(done cleanly) 0.85.
2. Descriptive 2023 calibration of B_arith and B_glm at 12/24/36 (exploratory, hashed definitions). P(B_glm within 0.02 calibration
   at halftime) 0.6.
3. Fix INGAME_LINE_CAL_FWD's text for B1-B4 and freeze it (forward look about January). P(BEATS arithmetic) 0.25; P(beats the market)
   0.05.
4. A remaining-minutes model (fouls, margin, rotation pattern by period) against B_glm at halftime. P(pass at -0.005) 0.25.
5. Not again: sequence/GPT models over play-by-play (T082-T084 lost).

---

## Playbook check (for this note)
- **Model classes:** GBM residual (production props), hurdle (minutes/P(play)), sequence transformer (AVG), Elo (game model),
  arithmetic count models (in-game).
- **Information or capacity:** every Table A accuracy item is information (lineups, the report tag, recent role). The AVG refresh is
  capacity aimed at players the model can't name. Part 3 found calibration, not information. Part 4 is information (the game so
  far) whose value is capped by how good arithmetic already is.
- **Enough data:** stated per item; the T-30 arm fails on data it can never get (confirmations arrive after T-30).
- **Test validity:** part 3 compares cells against the rest on the same forecast, fine for a descriptive look but no claim
  (multiplicity about 13 cells x 6 series x 4 metrics; the early-season signal repeats across pts, reb and fg3m, which is why it is
  read as real). The MOV-Elo tuning used 2023.
- **Lineage:** cited per item.
- **Scored against:** stated per row of Table A; never mixed.

## Walls
Season 2025: never loaded. 2024: only row counts (2024 played rows outside the AVG vocabulary); no 2024 forecast-versus-outcome
number. 2026: forecasts, decisions and counts only (P(play) by tag, decision outcomes, vocab coverage of forecast rows, AVG stale
counts, the count of scored P(play) rows). No 2026 outcome value read; the L30 checkpoint files and `forward_*_scores` values were not
opened. Live ESPN files: key names only. Disclosure: one read-only run (15:24) started while `data/ops/lock` existed; it read
`season <= 2023` only and succeeded; later reads checked the lock first.

## Drafted rows (not appended; the main session decides)
- **PREDICTIONS_LEDGER:** AVG_VOCAB_REFRESH (draft 9273cf04) expected cold-slice pts -0.003 (80% -0.010 to +0.003); P(PASS) 0.20,
  P(FAIL) 0.25, P(INCONCLUSIVE) 0.55. EARLY_SEASON_SCALE (sketch, not drafted) P(PASS) 0.10. Table A probabilities as stated
  (PPLAY fg3m/ast pass 0.80; T-15 pts 0.70, reb 0.55; LINE_CAL TRANSPORTS-or-PARTIAL 0.75; FULL 0.60; LATE slice 0.60; INT 0.90).
- **DECISIONS (proposed):** "2026-12-02: AVG live vocabulary excludes every player with first season >= 2023 (653 ids, sha
  68542e03; 52% of live rows); steward read-only check against the offline T478 procedure before any AVG verdict is read. What
  would reverse it: the frozen AVG procedure specifies this vocabulary and T478's chain used the same one."
- **DECISIONS (proposed):** "PPLAY_INTO_PROPS_LIVE fg3m and ast looks appear due (n_min 2,200 / 7,400; 10,305 scored rows) with no
  recorded read; run them under the frozen rule."
- **TEST_LEDGER:** none (exploratory, no rule).
