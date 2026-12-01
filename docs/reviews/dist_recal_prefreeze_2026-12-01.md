# DIST_RECAL pre-freeze adversarial read, 2026-12-01

Adversary, branch `agent/adversary-dist-recal-prefreeze` off `978c0d4c` (the modeler's draft commit, 2026-12-01 13:39:58 CST).
Reviewed: `docs/prereg/DIST_RECAL_DRAFT.md` rev 0 (file sha256 `88237ba6...`; block above `=== RESULTS BELOW ===` sha256 `d4b6c818...`)
and `docs/reviews/dist_recal_prior_work_2026-12-01.md`. Clock read with `date`: started 13:41 CST, written about 13:52-14:20 CST.
Devin's open choices assumed at the draft's defaults (12.1 fold LADDER_CAL, 12.2 consensus anchor, 12.3 no 2025 touch, 12.4 the K/LINE_CAL
agreement rule, 12.5 no 2021-22 rebuild, 12.6 edge screens keep RAW, 12.7 keep M).

**Outcome data read: none.** No `y`, `over`, `minutes` or CAL number was selected. Counts only, plus RAW's stated P(over) (a forecast) as the
synthetic truth for sizing. `_dnp` and `forward_scores.status` were read only to count played legs. Season 2025 was never loaded. All DuckDB
connections were `read_only` (live odds from `data/markets/market_asof.duckdb`; live forecasts from the backup `data/backups/nba_20261201.duckdb`
so the production writer was never contended).

Verdict: BLOCKED

**Pre-freeze word: NOT_READY.** The leak story holds up. The anchor is at least 56 minutes before the real tip in both history and live, with no
post-tip quote. Fits are walk-forward by month, and no step reads LINE_CAL_LIVE's protected numbers. The problem is that the checks cannot pass
on the data they will run on (non-negotiable 8). I gave the checks a perfectly calibrated arm, and they fail it 53-91% of the time in stage 1
and 100% of the time at the 2b look. So the 2b look cannot produce a claim. The kill clause would then close market-free recalibration on the
strength of an invalid test. There are four other blockers: (1) the live consensus anchor is not defined the same way as the historical one;
(2) the shuffled control is inert; (3) M is the per-tier map that T339's kill clause forbids; (4) the anchor-free half of K is T497's closed
per-cell median fix, and nothing guards against it carrying the win.

**Top finding:** synthetic truth on the real legs, label-free. Truth = RAW's stated P(over), so every arm is perfectly calibrated by
construction. False-fail rates: C1 is 100% at 200 games (cell half-width 0.036 against a ±0.03 band). C2 is 53% (2024) and 69% (2023) in
stage 1 and 100% at 2b. G3 is 89% and 91% in stage 1 and 100% at 2b. A perfect forecast comes back NOT_FIXED or LINE_ONLY.

## Model class and playbook check (docs/MODEL_PLAYBOOK.md)
Class: **quantile and distribution layer (recalibration at the line)** over the production GBM residual grid, scored as a **count model**
on the 199-point integer grid; the K arm is a market-anchored layer (lineage T493 / T494 / T517).
1. **Information or capacity?** K adds information: the book's main point, which is known before tip. Its anchor-free half K0
   (`a0[stat, cell]`, `b0[stat, cell]`) is capacity, and it is the construction of T497 (per-minutes-cell location, closed with no follow-up)
   plus T474 (per-role widening, descriptive). M is capacity only. The draft never makes the information half carry the win (see M4).
2. **Enough data for the class?** Stage 1: yes for C1 and D3. The cells are thin for B25 and S<25 in 2023 (identity until March). At 2b: no
   for any per stat × side or per-slice equivalence check (Table A). The class needs volume per slice (playbook), and 200 live games give
   about 650-1,000 legs per over-lean stat cell.
3. **Valid test?** No, as written. Three intersection checks cannot pass for a perfect arm (Table A). The shuffle guard is inert (M3). The
   live anchor differs from the fit anchor (M2). Live inputs `c`, `s`, `min10` and `starter10` are not stored (M6). An invalid result would
   be read as a null, and the kill clause makes that null permanent.
4. **Lineage.** T339 (kill clause: "no window tuning, no per-tier maps, one follow-up at most", `docs/prereg/CALIBRATED_GRID.md:54`), T497
   (no follow-up), T474, T496 (closed), T493 / T494, LADDER_CAL draft (guards: G-mono, five bins, no harm inside the rung map's support),
   MEDIAN_BIAS's calibration-side shuffle null (50 draws, sized). Not carried: the rung-map no-loss guard (M7) and the sized shuffle null (M3).
5. **What it scores against.** Outcomes only: line Brier and calibration, integer CRPS, PIT coverage, ladder Brier. That is right for an
   honesty claim. No label compares K with the de-vigged anchor price itself, so nobody can see how much of K is the book (S2).

## Checks run (exact commands, n, result)
Scripts are in the scratchpad, not in the repo:
`/private/tmp/claude-501/-Users-devin-Downloads-nba-prediction/142d3f4b-41ae-4cbe-be67-df4c5600e5fe/scratchpad/live_anchor_counts.py`,
`.../scratchpad/check_power_sim.py`, `.../scratchpad/alt_sizing.py`. Each was run as
`uv run --quiet python <script>` from the repo root, unpiped, and every run exited 0.

| # | check | command / source | n | result | pass |
|---|---|---|---|---|---|
| 1 | historical anchor known-at | `pairs_{2023,2024}.parquet`, t60, `tipoff_utc - snapshot_ts` | 63,003 / 68,544 consensus rows | lead min 62.6 min (2023), 64.3 (2024); 0 post-tip; 0 null tip | PASS |
| 2 | live anchor known-at | `live_book_odds` t60, 4 prop markets, slates 2026-10-30..11-30 | 446,418 quotes | lead min 56.3 min, median 62.4; 0 post-tip; 0 null tip | PASS |
| 3 | walk-forward | draft §3 lines 83-85; OOF builder `research/eval/odds_history_eval.py:328-381` (month blocks, train strictly before) | n/a | by month, game never straddles; production OOF rows also walk-forward | PASS (age origin of the weight unstated, m3) |
| 4 | consensus definition, history vs live | `odds_history_eval.py:609-627` (modal per-book main line) vs `nba/forward/scorecard.py:308-371` (point two-sided at most books, close snapshot) | n/a | **two different constructions**; live book set adds prophetx, novig, polymarket, circa, kalshi | **FAIL (M2)** |
| 5 | book-set effect on the live anchor | `live_anchor_counts.py` (historical construction on live t60) | 9,701 legs | consensus over all live books vs the 2023-24 sportsbook set: same point on 9,059 (93.4%); 298 differ; 344 exist only via exchanges. Exchange mains differ from the sportsbook consensus on polymarket 4,833 / 6,393, prophetx 1,719 / 9,027, novig 1,381 / 9,173 | **FAIL (M2)** |
| 6 | 2b gate re-count (counts) | `live_anchor_counts.py` | 185 games, 27 slate dates | sportsbook-set consensus x.5 legs with a pre-tip production forecast and played: 9,162 (pts 2,550, reb 2,442, ast 2,058, fg3m 2,112); about 50 legs per game; 6.85 games per slate date. 8,000 legs arrive near 160 games, so 200 games binds, about 29 slate dates after the window opens (mid-January if it opens mid-December, earlier than the draft's "early February") | PASS on counts |
| 7 | live inputs K and the cells need | `forward_predictions` payloads after 11-25 | 8,561 rows | `min10` stored 0 / 8,561; `c` stored 0 / 8,561 (payload has `dist_params` mean/std, `starter_rate`, `proj_minutes`, 19-point `q_grid`); a 199-point `q199` exists for 27,558 of 30,072 latest pre-tip forecasts (91.6%) | **FAIL (M6)** |
| 8 | sizing of the intersection checks, stage 1 | `check_power_sim.py`, 400 draws, game-cluster-robust SE, truth = stated RAW | 2023: 62,999 legs / 1,318 games; 2024: 68,544 / 1,315 | P(false fail): C1 0.065 / 0.033; **C2 0.690 / 0.525**; **G3 0.910 / 0.885**; D3 0.000 | **FAIL (B1)** |
| 9 | sizing, 2b proxy (200 random 2024 games, 3 draws) | same | about 10,400 legs / 200 games | P(false fail): **C1 1.000** (max cell half-width 0.036), **C2 1.000**, **G3 1.000**; D3 0.14 (iid rows; clustering makes it worse) | **FAIL (B1)** |
| 10 | alternative designs (for the fix) | `alt_sizing.py`, 400 draws | 200 / 400 / 700 games | at 200 games: C1 point pooled by side 0.000; C1 CI-inside pooled by side 0.107; C1 point per stat × side 0.242; C2 CI-inside pooled sides 0.897; G3 role × side point ±0.05 0.003; G3 cell × side 0.537. At 400: 0.000 / 0.000 / 0.065 / 0.260 / 0.000 / 0.307. At 700: 0.000 / 0.000 / 0.005 / 0.037 / 0.000 / 0.133. Stage 1 G3 cell × side pooled over stats: 0.020 (2024), 0.050 (2023) | informs B1 |
| 11 | draft's own gate counts | `check_power_sim.py` load | 62,999 / 68,544 | consensus t60 x.5 played legs reproduce the draft exactly. But the draft sized C2's [0.7, 1.0] bin pooled over sides (3,821 DK legs), while C2 is per side: over-lean [0.7, 1.0] has 1,136 (2023) and 1,440 (2024) consensus legs. G3 slices were never counted: the smallest are 75-138 legs (B<15 over-lean) | **FAIL (B1)** |
| 12 | LINE_CAL_LIVE protection | draft §5, §9; LINE_CAL_LIVE §2 items 4-5 | n/a | stage 1 reads no 2026 row; 2b legs come after LINE_CAL_LIVE's D; no CAL number on any window leg is requested. Two gaps: the freeze is ordered after the look (M8), and the window boundary is loosely worded (m2) | PASS with M8 |
| 13 | closed questions | ledger T339, T474, T496, T497; `CALIBRATED_GRID.md:54`; `MEDIAN_BIAS.md:62` | n/a | M is a per-tier map (forbidden by the T339 kill clause). K0 is T497's per-cell location (no follow-up allowed). b1·|zm| is near T496's tail confidence fix (closed) | **FAIL (M4, M5)** |
| 14 | timestamps | `git log -1 --format=%ci 978c0d4c` = 13:39:58 CST | n/a | the draft says "written 13:37-14:30 CST" and "measured 13:40-14:05 CST", both after its own commit | **FAIL (M9)** |

Shuffled labels, planted future, missingness, knockout, replication and integer support (the six checks) cannot run on a rule with no fit;
each one becomes a frozen requirement below. Missingness note: whether an anchor is present is a pre-tip fact (books post or pull lines
before T-60), so `a = a0` for rows with no anchor is not a NULL leak. The harness must still print anchor presence by played/DNP and by
`p_play < 0.9`, because pulled lines mark questionable players.

## Findings (severity, exact line, exact fix)

### Blockers
**B1. The intersection checks cannot pass on their own data (non-negotiable 8).**
- Where: draft lines 93-94 (C1, C2), 102 (G3), 98 (D3 at 2b), 127-128 (2b "Same checks"), 151-155 (gate rows).
- Evidence: checks 8-11.
- Fix (all must hold):
  - (a) At 2b, C1 becomes pooled by side (2 cells), with the bar "point within ±0.03 and CI-inside at ±0.03". Per stat × side stays a
    label at 2b.
  - (b) C2 pools sides and uses bins by the arm's own stated chance. At 2b it is a point check, |gap| ≤ 0.03, or a label.
  - (c) G3 stays point ±0.05 but is computed per slice × side **pooled over stats** in stage 1. At 2b it is role × side only (P(false fail)
    0.003). Cell × side at 2b becomes a label.
  - (d) D3 at 2b uses max|cov − τ| ≤ 0.03, or it is computed on the 19-level PIT with a game-cluster CI, and it is sized.
  - (e) Write the sizing table into §7. It must hold P(pass | perfectly calibrated arm) ≥ 0.9 for every intersection check at each stage,
    measured by the harness on the real legs with K's own stated chances. K is pulled toward the book, so its [0.7, 1.0] bin will be thinner
    than RAW's.
  - (f) Restate C3 and D4 at 2b as pooled over stats. Per-stat Brier at 200 games has SE about 0.002, so a per-stat −0.0015 floor cannot be
    met.
- If Devin wants per stat × side equivalence as the claim, that needs about 700 live games. That is near or past the 2027-03-31 backstop if
  the window opens mid-December, and it cannot happen this season if LINE_CAL_SIDE's window comes first (§9 PARTIAL branch). See decision D1.

### Majors (MUST before READY)
**M1. A broken test would permanently close a question.**
- Where: kill clause, lines 224-225.
- Problem: as written, a stage-1 fail caused by B1 closes market-free recalibration "whatever M does" (BEST_PRACTICES "an invalid test is
  not a null").
- Fix: add "a fail in any check whose P(pass | calibrated) was below 0.9 in the frozen sizing table is INVALID, not NULL, and closes
  nothing."

**M2. The anchor is not the same object in fit and live.**
- Where: lines 60 (anchor = "`consensus` main point") and 125-126 (2b).
- Evidence: checks 4-5. History uses the modal per-book main line over 9-13 sportsbooks at the t60 snapshot. The only live consensus in the
  code (scorecard) uses a different rule, at the close snapshot, over a book set that includes exchanges, where Kalshi and Polymarket ladders
  pull the main point.
- Fix: freeze the construction by name. Use `odds_history_eval.consensus_rows` applied to `live_book_odds` snapshot `t60`, newest quote per
  (book, side, point) with `received_at < tipoff`, and a frozen book list equal to the 2023-24 sportsbook set: fanduel, draftkings,
  betonlineag, mybookieag, williamhill_us, betrivers, betmgm, bovada, pinnacle, fanatics, unibet_us, pointsbetus, barstool, wynnbet.
  Exclude prophetx, novig, polymarket, kalshi, betopenly and circasports.
- Also: 2024 history already contains novig, prophetx and betopenly t60 quotes (93,171, 57,714 and 2,361 rows). The harness must rebuild the
  2023-24 consensus with the same frozen list and print how many anchors change.
- Stop unscored if the live construction differs from the frozen one.

**M3. G1 is an inert shuffle, and it is not sized from a permutation null.**
- Where: line 100 (G1) and line 80 ("within-date label-shuffled windows ... K 20 shuffles each").
- Problem: shuffling y across players within a date wrecks every location and scale. The shuffled K and M fit enormous widening, sit near
  0.5 at the line, and lose to any real map. The guard can only pass falsely (playbook question 3; BEST_PRACTICES 2026-10-12 shuffle
  guards).
- Fix: shuffle the standardised residual u = (y − c)/s within (date, stat). For M, shuffle the PIT value within (date, stat, cell) and set
  y' from it. This keeps the marginal miscalibration that generic shrinkage can fix and breaks only the row-level link to zm and the cells.
  Use K ≥ 50 draws, with the fail bar at 2 null sd, measured on 2023 before the freeze. Add a positive control: a stat-level location-scale
  map, which must not pass G1.

**M4. K's anchor-free half re-runs closed T497 / T474, with no guard on what carries the win.**
- Where: line 72 (`a0[stat, cell]`, `b0[stat, cell]`) and line 137 (S9 zm knockout as a label).
- Problem: T497 says "no follow-up allowed".
- Fix: promote S9 to a guard, G5. K must beat its zm knockout (a1 = b1 = 0) on C3 pooled by ≥ 0.0015, with CI upper < 0, in both stage-1
  seasons. Otherwise the word is LINE_ONLY-via-K0 and no display change follows. This makes the win attributable to the information
  (playbook question 1).

**M5. M violates T339's kill clause as written.**
- Where: lines 42-43 and 69-71.
- Problem: `docs/prereg/CALIBRATED_GRID.md:54` says "no window tuning, no per-tier maps, one follow-up at most". M is a per-(stat, role ×
  minutes cell) map, which is a per-tier map.
- Fix: either make M a per-stat PIT map with no cells (the letter of the clause), or record Devin's explicit override in DECISIONS before the
  freeze (decision D2). Either way, line 224's "closed whatever M does" should name exactly which follow-up was spent.

**M6. Live inputs for K and the cells are not stored.**
- Where: lines 63-65 (cells from `starter10`, `min10`), 72-75 (K uses `c`, `s`) and 255-256 (19-point concern).
- Evidence: check 7. Live payloads carry neither `min10` nor `c`/`s`. `starter_rate` is not `starter10` (12.80% of legs flip, LINE_CAL_LIVE
  §0). A 199-point grid exists for 91.6% of live forecasts.
- Fix: freeze how 2b gets each input.
  - `starter10` and `min10`: recomputed as of the game from box scores strictly before the game date (the same function as the OOF builder,
    named).
  - `c` and `s`: defined from the grid itself, for example c = the 0.5 quantile and s = (q.84 − q.16)/2 of the continuous grid, and used
    identically in the stage-1 fit. Do not use the model's internal components, which are not stored live.
  - Forecasts with only a 19-point grid: either excluded and counted, or rebuilt, with the 19-vs-199 K difference measured on 2024 OOF rows
    (bar ≤ 0.002 in P(over) at the anchor).

**M7. Folding LADDER_CAL drops its guards.**
- Where: line 236 (12.1 default) and line 210 (alt lines read K).
- Problem: K would replace the served `rung_cal` on alt lines, but the draft has no "no loss inside the rung map's support" guard (LADDER_CAL
  §5) and no ladder bins (LADDER_CAL P2).
- Fix: add G2b. Brier(K) − Brier(rung map, walk-forward) at DraftKings alt rungs at or below the main line must have point ≤ +0.0005. If G2b
  fails, the alt-line screen keeps `rung_cal`. List LADDER_CAL's guards as carried or dropped, with reasons (lineage practice, 2026-10-12).

**M8. Freezing after LINE_CAL_LIVE's look lets its live numbers shape this rule.**
- Where: lines 7-8, freeze condition (1).
- Problem: the rule is branch-complete for every LINE_CAL_LIVE word, so it does not need the word in order to freeze. Freezing after the
  look invites edits informed by live RAW and CAL numbers.
- Fix: commit rev 1's text, and have the adversary re-read it, before LINE_CAL_LIVE's `run` executes. Keep "stage 1 runs only after the word"
  as a run condition, not a freeze condition. If the look runs first, the freeze commit must say which LINE_CAL_LIVE numbers its author saw.
  Any section the author edits after seeing them gets a fresh adversary read.

**M9. Timestamps are not from the clock.**
- Where: line 3 ("13:37-14:30 CST") and line 139 ("13:40-14:05 CST"). The draft commit is 13:39:58 CST.
- Fix: replace both with the real `date` readings and the commit time (BEST_PRACTICES 2026-10-11). Rule integrity depends on the prereg time
  preceding the first artifact.

### Should (SHOULD; not blocking on their own)
- **S1. D1's "point ≤ 0 in all 4 stats" (line 96) is a 50% coin flip in any stat where the true effect is zero.** It is a gain requirement
  dressed as no-harm. Keep only "CI upper ≤ +0.001".
- **S2. Circularity on screens.** §10 (lines 209-214) moves alt lines, the slip joint and Play 20 nights to K, and each of those puts a K
  chance next to a book or exchange price, which is an implied edge from a number anchored to the same market. Fix:
  - Every screen that shows a K chance beside a price carries "anchored to the books' line; not an edge" and shows no EV from K.
  - Play 20 nights settles at prices only on legs where K's chance is shown as a reference.
  - Add label S11: K and RAW minus the de-vigged anchor price (Brier at the anchor line), so the share of K that is the book is published.
- **S3. Spell out which stats and cells each check covers.**
  - C3 (line 95): pooled or per stat? Is "BH q" over 12 tests a requirement for HONEST_DIST in every stat?
  - D4 (line 99): pooled or per stat?
  - G3 (line 102): per stat or pooled?
  - G1: does M get 20 shuffles too?
- **S4. Pre-size the 12.4 agreement rule** ("within 0.01 on ≥ 95% of legs") on 2024 walk-forward K vs L at Pinnacle lines, label-free. If it
  is about 0 by construction, say the default resolves to "LINE_CAL at the main line, kink disclosed", and name the book and line where
  agreement is measured.
- **S5. G4 (K beats the stat × side base rate, CI upper < 0) at 200 games has an MDE of about −0.003 Brier** (LINE_CAL_LIVE's arithmetic).
  Size it with the others in B1(e).
- **S6. Re-verify that today's production grid equals the OOF rows' grid.** Commits `37ac1fda` and `3c423946` touched the production paths
  after `a2e7609b`. Print the A0 identity against current code for a 2024 month, not only the stored meta.

### Minor
- **m1.** The weight 0.5 ** (age_days / 365) (line 85) has no stated origin. Use days before the scored block's start.
- **m2.** Define the 2b window (lines 125-126) as slate dates strictly after the latest of four dates: LINE_CAL_LIVE's D, LINE_CAL_LIVE's run
  date, this rule's freeze date and the stage-1 result date (and LINE_CAL_SIDE's D and run date, if frozen).
- **m3.** Name the forecast used at 2b: the latest `props_context_residual` row with `made_at < tipoff`, as `forward_scores` uses.
  LADDER_CAL used "the row valid at the t60 line's received_at". Pick one and count the difference.
- **m4.** The 2b projection on line 155 says "early February". The live count (check 6) says about 29 slate dates after opening, so mid
  January from a mid-December start.

## Corrected family and power note
- Families as drafted: F1 D2 {K, M} × 4 stats = 8 per season; F2 C3 {K, M, P} × 4 = 12 per season. The family actually run also includes the
  shuffle controls (S-K, S-M) and comparators L and B, but those are guards, not tests, so BH over 8 and 12 is right if C3 and D4 are
  declared per stat. If C3 is pooled at 2b (B1(f)), F2 at 2b is {K, M, P} = 3. No win can survive anything yet, because nothing has run.
- Power: stage 1 is powered for C1 (cell half-width 0.014-0.015) and D3, and for C3 pooled. Per-stat C3 is borderline (MDE about 0.002 >
  0.0015). At 2b and 200 games: pooled Brier MDE about −0.0031 (LINE_CAL_LIVE §7). Per stat × side calibration: half-width 0.036, cannot
  certify ±0.03. Slices: underpowered; "cannot conclude" is the honest word there, not a fail.

## The one biggest risk
A perfectly honest K is graded NOT_FIXED or LINE_ONLY because the checks are mis-sized. The kill clause then closes the question for good.
That is an invalid test recorded as a null. Second: a K that "passes" at 2b because its live anchor quietly includes Kalshi and Polymarket
mains, so the screen's honest chance is half an exchange price, shown beside that exchange's ask.

## What was not verified
- That K or M can be fit stably. No fit was run, and none may run before LINE_CAL_LIVE's word.
- The identity and planted-future harness tests. No harness exists.
- Whether `consensus_rows` on live t60 gives the same answer as the pairs builder on a 2024 replay. I applied the same logic in SQL. Ties
  break on (votes, then lower point) and main = most balanced, then lower point, rounded to 6 decimals. The builder rounds `bal` with
  `TIE_DECIMALS`, which I did not read.
- How K's own stated chances distribute across C2 bins (my sizing uses RAW's, so it is optimistic for the top bin).
- Whether clustering inflates D3's 2b false-fail rate above the iid 0.14.
- The meaning of `p_ge_full.c` (51 values) in live payloads.

## Recommended changes (never applied by me)
Rev 1 applies B1 and M1-M9 and answers S1-S6, then comes back for a second pre-freeze read. The freeze stays a hard stop until a read
returns READY. Rev 1 must be committed before LINE_CAL_LIVE's `run` if at all possible (M8).

## Decisions Devin really has to make (the rest can stay at the defaults)
- **D1 (was 12.3; it is the real one): where the claim comes from.**
  - (a) A pooled-over-stats live claim at 200 games, with per-stat checks as labels. My recommendation: honest about what 200 games can
    show.
  - (b) One logged 2025 touch (2a) as the full-season, per stat × side honesty check, with 2b as a transport check.
  - (c) Wait for about 700 live games, likely past this season's useful window.
  - The default "no 2025, all checks at 2b" cannot pass.
- **D2 (was 12.7): M as a per-tier map.** Either M becomes per stat (honours T339's "no per-tier maps") or Devin overrides the kill clause in
  DECISIONS. Safe default: per stat.
- **D3 (was 12.6): edge screens.** Keeping RAW, which the 11-30 skill map shows is overconfident, on the edge panels contradicts "one honest
  forecast". K there is circular. Options: RAW labelled (the draft's default); no model chance on edge panels at all; or K0 (anchor-free,
  not circular) only if G5 shows K0 is honest. Safe default: RAW labelled, with the S2 wording.
- **D4 (was 12.2): the anchor's book list.** Consensus over the frozen 2023-24 sportsbook list (my recommendation; exchanges out), or
  DraftKings only (the T493/T494 lineage, live coverage lower).
- **D5 (was 12.1): fold LADDER_CAL only with G2b.** Otherwise keep both rules.

## Drafted rows (not appended)
- PREDICTIONS_LEDGER (adversary prior, to score when stage 1 lands): "P(rev 0 as written would have returned a candidate if K is truly
  calibrated) 0.10; P(stage 1 K HONEST_DIST after B1 and M3 fixes) 0.30."
- DECISIONS: "2026-12-01 | DIST_RECAL rev 0 pre-freeze read NOT_READY (docs/reviews/dist_recal_prefreeze_2026-12-01.md): checks
  mis-sized (perfect arm fails C1/C2/G3 at 2b with probability 1.00); live anchor construction differs; shuffle inert; M per-tier vs T339
  kill clause; K0 = T497. Reverses if rev 1 carries B1, M1-M9 and a second read returns READY."
