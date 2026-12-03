# App wave 2 ("soft orbit" look, fewer words) and wave 1's R1 fix: adversary review (2026-12-02)

Verdict: BLOCKED

Grade: **WOUNDED**. The look is real, and most of the R1 fix holds. Two blockers stop the merge:
- **B1.** A required line is folded away while its number stays in the open.
- **B2.** R1 is still open in the what-if lab, at a bound.

**Merge decision.** Wave 1 plus this look may merge after Devin's look only once B1 and B2 are fixed. Each fix is small: a few lines plus a test. The minors can wait.

**Scope.** Diff `17b031dc..cd4fd4e0` on `agent/app-wave2-look`:
- 4d556cbb: R1 and the five re-read minors;
- fc2ac3c6: the design layer;
- c5f2c9b7: every page;
- cd4fd4e0: fewer words.

I checked it out at cd4fd4e0 on `agent/adversary-app-wave2-look`. The builder's report (`docs/reviews/app_wave2_look_2026-12-02.md`) was read as claims, not facts.

**Clock.** Start Wed Dec 2 22:48:30 CST 2026; the end time is in the hand-back.

**Limits.**
- Read-only, except this file.
- Ports used: 8161 to 8163 and 5301 to 5303.
- Nothing was scored, and no season-2025 forecast was made.
- Every mutant was reverted; `git status` showed `app/` clean after each batch.
- Real export: `data/export/latest`, made 2026-12-02. Every game tonight had tipped, so the card's props were closed. That stopped me checking the player card's ring, the card's main-prop chance and the card's popover on real open props (see "Not reached").

## Summary (phone length)

1. The two looks are clearly different at 375 px: soft rings and pills against flat, small-cornered and uppercase. No fixed-width face is in use (0 elements on 20 screen-looks). Fonts are self-hosted, with no external request.
2. The ring is right:
   - its arc is the chance exactly;
   - its text stays whole on every frame (76 frames, always "46%");
   - nothing moves under reduced motion or with Motion Off.
3. **B1.** On the one-line page in Simple, the forecast's made-at stamp now sits inside "The story behind the number", while the chance (ring and number) stays in the open. Before the cut, the stamp was in the open.
4. **B2.** At a bound line, the what-if lab prints "95%+", but:
   - its bar draws 96.6% and reads "over 97%" to screen readers;
   - its "Run 1,000 nights" still starts.
5. Three mutants on the R1 fix survive the full web suite: the card's main prop and the line slider are not guarded.
6. Gates: every gate passes.
   - Both fast checks exit 0 (api 684 passed; web 1,184 passed).
   - The structural visual check exits 0: 372 captures, 0 gating findings.
   - The drive test on the real export says RUN DRIVE OK.
   - The switch-off bundle carries 0 of 21 markers.

## Blockers

### B1. The one-line page in Simple hides the forecast's made-at stamp, but not the forecast

**Where.** `app/web/src/pages/Leg.tsx`, in the Simple branch added by cd4fd4e0 (`<details class="panel more"><summary>The story behind the number</summary>`). This branch moves `DistributionPanel` and `ForecastInputs` into the fold. Those two components carried the stamp:
- "Model props_avg_live2 (avg-live2), made Dec 2, 1:50 PM ET";
- "forecast stamp … made 2026-12-02T18:50:08Z".

**What stays in the open.** The Headline tile shows the ring and "46% to go over", and `ModelPanel` repeats "Daniss Jenkins goes over 5.5: 46%".

**Evidence (real export, game 0022600327, player 1642450, assists).**
- Whole-page visible text in Simple: no "made" line except the link "How these numbers are made".
- The shell line "9:05 PM CT · stored before tip · not advice" is the data clock, not the forecast's made-at time.
- In Analyst, the stamp is visible twice.
- The builder's pre-look capture of this screen at the same clock (`nba-wt-app-wave1/app/web/.visual/orbit-before-now/leg-375-simple-dark.png`) shows "made Dec 2, 1:50 PM ET" in the open in Simple.
- The builder's report lists "the data stamp line on every screen" as kept. That is a different line from the forecast's made-at stamp.

**Fix.** In Simple, keep one made-at line in the open beside the number, as the last line of `ModelPanel` (`pages/LegHistory.tsx`) or under the Headline tile:
```
`Forecast made ${stamp(madeAtOf(data.model.stamp))}, before tip`
```
`madeAtOf` is in `info.ts`. Then add a rendered test: in Simple, the Leg page's made-at text appears outside any closed `<details>`.

### B2. R1 is not closed at a bound in the what-if lab, plus three latent printers

**Evidence.** Real export, same prop. The headline line card and the lab's line were both stepped down to 1.5 ("2+"), in both looks, with Simple's fold opened:

| What | At line 1.5 | Rule |
|---|---|---|
| Headline tile | "95%+", no ring, the bound reason shown, no run | pass |
| Lab big numbers | "95%+" and "<5%" | pass |
| Lab bar (`ProbBar`) | width 96.6%, `aria-label` "At line 1.5: over 97%, under 3%" | **fail**: a point drawn and spoken at a bound |
| Lab "Run 1,000 nights" | offered and starts. Its sentence says "nearly every night (95%+)". After 12 s the tally read "0 of 1,000 made-up nights over so far" | **fail**: a run at a bound, on the page whose reason says no run is drawn at a bound |

**Cause.**
- `ProbBar` (`Viz.tsx:39-46`) prints `pct(o)` and draws the exact width, with no bound check. It is called at `Explore.tsx:345` (the lab) and `CardDetail.tsx:197` (the card's line slider).
- `RunBlock` (`RunNights.tsx:461`, `usable = states.filter(s => s.chance !== null)`) does not use `runnableStates`. Only `PropRun` filters bound states (`PropRunBlock.tsx:13`). The lab passes `labState(line, pOver, …)` straight to `RunBlock`.

**Latent: same class, not reachable on tonight's closed export.**
- `home.ts:48` `moverText` prints tonight's single-prop chance as `pct(m.now)` in visible text on Tonight ("goes 97% → 99%"). `m.now` is the card's chance (`combo/playerCard.ts:99` pins it to the shown number).
- `combo/ScriptBars.tsx:75` speaks "tonight's ${pct(props.now)}" and draws the MiniBar centre at the exact point. This is on the card's main prop, which shows "95%+" at a bound.

**Fix.**
1. `ProbBar`: return null when `isBoundText(chanceText(over))`, and build its label with `chanceText`.
2. `RunBlock`: filter its states with `runnableStates` (move that helper to `RunNights.tsx`). At a bound it then shows `BOUND_REASON`, as `PropRun` does.
3. `moverText`: use `chanceText(m.now)`. `m.after` is a game-shape chance and stays as it is.
4. `ScriptBars` label: use `chanceText(props.now)`.
5. Tests: `r1Bound.test.ts`'s `strip()` deletes every tag, so attributes such as `aria-label` are never swept. Also sweep the raw HTML's attributes with `beyondBound`, and render the lab, `CardDetail`'s line reading and `PropBlock` at a synthetic bound.

**R1 policy (Devin's call; one line).** I still recommend the opposite of the provisional choice: print checked (calibrated) chances as points, and bound only model-source numbers whose grid stops at 5% and 95%. That removes the bound state for every checked prop, and with it B2's whole class.

## Minors

1. **Three R1 mutants survive the full web suite** (101 files). Each is correct today but unguarded:
   - M1: the card's main prop printing `pct(now)` (`PlayerCard.tsx` `PropBlock`);
   - M3: the card's main prop running at a bound (`{isBoundPct(chanceText(now)) ? … }` replaced by `false`);
   - M11: the line slider's big numbers printing `pct` (`CardDetail.tsx`).

   `r1Bound.test.ts` renders only `AltBlock` and `PropLineRow`. Add `PropBlock` and `CardDetail` to the sweep.
2. **The failed-fetch fix is unguarded.** Mutant W2 (`setStored("failed")` changed to `setStored(null)` in `Chance.tsx`) passes the full web suite. Add a test: when `loadStored` rejects, the popover renders `STORED_FAILED`.
3. **No frequency form beside the one-line page's headline chance**, in either look: only "46% to go over" (or a ring) shows. This is pre-existing: the 17b031dc capture shows "49% to go over" with none either, so it is not a regression. The report's "each screen keeps the number as a frequency" overstates it. **Fix:** add `inTenNights(p)` under the tile (`LegLine.tsx` `Headline`).
4. **Learn in Simple folds its frame.** "These are descriptions of games that already happened. They are not a forecast…" (`Shapes.tsx`, `SHAPES_FRAME.lead`) is folded while the shapes' percentages stay open. It is not on the required list, but it is the line that says what those numbers are. Keep `lead` in the open.
5. **Fonts swap with no preload and no metric-matched fallback** (`orbit.css` `font-display: swap`). A reflow on a cold first load is possible. I could not measure it: my layout-shift observer did not attach. **Fix:** preload Outfit 600 and Plus Jakarta Sans 400, or add `size-adjust` fallback faces.
6. **Canvas labels draw at 11 px** (`RunNights.tsx:122`, `combo/RunSlip.tsx:104`). The 12 px floor that the DOM check enforces does not see canvas text. The size is pre-existing; this diff only changed the face.
7. **Small text items:**
   - `class="mono"` survives on the forecast stamp (`pages/LegHistory.tsx`, "Forecast stamp:"). The computed face is Outfit, so this is a name-only leftover.
   - The player card's description is not folded in Simple, because it does not use `PageHead`. The report says "every page heading".
8. **At a bound, the API packet still carries the exact numbers.** `dissect/packet.py` keeps the exact `p_hit` and `gap_percentage_points` (`round(abs(gap) * 100)`). `numguard.py` has no bound logic (grep: no "bound"). A written-sentence path other than the template could therefore print "97%" and pass the guard. The template itself is guarded (mutant M9 killed). Not verified end to end. **Fix:** have numguard reject any percent beyond the bound when `model.bound` is set.
9. **The lab still adds a second "Run 1,000 nights"** on a page that shows the bound reason. This was a minor in the re-read; at the same bound line it is now part of B2.

## Required lines after the word cut

Screens were checked at 375 px in both looks, mostly in the dark theme, with light spot-checked. Sources:
- the real export (`#/`, teams, game, the game's market lens, props, player card, one-line page for pts and ast, record, Learn);
- the fixtures (player card, one-line page, game, teams);
- the drive test's run states.

| Line | Screens checked | Failure (number or picture visible, line not) |
|---|---|---|
| Frequency form of a chance | run sentence (drive: "about 5 in 10 nights (51%)"), game, teams, card ranges, one-line page | None new. The one-line headline tile has none in either look; this is pre-existing (minor 3). |
| What a range is | one-line page header ("A forecast is a range…") in both looks; card "Half his nights / 8 in 10 nights" in both looks | none |
| "Our game model's number is not checked against results." | Tonight, Teams, Game, Record in both looks (1 each; `winCaveat.test.ts` passes) | none |
| Dots line and disagree line | they ride with the dots inside the popover (behind the same tap as the picture) | None found. On the real export, the card's popover dots could not be opened (props closed). |
| "model only" | the lab's minutes what-if (the number and its label fold together in Simple) | none found |
| The bound reason | one-line page at 1.5 in both looks (shown); card (`AltBlock`, rendered by the R1 test) | None for the headline. The lab is B2. |
| Made-up-nights line under a run's tally | lab run and drive runs ("Drawn from the forecast, not games he played…") | none |
| Market-source line under prices | Game page, market lens, both looks ("Lines are DraftKings' main line before tip…") | none |
| Forecast's made-at stamp | one-line page in both looks; card (closed) | **B1: one-line page, Simple** |

## What I verified, with counts

| Check | Command | Result |
|---|---|---|
| Fast checks, switch off | `app/scripts/check.sh --fast` | exit 0. api 684 passed, 2 skipped; ruff, format and mypy clean; web 101 files, 1,184 passed, 12 skipped; flag parity passed, 21 markers |
| Fast checks, switch on | `app/scripts/check.sh --fast --betting` | exit 0, same counts |
| Switch-off bundle markers | flag parity, inside both checks | 0 of 21 in the off build ("the OFF builds carry no betting marker") |
| Structural visual | `VISUAL_API_PORT=8163 VISUAL_WEB_PORT=5303 app/scripts/visual.sh --no-pixels` | Re-run: exit 0, 372 captures, 0 gating findings. My first run (8161/5301) overlapped my own mutants, so dev-server hot reload served mutated files mid-run. It ended exit 1 with 2 gating findings ("capture failed" on scorecard, and a focus ring). I discarded it. The re-run overlapped two short `Chance.tsx` mutants (W1, W2; about a minute each, popover-only logic), which cannot create a structural pass. |
| Drive test, real export | `DRIVE_EXPORT_DIR=$HOME/Downloads/nba-prediction/data/export/latest VISUAL_API_PORT=8161 VISUAL_WEB_PORT=5301 app/scripts/drive.sh app/web/scripts/run-drive.mjs` | exit 0, RUN DRIVE OK. Each of 4 runs ended on round(1,000 × chance): 505 and 444, twice each. |
| R1 and ring mutants | scratch `mutants.sh`, each reverted with `git checkout` | 8 of 11 killed: alt line, chanceText bound moved, ring at a bound, ring arc off by 1 point, API never bounds, API In words, template, ring animating with motion off. 3 survived: M1, M3, M11 (minor 1). |
| Wave 1 minor mutants | scratch `mut2.sh` | W1 (disagree threshold 3 to 2) killed; W2 (failed fetch silent) survived (minor 2) |
| Ring draw-in frames | scratch `motion.mjs`, one-line page, real export | Motion full: 76 frames; the text was "46%" in every frame; the offset went from 120.995 to 0; `m-ring` running. Reduced motion: `data-motion=off`, 0 animations, arc at rest. Motion Off setting: `data-motion=off`, 0 running animations on the page. |
| Ring vs number | probe | `data-p` 0.4585, dash 120.995 of 263.894 (45.85%), text "46%"; the bar under the lab at the same line is 45.8%, so they agree. At a bound: no ring (pass), but the bar draws (B2). |
| No fixed-width face | probe over 20 screen-looks; source grep | 0 elements with a mono, Courier, Menlo or Consolas computed face; no `monospace` in any stylesheet or script; canvas fonts use Outfit |
| Fonts self-hosted | `dist/assets` | 8 woff2 files (Outfit and Plus Jakarta Sans, 400 to 700), all from `/assets/`; no googleapis, gstatic or other font host; 0 external requests on the probed page |
| Sideways scroll | probe | 0 px on every probed screen at 375 |
| Simple vs Analyst | my own screenshots (scratch `real/`, `fix/`) | Visibly different: 18 to 26 px radii, pills and a ring in Simple; 10 px radii, uppercase labels and no ring in Analyst |
| Contrast | `colour.test.ts`, inside the web suite | passes |

### Gates (run directly, never piped)

| Gate | Exit | Numbers |
|---|---|---|
| `check.sh --fast` | 0 | api 684 passed, 2 skipped; web 1,184 passed, 12 skipped; 21 markers |
| `check.sh --fast --betting` | 0 | same |
| `visual.sh --no-pixels` (clean re-run, 8163/5303) | 0 | 372 captures in 460 s, 0 gating findings |
| drive test, real export | 0 | RUN DRIVE OK, 4 runs |
| switch-off markers | 0 of 21 | flag parity passed |

## Not reached

- **The player card's rings on real open props**, the card's main-prop chance and its popover (dots, dots line, disagree line, made-at in the popover). Tonight's props were closed. The fixtures carry no checked chance on the card, and their only open-prop states are synthetic, inside the R1 test.
- **Light theme at 375 on every screen.** I captured it for the screens above, but I read only a sample of the images.
- **Tap targets.** I relied on the visual check's 44 px rule and its allow-list. My raw count (allow-list ignored) flags:
  - player-name links at 24 px tall on the game page;
  - "The game page" and "Line detail" at 21 px on the card.

  These may be allow-listed inline links.
- **Clipped headings.** One Simple heading per page measured scrollHeight greater than clientHeight (for example "Donovan Mitchell"). I did not inspect each one by eye.
- **The Parlay page.** `#/parlay/<date>` is a bad route in the switch-off build, so I could not check the folded "keep your money" description there.
- **Layout shift on a cold font load.** Not measured (minor 5).
- **Tonight's briefing in `innerText`:** resolved, not a finding. The sentence appears twice in `main`'s innerText because `Briefing.tsx:7-8` holds one `sr-only` copy and one `aria-hidden` visible copy, so sighted readers see it once.

## Playbook check

- **Model class:** none. This is the presentation layer.
- **The five questions:**
  - Information or capacity: n/a; no model changed.
  - Enough data for the class: n/a.
  - Test validity: the R1 sweep is real, but too narrow. It does not render the card's main prop, the line slider or the lab, and it never reads attributes (minors 1 and 2). An invalid test is not a null.
  - Lineage and inherited guards: the wave 1 R1 and M1 rule ("no picture of a bound").
  - What it is scored against: nothing is scored. The checks are rendered-text and frame invariants.

## Phone-look list for Devin

1. **One-line page (Simple).** Open any prop: the ring and number show, but "made … ET" is behind "The story behind the number" (B1).
2. **The same page, line stepped down to its lowest (Simple and Analyst).** The headline says "95%+" with no run. Open the story and step the what-if line down too: a full bar and a "Run 1,000 nights" appear (B2).
3. **The two looks side by side** (Settings, Detail) on Tonight and on a player card: rounded, ringed and pill-shaped against flat, small-cornered and uppercase. Say whether Simple's look is the one you picked.
4. **Settings, Motion Off.** Reopen a one-line page: the ring is simply there, and nothing slides.
5. **Learn in Simple.** Check whether "Read this first" folded away is acceptable (minor 4).

## Drafted rows (not appended)

- DECISIONS (draft):
  > 2026-12-02 · App wave 2 look adversary: WOUNDED, BLOCKED on B1 (made-at stamp folded in Simple on the one-line page) and B2 (lab bar and run at a bound). Merge after the two fixes and Devin's look. Reverses if: the fixes land with the tests above and the re-read finds no new contradiction.
