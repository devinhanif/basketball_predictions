# App wave 1, fix round: adversary re-read (2026-12-02)

Verdict: WOUNDED

**May merge after Devin's look once R1 is fixed.** R1 is one sentence on one screen, plus a policy choice that is Devin's. The other three original blockers (B1 to B3) and the two majors are fixed, and each fix is guarded by a test that my own mutant failed.

**Scope.** Diff `0ac47b5f..17b031dc` on `agent/app-wave1`: 329bce4f blockers, a0afcb38 majors, 85b9edd9 minors, 17b031dc report. I checked it out at 17b031dc on `agent/adversary-app-wave1-reread`.

**Clock.** Start 15:17:20 CST; the end time is in the hand-back.

**Limits kept.** Read-only. Ports 8161 to 8163 and 5301 to 5303 only. Nothing scored. The export holds no 2025 rows; slates run 2026-11-25 to 2026-12-02.

## Summary (phone length)

1. B1, B2 and B3 are fixed:
   - the dots' words now come from the chance;
   - the what-if run says "model only";
   - the Analyst q-line is the stored quantiles.
   My mutant on each fix fails the new tests.
2. M2 is fixed: one picture per prop, from the stored table. The live API serves identical inputs to the row, the card and the one-line page (471 of 471 quantile grids match).
3. Tonight's slate is whole: 471 of 471 checked props have a complete table and draw. All 1,910 past-night props are locked by the API's test window, so "labelled text, no dots" is correct for them.
4. **R1 (new).** At a bound, the one-line page now says the exact chance is "a number we do not have". The same page's "In words" says "Our model gives 97%", and the player card at the same line prints 97% with a run.
5. The disagree line shows only at a gap of 3 or more; 15 of the 466 checked posted props have one. No test pins the threshold of 3.
6. Every gate passes: both fast checks, the structural visual check (372 captures, 0 gating), the drive test (RUN DRIVE OK), and the switch-off bundle (0 of 21 markers).

## Blocker

**R1. The bound reason is contradicted on the same screen and on the card.**

The fix adds `boundReason` (`leg.ts`, shown at `pages/Leg.tsx` in the `leg-bound` note):

> "the chance is only known to be above 95%, and a run or a dot picture would have to show an exact number we do not have"

Live, on the real export (Daniss Jenkins, assists, game 0022600327, line 1.5):

- **One-line page:** the tile reads "95%+" (or "<5%" for the under). In both looks, the API's "In words" panel on the same page says "Our model gives 97% to go over" (`breakdown.py:597`: `round(model.p_hit * 100)`).
- **Player card at the same line:** it prints "97%" and "3%", and offers the run, because `AltBlock` formats with `pct` (`PlayerCard.tsx`, `text={pct(chance)}`).

So the sentence "a number we do not have" is false on its own page. Across screens, the same prop and line reads 95%+ in one place and 97% in another.

- **Scope:** 18 of the 2,116 checked line-states tonight sit at a bound.
- **The underlying conflict:** `modelPct`'s reason for bounding is "the stored grid stops at 5% and 95%". That reason does not apply to a calibrated rung chance (`rung_cal` 0.9657 is a real checked number).

**Fix (safe default, wording only).** Reword `boundReason` to say what is true: "The headline shows this chance as a bound, so no run of made-up nights is drawn here." Then format the "In words" percent with the same bound rule (`breakdown.py:597`, or hide that percent at a bound in `InWords`).

**Policy, for Devin.** Either bound checked chances everywhere (card, lab, "In words"), or stop bounding checked chances in `modelPct` and keep the bound only for model-source numbers. Then the bound case and its reason would not arise for checked chances at all. I recommend the second, because the number is checked.

## Minors

- **The threshold of 3 is not pinned.** No test fails if `DISAGREE_MIN` changes from 3 to 2 (`Chance.tsx`): the mutant passes all 112 wave-1 tests. Add a test that a gap of 2 shows no disagree line and a gap of 3 shows exactly one.
- **A latent empty ending in Simple.** `runNights` still falls back to the 19-point grid, but `twentyDots` is now table-only. A Simple run that drew from the grid replaces its canvas with `TwentyDots`, which returns null (`RunNights.tsx:388-391`), so the rain vanishes and nothing is left but the tally. No count table appears either, since Simple never shows it now. This happens 0 times tonight: every unlocked prop has a table, the locked ones refuse the run, and 0 of 2,098 non-bound states ran from the grid. **Fix:** in Simple, keep the canvas when `twentyDots` is null, or refuse the run whenever the table cannot draw.
- **The cache never expires.** `storedCache.ts` keeps each served distribution for the life of the page. If the export refreshes mid-session, the popover keeps the old table until a reload. **Fix:** key the cache on the export's `made_at`, or clear it on a slate refresh.
- **A failed fetch is silent.** If the popover's fetch fails, it shows the stored bands with no dots and no word about the failure (`Chance.tsx`, `SourcedRange` sets `null`). **Fix:** one muted line, such as "The stored distribution could not be loaded; tap again."
- **A whole-page observer runs every frame.** `watchTypedDigits` (`motion.ts`) observes the whole body, including `characterData`, and re-queries the document on every mutation. That includes the tally write on every frame of a run. This costs performance only; scope it to added nodes.
- **The lab's run still shows beside a bound tile.** At a bound line, the one-line page still offers the Explore lab's own run, at the lab's own line (5.5 here) and labelled as independent. It is correct, but it is a second "Run 1,000 nights" on a page that just said there is no run.
- **Pre-existing, outside this diff (recorded only):**
  - The Distribution tile "stored samples reach 2 or more: X of 10,000" stays at a bound.
  - `pctBounded` prints "95%+" for any extrapolated chance of 90% or more (`format.ts:13`). That shows a 91% chance as "95%+".

## M2: which props have no picture, by date

Method: real export, every checked posted prop (`line_cal`/`rung_cal`), with `GET /api/distribution` called per prop in-process.

| Date | Checked props | With a complete table (draw) | Locked by the test window (no picture, labelled text) |
|---|---|---|---|
| 2026-11-25 | 415 | 0 | 415 |
| 2026-11-27 | 536 | 0 | 536 |
| 2026-11-28 | 200 | 0 | 200 |
| 2026-11-30 | 358 | 0 | 358 |
| 2026-12-01 | 401 | 0 | 401 |
| 2026-12-02 (tonight) | 471 | 471 | 0 |

- **Totals:** 2,381, of which 471 draw and 1,910 are locked. The builder counts 2,376 and 466; the 5-prop difference is my inclusion of `rung_cal` posted props.
- **Why the past nights have no picture:** every one is the API's lock on finished games, not a missing field. The game view still serves their grid, so before the fix they drew grid pictures. Dropping those pictures follows the lock, which is right.
- **Fetch on tap:**
  - On the first frame the popover shows "Loading the stored distribution." and hides the bands, so nothing wrong flashes.
  - The dots arrived after 34 ms locally.
  - A failed fetch is not cached, so a retry works (silent failure: see minors).
- **Identical across screens, against the live API, not the dump:**
  - the game view's `q` equals the distribution's `q_grid` on 471 of 471 props;
  - the slate's list-row quartiles (q10 to q90) equal `q_grid` at those taus on 30 of 30 key props;
  - all three screens call `propPicture` on the same served table.

## What I verified

| Check | Method | n | Result |
|---|---|---|---|
| B1: dots' words equal the chance sentence | Code: both now call `inTenNights(state.chance)` (`dotsWords`). Mutant reverting to `n / 20` | 3 tests failed | PASS |
| B2: model-only run never called checked | Mutants: `RUN_LABEL` restored (2 tests fail); `modelOnly` dropped from `labState` (1 fails) | 2 mutants | PASS |
| B3: Analyst q-line is the stored quantiles | Mutant `q25 + 1` (1 test fails) | 1 | PASS |
| M1 guards | Mutants: `pointOf` passes bounds (2 fail); `isBoundText` always false (1 fails) | 2 | PASS for the guard; R1 for the wording |
| M1 live, both ends, both looks | Scratch drive: one-line page at 1.5 over and under, then the card at the same line | 4 page states, 4 card states | FAIL (R1): the page shows no run and no dots, but "In words" says 97% (or 3%); the card shows 97% (or 3%) with a run |
| M2 guard | Mutant restoring the grid in `twentyDots` (1 fails) | 1 | PASS |
| M2 counts | `rr1.ts` on the dump | 466 checked posted props with a table | 466 draw; gaps 0:179, 1:212, 2:60, 3:13, 4:2; 15 have a gap of 3 or more |
| Run arithmetic after the fix | `rr1.ts` | 2,098 non-bound states | 0 count mismatches; 0 runs from the grid |
| Disagree threshold | Mutant 3 to 2 | 1 | survives (minor) |
| `app/scripts/check.sh --fast` | Direct | api 680 passed 2 skipped; web 1,166 passed 12 skipped | exit 0 |
| `app/scripts/check.sh --fast --betting` | Direct | same counts | exit 0 |
| `app/scripts/visual.sh --no-pixels` (8163/5303) | Direct | 372 captures | exit 0, 0 gating findings |
| Drive test on the real export (8161/5301) | `app/scripts/drive.sh app/web/scripts/run-drive.mjs` | 4 runs | RUN DRIVE OK, exit 0 |
| Switch-off bundle | `VITE_PH_BETTING=0 npx vite build --outDir <scratch>` then `check-bundle-markers.mjs` | 6 files | 0 of 21, exit 0 |

Mutants were reverted with `git checkout` after each one; `git diff --stat -- app/` was empty afterwards.

**New wording, checked against the rules:**
- The what-if label says "model only, and rougher"; nothing calls a model-only chance checked.
- "Drawn from the forecast, not games he played: his real record is counted separately" separates made-up nights from his record, and the run now sits below the game list.
- No sentence reads as advice.
- The only false sentence is R1's.

## Not reached

- 375 px in both looks and both themes for the run block and the player card (canvas sharpness, clipping). The structural pass is partial cover.
- The slip run's arithmetic on the real export.
- Motion-on frames of the sliding bars.
- A live check that the disagree line appears once per screen. This was checked by code only: the popover and the Distribution body each render it at most once.
- A live drive of the lab's model-only wording. This was checked by code and by the B2 mutants.

## Phone look for Devin (wave 1 as it stands)

1. One-line page, Daniss Jenkins assists, tap line 1.5. Read the "95%+" tile, the "no run" reason, and the "In words" panel's 97%. Then open his player card and step the line down to 1.5: it shows 97% with a run (R1). Then decide whether checked chances are ever printed as bounds.
2. Props list in Simple: tap any chance. Check that the dots arrive at once and that the words match the one-line page.
3. A prop with a disagree line, one of the 15 (gap of 3 or more), on the card popover and on the one-line page. Is the sentence clear?
4. Explore lab: move the minutes, run to the end in Simple. "Model-only" should appear in the sentence, under the dots and in the label.
5. A past night (any slate before tonight): the chances show labelled bands and no dots. Is "no picture for finished games" acceptable?

## Playbook check

This is a presentation layer, so there is no model class. Of the five questions, information and capacity and data appetite do not apply.

- **Test validity:** the new tests are real; 8 of my 9 mutants were killed. The tests do not reach the "In words" API sentence or the card-versus-page consistency.
- **Lineage:** the fix inherits the U-rules and the "absent or true" rule; R1 breaches "absent or true".
- **Scored against:** nothing.

**Proposed rows:** none for the ledger. For DECISIONS, once Devin decides: whether checked chances are ever shown as bounds (R1 policy), and whether to confirm the dot construction as shipped (table only, no picture for locked or table-less props).
