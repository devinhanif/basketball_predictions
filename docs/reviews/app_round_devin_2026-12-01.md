# App round from Devin's phone review, 2026-12-01 (agent/app-play-nights)

All changes are under `app/` plus this file. Numbers below come from `data/export/latest` (export_date 2026-12-01, made_at 2026-12-01T19:35Z), read directly with DuckDB `read_only=True`. A local API on the export was refused by the permission system, so nothing here was run through the API on the real export; UI behaviour was tested on the committed fixtures and in headless Chrome against the fixtures API.

## Item map

| # | What changed | Pinned by | Not verified |
|---|---|---|---|
| 2 more/less duplicated | `scriptView` (combo/script.ts) lists each line once, by its over. Its under moves exactly opposite, so it used to appear again in the other list. Lists are now "Overs more likely..." and "Overs less likely...", with a note that a line under "Less likely" is a line whose under gets more likely. Worth a look (Tonight) was already one row per player. | `combo/script.test.ts` "each line is listed once" | the Explore script tab in a browser on the real export |
| 3 Kalshi ladder | `altLines.ts`: `KALSHI_STEP` and `onKalshiGrid` (points every 5: 5+, 10+, 15+..., rebounds and assists every 2: 2+, 4+, 6+..., threes every 1). `pickerLines` offers grid rungs that have a checked chance (rung_cal inside the fit range) plus the book's own line, nothing else. The props-row hint and `hasAlt` use the same grid. Written "20+", never "over 19.5" in Simple (Analyst adds "over 19.5"). Grid confirmed from the export: `prop_lines`, book `kalshi`, markets `player_points_alternate` (4.5, 9.5, 14.5 ... 44.5), rebounds/assists (1.5, 3.5, ... 17.5), threes (0.5 ... 6.5). Steals: BLOCKED, no checked chance exists (stocks model is a shadow under a no-peek rule); not added. | `altLines.test.ts` (picker, grid per stat, hint) | steals/blocks/PRA ladders are not built (price only, market lens) |
| 4 covered lines only | `listable` / `byInterest` (PropLine.tsx) drop posted rows with no checked chance (Props, Tonight, game page); `keyPropOf` skips to his next stat that has one. Swipe and Explore sliders step only through `offeredLines` (slider.ts), via `LineSteps.tsx`; a prop with no checked chance anywhere shows the forecast bars and no stepper and no sentence. The leg page steps only `offeredLegLines` (leg.ts), its "Other lines" ladder lists only those rows, and a direct link to an uncovered line keeps its one sentence plus "Go to the nearest line with a checked chance". Player card: an unchecked prop shows range bands only, no sentence. `noRawChance.test.ts` extended. | `noRawChance.test.ts`, `fixRound.test.ts`, `altLines.test.ts` | |
| 5 one book line | see the table below | `api/tests/test_export_store.py::test_every_screen_reads_the_one_book_main_line` | real-export run of the pin |
| 6 dots | `combo/DotPlot.tsx`: optional `info` per dot makes the plot tappable. Season dots (`SeasonDots.tsx`): last 5 games solid, larger, filled; older games smaller, outlined and fading to 0.4 opacity by age (size and fill change, so not colour alone); legend below the plot; a tap shows "2024-11-12, against BOS: 21 pts in 30 minutes." Forecast dots: no recency; a tap shows "One of 20 equally likely nights in the forecast: 23 points." Hit area: a tap anywhere on the plot picks the nearest dot; arrow keys move between dots; 44 px previous/next buttons; the plot takes focus (`tabindex=0`, focus ring), state is kept across selections. No season hit count beside a model chance (the season tab has no chance at all). | `combo/dots.test.ts` "tapping a dot" | pointer hit-testing was not driven in a browser (SSR tests only) |

## Item 4: what disappears on today's export

Posted props today (8 games, props the export gives a chance field for), by the old rule (consensus line = the line most books carry, rows without a checked chance kept with a sentence) and the new one:

| | Old | New |
|---|---|---|
| props shown with a posted line | 407 | 368 |
| of them with a checked chance | 331 | 368 |
| rows with "No checked chance at this line yet" | 76 | 0 (not listed) |

37 of the 76 move to the book's line (the export's `book_main_line`, DraftKings else FanDuel) and now carry a checked chance; 39 have no `book_main_line` (no DraftKings or FanDuel two-sided line) and leave the lists. The 4a pairing means every prop that has a `book_main_line` also has a `rung_cal` or `line_cal` (368 of 368). Counts are from the export's own columns (`prop_grids.is_latest`, `prop_lines`), reproduced with a script that applies the app's consensus rule; they were not read off the running API.

## Item 3: the gap between Kalshi's ladder and ours (today's export, 8 games)

Source: `prop_lines`, book `kalshi`, `*_alternate` markets, over side, usable quotes. Kalshi prop ladders (asks, widths, fees) are also in `parlay_of_day.json` per the survey; I used `prop_lines` because it carries every rung.

| stat | Kalshi rungs per player | rungs with a checked chance | missing: above the book's line | missing: below or outside the fit | missing: player has no book line |
|---|---|---|---|---|---|
| points | 3.6 (382 rungs, 106 players) | 122 (32%) | 215 | 41 | 4 |
| rebounds | 4.1 (426, 103) | 202 (47%) | 189 | 11 | 24 |
| assists | 3.6 (330, 92) | 124 (38%) | 149 | 8 | 49 |
| threes | 4.9 (447, 91) | 178 (40%) | 212 | 2 | 55 |

The typical missing rung is above the book's line: the map checks chances up to the book's line only (T491, T494). Not separable from the export: Kalshi asks dropped for an unmatched player name (the survey counts 142 asks, 39 names); those rungs are absent from `prop_lines`.

Not built (needs a market-lens ladder with Kalshi's ask per rung and our chance beside it only where one exists): the API does not serve per-rung Kalshi asks to the web, so this needs a new API field read from `prop_lines`/`parlay_of_day.json`. The data exists; it was not built this round. With prices hidden the picker is covered rungs only, as built.

## Item 5: screen -> field -> book

The one book main line is the export's `book_main_line` (DraftKings preferred, else FanDuel; newest pre-tip two-sided line). Before this round the API's `line` was a different thing: the line most books carry (`main_line(quotes)`), which differs from `book_main_line` on 37 of 407 props today, so a row could show one line while the calibrated chance (line_cal) belonged to the other. Now `export_store.py` sets the prop's `line` to `book_main_line` when it exists (consensus only when the export has none) and the leg page's history ladder marks the same line as main.

| Screen | Line field | Book | Time shown |
|---|---|---|---|
| Tonight / Props / Game page rows | `key_props[].line` and `GameDetail.players[].props[].line` = `book_main_line` | DraftKings, else FanDuel | none (rows are lens-free) |
| Player card | `PropView.line` (same) | same; market lens now says "Lines on this card: DraftKings line, as of <time>" from `price_book` and `line_snapshot_utc` | yes, market lens |
| Slip, Explore (Scripts, Together, Target) | combo file `main_line`, re-pointed to the game page's line by `withBookLines` | same | none |
| Swipe card / Explore leg view | `CardView.line`, `book_main_line`, `price_book` | same; market lens prices say "at <book>" | none (the card carries no quote time) |
| Leg page | `breakdown.prices.posted_line` from the history ladder `main` flag, now `book_main_line` | same; "Prices by book at <line>" lists every book (market lens) | per-book quote time not shown |
| Health strip | per-book quote stamps | each book named | yes |

Left different on purpose: the leg page's "Prices by book" table (it lists all books by design). Not done: quote times on Props rows, Swipe and the leg page (the screens do not carry `line_snapshot_utc`; adding it is an API change to three views).


## Item 1: the slip builder rebuilt (second commit)

Devin's description: it does not crash; it does not make same-game or cross-game parlays easy, is full of dropdowns, has no search, offers props only.

**What stopped a two-leg or cross-game slip.** I drove the old Build view in headless Chrome (fixtures API, 375 px and 1280 px, both lenses): adding legs, changing the line, removing a leg, switching game and player, over/under, a script. Nothing threw (no console error, no uncaught exception) and legs from one game and from different games could both be added. So the block is not in the engine and not in the data: `evaluateCombo` already prices same-game legs with the stored copula (`method` is a bivariate or latent-normal joint, `p_joint` differs from the product) and different games as the product of the games (independent; the file stores no link between games). It was the UI: five dropdowns per leg (game, player, stat, side, line) plus the page's own game dropdown above it (two "Game" selects on one screen), an alt-line leg that could not share a stat or take under and silently switched scripts off, lines "above the book's line" offered but unaddable, the combined-chance card vanishing without a word when pricing threw, and over and under of the same line both addable on one player-stat (a slip that can never hit). I could not run the old view on the real export (local API refused), so what Devin hit on the real data beyond this is unconfirmed.

**What it is now** (`combo/ComboBuild.tsx`, `buildSearch.ts`, `slipStore.ts`, `PlusSlip.tsx`, `slipLeg.ts`): one search box (a player or a team: partial names, case, accents, a team's three-letter code or its name); results grouped by game, each player with his covered lines as chips (the book's line and the Kalshi-grid rungs, each with its checked chance on its own); tap a chip to add the leg, tap again to remove; the slip lists the legs with an over/under toggle (an alt-line leg is over only, said on the control) and Remove; the script is a button row, not a select; one leg per player-stat; the joint, the independent comparison, the DNP view and Play 20 nights are unchanged below. A different-games slip says in one sentence that the legs are treated as independent. "+ slip" buttons on every Props row, the game page rows and the player card's prop blocks put the leg on the same slip (it lives in memory until the page closes). Lens rules kept: no price word in the combo screens (source test), no raw model-only number (only checked lines are chips), betting chrome untouched.

**Taps to build a 3-leg slip.** Before: per leg open and pick player (2), stat (2), line (2 when not the default), side (2 when under), then Add leg (1), and 2 more for a second game: about 7 per leg, 21 for three (fewer when the defaults suit). After: type a few letters once, then one tap per leg, so 3 taps plus typing; from Props rows with "+ slip": 1 tap per leg.

**Tests.** `combo/buildSlip.test.ts` (10 cases: partial name, team code and name, no result, same-game joint differs from the product, cross-game joint equals the product, chip toggle and swap, over/under toggle, remove, cap of eight, "+ slip" leg rules and button); `app/web/scripts/slip-build-drive.mjs` (run with `app/scripts/drive.sh app/web/scripts/slip-build-drive.mjs`: drives search, chips, same-game and cross-game legs, under, remove, 44 px targets, no page scroll, at 375 and 1280, both lenses and themes; ALL OK). `noRawChance.test.ts` and the combo source-lock tests still pass.

### Team legs ("X to win"): NOT built, and what is missing

The engine already has a `team_margin` leg and a stored dependence between a player's stat and his own team's margin (combo file `shared.corr` rows `own_margin, <stat>, margin`, n 55,202 per stat, and `game.mu_m`, `game.sd_m`). So a joint of "team wins" with a prop is computable. What is not there is an honest marginal for the winner: the engine's margin marginal is the normal from `mu_m`/`sd_m` (the combo file's own expected margin), not the checked game-win chance (`win_probs.p_home`, the checked one the Teams screen shows). Mixing them would print a "win" chance that is not the checked one, and joining a checked win chance to the player legs through the normal's correlation would be inventing the link between two differently-derived numbers. Missing for the pipeline side: either the combo file's `mu_m` chosen so that P(margin > 0) equals the checked `win_probs.p_home` for that game (one field, `game.p_home_checked`, plus the statement that `sd_m` and the `own_margin` correlations were fit on that scale), or a stored player-stat conditional on win/loss. Spread and half markets are not in the export; not built.

## Items not done in this round

- **Team markets view** (market lens, game page: winner with Kalshi's ask and our checked win chance, spread and total ladders with Kalshi's ask and no chance): not built. It needs the Kalshi game contracts from `parlay_of_day.json` served by the API (an `export_store`/route change plus a view); I ran out of room before starting it, so nothing is half-built.
- **App record file and the "How right have these numbers been" section: stopped, on purpose, before writing anything.** Numbers checked against their sources: raw model this season (`agent/modeler-skill-map` 7ee227c2, `reports/skill_map_2026-11-30/summary.json`): stated 0.5999, hit 0.5433, CI [0.5345, 0.5519], 13,984 legs, 270 games, 2026-10-20 to 2026-11-29, consensus main line (not Pinnacle's: the doc says so and says it overlaps LINE_CAL_LIVE quantities for RAW only). T493 and T495 numbers match the ledger lines (T493: CAL log loss 0.6882 vs coin 0.6931 vs market 0.6865, n 37,528 legs / 1,260 games; T495: raw legs -0.043 to -0.049, CAL legs -0.008 to +0.008, n 3,260 to 4,238 tickets). Caveat the entry must carry: the T495 attack is WOUNDED (CAL legs at q >= 0.65 are overconfident by about 4.7 points; honest for random parlays, not for the panel's top picks). Game winners: no ledger row carries the 0.0064 Brier gap (it is quoted in CLAUDE.md and APP_CONTENT_SPEC F4 only), so it is left out. What I read: LINE_CAL_LIVE section 5/line 70 forbids "any interim look at any CAL outcome number" and section 9 says what a result changes; FORWARD_PREREG_2026_27 item 10 and 5.2 forbid using descriptive looks as decision inputs. Nothing in those frozen texts forbids showing a RAW descriptive entry or an empty CAL entry. The app's own display lock (Devin 2026-11-17: a season hit count is never beside a model chance) does not obviously cover a Record section, but the requested entry puts "stated 0.600, hit 0.543 this season" on one line, which is a season hit count beside a model's stated chance. That is a call for Devin, so I did not place it.

## Checks

Final tree (both commits): `app/scripts/check.sh --fast` exit 0 (api ruff, ruff format, mypy, pytest fast; web eslint, tsc, vitest 923 passed, build; flag parity). `app/scripts/visual.sh --no-pixels` exit 0: 360 captures, 0 gating findings (switch off). `app/scripts/visual.sh --no-pixels --betting` exit 0: 444 captures, 0 gating findings (switch on). Not run: pixel comparisons; the real-export API (refused); `PH_API` real-export cases in fixRound.test.ts.
