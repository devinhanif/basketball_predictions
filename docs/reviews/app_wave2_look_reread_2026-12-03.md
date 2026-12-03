# App wave 2 fix round: adversary re-read (2026-12-03)

Verdict: APPROVED

Grade: **SURVIVES**. Both blockers from my review (d5c5f3e3) are fixed and guarded by tests that fail when the fix is reverted. Devin's new policy ("Exact number") holds on screen, in both looks, on the real export. Wave 1 plus the look **may merge after Devin's look**. Six of my mutants survive; each is a gap in the tests, not a defect on screen. They are minors and need not block the merge.

**Scope.** Diff `cd4fd4e0..76ef0370` on `agent/app-wave2-look`:
- 9722710c: group 1 (B1 and my minors);
- 76ef0370: group 2 (B2 under the new policy).

I checked it out at 76ef0370 on `agent/adversary-app-wave2-reread`.

**Clock.** Start Thu Dec 3 15:21:35 CST 2026; the end time is in the hand-back.

**Data.** Real export `data/export/latest`, dated 2026-12-03, before tip. Tonight's props are open, so this time I could check the player card's rings and runs on real props, which I could not do last night. I used the API's own dump of the export (6,264 prop rows). It holds 19,006 checked over/under states:
- 132 sit at or beyond 95% or 5%;
- none would print as 0% or 100%.

**Limits.** Same as before. Ports 8161 to 8163 and 5301 to 5303 only. Nothing was scored, and no season-2025 forecast was made. Every mutant was reverted, and `git status` showed `app/` clean.

## Summary (phone length)

1. **B1 is fixed.** "Forecast made Dec 3, 9:00 AM ET, before tip" sits beside the chance on the one-line page and on every card prop, in both looks and both themes. Removing it fails tests: 3 of 3 mutants killed.
2. **The exact-number policy holds.** Donovan Mitchell, assists, line 1.5 reads 96% everywhere on the page: tile, ring (arc 0.9595), lab, bar and aria text. Its run ends at 960 = round(1,000 × 0.9595), in both looks.
3. **The model-only bound holds.** With the minutes changed, the lab says "95%+" and "<5%", draws no bar, offers no run, and gives the new reason.
4. **The four printers I found unrouted are now routed.** The card's ring, button, aria text and game-shape aria agree on all 4 props, in 4 look-and-theme combinations.
5. **Six mutants survive the full suite.** None of the lab's model-only wiring is tested at the screen level: the big number, the bar flag, the dots, the strip and the run sentence. The mover sentence is not pinned either. These are minors.
6. **Gates all pass:** both fast checks (api 684; web 1,196), the visual check (372 captures, 0 gating), the drive test (RUN DRIVE OK) and 0 of 21 markers.

## Blockers

None.

## Minors

1. **The lab's model-only state is untested on screen.** Five mutants survive the full web suite (103 files):
   - N7: the lab's big number printed exact while model-only (`Explore.tsx:339`, `chanceText(pOver, 0, !unchanged)` changed to `chanceText(pOver)`);
   - N8: `ProbBar` not told it is model-only (`modelOnly={!unchanged}` dropped);
   - N11: the lab's 20 dots drawn at a model-only bound (`!labBound` dropped);
   - N12: the lab's strip coloured at a model-only bound;
   - N15: the run sentence printed exact for a model-only state (`RunNights.tsx:65`).

   The helpers are tested (N5 and N6 are killed), but the wiring is not. The screen is right today: my browser run shows "95%+", no bar and no run. **Fix:** render `Lab` with minutes moved so that P(over) is at least 0.95 (a synthetic table). Assert the bound in the text, no `.probbar`, no 20 dots, no coloured split, and `BOUND_REASON`; at the stored minutes, assert the exact number.
2. **The mover sentence is not pinned to the exact number.** N9 (`home.ts:48`, `chanceText(m.now)` changed to `chanceText(m.now, 0, true)`) survives. **Fix:** a `moverText` test with `now = 0.97` that expects "97%".
3. **One aria contradiction on the card's script bars (pre-existing).** The aria text reads "If the game goes close game: 45%, more likely than tonight's 45%". The word comes from the unrounded change (`ScriptBars.tsx`, `dir`), while both numbers are rounded. Seen on Donovan Mitchell's assists in Analyst. **Fix:** take `dir` from the rounded difference, as the chip next to it already does (`Math.round(c.change * 100)`).
4. **Dead branch.** `Leg.tsx`'s bound branch (`pointChance === null && tileChance !== null`) can no longer happen, because `pointOf` now returns its input. Delete it with `pointOf`.

**My earlier minors, as of 76ef0370:**

| # | Minor | Status | Evidence |
|---|---|---|---|
| 1 | R1 mutants M1, M3 and M11 survived | fixed | `wave2Fix.test.ts` and `r1Bound.test.ts` now render `PropBlock` and the line slider, and read attributes. The restated N4 is killed. |
| 2 | failed-fetch fix unguarded | fixed | `failedFetch.test.ts`; N13 killed |
| 4 | Learn folded "not a forecast" | fixed | `Shapes.tsx` keeps `shapes-lead` in the open in Simple; N14 killed |
| 5 | font swap reflow | fixed in code, not measured by me | Preload of Outfit 600 and Jakarta 400; the built `dist/index.html` rewrites both to the same hashed files the CSS uses (`B7SfZ07L`, `Dhut76fR`). Arial fallbacks have `size-adjust` and ascent/descent overrides. I did not measure layout shift. |
| 6 | canvas labels at 11 px | fixed | `RunNights.tsx:123` and `RunSlip.tsx:104` are now 12 px |
| 7 | `mono` class; card description not folded | fixed | No `class="mono"` remains (it is now `idtext`). The card's description folds behind "About this screen" in Simple. |

## Counts and checks

| Check | Command | Result |
|---|---|---|
| Fast checks, switch off | `app/scripts/check.sh --fast` | exit 0. ruff, format and mypy clean; api 684 passed, 2 skipped; web 103 files, 1,196 passed, 12 skipped; flag parity passed |
| Fast checks, switch on | `app/scripts/check.sh --fast --betting` | exit 0, same counts |
| Switch-off markers | flag parity | 0 of 21 in the off build |
| Structural visual | `VISUAL_API_PORT=8163 VISUAL_WEB_PORT=5303 app/scripts/visual.sh --no-pixels` | exit 0. 372 captures in 454 s, 0 gating findings (no mutant overlapped this run) |
| Drive test, real export | `DRIVE_EXPORT_DIR=$HOME/Downloads/nba-prediction/data/export/latest VISUAL_API_PORT=8161 VISUAL_WEB_PORT=5301 app/scripts/drive.sh app/web/scripts/run-drive.mjs` | exit 0, RUN DRIVE OK. 4 runs end on round(1,000 × chance): 473 and 419, twice each |
| Mutants | scratch `rr/mut.sh`: targeted tests first, the full suite for any survivor | 16 run, 10 killed, 6 survived. Killed: N1 to N3 (B1), N4 (checked bounded again), N5 (bar at a model-only bound), N6 (run at a model-only bound), N10 (script-bar aria), N13 (failed fetch), N14 (Learn lead), N16 (API checked bounded). Survived: N7, N8, N9, N11, N12, N15 (minors 1 and 2). |
| Policy on screen | scratch `rr/policy.mjs`, one-line page, Donovan Mitchell assists (0022600338 / 1628378), both looks | See the table below |
| Card on screen | scratch `rr/card.mjs`, the same player's card, 4 props × 2 looks × 2 themes | All 16 blocks: ring text = button text = aria text. The arc matches the chance (e.g. 118.911/263.894 = 0.4506 for "45%"). The made-at line is visible on all 16, and a run is offered on all 16. No bound is printed. No sideways scroll. |
| Tonight movers | the same probe | Movers are printed exactly: "goes 52% → 61%" |

### The one-line page, line by line

| State | Simple | Analyst |
|---|---|---|
| Posted 5.5 | ring 45% (0.4506); tile 45%; "Forecast made Dec 3, 9:00 AM ET, before tip" visible; bar "over 45%, under 55%" (in the fold) | tile 45%; made-at line visible; bar 45.1% with aria text 45% |
| Headline at 1.5 (checked) | ring 96% (arc 253.206/263.894 = 0.9595); no bound printed anywhere; run offered and ends at **960 of 1,000** | tile 96%; run ends at **960 of 1,000** |
| Lab at 1.5, stored minutes (checked) | big number 96%; bar width 96% with aria "over 96%, under 4%"; run ends at 960 | same |
| Lab at 1.5, minutes +15 (model-only) | "95%+" and "<5%"; no bar; no run; "This model-only chance is shown as a bound, so no run of made-up nights is drawn here." | same |

One screen, one answer: tile, ring, lab, bar, aria text and run tally say the same number in every state above.

## Not reached

- **The 20 dots at 96%.** The popover and the Simple run ending were not inspected in the browser. `twentyDots` is unchanged and tested; the drive test checks dots at 47% and 42%.
- **B1 on the fixtures.** The fixtures' card and one-line page show no checked chance, so there is no number for the made-at line to sit beside. The fixture-based coverage is the builder's synthetic sweep in `wave2Fix.test.ts`, whose mutants I killed.
- **Layout shift with the fallbacks.** Not measured (minor 5 above).
- **The API's dissect writer path other than the template.** The packet's `bound` is now always None for checked chances, so my old minor 8 no longer applies.

## Playbook check

- **Model class:** none; this is the presentation layer.
- **Information or capacity:** n/a.
- **Data:** n/a.
- **Test validity:** the new tests guard B1 and the printers, but not the lab's model-only wiring (minor 1). An untested branch is not a proven one.
- **Lineage:** wave 1 R1 and M1, now replaced by Devin's 2026-12-03 policy.
- **Scored against:** nothing; these are rendered-text, arc and tally invariants.

## Phone-look list for Devin

1. **One-line page, any prop.** Under the ring: "Forecast made …, before tip".
2. **The same page, line stepped down to the lowest.** You should see 96% (or similar), a full ring, and a run that ends at about 960 of 1,000.
3. **Open "The story behind the number" and press "+1" minute many times.** At the lowest line it switches to "95%+" with the model-only reason, and no bar or run.
4. **A player card in Simple, then Analyst.** Each prop shows a ring (Simple) or a number (Analyst), with the made-at line under it.
5. **Tonight's "Worth a look" sentences.** Plain exact percents, such as "goes 52% → 61%".

## Drafted rows (not appended)

- DECISIONS (draft):
  > 2026-12-03 · App wave 2 fix round re-read: SURVIVES (APPROVED). B1 and B2 are fixed under Devin's "Exact number" policy; wave 1 plus the look may merge after Devin's look. Follow-up test gaps: the lab's model-only wiring and the mover sentence. Reverses if: Devin's phone look finds a screen whose ring, bar, words or run disagree.
