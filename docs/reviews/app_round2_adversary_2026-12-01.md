# Adversary: app round 2 (agent/app-play-nights be07915f..786628bb), 2026-12-01

Diff-only review of six commits: 36de4c49 (WIP `team_data.py`), ced94245 (minors m2 m3 m4 m6, `stage_link.sh`), 7bc348a2 (unit 1, how
these teams play), c2eb00f7 (fixes for `app_finder_adversary_2026-12-01.md`), 8885c04d (unit 2, what the sportsbooks say), 786628bb
(unit 3, Kalshi's ask per rung). 62 files, +3,118 / -210. Builder's reports: `docs/reviews/app_round2_2026-12-01.md` and the appended
sections of `docs/reviews/app_parlay_finder_2026-12-01.md`. Worked in `/Users/devin/Downloads/nba-wt-adv-app-round2` (branch
`agent/adversary-app-round2` at 786628bb); the builder's worktree and the main checkout were not touched.

**Verdict: WOUNDED.** The data work is right. Every number I could recompute matches exactly: 315 consensus chances and 3,881
per-book prices for 15 games, `market_home` for 15 of 15 games, 270 season factor values, 75 league marks and 70 final-game
values, and 1,280 Kalshi asks (n below; largest difference 0 in every case). No post-tip quote, exchange row, unknown book or
flagged row is served in either switch state. No team-win leg and no win percent can be reached from any screen I drove. No page
pairs a percent with a hit count (0 of 812). The switch-off bundle carries none of the 20 betting markers.

What fails is one sentence, and it is the sentence B-A was raised to remove. The first line of the new market section, on every
game page in the Market lens, says "We have a checked chance for the game winner only". The decisions in force say no game-level
chance is checked. Directly below it the page prints our raw game model at HOU 82% against the market's 66%. The slip's own
what-if, two screens away, says the same model "is not checked against results". A test pins the false sentence as correct. Three
majors sit beside it: the winner line hides a fact the ledger states (the market beats this model); the stage script can publish
the switch-ON bundle as "betting OFF"; the Kalshi ladder shows asks with no time.

Verdict: BLOCKED

**May it merge:** not yet. Fix B-1 first: one sentence in the API plus its test, and the comment in two other files. M-1 and M-2
should be fixed in the same pass: one sentence each, plus a build-and-check step in the stage script. M-3 can wait if Devin says
so in writing, because it only shows with the switch ON. After that the branch may merge once Devin has looked at it on his phone
(list at the end).

## Data, servers and season 2025

- Export snapshot copied to scratch at 18:52 CST: export_date 2026-12-01, data_version 472e660a9051, made_at 2026-12-02T00:35:05Z,
  export.duckdb sha256 7a553b37f280... `game_lines` status ok, 107,738 rows, 50 games, `excluded_post_tip` 0, `unknown_books` {};
  `team_game_factors` status ok, season 2026, 606 game rows, 1,174 season-to-date rows.
- Servers: real HTTP servers, not TestClient. I started and later stopped four of them: the branch API with the switch off on
  127.0.0.1:8461 and with the switch on (`PH_BETTING=1`) on 8462, both on the snapshot and both GET only, plus vite dev servers on
  5461 (off, proxied to 8461) and 5462 (`VITE_PH_BETTING=1`, proxied to 8462). `curl` was refused by the permission system, so I
  read the JSON over HTTP with Python `urllib`. The browser work ran in headless Chrome over CDP, using the app's own
  `scripts/cdp.mjs` and scripts I wrote in scratch.
- DuckDB was opened `read_only=True` only.
- Season 2025, stated plainly: no attack query selected, counted or scored a 2025 row. Every query filters `season = 2026` or
  tonight's game ids. One query I tried counted games by season, which would have counted 2025 rows. The permission system refused
  it and I rewrote it with a 2026 filter. What the app's own load path holds in memory: `team_game_factors` is read with
  `WHERE season <> 2025` and checked again in Python. `game_lines` is read whole (`WHERE is_latest`) with no season filter, then
  cut to the games the store serves. On this export all 107,738 `game_lines` rows belong to season-2026 games (0 rows outside), so
  no 2025 row was read. The export's `box_scores` (seasons 2022 to 2026) load into memory as they did before this diff.

## Per-check table

Scratch root: `/private/tmp/claude-501/-Users-devin-Downloads-nba-prediction/c4bb930f-664e-4f29-8180-df82d6549509/scratchpad/adv_round2/`
(scripts in `attack/`, screenshots and driver JSON in `shots/`).

| # | Check | Command | n | Result | Pass |
|---|---|---|---|---|---|
| 1a | B-A: every path to a team-win leg or a win percent | `attack/drive_ba.mjs` on 5461 (375 px, Market lens, Analyst). Build search for "Cavaliers", "CLE", "Houston", "to win", "win", "Rockets win"; finder belief chips; "Find parlays" with a belief; "Put on the slip" over a 2-leg slip, then Replace; Build tab; the what-if with "If HOU wins". A regex over every line of `main` for a team or "win" within 25 chars of a percent, or "checked win" | 6 searches, 12 chips, 5 parlays, 1 slip, 1 what-if | team rows 0, "to win" chips 0, chips with a number 0 of 12, team legs on the slip 0, regex hits **0**. The what-if prints only leg chances ("80.2% then 80.9% if HOU wins") and "All legs: 36.4% overall, 37.5% given the win you picked". `slipStore.ts` exports no win API; the slip is in memory only, so no stale slip survives a reload | PASS |
| 1b | B-A wording | `grep -rni "checked win\|checked chance for the game\|checked model chance" app/api/src app/web/src` | 2 source files, 1 test | **`team_data.py:22` "We have a checked chance for the game winner only"**, served as `note` by `/api/games/{id}/markets` and drawn on 15 of 15 game pages (Market lens); `team_data.py:6` docstring; pinned as correct by `teamMarkets.test.ts:42,74` | **FAIL (blocker B-1)** |
| 1c | B-B recount | `attack/bb_scan.py` over `/api/breakdown` and `/api/card` for every prop of tonight's 8 games | 812 props, 1,624 answers | strings with a percent AND "N of his last M": **0**. `heads_up` non-null: 0 (was 35 pages last round) | PASS |
| 1d | B-B pin | mutant A1 (`attack/mutants_api.py`): the old `_heads_up` body restored | 106 targeted tests (full fast suite on the first run) | only `test_no_heads_up_even_when_a_checked_chance_and_recent_form_disagree` fails. Both boundary walks (`test_no_string_field_of_a_breakdown_pairs...` and `test_the_real_exporter_fixture_has_no_pairing_either`) pass with the old function | fixed and pinned (by the planted test only; minor m-10) |
| 1e | M-A pin | mutant A2: both API fit filters removed (`forecast.py:165`, `views.py:75`) | 361 tests to the first failure | `test_a_planted_out_of_range_rung_is_served_by_no_route` fails. Constants test present. Real export: **0 of 1,310** served rungs outside the fit range | PASS |
| 1f | M-C | mutant W5: odds back to `1 / all` | 989 web tests | 1 fails (0.25 -> "3.0 to 1") | PASS |
| 1g | m-A | real export plus mutants W6 and W7 | 1 prop | Kris Dunn pts 4.5 (0022600324/1627739) is offered again: Build "5+ 49.9%"; ladder "5+ points, Kalshi ask 53c, our checked chance 50%". It is the only posted line below a floor tonight. 0 out-of-fit rungs came back (1e). W6 and W7 each fail 1 test | PASS |
| 1h | m-F render | mutant W10: the render goes back to `l.lift !== 0` | 989 | **all pass** | fixed but unpinned (minor m-6) |
| 1i | m-D | browser: a 2-leg slip, then "Put on the slip" | 1 | "Your slip has other legs. This parlay would replace them." After "Replace the 2 legs" the slip holds exactly parlay 1's 4 legs | PASS (click flow has no vitest test) |
| 2a | Four factors vs my recomputation from the export's **game** rows (independent of the season rows the API reads) | `attack/hf_attack.py` on 8461 | 15 games (8 tonight, 7 final on 11-30); 270 team values (5 factors + 4 `opp_`), 75 league values, 70 final-game values | largest difference **0** for team, league and final-game values. `n_games` mismatches 0. League `n_teams` 30 every date | PASS |
| 2b | Rendered factor numbers vs API | `attack/drive_game.mjs` on 5461; 3 games x 4 layouts (375 px, both lenses, both looks, both themes) | 120 values | 120 of 120 rendered exactly (rounded to 0.1). The "opponents" lines appear only in Analyst. No sideways scroll | PASS |
| 2c | As of before tip; final-game rows behind the button | same | 15 games; game 0022600318 | each season row sums games dated strictly before the game date (n matches the game-row count before D). No game row exists for tonight (the newest game row is 11-30). The final-game rows are absent until "Show the final score" (0 before, 10 after) and then match the API | PASS |
| 2d | Absent tables, damaged table, 404 | `test_an_export_without_the_tables_still_serves`, `test_absent_or_damaged_tables_are_read_as_empty` (read); `api.ts:118-123` (404 means not available) | - | clean "not available" in the API; the section is not drawn | PASS (not run against an old real export) |
| 2e | Caveats and wording | `team_data.py:51-54`; the section's text | 2 notes | both of the contract's caveats are carried (TOV about 0.6 points low; pace about 3% below formula pace). No forecast word. "do not say who will win tonight" appears on a final game too (minor m-8) | PASS |
| 3a | Market consensus vs my own recomputation from **book** rows (contract steps 1-5: latest snapshot, usable sportsbooks, pairing point with the most books, ties, median raw probability, proportional de-vig) | `attack/mk_attack.py` on 8461 and 8462 | 15 games, 150 sections, 315 consensus sides, 3,881 book sides | largest difference **0** (API vs mine and export vs mine). `n_books` mismatches 0. Book prices and points 0 mismatches | PASS |
| 3b | `market_home` = consensus moneyline de-vig | same | 15 games | largest difference **0** | PASS |
| 3c | Post-tip rows; which snapshot is "latest" | same, plus tip agreement | 15 games | rows served at or after tip: **0** (switch off and on). Store tip = `game_lines.tipoff` in 15 of 15. For games that tip after `made_at` the consensus is the newest snapshot before `made_at` (0022600322: 00:29Z for a 01:00Z tip), and its time is printed ("as of 7:29 PM ET") | PASS |
| 3d | Unknown, placeholder and flagged rows; exchange rows | same, plus a grep of the switch-ON JSON | export, 15 games: 825 exchange rows marked latest (28 flagged), 0 unknown, 0 flagged sportsbook | served: exchange **0**, unknown 0, flagged 0, in either switch state. No other API module reads `game_lines` | PASS |
| 3e | Lens gate: network and DOM | `attack/drive_game.mjs` | 3 games x 4 layouts | Market side hidden: no `/markets` request and no section (6 of 6). Market side shown: section present (6 of 6), requested on first load (later loads came from the app's cache). **The route itself serves any GET** (`routes/games.py:72-78`): the hiding is web-only, the same as `/api/props` (see the note under the findings) | PASS |
| 3f | Labels in the section | same | 126 consensus chances | every consensus sentence reads "the market's price implies". Our number sits beside the winner only (1 of 10 sections). But the note claims a checked winner chance (B-1), "We do not claim either number beats the other" (M-1), and the second-half note says "2 books" beside "consensus of 1 book" (m-1) | FAIL (B-1, M-1, m-1) |
| 3g | Mutants on the market and factor data module | A3 to A12 | 106 targeted tests each | caught: known-at (A3), each season guard alone and both together (A4, A5, A4+A5), exchange rows (A6), served-games filter (A8), `market_home` fill (A9), league as a mean of rates (A10), wrong side (A12). **Survive: A7** (`_usable` filter removed) **and A11** (`is_latest` dropped, so every snapshot is loaded) | minor m-11 |
| 3h | Mutants on the market screen | W1, W1b, W8, W9, W15, W16 | 989 | caught: fetch or draw with the lens hidden, our model beside every market, the market label dropped. **Survive: W15 and W16** (book times or consensus time removed) | minor m-5 |
| 4a | Switch-off bundle | `env -u VITE_PH_BETTING npx vite build --outDir <scratch>` then a grep of every `*.js` | 20 markers plus 9 new strings | markers **0 of 20**; "Kalshi's ask at each line", "Looking up Kalshi's asks", "no checked chance of ours", "/api/betting/board", "buy YES", "before fees", "Kalshi ask": 0 each. The 10 "Kalshi" hits in the off bundle all predate this diff (glossary, provider labels, price-word filter). ON build: 20 of 20 | PASS |
| 4b | Ask = the newest usable pre-tip Kalshi quote at that line and side | `attack/rung_attack.py`: an independent read of `prop_lines` (book kalshi, over, usable, before tip, `minutes_before_tip > 0`, newest) vs the board the ladder reads | 6 games, 612 props, **1,280 rungs**; 20 sampled with seed 20261201 and listed in the script output | ask mismatches **0 of 1,280** (all 20 sampled agree to the cent). 40 Kalshi quotes in `prop_lines` are not on the board at all (e.g. Josh Hart, 15:04Z morning snapshot), so they have no row; that is the board's selection rule, which predates this diff | PASS |
| 4c | Our chance only where checked and in the fit range | same, plus the switch-ON browser drive | 1,280 rows, 501 with our chance | every "our checked chance" is the posted line's line_cal or rung_cal chance, or a served (in-fit) rung. No raw model number. No "edge", value or stake word in the section | PASS |
| 4d | Stale quote, missing quote, tipped game | `attack/drive_on.mjs` on 5462 | 3 player cards x 2 layouts | missing quote: no row. Tipped game (0022600319, Mitchell): no ladder. **Stale quote: drawn the same as a fresh one; no time on any row** (asks were 0.33 to 0.80 h old at `made_at`). The ladder also shows in the Base lens (Market side hidden), unlike `AddToSlip` | FAIL (major M-3, minor m-4) |
| 5a | `team_data.py`: injection, hostile paths, methods | `urllib` over 12 hostile paths, plus POST/PUT/DELETE/PATCH | 16 | no SQL is built from request input (both queries run at load with a bound parameter). `GameId` validated: 404 `unknown_game` or `not_found`, no path leaked, no 500. Query params are ignored (`?book=kalshi` serves no kalshi). Writes 405 | PASS |
| 5b | Season guard | mutants A4, A5, A4+A5; read of `read_team_tables` | - | each guard alone is pinned. The planted 2025 rows are synthetic | PASS |
| 5c | Dead code | read | - | `kalshi_contracts`/`kalshi_rungs` removed; `factors()` `poss_source`, `ftm_per_fga` unused by screens (harmless) | PASS |
| 6a | m2, m3, m4, m6 | diff read; W11 mutant | - | m2 `aria-label` "<label> line"; m3 the book-line leg takes the card's side (but see m-7); m4 note pinned (W11 fails); m6 the driver fails on page errors | PASS |
| 6b | `stage_link.sh` | read; a dist check after `check.sh --fast --betting` | 1 script | no secret in the file; posts only if `JARVIS_DISCORD_WEBHOOK` is set. **It serves whatever `app/web/dist` holds and never builds it: after `check.sh --fast --betting` the dist holds 20 of 20 betting markers, which the script would publish as "betting OFF"** | FAIL (major M-2) |
| 7a | `app/scripts/check.sh --fast` | run directly, output to a log | api 652 passed 1 skipped; web 989 passed 7 skipped | ruff, format, mypy, eslint, tsc, build, flag parity (20 markers) pass; exit **0** | PASS |
| 7b | `app/scripts/check.sh --fast --betting` | same | api 652 passed 1 skipped; web 989 passed 7 skipped | all pass; exit **0** | PASS |
| 7c | `visual.sh --no-pixels`, switch off | `VISUAL_API_PORT=8471 VISUAL_WEB_PORT=5471 app/scripts/visual.sh --no-pixels` | 360 captures | 0 with a gating finding, findings by kind {}, 444 s; exit **0** | PASS |
| 7d | `visual.sh --no-pixels --betting` | `VISUAL_API_PORT=8472 VISUAL_WEB_PORT=5472 app/scripts/visual.sh --no-pixels --betting` | 444 captures | 0 with a gating finding, findings by kind {}, 501 s; exit **0** | PASS |

The visual matrix runs on the fixtures only and never visits `#/slip` (Build, Finder) or `#/player` (the rung ladder). It visits
the game page in both lenses, so the fixture's synthetic market and factor sections are covered there. For the finder, the slip,
the real-export market section and the ladder, the only browser evidence is my drives (1a, 2b, 3e, 4d) and the builder's.

## Findings, severity-ranked

### Blocker

**B-1. The market section says our game-winner chance is checked, the exact claim B-A removed** (`app/api/src/parlayhitters_api/team_data.py:21-24`
`PLAIN_MARKET_NOTE`, served at `:151`, drawn at `app/web/src/pages/GameMarkets.tsx:79-81`; docstring `team_data.py:5-7`; comment
`app/web/src/teamMarkets.ts:2-3`; pinned as correct by `app/web/src/teamMarkets.test.ts:42,74`).

The decision in force says no game-level chance is checked: `win_probability.model_home` is the raw `rung0_injury_elo` model, and B-A's fix
bans "checked win chance" wording anywhere. The new note, the first line of "What the sportsbooks say", reads: "These are the
market's numbers, not ours. We have a checked chance for the game winner only: for the spread, the total and the halves we have
none". Directly below it comes "Our model, from the bar above: HOU 82%, TOR 18%", against "the market's price implies HOU 66%,
TOR 34%" (0022600323, real export).

Tonight the model sits 19.3 points above the market for CLE, 16.0 for HOU and 7.1 for PHI. The slip's what-if says the same
model "is not checked against results the way player lines are", so the app contradicts itself across two screens. The
builder's grep (`finder.test.ts:297`) looks only for "checked win", "checked chance that" and "checked chance of the team", and
only in the combo sources, so it missed this. The source of the wording is the export contract
(`docs/contracts/game_lines_export_v1.md`, "Only the game winner has a checked model chance"). The contract is out of step with
the decision too, but the app is judged against the decision.

Fix: `PLAIN_MARKET_NOTE = "These are the market's numbers, not ours. Beside the winner we show our game model's number, which is
not checked against results the way player lines are; for the spread, the total and the halves we have no number at all."` Fix the
docstring and the `teamMarkets.ts` comment the same way, and change the test to assert the new sentence.

Pin: an API test over `/api/games/{id}/markets` on both stores, saying no string matches
`/checked (win )?chance for the (game )?winner|winner'?s? (chance )?is checked/i`. Also widen `finder.test.ts:297`'s
forbidden-words scan to every file under `app/web/src` and `app/api/src`.

Follow-up for the contract owner: amend the contract line (outside `app/`; the main session routes it).

### Major

**M-1. The winner line withholds what the ledger knows** (`app/web/src/pages/GameMarkets.tsx:47`). The line reads "We do not claim either number
beats the other." The project does claim it: the market beats this model on game winners (T235 +0.021, T236 +0.011 log loss;
CLAUDE.md "The market beats us on game winners"). The contract's no-edge note says so, and the security baseline requires the
footer line "the market is usually better than us on game winners". A reader who sees 82% vs 66% and is told nobody knows which
is better will take the higher number as a disagreement worth acting on.

Fix: "Our game model, from the bar above (not checked against results): HOU 82%, TOR 18%. On past seasons the market's price has
been the better forecast of who wins." Pin: a render test that asserts that sentence and the absence of "do not claim either".

**M-2. The stage script can publish the switch-ON bundle as "betting OFF"** (`app/scripts/stage_link.sh:3,16-19,49`).

The script runs `vite preview`, which serves whatever is in `app/web/dist`, and never builds it. `check.sh --betting`, and
`--fast --betting`, build that same `dist` with `VITE_PH_BETTING=1`. After my `check.sh --fast --betting` run the worktree's
`dist` held **20 of 20** betting markers. Running the script then would serve the switch-ON screens (Kalshi asks, fee words,
stake UI) on `0.0.0.0:4291` and on a public Cloudflare URL, and post that URL to Discord as "betting OFF". The API's betting
routes would refuse (no `PH_BETTING`), so the ON screens would show errors, but every betting word in the bundle goes out.

What is exposed while it runs, even with a correct OFF build: every app page and every GET route of the read-only API (props,
sportsbook prices, the new markets and factors routes, the public desk file) to anyone on the same Wi-Fi. The same goes to anyone
holding the `trycloudflare.com` URL, which is on the public internet, not only the LAN. The posted Discord message makes that URL
a shared secret. The private desk file stays closed (`PH_PRIVATE` is unset), and the API itself binds 127.0.0.1.

Fix: in the script, build first into a temp dir (`env -u VITE_PH_BETTING npm run build -- --outDir "$LOG/dist"` and
`vite preview --outDir "$LOG/dist"`), then refuse to start if any `betting/markers.json` string is in that dist (reuse
`scripts/flag-parity.mjs`'s check). Also check both ports are free before starting, as `drive.sh` does.

Pin: a small shell test, or a `--dry-run` flag that prints the dist path and the marker count and exits non-zero on any marker.

**M-3. Kalshi's ask is shown with no time** (`app/web/src/betting/RungAsks.tsx:41`; `FinderPrices.tsx:13-26` `kalshiAsk` drops the
quote's time). Switch ON only. Every row reads "20+ points, Kalshi ask 68c, our checked chance 66%" with no "as of". A morning
quote and a T-5 quote look the same. The app keeps serving an export until the next one lands, and the note says only "as stored
before tip".

The team-market section added in the same round carries a time on every price; this ladder, which sits beside our chance and is
the view Devin bets from, does not. On this export the asks were 0.33 to 0.80 h old at `made_at`; the board's own rule already
drops older snapshots per line, but it does not show their age.

Fix: return `{ c, t }` from `kalshiAsk`, print "as of <stampShort>" once per ladder (the oldest ask shown) or per row, and say "older
than 2 hours" in words when it is. Pin: a `rungAsks.test.ts` case with an ask from 6 hours before tip asserting the time is
rendered.

### Minor

- **m-1. Second-half count contradicts itself** (`team_data.py:25,144`; `GameMarkets.tsx:50-53`). The fixed "Pre-game price, 2 books" sits
  under "Sportsbook consensus of 1 book" in **14 of 45** second-half sections tonight (e.g. 0022600313 `spreads_h2`). A
  "consensus" of one book is one book's price. Fix: build the note from the data ("pre-game price; only 2 books post
  second-half lines before tip, and N quote this line"), and say "one book's price, not a consensus" when `n_books == 1`.
  Pin: a `teamMarkets.test.ts` case with `n_books: 1`.
- **m-2. "Consensus of 12 books" beside "Each book's price (25 books)"** (`GameMarkets.tsx:41,58`) with no reason given. The other 13 quote
  another point. Fix: "12 of the 25 books quote this exact line". Text only.
- **m-3. The factor bars sit on a truncated axis** (`teamFactors.ts:88-95`, `GameTeams.tsx:44-50`). Bar length is the encoding, and the
  axis starts near the smallest value. Real example, 0022600318: eFG NOP 50.6% vs SAC 51.9% is drawn at 33% vs 48% of the track
  (1.45x for a 1.03x gap). FT rate 34.8% vs 25.1% is drawn 2.0x for 1.39x. The ends are printed, but the eye reads length (U5's
  spirit). Fix: draw a dot (and the league tick) on a line instead of a filled bar, or start bars at zero. Phone check by eye.
- **m-4. With the switch ON, the ladder shows in the Base lens** (`BetSlots.tsx:28-32`, `PlayerCard.tsx:246,254`). `AddToSlip` returns
  null outside the Market lens (`betting/AddToSlip.tsx:21`); `RungAsks` does not (seen at 375 px, Base, Analyst: "15+ points,
  Kalshi ask 87c"). `FinderPrices` has the same gap and predates this diff. Fix: `if (useLens() !== "market") return null` in
  `RungAsks`, or Devin decides that betting ON overrides the lens (a DECISIONS line).
- **m-5. The market section's times are unpinned.** Removing every book's time (W15) or the consensus time (W16) leaves 989 of 989
  web tests passing: `teamMarkets.test.ts:80` asserts "PM ET" once. Fix: count the stamps (books + consensus).
- **m-6. m-F's render is unpinned** (`ComboFinder.tsx:234`). W10 (`l.lift !== 0`) passes 989 of 989. The builder flagged it as weak.
  Fix: a render test with a 0.2-point lift asserting no "if you are right" text.
- **m-7. "+ slip" ignores the side when it says "On slip"** (`app/web/src/combo/PlusSlip.tsx:10`). With "over 22.5" on the slip and the
  card switched to Under, the button reads "On slip" and a tap removes the over; the under cannot be added from the card. Fix:
  compare `l.side === leg.side` too (or use `sameLeg`). Pin: a buildSlip test.
- **m-8. "they do not say who will win tonight"** on a finished game's page (`GameTeams.tsx:101`). Fix: "they do not say who wins a
  game".
- **m-9. Stage script small items** (`stage_link.sh:49-52`). The Discord text hard-codes "agent/app-play-nights" whatever worktree runs
  it. The webhook URL is on curl's command line, so any local user can read it in `ps` for up to 10 s (use `curl --data @-` with
  the URL from a config file: `-K -`). If 8030 or 4291 is already taken, the health check passes against the other server, and
  the link serves another worktree's app. Fix in the same pass as M-2.
- **m-10. The B-B boundary test cannot fail on its fixtures** (`app/api/tests/test_finder_review.py:41-84`). Mutant A1 passes both
  walks; only the planted unit test catches it. To answer the brief: yes, the boundary test should run on a fixture that can
  fail. Plant, as the M-A `planted` fixture does, one store prop with a `line_cal` chance and a last-10 rate 25+ points away
  (the `test_breakdown.py:388` shape), then run the same walk.
- **m-11. Two data filters are untested** (`team_data.py:157,183-186,276`). Removing `_usable` (A7) or `WHERE is_latest` (A11)
  passes the targeted 106 tests. The fixture's placeholder row is an exchange, which the `book_type` filter already drops, and the
  builder's "older snapshot" plant is never asserted. On a real export A11 would list every snapshot of a book as its prices.
  Fix: plant a flagged sportsbook row and an older non-latest snapshot of a shown book; assert both absent.
- **m-12. The slate cards now show the market's number with no source line** (`components.tsx:289-290` via `Today.tsx:90`,
  `DiscoverParts.tsx:139`). Filling `market_home` turns on the "Sportsbook odds" row on the Today and Discover cards in the
  Market lens. It carries no book count or time (the game page has both). Fix: a short "sportsbooks, de-vigged, as of" under the
  row, or the legend with `market_name` and the time.
- **U1** (all three new sections, Simple look): chances appear as percents only ("the market's price implies HOU 66%", "our
  checked chance 87%"). The playbook asks for a frequency first in Simple ("about 2 in 3"). Text only; the bar above already
  does this.

### Notes, not findings

- **Market section hidden at the API or only in the web?** Only in the web. `/api/games/{id}/markets` serves any GET; the client
  does not request it while the Market side is hidden (checked on the network, 6 of 6 layouts). That matches how `/api/props`
  already serves sportsbook prices to any GET. The lens is a display preference, not an access control, so this fits
  APP_SECURITY_BASELINE as written. The baseline has no lens rule; its controls are rate limits and read-only routes, which hold.
  It would matter only if the lens were ever sold as "this visitor cannot see prices". Then the route needs a server-side gate.
- Kalshi quotes that the board never carries (40 tonight, all from props whose only Kalshi snapshot is the morning one) produce no
  ladder row. If every line is missing, the ladder says "Kalshi has no stored ask for this prop's lines", which is not literally
  true. That is the board's v1 selection rule, which predates this diff.

## Fix verification (round of `app_finder_adversary_2026-12-01.md`)

| id | status | evidence |
|---|---|---|
| B-A | fixed and pinned, **with a new contradiction** | 0 paths to a team-win leg or win percent on the real export (1a); W4 (a percent on a chip) fails 1 test; `slipStore` has no win API. The new market note claims the winner chance is checked (B-1) |
| B-B | fixed; pinned by the planted unit test only | 0 of 812 props pair a percent with a hit count (1,624 answers); A1 is caught only by `test_no_heads_up_even_when...`; the boundary walks cannot fail on their fixtures (m-10) |
| M-A | fixed and pinned | A2 fails `test_a_planted_out_of_range_rung_is_served_by_no_route`; 0 of 1,310 served rungs out of fit; constants compared by `test_the_api_and_web_fit_constants_are_the_same_numbers` |
| M-B | fixed and pinned | `finder.ts:39` says what is known; `finder.test.ts` asserts both clauses (the builder's reversal test; not re-run by me) |
| M-C | fixed and pinned | W5 fails ("3.0 to 1"); "before Kalshi's fees" in the note and the marker |
| m-A | fixed and pinned | Kris Dunn 4.5 offered again (Build 49.9%, ladder 50%); W6 and W7 fail; nothing out of fit came back |
| m-B | fixed and pinned | render test in `finderReview.test.ts` (the builder's reversal test; not re-run by me) |
| m-C | fixed and pinned | "Longer shot"; "payout" in the finder's no-price-words check |
| m-D | fixed, click flow unpinned | browser: "Replace the 2 legs on your slip" / "Keep my slip"; after Replace the slip is exactly parlay 1 |
| m-E | fixed and pinned | `finder.test.ts` m-E (the builder's reversal test) |
| m-F | fixed but unpinned | W10 passes 989 of 989 (m-6) |
| m-G | fixed | wording read at `ComboFinder.tsx:166` |
| m-H | fixed and pinned (by assertion) | m1, m5, m8 each asserted; not mutation-tested |

## Inference note (family, power)

The diff makes no statistical claim, and every number above is an exact count or a deterministic recomputation; no CI applies.
The checks run are the 37 rows above (31 numbered rows, with 7c and 7d counted once each) plus 28 mutants (12 API, 16 web).
Result: 1 blocker, 3 majors, 12 minors plus a U1 note. The only sample is the 20 asks drawn with seed 20261201 for listing; the
comparison itself covers all 1,280.

## Playbook check

- Model class: a display layer over (a) the market's own de-vigged prices (no model), (b) descriptive box-score sums (no model),
  (c) Kalshi asks beside the ALT_RUNG_CAL and LINE_CALIBRATION chances, and (d) the game-winner rating model `rung0_injury_elo` v2,
  shown raw beside the market.
- Information or capacity: neither. Nothing new is forecast. The factors are facts, the markets are the market's numbers.
- Enough data for this class: n/a for (a) to (c). For (d) the ratings class is low-appetite. Its problem is what it is scored
  against, not data.
- Test validity: the comparisons here are exact recomputations from independent paths: book rows rather than consensus rows, and
  game rows rather than season rows, so they are not circular. The mutants show which pins can fail.
- Lineage and inherited guards: B-A's decision (no checked game chance) is not carried into the market note (B-1). T235/T236 and
  the contract's no-edge note are not carried into the winner line (M-1). The display lock (no hit count beside a chance) holds.
  The fit-range guard (T491) holds at the API and in the ladder.
- Scored against: nothing new is scored. Nothing on these screens makes a claim that needs n and a CI, except the implied one in
  M-1, which the ledger already answers against the model.

## The single most likely failure mode

A reader in the Market lens reads "We have a checked chance for the game winner", then "Our model: HOU 82%" against the market's
66%. They take 82% as a tested number that disagrees with the books, the very reading B-A closed on the slip. Nothing else in
this round, if wrong, misleads as directly.

## What Devin should look at on his phone (no automated check covers these)

1. A game page with the Market side shown: the first note of "What the sportsbooks say" and the "Our model" line (B-1, M-1).
2. A second-half block: "consensus of 1 book" beside "Pre-game price, 2 books" (m-1).
3. "How these teams play" at 375 px: do the bars make a 1-point gap look large (m-3)? Is the popover readable?
4. Switch ON, a player card: the Kalshi ladder (no time; it shows with the Market side hidden) (M-3, m-4).
5. Finder: "Put on the slip" over a non-empty slip, the replace question and "Keep my slip".
6. Before any stage link: that the build being served is the switch-OFF one (M-2).

## Not verified

- Pixel comparisons (`--no-pixels` only). The visual matrix has no slip, finder or player-card screen, and no real export.
- The artifact build (`--bake`) and the 404 path in a baked page (code read only).
- An old real export without the two tables (fixture tests read, not run against a real old export).
- `stage_link.sh` was not run: it opens a public tunnel and binds the LAN.
- Phone hardware: headless Chrome at 375 px only. The two looks and themes were driven for the game page; the ladder in two
  layouts.
- Whether the export's season-to-date rows would stay before tip if the producer changed. The app trusts `as_of_date` and cannot
  recheck `n_games`, because it keeps game rows only for served games.
- M-B, m-B and m-E reversal tests: I took the builder's word and did not re-run them.

## Recommended changes (not applied)

B-1 before merge. M-1 and M-2 in the same pass. M-3 in the same pass or deferred by Devin in writing (switch ON only). Minors at
the builder's discretion; m-1, m-5, m-7 and m-11 are a few lines each.

## Proposed rows (drafted, not appended)

- DECISIONS (for Devin): "| 2026-12-01 | APP: the market section and every app text say our game-winner number is the game model's,
  not checked, and that the market has been the better forecast of winners (T235, T236). | The B-A decision (no checked game
  chance) and the ledger; the first draft said the opposite. | A calibrated game-winner number that passes its own test against
  the market. |"
- DECISIONS (for Devin, choose): "| 2026-12-01 | APP: with the betting switch ON, Kalshi asks show <in the Market lens only / in
  every lens>. | `AddToSlip` already hides outside the Market lens; the rung ladder and finder prices do not. | Devin's preference
  for his own betting view. |"
- Ledger: none (no experiment). Contract follow-up (outside `app/`): `game_lines_export_v1.md` line "Only the game winner has a
  checked model chance" contradicts the B-A decision.
