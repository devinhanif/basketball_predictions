# Adversary re-review: app round 2 fix round (agent/app-round2-fixes 786628bb..9d8706ac), 2026-12-01

This is a diff-only re-review of commit 9d8706ac (27 files, +767/-109): the fixes for `app_round2_adversary_2026-12-01.md`. The builder's
table is "Round 2 review fixes" in `docs/reviews/app_round2_2026-12-01.md`. I worked in `/Users/devin/Downloads/nba-wt-adv-app-round2-fixes`
(branch `agent/adversary-app-round2-fixes` at 9d8706ac). I did not touch `nba-wt-play-nights`, `nba-wt-app-fixes` or the main checkout.

**Verdict: SURVIVES.** Every finding of the last round is fixed, and every pin that matters failed under my own reversal of it: B-1, M-1,
M-3, m-1, m-3 to m-7, m-10, m-11 and m-12 (21 mutants, all caught, listed below). The recounts on a fresh export match exactly, as
before. The stage script now builds and checks its own switch-off bundle and serves only that bundle. When I made the build come
out switch-ON through a `.env.local` file, the marker check refused it. What is left is eight minors: two in the stage script,
one pin gap in the web wording scan, three on the ladder's new text, one about the M-1 sentence's numbers, and one contract
wording nit. None of them puts a wrong number or a false claim on a screen today.

Verdict: APPROVED

**May it merge after Devin's phone look:** yes. Fixing the minors can follow in the next pass. The phone list is at the end.

## Data, servers, season 2025

- I took a fresh export snapshot at 20:22 CST: export_date 2026-12-01, data_version 472e660a9051, made_at 2026-12-02T02:05:05Z,
  export.duckdb sha256 8556426981db.... Games open during the review (02:22Z to 02:50Z): **0022600326** (UTA at GSW, tip 03:00Z) and
  **0022600325** (MIN at POR, tip 04:00Z). Games 0022600319 to 0022600324 had tipped; 0022600312 to 0022600318 were final.
- Servers, all started and stopped by me, all real HTTP rather than TestClient, all read with Python `urllib` and headless Chrome over CDP:
  - the API with the switch off on 127.0.0.1:8491, and with the switch on on 8492;
  - vite on 5491 (off) and 5492 (on);
  - in the stage-script tests, `vite preview` on 5491 and uvicorn on 8491.
  `lsof` on all four ports afterwards: no listener.
- DuckDB `read_only=True` only. No query selected, counted or scored a season-2025 row: every query filters season 2026 or tonight's
  ids. The app's load path is unchanged from the last review: `team_game_factors` is read `WHERE season <> 2025`, and `game_lines`
  rows are all 2026 games on this export.

## Fix verification

The "Reversal" column lists my own mutants, run on a scratch copy of 9d8706ac. The web suite has 1,021 tests; the API mutants ran
the four touched API test files (100 tests).

| id | status | reversal (my mutant -> result) | real export |
|---|---|---|---|
| B-1 | fixed and pinned (API strictly; web scan weaker, n-4) | API: old note -> 3 fail; note rewritten as "Our win number has been tested against results" -> 2 fail; "Our win number is checked" -> 2 fail (any "checked" in `/markets`, `/games/{id}` or `/factors` must be the exact negation). Web: a false sentence put in `GameMarkets` -> 2 fail (exact text pinned). **A false sentence put in `WinLegend` -> 1,014 of 1,014 pass** (n-4) | the new note on every `/markets` answer; checked: 3 games x 4 layouts; the only "checked" on the game page is the negation |
| M-1 | fixed and pinned | old sentence back -> 1 fail | "Our game model, from the bar above (not checked against results): POR 58%, MIN 42%. In our tests on past games the market's price was the better forecast of who wins. ..." |
| M-2 | fixed; check pinned; script steps pinned by text | see "Stage script" below | not run (it opens a public tunnel) |
| M-3 | fixed and pinned | time removed -> 2 fail; "old price" mark removed -> 1 fail; limit x4 -> 1 fail | "15+ points Kalshi ask 87c as of 8:02 PM ET · old price our checked chance 87%" (see n-6) |
| m-1 | fixed and pinned | fixed "2 books" note in the API -> 3 fail; one-book wording removed in the web -> 1 fail | "One book's price, not a consensus, as of 8:59 PM ET" (0022600326 second-half spread); the note now counts the books |
| m-2 | fixed and pinned (the builder's test) | not re-run | the books count appears in the consensus wording |
| m-3 | fixed and pinned | bars back -> 1 fail | 10 dots, 0 filled bars, on every game page driven; scale ends and league tick printed |
| m-4 | fixed and pinned | each lens gate removed -> 1 fail | switch ON, Base lens: no ladder and **0 requests** to `/api/betting/board` |
| m-5 | fixed and pinned | book times removed -> 1 fail; consensus time removed -> 1 fail | times present |
| m-6 / m-F | fixed and pinned | `IfRight` back to "any lift" -> 1 fail | - |
| m-7 | fixed and pinned | side ignored again -> 1 fail | - |
| m-8 | fixed (text only) | - | "they do not say who wins a game" |
| m-9 | fixed (port race remains, n-2) | the stage test pins: no hard-coded branch, webhook not on a curl line | - |
| m-10 | fixed and pinned | old `_heads_up` -> the planted unit test AND the boundary walk fail | 0 of 812 props pair a percent with a hit count |
| m-11 | fixed and pinned | `_usable` removed -> 1 fail; `is_latest` dropped -> 2 fail | - |
| m-12 | fixed and pinned | source line removed -> 1 fail | Market lens: 9 source lines on the Today cards ("Sportsbooks (consensus of 33, de-vigged), as of 8:59 PM ET"); Market side hidden: **0** |
| U1 | not done (provisional choice) | - | percents only in the Simple look; this is Devin's call, not a defect |

Note: my first run of the web mutants ran at the same time as the API mutants on the same scratch copy, so the wording scan picked up
the API's mutated note, which is cross-contamination. I re-ran the affected web mutants alone; the results above are from the clean runs.

## Stage script (`app/scripts/stage_link.sh`) and `check-bundle-markers.mjs`, read as an attacker and as a tired operator

The script itself was not run. I exercised its parts on spare ports and scratch directories.

| question | answer | evidence |
|---|---|---|
| Does it build switch-off whatever the calling shell has set? | **For environment variables, yes**: `env -u VITE_PH_BETTING` on the build and the preview, and `-u PH_PRIVATE -u PH_BETTING -u VITE_PH_BETTING` on the API. **For `.env*` files, no** (n-1): vite also reads `app/web/.env`, `.env.local`, `.env.production` and `.env.production.local`. These are git-ignored, so `git status` does not show them. | I put `.env.local` with `VITE_PH_BETTING=1` in a scratch copy, then ran the same `env -u VITE_PH_BETTING npx vite build`: the bundle is **switch-ON, 21 of 21 markers**. The marker check then exited 1 and named all 21. So the script refuses; it does not publish. The API reads no env file (`os.environ` only; no dotenv in `app/api/src`) |
| Can the marker check pass an ON bundle? | Not a real one today | It scans every `.js/.css/.html/.json/.map/.webmanifest` file in the directory, lazy chunks included. A real ON build carries all 21 markers (flag parity, run in both `check.sh` runs). Ways it could be beaten: (a) `markers.json` edited, but anyone who can edit it can edit the script too; an empty list exits 2; (b) betting code that carries no marker string leaks into the OFF build, which flag parity would not see either; (c) the minifier escapes a marker (for example `Kalshi\'s`), but flag parity would fail on the ON build first. A clean OFF build gives 0 of 21 (exit 0) |
| Does it serve only the temp build? Is there a fallback to an old dist? | Only the temp build; no fallback | The build or the check failing hits `exit 1` before any server starts. The preview uses `--outDir "$DIST"`, and the script never names `web/dist` outside a comment (pinned) |
| Cleanup on Ctrl-C and on failure | Works | Tested with a copy of its trap: SIGINT to the whole process group (what Ctrl-C does), TERM and HUP all run the EXIT trap, and the children are gone. Killing the recorded pids (`exec env ... npx` / `uv run`) stops the real listeners: `vite preview` and uvicorn ports were free 3 s later. The trap deletes `$DIST` but leaves `$LOG` (build, API, web and tunnel logs, including the public URL) in the temp dir (n-3) |
| Port check races | One remains (n-2) | The ports are checked **before** a 30 to 60 s build. If another server takes 4291 during the build, the first health check can be answered by that server while our vite preview is still starting. `kill -0` passes at that moment, so the script would publish the foreign server |
| Webhook never on a command line or in a log | Holds | `printf` (a bash builtin) pipes `url = "..."` into `curl -K -`, so `ps` never shows it. `msg.json` holds only the message and is deleted. No `set -x`. The Discord text is "App review link (<branch>, betting OFF, today's export): <url>": a branch name and a temporary URL, nothing personal |
| What is reachable from the LAN and through the tunnel | The switch-off app and every GET route of the read-only API | Checked against my switch-off API: `/api/betting/board/...`, `/api/betting`, `/api/betting/summary`, `/api/betting/providers` all answer **404 not_found**. `/api/desk` answers 404 `no_desk`. `/openapi.json` and `/docs` answer 404. `/api/games/{id}/markets` and `/factors` answer 200 (sportsbook prices and box-score facts, as `/api/props` already does). Writes answer 405 (last review). The API binds 127.0.0.1, and only `vite preview` binds 0.0.0.0 |

## New findings (all minor)

- **n-1. A git-ignored `.env*` file can turn the stage build ON** (`app/scripts/stage_link.sh:4,33`). `env -u` removes the variable from the
  process environment, and vite then takes it from `app/web/.env.local` if that file sets it. The marker check catches the result
  (shown above), so nothing goes out. But the script's comment ("builds the switch-OFF bundle itself") is false in that case, and the
  operator gets "the bundle carries betting markers" with no hint of why.
  Fix: build with `env VITE_PH_BETTING=0` (a set process variable beats every `.env` file) and say so in the comment.
  Pin: in `stageLink.test.ts`, assert the build line sets `=0`. Better still, add a test that builds a scratch copy with a planted
  `.env.local` and expects 0 markers.
- **n-2. Port check, then a long build, then launch** (`stage_link.sh:22-29` vs `:42-53`). If another process takes 4291 during the build,
  the first health check can pass against it.
  Fix: re-run the port check just before launching. After the health check, confirm the 4291 listener is ours: `lsof -t` on 4291 gives
  a pid whose parent chain includes `$web_pid`.
- **n-3. Logs are left behind** (`stage_link.sh:20`). The EXIT trap removes `$DIST` but not `$LOG`, which holds the tunnel log with
  the public URL plus the API and web access logs. They sit in a user-only temp dir, so the risk is small.
  Fix: `rm -rf "$LOG"` in the trap, or print its path at exit so the operator knows.
- **n-4. The web wording scan is easy to step around** (`app/web/src/wording.test.ts:9-10`). It missed **8 of 8** false phrasings I tried,
  including "Our checked chance the home side wins: 82%", "Our win number has been checked", "checked chance to win" and "our checked
  chance of a CLE win". A mutant adding "Our model is our checked chance the home side wins" to `components.tsx` `WinLegend` (the game
  page and the Today legend) passes all 1,014 web tests. The API side is strict (any "checked" must be the exact negation) and caught
  all 3 of my API mutants.
  Fix: apply the API's strict rule in the web too, limited to files that show a game-level number (`components.tsx` WinBars and
  WinLegend, `pages/Game.tsx`, `pages/GameMarkets.tsx`, `teamMarkets.ts`, `pages/Today.tsx`, `DiscoverParts.tsx`). In those files any
  "checked" must be one of the pinned negations. Player-line files legitimately say "our checked chance".
- **n-5. The missing-ask sentence names lines Kalshi never lists** (`app/web/src/betting/RungAsks.tsx:32-34`). Real export, Deni Avdija
  points: "Lines we have a checked chance for but Kalshi has no stored ask: 13+ points, 14+ points, 16+ points, 17+ points, ...". Kalshi's
  points ladder runs in steps of 5 (`altLines.ts` KALSHI_STEP), so 13+ is not missing from Kalshi; Kalshi never offers it. The sentence
  reads as a gap in our data.
  Fix: filter with `onKalshiGrid(stat, line)`. Pin: a `rungAsks.test.ts` case with an off-grid checked rung.
- **n-6. "Old price" is on every row, and it is judged once** (`RungAsks.tsx:42,56`). On the real export every ask was 0.26 to 2.30 h old
  at `made_at` (n 1,304). Against a 15-minute limit and exports about an hour apart, the mark is on practically every row, so it no
  longer tells one ask from another. `now` is also taken once, at load, so an open page never re-marks a row.
  Fix: show the age ("38 min old", "2 h old") instead of, or beside, the flag, and recompute on a minute timer.
  Pin: a test with two asks of different age that asserts both ages are rendered.
- **n-7. The M-1 sentence is a claim with no numbers within reach** (`teamMarkets.ts` `MARKET_BETTER_SENTENCE`). The sentence is true:
  T235 (season 2023, n 1,318 games, log loss +0.0212 [0.0126, 0.0300]) and T236 (2024, n 1,315, +0.0107 [0.0006, 0.0211]); market
  better in both, CIs clustered by game. The provisional choice "no number, so no n" is defensible on a phone. The project rule says
  a claim carries n and a clustered CI, though, and the Analyst look has room for them.
  Fix: an info popover (or the Analyst look) with "2 seasons, about 1,300 games each; the market's log loss was lower by 0.021 and 0.011".
  Text only.
- **n-8. The contract and the app disagree on two words** (`docs/contracts/game_lines_export_v1.md:34,154,156` on main).
  - The screen table forbids "the word 'checked' on our win number", while the app (by the provisional decision) prints "not checked
    against results". The intent is the same; the literal text conflicts.
  - The contract still prescribes a fixed "pre-game price, 2 books". The app now prints the real count, which is better.
  Fix: in the contract, "a claim that our win number is checked", and "pre-game price, N books". This is outside `app/`; the main
  session routes it.

### Judging the provisional decisions

- **B-1 wording:** right. It says what the number is (our game model's) and what it is not (checked), and the API pin is strict.
- **M-1 wording:** right in substance; see n-7 for the numbers.
- **m-4 (betting ON, the ladder and finder prices hidden with the Market side hidden):** right. It matches `AddToSlip`, and the ladder
  does not even fetch the board in the Base lens.
- **m-3 (dots on a common scale):** right. Each team's dot sits in its own track with the league tick, the scale ends are printed, and
  the scale sentence says position is the value. A gap is still magnified relative to the scale span, but position encodes the
  difference honestly and the printed ends anchor it. Nothing misleads that a reader cannot check against the numbers printed beside
  each dot.
- **U1 not done:** acceptable for now. The bar above already gives the frequency wording. It stays on the list.

## Recounts on the fresh export

| Count | Command | n | Result |
|---|---|---|---|
| Team-win paths | `attack/drive_ba.mjs` on 5491 (open games 325, 326) | 6 searches, 6 chips, 5 parlays, 1 slip, 1 what-if | **0**; chips with a number 0 of 6; regex hits 0 |
| Percent plus hit count | `attack/bb_scan.py` | 812 props (1,624 answers) | **0**; `heads_up` non-null 0 |
| Out-of-fit rungs served | `in_fit_range` over `/api/games` | 1,318 rungs | **0** |
| Exchange rows served | `attack/mk_attack.py` on 8491 and 8492 | 15 games | **0** in both states; unknown 0; post-tip **0** |
| Market values | same; my own consensus from book rows | 315 consensus sides, 3,881 book sides, 15 `market_home` | largest difference **0** |
| Factor values | `attack/hf_attack.py`, from game rows | 270 team, 75 league, 70 final-game values | largest difference **0**; `n_games` mismatches 0 |
| Kalshi asks | `attack/rung_attack.py`, from `prop_lines` | 1,304 rungs | mismatches **0** |
| Switch-off bundle | `check-bundle-markers.mjs` on my scratch OFF build; flag parity in both `check.sh` runs | 21 markers | **0 of 21** (ON: 21 of 21) |
| Missing-ask sentence complete? | checked grid lines with no Kalshi ask vs lines named | 54 (games 325, 326) | 54 of 54 named; 0 left out (but see n-5 for off-grid lines) |

## Regression (run directly, output to logs in scratch)

| run | result | exit |
|---|---|---|
| `app/scripts/check.sh --fast` | api 660 passed 1 skipped; web 1,014 passed 7 skipped; flag parity 21 markers | **0** |
| `app/scripts/check.sh --fast --betting` | same counts | **0** |
| `VISUAL_API_PORT=8481 VISUAL_WEB_PORT=5481 app/scripts/visual.sh --no-pixels` | 360 captures, 0 gating findings, 454 s | **0** |
| `VISUAL_API_PORT=8482 VISUAL_WEB_PORT=5482 app/scripts/visual.sh --no-pixels --betting` | 444 captures, 0 gating findings, 515 s | **0** |

These two visual runs are the only ones on the final tree. The matrix still covers neither the slip and finder nor the player card
(the ladder), and it uses fixtures only. My browser drive covered the game page (3 games x 4 layouts at 375 px: both lenses, both looks,
both themes), the Today page in both lenses, the player card with the switch on in both lenses, and the slip and finder. There was
no sideways scroll and no page error in any of them.

## Playbook check

- Model class: unchanged from the last review (a display layer over market prices, box-score facts, Kalshi asks beside the
  ALT_RUNG_CAL and LINE_CALIBRATION chances, and the raw `rung0_injury_elo` winner number).
- Information or capacity: neither; this round adds no forecast.
- Test validity: the pins were checked by reversal, not by reading. The stage script's check was tested on a real ON bundle made
  through an `.env` file, not only on hand-made strings.
- Lineage and inherited guards: the B-A decision is now carried into the market text (API strict, web partial: n-4). T235 and T236
  are carried into the winner line (n-7 for the numbers). The display lock and the fit-range guard still hold.
- Scored against: nothing new. The one claim on screen (the market forecast winners better) rests on T235 and T236.

## The single most likely failure mode

A later edit puts "checked" back beside a game-level number in a web-only string, such as the legend or a slate card. The web scan
does not catch it (n-4), and the API's strict rule never sees web strings.

## What Devin should look at on his phone, in this order

1. A game page with the Market side shown (MIN at POR or UTA at GSW tonight). Read the top note of "What the sportsbooks say" and the
   "Our game model ... not checked against results ... the market's price was the better forecast" line beside the winner. Do they
   read the way you want?
2. A second-half block that says "One book's price, not a consensus", under "Pre-game price; 2 books post this market". Is that clear
   or fussy?
3. "How these teams play" at phone width in both looks and themes. Are the dots and the league tick readable, and is a 1-point gap
   read correctly against the printed scale ends?
4. The Today page with the Market side shown: the new "Sportsbooks (consensus of 33, de-vigged), as of ..." line under each card's
   odds row. Hide the Market side and check it is gone.
5. With the betting switch on, a player card: every Kalshi row says "old price" (n-6), and the missing-ask sentence lists 13+, 14+
   (n-5). Hide the Market side and check the ladder disappears.
6. Finder: "Put on the slip" over a non-empty slip, the replace question and "Keep my slip"; the belief chips carry no percent.
7. Before running `stage_link.sh`: make sure no `app/web/.env*` file sets the switch (n-1), and nothing else is on 8030 or 4291.

## Not verified

- `stage_link.sh` end to end (public tunnel, Discord post). Its parts were tested as described above.
- Pixel comparisons (`--no-pixels` only), the baked artifact, phone hardware (headless Chrome at 375 px only).
- m-2's reversal (the builder's test; not re-run by me).
- `lsof` cannot see other users' processes on macOS, so the port check is complete only on a single-user Mac.

## Recommended changes (not applied)

The minors n-1 to n-6 in the next pass: each is a few lines plus a test. n-7 and n-8 are wording, n-8 outside `app/`.

## Proposed rows (drafted, not appended)

- DECISIONS (for Devin): "| 2026-12-01 | APP: the game-level wording is final: the market note, the 'not checked against results'
  label on our winner number, and 'the market's price was the better forecast' (T235, T236). | B-A, B-1, M-1 of the round 2
  adversary reviews. | A game-winner number that passes its own test against the market. |"
- Ledger: none (no experiment). Contract follow-up: n-8.
