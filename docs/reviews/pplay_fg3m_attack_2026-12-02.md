# Attack on PPLAY_INTO_PROPS_LIVE, fg3m final look (T527): SURVIVES

Verdict: APPROVED

Verdict in the adversary scale: **SURVIVES**. The fg3m PASS reproduces exactly from an independent implementation, it is not a
calibration artifact, no leak or planted-future path was found, and it holds under knockout, week split, date clustering and a
descriptive replication on later rows. One limit on what it means: a plain daily-refit model with the report terms (comparator C,
logged next to R) gets nearly all of it. So the evidence says "a learned chance to play beats production's hurdle", not "R's own
columns add much".

Reviewer: adversary, Wed 2026-12-02 15:52:52-16:01:46 CST (from `date`). Worktree `agent/adversary-pplay-fg3m` at 6f716f54. Scratch scripts:
`/private/tmp/claude-501/-Users-devin-Downloads-nba-prediction/c4bb930f-664e-4f29-8180-df82d6549509/scratchpad/pplay_attack/attack.py`
and `planted.py` (outside the repo).

## Phone summary (six lines)
1. Reproduced on my own: R minus production -0.0143, n 2,301 rows / 90 games, same as the look to 1e-6.
2. A 2023-fitted Platt or isotonic map leaves production unchanged (Platt -0.00001). R still wins by -0.0143 / -0.0148, so this is not calibration.
3. No leak found. Every stamp is before T-60, a planted oracle row at T-30 is ignored, and leaving out the undressed players works against R.
4. Robust. Dropping the 10 % of games that help R most leaves -0.0096 [-0.0132, -0.0059]. Both weeks agree, and date clustering gives [-0.0185, -0.0092].
5. Later rows (11-02 to 12-01, descriptive only) show -0.0119 [-0.0148, -0.0089], n 5,541 / 221 games: same sign, about 83 % of the size.
6. Adopt for threes as a proposal: yes. But a simpler model C ties R (-0.0014 [-0.0034, +0.0006]), and most of the gain sits in players who sit out, where the book voids the bet.

## The claim
`docs/prereg/PPLAY_INTO_PROPS_LIVE.md`, frozen 4d8a1c7b (2026-10-12 01:22 CDT). The rule text sha256 is 3a305482..., and I
recomputed it at both the freeze and 6f716f54 (identical). The fg3m final look was due Sun 2026-11-01 and was run 2026-12-02 on
the rows settled by that Sunday night. Claimed: -0.0143 [-0.0193, -0.0103], n 2,301 / 90, p 0.0005, placebo -0.0081
[-0.0121, -0.0044], shuffle +0.0260 [+0.0164, +0.0354], slices clean, gates clean.

## Data
A copy of `nba.duckdb` was made Wed 2026-12-02 15:53:44-15:53:49 CST, with no `data/ops/lock` (the 15:50 slot had released it), no
open handle (`lsof` empty) and no WAL. The source mtime was 15:51. Every connection was `read_only=True`; the planted-future mutant
lived in an in-memory DuckDB only. Only the fg3m grid, fg3m and minutes were read from the box. No pts, reb or ast outcome and
no ast forecast-versus-outcome number was computed, and no season-2025 row or file was opened. The calibrator read only the
`pplay_minutes_valid_cache/arms` blocks 2023-10 to 2024-06, filtered to `season == 2023`. The copy was deleted at 16:01 CST.

## Per-check table

| # | Check | Command (scratch) | n | Result [95% CI] | Pass |
|---|---|---|---|---|---|
| 1 | Independent reproduction (own SQL, own `ceil(q-0.5)` + running max, own CRPS as the sum over integer thresholds of (F(k) - 1{y<=k})^2, own cluster bootstrap 2000 draws seed 0) | `attack.py` | 2,301 / 90 games | -0.01433 [-0.01865, -0.01039] | PASS (point identical; CI differs only by bootstrap estimator) |
| 1b | Committed wrapper path (`settled_mask` + frozen `score_live`) on my later copy | inline, see "Reproduction" | 2,301 | -0.0143326 [-0.0192749, -0.0102682], byte-identical to `look_fg3m_2026-12-02.json` | PASS |
| 1c | Population integrity | `attack.py` | 2,301 | run_id shadow vs score mismatch 0; played-flag vs settled y mismatch 0; played without box fg3m 0; max game date 11-01 | PASS |
| 2a | R vs production recalibrated on 2023 (Platt, as-of: the map is fixed before 2026) | `attack.py` | 2,301 / 90 | R - Platt23 -0.01432 [-0.01865, -0.01039]; Platt23 - prod -0.00001 [-0.00005, +0.00002] | PASS (0 % of the gain is calibration) |
| 2b | R vs production isotonic on 2023 | `attack.py` | 2,301 / 90 | R - iso23 -0.0148 [-0.0194, -0.0106]; iso23 - prod +0.0005 [-0.0003, +0.0012] | PASS |
| 2c | Live daily-refit comparators (same learner, logged in the shadow) | `attack.py` | 2,301 / 90 | R - C -0.0014 [-0.0034, +0.0006]; R - C' -0.0026 [-0.0039, -0.0013]; C' - prod -0.0118 [-0.0161, -0.0081] | INFO: R's columns are not shown to add over C |
| 3a | Stamps: chosen row before T-60; report snapshot before T-60 and before the run clock; R trained only on earlier dates | `attack.py` | 2,301 (2,282 with a T-60 snapshot) | min lead 61.2 min (median 369); snapshot after tip-60: 0; snapshot after run clock: 0; `train_through >= game_date`: 0 | PASS |
| 3b | Planted future: copy every pair's latest row to T-30 with an oracle p (0.999 if played, 0.001 if not) | `planted.py` | 2,349 pre-11-01 rows | reader output unchanged (max abs p change 0.0); positive control at T-61: 100 % of rows carry the plant | PASS (guard alive) |
| 3c | Lead lag: only rows already final at T-120 / T-180 / T-300 (write-on-change subset) | `planted.py` first version | 1,704 / 1,453 / 1,310 | -0.0131 [-0.0184, -0.0081] / -0.0137 [-0.0196, -0.0085] / -0.0132 [-0.0193, -0.0078] | PASS (not carried by late information) |
| 3d | Missingness: R NULL by outcome (pre-11-01 settled pairs) | `attack.py` | see text | R is NULL only for `n_played_prior<5` (pre-tip; 354 scored rows, 47 % DNP) and OUT-on-report; coverage 100 % elsewhere | PASS (knowable pre-tip; a scope limit, not a leak) |
| 3e | Population exclusion: players absent from the box (`not_in_box`, y would be 0) | `attack.py` | 546 rows | mean p: prod 0.70, R 0.58; on these rows R - prod -0.0280 [-0.0391, -0.0176]; pop + them -0.0170 [-0.0210, -0.0128] | PASS (the exclusion is conservative for R) |
| 3f | Disagreement concentration (top 10 % of |p_R - p_prod|) | `attack.py` | 230 | 7.8 % not in prod log (pop 3.1 %); R lower than prod on 34 % of all rows; in-prod-log rows alone -0.0128 [-0.0167, -0.0092], n 2,229 | PASS (not a logging artifact) |
| 4a | Knock out the 10 % of games with the largest R gain | `attack.py` | 2,066 / 81 | -0.0096 [-0.0132, -0.0059] | PASS (still below the -0.005 floor) |
| 4b | By week (from Tue 10-20) | `attack.py` | 1,388 / 52; 913 / 38 | wk1 -0.0145 [-0.0206, -0.0089]; wk2 -0.0140 [-0.0202, -0.0082] | PASS |
| 4c | Date-clustered bootstrap | `attack.py` | 2,301 / 13 dates | -0.0143 [-0.0185, -0.0092], deff 1.24 | PASS |
| 4d | Bootstrap seeds 1-3 | `attack.py` | 2,301 | CIs [-0.0187, -0.0102], [-0.0186, -0.0102], [-0.0188, -0.0103] | PASS |
| 5 | Replication, DESCRIPTIVE (not a second verdict): settled after the 11-01 cutoff, game dates through 12-01 | `attack.py` | 5,541 / 221 | R - prod -0.0119 [-0.0148, -0.0089]; R - Platt23 -0.0120 [-0.0149, -0.0089]; R - iso23 -0.0130 [-0.0161, -0.0097] | PASS (same sign, ~83 % of size) |
| 6 | Integer support | `attack.py` | 2,301 | both arms take the same `qi` row (one array, only p differs); continuous-grid view -0.0144 [-0.0188, -0.0105] | PASS (no grid artifact possible) |
| 7 | Gates | `.venv/bin/python -m pytest tests/research/pplay_live --no-cov -q -p no:cacheprovider` | 16 tests | 16 passed, exit 0 | PASS |
| 7b | Rule and scorer integrity | `awk ... | shasum -a 256` at 4d8a1c7b and 6f716f54; `git diff --stat 4d8a1c7b 6f716f54 -- research/eval/pplay_into_props_live.py` | n/a | both 3a305482...; scorer diff empty | PASS |

Shuffled labels: not rerun as a new test. The rule's day-shuffle of `p_play_r` (+0.0260 [+0.0164, +0.0354]) is the frozen
non-inert guard, and a label permutation cannot move a forward-logged p. The planted oracle row (3b) is the stronger version here.

## Reproduction
My implementation does not import the scorer. It reads the latest shadow row with `made_at <= tipoff - 60 min` per (game, player)
using my own SQL, joins the settle row by (game, player) and checks the run_id matches, requires `status = 'scored'`, `p_play_r`
in (0,1) and a 19-point grid, and cuts on `scored_at <= 2026-11-02 05:59:59` UTC (Sun 11-01 23:59:59 CST; DST ended at 02:00 that
day). It builds integer support with its own `ceil(q - 0.5)`, floor 0, running max, and scores CRPS by the threshold sum, which
is exact for integer forecasts and integer y and shares no code with `weighted_crps`. Result: n 2,301, 90 games, delta -0.014333.
CRPS levels: production 0.5146, R 0.5002. The committed wrapper path also gives byte-identical output on my later copy (15:53, not
the look's 15:38), which confirms that the settle is insert-once for these rows.

## Is it information or calibration?
- Production's raw p is **well calibrated on 2023**: the Platt fit on 33,295 2023 rows is a = -0.015, b = 1.004, close to the identity.
  The "ECE ~0.14" in rule line 35 does not describe the raw hurdle on 2023 Cell-P rows. In 2026 production over-predicts in the large
  (mean p 0.847 against a played rate of 0.802 on the population), but R does too (0.842). Log loss on the population: production 0.437,
  Platt23 0.437, iso23 0.439, R 0.340 (the T482 offline gap was about 0.085).
- No past-season map recovers any of the gain: R - Platt23 equals R - prod to 1e-5. **About 100 % of -0.0143 survives recalibration.**
- What the past-only placebo rules out: that the gain comes from a smoother or better-calibrated p. A stale copy of R itself loses by
  -0.0081, so the current row's information matters. What it does not rule out: that the information is generic, meaning any learned
  model given the report tags and recent-DNP history would get it. Check 2c shows exactly that. C (base features + report terms, no
  production state, no R load columns) is within noise of R, and C' gets 82 % of R's gain over production. This matches T484 ("the gain is
  current-form information"). The value is in adding a learned chance to play with the report terms. R's specific columns are not shown to
  matter. That supports the adoption decision; it does not support any claim about R's design.

## Leakage and missingness
- The venue is forward-only. Each shadow row's p is computed at `made_at = utcnow()` (`nba/daily/pipeline.py:178`) from tables as they stood
  then, and the writer refuses `made_at >= tipoff` (`nba/daily/pplay_shadow/store.py:115`). A feature-level leak in R's training rows could
  only cause train/serve skew; it cannot inflate a forward score. The leak paths that remain are backfilled shadow rows, an outcome-dependent
  population, or a scorer or label bug. I checked each:
  - Backfill. Run minute-of-hour before 11-02: 61 runs at :20, 37 at :50, 10 at :00, 10 off-schedule singles; no run_id has two made_at values.
    Report snapshots are never later than the run clock or T-60. `player_availability.as_of == pulled_at` on all 63,400 2026 rows, so `pulled_at`
    is a copy of the stamp, not an independent fetch clock (minor; see recommendations). I could not prove that none of the 10 off-schedule
    runs used a `now` override.
  - Population. `not_in_box` players (546 pre-11-01 rows with R) are excluded by the frozen rule. Including them as y = 0 strengthens R
    (-0.0170), so the exclusion is conservative. R NULL only for `n_played_prior<5` and OUT-on-report, both knowable before tip.
  - Roster source change: it happened 12-01, after the verdict window, so it cannot touch these 2,301 rows. In-prod-log rows alone carry the
    effect (-0.0128); the 72 rows production never logged (`p_play_raw<min_p_play`) are larger per row (-0.062) but only 3 % of rows.

## Fragility and the design effect
The game-cluster design effect is 0.93 against 1.19 in the 2024 rehearsal. That is plausible: a DNP on one team frees minutes for a teammate,
so deltas within a game partly offset. The date-clustered bootstrap (13 dates, deff 1.24) gives [-0.0185, -0.0092], which is wider at the top
end but still clear of both 0 and the floor, so the interval is honest. Knocking out the 9 best games leaves -0.0096; it is not carried by a
few games. Rows where the player sat out carry most of it: DNP -0.0470 [-0.0606, -0.0342], n 456; played -0.0063 [-0.0103, -0.0024], n 1,845.

## Multiplicity and power
Family as run: the four-stat BH family of the rule. Only fg3m has a final p; 4p = 0.0020 bounds the BH-adjusted p whatever pts, reb and ast
give, so fg3m survives the family. The ast interim is kill-only and outside the family. The comparator readings in check 2c are mine,
descriptive, and outside any family. Power: the clustered SE is 0.0022, the 80 % MDE is about 0.0062, and the observed -0.0143 is 2.3 times
that. The bootstrap p sits at its floor of 1/2001, so the bound is set by the draw count, not the data.

## Playbook check
Model class: gradient-boosted trees (LightGBM binary P(play), daily refit), feeding a distribution layer through the unconditional mixture.
1. Information or capacity: information. The gain is report tags and recent DNP and minutes history known before T-60. C ties R, and a
   static recalibration adds nothing, so it is not capacity or calibration.
2. Enough data: yes for trees (2022-start history plus in-season rows, `n_train` >= 1,500).
3. Test validity: real tips, T-60 cut verified, integer support for a count, past-only placebo that does not leak (strictly earlier row),
   shuffle alive (+0.026), planted oracle ignored, powered (2.3x MDE). One validity gap: the guards' thresholds were set by the rule, not
   sized from a permutation null; the margins are wide, so this does not matter here.
4. Lineage: RECENT_ROLE (T458) to PPLAY_MINUTES_VALID (T482, T484 WOUNDED: R19 is not the live arm; undressed players unscored). Both wounds
   carry forward. The live arm is the 2022-start R, which is what is scored here, and the undressed-player exclusion is now shown to be
   conservative.
5. What it is scored against: whole-distribution unconditional CRPS. It has not been scored at a market line. Books void a prop when the
   player does not play, and about 65 % of the total gain comes from the 20 % of rows where the player sat out (456 x -0.0470 of 2,301 x -0.0143), so the betting value is much smaller than the CRPS gain suggests
   (the rule's secondary decision score is the place to see it).
Class checks: missingness beyond the as-of cause (3d, 3e); planted future (3b); does the arm only re-express the base (no: Platt23 is identity
and R beats it by the full margin).

## The biggest risk
If this were wrong, the most likely cause is a forward-population effect, not a leak. The 2,301 rows are the first two weeks of the season,
when production's hurdle runs on thin current-season history and R is refit daily on outcomes. The later replication (-0.0119 on 5,541 rows)
argues against a pure early-season artifact, but the gain may keep shrinking as production's own state catches up. That is a reason to keep
the shadow logging after adoption, not a reason to refuse it.

## Adoption for threes
**Can Devin adopt `p_play_r` for fg3m on this evidence? Yes, as the rule's proposal (item 6).** The PASS is real and the rule was kept.
What adoption needs:
1. **A fallback for rows with no R**: `n_played_prior<5` (about 13 % of settled rows pre-11-01) and OUT rows keep production's p.
2. **One p per player across stats, or a stated reason not to.** Swapping p for fg3m only gives one player two chances to play (fg3m vs
   pts/reb/ast) on the same screen and in combo mode. The ast final (Sun 12-06) may settle this; adopting for threes alone until then is
   defensible but should be visible.
3. **Replay oracle**: the change is to the live path (`nba/props/forward.py`, `nba/daily/`), so the oracle must reproduce byte-identically
   with the flag off, and its expected diff with the flag on must touch only fg3m `p_play` and the unconditional fields derived from it.
   Devin's go is required (CLAUDE.md, branches rule).
4. **Keep the shadow writing** both p's after the switch, so the live log keeps scoring R against production's hurdle.
5. **Say what it is**: a better displayed chance to play and unconditional distribution. Not a betting edge (voided DNP legs).

## What was not verified
- Whether any of the 10 off-schedule pre-11-02 runs were replays with an overridden `now`. Their p values came from real-time tables only if
  they ran at their stamped time; `pulled_at` cannot tell, because it copies `as_of`.
- R's training-row features were not audited for NULL patterns. In a forward venue they cannot inflate the score, but they could hide train/serve skew.
- Box-score corrections after 11-01: today's box values are used (as the look notes). Not measured; fg3m corrections are rare.
- The decision-level secondary (void-aware EV at DraftKings prices) was not computed.
- ruff, format and mypy were not run: I changed no code.

## Findings with exact fixes (none blocking)
- **minor**, `reports/prereg_pplay_into_props_live/look_2026-12-02.md` line 66 and the draft results text line 114: "Run ... at f7d4e670 with
  `research/eval/pplay_into_props_live_look.py`". The wrapper did not exist at f7d4e670 (`git cat-file -e f7d4e670:research/eval/pplay_into_props_live_look.py`
  exits 128); it was first committed in 6f716f54. Fix: say "run at f7d4e670 plus the uncommitted wrapper, committed unchanged in 6f716f54;
  reproduced byte-identically by the committed wrapper on a 15:53 copy (adversary review)".
- **minor**, `docs/prereg/PPLAY_INTO_PROPS_LIVE.md` line 35: "(log loss 0.342, ECE ~0.14 per `forward.py`)". On 2023 rows the raw hurdle's Platt
  map is near-identity (a -0.015, b 1.004). The rule is frozen; do not edit. Record it in the results text: "the ECE note does not describe the
  2023 raw hurdle; a 2023 Platt/isotonic map moves production by -0.00001 / +0.0005".
- **minor**, `player_availability.pulled_at` equals `as_of` on every 2026 row, so it cannot audit late fetches. Fix (ingest owner): stamp
  `pulled_at` from the fetch clock, separately from the report's slot time.
- **minor**, `tests/research/pplay_live/test_look_wrapper.py` has no test for `settled_mask` (the population cut that decides which rows a late look sees).
  Fix: a fixture with one row settled before and one after a Sunday cutoff, plus a duplicate-key row that must raise.

## Drafted rows (not appended)
TEST_LEDGER (next free id, for the main session):
`| T5xx | T527 adversary attack (docs/reviews/pplay_fg3m_attack_2026-12-02.md): **SURVIVES** | Independent reproduction -0.01433 (n 2,301 / 90 games, identical). Not calibration: 2023 Platt map near identity, R - Platt23 -0.0143 [-0.0187, -0.0104], R - iso23 -0.0148 [-0.0194, -0.0106]. No leak: stamps before T-60 and the run clock, planted T-30 oracle ignored (positive control picked up), not-in-box exclusion conservative (incl. -0.0170). Knockout of the best 10 % of games -0.0096 [-0.0132, -0.0059]; date-clustered [-0.0185, -0.0092]; weeks -0.0145 / -0.0140. Descriptive replication 11-02..12-01 -0.0119 [-0.0148, -0.0089], n 5,541 / 221. Limits: comparator C ties R (-0.0014 [-0.0034, +0.0006]), so the gain is a learned P(play) with report terms, not R's columns; about 65 % of the total gain from DNP rows (voided at books). Adoption for fg3m supported as a proposal, needs a no-R fallback, a one-p-per-player decision, the replay oracle and Devin's go. |`

DECISIONS: none drafted (adoption is Devin's call).
