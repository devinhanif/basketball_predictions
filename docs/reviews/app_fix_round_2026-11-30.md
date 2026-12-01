# App fix round, 2026-11-30 (agent/app-play-nights)

Answers `docs/reviews/app_stack_adversary_2026-11-30.md` (branch agent/adversary-app-stack). All changes are under `app/web`.
Tests: `app/web/src/fixRound.test.ts` (new), `app/web/src/combo/dots.test.ts`; the real-export cases in fixRound.test.ts run only with `PH_API=<read-only API on the 11-30 export>`.

| Finding | What changed | Pinned by | Not verified |
|---|---|---|---|
| M1 dotplot | `combo/dots.ts` orders dots by value and moves only the one boundary dot so filled dots are exactly those past the line (count = round(20 x chance) = caption). `DotPlot.tsx` cuts columns at the line (no column holds both sides); axis ticks are placed at the column centres inside a wrapper of the svg's own width. | dots.test.ts "by value ..." and "a nudge moves only the boundary dot"; fixRound.test.ts M1 (real export) | the real-export M1 case was not run here (starting a local API was refused by the permission system); the synthetic every-line/every-chance test ran |
| M2 one book line | new `combo/bookLines.ts` (`withBookLines`) re-points the combo game to the book's posted line; Slip (ComboBuild), Explore (Script/Lift/Target via `WithBook` in pages/Combo.tsx), the card and Worth a look read it. A stat whose chance at the book line is not checked has no posted leg. | fixRound.test.ts M2 (Trae Young 16.5, never 15.5) and "M2 everywhere" | real-export cases not run (see M1) |
| M3 focus | AltPicker returns focus to the matching step after a line change (`data-ap`, `focusKey`); PlayNights focuses its toggle on open (`data-pn`) and pauses on Escape via a document keydown listener. | fixRound.test.ts "M3: keyboard focus" (source-level) | no browser keyboard run after the fix; the pin checks the focus calls exist, it does not drive Chrome |
| M4 hide raw chances | `hasChecked` (altLines.ts): only a posted line with line_cal or rung_cal shows a chance. Props rows, the card fallback, Record replay, AltLine and Worth a look show no number and say "No checked chance at this line yet"; such rows sort last; the "model only" tag is gone. | fixRound.test.ts M4 (four cases) | real-export "0 rendered chances without a checked source" not run |
| M5 Worth a look | Copy is "A grind is about 1 in 4 tonight. If it happens, ... goes 53% -> 62%." (`moverText`, `scriptFrequency` in home.ts); the early-guess note moved above the list. The heading stays "Worth a look" because Devin's brief kept it. | fixRound.test.ts M5 | the section title was not renamed (the adversary suggested a rename; the brief asked only for the lead sentence) |
| M6 visual gate | "(no prices)" reworded "(chances only)" (Parlay.tsx, shellData.ts); `scripts/visual-check.mjs` measures a stretched link's `::after` target as its positioned ancestor (fixes the 104 `a.pl-name` false positives); the Leg page's "Other lines" table fits at <= 430 px (uipass.css). | `app/scripts/visual.sh --no-pixels` and `--betting` (exit codes below) | pixel baselines not compared |
| m1 nothing after tip without a combo file | PlayerCard uses `tipped` for every block, closed sentence shown with no combo file | fixRound.test.ts / existing card tests | |
| m2 clock read once | `useServerClock.ts` (server instant plus elapsed, 30 s tick) in PlayerCard and Combo | useServerClock used by both; no dedicated timer test | no test of a card closing at tip while open |
| m3 game page AddToSlipSlot | restored on the game page rows (`slot` prop; `.pl-slot` css) | existing betting tests | |
| m4 Simple decimals | Simple shows whole percents and "tend to hit together" instead of "factor of 1.00" (combo/Bits.tsx) | combo tests | |
| m5 rungMap comment | comment now states what the code does (own lines, fit range); no behaviour change | n/a | |
| m6 popover dotplot small | left open: the popover plot still has the 1.15 x natural-width cap. Cosmetic; not changed | | open |
| m7 season-log disclosure | needs a DECISIONS row, which is outside app/; left to the main session | | open |
| m8 season tab header chance | the "chance to play" line is hidden on the His season tab | PlayerCard (source) | |
| m9 44 px targets | `min-height: 44px` on combo tabs, seg buttons, select and buttons (uipass.css) | visual.sh --no-pixels (375 px gate) | |

## Addendum, 2026-11-30 (re-review WOUNDED: N1 to N5)

Devin's decision stands: a raw "model only" chance is hidden everywhere. This round closes the places the re-review found.

| Finding | Change | Pinned by |
|---|---|---|
| N1 leg page and sliders | `slider.ts` `read()`: every model-only return (reason known, no rung map, line not in the rung map) is now the hidden branch (`p_over` null, "No calibrated number at this line."), keeping the reason in `cal_note`. `LegHistory.tsx`: `ModelPanel` and `Ladder` null out sources of kind `model`, so the cell shows a dash (aria-label and title "No checked chance at this line yet") and a note under the table says what the dash means; the long sentence in the cell itself overflowed the 375 px Price column in the visual gate. Swipe (`CardDetail.tsx`) and Explore (`Explore.tsx`, `Lab` now exported for the test) inherit it through `read()`. Calibrated sources (line_cal, rung_cal) are unchanged. | `noRawChance.test.ts` (synthetic inputs): ModelPanel and Ladder in Simple and Analyst, Swipe slider, Explore leg view in both lenses, each asserts no visible `\d+%` on a model-only source and that a calibrated source still prints its number. Older slider and calibrated-only tests that expected a raw number were rewritten to expect none. |
| N2 stale History counts | `withMainLine` drops `hist` when the stat moves to another line. | `noRawChance.test.ts` N2 |
| N3 one rounding path | `withBookLines` applies the whole-percent agreement test to a same-line stat too, so the slip, Props and the card agree (Tari Eason 3PM over 0.5 now offers no posted leg). | not run on the real export (this worktree did not open it) |
| N4 label | In the slip's line picker a rung line equal to the book's own posted line reads "(posted)", not "(N+, alt line)". | source read; no dedicated test |
| N5 checker | `visual-check.mjs` starts the stretched-link walk at the link itself. | visual gate |

Open:
- `TodaysPicks.tsx:48` (`pct(c.model_prob)`, desk picks) and `LiveParts.tsx:403` (the in-game model) are NOT changed. Devin has not said whether "everywhere" covers them.
- Explore's minutes what-if: once the user moves the minutes, the scaled chance (`overAt(dist, line)`) is still printed, labelled "Scaled model ... model only, and rougher". It is a user-driven scenario, not the stored chance; whether it counts is Devin's call. Unchanged.
- m6 and m7 from the first round are still open.

## Addendum 2, 2026-11-30 (re-review 2: N6 blocking, N4', N7, N8, N9)

Source: `agent/adversary-app-fixround-2:docs/reviews/app_fixround_rereview2_2026-11-30.md`. App-only changes under `app/web`.

| Finding | Change | Pinned by |
|---|---|---|
| N6 (blocking) "The whole forecast, as stored" | `DistributionPanel` takes the chance source at the line (`Leg.tsx` passes `chanceSource(row, data.model)`). For source `model`: the "reach k or more (the over side of ...)" count tile becomes "No checked chance at this line yet." and the "Stored chances at whole-number marks" percent table is hidden. Bands, mean, spread, chance to play and minutes stay (none states a chance at the line). Calibrated or absent source: panel unchanged. `Body` is exported for the test. | `noRawChance.test.ts` N6: no `\d+ of \d+`, no "Reaches" table, no "86", no-checked-chance text present, bands kept; calibrated sources still print "86 of 199" and the table. Simple and Analyst. |
| N7 dash | The ladder dash is `aria-hidden` plus an `sr-only` span with the sentence; `title` and `aria-label` removed. `scripts/audit-dom.js` (visual gate) now skips `.sr-only` and `.sr` text in its "clipped by an overflow ancestor" check: that text is 1px by design and its unwrapped range read as clipped. | `noRawChance.test.ts` (3 sr-only spans, no aria-label on the dash) |
| N4' slip wording | `ComboBuild` sets `is_book_line` on an alt-form leg whose line equals the book's posted line; `legWords` writes "(posted, over 16.5)" for it, "(alt line, ...)" otherwise. | `noRawChance.test.ts` N4' |
| N8 copy | Swipe and Explore say "No checked chance at this line yet." and add the step-back sentence only when the prop has a calibrated line somewhere (`hasCalibrated`); otherwise a plain sentence says no line for this prop has a checked chance. | `noRawChance.test.ts` N8 |
| N9 dead text | `MODEL_ONLY` and `PLAIN_MODEL_ONLY` removed from `slider.ts`; stale comment fixed; `slider.test.ts` import and use dropped. | tsc, eslint, vitest |

Left alone by decision: N3' (the whole-percent rule stays strict).

Open (Devin decides, not touched): `TodaysPicks.tsx:48` desk picks; `LiveParts.tsx:403` in-game model; Explore's minutes what-if scaled chance (`Explore.tsx:279`); `LegContext.tsx:224` "Edge after fees" (prints "Model NN% vs ask" from stored parlay records). Also still open: m6, m7. Not run: the n6 check on the real export (this worktree does not open it); no screen reader run for N7.

## Addendum 3, 2026-12-01 (Devin's decisions on the open items)

Decided by Devin on 12-01. App-only changes under `app/web`.

| Item | Decision | Change | Pinned by |
|---|---|---|---|
| In-game model chance on the live card (`LiveParts.tsx:403`, and `LiveCardParts.tsx` where the same `in_game` number was printed) | HIDE. The model is not calibrated, so no percent from it appears in either lens, in Simple or Analyst, switch off or on. | The checkpoint panel no longer lists `p_model` rows; it keeps its UNPROVEN label and checkpoint line and says "No checked in-game chance yet." The live score card row prints the same sentence instead of `inGameText` (removed; `NO_IN_GAME_CHANCE` in `liveCard.ts`). Score, pace, progress, minutes and fouls are unchanged. | `noRawChance.test.ts`: a card row carrying an in-game value (0.62) prints no `\d+%` chance and no "62", in both modes and both lenses; the panel source never reads `p_model`. `liveCard.test.ts` step-2 test now pins the sentence. |
| Desk picks (`TodaysPicks.tsx:48`) | KEEP unchanged. | none | n/a |
| "Edge after fees" (`LegContext.tsx:224`) | KEEP unchanged. | none | n/a |
| Explore minutes what-if (`Explore.tsx:279`) | KEEP unchanged. | none | n/a |

Still open: m6, m7. The checkpoint panel itself is not rendered by a test (it loads in an effect); its source is checked instead.
