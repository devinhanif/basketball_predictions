# App wave 2: the soft orbit look, and fewer words (2026-12-02)

Branch `agent/app-wave2-look`, from 17b031dc (wave 1 with its fix round). Devin chose direction C, "soft orbit", from three mock-ups, and asked for "way less words".

Clock (from `date`): first session 15:33:09 to about 16:45 CST (Devin paused everything at 16:40); resumed 21:52:44 CST; end time in the hand-back.

## Commits

| Unit | Commit | What |
|---|---|---|
| Re-read fixes (first, at the bottom) | 4d556cbb | R1: one prop-chance printer, so a bound is the one number for its state everywhere; the five minors. **Corrected 2026-12-03:** the bound-everywhere rule was provisional; Devin chose exact numbers for checked chances (see Fix round, group 2) |
| 1. Design layer | fc2ac3c6 | Outfit + Plus Jakarta Sans, no fixed-width face; `orbit.css` tokens for both looks; `Ring`; motion |
| 2. Every page | c5f2c9b7 | rings on the card and the one-line page; tabs, briefing, tiles, popovers |
| 3. Fewer words | see the hand-back (committed with this report) | Simple folds explanations behind taps; Analyst keeps them open |

## The two looks

- **Simple (the full soft orbit).** Rings for the headline chance, big rounded cards (26 to 30 px) with a soft gradient, pills for every chip and tab, sentence-case labels, a faint ring of glow on filled dots, generous space, springy motion. The fewest words: explanations are one tap away.
- **Analyst (denser and flatter).** The same two faces, but small corners (4 to 10 px), flat panels with thin 1 px rules, no gradients or glow, small uppercase labels, tables, ladders, quartiles and alt lines left open. Motion is quick and settles without a bounce. Numbers come first.

Switching looks changes the corners, the depth, the label case, the density and whether the ring is drawn. The difference shows in one glance (see the screenshot pairs below).

## Unit 1: the design layer

- **Type.** Fonts are self-hosted from @fontsource 5.3.0, pinned exactly, with the latin subset and the OFL licences in `app/web/src/fonts`:
  - Outfit 400 to 700 for headlines and numbers;
  - Plus Jakarta Sans 400 to 700 for sentences.

  Unbounded, Martian Mono, Manrope and DM Sans are gone from the package, the bundle and every stylesheet. The old "mono" role is now the display face with tabular numerals, so no fixed-width face is used anywhere, canvas labels included. The colour test scans every stylesheet and script for a fixed-width face.
- **One place.** `orbit.css` is loaded last and holds the type, radii, depth, spacing, pills, dot glow and ring styles for both looks. The job colours (`colour.css`) are untouched, and its contrast checks pass.
- **Ring (`Ring.tsx`).** An SVG arc whose drawn length is exactly the chance times the circumference; a test checks every whole percent from 6 to 94.
  - The number inside comes from the one prop-chance printer and is whole from the first frame.
  - There is no ring at a bound, for NaN, or outside 0..1; a tapped chance only uses a ring when the ring's number equals its text. **Corrected 2026-12-03:** a checked chance is never at a bound now, so a 97% checked chance draws a 97% ring; only a model-only bound has none.
  - It draws in once under `data-motion="full"` (keyframe `m-ring`). That keyframe is the one named exception to "transform and opacity only", like the bars, and the test pins it.
  - With motion off, or under reduced motion, the arc is simply there.
- **Motion.**
  - Simple: a springier ease, and entrances and sheets that rise with a slight scale. Labels rise instead of typing, and the scan line is off.
  - Analyst: quick durations with a settling ease (it was linear), and it keeps the one-pass scan.
  - Unchanged: bars still slide, and dots still re-run.

## Unit 2: every page

- **Rings.** The chance is drawn as a ring:
  - on the player card, for each prop, the picked line and the fallback;
  - on the one-line page's model tile, in Simple.

  In Simple the tile's text number stays in the DOM for readers, and is visible in Analyst.
- **Tabs.** The five tabs are in sentence case. The current tab gets a soft pill behind its icon in Simple and a flat filled cell in Analyst.
- **Briefing.** Tonight's briefing is a calm sentence, no longer typed out with a caret, so no half-typed time is ever on screen.
- **Shapes.** Tiles, chips, popovers, tables, avatars and Explain panels are soft in Simple and small-cornered in Analyst.

Screens, with before and after screenshots, all under `app/web/.visual/` (git-ignored):

- **Before** (old look, real export, 16:03, pre-tip): `orbit-before/<screen>-375-simple-dark.png` and `-375-analyst-light.png`.
- **Before, same clock as after** (the pre-look tree, real export, about 22:00, after tip): `orbit-before-now/…`.
- **After** (real export, about 22:00): `orbit-after/<screen>-{375,1280}-{simple,analyst}-{dark,light}.png` and `<screen>-375-simple-dark-motionoff.png`; the final quick pass is in `orbit-final/`.
- **Structural pass over every route** (fixtures, 372 captures each, switch off and on): `off/current/`, `on/current/`.

Screens: tonight, teams, game (result, players, how the teams play), game under the market lens (sportsbooks), props, player card, one-line page with its run, slip (together, build, finder), Explore, Learn (shapes), Record, Scorecard, Key terms, Settings, error codes, not-found. Welcome and tour, the menu, the empty and error states, and the betting-build screens are covered by `visual.sh` (switch off and on), not by the real-export pass.

## Unit 3: fewer words

Method: in Simple, each screen keeps its heading, the number as a frequency, its picture and at most a short line. Explanations move behind a tap; Analyst keeps them open.

- **Every page heading:** the description folds behind "About this screen".
- **Prop rows:** the alt-lines preview is Analyst's.
- **Game cards:** the full team names are Analyst's (they stay in the link's label).
- **Props screen:** the door under each game reads "the whole game".
- **How the teams play:** each factor's meaning and its scale line move into the factor's "i". One line in the open says how to read the scales.
- **The card's game-shape bars:** "How to read the bars" is a tap.
- **The run's closed state:** the line under "Run 1,000 nights" is Analyst's.
- **Error codes:** "Why, and what to do" is a tap. It is open on the code you came for.
- **One-line page:** the lab, the what-ifs, "In plain words", the heads-up, the stored forecast and what the player knows go into one tap, "The story behind the number". Kept in the open: the line card, the chance with its ring, the record, the model panel and the run.
- **Learn:** "Read this first" is a tap.
- **Key terms:** each definition is a tap, and the term you followed is open.

Words visible in `<main>` at 375 px, Simple, dark, on the real export, both columns at the same clock (about 22:00 CST, every game tipped).
"Before" is the pre-look tree (17b031dc) and "after" is this branch. Source: `orbit-look.mjs`, files `app/web/.visual/orbit-before-now/words.json` and `orbit-final/words.json`.

| Screen | Before | After |
|---|---|---|
| Tonight | 259 | 259 |
| Teams | 987 | 667 |
| Game | 779 | 581 |
| Game, market lens | 1,333 | 1,135 |
| Props | 864 | 554 |
| Player card (tipped: the card is closed) | 79 | 79 |
| One-line page | 1,434 | 464 |
| Slip | 141 | 144 |
| Explore | 134 | 137 |
| Learn (eight shapes) | 496 | 368 |
| Record | 482 | 443 |
| Scorecard | 749 | 729 |
| Key terms | 585 | 133 |
| Settings | 241 | 231 |
| Error codes | 1,468 | 895 |
| Not found | 37 | 37 |
| **Total** | **10,068** | **6,856 (minus 32%)** |

Pre-tip counts of the old look, taken at 16:03 before the pause: player card 461, one-line page 1,541, game 762.
After the pause every game had tipped, so a pre-tip after-count was not possible. The table compares the two trees at the same clock.

Required lines kept visible, unchanged:
- the frequency form of a chance;
- what a range is;
- "Our game model's number is not checked against results.";
- the dots line and the disagree line (they move with the dots, behind the same tap, so each is still said once wherever dots are drawn);
- "model only";
- the made-up-nights line under a run's tally;
- the market-source line under prices;
- the data stamp line on every screen.

Reworded: one line, the bound reason.
- In the re-read fix (4d556cbb), "No run of made-up nights here: the chance is only known to be above 95%, and a run or a dot picture would have to show an exact number we do not have." became "The headline shows this chance as a bound, so no run of made-up nights is drawn here."
- **Corrected 2026-12-03 (group 2):** it is now "This model-only chance is shown as a bound, so no run of made-up nights is drawn here.", because only a model-only number is ever shown as a bound.

## Not done

- Unit 3 cut 32%, not half (see the table).
  - Scorecard, Record, the market lens's sportsbook tables and Settings were barely cut.
  - Player and one-line pages could not be counted pre-tip after the pause (every game had tipped by 22:00). The before and after counts in the table are at the same clock.
- A strip's end ticks drew at 11 px inside the new fold, and the structural check caught it. The fix sets the ticks at 14 px. The game cards' chips are now in sentence case in Simple.

## Checks (final run, 22:19:51 to 22:45:37 CST, each run directly)

- `app/scripts/check.sh --fast`: exit 0. api 684 passed, 2 skipped; web 101 files, 1,184 passed, 12 skipped; flag parity passed, 21 markers checked.
- `app/scripts/check.sh --fast --betting`: exit 0, same counts.
- `app/scripts/visual.sh --no-pixels` (8172/5312): exit 0. 372 captures, 0 gating findings.
- `app/scripts/visual.sh --betting --no-pixels`: exit 0. 456 captures, 0 gating findings.
- Drive test on the real export (8171/5311): RUN DRIVE OK, exit 0. 4 runs; each final tally equals round(1,000 x chance).
- `orbit-look.mjs --quick` on the real export: ALL OK. No sideways scroll at 375 px; 0 elements in a fixed-width face on any screen.

## Fix round (adversary review d5c5f3e3, WOUNDED; 2026-12-02 to 12-03)

### Group 1: 9722710c (2026-12-02, 23:08 to 23:29 CST)

- **B1.** "Forecast made <time>, before tip" (`madeAtOf` + `stamp`) is in the open beside the chance in both looks: on the one-line page's headline tile, and on the card's main prop, fallback block and picked line.
  - Test: `wave2Fix.test.ts` renders each in Simple and Analyst with every closed `<details>` body removed. Removing the line from the headline fails 2 tests.
- **Minor 1.** The card's main prop (`PropBlock`, now exported) and the line slider are swept at the ends, and `r1Bound.test.ts` checks attribute values (aria-label, title), not just text with the tags stripped.
  - The mutants M1, M3 and M11 now fail.
- **Minor 2.** The pop-up's loader and body are split (`loadSourced`, `SourcedBody`).
  - Test: `failedFetch.test.ts`. Mutant W2 now fails.
- **Minor 4.** Learn keeps "These are descriptions of games that already happened. They are not a forecast…" in the open in Simple.
- **Minor 5.** `index.html` preloads Outfit 600 and Plus Jakarta Sans 400; the build rewrites them to the same hashed files. Arial-based fallback faces carry `size-adjust` and ascent/descent overrides measured in Chrome, so the first paint keeps the same width and line box.
- **Minor 6.** Canvas labels are 12 px (`RunNights.tsx`, `RunSlip.tsx`).
- **Minor 7.** The `mono` class is renamed `idtext` everywhere. The card's description folds behind "About this screen" in Simple.
- **Checks:** both fast checks exit 0 (api 684 passed; web 1,208 passed); visual 372 captures, 0 gating; real-export drive RUN DRIVE OK.

### Group 2: B2 and the bound policy (2026-12-03)

Devin's answer: **"Exact number"**. A checked prop chance prints as its exact number everywhere (97% is 97%), and its run and dots are drawn. The bound ("95%+", "<5%") stays only for model-only numbers: the minutes what-if, and any other labelled model-only chance. This replaces the provisional bound-everywhere rule of 4d556cbb.

- **The printer.** `format.chanceText(p, digits, modelOnly)` and `breakdown_pure.chance_text(p, model_only)`: checked prints exact, model-only keeps the bound. `atModelBound(p, modelOnly)` says when a model-only number sits at a bound. Every printer routed in 4d556cbb still goes through it, plus four the review found unrouted:
  - the lab's `ProbBar`, its aria-label included. It draws no bar for a model-only number at a bound;
  - `RunBlock`, through `runnableStates`: a model-only state at a bound gets the bound reason and no run;
  - the Tonight mover sentence (`home.ts`);
  - the card's game-shape bars' aria text (`ScriptBars.tsx`).
- **The lab.** The big numbers, the bar, the run, the 20 dots and the strip's coloured split all take the lab's state: checked (exact) at the stored minutes, model-only (bounded) once the minutes move.
- **Runs and dots.** At a high checked chance they come back: the bound branches on the card are removed, and `pointOf` passes every checked chance. At a model-only bound there is still no run, no dots and no bar, and the bound reason shows.
- **Tests.** Restated for the policy: `r1Bound.test.ts`, `wave2Fix.test.ts`, `ring.test.ts`, `wave1Fix.test.ts`, `format.test.ts`, `leg.test.ts` and `slider.test.ts` in the web app, and `test_r1_bound.py` in the API.
  - Swept: the fixtures, synthetic 97% and 3% lines, and the real-export dump (`RUN_PROPS_REAL`).
  - What they assert: checked prints exact in the text and in the aria-labels, with the run offered; model-only at a bound prints only the bound, with no run and no bar.
  - API real-export sweep: 114 end states, 0 bad. Example: "Our model gives Daniss Jenkins 96% to go over 2.5."
- **Reverts that fail:**
  - the card's main prop printed as a bound: 3 tests fail;
  - the line slider printed as a bound: 1 fails;
  - the lab bar reverted to its unrouted form: 1 fails;
  - the API sentence printed as model-only: 1 fails.
