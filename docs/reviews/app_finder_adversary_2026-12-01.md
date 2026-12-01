# Adversary: parlay finder, team-win legs, "if X wins" and the fix round (agent/app-play-nights 228c7f61..be07915f), 2026-12-01

Diff-only review of 68f9e1cf (finder, team-win legs, the "if X wins" condition) and be07915f (fixes for B1, B2, M1, M2, m1, m5, m7,
m8 of `app_round1_adversary_2026-12-01.md`). 36de4c49 (WIP team_data) is out of scope and was not read. Builder's report:
`docs/reviews/app_parlay_finder_2026-12-01.md`. Worked in `/Users/devin/Downloads/nba-wt-adv-app-finder` (branch
`agent/adversary-app-finder` at be07915f); `~/Downloads/nba-wt-play-nights` and the main checkout were not touched.

**Verdict: WOUNDED.** The maths is right and the search does what it says: 112 win-conditional cases and 739 finder parlays
reproduced by an independent scipy MVN copula to at most 1.6e-4 (QMC noise), P(win) equal to the game page's number exactly in
16 of 16 team legs, the sign right in 48 of 48 single-leg cases, 0 constraint violations over 195 finder runs, deterministic
(also with the candidate order reversed), and the beam found the brute-force best in 5 of 5 small pools. B1 is fixed on the
real export (66 out-of-fit Kalshi-grid rungs served at base, 0 now, 0 in-fit rungs dropped of 1,306) and B2 is fixed for
model-only props (440 pages with a percent at base, 0 now). Two blockers remain, both about what a number on screen is: the
team-win chance the finder and the slip call "checked" is the raw injury-Elo model, up to 15 points above the 43-book market
tonight, and it is multiplied into the slip's combined chance; and 35 leg pages still print "went over 10.5 in 9 of his last
10, but our model gives 51%" in the heads-up line, the very pairing the B2 fix says no longer exists.

Verdict: BLOCKED

**May it merge:** not yet. After B-A (Devin's choice of fix, below) and B-B (a few lines plus an API-boundary test), the finder
and the fix round may merge with app/ once Devin has looked on his phone; majors M-A to M-C should be fixed in the same pass or
deferred by Devin in writing.

## Data, servers and season 2025

- Export snapshot copied to scratch at 16:54 CST: export_date 2026-12-01, data_version 472e660a9051, export.duckdb sha256
  3b7156906b40... (a later file than last review's 4c0fb2a0, same data_version). 8 games, 812 game-page props.
- Servers started and stopped by me: branch API (be07915f) on 8377 and base API (228c7f61, `git archive` into scratch, same
  venv) on 8378, both on the same snapshot, GET only; vite on 5394 (switch off) proxied to 8377 for the browser drive.
- DuckDB opened `read_only=True` only (win_probs and game_lines for tonight's 8 game ids).
- Season 2025, stated plainly: the export's `box_scores` carry seasons 2022 to 2026 (manifest `box_history_seasons`), and both
  API processes loaded them into memory as the app does; the crawled `/api/breakdown` answers contain the app's own
  "since last season" split tallies, which span 2025. No attack query selected, counted or scored a 2025 row: every number
  here is from tonight's slate, its props, the combo file, tonight's win_probs and game_lines rows, or the app's text fields.

## Per-check table

Scratch root: `/private/tmp/claude-501/-Users-devin-Downloads-nba-prediction/c4bb930f-664e-4f29-8180-df82d6549509/scratchpad/adv_finder/`.

| # | Check | Command | n | Result | Pass |
|---|---|---|---|---|---|
| 1a | Win-conditional maths vs an independent copula | `attack/finder_attack.test.ts` (app engine under the app's vitest) then `attack/indep_copula.py` (scipy `multivariate_normal.cdf` with `lower_limit`, plus 400k-draw Monte Carlo; shares no app code) | 112 cases: 64 one-leg, 32 two-leg, 16 three-leg; 56 away-win; 48 with an under; 32 with an alt rung; all 8 games | max abs diff: P(win) 0, P(legs and win) 2.9e-5, P(legs given win) 5.2e-5, P(legs) 2.8e-6, per-leg given-win 1.8e-12; MC within 0.004 of scipy (MC se at P(win) 0.18 is about 0.004) | PASS |
| 1b | Every finder parlay's shown numbers | same, over every parlay returned | 739 parlays (655 with a belief) | Overall max diff 4.4e-5, If-right 1.6e-4, unrelated 0, per-leg if-right 1.7e-12; 0 non-PD matrices | PASS |
| 1c | Two beliefs in two games, a third untouched | `evaluateGiven` vs scipy | 5 legs, 3 games | joint diff 8.7e-14, given diff 1.0e-5; the untouched game's leg is unchanged (0.5038 both) | PASS |
| 1d | Sign for away players | single over legs, own team wins vs other team wins | 48 | lift up when own team wins, down otherwise: 48 right, 0 wrong | PASS |
| 1e | P(win) = the game page's number | `winLegsOf` vs `/api/games` `win_probability.model_home`; engine `[win]` alone | 16 legs | identical (0.7164997170036487 and 0.2835002829963513 for CLE/IND, etc.) | PASS (but see B-A) |
| 1f | Edge cases | `finder_attack.test.ts` "edge cases" | 7 | home + away win in one slip: 0; win + margin leg: throws "cannot be combined"; no win chance or no game page: 0 team legs; belief in another game leaves a leg at 0.4993/0.4993; two beliefs in one game passed to `runFinder`: keeps the last silently (UI prevents it); belief on a tipped game: "None of the covered lines in your belief's game fits this range" (wrong reason, unreachable from the UI) | PASS (minors m-E) |
| 2a | Constraints on every returned parlay | `finder_attack.test.ts` grid: 21 belief sets (none, 8 home, 8 away, 3 two/three-game) x 3 presets x n in {2, 4, 6}, plus 15 steered runs | 195 runs, 739 parlays | 0 violations of: n legs, one leg per player-stat, at most 2 per player, at least 2 players, band, must-include, leave-out, only-games, alt off, belief-game leg, hurt > 1 pt, alt in fit range, alt over only, pairwise shared <= floor(n/2) | PASS |
| 2b | Deterministic | same input twice; candidate order reversed | 2 | byte-identical JSON both times | PASS |
| 2c | Beam vs brute force | exhaustive search over the same capped pool (24 legs, two games) | 5 pools, 1,792 to 10,605 legal parlays each | the finder's first parlay is the brute-force best in 5 of 5 (screen-precision scores equal; full precision within 1e-5) | PASS |
| 2d | Labels beside numbers | browser drive `attack/finder_drive.mjs` (375 px learn/dark/simple, 1280 px market/light/analyst) on the real export | 2 layouts, 5 parlays each | "If you are right about Houston Rockets: 52%" and "Overall: 52%" on every card; per-leg "84% then 85% if you are right"; 0 console problems; no horizontal scroll | PASS |
| 2e | "Best of many" caveat used in the right sense | `finder.ts:38` vs T495; leg distribution over the 195 runs | 2,342 legs | direction right (shown chances run high), but the finder piles legs at the top of each band (Safer median leg 0.92, Balanced 0.84; 806 of 818 Safer legs are alt rungs), exactly where T495 found checked legs overconfident (q >= 0.65: -4.7 pts per leg, DK 2024, n 853); "3 to 5 points" was measured on 2-3 leg panel picks, CI spanning 0 | FAIL (major M-B) |
| 3a | B1: out-of-fit rungs served, base vs branch | `b1b2.py` over `/api/games` rung_cal (8378 vs 8377) | 812 props; 1,651 rungs | base: 345 out of fit (342 below the floor, 3 outside the r range), 66 of them on the Kalshi grid (65 at 4.5 pts, 1 reb 3.5 for 1627826: same 66 as last time). branch: **0**. In-fit rungs dropped or changed: **0 of 1,306** | PASS |
| 3b | B1 on `/api/card` and the `/api/breakdown` ladder | `b1b2.py` | 812 cards, 812 ladders | out-of-fit rungs on cards 0; ladder rows sourced from an out-of-fit rung: base 313, branch 0 | PASS |
| 3c | B1 in Swipe/Explore and leg-page steps | `attack/posted_floor.test.ts`: base `offeredLines`/`offeredLegLines` on base answers vs branch on branch answers | 812 | 66 offered lines gone (the 66 above), 0 gained; but one is a book line checked by line_cal, not a rung: Kris Dunn pts 4.5 (0022600324/1627739), 49.9% on the game page, now offered nowhere in Explore, card detail or the leg-page steps | PASS with minor m-A |
| 3d | B1 pinned? | mutant `mutb1/`: `forecast.py:165` and `views.py:72` filters removed, full fast API suite | 626 tests | **626 passed**: the API fix has no test; the builder's named pin was loosened (`test_export_store.py:320` skips any line whose p_over is None) | FAIL (major M-A) |
| 3e | API and web fit constants in step | read `forecast.py:115-127`, `altLines.ts:34-40` | 2 x 4 stats | identical numbers today; nothing keeps them in step (web test asserts its own literal, API has none) | minor (in M-A) |
| 4a | B2: percent on a model-source page | `b1b2.py`, `attack/text_scan.py` over every string of every `/api/breakdown`, `/api/card`, game page, slate, swipe | 440 model-source pages | base: dissection 440, model.say 440, model.reason 440, heads_up 56 with a percent. branch: **0** (the only remaining percent is the steadiness caveat's "less than 20% of his average") | PASS |
| 4b | B2: a hit count beside a checked chance | same | 372 checked pages | dissection and model.say: 0. **heads_up: 35** ("Kelly Oubre Jr. went over 10.5 in 9 of his last 10, but our model gives 51%"), rendered by `pages/LegContext.tsx:14-18` on the leg page | FAIL (blocker B-B) |
| 4c | B2 pinned? | mutant `mutm2/`: `breakdown.py` hide rule reverted to `no_cal_here` | 64 tests | 9 fail (incl. the builder's named test) | PASS |
| 5a | M1 reachable and pinned | `ComboBuild.tsx:386` read; mutant removing the render, full web suite | 941 tests | the helper is tested; with the sentence's render deleted **941 passed**. No store-legal slip I built throws, so the sentence is latent | fixed but unpinned (minor m-B) |
| 5b | M2 pin is real | mutant `mutm2/`: `export_store.py:556` back to `main_line(quotes)` | 2 tests | the planted test fails (`assert 26.5 == 27.5`) | PASS |
| 6a | Switch-off bundle | `env -u VITE_PH_BETTING npm run build`; grep `dist/assets/*.js` | 7 marker strings | "priced leg by leg", "Kalshi ask", "Estimated combined price", "Looking up Kalshi asks", "FinderPrices", "/api/betting/board": 0 files each. ON build: all present. flag-parity passed in check.sh | PASS |
| 6b | FinderPrices GET only, nothing stored | `betting/FinderPrices.tsx` read | 1 file | `getJson` only, no storage, no stake or order; reached only via `BetSlots.FinderPricesSlot` | PASS; odds text wrong (major M-C) |
| 6c | Price words on the switch-off finder | browser drive text | 2 layouts | the preset is called "Bigger payout" (switch off, every visitor) | FAIL (minor m-C) |
| 7 | What the team-win chance is | `win_probs` and `game_lines` (h2h, `period='game'`, latest pre-tip, usable) for tonight's ids | 8 games, 43 books each | the number is `rung0_injury_elo` v2, raw (no calibrator kept, T178), not market-shrunk; the game page says "no market price in this export". Model minus de-vigged market median: CLE +12.9, PHI +5.7, MIA +1.1, CHI +1.4, HOU +15.3, PHX -0.3, POR +1.6, GSW +5.3 pts. The market beats this model (T235 +0.021, T236 +0.011 log loss) | FAIL (blocker B-A) |
| R1 | `app/scripts/check.sh --fast` | run directly | api 626 passed 1 skipped; web 941 passed 7 skipped | ruff, format, mypy, eslint, tsc, build, flag parity all pass; exit **0** | PASS |
| R2 | `visual.sh --no-pixels`, switch off | `VISUAL_API_PORT=8393 VISUAL_WEB_PORT=5393 app/scripts/visual.sh --no-pixels` | 360 captures | 0 with a gating finding, 406 s; exit **0** | PASS |
| R3 | `visual.sh --no-pixels --betting` | `VISUAL_API_PORT=8394 VISUAL_WEB_PORT=5395 app/scripts/visual.sh --no-pixels --betting` | 444 captures | 0 with a gating finding, 532 s; exit **0** | PASS |

The visual matrix does not visit `#/slip` (no Build or Finder screen); the finder's only browser evidence is my real-export
drive (2d).

## Findings, severity-ranked

### Blocker

**B-A. The team-win chance is the raw game model, presented as checked, and it enters the slip's combined chance**
(`app/web/src/combo/useCandidates.ts:14`, shown at `ComboFinder.tsx:120` and `ComboBuild.tsx:315`; multiplied in by
`engine.ts` mergeLegs' team_win branch). `p_home` is `win_probability.model_home`, which on this export is `rung0_injury_elo` v2:
no calibrator was kept (T178), it is not shrunk to the market (the game page itself says "no market price in this export",
although `game_lines` carries 43 books' moneylines), and the market beats it (T235, T236). The builder's report and the
`TeamWinLeg` comment call it "the CHECKED win chance"; the finder's first line says it uses "lines with a checked chance". Tonight
it sits 15.3 points above the de-vigged 43-book median for HOU (82.0% vs 66.7%) and 12.9 above for CLE (71.6% vs 58.8%).
Concrete failing example (browser, real export): Finder parlay 1 for "HOU wins" put on the slip plus "Houston Rockets to win 82%"
gives "The combined chance 43%"; with the market's 66.7% the same copula gives 34.8%, an 8-point overstatement on a screen that
promises checked chances only. The "if X wins" what-if is barely sensitive to this number (it only sets the threshold); the
team-win leg and the belief chips are not.
Fix (Devin's decision, options): (1) take the team-win chance from the de-vigged moneyline in `game_lines` (latest pre-tip,
usable, n books shown) and label it "the market's chance"; (2) keep team wins only as the what-if condition (no leg, no chip
percent); (3) keep the model number but label it "our game model's chance; the market has beaten it" and keep it out of any
combined chance. Safe default if Devin is not reachable: (2). Pin: an API or web test that a team-win leg's chance equals the
stated source (market de-vig to 1e-9, or none), and a `noRawChance`-style test that no team-win percent renders when the
source is the model.

**B-B. The B2 fix left the same pairing in the heads-up line: a hit count beside our chance on 35 leg pages**
(`app/api/src/parlayhitters_api/breakdown.py:550-568`, called at `:670`; rendered by `app/web/src/pages/LegContext.tsx:14-18`).
The fix removed `_disagree` from the dissection because "it sets a hit rate beside a checked chance", and the report says "a
checked chance never sits beside a hit count", but `_heads_up` writes exactly that sentence whenever `model.p_hit` is printable.
Example, `/api/breakdown/0022600319/1626162/pts`: dissection "Kelly Oubre Jr. averaged 15.6 points over his last 10 games. Our
model gives 51% to go over 10.5 ..." and, on the same page, heads_up "Heads up: Kelly Oubre Jr. went over 10.5 in 9 of his last
10, but our model gives 51%." 35 of 372 checked pages tonight (91 at base, 56 of them model-only and now gone). The builder's
tests were edited to pin only the model-only case (`test_breakdown.py:378-396`). If Devin reads the display lock as covering
model-only chances alone this is a major; read literally ("no last-N hit count beside a model chance") it is a blocker, and it
contradicts the fix's own claim either way.
Fix: return None from `_heads_up` whenever `model.p_hit is not None` (or delete the field), and add an API-boundary test over the
fixture and `export_best_real`: for every `/api/breakdown`, no string field carries both a percent and an "N of his last M"
count. That one test would have caught this and B2.

### Major

**M-A. The B1 fix at the source has no test; the named pin was loosened** (`forecast.py:165`, `views.py:72-77`;
`app/api/tests/test_export_store.py:316-334`). Removing both API filters leaves all 626 fast API tests passing. The schema-1 test
now `continue`s past any line whose `p_over` is None and accepts `model_over is None` on the ladder, so it would pass if every
line were refused. The web pins (`fitRange.test.ts`) cover the floor only, not `FIT_R_RANGE` (tonight's one r-range rung,
1627826 reb 3.5 at r = -2.06, is removed only by the API), and nothing keeps `forecast.FIT_*` equal to `altLines.FIT_*`.
Fix: an API test that plants a rung_cal with 4.5 pts and one rung outside the r range and asserts `/api/games`, `/api/card` and
the `/api/breakdown` ladder serve neither as a chance while every in-range rung is unchanged; restore the schema-1 assertions
for the in-range lines (assert which lines are refused, not skip them); a test that parses `altLines.ts` and compares its
constants to `forecast.FIT_MIN_LINE` / `FIT_R_RANGE`.

**M-B. The "best of many" sentence borrows a number that does not describe the finder's picks** (`app/web/src/combo/finder.ts:38`;
bands at `:25`). The score pushes legs to the top of each band: over 195 runs the median leg is 0.92 on Safer and 0.84 on
Balanced, and 806 of 818 Safer legs are alt rungs. T495 found the checked legs overconfident exactly there (q >= 0.65: -0.047
[-0.082, -0.014] per leg, DK 2024, n 853; Pinnacle -0.089), and its "3 to 5 points" was the panel's 2-3 leg top picks with a
CI spanning 0. Illustration only (not a measurement): if each such leg is 4.7 points high, tonight's 6-leg Safer parlays
(median shown 60%) would land about 13 to 17 points lower, not 3 to 5. Real example: Safer, 6 legs, no belief: Mitchell 1+
threes 91%, Mitchell 15+ points 92%, Dosunmu 1+ threes 91%, Dosunmu 10+ points 90%, Green 2+ assists 92%, Green 2+ rebounds 92%,
"Overall 61%". Fix: say what is known ("our test of 2 and 3 leg top picks found them 3 to 5 points high; longer parlays of
high-chance legs were not tested and are likely further off"), or cap the top of the bands at the range the rung map and T495
cover; a measured number needs a pre-registered test of the finder's own picks (one rule, not a variant chase).

**M-C. Wrong odds text with the switch on** (`app/web/src/betting/FinderPrices.tsx:70`). "about {1 / all} to 1" prints the
payout multiple as odds: at a combined 25 cents per $1 it says "about 4.0 to 1", while the odds are 3 to 1. Kalshi fees are
not in the estimate either. Fix: `((1 - all) / all).toFixed(1)` "to 1", and "before Kalshi's fees" in `FINDER_PRICE_NOTE`;
a unit test at 0.25 -> "3.0 to 1".

### Minor

- **m-A. The floor filter drops a checked book line** (`slider.ts:310`, `leg.ts:119`). Kris Dunn pts 4.5 (0022600324/1627739)
  is checked by line_cal (49.9% on the game page) and has no rungs; Explore and card detail now find no line and show no chance,
  and the leg page's steps omit it. The fit range belongs to the rung map, not to line_cal. Fix: exempt the posted line
  (`!near(l, posted) && l < FIT_MIN_LINE[stat]`, same in `offeredLegLines`); test with a posted 4.5 pts line_cal card.
- **m-B. M1's sentence is unpinned** (`ComboBuild.tsx:386-390`): deleting the render leaves 941 web tests passing. Fix: a render
  test (preact-render-to-string or the driver) with `evaluate` stubbed to throw, asserting `COMBINE_FAILED_SENTENCE` in the output.
- **m-C. "Bigger payout"** (`finder.ts:23`) is a money word on the switch-off build's finder. Fix: "Longer shot"; add "payout"
  to the no-price-words test for the combo screens.
- **m-D. "Put on the slip" merges** (`ComboFinder.tsx:88-93`): it adds to whatever is on the slip (swapping same player-stat
  legs), so a second parlay produces a hybrid that is neither; the belief is not carried; the capacity check ignores team-win
  legs. Fix: ask "Replace the slip?" or clear first; count `getWins()` in the capacity check.
- **m-E. Unreachable-but-wrong paths in `runFinder`** (`finder.ts:133`): two beliefs for one game keep the last silently; a
  belief whose game is not in `games` gives the "fits this range" reason. Fix: throw on two beliefs per game; a specific reason
  for a belief game that is closed.
- **m-F. "Depends most on your belief" lists any non-zero lift** (`ComboFinder.tsx:209`), so the "No leg moves more than half a
  point" branch (`:251`) is unreachable and a +0.0 lift can be listed. Fix: filter `Math.abs(l.lift) >= 0.005`.
- **m-G. Alt-line description** (`ComboFinder.tsx:150`) says "Lines below the book's line"; rungs above it are offered too
  (m7's sibling). Fix: "Other lines in the usual steps, where the check covers them."
- **m-H. Fixed but unpinned**: m1 (no test asserts the new market-lens note), m5 (works on tonight's names: "POR" ranks four
  Portland players first, "PHI" four 76ers; no test), m8 (`noCheckedLine` not exported or tested). Fix: one assertion each.
- Outside the diff, noted only: the switch-off bundle carries "Cents per $1 of payout" from `Explore.tsx`; the game page says
  "no market price in this export" although `game_lines` has the moneylines (export merged 7d762d93, API not yet reading it).

## Fix verification (round-1 items)

| id | status | evidence |
|---|---|---|
| B1 | fixed, API side unpinned | real export: 66 -> 0 out-of-fit grid rungs served (345 -> 0 all rungs), 0 of 1,306 in-fit dropped, ladder 313 -> 0; mutant without the API filters passes 626/626 (M-A); one checked book line lost (m-A) |
| B2 | partly fixed | model-only: 440 -> 0 pages with a percent, pinned (mutant fails 9 tests); checked: heads_up still pairs a hit count with our chance on 35 pages (B-B) |
| M1 | fixed but unpinned | `combineSlip` returns `failed`; the rendered sentence has no test (mutant passes 941) |
| M2 | fixed and pinned | mutant reverting `export_store.py:556` fails the planted test (26.5 vs 27.5); the test does not cover `/api/card` or `price_book` |
| m1 | fixed but unpinned | `views.py:172` text; no test asserts it |
| m5 | fixed but unpinned | real names: team code outranks name prefix ("POR", "PHI"); no test |
| m7 | fixed | `ComboBuild.tsx` under tooltip text; text only |
| m8 | fixed but unpinned | `noCheckedLine` in `ComboBuild.tsx`; not exported or tested |

## Inference note (family, power)

No statistical claim is made by the diff; every number above is an exact count or a deterministic recomputation. The only
estimates are the Monte Carlo column (400k draws per case, se of P(legs given win) up to about 0.004 when P(win) is 0.18; all
MC gaps inside that) and the M-B illustration, which applies T495's per-leg estimate (CI [-0.082, -0.014]) to tonight's legs
and is labelled as an illustration, not a measurement. Family of checks run: 28 rows above; 2 blockers, 3 majors, 8 minors.

## Playbook check

- Model class: display and search layer over (a) the combo engine, a Gaussian copula over checked marginals, (b) the
  ALT_RUNG_CAL and LINE_CALIBRATION maps, and (c) for the new team-win leg, the ratings model `rung0_injury_elo` v2.
- Information or capacity: neither; the finder adds search, not information. The belief adds almost nothing to a parlay's
  chance (own_margin about 0.07: tonight's top "HOU wins" parlay moves from 51.6% to 51.9%), which the screen states.
- Enough data for this class: the ratings model is low-appetite and fine on data; the issue is what it is scored against (B-A).
  The rung map's fit range (B1) is the data limit for alt lines.
- Test validity: the builder's B1 API pin is not valid as a test (M-A); the maths was checked here against an independent
  implementation, not the engine's own numbers; the beam against brute force on the same pool.
- Lineage and inherited guards: T491/11-30 fit-range guard (now at the API, unpinned); the display lock (B-B); T495's
  selection warning carried as a sentence but not sized for the finder's own selection (M-B); "markets are a prior, not a
  target" and T235/T236 (market better on winners) not carried into the team-win leg (B-A).
- Scored against: nothing new is scored; the finder's picks have no forward test.

## The single most likely failure mode if "checked chances only" is wrong here

A user taps "HOU 82%" in the finder or adds "Houston Rockets to win 82%" to the slip and reads 82% and the resulting combined
chance as checked numbers, when the market says 67% and our own ledger says the market is the better forecaster (B-A).

## Not verified

- Pixel comparisons (not run, `--no-pixels` as asked); the visual matrix has no slip/finder screen.
- The ON build in a browser (bundle grep and code read only); a real Kalshi board for a finder leg.
- The rung map's own calibration above 0.85 (M-B uses T495's line-calibrated legs as the closest evidence).
- A tipped-game slip in the browser (no game had tipped during the review; read from code and a direct `runFinder` call).
- Whether the ladder table's last-10 columns beside its chance column fall under the display lock (pre-existing design, not
  in this diff; Devin's reading).
- Phone hardware (headless Chrome at 375 px only).

## Recommended changes (not applied)

B-A and B-B before merge; M-A to M-C in the same pass or deferred by Devin; minors at the builder's discretion.

## Proposed rows (drafted, not appended)

- DECISIONS (for Devin to choose, then the main session to append): "| 2026-12-01 | APP: the team-win chance on the slip and
  in the finder comes from <the de-vigged moneyline / the what-if only / the game model, labelled as such>. | The game model is
  not calibrated against the market and the market beats it (T235, T236); tonight it ran up to 15 points above the market. |
  A calibrated, market-shrunk game-winner number that passes its own test. |"
- Ledger: none (no experiment).
