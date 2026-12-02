# Adversary re-read: app round 2b fixes (diff 811dfa13..fe9efdf2, agent/app-round2b), 2026-12-02

Verdict: APPROVED

Grade: **SURVIVES.** All three blockers from the first read (B-1, B-2, B-3) are fixed on the real export. I broke each fix with a mutant of my own, and the builder's pins caught all 11 mutants. No new blocker. Round 2b may merge after Devin's phone look. Three minors are below; none has to wait for the merge.

Clock (`date`): started Wed Dec 2 10:54:21 CST 2026; ended Wed Dec  2 11:16:37 CST 2026 (about 22 minutes by `date`).
Correction to my first review: it reported "55 wall minutes" and said it stopped the visual gate "at the time box". That figure was my estimate, not a reading of the clock, and the harness recorded about 12 minutes. The visual gate was stopped early on that wrong estimate. This read uses `date` only.

## Phone-length summary
1. The Teams heading now names our model, and the "not checked" sentence shows once under the bars in both looks. A whole-screen test pins it.
2. Pace is gone from the reasons block. Over all 6,184 props of the real export, 0 items are known after their forecast or after tip. Items: minutes 2,026, role 2,026, teammate out 93.
3. History is now cut at the forecast's made-at. Mitchell's forced 11-29 made-at now averages 33 over games through 11-25, not 34 including the 11-29 game.
4. Every gate passes: see "Gates" below.
5. Minors: with the market lens on, Tonight shows 9 win bars and no "not checked" sentence, so the builder's "under every win bar" claim overstates the fix. The API clock tool's documented command fails as written.
6. Recommendation: merge after Devin's phone look.

## Blockers
None.

## Minors
- **n-1. Tonight shows win bars with no caveat in the market lens.**
  - Where: `app/web/src/pages/Today.tsx:91` (each `GameRow`) and `pages/DiscoverParts.tsx:139` (the featured game). Neither draws `WinLegend`, so `WIN_CAVEAT` is never drawn there.
  - Measured on the real export at 375 px:
    - Tonight, market lens: 9 win bars, 0 caveats.
    - Tonight, plain look: 0 bars.
    - Teams: 8 bars, 1 caveat in both looks.
    - Each game page: 1 bar, 1 caveat in both looks.
  - The builder's report says the caveat is "in the open under every win bar"; that is true of Teams and the game page only.
  - Why it is a minor: no number is called checked, and Tonight's heading ("What's on tonight?") does not claim a favorite. This screen is unchanged since the approved tip 88e5c96a.
  - Fix: on Tonight, draw `<p class="small muted win-caveat">{WIN_CAVEAT}</p>` once under "The games" when any bar is shown. Extend `teamsScreen.test.ts` with a Tonight case, market lens.
- **n-3. The API clock tool's documented command does not run as written.**
  - Where: `app/api/tests/clock_audit.py:6-7`.
  - From `app/api`, `PH_FAKE_NOW=2026-12-02T05:30:00Z uv run pytest -p clock_audit tests/test_reasons.py tests/test_route_contracts.py` exits 1 with `ImportError: Error importing plugin "clock_audit": No module named 'clock_audit'`.
  - With `PYTHONPATH=tests` it runs: 31 passed, 1 skipped, exit 0 at 00:30 ET and at 23:30 ET.
  - Fix: put `PYTHONPATH=tests` in both docstring lines, or register the plugin in `conftest.py` behind the environment variable.
  - This is test tooling only; app behaviour is untouched.
- **n-2. On Teams the caveat sits once, at the foot of the list.** At 375 px that is about 6,700 px below the first bar. The heading itself now says "our model", which is what B-1 needed. Optional: draw the caveat under the first game instead of after the last.

## B-1, B-2, B-3 on the real export
Export: `$HOME/Downloads/nba-prediction/data/export/latest`, `export_date` 2026-12-01, 53 games, 6,184 props.

- **B-1.**
  - Teams h1 and document title are "Who does our model favor tonight?" in both looks.
  - Counted with a CDP script at 375 px on the real export (11 routes, both lenses):
    - Teams: 8 bars, 1 caveat.
    - Each game page (two games): 1 bar, 1 caveat.
    - Tonight: 9 bars and 0 caveats in the market lens; 0 bars in the plain look (n-1).
    - The other 8 routes have no bars.
  - The caveat is legible at 375 px, simple and dark (focus capture read).
  - In the switch-off bundle the sentence appears once (1 file match).
- **B-2.** `ORDER` is (minutes, role, teammate_out). `_pace` and `TeamData.pace_rank` are deleted.
  - The real export has 0 pace items.
  - The 19 blocks that held only a pace line now have no block: 2,026 props have a block, out of 2,045 with a checked chance. A block appears only beside a checked chance; it is absent where no template fills.
- **B-3.**
  - Over all props: 0 items known after their forecast's made-at; 0 after tip; 0 forecasts with made-at after tip.
  - Item counts: minutes 2,026, role 2,026, teammate_out 93 (blocks: 1,933 minutes+role; 93 minutes+role+teammate). These match the builder's counts.
  - Reproductions with the made-at forced, read through `build_reasons`:

| case | before the fix (first read) | now |
|---|---|---|
| Mitchell pts, 0022600319, made 2026-11-29T14:00Z | minutes "averaged 34", including the 11-29 game | "averaged 33"; role "games through 11-25"; the 11-29 game is excluded |
| Mitchell pts, made 2026-11-30T07:00Z (02:00 ET, inside the new 03:00 rule) | n/a | 11-29 game excluded, average 33 (the rule is conservative, as meant) |
| Sion James pts, 0022600056, made 2026-11-23T20:00Z (my own case) | n/a | average 28 and role through 11-20; teammate line dropped (its report is 11-25) |

- **m-5 (03:00 ET rule).** Against the latest real tips: season-2026 games in the export (`games WHERE season = 2026`, n 53) tip at 23:00 ET at the latest, and 3 tip at 22:30 or later.
  - A 23:00 tip ends near 01:30 ET, or about 02:00 with double overtime, so 03:00 leaves about an hour.
  - The export stores no game-end times, so this is an estimate, not a check against stored ends.

## Kill tests (mutants; each reverted, `git status` clean after)
Script: scratch `mut.py`. Each mutant was run against its pin file.

| mutant | pin | result |
|---|---|---|
| A1 caveat removed from the plain-look legend | questions.test, teamsScreen.test | caught (3 failed) |
| A2 caveat removed from the market-lens legend | same | caught (2 failed) |
| A3 Teams question back to "Who is favored tonight?" | same | caught (3 failed) |
| A4 `build_reasons` calls `recent_rows(ctx)` without made | test_reasons | caught |
| A5 rotation filter in `_teammates` ignores made | test_reasons | caught |
| A6 `_end_of_day` back to midnight | test_reasons | caught |
| A7 a pace-like sentence appended to the role line | test_reasons | caught (by the role line's exact-text pin; the B-2 pin itself is structural: ORDER and no `_pace`) |
| A8 `.tap` removed from "See all signals" | tapTargets.test | caught |
| A9 History hit rect removed | tapTargets.test | caught |
| A10 card heading drawn unconditionally | questions.test | caught |
| A11 four-label sentence back to "the same information" | shapes.test | caught |

## Other fixes and anything new
- **m-1** "carry a little more of that information than the eight do (1.08% against 0.72%, 1,158 games)" matches the study at 03783c1b:
  - C9 U 0.0108, k-means 8 U 0.0072, n 1,158 games.
  - Difference -0.0036, CI [-0.0052, -0.0019].
  - "A little more" is fair: the CI excludes zero and the gap is 0.36 points.
- **m-2** "less than 1%" is right (0.72%).
- **m-3** On a tipped game (Mitchell, 0022600319, every 12-01 game has tipped), the card at 375 and 1280, both lenses, draws no "What could he do tonight?" heading.
  - The condition is Tonight tab, not tipped, and at least one open prop, so a game with no open prop takes the same branch.
  - I could not see the heading drawn: no untipped game in the export.
- **m-4, m-6, m-7** checked in source; m-7's aria-label now equals the h2.
- **m-8** The direction sentence is fully removed: no `teammate_sits` read, source "injury_report".
- **m-9** Titles were read on 11 routes in both lenses:
  - Question routes take the question: "What's on tonight?", "Who does our model favor tonight?", "Do these legs hold together?", "What could each player do tonight?".
  - Routes without one keep their crumb: "Scorecard", "Track record", "Key terms", "Error codes", "Forward tests".
  - Game, leg and player keep "name · Game/Leg/Player".
  - The six routes that match a question are the same six as before, so behaviour is unchanged.
- **Hit rect.**
  - Each `rect.hit` spans exactly its slot, [cx - step/2, cx + step/2], and `step >= 44` by construction (`W >= 44n + 70`). Neighbours touch but do not overlap.
  - It is the first child, so the drawn bar and labels sit on top.
  - It has no role or label, so the `g role="button"` keeps its aria-label, `aria-pressed` state and tab order.
  - `fill="transparent"` still takes pointer events in SVG.
  - No CSS rule styles `.hit`; `terminal.css`'s `svg rect { border-radius: 0 }` is harmless.
  - A pre-existing nit, not from this diff: the keyboard focus ring draws on `.sel-bg`, which exists only on the selected bar.
- **`rungAsks.test.ts` change.** A clock pin was added for a test that failed after midnight ET. It is test-only and does not weaken any assertion.
- **Desk fixture.** `app/fixtures/desk_fixture_shared.json`, committed earlier in 72694605, is marked "SYNTHETIC FIXTURE: invented rows ... Not JARVIS data":
  - `balance` is null.
  - It holds 23 synthetic plays with a single stake value.
  - "@" appears only in matchups.
  - No account name or personal value; none is printed here.
  - It does hold price, stake and "kalshi" fields. That is pre-existing desk content and does not reach the code bundle: the switch-off bundle has 0 of 21 markers.
- **Clock audit.**
  - `clockAudit.setup.ts` does nothing unless `PH_FAKE_NOW` is set: a scratch test saw the real clock with it unset (failed against the fake instant) and the fake instant with it set (passed).
  - `tests/clock_audit.py` loads only with `-p clock_audit`; the name does not match `test_*.py` and no conftest imports it.
  - Web suite with the fake set: 00:30 ET (`2026-12-02T05:30:00Z`) 90 files, 1,065 passed, 7 skipped, exit 0; 23:30 ET (`04:30:00Z`) the same.
  - API under the fake, with `PYTHONPATH=tests` (see n-3):
    - `tests/test_reasons.py` and `tests/test_route_contracts.py`: 31 passed, 1 skipped, exit 0 at both instants.
    - The whole fast API suite at 00:30 ET: 680 passed, 2 skipped, exit 0.
    - The whole suite at 23:30 ET was not run.

## Gates (run directly, unpiped, to completion)
All commands were run from `/Users/devin/Downloads/nba-wt-adv-app-round2b` at fe9efdf2, directly, never through `tail`.

| gate | command | result |
|---|---|---|
| check, switch off | `app/scripts/check.sh --fast` | exit 0; api 680 passed, 2 skipped; web 90 files, 1,065 passed, 7 skipped; ruff, format, mypy, eslint, tsc, build, flag parity all pass |
| check, switch on | `app/scripts/check.sh --fast --betting` | exit 0, same counts |
| visual, switch off | `VISUAL_API_PORT=8161 VISUAL_WEB_PORT=5301 app/scripts/visual.sh --no-pixels` | 372 captures, 0 gating findings, exit 0 (run to completion, 568 s) |
| visual, switch on | `VISUAL_API_PORT=8162 VISUAL_WEB_PORT=5302 app/scripts/visual.sh --betting --no-pixels` | 456 captures, 0 gating findings, exit 0 (run to completion, 669 s) |
| discover+history, fixture desk (default) | `visual.sh --no-pixels --only discover,history` | 36 captures, 0 findings, exit 0 |
| discover+history, real desk | same with `APP_DESK_SHARED_FILE=$HOME/Downloads/nba-prediction/data/export_private/desk_shared.json` (read-only) | 36 captures, 0 findings, exit 0 |
| gate mutant: hit rect removed | `--only history`, fixture desk | exit 1, 4 captures with 16 "target under" findings (gate bites) |
| gate mutant: `.tap` removed from both links | `--only discover`, fixture desk | exit 1, 4 captures with 8 "target under" findings (gate bites) |
| switch-off bundle | `VITE_PH_BETTING=0 npx vite build --outDir <scratch>`, then `node app/web/scripts/check-bundle-markers.mjs <scratch>` | 0 of 21 betting markers, exit 0 |
| clock audit, web | `PH_FAKE_NOW=2026-12-02T05:30:00Z npx vitest run`; same with `04:30:00Z` | both: 90 files, 1,065 passed, 7 skipped, exit 0 |
| real-export opt-in test | `APP_REAL_EXPORT_DIR=... uv run pytest tests/test_reasons.py -k real_export` | 1 passed, exit 0 |

Before I finished, ports 8161-8163 and 5301-5303 had no listener, and no `tail -f` follower was running. I never touched ports 8030 and 4291.

## Season-2025 touch (exact)
- `ExportStore(...)` loads the export's box history, which includes season-2025 display rows, into memory as the app does.
- `build_reasons` filters to the game's own season, and every served game is season 2026. No 2025 value was read into a count, average or score.
- DuckDB, read-only: `SHOW TABLES`; `information_schema.columns` for `games`; and `games WHERE season = 2026`. No query selected season-2025 rows.
- The real desk file was served read-only to one gate run; it holds no box rows.
- No forecast was scored.

## Not reached
- An untipped game, for the player card's heading and its folded reasons block. The export is still dated 12-01.
- The whole API suite under `PH_FAKE_NOW` at 23:30 ET (it was run at 00:30 ET).
- The artifact build.
- Pixel baselines.
- Phone hardware.

## Phone-look list for Devin (round 2b as it stands)
1. Teams, plain look: the heading "Who does our model favor tonight?" and the one grey "not checked against results" line at the foot of the list. Is it close enough to the bars (n-2)?
2. Tonight with the market lens on: 9 win bars with no "not checked" line (n-1). Decide whether it needs one before merge.
3. A leg page for a game that has not tipped, e.g. tonight's after the morning run: "What the forecast is looking at" with two or three lines (minutes, starts, teammates out) and their times. The starts line beside the chance is your call.
4. A player card before tip: the heading "What could he do tonight?" and the folded block under each prop.
5. Learn → "How can a game go?": the "Read this first" panel with "less than 1%" and "a little more ... (1.08% against 0.72%)", one card, at 375 px in dark.
