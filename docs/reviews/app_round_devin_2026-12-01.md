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

## Item 1, 2 (rebuild), and the rest: see the sections below as they land.
