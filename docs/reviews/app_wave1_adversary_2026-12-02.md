# App wave 1: adversary review (2026-12-02)

Verdict: WOUNDED

Merge after Devin's look: **not yet.** Fix B1 to B3 first. Each is a few lines and the fix is named below. The arithmetic underneath is sound.

Scope: diff `4066e880..0ac47b5f` on `agent/app-wave1` (48 files). The reviewed base 4066e880 was not re-reviewed. Clock: start 14:13:35 CST, end in the hand-back. Read-only throughout: no model fit, nothing scored against outcomes, no 2025 rows (the real-export dump held 7,012 props, all dated 2026).

## Summary (phone length)

1. The run's arithmetic is exact. Across 81,376 runs on the real export, every over count is round(1,000 x the chance), no outcome is negative or on the line, whole-number lines are refused, and no run is drawn without a chance.
2. B1: at the end of a Simple run, the dots' frequency words contradict the sentence above them in 19% of states ("almost no nights (3%)" above "about 1 in 10 nights").
3. B2: the minutes what-if run labels its chance "model-only" and then says "the split at the line is our checked chance".
4. B3: the Analyst list row prints dot-derived values under the labels "q25 · q50 · q75" on 321 props, off by up to 7.
5. Dot construction: keep it, with three changes (below). It is a proposal for Devin, not a confirmed rule.
6. All gates pass, all 6 builder guards I mutated were killed, and motion-off is complete on every screen I walked. No test catches B1 or B2.

## Blockers

**B1. The 20 dots' frequency words come from k/20, not from the chance.** At `app/web/src/RunNights.tsx:289` the code is `{caption}: {inTenNights(n / 20)}.` With an odd k, k/20 sits on a half and rounds up. The sentence above it uses `inTenNights(state.chance)`, so the two disagree.
- Real export: 1,943 of 10,210 drawn states (posted line plus every checked rung, both sides) carry two different frequencies, 19.0%. Sweeping chances from 0.000 to 1.000 gives 201 of 1,001.
- Live, on the one-line page for Daniss Jenkins assists under 1.5 (game 0022600327): "Our checked chance, going under 1.5: almost no nights (3%)." followed by "Under 1.5 in 1 of 20 nights like these: about 1 in 10 nights."
- Other cases: 43.7% reads "about 4 in 10" in the sentence against "9 of 20 … about 5 in 10" under the dots; 33.3% reads "3 in 10" against "4 in 10".
- The same component draws the Explore lab's Simple dots.
- **Fix:** use `inTenNights(state.chance)`, or drop the "in 10" clause and keep "k of 20". Mutant M7 applies exactly this and passes all 77 wave-1 tests, so add a test asserting the two phrases agree for odd k.

**B2. The run calls a model-only number "checked".** `RUN_LABEL` (`RunNights.tsx:62-63`) is printed unconditionally at `:401`: "The split at the line is our checked chance."
- The Explore what-if passes `chanceLabel: "Model-only chance, scaled to N minutes"` (`Explore.tsx:351`). The open panel therefore says both "Model-only chance" and "our checked chance". This breaks the rule that a labelled exception is never called checked.
- `runNightsScreen.test.ts:45` pins the word "checked" for every state (mutant M6 fails it). The fix needs that test changed.
- **Fix:** derive the line from the state. When `chanceLabel` is set, say "The split at the line is the chance above". Otherwise keep "our checked chance". Add a test that renders the lab with moved minutes and asserts "checked" is absent.

**B3. The Analyst row's "q25 · q50 · q75" is not the stored quantiles on 480 props, and does not say so.** `PropLine.tsx:43-46` (`quartiles`) and `:108` replace the stored quartiles with values read off the dots wherever `splitDisagrees`.
- Real export: 2,376 checked posted props, 480 replaced, 321 print different numbers. The largest gap is 7.
- Example: Isaiah Joe points over 17.5 at 45%. The stored quartiles are 9/13/18; the row shows "q25 11 · q50 17 · q75 21".
- In Analyst a "q50" is read as the model's median. This is a middle that is neither the stored forecast's nor labelled as adjusted.
- **Fix:** always print the stored quartiles under the q labels. If the dot-derived ones stay, label them ("from the 20 dots: 11 · 17 · 21").

## Majors (fix before or with Devin's look; not merge blockers on their own)

**M1. A bound in the headline, a point in the run (one-line page).**
- The Headline tile formats with `modelPct` (`LegLine.tsx:204`; `leg.ts:32-36`), which shows "95%+" and "<5%" because "those two ends read as bounds, not points". The run, its 20 dots and the new Distribution dots state the point.
- Live, Daniss Jenkins assists at 1.5:
  - over: tile "95%+", run "(97%)", "966 of 1,000", dots "19 of 20";
  - under: tile "<5%", run "(3%)", "34 of 1,000".
- 54 of 5,245 checked rung states in tonight's real export sit at or beyond the bounds.
- **Fix** in `Leg.tsx:226` and `:239`: pass `chance: null` (no run, no dots) when `modelPct` would print a bound, or print the same bound in the run sentence and draw no tally.

**M2. Two different 20-dot pictures of the same prop.**
- The list row, the player-card popover and the alt view build the dots from the 19-point grid (`PropLine.tsx:38`, `PlayerCard.tsx:59`). The one-line page and every run's end state build them from the whole-number table (`Distribution.tsx:93-94` via `storedOf`, `RunNights.tsx:272`).
- On tonight's 466 checked props that have a table: 410 have at least one dot in a different place (median shift 1, max 2), and 80 (17%) have different range words between the list-row popover and the one-line page. Example: Zach Edey points over 6.5 reads "half 4 to 10, 8 in 10 1 to 14" on the row and "4.0 to 11.0" on the page.
- On the player card both pictures sit on one card: the popover (grid) and the Simple run's end (table).
- **Fix:** one source per prop. Use the same `Stored` for the static dots that the run uses, fetched once.

## Minors

- `Explore.tsx:307-317`: the lab's Simple 20-dot caption does not repeat "model only" under the what-if. The label paragraph is in the same block below (`:368-372`), so this is visible but not adjacent.
- `motion.css:230-238`: the Simple cut fades in, then the dots fall by column (delay up to 72 ms, fall 150 ms). For about 220 ms fewer than round(20 x chance) filled dots are visible. The caption is right throughout. Devin's call whether "absent while landing" is acceptable.
- `motion.css:183-188`: `m-type` clips kickers that carry dates and tip times ("Dec 2 · tip-off 7:00 pm"), so for 260 ms "7:0" can show. No kicker or `m-type` element carries a percent (grep).
- `Leg.tsx:215-231`: the run block sits directly under the Headline's real "X of 10 went over" tile, so "476 of 1,000 made-up nights over" sits beside a hit count. It is labelled "made-up", but the two "of N" forms are adjacent.
- `RunNights.tsx:405`: Simple with motion off shows the per-count table, which Simple with motion on does not. This is extra, not wrong.
- Alt rungs: 348 of 5,738 checked alt states (both sides; the builder's 448 is on the fixtures) have no static picture, only the stored bands with the "Calibrated using the book's main line" label. Their run can still end on 20 dots from the table: no picture in one place, a picture one tap away.
- Fast back-and-forth navigation (15 hash changes in about 250 ms, including two `history.back()` calls, 3 reps) always landed on the right screen and was complete. Two animations were still running 2.5 s later, not identified (probably the live pulse). Nothing was stuck.

## Dot construction: recommendation (Devin decides)

**Keep it, with changes.** It is the only construction under which the picture always agrees with the number (U9). What I checked on the real export:
- No range is inverted or empty.
- No dot falls outside the grid's support (0 of 480 disagreeing props).
- The middle always sits inside the half range.

The changes:
1. Fix B3 and M2, so a card never shows a middle or range unlabelled and never two pictures.
2. Fix B1, so the dots' words match the chance.
3. Where the stored split is 3 or more dots from the checked chance (112 of 2,376 checked props, 4.7%; histogram of gaps 0:745, 1:1,151, 2:368, 3:91, 4:16, 5:2, 6:1, 7:2), the picture is mostly the calibration's and only partly the model's. Example: Isaiah Joe's 9 over-dots spread over 18 to 30 while the model's 95th percentile is 27. For those, say so in one plain line ("Our checked chance and the model's own range disagree here by N in 20"). If Devin prefers, return to "no picture" for gaps of 3 or more only.

The plain line `DOTS_SAY` is present wherever the static dots are drawn: the popover (`Chance.tsx:73`) and the one-line page (`Distribution.tsx:141`). The run uses `RUN_LABEL` instead. For a newcomer it says enough once B2 is fixed.

## Base-strip record (check 3)

The strip defect was on the reviewed base. At 4066e880, `Viz.tsx` `DistStrip` coloured bars `k > line` with the raw `pge` mass and never received the chance on screen.
- Example: Jabari Walker points over 9.5 (game 0022600328). The stored table puts 27.6% over the line; the checked chance is 46.7%. On the base, the accent bars held 27.6% beside a 47% chance.
- 146 of tonight's 466 checked props differ by more than 5 points.
- One assumption: the Explore card's `p_ge` is the same stored table the API serves. I did not open the card endpoint to confirm.

After the fix, mutants M3 and M8 confirm the split is guarded.

## What I verified (commands and counts)

| # | Check | Command / method | n | Result |
|---|---|---|---|---|
| 1 | Run arithmetic, every offered state | `cd app/api && PYTHONPATH=src APP_EXPORT_DIR=$HOME/Downloads/nba-prediction/data/export/latest uv run python ../web/scripts/dump_run_props.py <scratch>/real.json`, then scratch `run1.ts` under `node --import hooks.mjs`. Over/under counted independently of `Run`'s own fields; table+grid and grid-only; seeds 0, 1, 2, 2^32-1 | 7,012 props, 158,096 state x source x seed attempts, 81,376 runs | PASS: 0 count mismatches, 0 negatives, 0 on the line, 0 non-integers; 0 runs without a chance; whole line refused; 2,544 `no_side` refusals (no picture, labelled text) |
| 1 | Run again | 200 seeds on one prop | 200 | PASS: 1 distinct K (476), 200 distinct outcome sequences; `mixSeed` moves on every tap and every state |
| 1 | Chance sweep | 0.000 to 1.000 step 0.001, both sides | 2,002 | PASS: 0 mismatches |
| 2 | Dot construction | scratch `run2.ts`, `run4.ts`, `run5.ts` | 2,376 checked posted; 466 with table; 5,738 alt states | 480 split-disagree (grid), 305 half-range words change; see B3, M2, the recommendation |
| 3 | Two answers | scratch `run6.ts` + live drive `bound.mjs` | 10,210 drawn states | FAIL: B1 (1,943), M1 (54 states, live-confirmed) |
| 4 | Percent text during the run | `run-drive.mjs` (builder's) on the real export | 4 runs (2 props x 2 looks) | PASS: chance text one value per run, tally ends at round(1,000 x chance), Simple 10/20 and 8/20 filled |
| 5 | Motion off / reduced | scratch `still.mjs` via `drive.sh` (8162/5302): 10 routes x 2 looks x {reduce, Setting Off} + the run on player card and one-line page + fast nav | 40 screens, 8 runs, 3 nav reps | PASS: motion=off everywhere, 0 running animations, only disabled buttons (opacity 0.4/0.5) and layout tick offsets flagged; motion-off runs show the final tally (490 / 458), 20 dots in Simple, the count table, no canvas |
| 6 | Model-only label | code read | n/a | FAIL: B2; minor on the lab's dot caption |
| 7 | `app/scripts/check.sh --fast` | direct | api 680 passed 2 skipped; web 1,147 passed 9 skipped | exit 0 |
| 7 | `app/scripts/check.sh --fast --betting` | direct | same counts | exit 0 |
| 7 | `VISUAL_API_PORT=8163 VISUAL_WEB_PORT=5303 app/scripts/visual.sh --no-pixels` | direct | 372 captures | exit 0, 0 gating findings |
| 7 | Drive, real export (8161/5301) | `app/scripts/drive.sh app/web/scripts/run-drive.mjs` | 4 runs | "RUN DRIVE OK", exit 0 |
| 7 | Switch-off bundle | `VITE_PH_BETTING=0 npx vite build --outDir <scratch>/bundle_off` then `node scripts/check-bundle-markers.mjs <dir>` | 6 files | 0 of 21 markers, exit 0 |
| 7 | Mutants (scratch `mut.sh`, vitest on the 6 wave-1 test files, each reverted by `git checkout`; final `git diff --stat -- app/` empty) | | 8 | M1 split floor: killed (3). M2 run without chance: killed (1). M3 strip raw split: killed (1). M4 dot count: killed (4). M5 reduced-motion guard: killed (1). M8 strip colours raw: killed (2). M6 label wording: the test pins "checked" (fails). M7 the B1 fix: survives (no test guards B1) |

The minutes what-if run was checked through code and the `surv` path only. It refuses (`no_distribution`) if the scaled table does not reach the 1e-3 tail. The diff offers no run for a teammate sitting (`SitsPicker` is untouched).

## Not reached

- Item 8: 375 px both looks and both themes for the run block and player card (sideways scroll, clipping, canvas sharpness). The structural visual pass is partial cover (372 captures, 0 gating). The code sets the canvas DPR (`RunNights.tsx:170`, capped at 3).
- Rain pause when off screen or the tab is hidden: read in code (`RunNights.tsx:191`, `RunSlip.tsx:114-115`), not measured.
- With motion on, I recorded no frames of the sliding bars or the slip run, and did not check the slip's 400 ms step-through. `ComboBuild.tsx` gains only the `RunSlip` mount, so the step-through code is untouched.
- The slip run's arithmetic on the real export. I read `slipRun.ts`, which stratifies the same way, and its unit tests pass.
- The wobble line being absent in Simple: read in code (`RunSlip.tsx:205`, `props.analyst`), not driven.
- The game-shape states' chances on the player card: arithmetic-agnostic (covered by the sweep), not pulled from the combo file.

## Phone look for Devin (five items)

1. One-line page, Daniss Jenkins assists, tap line 1.5: the tile says "95%+" and the run says "97%" (M1).
2. Any one-line page in Simple with a chance near 33% or 44%: run it to the end, then compare the bold sentence with the line under the dots (B1).
3. Explore, the what-if lab: move the minutes and open Run 1,000 nights. Read "Model-only chance" and then "our checked chance" (B2).
4. Props in Analyst: Isaiah Joe points, "q25 · q50 · q75", against his one-line page's stored range (B3).
5. Player card in Simple: tap the chance (popover dots), then run 1,000 nights, and compare the two 20-dot pictures (M2). Then decide on the dot construction.

## Playbook check

The model class is none; this is a presentation layer over stored forecasts. On the five questions:
- **Information or capacity:** neither. No new information and no new model; the risk is display honesty.
- **Data:** n/a.
- **Test validity:** the builder's tests are real (every mutant on a guard was killed), but they do not cover the frequency words or the label wording.
- **Lineage:** inherits the U1 to U10 rules and the "absent or true" policy; B1 to B3 and M1 are breaches of those inherited guards.
- **Scored against:** nothing. No outcome was read.

Proposed rows: none for the ledger. For DECISIONS: Devin's choice on the dot construction (keep with the three changes above, or no picture where the gap is 3 dots or more) gets a line once he decides.
