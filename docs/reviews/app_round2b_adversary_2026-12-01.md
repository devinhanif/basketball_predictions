# Adversary review: app round 2b (diff 88e5c96a..811dfa13, agent/app-round2b), 2026-12-01

Verdict: BLOCKED

Grade: **WOUNDED**. The numbers are right: every figure on the Learn page matches the study's own tables, and on the real export no reason is known after its forecast or after tip. Three findings must still be fixed before merge. Two of them are wording on a screen: one heading claims more than the screen shows, and one line claims more than the model uses. The third is a known-at hole in the code that the current data does not reach. No leak on data, so the grade is not BROKEN.

## Phone-length summary
1. Learn page: all 8 shares, 8 starter shifts and their n, the bench figure and all 8 examples match the study's CSVs. Fix one sentence: it says the four labels carry "the same information", but the study found they carry more.
2. Blocker: in the plain look, "Who is favored tonight?" is answered only by our game model's chance, which is not checked against results. The "not checked" line is in `questions.ts` but is never shown on screen.
3. Blocker: the opponent-pace line sits under "What the forecast is looking at" / "the inputs we can show", but opponent pace is not an input to the prop model. It is on 1,952 of 2,045 blocks.
4. Blocker: the minutes line is stamped with the forecast's made-at, but its 10-game average is not cut at that time. With an earlier made-at it averages in a game played after the forecast. The real export has 0 such cases (0 of 2,026 items).
5. Everything else holds on the real export: 0 items known after made-at or after tip, 0 season-2025 rows in any average, and the block appears exactly where a checked chance exists (2,045 of 2,045). Checks exit 0, and the switch-off bundle has 0 of 21 betting markers.
6. Role line ("Started k of his last n games"): my advice is to keep it. It is a start count, not a hit count of the stat being priced. Devin decides.

## Blockers

**B-1. "Who is favored tonight?" is answered by an unchecked number alone (Unit 2).** `app/web/src/questions.ts:17`; `pages/Teams.tsx:48`.
- The Teams screen passes `showBook={market}` (`pages/Teams.tsx:66`; `GameRow` likewise). So in the plain look, which is the default, the only answer under the heading is "OUR MODEL Cavaliers win about 7 times in 10". Seen on the real export at 375 px: capture `teams-375-simple-light`, 8 games, no sportsbook bar.
- The caveat "which is not checked against results" exists only in the `answer` field. No component renders `answer` (`grep -rn "\.answer\b" app/web/src` finds no use outside tests and CSS). `questions.test.ts` pins text that no reader ever sees.
- By our own ledger the market beats this model on winners (T235, T236). "Favored" is the market's word, so the heading lends the unchecked model the market's authority.
- Fix, either one:
  - (a) Change the question to "Who does our model favor tonight?" and render the answer line under the h1 on the Teams screen, so "not checked against results" is visible in both looks.
  - (b) Keep a neutral question, "How do tonight's games look?", and render the same caveat.
- Then pin the visible text, not the `answer` field: a test that renders Teams and finds "not checked against results" in the DOM.

**B-2. The pace line claims to be an input the forecast does not use (Unit 3).** `app/api/src/parlayhitters_api/reasons.py:45` (`ORDER` includes `"pace"`), `:39-43` (HEADING and NOTE).
- The heading says "What the forecast is looking at", and the note says "These are the inputs we can show". The production prop model is `nba/props/context_residual.py`. Its features are `COMMON_FEATURES` at line 695 plus `opp_allow_{stat}` at line 749. They include `starter10`, `starter40`, `last_starter`, the minutes windows, `opp_r20_pts_for`, `opp_r20_pts_against` and `opp_rest_days`. They do not include a possession-based pace.
- The one opponent-pace factor in `nba/props` is `OpponentAdjustmentConfig` (`nba/props/config.py:38`, `enabled: bool = False`, "Defaulted OFF").
- So "IND has played the 4th-fastest pace of 30 teams" is a true fact about the opponent, but it is not something this forecast looks at. "not a full account" covers leaving inputs out, not adding a non-input.
- It reaches 1,952 of 2,045 blocks on the real export.
- Minutes is an input (proj_minutes; min5/min10/min40), and so are starts (`starter10`), so those two lines are fine.
- Fix, either one:
  - (a) Remove `"pace"` from `ORDER`. This is the simplest fix.
  - (b) Retitle the block "Facts beside this forecast" and change the note to "Facts about him and tonight's game, not a list of what the model uses".
- Add a test that every `Kind` in `ORDER` maps to a named production feature, or drop the claim.

**B-3. The minutes line's average is not cut at the forecast's made-at (Unit 3, known-at by construction).** `reasons.py:132-145` and `:270`.
- `_minutes` sets `known_at=made`, but the average uses `recent_rows(ctx)`. That is every row dated before the game date, with no reference to `made`. So `known_by` cannot drop it.
- Reproduced on the real export by forcing `made_at` to `2026-11-29T14:00:00Z` for Donovan Mitchell, game 0022600319, pts.
  - The role and pace lines were dropped, correctly.
  - The minutes line stayed: "Projected for 33 minutes tonight; he has averaged 34 over his last 10 games." Its stamp reads "known 2026-11-29T14:00Z", but the average includes his 11-29 game, played that evening.
- The teammate rotation filter has the same gap (`:209`, `r.date < ctx.date`).
- The real export has 0 cases (0 of 2,026 minutes items; every shown forecast is made on the game's own morning). Any forecast shown from an earlier day's run would break the stamp, though.
- The builder's test `test_a_fact_known_after_the_forecast_was_made_is_dropped` (`tests/test_reasons.py:423-444`) asserts only `{"role","pace"}` and misses this.
- Fix:
  - In `build_reasons`, filter `rows` (and the rows in `_teammates`) to `known_by(r.date, made_t)` before any template uses them. When `made_t` is None, keep the current rule.
  - Extend the test so that, with the early made-at, a minutes line is either absent or has an average that excludes games after made.

## Minors
- m-1 `app/web/src/shapes.ts:138` "carry the same information in two cuts" is wrong by the study. C9 (the four) explains 0.0108 and k-means 8 explains 0.0072; the gap is -0.0036, 95% CI [-0.0052, -0.0019], n 1,158 games. Fix: "carry more of it, in two cuts".
- m-2 `shapes.ts:136` "explains about 1%". For these eight shapes the figure is 0.72% (U 0.0072). The study's summary "about 1%" sentence is about scripts in general. Fix: "less than 1%".
  - With that change the wording is acceptable on a Learn page with n and no interval. The claim is "small", not "zero". The study's split was select 2013-2023, judge 2024, with a game-clustered bootstrap.
  - The "0%" is supported: U' 0.0000, CI [-0.0002, +0.0002].
- m-3 `questions.ts:25` "What is he likely to do?" contradicts the builder's own reason for changing "What will each player do?" to "could". The card shows chances at lines, not a likely outcome, and after tip it closes its props. On the real export, at 375 and 1280 px, the card for Mitchell (after tip) shows the heading "What is he likely to do?" over closed props, a question with no answer on screen. Fix: "What could he do tonight?", and hide the h2 when every prop is closed.
- m-4 `questions.ts:19` "Does my slip hold up?" reads as "will it win". The old "Do these legs hold together?" said exactly what the screen shows: a joint chance and how the legs move together. Suggest keeping the old one.
- m-5 `reasons.py:155` The role line's `known_at = rows[-1].date` means midnight ET, but a late game ends around 00:30 ET. Only a forecast made between midnight and the end of that game is affected. Fix: compare against `date + 1 day, 03:00 ET`.
- m-6 `pages/Teams.tsx:49` The description says "favoured" under a heading that says "favored". Pick one spelling.
- m-7 `pages/Leg.tsx:86,94`: `aria-label="What if"` no longer matches the visible h2. Use `aria-labelledby` or the same text.
- m-8 `reasons.py:164-184` The teammate direction clause cannot fire on the real export. Verified: 0 of 50 OUT sitters on 2026-12-01 have a `teammate_sits` row, 0 of 312 OUT players over all 7 nights, and the clause fired 0 times. The export contract (`sitter_already_out`) makes it unreachable.
  - Recommendation: cut it. It is a model-direction sentence that no reader can see and no real data has exercised. If the export changes, reinstate it then with a look on real rows.
  - Keeping it costs nothing on screen today, so this is a minor, not a blocker.
- m-9 `Shell.tsx:423` The title effect hardcodes six route names beside `questionForRoute`. Use `questionForRoute(route.name) ?? crumb` so the list stays the one source.

## Checks run (commands from the worktree /Users/devin/Downloads/nba-wt-adv-app-round2b; nothing piped)
| check | result |
|---|---|
| `app/scripts/check.sh --fast` | exit 0. api 680 passed, 2 skipped; web vitest 88 files, 1,056 passed, 7 skipped; ruff, format, mypy, eslint, tsc, build, flag parity all pass |
| `app/scripts/check.sh --fast --betting` | exit 0, same counts |
| `VISUAL_API_PORT=8161 VISUAL_WEB_PORT=5301 app/scripts/visual.sh --no-pixels` | did not finish: stopped at the time box after 247 of about 372 captures (exit 144 = killed by me). 239 ok, 8 FAIL. See "Visual gate" below |
| `VITE_PH_BETTING=0 npx vite build --outDir <scratch>` then `node app/web/scripts/check-bundle-markers.mjs <dir>` | 0 of 21 markers, exit 0 (the script is under `app/web/scripts/`, not `app/scripts/`) |
| added lines scanned for kalshi/price/odds/payout/stake/edge/bet/checked | none on a screen outside the lens. "checked" appears only in the checked-chance gate and the props/finder answers; no game-level number is called checked |
| `/api/reasons` errors, real export | unknown game 404 `unknown_game`; unknown player 404 `no_forecast`; blk/stl 404 `unknown_stat`; non-integer player 422 `bad_request`; a season-2025-format id (0022500001) 404 `unknown_game` |

Unit 1 recount. Source: `git show 03783c1b:reports/script_count_eda_2026-12-01/followup/{cluster_profiles_2024,shifts_2022_23_raw_units,examples_kmeans_8}.csv`.
- Shares: n_games 194, 138, 92, 165, 57, 208, 138, 190. They sum to 1,182, and each rounds to the printed share: 8 of 8.
- Starter shifts and n: 8 of 8 match. Bench for the favorite rout is +1.231, printed +1.2.
- Examples: 8 of 8 match on teams, score, winner and date. The OT game, 0022400002, has n_ot 1.
- "Up to 20, that season": matches the study script's `w20` window, partitioned by player and season (`script_count_eda.py:121-129`).
- The 1,158 games and 23,528 player-games are the study's usefulness rows (study doc line 334), and the 1,182 games are its judge games (line 333). Both labels on the page are right.
- The "what happens" lines match the centroid columns: total_rel, pace_rel, abs_margin, decided_min, lead_changes.
- Season keys 2022 and 2023 are the 2022-23 and 2023-24 seasons. The examples dated Nov 2024 to Mar 2025 confirm that season key 2024 means 2024-25.
- Mixing seasons: the page says once, in a muted line, that the shifts come from earlier seasons than the shares. A careful reader will not misread it. A skimmer could take "-2.0" as a 2024-25 number. Optional fix: add "(2022-23 and 2023-24)" after each card's player-games n.
- Nothing on the page reads as a chance for tonight. The frame comes first, and the only link is back to the Explore screen.

Unit 3 on the real export: 53 games served, all season 2026; 6,184 props.
- Checked chance: 2,045 props have one, and 2,045 have a block. 0 blocks have no checked chance, and 0 checked props are missing a block.
- Item counts: minutes 2,026, role 2,026, pace 1,952, teammate_out 93.
- Block shapes: 1,933 minutes+role+pace; 93 minutes+role+teammate; 19 pace only.
- Times: 0 items known after the forecast's made-at; 0 after tip; 0 forecasts with made-at after tip; 0 with no made-at.
- The shown snapshot is unique for all 2,045. Its made-at equals the stamp's, and its `proj_minutes` equals the minutes the line shows: 0 of 2,026 differ.
- Season-2025 or other-season rows in a minutes or role average: 0. By construction they cannot enter: `recent_rows` keeps the same season only and refuses 2025 by constant; `TeamData` drops season 2025; the teammate rows are same-season.
- Pace known-at: all 1,174 season-to-date rows of `team_game_factors` have an `n_games` equal to the team's game rows strictly before `as_of_date`. 598 of them would also match an "inclusive" count, because those teams had no game on that date. So pace for date D never includes D's game.
- The ranked teams number 30 on every date from 10-23; early in the season, pace needs 5 or more games.
- The history logs hold no DNP rows: 6,769 rows for 2026, 0 with zero minutes. "His last 10 games" therefore means the last 10 games he played, which matches the model's played-only windows.
- 2026-12-01 has 8 games. Each has exactly one injury report, published between 22:45Z and 02:45Z, all after the 14:00Z forecasts. So no teammate-out line shows on 12-01, which confirms the builder's finding.
- On 11-25, 11-27 and 11-28 there are 4 + 50 + 39 = 93 teammate items.
- An open block on the player card: there is no untipped game. At 04:41Z on 12-02 every game had tipped; the last, MIN at POR, tipped at 04:00Z. Not seen.
- Traded player: the average and start count follow the player across teams. The sentence says "his last 10 games", which is still true. A teammate whose last row this season is for another team is skipped.
- Fewer than 5 games this season: no minutes or role line, and nothing borrowed from last season.

Real-export look (`look-drive.mjs` through `drive.sh` on 8162/5302; screens today, teams, props, slip, combo, shapes, leg, player, game; 375 px in four looks and themes plus 1280).
- Sideways scroll: 0 px in every capture read.
- The question headings did not clip.
- Document titles follow the h1 on all six screens.
- The leg block for Mitchell pts reads cleanly at 375 px (capture read by eye).

## Visual gate
- The switch-off run was stopped at the time box after 247 rows: 239 ok, 8 FAIL. All 8 FAIL rows are tap targets under 44 px.
  - discover at 375, market lens, 4 rows: the links "See all signals" (112x22) and "Open Model History" (152x22).
  - history at 375, market lens, 4 rows: chart bars "Sun, Oct 25, 2026: 2 bets ...", 36x123.
- This diff touches neither element. The history rows show live October bets, which suggests my worktree's `data` symlink to main's data fed screens that the builder's fixtures-only run did not. I did not confirm that by running the gate at 88e5c96a, so these are **unattributed, not cleared**.
- Ask for the main session: run `visual.sh --no-pixels` at 88e5c96a and at 811dfa13 in the same worktree. The same 8 rows at both means they are not from this diff.
- Real-export look, market lens: stopped after 8 captures, all with 0 px sideways scroll. The plain-look run finished: 45 captures, ALL OK.

## Season-2025 touch (exact)
- `ExportStore(...)` loads the export's box history into memory as the app does, including its season-2025 display rows.
- My DNP count iterated every log row and skipped every row with `season != 2026` before reading any field. No 2025 value was counted, summed or shown.
- All `team_game_factors` SQL was `WHERE season = 2026`.
- One API probe asked for game id 0022500001 and got 404 (the store serves no such game).
- No forecast was scored against any outcome, in any season.

## Role line recommendation
- The no-hit-count rule exists so that a frequency of the priced outcome ("hit 7 of his last 10") does not sit beside our chance and pull the reader's estimate. "Started k of his last n games" counts starts, not the stat at the line. It cannot be read as an over or under rate, and the model really uses it (`starter10`).
- It breaks neither the rule's purpose nor its wording, which is about a stat's hit count.
- I would keep it. The test that it stays the only "N of his last M" shape and carries no stat word is the right guard.
- If Devin wants zero pattern resemblance next to a chance, "Starter in each of his last 10 games" / "Came off the bench in 3 of his last 10" changes only the words. That is his call.

## Not reached
- The player card's open block on real data (no untipped game).
- The artifact (`--bake`) build.
- The `visual.sh --betting` run.
- Pixel baselines.
- Phone hardware.
- Mutation runs of my own: I demonstrated B-3 by a monkeypatch outside the tree, and made no source mutants. `git status` is clean apart from this file and the data symlink.

## Phone-look list for Devin
1. Teams in the plain look: read the heading over the "OUR MODEL" bars and decide the wording (B-1).
2. A leg page, e.g. Mitchell points: read "What the forecast is looking at" with the pace line, and decide between cutting the line and retitling the block (B-2).
3. The role line beside the chance: keep or reword.
4. Learn → "How can a game go?": read the "Read this first" panel and one card at 375 px in dark.
5. Player card on a game before tip, tomorrow: the folded block under each prop.
6. Slip and player-card headings ("Does my slip hold up?", "What is he likely to do?"): do they read as bet prompts to you?
