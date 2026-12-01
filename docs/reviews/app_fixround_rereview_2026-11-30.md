# Adversary re-review: the app fix round (agent/app-play-nights 7e26b35c..0da8be39), 2026-11-30

Target: `git diff 7e26b35c..0da8be39` (29 files, +662 / -97, all under `app/web/` plus the fixer's note
`docs/reviews/app_fix_round_2026-11-30.md`; nothing under `app/api/`, `nba/`, `configs/` or any ledger). Review worktree
`~/Downloads/nba-wt-adv-fixround`, branch `agent/adversary-app-fixround` (from 0da8be39). Prior review:
`agent/adversary-app-stack:docs/reviews/app_stack_adversary_2026-11-30.md` (BLOCKED on M1-M3, M5, M6; M4 Devin's call).
Devin's call on M4 (DECISIONS 2026-11-30 16:35): hide raw "model only" chances everywhere, "No checked chance at this
line yet" plus bands.

Data: the real export `data/export/latest` (export_date 2026-11-30, made 22:50 UTC, data_version 969c5dd2300b; manifest
seasons [2026]; files dated 17:05 CT; the pipeline re-wrote it at 17:35 CT, made_at 23:35 UTC, same data_version, see Hygiene), served read-only by my own API on 8087 (web 5387,
switch OFF). Visual gate on fixtures: 8153/5293 (OFF) and 8154/5294 (ON). Python reads went through the API only; no
DuckDB connection of my own was opened. I did not open the leg breakdown or Swipe screens against the export (the
breakdown reads the box-score history, whose `box_history_seasons` include 2025); those were checked by rendering the
components on synthetic inputs instead. The fixer was refused a local API; I was not (dev.sh started normally).

**Overall: WOUNDED.** M1, M2, M3, M5 and M6 are fixed, and I re-derived each one myself (an independent Python port of the
dots, a scratch harness over the whole export, headless Chrome driven by keys, a hit-test of the real tap area). M4 is
fixed on every screen the fixer touched, but not everywhere. The leg page's "The model" panel and its "Other lines, side by
side" table still print raw model-only chances, under a headline that now says "No checked chance at this line yet". That
is a new two-answers case on one screen. Swipe's card slider still prints them too. On this export that covers 136 of the
162 posted model-only props, plus every reference-line prop on the leg page.

Verdict: BLOCKED

The block lifts when N1 (below) is fixed and pinned by a test. Nothing else here blocks. N2-N5 are minor or latent and
can go in the same small commit or be recorded.

## Model class and playbook check

Class: a display surface over existing models (MODEL_PLAYBOOK: scoring and display surface). The diff adds no model and no
information. It changes which stored numbers are shown (M4), which line the combo screens use (M2), and how 20 dots are
drawn (M1).
- **Information or capacity:** neither. No new input; the combo engine, the rung map (ALT_RUNG_CAL, T494) and line_cal
  (T493) are unchanged.
- **Enough data for this class:** n/a for a display. The relevant sizes: 872 props on the export, 199 with a
  checked chance at the book line (192 line_cal, 7 rung_cal), 162 posted model-only, 511 reference lines.
- **Test validity:** the fixer's M3 pin is source-level (it greps for `.focus()`) and does not test behaviour; I replaced it
  with a keyboard run in Chrome. The fixer's M4 real-export test covers Props rows and the player card only, which is why
  it missed N1. Its real-export cases had not been run; I ran them (below).
- **Lineage and inherited guards:** LINE_CAL_LIVE's display lock (frozen; one look at >= 200 games), SEPARATE_HISTORY,
  calibrated-only (DECISIONS 11-10, tightened by Devin 11-30 16:35 to "hide raw everywhere"), T491's ban on raw numbers
  at alt lines, PH_BETTING / lens gating, GET-only API.
- **Scored against:** nothing is scored. No holdout touch; no 2025 row read by me.

## Checks

| # | Check | Command / method | n | Result | Pass |
|---|---|---|---|---|---|
| 0 | Local gate | `app/scripts/check.sh --fast` (unpiped; log in scratch `check_fast.log`) | api pytest 623 passed / 1 skipped; vitest 889 passed / 7 skipped (74 files) | exit 0: ruff, ruff format, mypy (111 files), eslint, tsc, build, flag parity (OFF bundle carries no betting marker) all pass; artifact skipped (no baked.json) | PASS |
| 0b | Fixer's real-export tests (never run before) | `PH_API=http://127.0.0.1:8087 npx vitest run src/fixRound.test.ts src/combo/dots.test.ts` (exit 0); verbose rerun prints the counts | 872 props | 19/19 pass. M1: 166 plots, 82 nudged, 0 wrong-side, 0 mixed columns. M2: Trae Young pts book 16.5 (rung_cal), combo main 15.5, never offered at 15.5. M4: 673 unchecked props x 2 modes, 334 rows and 306 card blocks, 0 rendered chances | PASS (scope: rows and card only) |
| M1a | Dots on the right side, caption = picture | independent Python port of `rawDotplot` + `dotColumns` + tick placement (`scratch m1.py`), every prop via the API | 199 checked props; 166 drawn (33 have no plot because the raw count is off by more than 1) | 0 filled dots at or below the line, 0 empty dots above it, 0 count-vs-caption mismatches, 0 columns holding both sides (30 plots binned 2 values per column), 0 ticks off their own column; dots sorted after the nudge. 82 of 166 (49%) move one boundary dot, always by exactly 1 unit | PASS |
| M1b | Axis lines up with the dots in the real DOM | headless Chrome 390 px (`scratch kb.mjs`, `card.mjs`): svg vs `.dot-axis` box, letterboxing, tick centre vs its computed x, circle x vs the line mark | 9 Props popovers, 3 KD card popovers, 4 KD His-season plots | axis width = svg width and same left edge on all 16 (e.g. 204/204 px, 169/169); letterbox <= 0.01 px; tick offset <= 0.01 px; 0 circles on the wrong side of the drawn line. KD His season points: ticks 12 / 22 / 32 under their own columns (was ~24 under the 32-point dot) | PASS |
| M2a | Slip / Explore line = book line | scratch harness `vt/m2.test.ts`: `withBookLines` + `offerableLines` + `scriptView` over every combo player-stat, compared with the game page's book line | 872 combo stats; 192 offered posted legs; 1,536 Explore rows | 0 posted legs at a line other than the book's, 0 offered without a checked chance, 0 where the game page has no prop or a reference line; 0 of 1,536 Explore (Scripts) rows off a checked book line. The 29-31 earlier mismatches now offer no posted leg (0 re-pointed on this export) | PASS |
| M2b | Same line, same number | same harness: whole percent of the slip's single-leg chance vs the page's | 192 | 1 of 192 differs: Tari Eason 3PM over 0.5, slip 0.645 (shown "65%" in Simple, new in this diff) vs page 0.64498 ("64%"); the card refuses the same prop as "disagrees" | minor (N3) |
| M2c | Book line labelled consistently | harness `vt/trae.test.ts` | 7 rung_cal book lines with no posted leg | all 7 are offered on the slip as "(N+, alt line)" with the same chance as Props (e.g. Trae 16.5: 0.4415 both); Props and the card call that line "the book's line" | minor (N4) |
| M3a | Alt picker focus by keyboard | Chrome, KD card: focus "-", Enter x3; "+" Enter x3 across the book line; Space x25 to both ends; ArrowRight x2; "Back to the book's line" | 1 card, 4 pickers | focus stayed on the stepper every time (BUTTON[ap=lower] / [ap=higher]), including across the book line (picker remounts) and at the ends (focus moves to the other step); Back link returns focus to "-" | PASS |
| M3b | Play 20 nights focus and Escape | Chrome, slip with KD 15+ and Sengun 14+ (alt legs), focus button, Enter | 1 slip | on open focus is on the Pause toggle (`[pn=toggle]`); Escape inside the panel pauses (night 5 -> 5); Escape with focus on BODY pauses (night 8 -> 8) | PASS |
| M4a | No raw chance on rows and cards | Chrome crawl (`scratch m4.mjs`): Props + 7 game pages + 8 model-only cards, Learn/Market x Simple/Analyst; plus 0b | 162 posted model-only props; 64 captures | 0 rows or card blocks with a percent beside a model-only prop | PASS |
| M4b | No raw chance on the leg page | render `ModelPanel`, `Ladder` (pages/LegHistory.tsx) and `Headline` (pages/LegLine.tsx) on one synthetic model-only row shaped like `breakdown.py:_ladder` (`vt/m4leg.test.ts`) | 1 synthetic row; 136 export props have no calibration anywhere | Headline: "No checked chance at this line yet". Same page, Model panel: "goes over 20.5: **61%** model only"; Other lines table: "**61%** model only". The API keeps `model_over` when the prop has no calibrated number anywhere (`forecast.py:150-155`, `breakdown.py:507-509`) | **FAIL (N1)** |
| M4c | No raw chance on the Swipe slider | `read()` (slider.ts:239-253) with `line_cal_null_reason = no_book_line`, no rung_cal | 1 | returns `p_over 0.38, source "model"`, label "model only, not calibrated off the main line"; `CardDetail.tsx:228-240` prints it as the big number (Swipe is in the Learn lens) | **FAIL (N1)** |
| M5 | Worth a look leads with the script's chance | Chrome on Today, Simple and Analyst | 3 movers | "Early guess: not yet tested against real games. EXPLORATORY" now above the list; each row: "A grind is about 1 in 4 tonight. If it happens, Daniss Jenkins under 16.5 points goes 53% -> 62%." Movers now use only checked book lines (`hasChecked`). Title still "Worth a look" (Devin's call, 16:20 row) | PASS |
| M6a | Visual gate, switch OFF | `VISUAL_API_PORT=8153 VISUAL_WEB_PORT=5293 app/scripts/visual.sh --no-pixels` | 360 captures | exit 0; 0 gating findings (was 26 captures / 104 target, 12 price word, 6 clipped) | PASS |
| M6b | Visual gate, switch ON | `VISUAL_API_PORT=8154 VISUAL_WEB_PORT=5294 app/scripts/visual.sh --no-pixels --betting` | 444 captures | exit 0; 0 gating findings (was 26 captures, same kinds as OFF) | PASS |
| M6c | Is the stretched-link measurement honest? | read the change (`visual-check.mjs:192-199`); grep every `::after` with `position:absolute` + inset 0 in the CSS; hit-test the real tap area in Chrome at 375 px (`scratch tap.mjs`: 12 x 8 `elementFromPoint` grid over each row) | 21 Props rows, 17 game-page rows, Simple and Analyst | only `.pl-name::after` qualifies (`uipass.css:322`). Real target = the whole `li.pl`: 57-118 px tall, 88-91% of the row's points hit the link (the rest are the chance/info buttons above it), the tallest clickable column is the full row height. The rule measures what a finger hits; it is not a loosened gate. Robustness nit: the walk starts at `el.parentElement`, so a positioned link would be over-measured (N5) | PASS |
| R1 | Market gating, betting code | diff read: only new betting touch is `AddToSlipSlot` back on Game rows (`BetSlots.tsx:7-11` returns null when `BETTING` is false; module excluded from the OFF bundle by the flag-parity step in 0) | 1 diff | no price, edge, fee or book word added; `.pl-slot` only renders when the switch is ON | PASS |
| R2 | LINE_CAL_LIVE lock | diff read; KD His season tab text in Chrome | 1 card | no season k-of-n added beside a model chance; m8 fix verified (His season tab shows no "chance to play") | PASS, with N2 latent |
| R3 | Nothing after tip; the clock keeps moving | Chrome: card for WAS at CHA (tip 00:00 UTC) opened at 23:43 UTC and left open, no reload, read 45 s after tip (`scratch tip.mjs`) | 1 card + slip | 23:43:51Z: open, 4 pickers. 00:00:47Z (same tab, no reload): "WAS at CHA has tipped, so combo mode is closed for it", 0 pickers, the only percent left is the header's chance to play. Slip Build at 00:00:50Z offers 5 games, without 0022600312/313 (tipped 00:00) | PASS (m1, m2 verified live) |
| R4 | GET-only | diff has no `app/api` change; the new `WithBook` wrapper calls `api.game` (GET) | 0 API lines | unchanged | PASS |

## Findings

### Blocker

**N1. M4 is not done "everywhere": the leg page and the Swipe slider still print raw model-only chances, and the leg page
now gives two answers.**
- `app/web/src/pages/LegHistory.tsx:105` (`ModelPanel`): `const p = row ? rowModel(row, side) : m.p_hit;` prints
  `modelPct(p)` with a "model only" tag.
- `app/web/src/pages/LegHistory.tsx:178` (`Ladder`, "Other lines, side by side"): `const p = rowModel(r, side);` prints
  `modelPct(p)` per line with `<CalTag source={r.model_source} />`.
- The fixer gated only `Headline` and `NoHistory` in `pages/LegLine.tsx:149,245`, so on one leg page the headline says
  "No checked chance at this line yet" while the Model panel and the table say "61% model only".
- The API still serves those numbers: `forecast.py:150-155` hides a model-only number only when the prop is calibrated
  somewhere else ("Props with no calibrated number anywhere keep their model-only chances"). On 11-30 that is 136 of 162
  posted model-only props, and every reference-line prop on the leg page ladder.
- `app/web/src/CardDetail.tsx:228-240` (Swipe's "line slider", Learn lens): `read()` at `slider.ts:239-253` returns the raw
  `p_over` with `source: "model"` for exactly those props, and the card prints it as the big number. `Explore.tsx:278`
  (the leg page's market-lens explorer) reads the same `read()`.
- Fix (app only): in `ModelPanel` and `Ladder` use
  `const p = chanceSource(row, m) === "model" ? null : ...` / `r.model_source === "model" ? null : rowModel(r, side)`,
  and say "No checked chance at this line yet" in the cell. In `CardDetail.tsx` and `Explore.tsx` treat
  `r.source === "model"` as no reading (the existing `ls-nocal` branch). Or, better, add one guard in `slider.ts` `read()`
  that turns the model-only return at lines 239-253 and 260 into `hidden(input, line)`, so every consumer inherits it.
- Pin it with a test that renders `ModelPanel`, `Ladder`, `Headline` and `LineSlider` with `model_source: "model"` and
  asserts no `\d+%`, then extend fixRound's real-export M4 case to `/api/legs/...` for the model-only props. The API's
  `no_cal_here` could also be tightened to hide every `source == "model"` number (an `app/api` change), but Devin's
  decision names the screens, so the web guard is enough.

### Minor / latent

- **N2 (latent). `withMainLine` keeps the combo file's `hist` counts when it moves a stat to the book's line.**
  `app/web/src/combo/engine.ts:933-935` returns `{ ...grid, main_line: line, raw_at_main: null }`, but `hist` is "finished
  over tonight's main line" (`combo/types.ts:21`). If a stat is re-pointed (book line != combo main and the whole
  percents agree), the Explore History tab (`ComboScriptHistory.tsx:57`, `script.ts:143,322`) prints counts computed at
  the combo line under the book line. On 11-30, 0 stats were re-pointed, so nothing wrong is shown today. Fix: also set
  `hist: null` (or drop the stat from History) whenever `line !== grid.main_line`.
- **N3. The slip and the card apply different agreement rules at the same line.** `combo/bookLines.ts:26-27` keeps a
  same-line stat without the whole-percent check that `playerCard` applies (`playerCard.ts:98-100`). Tari Eason 3PM over
  0.5: the slip offers it as "(posted)" and, now that Simple shows whole percents (this diff's m4 fix), "This leg alone:
  65%", while Props says 64% and the card refuses the prop as "disagrees". 1 of 192. Fix: run the same
  `Math.round(p*100) === Math.round(gp.model_p_over*100)` test in `withBookLines` on the same-line branch too.
- **N4. On the slip, the book's own line can be labelled "alt line".** For the 7 props whose book line is rung-calibrated
  (book line != DraftKings main), `withBookLines` offers no posted leg and `ComboBuild.tsx:64` offers the same line from
  the rung map as "(N+, alt line)". The chance matches Props (Trae 16.5: 44.15% on both), but Props and the card call it
  the book's line. Fix: label a rung line that equals the page's book line "(posted)".
- **N5 (checker robustness).** `visual-check.mjs:196` walks from `el.parentElement`. A link that is itself positioned would
  be measured by its parent's box. Start the walk at `el`. No effect today (`.pl-name` is static).
- Carried, still open as the fixer said: m6 (small popover plot) and m7 (season-log disclosure row; main session).

## Corrected family and power note
The stack makes no statistical claim, so no BH family applies. Every check here is an exact identity over listed rows
(n in each row of the table). No CI or MDE arises. The calibration evidence under these screens (T493 line_cal, T494
rung map, LINE_CAL_LIVE pending its one look) is not re-tested here.

## The single biggest risk
A reader opens a leg page or a Swipe card for one of the ~136 props without any calibrated number and reads "61% model
only" a few lines below "No checked chance at this line yet". That is the raw, overconfident number (T491) Devin chose to
hide, and the page now contradicts itself.

## Not verified
- The leg page and Swipe on the live export in a browser. I rendered the components on synthetic inputs and read the API
  code instead, to avoid the breakdown's box history (which includes 2025). The API behaviour is from code
  (`breakdown.py:493-509`, `forecast.py:142-155`).
- `TodaysPicks.tsx:48` (`pct(c.model_prob)`, desk / market lens) and `LiveParts.tsx:403` (in-game checkpoint, labelled
  unproven): whether these count as "raw model-only chances" under Devin's 16:35 decision. They are separate models and
  were not part of M4's scope in the first review. Devin should say whether "everywhere" covers them.
- Pixel baselines (ran `--no-pixels`); screen-reader output beyond aria attributes; the artifact build.
- A re-pointed stat (N2) in practice: none on this export.

## Recommended changes (not applied)
1. N1 as written above (blocking), with the component test and the real-export leg/Swipe case.
2. N2-N5: small, app-only; same commit if convenient.
3. Then a diff-only re-check of N1 (render test + one model-only leg page on fixtures) is enough; no full re-review.

## Drafted rows (not appended)
- DECISIONS (draft): `| 2026-11-30 | APP, adversary re-review of the fix round (agent/app-play-nights 0da8be39) WOUNDED / BLOCKED: M1, M2, M3, M5, M6 fixed and re-derived (dots 0 wrong-side of 166, slip/Explore 0 off-book of 192 / 1,536, keyboard focus kept, visual gate exit 0 OFF and ON); M4 incomplete: the leg page's Model panel and Other-lines table and Swipe's slider still print raw "model only" chances (136 of 162 posted model-only props), under a headline that says "No checked chance". Block lifts on that fix plus a test. | docs/reviews/app_fixround_rereview_2026-11-30.md | The fix leaves another screen printing a source "model" number. |`

## Hygiene
- Servers: API+web on 8087/5387 (export, OFF) and the two visual runs' own servers (fixtures), all stopped at the end.
- Dependencies: `app/web/node_modules` and `app/api/.venv` in my worktree were symlinks to the play-nights worktree for
  the run (nothing in that worktree was modified); removed at the end, `git status` shows only this file. The API code is identical at both tips (the diff has no `app/api`
  change).
- Export files: `stat -f "%m %z"` before (17:05:17 CT) and after differ. The pipeline's scheduled re-export rewrote all five files at 17:35:42 CT (manifest made_at 23:35:07Z, data_version still 969c5dd2300b). I did not write them; my only reader was the API's read-only open. My API started at about 17:33 CT, and the counts taken before the rewrite (fixRound real-export run at 17:34: 166 plots, 82 nudged) equal the ones taken after (m1.py: 166 drawn, 82 nudged; 162 posted model-only), so the findings do not depend on which file was read. I did not re-run on a fresh API after the rewrite.
- No DuckDB connection of my own. No season 2025 row loaded by me. No commit. Only this file is written in the repo.
