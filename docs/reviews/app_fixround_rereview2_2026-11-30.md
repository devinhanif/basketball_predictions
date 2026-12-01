# Adversary re-review 2: the N1-N5 follow-up (agent/app-play-nights 0da8be39..e23f89ac), 2026-11-30

Target: `git diff 0da8be39..e23f89ac` (12 files, +229 / -73: `app/web/` plus the fixer's addendum in
`docs/reviews/app_fix_round_2026-11-30.md`; nothing under `app/api/`, `nba/`, `configs/` or any ledger). Review worktree
`~/Downloads/nba-wt-adv-fixround`, branch `agent/adversary-app-fixround-2` (from e23f89ac). Prior re-review:
`agent/adversary-app-fixround:docs/reviews/app_fixround_rereview_2026-11-30.md` (514937e4, BLOCKED on N1).
Devin's rule (DECISIONS 2026-11-30 16:35): hide raw "model only" chances everywhere ("No checked chance at this line yet" plus bands).

Data: the real export `data/export/latest` as re-written by the pipeline at 18:35 CT (made_at 2026-12-01T00:35:05Z,
data_version 969c5dd2300b, manifest seasons [2026]), served read-only by my own API on 8097 (web 5397, switch OFF). My
Python and harness reads went through three GET routes only: `/api/games/{id}`, `/api/combo/2026-11-30` and
`/api/distribution/...`. I did not call `/api/breakdown` or `/api/card` (both read the box history, whose seasons include
2025); the leg page and Swipe components were rendered on synthetic inputs instead. No DuckDB connection of my own.

**Overall: WOUNDED.** N1 is fixed as specified and pinned. I re-derived it over 4 renderers x 2 modes x 2 lenses or sides x
switch OFF and ON, and over the real export's 872 props at 61 half-lines each (53,192 readings, 0 model-only numbers
shown, all 196 checked book-line chances still shown and equal to the page). N2-N5 are as claimed, with one leftover on N4.
N3 drops exactly 1 posted leg on this export, the known Tari Eason case, which the player card already refuses.

But the leg page still prints the raw model-only chance at the line on screen, in a third panel nobody named: "The whole
forecast, as stored" (`Distribution.tsx:131-134`). It says "stored samples reach 4 or more (the over side of 3.5): 86 of
199", which is the raw 43%, a few panels below "No checked chance at this line yet". That holds for all 188 posted
model-only props on this export, in Simple and Analyst, in both lenses. My two earlier reviews missed it. It is the same
two-answers defect N1 was blocked for, written as a count instead of a percent.

Verdict: BLOCKED

The N1 block is lifted: every surface it named is fixed and tested. The branch stays blocked on N6 (below), which is a
one-component fix of the same kind. If Devin decides that the "as stored" provenance panel is exempt from the 16:35 rule,
the block lifts without a code change. The safe default is to hide the count.

## Model class and playbook check

Class: a display surface over existing models (MODEL_PLAYBOOK: scoring and display surface). No model, input or score changes.
- **Information or capacity:** neither. `slider.ts` `read()` now returns the hidden branch for every model-only reading;
  `LegHistory.tsx` nulls `source == "model"` numbers; `bookLines.ts`, `engine.ts` and `ComboBuild.tsx` change which line and
  label the slip uses. No new number is computed.
- **Enough data for this class:** n/a for a display. Sizes on this export: 872 props; 676 with `model_p_source == "model"`;
  196 posted props with a checked chance (line_cal or rung_cal) and a combo grid; 188 posted model-only props.
- **Test validity:** `noRawChance.test.ts` renders the real components (`ModelPanel`, `Ladder`, `LineSlider`, `Lab`) on
  synthetic rows and asserts no visible percent. That is a behaviour test, not a source grep. Two gaps: it never sets the
  betting switch, and it renders Swipe and Explore only at the card's own line. I closed both with my own harness (rows N1b,
  N1c). The N3 and N4 claims had no test; I counted N3 on the export (row N3) and read N4 (row N4).
- **Lineage and inherited guards:** calibrated-only (DECISIONS 11-10, tightened 11-30 16:35), T491 (raw numbers
  overconfident by 2-5 points at 80-90%), ALT_RUNG_CAL / T494 rung map, LINE_CALIBRATION T493, the LINE_CAL_LIVE display
  lock (frozen; one look pending), PH_BETTING / lens gating, GET-only API.
- **Scored against:** nothing is scored. No holdout touch.

## Checks

| # | Check | Command / method | n | Result | Pass |
|---|---|---|---|---|---|
| 0 | Local gate | `app/scripts/check.sh --fast` (unpiped to a log; scratch `check_fast.log`) | api pytest 623 passed / 1 skipped; vitest 897 passed / 7 skipped (75 files; was 889 / 74, +8 = the new `noRawChance` cases) | exit 0. ruff, format, mypy, eslint, tsc and build pass; flag parity: OFF builds carry no betting marker, ON builds carry every one | PASS |
| N1a | Leg page ModelPanel and Ladder hide model-only numbers | diff read (`LegHistory.tsx:105,178`); `noRawChance.test.ts` | 8 renders (2 modes x panel/ladder x model/calibrated) | model source: 0 percents, "No checked chance at this line yet" in the panel; the ladder has 3 dashes with aria-label; calibrated source still prints | PASS |
| N1b | Same, adversarial: mixed ladder, both sides, both lenses, switch OFF and ON | scratch harness `adv_n1.test.ts` (copied into `src/zz_adv/` for the run, then deleted): `PH_API=http://127.0.0.1:8097 npx vitest run src/zz_adv/adv_n1.test.ts --silent=false` exit 0, and again with `VITE_PH_BETTING=1` exit 0 | 2 modes x 2 sides x 2 market flags x 2 switch states = 16 ladder renders, each 5 rows (1 line_cal, 4 model); panel at every row; block "model" + row null; block "model" + row line_cal | each ladder: exactly 1 percent (the calibrated row, e.g. `["61%"]`), 4 dashes with aria-label, the dash note present. Panel: 0 percents on model rows, 1 on the calibrated row. A calibrated row under a model-only block still prints (the row wins) | PASS |
| N1c | Swipe slider and Explore leg view, both lenses | same harness: `LineSlider` and `Lab` (base and market) for 7 card shapes: no cal with no reason / no_book_line / grid_mismatch, reference line, rung map with the card line off the map, rung map on the map, line_cal at main | 7 shapes x 2 modes x 3 renders x 2 switch states = 84 renders | 0 percents on all 5 model-only shapes (outside "middle 80%" and bar geometry); rung on map prints 31%/69%; line_cal prints 60%/40%, OFF and ON | PASS |
| N1d | `read()` on the real export, every line | same harness, REAL block: every prop on every `/api/games/{id}` page, `read()` at 0.5, 1.5, ... 60.5 | 872 props, 676 model-source, 53,192 readings | 0 readings with a number and `source == "model"`. 196 posted checked props: 196 still show a chance at the book line, 0 whose whole percent differs from the page's | PASS |
| N1e | The dash is accessible and explained | read `LegHistory.tsx:205,217`; ARIA 1.2 | 1 cell type | The note "A dash means no checked chance at this line yet: we show a chance only where it has been tested against real games." is visible text under the table, so sighted users get the meaning. The cell is `<span class="muted" title=... aria-label=...>&ndash;</span>`. ARIA 1.2 forbids naming a `generic` role (a span without a role), so a screen reader may read "en dash" or nothing. `title` does not show on touch. Two more spans in the app use the same pattern | minor (N7) |
| N1f | Rewritten older assertions: new rule or weakened? | `git diff 0da8be39..e23f89ac -- calibratedOnly.test.ts lineCal.test.ts slider.test.ts` | 12 changed assertions in 7 tests; 0 tests deleted | Each `toBeCloseTo(raw)` became `toBeNull()`; `no_cal_here false` became `true`; labels became `NO_CAL_HERE`. The "no mixed ladder" loop gained a fourth input (both maps null), so it is stronger. The lineCal reason test still asserts the reason sentence in `cal_note`. One test lost its "label says rougher" check. That label no longer exists for model-only readings, so nothing true went untested. The old monotonicity check on model-only numbers is gone because there are no numbers left to be monotone | PASS (rewritten, not weakened) |
| N2 | No History counts under a moved line | diff read `engine.ts:933-936`; pinned in `noRawChance.test.ts` N2 | 3 cases | `hist` is dropped when the line moves (including to null) and kept when it does not. `bookLines.ts:37` avoids calling `withMainLine` on a same-line stat, so same-line History is kept. On this export the 6 re-pointable stats all end with line null, so their History is dropped | PASS |
| N3 | Whole-percent rule on the same-line branch: does it drop a leg that should be offered? | `python3 -I n3.py http://127.0.0.1:8097 .../combo_2026-11-30.json` (exit 0): ports `withBookLines` before and after, single-leg chance = `survAt(grid, floor(line)+1)` as `evaluateCore` does for one leg, page props via GET | 196 posted checked props with a combo grid (190 same line, 6 re-point) | offered before 190, after 189, gained 0, **dropped 1**: Tari Eason fg3m over 0.5, combo 0.64500 vs page 0.64498 (difference 1.8e-5; rounds to 65 vs 64). Across the 190 same-line stats the combo and page numbers differ at most by 5.0e-5 (185 differ by more than 1e-6, 0 by more than 0.001). So the only drops are rounding-boundary straddles. Expected rate is about 0.5% of legs, roughly 1 a night. The 6 re-point rows are all rung_cal book lines (Trae 16.5, Miller ast 2.5, Sarr fg3m 0.5, VanVleet 12.5, Burries 11.5, Acuff fg3m 2.5) and were offered by neither version | PASS as claimed; minor cost (N3') |
| N4 | Book line labelled "(posted)" in the slip | diff read `ComboBuild.tsx:69-73,181`; `Bits.tsx:43` | 6 rung book lines on this export | The picker now says "(posted)". But once added, the slip's leg text is still built by `Bits.tsx:43` as "Trae Young 17+ points (alt line, over 16.5)". The label is fixed in one of the two places. No test | minor, partial (N4') |
| N5 | Stretched-link walk starts at the link | diff read `visual-check.mjs:196` | 1 line | `let box = el;` as recommended | PASS |
| N6 | **Any other raw model-only number on the leg page?** | grep of every percent and probability formatter under `src/` (`modelPct`, `pct(`, `percent(`, `p_over`, `rowModel`, `overAt`); `python3 -I n6.py http://127.0.0.1:8097 ...` (exit 0) over `/api/distribution` for every posted model-only prop | 188 posted model-only props | `Distribution.tsx:131-134` (leg page, "The whole forecast, as stored", rendered by `Leg.tsx:215` for pts/reb/ast/fg3m in both lenses, tile visible in Simple without a tap): "stored samples reach 4 or more (the over side of 3.5): 86 of 199" for AJ Dybantsa ast 3.5, the raw over chance (43%) at the line on screen. All 188 of 188 posted model-only props carry it. The "If he plays / Counting the chance he sits" table (`Distribution.tsx:101-109`, percents per whole mark) is empty on all 188 today (`conditional.p_ge_given_plays` absent), latent | **FAIL (N6)** |
| V-OFF | Visual gate, switch OFF | `VISUAL_API_PORT=8163 VISUAL_WEB_PORT=5303 app/scripts/visual.sh --no-pixels` | 360 captures | exit 0; 0 with a gating finding (397 s) | PASS |
| V-ON | Visual gate, switch ON | `VISUAL_API_PORT=8164 VISUAL_WEB_PORT=5304 app/scripts/visual.sh --no-pixels --betting` | 444 captures | exit 0; 0 with a gating finding (498 s) | PASS |
| R1 | Market gating | `git diff 0da8be39..e23f89ac -- app/web/src ':!*.test.ts' \| grep -E "^\+" \| grep -i -E "price\|edge\|fee\|BETTING\|kalshi\|odds\|season\|fetch\(\|POST\|PUT\|DELETE"` | 1 diff | no price, edge, fee, book or betting term added; `ComboBuild`'s new `bookLine` reads `line` and `line_source` only. Flag parity in 0 | PASS |
| R2 | LINE_CAL_LIVE lock | same grep plus diff read | 1 diff | no season k-of-n, no new line_cal source, no Pinnacle fallback; `readLineCal` is unchanged | PASS |
| R3 | GET-only | `git diff --stat 0da8be39..e23f89ac -- app/api configs nba` | 0 lines | no API change; no new network call in the web diff | PASS |

## Findings

### Blocker

**N6. The leg page's "The whole forecast, as stored" panel prints the raw model-only chance at the line on screen as a
count.**
- `app/web/src/Distribution.tsx:131-134`:
  `label={`stored samples reach ${k} or more (the over side of ${lineText(line)})`}` with
  `value={`${count(c)} of ${count(surv.n)}`}`. `c / n` is the model's raw P(over), the number N1 hid. On this export:
  188 of 188 posted model-only props, for example AJ Dybantsa assists over 3.5, "86 of 199" (43.2%). The tile sits outside
  the Simple-mode disclosure, so every reader sees it, below a headline and a Model panel that now say "No checked chance at
  this line yet".
- Latent in the same panel: `Distribution.tsx:101-109`, "Stored chances at whole-number marks", prints P(reaches t)
  as percents per mark (that is P(over t - 0.5)) when the export carries `conditional.p_ge_given_plays`. It is absent on all
  188 today.
- Fix (app only): pass the chance source at the line into `DistributionPanel` (`Leg.tsx:215`:
  `source={chanceSource(row, data.model)}`). When it is `"model"`, render that tile's value as
  "No checked chance at this line yet" (or drop the tile). Hide the "If he plays / Counting the chance he sits" columns for
  model-only props. The quantile fan, mean, spread and "Half of the stored range sits between ..." are bands and stay.
  Pin it by adding `DistributionPanel`'s `Body` (export it) to `noRawChance.test.ts` with a `p_ge_full` and a
  `conditional` block, asserting no `\d+ of \d+` and no `\d+%` beside "reach" for a model source.
- Alternative: Devin rules that the "as stored" provenance panel is exempt (it is the stored forecast, not a chance we
  offer). Then add a DECISIONS line and the block lifts with no code. Safe default if he is not asked: hide.

### Minor

- **N3' (cost of the fix, not a defect).** The whole-percent test drops legs whose two numbers straddle a .5% boundary.
  The two numbers are the same forecast through two paths and differ by at most 5e-5. Today that drops 1 leg (Tari Eason
  fg3m 0.5) from the slip; the card already refuses it as "disagrees". A tolerance rule
  (`Math.abs(p - gp.model_p_over) < 1e-3`, then show the page's number on the slip) would keep it with one number
  everywhere. This is optional; consistency with the card is what N3 asked for, and it now holds.
- **N4' (label fixed in the picker only).** `app/web/src/combo/Bits.tsx:43` still writes a rung leg at the book's own line
  as "(alt line, over 16.5)" on the slip. Fix: in `ComboBuild`, carry an `is_book_line` flag on the leg when `bookLine`
  matches, and have `Bits.tsx:43` write "(posted, over 16.5)" for it. Add a test.
- **N7 (accessibility of the dash).** `app/web/src/pages/LegHistory.tsx:205`: an `aria-label` on a role-less span is
  prohibited in ARIA 1.2 and is not reliably announced. Fix:
  `<span aria-hidden="true" class="muted">&ndash;</span><span class="sr-only">No checked chance at this line yet</span>`
  (`.sr-only` exists, `uipass.css:10`), and drop `title`. The visible note at `:217` already explains the dash. It shows
  only when some row is `model`, so a dash from a calibrated row with a null side value would have no note; that is latent.
- **N8 (copy).** `CardDetail.tsx:244` and `Explore.tsx:348`: "No calibrated number at this line. Step back to the
  calibrated line to read a chance". For the 676 props with no calibrated number anywhere, there is no calibrated line to
  step back to. The wording also differs from Devin's "No checked chance at this line yet", which the leg page uses. Then
  `r.plain` repeats "No calibrated number at this line." two lines lower (`CardDetail.tsx:253`, `Explore.tsx:359`).
  Fix: use "No checked chance at this line yet." and add the step-back sentence only when `hasCalibrated(input)`.
- **N9 (dead text).** `slider.ts:11,15` (`MODEL_ONLY`, `PLAIN_MODEL_ONLY`) are no longer returned by `read()`, and
  `slider.ts:76-78` still documents "shows the one number, labelled model only". Fix: delete the dead constants
  (`slider.test.ts:166` still imports `MODEL_ONLY`) and correct the comment.

### Out of scope (Devin to decide; noted, not blocking)
- `TodaysPicks.tsx:48` desk picks (`pct(c.model_prob)`), `LiveParts.tsx:403` in-game model, and Explore's minutes what-if
  scaled chance (`Explore.tsx:279`, labelled "model only, and rougher"). These are unchanged, as the fixer said.
- Add to that list: the leg page's market-lens "Edge after fees" panel (`LegContext.tsx:224-263`, `edges.ts:51`) prints
  "Model NN% [range] vs ask" from the stored parlay records (the same model family as the desk picks). It is the same
  question as TodaysPicks.

## Corrected family and power note
No statistical claim, so no BH family applies. Every check is an exact identity over the listed rows (n in each row). The
N3 drop rate (about 1 in 190) is a count, not an estimate with a CI.

## The single biggest risk
A reader opens a leg page for any of today's 188 posted model-only props. The headline and the Model panel say "No
checked chance at this line yet". The forecast panel below says "86 of 199 stored samples reach 4 or more (the over side of
3.5)". That is the raw number Devin chose to hide, still on the page, so the page still gives two answers.

## Not verified
- The leg page and Swipe in a browser on the real export (they read the box history, which includes 2025). I rendered the
  components on synthetic inputs and read `read()` against every real game-page prop instead.
- What a screen reader actually announces for the dash (N7 is from the ARIA 1.2 spec, not a VoiceOver run).
- Pixel baselines (`--no-pixels`); the artifact build (no baked.json).
- N4 in a browser; N2 on a real re-pointed stat (none on this export).

## Recommended changes (not applied)
1. N6 as written (blocking unless Devin exempts the panel), with the render test.
2. N4', N7, N8, N9: small, app-only, same commit if convenient. N3' optional.
3. Then a diff-only check of N6 (render test plus `n6.py` on the export) is enough.

## Drafted rows (not appended)
- DECISIONS (draft): `| 2026-11-30 | APP, adversary re-review 2 of the N1-N5 follow-up (agent/app-play-nights e23f89ac) WOUNDED / BLOCKED: N1 fixed and pinned (0 model-only numbers in 53,192 real-export readings and 84 + 16 synthetic renders, switch OFF and ON; 196 of 196 checked chances still shown); N2, N3 (drops 1 leg, a rounding straddle the card already refuses), N5 as claimed, N4 half done. New N6: the leg page's "The whole forecast, as stored" tile prints the raw over chance as "86 of 199 samples" for 188 of 188 posted model-only props. The block lifts on hiding it (or Devin exempting the panel). | docs/reviews/app_fixround_rereview2_2026-11-30.md | Devin rules the as-stored panel exempt. |`

## Hygiene
- Servers: API+web on 8097/5397 (export, OFF) and the two visual runs' own servers (8163/5303, 8164/5304), all stopped at the
  end; `lsof` on all six ports shows no listener afterwards.
- Dependencies: `app/web/node_modules` and `app/api/.venv` were symlinked to the play-nights worktree for the run (nothing
  in that worktree was modified) and removed at the end. The scratch harness was copied into `app/web/src/zz_adv/` only
  for its two runs, after `check.sh` finished, and deleted before the visual runs. `git status` shows only this file.
- Export files: `stat -f "%m %z"` at start: all five files at 18:35:39-18:35:42 CT. At the end: 19:05:44-19:05:46 CT, so the
  pipeline's scheduled re-export rewrote them (export.duckdb 49,819,648 -> 51,392,512 bytes). I did not write them. Every
  export read of mine (n3.py 18:49-18:51, the vitest harness 18:50, n6.py 18:52-18:53 CT) finished before the rewrite, and the
  API had loaded the 18:35 files at 18:48, so all counts here are from the 18:35 export. I did not re-run them on the 19:05 one.
- No DuckDB connection of my own. No season 2025 row read by me. Committed by path: this file only.
