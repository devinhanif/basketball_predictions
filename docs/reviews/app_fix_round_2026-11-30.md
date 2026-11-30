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
