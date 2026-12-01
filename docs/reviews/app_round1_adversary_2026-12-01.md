# Adversary: app round from Devin's phone review (agent/app-play-nights 228c7f61 vs e08dfe4d), 2026-12-01

Diff-only review of commits 16c17792 (items 2 to 6) and 228c7f61 (slip Build rebuilt). Builder's report:
`docs/reviews/app_round_devin_2026-12-01.md`. Worked in `/Users/devin/Downloads/nba-wt-adv-app-round1` (branch
`agent/adversary-app-round1` from 228c7f61); `~/Downloads/nba-wt-play-nights` was not touched.

**Verdict: WOUNDED.** The slip maths is right (8 of 8 joints reproduced to 1e-5 by an independent copula), the one book line is
read by every screen on the real export (410 of 410 posted props), nothing with a checked chance was dropped (0 of 335), and the
Kalshi grid matches the export for all four stats (0 off-grid rungs of 1,624). Two blockers. B1: the "covered rungs only" rule holds
in the picker, the slip and "+ slip", but the Swipe, Explore and leg-page line steps offer rungs that `altLines.rungMap` refuses as
outside the map's fit range (66 rungs tonight, 65 of them "5+ points"), so two screens show a checked-looking chance the Props
screen says does not exist. B2 (pre-existing, outside the diff, found on the real export): the leg page's automated "In
plain words" paragraph prints the raw model-only chance ("Our model gives 49% to go over 2.5") beside a last-10 hit count for
every prop without a checked chance (445 tonight). Two majors: the combined-chance card still vanishes silently when pricing throws (the builder named
this defect; the code is unchanged), and the API pin test for the one book line asserts nothing about `book_main_line`.

Verdict: BLOCKED

(merge of app/ after the blocker fixes and Devin's phone look; see "May it merge" at the end.)

## Data and servers used

- Export: `data/export/latest` snapshotted to scratch at 14:53 CST (export_date 2026-12-01, data_version 472e660a9051, made
  20:37Z; export.duckdb sha256 4c0fb2a0...). This is a later export than the builder's (19:35Z), so counts differ slightly
  (410 posted props here, 407 in the builder's note).
- A local API on the real export **started** this time (port 8377, branch code; port 8378, base e08dfe4d code, same snapshot,
  both `read_only`, GET only). So items 2, 3 and 4 were measured through the API itself, old against new, not only recomputed.
- Season 2025, stated plainly: the export's `box_scores` carry seasons 2022 to 2026 (manifest `box_history_seasons`) for the
  app's history panels, so the two API processes I started loaded those rows into memory exactly as the app does. No attack
  query selected, counted or scored a 2025 row: every number here is from tonight's 2026-12-01 slate, its props, the combo file
  and Kalshi lines. If this counts as a touch, it is the app's own load path, not a model evaluation. DuckDB opened
  `read_only=True` only.

## Per-check table

| # | Check | Command (scratch: `.../scratchpad/attack/`) | n | Result | Pass |
|---|---|---|---|---|---|
| 1a | 5 same-game + 3 cross-game joints, engine vs independent copula | `eng/run.mjs` (app `engine.ts` under node) vs `indep_joint.py` (scipy MVN CDF + 4M-draw Monte Carlo, no app code) | 8 slips, 2 to 5 legs | max abs diff engine-scipy 1e-5 (S4, 4-leg QMC); MC within 3e-4 everywhere; cross-game = product of per-game joints exactly | PASS |
| 1b | Contradictory legs | `eng/run.mjs` tries + `slipStore.ts` read | 3 cases | store keeps one leg per player-stat (over+under and two lines cannot coexist); engine alone gives over+under = 0 ("empty"), two lines = the intersection, alt+posted same stat throws (store prevents it) | PASS |
| 1c | Card cannot vanish silently on a throw | `ComboBuild.tsx:139-147` read; fuzz `eng/fuzz.mjs` | 6,000 store-legal slips (2-8 legs, with/without script) | `catch { return null; }` then nothing rendered: unchanged from e08dfe4d:96. 0 throws in 6,000 fuzzed slips, so latent | FAIL (major) |
| 1d | Slip store persists nothing it should not | `slipStore.ts` read; diff grep for storage | n/a | in-memory module array; fields kind/game_id/player_id/stat/line/side/p_checked/is_book_line; no price, stake, localStorage or fetch | PASS |
| 1e | Tipped game leg | `ComboBuild.tsx:94` | n/a | `dropGames` removes legs of tipped games on Build mount without a word; the "not counted" status line never sees them | minor |
| 1f | Search | `eng/search.mjs` on tonight's 203 combo players | 40 queries | accents both ways (jovic/JOVIĆ/Nurkić), partial (nurk, antetok, pope), hyphen (caldwell pope), team codes for all 16 teams; injection string renders as text (JSX) and matches nobody; "POR" ranks Craig Porter Jr. and Bobby Portis above Portland players, "PHI" ranks Labaron Philon Jr. first | PASS (minor ranking) |
| 1g | "+ slip" price equals the row's checked chance | `plus_slip_gap.py` | 367 listed checked props | 367 of 367 agree to the whole percent; 0 not in the combo file | PASS |
| 2 | Only covered lines; recount; nothing checked dropped | `cmp_api.py` (base API 8378 vs branch API 8377, same export) | 812 props, 410 posted | old: 335 checked, 75 unchecked. new: 367 checked, 43 unlisted. 39 lines moved (all 39 now checked; 7 were already checked at the old line). Checked before and not after: **0** | PASS |
| 3a | One book line on every screen | `one_line.py` | 410 posted props, 24 key props, 60 swipe cards | game page = key_props = /api/card line = /api/breakdown line = posted_line = swipe line; ladder chance at the line = page chance: 0 mismatches | PASS |
| 3b | No chance changes where the line did not move | `cmp_api.py` | 371 unchanged-line props | model_p_over, model_p_source, market_p_over, prices, price_book, rung_cal, line_cal identical old vs new: 0 differ | PASS |
| 3c | The API pin test pins the change | `app/api/tests/test_export_store.py:236-252`; fixture schema query | 2 fixture exports | neither fixture export has a `book_main_line` column; `assert seen >= 0` is always true; the test passed before this change too | FAIL (major, test gap) |
| 4a | Kalshi grid per stat, starting rungs | `kalshi_cover.py`; SQL on `prop_lines` book kalshi | 1,624 Kalshi rungs tonight | pts 4.5,9.5..44.5; reb 1.5..17.5; ast 1.5..13.5; fg3m 0.5..6.5: all on `onKalshiGrid`, 0 off-grid. Covered by the picker: pts 122/393, reb 203/441, ast 123/342, fg3m 179/448 | PASS |
| 4b | No rung without a checked chance offered | `rungs.py`; `/api/breakdown/0022600319/1643509/pts` | 66 out-of-fit grid rungs | picker, Build chips and "+ slip" use `rungMap` (fit-range filtered). `slider.offeredLines` (Swipe, Explore) and `leg.offeredLegLines` (leg page) do not: they offer 4.5 "5+ points" (rung_cal 0.87) that `FIT_MIN_LINE.pts = 5.5` refuses | FAIL (blocker) |
| 4c | No steals chances | `kalshi_cover.py`; `MODEL_STATS` | n/a | no stl/blk Kalshi rows in prop_lines; no stl/blk in the picker grid | PASS |
| 5 | Dots: recency not colour alone; no hit count beside a chance | `DotPlot.tsx`, `SeasonDots.tsx`, `uipass.css:663-701` | n/a | recent = filled + stroke 2 + radius 5.4; old = outline, radius 4.2, opacity 0.85 to 0.4; legend in words; tap text is box facts only; season tab carries no chance; forecast tap is "One of 20 equally likely nights" | PASS |
| 6 | More/less shows each fact once | `script.ts:208-220`, `script.test.ts` | n/a | one row per line, by its over; HowToRead says so | PASS |
| R | check.sh --fast | `app/scripts/check.sh --fast` | api 624 passed 1 skipped; web 923 passed 7 skipped | exit 0 | PASS |
| R | visual, switch off | `VISUAL_API_PORT=8393 VISUAL_WEB_PORT=5393 app/scripts/visual.sh --no-pixels` | 360 captures | 0 gating findings, 405 s, exit 0 | PASS |
| R | visual, switch on | same with `--betting` | 444 captures | 0 gating findings, 498 s, exit 0 | PASS |
| R | builder's driver | `VISUAL_API_PORT=8393 VISUAL_WEB_PORT=5393 app/scripts/drive.sh app/web/scripts/slip-build-drive.mjs [--betting]` | 3 layouts x 2 switch states | ALL OK, problems [], exit 0 both | PASS (fixtures only; see m6) |
| R | real-export browser drive (adversary) | `advdrive/real-drive.mjs`, `advdrive/real2.mjs`: headless Chrome, vite on 5394 -> branch API 8377 on the real export | Build in 2 lens/theme/mode sets; leg pages; player card both themes | Build: chips and joint render, injection string inert (no element, no script run), 0 console problems. Leg page 0022600319/1643509/pts steps 10+ -> **5+** (B1 seen in the browser). Uncovered leg 0022600319/1643509/reb renders, no stepper, but its "In plain words" says **"Our model gives 49% to go over 2.5"** beside "6 of his last 10" (B2). Season dots: keyboard and pointer tap give box facts, 0 percent signs on the tab, step buttons 48x44, recent filled / old outlined in both themes | B1, B2 confirmed |

## Findings, severity-ranked

### Blocker

**B1. Swipe, Explore and the leg page offer out-of-fit rungs as checked lines** (`app/web/src/slider.ts:301-314`,
`app/web/src/leg.ts:114-121`). `offeredLines` keeps a rung when `read()` returns a number; `offeredLegLines` keeps a ladder row
whose `model_source` is not "model". Neither applies the fit-range rule that `altLines.rungMap` (`altLines.ts:96-102`) applies
(`FIT_MIN_LINE`, `FIT_R_RANGE`; the 2026-11-30 Marcus Smart precedent: refused "even when the export lists it"). On tonight's
export the export's `rung_cal` lists 66 Kalshi-grid rungs outside the fit range: 65 points rungs at 4.5 and one rebounds rung
(0022600319 / 1627826 reb 3.5). Example: `/api/breakdown/0022600319/1643509/pts` ladder carries 4.5 rung_cal 0.8718; the leg page
steps to "5+" and shows 87%, while the Props hint, the player-card picker, Build chips and "+ slip" for the same prop offer no 5+
line. Not new in the number (`read()` and the API's `shown_probs` showed it before when slid there), but this round turned it into
one of two or three offered steps and the report claims "rung_cal inside the fit range" for all screens.
Fix (one place is best): apply the fit range where rung_cal is read, in the API (`forecast.py:134-138`, `shown_probs`: skip
`rc["lines"]` entries below `FIT_MIN_LINE[stat]` or outside `FIT_R_RANGE` using `q[4]`, `q[14]`), and mirror it in
`slider.ts:read()` by calling `rungMap`-equivalent filtering; at minimum filter `offeredLines` and `offeredLegLines` through
`inFitRange`. Test: a fixture prop with rung_cal at 4.5 pts must give `offeredLines` and `offeredLegLines` without 4.5, and
`read(input, 4.5).p_over === null`.

**B2. A raw model-only chance is printed on the leg page's "In plain words" paragraph, beside a last-10 hit count**
(`app/api/src/parlayhitters_api/breakdown.py:350-353`, `dissect/template.py:71`). Not introduced by this diff (base e08dfe4d gives
the identical text on the same export) and not caught by the three earlier app reviews, but it breaks two standing display rules
on the real export: no raw model-only chance anywhere, and no season hit count beside a model chance. `_model` hides p_hit only
when `no_cal_here` is true, and `forecast.no_cal_here` is false for a prop with no calibrated number anywhere ("Props with no
calibrated number anywhere keep their model-only chances", `forecast.py:150-155`, older than the 11-30 rule). Tonight that is 445
props (43 posted lines without a checked chance and 402 reference lines). Example, `/api/breakdown/0022600319/1643509/reb`:
"Meleek Thomas went over 2.5 rebounds in 6 of his last 10 games ... Our model gives 49% to go over 2.5"; for a reference line
(0022600321 / 1631107 pts): "Our model gives 50% to go over 2.5 (a reference line of ours, not a sportsbook line)". Reachable from
the leg page's stat tabs and by direct link; this round removed these props from the lists, which hides the entry point but not
the page. Fix: `breakdown.py:351` `hide = lp.source == "model"` (a model-only chance is never shown, Devin 2026-11-30), so p_hit,
p_over, p_under are None and the template takes its "no calibrated number at this line" branch; add an API test that every
`/api/breakdown` dissection text and `model.say` contains no percent when `model_source == "model"`, run over the fixture and
`export_best_real`. `noRawChance.test.ts` cannot catch this: the sentence is written by the API.

### Major

**M1. The combined-chance card still vanishes silently when pricing throws** (`app/web/src/combo/ComboBuild.tsx:139-147`,
rendered at the `result !== null ? <Card ...> : null` branch). Identical to e08dfe4d `ComboBuild.tsx:92-99`. The builder's
report lists "the combined-chance card vanishing without a word when pricing threw" among the defects; it was not fixed. Latent
on tonight's data (0 throws in 6,000 store-legal fuzzed slips), so not a blocker. Fix: keep the error
(`catch (e) { return { error: String(e) } }`) and render a `role="status"` sentence in the card's place ("These legs could not be
priced together; remove the last leg"), plus a vitest that stubs `evaluateCombo` to throw and asserts the sentence.

**M2. The one-book-line pin is vacuous** (`app/api/tests/test_export_store.py:236-252`). Neither `app/fixtures/export_small` nor
`export_best_real` has a `book_main_line` column, so the loop never enters, and `assert seen >= 0` is always true; the key-props
assertion held before the change. A real pin: in the test, `edit_db(export_dir, "ALTER TABLE prop_grids ADD COLUMN IF NOT EXISTS
book_main_line DOUBLE", "UPDATE prop_grids SET book_main_line = <consensus + 1> WHERE <one prop>")` plus DraftKings over/under
rows in `prop_lines` at that line; then assert the game page, `key_props`, `/api/card`, `/api/breakdown` `line` and
`prices.posted_line` all equal it, `price_book == "draftkings"`, `seen >= 1`, and that every other prop's `model_p_over` equals
a run without the column. The real-export comparison in this review (3a, 3b) is the evidence that the change is right today; the
test is what keeps it right.

### Minor

- **m1. Stale market-lens note** (`app/api/src/parlayhitters_api/views.py:161`): "Lines are the one most books carried before
  tip" is shown on every game page in the market lens; since this round it is DraftKings' main (else FanDuel) on 367 of 410.
  Fix: "Lines are DraftKings' main line before tip (FanDuel when DraftKings has none; the line most books carried when neither
  does)".
- **m2. Unlabelled line slider** (`app/web/src/LineSteps.tsx:44-54`): the range input has `aria-valuetext` but no name; the leg
  page's modelled branch lost its `<label for>` (`pages/LegLine.tsx`, label now only in the unmodelled branch) and Explore never
  had one. Fix: a `label` prop on `LineSteps` rendered as `aria-label={`${label} line`}` on the input.
- **m3. "+ slip" ignores the side the player card shows** (`app/web/src/combo/slipLeg.ts:8`): on a card switched to "under" the
  button adds an over leg. The slip shows the side and can flip it, so not wrong silently, but surprising. Fix: pass the card's
  `side` for a book-line leg (alt legs stay over).
- **m4. Silent drop of tipped legs** (`ComboBuild.tsx:94`): count the dropped legs and show "N legs were removed: their game has
  tipped".
- **m5. Team-code ranking** (`combo/buildSearch.ts:26-29`): a whole-word match of a three-letter team code should outrank a name
  prefix ("POR", "PHI").
- **m6. Driver ignores console errors** (`app/web/scripts/slip-build-drive.mjs:43`): `b.problems` is printed, not counted; make
  any problem a failure. The "keyboard" step focuses and asserts nothing.
- **m8. Misleading empty search** (`ComboBuild.tsx`, the `Nobody matches` branch): "Nikola Jović" is in tonight's combo file but
  has no line with a checked chance, and the screen says "Check the spelling". Say "Nobody with a checked line matches ..." or
  list the name with "no checked line tonight".
- **m7. Wording** (`ComboBuild.tsx:227`): the under button's title says "A line below the book's line is checked for the over
  only"; two offered alt chips tonight are above the book line (0022600326 / 203994 and 1630611, pts 9.5 at book 8.5). Say
  "A line other than the book's line".

## Inference note (family, power)

No statistical claim is made by the diff; the numbers above are exact counts and deterministic recomputations, not estimates, so
no CI applies except the Monte Carlo column (4M draws, binomial se <= 2.2e-4, all MC-engine gaps inside 2 se). Family of checks
actually run: 21 rows above; 2 blockers (one outside the diff), 2 majors, 8 minors.

## Playbook check

- Model class: display layer over (a) the combo engine, a Gaussian copula over calibrated marginals (quantile/distribution
  layer), and (b) the ALT_RUNG_CAL map (a recalibration-at-the-line layer). No model was trained or changed.
- Information or capacity: neither; the round changes which lines are shown and which line is "the book's".
- Enough data for the class: n/a; the rung map's own fit range (134,462 DraftKings rungs, 2023-24) is exactly what B1 is about:
  a line outside where the map was fit is extrapolation, not a checked chance.
- Test validity: the API pin is invalid as a test (M2); the joints were checked against an independent implementation, not the
  engine's own golden file.
- Lineage and inherited guards: T491 (no raw number at alt lines) and the 11-30 fit-range guard; the fit-range guard was carried
  into the picker and Build but dropped from the slider and leg-page steps (B1).
- Scored against: nothing new is scored; the display lock (no season hit count beside a model chance) still holds.

## The single most likely failure mode if "checked chances only" is wrong

A user opens a leg page for a prop with no checked chance (a stat tab or an old link) and reads "Our model gives 49%" in the
plain-words paragraph as the app's chance (B2); next most likely, a user steps the Swipe or leg-page line to "5+ points" and reads
87% as a checked chance, when the map was never fit below 5.5 points (B1).

## Not verified

- Pixel comparisons (not run, as asked: `--no-pixels`).
- The deployed stage preview in `~/Downloads/nba-wt-play-nights` (not touched).
- Swipe and Explore steps in the browser (B1 there is from the code path `offeredLines` -> `read()` and the real `/api/card` rung_cal,
  which lists 4.5; the leg page was driven in the browser).
- A real tipped-game slip (no game had tipped during this review; behaviour read from code only).
- Behaviour on a phone (headless Chrome at 375 px only).

## Recommended changes (not applied)

B1, B2, M1, M2 as above before merge (B2 is an API change outside this round's diff; it belongs to whoever owns the leg page,
but the app stack should not merge with it); minors at the builder's discretion.

## Proposed rows (drafted, not appended)

- DECISIONS: none proposed.
- Ledger: none (no experiment).

## May it merge

Not yet. After B1 and B2 are fixed (each a few lines plus a test) and M1, M2 are done or explicitly deferred by Devin, the app
stack may merge (app/ only) once Devin has looked at it on his phone; the slip maths, the one book line and the covered-lines
counts survived every attack here and need no change. Re-review scope: the B1/B2 diffs and their tests, plus a rerun of
`check.sh --fast` and both `visual.sh --no-pixels` states.
