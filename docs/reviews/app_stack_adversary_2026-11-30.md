# Adversary review: the unmerged app stack (agent/app-play-nights 7e26b35c), 2026-11-30

Target: `agent/app-play-nights` at 7e26b35c = main + stage (agent/app-colour-nav d7db1e62: combo screen, live card, colour
navigation) + agent/app-ui-pass (to fd4779e6) + agent/app-alt-lines (to 4c8540a0) + Play 20 nights. 36 commits, 155 files,
+18,171 / -819, all under `app/` and `docs/reviews/`. Worktree `~/Downloads/nba-wt-adv-app-stack`, branch
`agent/adversary-app-stack` (from 7e26b35c). Nothing under `nba/`, `configs/` or any ledger was touched; no commit made.

Data: the real export `data/export/latest` (export_date 2026-11-30, made 21:05 UTC, data_version 969c5dd2300b, season 2026
only), served read-only. DuckDB opened only with `read_only=True`; season 2025 never loaded. Export file mtimes and sizes
recorded before and after: the pipeline re-exported at 15:35 CT mid-review (not my doing); findings re-checked on both exports (see "Hygiene").

Servers (mine only, stopped at the end): API+web switch OFF on 8077/5377, switch ON on 8078/5378 (`app/scripts/dev.sh
--export` and `dev.sh --betting --export`); visual checks on 8143/5283 and 8144/5284. 8030/8031/8461/4291/4292 not used.

**Overall: WOUNDED.** No market, betting or desk-money leak on any new screen, the API is GET-only on every route including
the new ones, and every number I recomputed independently matched (bands, alt-line chances, script chances, the slip's
copula joint, the Play-20-nights count). What stands against a clean pass: the 20-dot plot draws a picture that disagrees
with its own caption on about half the props and its axis does not line up with its dots (U9), the slip's "(posted)" line is a different line from the one every other
screen calls the book's line on 29 props (one line everywhere / U9), "Worth a look" headlines the three biggest exploratory
script swings as something to look at, keyboard focus is dropped by the alt picker and by Play 20 nights, and the stack's
own visual gate is red.

Verdict: BLOCKED

The block is lifted when M1-M3, M5 and M6 are fixed, M4 is fixed or Devin accepts it in a DECISIONS row, and `visual.sh`
exits 0 in both switch states (M6).
No blocker-class leak was found; this is a fix-then-merge, not a rethink.

## Model class and playbook check

Class: a display and evaluation surface over existing models (MODEL_PLAYBOOK: scoring and display surface). It
adds no model and no information; it chooses which stored numbers to show and simulates a joint from stored marginals.
- **Information or capacity:** none added. Alt-line chances are the frozen ALT_RUNG_CAL map (T494, WOUNDED, display only);
  the script chances are the combo file's exploratory shifts; the joint is the stored Gaussian copula.
- **Enough data for this class:** n/a for a display. The relevant sizes: the rung map was fit on 134,462 DraftKings
  2023-24 rungs; the script shifts on 5,957-12,513 player-games per cell (combo file).
- **Test validity:** the stack's tests pin the app to its own engine (e.g. playerCard vs evaluateGameLegs), which is
  circular. I re-derived the key numbers outside the app code (Python on the export and combo file); they agree.
- **Lineage and inherited guards:** inherits LINE_CAL_LIVE's display lock (MODEL_LOCK_FROM 2026-10-30), SEPARATE_HISTORY,
  the calibrated-only convention (11-10), T491's ban on raw numbers at alt lines, PH_BETTING / PH_PRIVATE and the lens.
- **Scored against:** nothing new is scored. No holdout touch; no 2025 row read.

## Checks

| # | Check | Command / method | n | Result | Pass |
|---|---|---|---|---|---|
| 0 | Local gate | `app/scripts/check.sh --fast` (unpiped, exit 0) | api pytest 623 passed / 1 skipped; vitest 881 passed / 3 skipped (73 files); ruff, format, mypy, eslint, tsc, build, flag parity pass; artifact skipped (no baked.json) | exit 0 | PASS |
| 0b | Visual structural gate, switch OFF | `VISUAL_API_PORT=8143 VISUAL_WEB_PORT=5283 app/scripts/visual.sh --no-pixels` | 360 captures (fixtures) | **exit 1**: 26 captures with a gating finding: "target under" 104 (mostly `a.pl-name` 255x20-24), "Learn lens price word 'prices'" 12 (the stack's own copy "(no prices)", Parlay.tsx:157 and shellData.ts:53), "clipped by div.table-wrap" 6 | **FAIL (M5)** |
| 0c | Visual structural gate, switch ON | `VISUAL_API_PORT=8144 VISUAL_WEB_PORT=5284 app/scripts/visual.sh --no-pixels --betting` | 444 captures (fixtures) | **exit 1**: the same 26 gating captures and the same kinds as OFF (target under 104, price word 12, clipped 6); nothing betting-specific | **FAIL (M6)** |
| 1 | Market/betting gating on new screens | `scratchpad/crawl.mjs` (headless Chrome, CDP) on the real export: today, props, teams, KD card, KD alt 15+, KD His season, AD range popover, Props row popover, game page, combo, slip with 2 alt legs, Play 20 nights; lens hidden/shown x Simple/Analyst x light/dark x 390 (and 375 dark Simple); switch OFF (5377) and ON (5378); scan of main text for American odds, EV, edge, fee, $, "book N%", book names, odds, implied, vig, stake, bet | OFF: 120 captures (60 per lens); ON: 48 captures (390 dark, both lenses, both modes) | OFF, market hidden: **0** price/edge/EV/fee/stake/bet/book-name hits on all 12 screens. Market shown: prices appear only on Today's market panels, and "book N%" on Teams/Game rows (expected). New screens (card, alt picker, season tab, popovers, slip, Play 20 nights) carry none in either lens. ON: identical pattern (0 hits with the market hidden; betting module chrome sits outside the new screens) | PASS |
| 1b | Betting code paths | `git diff main...HEAD` grep for prices/desk; `AddToSlipSlot` usage; flag parity step | 1 diff | No new betting or desk code. Live card shows a stored price only when `lens === "market"`. Game page lost its `AddToSlipSlot` (switch ON only; m3). Flag parity: OFF bundles carry no betting marker | PASS |
| 2 | LINE_CAL_LIVE lock: no season k-of-n beside a model chance; His season shows no model number | crawl k-of-n patterns ("N of M games", "games this season", "hit N of M", "N/M") and "%" on the His season tab; read `SeasonDots.tsx`, `ComboScript.tsx` (SEPARATE_HISTORY), `PlayerCard.tsx` | 120 | k-of-n hits only on His season (the sentence "real games this season", no line, no count of hits) and Play 20 nights ("All legs hit in 13 of 20 nights", simulated, the model's own count). No season count beside a model chance on any screen; His season tab carries no percent except the card header's "100% chance to play" (m8) | PASS |
| 2b | Nothing after tip | code read `PlayerCard.tsx:339-346`; past-night card `#/player/0022600302/1629029` (11-29, final, no combo file) in `scratchpad/focus.mjs` | 1 card | With no combo file the card's "Tonight" tab still renders after tip (labelled bands; would render a chance if the night had posted lines) | minor (m1) |
| 2c | Calibrated-only, alt lines | Python port of `altLines.rungMap` on every posted prop (`scratchpad/truth.py`) | 326 posted half-line props, 220 with a checked alt line | No raw number at any alt line; ladder of shown chances (book-line line_cal + rungs) monotone in the line on all 220 (0 violations); KD 15+ = rung_cal 0.8143 | PASS |
| 2d | Calibrated-only, book line | same script, `model_p_source` | 326 | line_cal 196, rung_cal 8, **model 122 (37%)** shown as "model only" on Props rows and the card (posted line from a book other than DraftKings; `line_cal_null_reason = no_book_line`) | M4 |
| 3a | Range bands | API `q[1,4,14,17]` and `forecast_sd` vs `prop_grids` latest primary `q_grid`/`std` in DuckDB | 872 props | 0 mismatches | PASS |
| 3b | Dotplot count | `rawDotplot` ported; filled = round(20 x shown chance) | 291 drawn of 326 | filled count right on all 291; **153 of 291 (53%) draw at least one filled dot left of the line or an empty dot right of it**; 26 put dots from both sides of the line in one binned column | **FAIL (M1)** |
| 3c | Player-card script chances | independent Python (Phi^-1 of the grid's survival, script mu/sigma from the combo file) vs app `playerCard()` via a scratch vitest harness | KD pts over 20.5, 4 scripts x 2 sides | Python 0.4338 / 0.5203 / 0.5447 / 0.4269 (over); app 0.43384 / 0.52026 / 0.54472 / 0.42690. Equal | PASS |
| 3d | Slip joint, 2 alt legs | Python bivariate-normal quadrature (rho teammate pts-pts -0.012) vs `evaluateCombo` | 5 slips (KD 15+ with Sengun 12+..16+) | e.g. KD 15+ & Sengun 14+: Python 0.6559, app 0.65594; independent 0.6568; everyone plays 0.9936; incl. DNP 0.6517. All 5 agree to 4 decimals. Screen shows 65.6% / 65.7% / 99.4% / 65.2% | PASS |
| 3e | Play 20 nights count | `twentyNights` all-hit count vs round(20 x joint) | 6 slips + reduced-motion grid in the browser | 14,14,13,12,12,8 = round(20 x joint) every time; reduced-motion grid 20 cells, 13 all-hit for 66% | PASS |
| 3f | Same thing, two numbers | book line (Props, card, Worth a look) vs combo main line (slip's "(posted)") | 225 posted props with a combo main line | **29 differ** (Trae Young pts 16.5 vs 15.5; Brandon Miller ast 2.5 vs 3.5; Alex Sarr fg3m 0.5 vs 1.5) | **FAIL (M2)** |
| 3g | p_play fields | API `p_play` vs `prop_grids.p_play` / `p_play_primary` vs combo `p_play` | 326 posted; 872 rows | 0 differ by more than 0.5 points on this export (Smart 0.9866 everywhere; the 0.883 production-row field is not the primary row) | PASS |
| 4 | GET-only API and hostile inputs | `create_app` route test (`test_every_route_is_get_only`, `..._in_the_hostile_generator`, in the 623); `scratchpad/hostile.py` against 8077: POST/PUT/DELETE/PATCH on the 5 new routes; odd ids, overflow ints, NUL, encoded traversal, 5 kB query | 20 + 11 requests | every write method 405; odd inputs 404/422 with typed codes; no 500; season-log is strictly before the slate date, minutes > 0, box-score keys only | PASS |
| 5a | Keyboard: range popover | focus chance button, Enter, Escape | AD pts | opens; Escape closes and returns focus to the button | PASS |
| 5b | Keyboard: alt picker | focus "-", Enter twice; ArrowRight twice | KD pts | **focus drops to BODY on the first step off the book's line and on the step back** (the second Enter does nothing) | **FAIL (M3)** |
| 5c | Keyboard: Play 20 nights | focus "Play 20 nights", Enter, then Escape / ArrowRight | KD 15+ & Sengun 14+ | **focus drops to BODY when the panel opens; Escape does not pause (night 5 -> 7)**; keys work only after tabbing back into the panel | **FAIL (M3)** |
| 5d | Phone widths, contrast, overflow | crawl audit (`audit-dom.js`: text < 12 px, contrast < 4.5:1, overflow) at 375/390, light/dark, Simple/Analyst | 120 (+360 fixtures in 0b) | 0 overflow (scrollWidth = width at 375 and 390); 0 contrast or sub-12 px text findings; targets under 44 px on new screens: slip tabs Together/Build 177x36, Model/History 82x34 and 103x34, the slip's game select 358x36 (m9); `a.pl-name` 304x24 is a stretched link (whole row), not a real failure | PASS with m9 |
| 5e | Reduced motion | prefers-reduced-motion: reduce, Play 20 nights | 1 slip | static 20-cell grid, no controls, count matches | PASS |
| 6 | Honesty copy | crawl: "keep your money" on Today, "not advice" on every screen; pick-words (best bet, lock, smash, recommend, jackpot, ...) | 120 | "keep your money" on Today in every capture (10 of 10); "not advice" in the data line and footer on every screen (screenshots); 0 pick-word hits; but see M5 ("Worth a look") | PASS with M5 |
| 6b | U11 on Play 20 nights | code read `PlayNights.tsx`, `nights.ts`, CSS | 1 component | no sound, no animation/transition CSS, no celebration, fixed seed so "Play again" replays the same 20 nights (no re-roll). Stops at 20 | PASS |

## Findings

### Blockers
None. No leak of prices, edges, betting tools or desk money on any new screen in either switch state; no write path; no
raw model number at an alt line; no 2025 data.

### Major

**M1. The dotplot's picture disagrees with its caption on 53% of drawn props (U9 "never two answers").**
`app/web/src/combo/dots.ts:51-55` keeps a plot when the raw grid's count past the line is within one dot of
`round(20 x shown chance)`, and `app/web/src/combo/DotPlot.tsx:13` then fills the top `over` dots by index. When the two
differ by one, a filled dot sits left of the line or an empty dot right of it. Anthony Davis points over 22.5 (49%):
caption "Over 22.5 in 10 of 20 nights", but 11 dots are drawn right of the line, one of them empty. On the 11-30 export
this is 153 of 291 drawn plots. The UI-pass review counted filled dots (all right) but not their positions. Separately, with
points binned two values per column (`DotPlot.tsx:22`, `bin = ceil(range/15)`), 26 plots put a dot from each side of the
line in one column, so the comment at `DotPlot.tsx:3` ("a bin never changes which side of the line a dot is on") is false
for the drawing. Third, the axis does not line up with the dots: `DotPlot.tsx:36` caps the svg at `maxWidth = w x 1.15` px (about 200 px for points) while `.dot-axis` (`uipass.css:651`, flex, space-between) spans the whole panel (about 340 px at 390). On Kevin Durant's His season tab (points 12 to 32) the 32-point game is drawn above the axis position of about 24; the AD popover's 12/25/37 ticks run past the plot the same way. Fix: draw the ticks inside the svg at `bx(value)`, or give the axis the svg's own width. Fix for the first two: draw the plot only when `rawOver === over` (the bands still stand alone otherwise), or shift the one
boundary dot to the far side of the line (to `floor(line)` or `ceil(line)`) so that positions equal the caption; and bin
from the line outward (column edges at `floor(line)+1`) so no column straddles it. Add a test that every filled dot is
`> line` and every empty dot `< line`.

**M2. The slip's "(posted)" line is not the line every other screen calls the book's line.**
`app/web/src/combo/ComboBuild.tsx:53-62` offers `offerableLines(grid)` = the combo file's `main_line` and labels it
"(posted)" (line 196). DECISIONS 2026-11-30 14:30 made the book's posted line the one line everywhere, and the card,
Props rows and Worth a look follow it. On 29 of 225 props with both, the slip shows another line: Trae Young points
15.5 "(posted)" on the slip vs "Points over 16.5 · 44%" on Props and the card. A reader sees two posted lines and two
chances for one prop. The Explore screen's Model rows and the Together/Target framings read the same combo `main_line` (`combo/script.ts:203,307`, `engine.ts:668` `mainLineLegs`), so for those 29 props Explore and Props disagree too. Fix: offer the book's line from the game detail (already loaded at line 27) as the posted leg, and
only when the combo grid's chance there matches the page's whole percent (the `playerCard` rule c); else offer no posted
leg for that stat and say why. At minimum stop calling the combo main line "posted" when it differs.

**M3. Keyboard focus is dropped by the alt picker and by Play 20 nights.**
(a) `app/web/src/pages/PlayerCard.tsx:232-241`: `PropSlot` renders `PropBlock` at the book's line and `AltBlock` elsewhere,
passing the same `AltPicker` as a child; crossing the book line swaps the parent component, the picker remounts, and focus
goes to `<body>` (measured: after Enter on "-", `document.activeElement` is BODY; the second Enter does nothing). The same
happens when "-" or "+" becomes disabled at an end. (b) `app/web/src/combo/PlayNights.tsx` (the `!open` branch returns a
different tree): pressing "Play 20 nights" unmounts the button and mounts the panel without moving focus, so focus is on
BODY while frames run; Escape/Space/ArrowRight are handled only by the section's `onKeyDown`, so Escape did not pause
(night 5 -> 7). WCAG 2.4.3 and 2.2.2. Fix: (a) render one wrapper per prop that always holds the picker and switches only
the body below it, or move focus to the matching `.ap-step` after `onLine`; focus the other step when one becomes disabled.
(b) focus the Pause button (or the panel with `tabIndex=-1`) on open, and listen for Escape at the document while playing.

**M4. 122 of 326 posted props (37%) show a raw model chance, labelled "model only".**
`PropLine.tsx:63` and `PlayerCard.tsx:130` print `model_p_over` when `model_p_source === "model"`; on 11-30 these are props
whose posted line comes from a book other than DraftKings (`line_cal_null_reason = no_book_line` on 647 of 872 rows). This
follows the 11-10 convention (DECISIONS row at 1268: "without a book line, 'model only'"), so it is not new in kind, but
the stack spreads it to new screens (Props rows, the card's fallback block, both with a dotplot), and the review brief's
lock reads "no raw model probability shown as a chance anywhere" (T491: raw is overconfident by 2-5 points at 80-90%).
These two rules disagree; Devin decides. Recommended: show no chance at a non-DraftKings posted line (labelled bands
only, as the alt picker already does at `altLines.ts:114`), which also removes the inconsistency that the same prop
shows a chance on the row but "no checked chance" in the picker at the same line.

**M5. "Worth a look" frames the night's three largest exploratory script swings as something to look at.**
`app/web/src/pages/Today.tsx:276` ("Worth a look") over `topMoversAt` (largest |change| of the exploratory script shifts).
On 11-30 it reads "If it's a grind, Daniss Jenkins under 16.5 points goes 53% -> 62%" and two more grind unders. The
chance of a grind (about 26%) is not on the row, the list is a max over many noisy shifts (the largest are the most
likely to be overstated), and the title is the language of a tip. The early-guess note is below the list. Honesty item 6
("nothing reads as a pick") fails on the home screen's first section. Fix: retitle ("How a game script moves chances" or
"Biggest script swings"), put the script's own chance on each row ("if it's a grind (about 1 in 4 games)"), and move the
exploratory line above the list. Keep it out of any ranking by side.

**M6 (gate). The stack's own visual structural gate is red.** See check 0b: the copy "(no prices)" added by the stack
(`app/web/src/pages/Parlay.tsx:157`, `app/web/src/shellData.ts:53`) trips the Learn-lens price-word rule on 12 captures;
104 "target under 44px" findings are mostly `a.pl-name` whose real target is the stretched `::after` (whole row,
`uipass.css:322`), i.e. a checker false positive the stack introduced without teaching the checker; 6 captures clip a
table header. check.sh --fast does not run the visual layer, so the branch reported "checks exit 0" while this gate fails.
Fix: reword to "(chances only)", teach `visual-check.mjs` to measure a stretched link's `::after` box, fix the clipped
header, and require `check.sh --visual` (both switch states) before merge.

### Minor

- **m1. "Nothing after tip" holds only when a combo file exists.** `PlayerCard.tsx:343` renders the fallback block when
  `combo === null` regardless of tip, under a tab still called "Tonight" (11-29 Luka Dončić card after the final). Fix:
  use `Date.now() >= tip` (already computed as `open` at line 338) for every block, and say "Before tip" for past nights.
- **m2. The tip clock is read once.** `hasTipped(game, clock)` uses the API's clock at load time; a card or slip left
  open past tip keeps the alt picker and Build legs open. Fix: re-evaluate against `Date.now()` on a 30 s timer or on
  focus.
- **m3. Switch ON: the game page lost `AddToSlipSlot`** (main `pages/Game.tsx:56`; gone in the restyle). Scope change not
  stated in the UI-pass note. Fix: restore it on the new row or record the removal.
- **m4. Simple mode shows decimals: the slip result reads "65.6%" and "a factor of 1.00"** beside "Together: 66%" in the Play panel; the UI-pass
  note says Simple uses plain words. Same value at two precisions on one card. Fix: whole percent in Simple.
- **m5. `altLines.ts:92` comment says rung entries are used "only when the file is for the same book line the prop shows";
  the code does not check `rung_cal.main_line === p.line`** (`ComboBuild.tsx:41-46` does). Behaviour is safe (rungs are
  checked chances at their own lines and the ladder is monotone on all 220 props), but the comment is wrong. Fix the
  comment or add the check.
- **m6. Popover dotplot is very small at 390 px** (dots about 5 px, axis labels 12/25/37); the U3 dotplot is hard to count
  on a phone. Fix: full-width plot inside the popover.
- **m8. His season tab sits under the card header's model number** ("100% chance to play", `PlayerCard.tsx:295`). Not a prop chance, so not the LINE_CAL_LIVE lock in letter; hide the header's chance on the season tab to keep the tab model-free as its own text promises.
- **m9. New tap targets under 44 px:** slip tabs Together/Build (36 px tall), Explore Model/History (34 px), the slip's game select (36 px). Fix: `min-height: 44px` on `.seg-btn`/tab and select in combo.css.
- **m7. Disclosed residual widened.** `/api/season-log` serves every locked-window outcome per player; with `/api/slates`
  that is the same join already accepted on 11-10 (DECISIONS 02:51). No screen pairs them. Note it in that row.

## Corrected family and power note
No statistical claim is made by the stack, so no BH family applies. The numeric checks are exact identities (n listed per
row), not estimates; "underpowered" does not arise. The only inferential claim near this work, that rung-calibrated
alt-line chances are honest, rests on T494 (WOUNDED; the gain is the main line) and the live alt-rung log, neither of
which this review re-tests.

## The single biggest risk
A newcomer reads a picture or a list as an answer the numbers do not give: the dotplot showing 11 nights over while the
text says 10 (M1), or "Worth a look" read as tonight's picks (M5). Both are exactly what UX_PLAYBOOK U9 and the honesty
rule exist to stop.

## Not verified
- The artifact (single-file) build: skipped by check.sh (no baked.json).
- Pixel baselines (ran `--no-pixels`), and screen-reader output beyond aria attributes.
- Live card behaviour during a real game (fixtures only in the visual check; no live capture tonight at review time).
- The 4a pairing branch interaction (not in this stack).
- Full 375 px matrix (375 only in dark Simple, both lenses; 390 in every combination).

## Recommended changes (not applied)
M1-M6 fixes as written above; then re-run `check.sh --fast`, `check.sh --visual` and `check.sh --visual --betting`, and
this review's scratch scripts (paths in the hand-back) on the next export.

**Merge recommendation for the stack:** do not merge to main yet. Fix M1-M3, M5, M6 on `agent/app-play-nights` (all
app-only, small), get Devin's call on M4, then a short re-review of the diff only. Stage can keep serving the current
build to Devin's phone meanwhile; nothing found is a leak.

## Drafted rows (not appended)
- DECISIONS (draft): `| 2026-11-30 | APP, adversary review of the app stack (agent/app-play-nights 7e26b35c) WOUNDED / BLOCKED: no gating leak, GET-only, numbers re-derived and equal; blocked on dotplot positions vs caption (M1), slip "(posted)" line vs the book line (M2), keyboard focus (M3), "Worth a look" framing (M5), red visual gate (M6). M4 (raw "model only" chances at non-DraftKings posted lines) is Devin's call. | docs/reviews/app_stack_adversary_2026-11-30.md | Re-review finds the fixes introduce a new two-answers case. |`

## Hygiene
- Export: `stat -f "%m %z"` of the five files in `data/export/latest` before and after: changed during the review, at 15:35:49 CT (the pipeline's scheduled afternoon re-export: new sizes and made_at, not a write by anything I ran; my only connections were the API's `read_only=True` and my own `read_only=True`). The number checks ran on the 15:05 export; I re-ran `truth.py` on the 15:35 export (fresh API on 8079): the findings reproduce with new counts: M1 159 of 297 drawn plots (29 straddling columns), M2 31 of 225, M4 129 of 330 model-only; bands 0 of 872 mismatched; alt-line ladder monotone on 220 of 220; KD 15+ still 0.8143; p_play 0 of 330 differ.
- DuckDB: every connection `read_only=True`. No season 2025 row read. No commit; only this file written in the repo.
