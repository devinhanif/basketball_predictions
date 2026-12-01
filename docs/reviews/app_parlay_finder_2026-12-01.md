# Parlay finder, team-win legs and the "if X wins" condition (agent/app-play-nights), 2026-12-01

All changes are under `app/` plus this file. Worked in a second worktree (`~/Downloads/nba-wt-play-nights-3`), not in the one serving Devin's preview.

## 1. Team win as a leg and as a condition (engine, no pipeline change)

- `combo/types.ts` `TeamWinLeg { kind: "team_win", game_id, team, p_home }`; `combo/engine.ts` `mergeLegs`: "team X wins" is a threshold on the margin latent z, `t = Phi^-1(1 - p_home)`; home wins is z > t, away wins is z <= t. `p_home` is the CHECKED win chance (the game page's `win_probability.model_home`). `mu_m` and `sd_m` are not read for this event (a test moves them to absurd values and P(win) does not change). The stored `own_margin` correlations still link the margin latent to each player's stat, signed by side (home player +, away player -). A team-win leg cannot be mixed with a `team_margin` leg in one game (it throws).
- `conditionalOnWin` and `evaluateGiven`: P(legs | X wins) = P(legs and win) / P(win) from the same copula; legs in other games do not move (games multiply). P(win) is the checked chance exactly (1e-12 in the test).
- No checked win chance for a game: `winLegsOf` returns no team legs for it, so none are offered (slip search, finder).
- Slip (`combo/ComboBuild.tsx`, `slipStore.ts`): searching a team shows a "to win" chip with the game page's chance; a win leg is listed with Remove; a separate "If a team wins" panel (a what-if, not a leg) shows each same-game leg's chance given the win and says "Legs in other games do not move: games are treated as independent." Script and "Play 20 nights" are off while a win leg is on the slip (they have no model for it).
- Spread, total and half legs: not built (no checked chance).

## 2. The finder (`combo/finder.ts`, `combo/ComboFinder.tsx`, a "Finder" tab in the slip check; Build links to it)

Inputs: optional belief(s) (one team per game, from tonight's slate with a checked win chance), legs 2 to 6 (default 4), preset Safer / Balanced (default) / Bigger payout, "Use alt lines" (on), optional only-these-games, must-include player, leave-out player. Output: up to five parlays, each with its legs (covered lines only: the posted line over or under, and Kalshi-grid rungs over), "If you are right about X" (belief given), "Overall", the legs that lean most on the belief (lift in points), and "Put on the slip".

**Ranking rule (one paragraph, also in `finder.ts` and as one sentence on screen).** A leg is a candidate when its own checked chance sits in the preset's band (Safer 55 to 92 percent, Balanced 40 to 85, Bigger payout 25 to 65), the belief does not hurt it by more than one point, its player is not left out; one leg per player-stat, at most two legs per player, at least two players, a must-include player in every parlay, and, when a belief is stated, at least one leg in a belief game. The pool is the best 12 legs per game (by the chance if the belief is right, else its own chance). A parlay's score is 2 x TOP - BOTTOM, where TOP is the chance all legs hit if the belief is right (no belief: the overall chance) and BOTTOM is the overall chance (no belief: the chance if the legs were unrelated): the chance, plus a bonus for what the belief, or the legs moving together, adds. A beam of 30 states per level extends by every pool leg (ties broken by leg text), the best 60 are shortlisted, and up to five are shown, skipping any that shares more than half its legs (floor(n/2)) with one already shown. Deterministic; about 60 ms on an 8-game synthetic slate.

No belief (Devin's addition): the same constraints and band, ranked by overall chance with the bonus for same-game legs that move together; the screen shows only "Overall" plus "These legs move together: X% together vs Y% if they were unrelated".

Honesty on screen: "If you are right about X" beside the conditional, "Overall" beside the unconditional, every time; the best-of-many sentence (3 to 5 points, T495); "Legs in different games are treated as independent"; checked chances only; no price words in the switch-off build (a test).

## 3. Prices (betting switch ON only)

`betting/FinderPrices.tsx` (reached only through `BetSlots.FinderPricesSlot`, so the switch-off bundle has none of it; marker added to `markers.json`): for each leg, GET `/api/betting/board/...`, the newest usable Kalshi quote at exactly that line and side; shows the ask and, when every leg has one, the product as an estimated combined price per $1 and "about N to 1", labelled "Estimate: priced leg by leg; a real parlay price will differ." No stake, no order, nothing sent; GET only.

## 5. The maths checked outside the engine

`app/web/scripts/verify_win_maths.py` (read-only on `data/export/latest`, export date 2026-12-01, season 2026; DuckDB `read_only=True`): P(win) = latest primary `win_probs.p_home`, P(leg) from the combo grid, P(leg and own team wins) by `scipy.integrate.quad` of the bivariate normal at `t = Phi^-1(1 - p_home)` with the stored own_margin correlation (+ home, - away). A temporary vitest ran the TypeScript engine on the same three cases; all match to 4 decimals (they agree to 6 shown):

| case | side | P(win) | P(leg) | P(leg and win) | P(leg given win) |
|---|---|---|---|---|---|
| James Harden pts over 19.5, game 0022600319 | home | 0.7165 / 0.7165 | 0.4965 / 0.4965 | 0.365825 / 0.365825 | 0.510572 / 0.510572 |
| LeBron James pts over 17.5, game 0022600320 | home | 0.670742 / 0.670742 | 0.4993 / 0.4993 | 0.345678 / 0.345678 | 0.515366 / 0.515366 |
| Karl-Anthony Towns pts over 21.5, game 0022600322 (away team wins) | away | 0.720628 / 0.720628 | 0.4836 / 0.4836 | 0.358492 / 0.358492 | 0.497471 / 0.497471 |

(each cell: engine / independent Python). The link between a team winning and one player's points is small (own_margin about 0.07), so a belief moves a leg by a point or two; the screen says so.

## Tests

`combo/finder.test.ts` (threshold home and away, the condition and total probability, other games do not move, finder constraints, determinism, difference rule, no price word, 8-game timing), `betting/finderPrices.test.ts`; `noRawChance.test.ts` still passes.

## Not done

Spread, total, half legs (no checked chance). The belief is not itself a leg of the parlay. Must-include / leave-out are one player each, chosen from a list.

## Adversary fixes (review 043b3063, WOUNDED): what was fixed and the test that pins each

| id | fix | pinned by |
|---|---|---|
| B1 | The fit range is applied at the source: the API (`forecast.in_fit_range`, same numbers as `altLines.FIT_MIN_LINE` and `FIT_R_RANGE`) refuses an out-of-fit rung in `shown_probs` and drops it from the `rung_cal` the API serves (`views._in_fit`), so Swipe, Explore, the leg page and the player card cannot offer or print it; the web filters `offeredLines` and `offeredLegLines` by the stat's floor as well; the finder refuses an alt candidate below the floor. | `web/src/fitRange.test.ts` (a 4.5-points rung is not offered by `offeredLines` or `offeredLegLines`), `combo/finder.test.ts` "never returns an out-of-fit rung", `api/tests/test_export_store.py` (lines beyond the fit are not served as checked) |
| B2 | The leg page prints no model-only chance: `breakdown._model` and the ladder hide the number whenever the chance source is `model` (not only when the prop has a calibrated number elsewhere). Where the source IS checked, the "In plain words" paragraph no longer prints the last-10 hit count beside it (it says "averaged X over his last N games") and the hit-rate-versus-model sentence is gone (`_disagree`): a checked chance never sits beside a hit count. | `api/tests/test_dissect.py` (`test_no_dissection_or_model_say_carries_a_percent_when_the_source_is_the_model`, and the template tests), `test_breakdown.py`, `test_calibrated_only.py` |
| M1 | `combineSlip` returns `{ value, failed }`; a throw is logged to the console and the card is replaced by "We could not work out the chance of this combination." (the combo screens may not use the word "price"). | `finder.test.ts` "M1" (a forced throw) |
| M2 | A planted `book_main_line` (27.5, where the books carry 26.5) is read by the game page, the breakdown and the key props; the old vacuous `assert seen >= 0` is gone. | `api/tests/test_export_store.py::test_a_planted_book_main_line_is_the_line_on_every_screen` |
| m1 | The market-lens note names DraftKings' main line (views.py). | existing views tests |
| m5 | A whole three-letter team code outranks a name prefix. | `buildSearch.ts` (score 4); not separately tested |
| m7 | Under tooltip: "A line other than the book's line is checked for the over only." | text only |
| m8 | A real player with no checked line: "No checked line for X tonight" (not "check the spelling"). | `noCheckedLine` in `ComboBuild.tsx`; not separately tested |

Not done of the minors: m2 (label on the line slider), m3 ("+ slip" on an under card adds an under leg), m4 (say when tipped games' legs are dropped), m6 (driver fails on console errors). Also, the noRawChance tests had to move their synthetic card from points to threes (2.5 points is below the points fit floor of 5.5).

## WIP, incomplete, not reviewed: team markets, four factors, Kalshi rung asks

Only the API data module exists: `app/api/src/parlayhitters_api/team_data.py` with `tests/test_team_data.py` (4 tests pass; ruff, format and mypy clean). It reads `game_lines` (newest snapshot rows) and `team_game_factors` from an open export connection, treats absent tables as "not available", builds the market sections (consensus chance, books and exchanges separately, unknown books and placeholder or flagged rows never shown, a note that spreads and totals have no checked chance, "pre-game price, 2 books" on the second half), the four-factors answer (season-so-far row for the game date, the two game rows when final, the two caveats), the consensus fill for `market_home`, and Kalshi contracts and per-rung asks read from the stored parlay file without any model field. NOT done: loading it in `ExportStore` and `Store`, the routes (`/api/betting/markets/{game_id}` gated by the switch, `/api/games/{id}/factors`, `/api/betting/rungs/...`), `market_home` filling in `export_store.py`, the fixture rows (a `fixtures/team_tables` JSON for the replay store and a builder for export_small), the hostile-route list entry, and all screens (game-page market section in the market lens, four-factors bars in both lenses, the Kalshi rung ladder). Not started.

## Minors m2 m3 m4 m6 and the stage script

All four tests live in `app/web/src/combo/buildSlip.test.ts` (end of file).

- **m2** `app/web/src/LineSteps.tsx:12-13,54`: new optional `label` prop; the range input carries `aria-label="<label> line"`. Passed from the leg page's modelled branch (`pages/LegLine.tsx:96`, `LEG_SHORT[data.stat]`) and Explore (`Explore.tsx:300`, `STAT_LABEL[stat]`). Pinned by `m2 LineSteps names its range input '<label> line'; the leg page and Explore pass a label`: the rendered input has the name; the two callers are checked by a source match (rendering the full leg page and Explore needs the whole API shape; the source match is the weaker half of this test).
- **m3** `combo/slipLeg.ts:6,9`: `plusSlipLeg(..., line?, side = "over")`; the book-line leg takes `side`, an alt-line leg stays over. `combo/PlusSlip.tsx` gets a `side` prop; `pages/PlayerCard.tsx:251` passes the card's side for the book line (the alt-line button at :244 passes none). Pinned by `m3 a book-line leg on an under card is an under; an alt-line leg stays over`.
- **m4** `combo/slipStore.ts:57-70`: `dropGames` returns how many legs it took off (player, win and given legs together). `combo/ComboBuild.tsx:99-108,117-121,187,197`: `BuildTab` accumulates the count and `DroppedNote` shows `role="status"` "N legs were removed: their game has tipped" ("1 leg was removed: ..." for one), also on the all-games-tipped screen. Pinned by `m4 dropGames returns the count; the note is a role=status line, singular for one`. The effect that calls it is not run by the server renderer; the count and the note are tested separately.
- **m6** `app/web/scripts/slip-build-drive.mjs`: any collected page exception or console.error now fails the run (exit 1). The keyboard step focuses the search (asserts focus), sends a real Tab key (asserts focus is a button inside the builder), then Enter (asserts the pressed-state count changes). The "no result" check was also stale after m8 (it looked for "Nobody matches"); it now matches "Nobody with a checked line matches". Verified by running `app/scripts/drive.sh app/web/scripts/slip-build-drive.mjs` on spare ports: before the regex fix it exited 1 on that stale check, after it ALL OK, exit 0, problems [].
- **Stage script** `app/scripts/stage_link.sh` (executable), copied from the scratch version. Two changes: the worktree is derived from the script's own location (`WT`), and `APP_EXPORT_DIR` already in the environment wins, default `$HOME/Downloads/nba-prediction/data/export/latest` (`EXPORT_DIR`). `bash -n` clean; shellcheck is not installed here. Not run (starts servers and a public tunnel).
