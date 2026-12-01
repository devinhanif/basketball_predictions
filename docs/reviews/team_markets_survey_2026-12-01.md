# Team markets, four factors and prop ladders: what we already store (survey, 2026-12-01)

Market agent, read-only survey. No code changed, no network request made, no credential touched.
Why: Devin wants the app to show spread, moneyline, 1st-half winner and 2nd-half winner, "4 factors and pace"
on game screens, and Kalshi-style prop ladders. This note says what is stored today and what each item would cost.

Sources read (all `read_only=True`, counts and schemas only; no outcome, settlement or price-vs-result field read):

- `data/markets/market_asof.duckdb` (the-odds-api.com live capture; 6.2 GB): `live_book_odds`, `live_capture_log`,
  `market_at_prediction`, `odds_snapshots`.
- `data/kalshi/kalshi.duckdb` (launchd snapshot): `kalshi_markets` (only `series_ticker`, `event_ticker`, `title`,
  `player_id`, `threshold`, `open_time`, `close_time`), `kalshi_prices` (only `ts` and counts).
- `data/export/latest/` (export of 2026-12-01 19:35Z): `export.duckdb`, `manifest.json`, `combo_2026-12-01.json`,
  `game_scripts_2026-12-01.json`, `parlay_of_day.json` (keys and counts).
- `~/Downloads/nba-scratch-1201/src_cal.duckdb` (copy of production `nba.duckdb`, 13:12 CST) for F.
- Configs `configs/odds.yaml`, `configs/odds_live.yaml`, `configs/odds_history.yaml`, `configs/kalshi.yaml`;
  code `nba/export/`, `nba/kalshi/`, `app/api/src/parlayhitters_api/`.

Season 2026 means `slate_date >= 2026-10-20` (odds), `close_time >= 2026-10-20` (Kalshi), `season = 2026` (production).
Production `games`: 311 season-2026 games through 2026-12-01, 303 of them dated on or before 2026-11-30.

Disclosure: one aggregate over the export's `box_scores` grouped by season returned a season-2025 game count
(1,321 games, the export's 365-day box history, which the manifest lists as `box_history_seasons` 2022-2026).
No value was read. Every other query filtered to season 2026 or excluded 2025.

## Headline

1. **Half markets are already captured, and the extra cost is already being paid.** The-odds-api live capture requests every
   enabled market group in one call (`configs/odds_live.yaml`), and `periods_h1`, `periods_h2`, the four quarters and their
   alternates are all switched on. `h2h_h1`, `spreads_h1` and `totals_h1` are stored for 285 games at 10 to 16 books. `h2h_h2`,
   `spreads_h2` and `totals_h2` are stored for 285 games too, but before tip only DraftKings and FanDuel post them.
2. **The app cannot show any sportsbook moneyline or spread today.** The export has no game-level market table, and the
   API's `win_probability.market_home` is always `None` ("no market price in this export", `export_store.py:305`).
3. **Kalshi game winner, spread and total contracts are already in the export.** `parlay_of_day.json` carries them with
   the ask, the bid/ask spread and the fee, for tonight's slate only. An app-only change could show them.
4. **Four factors and pace are not in the export, and the app cannot compute them from it.** `box_scores` has no FGA, FTA,
   OREB or DREB. Production has those columns in `player_game_stats`, and `possessions` is current through 11-30. But
   `team_game_advanced` and `team_context` are **empty** (0 rows in any season).
5. **Kalshi prop ladders match Devin's description.** Points go up by 5, rebounds and assists by 2, threes, steals and blocks
   by 1, PRA by 5. The step never changes at high values.

## A. Team markets stored today

### the-odds-api.com live capture (`live_book_odds`, source `the_odds_api_live`)

- **Ingestion:** `python -m nba.odds capture --kind <k>`. It runs from the `ops/nba_lineups.sh` 5-minute tick and is on
  because `.env` sets `NBA_CLOSE_CAPTURE=1`. One call per (game, kind) returns 89 markets across regions us, eu and us_ex.
- **Cadence:** 17 pre-tip points per game: morning (10:00 ET), hourly T-480 to T-240 (added 11-08), T-180, T-120, T-90,
  T-60, T-45, T-30, T-20, T-15, T-10, T-5 and close (T-0 to 5). Nothing is captured after tip.
- **Totals:** 46,225,647 rows, slates 2026-10-20 to 2026-12-01, 285 distinct games, 79 distinct market keys.
- **Coverage:** 277 of the 303 games through 11-30 have any capture, plus 8 on 12-01. 267 games have at least one pull
  between T-60 and tip.

| market key | rows (season 2026) | games | books (>= half the games) |
|---|---:|---:|---|
| `h2h` (moneyline) | 271,194 | 285 | 41 books, incl. pinnacle, draftkings, fanduel, betmgm, kalshi, polymarket, polymarket_us, novig, prophetx |
| `spreads` | 204,070 | 285 | 30 books, incl. pinnacle, draftkings, fanduel, kalshi, polymarket |
| `totals` | 212,642 | 285 | 32 books, incl. pinnacle, draftkings, fanduel, kalshi, polymarket |
| `team_totals` | 145,364 | 285 | 8 books seen |
| `alternate_spreads` / `alternate_totals` | 2,309,905 / 2,720,992 | 285 | 14 / 15 books seen |
| `h2h_h1` (1st-half winner, 2-way) | 94,096 | 285 | 14: polymarket, fanduel, pinnacle, bovada, betrivers, betmgm, mybookieag, prophetx, novig, fanatics, betonlineag, betus, draftkings, betanysports |
| `h2h_3_way_h1` (1st-half winner, tie a result) | 39,489 | 285 | fanduel, betrivers, **kalshi**, draftkings |
| `spreads_h1` | 74,640 | 285 | 11: polymarket, fanduel, pinnacle, bovada, betus, betrivers, betonlineag, mybookieag, betmgm, draftkings, betanysports |
| `totals_h1` | 74,170 | 285 | 11 (same set as spreads_h1) |
| `team_totals_h1` | 53,204 | 285 | 4 books seen |
| `alternate_spreads_h1` / `alternate_totals_h1` | 986,860 / 1,045,007 | 285 | 10 books seen, incl. kalshi and polymarket |
| `h2h_h2` (2nd-half winner) | 13,336 | 285 | **draftkings, fanduel only** |
| `h2h_3_way_h2` | 9,849 | 285 | draftkings only |
| `spreads_h2` / `totals_h2` | 11,894 / 11,894 | 285 | draftkings 285, fanduel 211 |
| `team_totals_h2` | 13,144 | 284 | draftkings only |
| `alternate_spreads_h2` / `alternate_totals_h2` | (not counted) | 285 | kalshi seen |
| quarters `h2h_q1..q4` | 60,156 / 32,790 / 25,646 / 25,644 | 285 | 10 / 5 / 4 / 4 books seen |
| `spreads_q1`, `totals_q1`, `spreads_q4`, `totals_q4` | 54,490, 54,458, 18,986, 18,986 | 285 | 9, 9, 3, 3 books |

Lead times are the same for every market above, because one call returns all of them. Games with each kind: close 240,
t5 232, t10 233, t15 233, t20 246, t30 245, t45 233, t60 245, t90 226, t120 216, t180 212, t240 103, t300 106, t360 109,
t420 100, t480 94, morning 220 (209 to 220 for the h2 keys), ondemand 63. The hourly kinds start on 11-08.
`live_capture_log`: 3,362 calls since 10-20, every one `ok`.

The 2nd-half market is mostly a halftime product. Before tip only DraftKings and FanDuel post it, and we capture nothing
in-game, so a 2nd-half winner screen would show those two books' pre-game price.

Other stores in the same file:

- `market_at_prediction` (capture_kind `forward`): 10,703 game-level rows for 311 games, 2026-10-20 to 12-01. It holds the
  market-implied `p_home_win` (10,339 non-null), `implied_margin` and `implied_total` (10,326 each), stamped at each
  forward prediction run. This is the "price at prediction time" record. It has no half markets.
- `odds_snapshots` (theoddsapi.com, the other vendor): 464 rows of `h2h`, `spreads`, `totals` from 2026-10-10 only. It is
  inactive.

### Kalshi (`data/kalshi/kalshi.duckdb`, launchd `local.nba.kalshi-snapshot`, public unauthenticated GETs)

The configured game series are `KXNBAGAME`, `KXNBASPREAD`, `KXNBATOTAL` and `KXNBATEAMTOTAL` (`configs/kalshi.yaml`).

| series | markets (close >= 10-20) | events | notes |
|---|---:|---:|---|
| KXNBAGAME (winner) | 680 | 340 (303 closed by 12-01 10:00Z) | 2 markets per game, "X wins" |
| KXNBASPREAD | 10,524 | 313 | "X wins by over N.5", rungs 1.5 to 54.5, about 26-38 per game |
| KXNBATOTAL | 9,609 | 313 | "Over N.5", 168.5 to 284.5, every 2 points within a game, about 29-46 rungs |
| KXNBATEAMTOTAL | 12,587 | 311 | 69.5 to 155.5, every 2 points |

- **Prices:** `kalshi_prices` holds 7,998,334 rows for 119,841 tickers since 10-20 (source `live`, top of book: yes_bid, yes_ask).
- **Cadence warning:** the job is meant to run every 15 minutes (96 snapshots a day). Distinct snapshot times per day were
  18 (11-25), 18, 13, 9, **3 (11-29)**, 22 (11-30), 65 (12-01 so far). Sleep is the likely cause, since launchd interval jobs
  do not run while the Mac sleeps. Unverified; listed under unknowns.
- **Half and quarter markets: not ingested.** The 2026-10-08 discovery (`docs/KALSHI_LIVE_2026-10-08.md`) lists
  `KXNBA1H*` and `KXNBA1Q*` series as existing but not configured. The odds vendor's capture confirms that Kalshi lists them
  for every game: book `kalshi` appears in `h2h_3_way_h1`, `alternate_spreads_h1`/`_h2`, `alternate_totals_h1`/`_h2` and the
  quarter alternates for 285 games. It does not appear in `h2h_h2`, so there is **no Kalshi 2nd-half winner**. Kalshi's
  1st-half winner is 3-way, so a tie is its own outcome.

### Polymarket

- There is no Polymarket store of its own. `nba/markets/fastarb/polymarket_us.py` is a public-GET client for the arb
  scanner and keeps no season table.
- Polymarket prices arrive through the odds vendor's us_ex region. `polymarket` covers `h2h`, `spreads`, `totals`,
  `h2h_h1`, `spreads_h1`, `totals_h1` and the h1 alternates; `polymarket_us` covers `h2h`. Each is present for all 285 games.
- Polymarket Unders below -1000 are placeholders (`nba/export/reader.py`, `POLYMARKET_UNDER_FLOOR`). Any team screen must
  apply the same filter.

## B. What the export and the app API carry today

`nba/export` (`data/export/latest/`, made 2026-12-01 19:35Z):

| artifact | team-market content |
|---|---|
| `export.duckdb` | **None.** Tables: `box_scores`, `games` (53), `injury_report`, `meta`, `model_stamps`, `p_play`, `players`, `prop_grids`, `prop_lines` (576,485 rows, player markets only; `LINE_MARKETS` in `nba/export/reader.py` is the 4 player stats), `settled_scores`, `teammate_sits`, `teams`, `win_probs` (1,115 rows; `rung0_injury_elo` v2 primary, `rung0_mov_elo` v1 comparison, 53 games). |
| `combo_<night>.json`, `game_scripts_<night>.json` | Model-only game numbers: `game.mu_m`, `sd_m` (margin), `mu_t`, `sd_t` (total) from `data/parlay/joint_model.json`, plus four script chances. No price. |
| `parlay_of_day.json` | **Kalshi game contracts**, tonight's slate only (8 games): `win` 32 records (16 tickers x yes/no), `spread` 526, `total` 464. Each record has `ticker`, `title`, `price` (the ask), `spread` (bid/ask width), `fees`, `price_ts`, `ev`, `verdict`. Every one is `no_positive_ev_found`. On game legs `model_weight` is 0.0, so `model_prob` is the market's own number shrunk fully to price. `raw_model_prob` is the raw model. |

App API (`app/api/src/parlayhitters_api/`):

- `GET /api/games/{game_id}` returns `win_probability`: `model_home` comes from the export, and `market_home`, `market_name`
  and `market_snapshot_utc` exist in the model but are always null. The web component (`app/web/src/components.tsx:235`)
  already renders a "Sportsbook odds" row whenever `market_home` is not null.
- `GET /api/parlay-of-the-day` returns the whole `parlay_of_day.json`, including the game contracts.
- `GET /api/contracts/top` and `GET /api/edges/...` skip game contracts on purpose (`edges.py:121`, "Player contracts only").
- No other route touches spreads, moneylines or halves.

**Screens that could show spread and moneyline with no pipeline change:**

- The game page (`/api/games/{id}`) and the slate cards can show the **Kalshi** winner ask (the moneyline equivalent),
  the Kalshi spread ladder ("wins by over N.5") and the total ladder for **tonight's games**. The app would filter
  `parlay_of_day.json` records where `legs[0].player_id == 0` and `stat in {win, spread, total}`. The data is there and the
  change is app-only (API plus web).
- Limits: Kalshi only (no Pinnacle or DraftKings line), the ask only, tonight's slate only, and no half markets. `price` is
  the ask, not a fair price. A fair or mid price needs `ask - spread/2`, and the screen must say which number it shows.
- A sportsbook moneyline, spread or total, or any half market, **needs an export addition** (section C).

## C. What adding the missing pieces costs

### the-odds-api.com: no new pulls, no new credits

- The keys Devin asked for are already in every live call: `h2h`, `spreads`, `totals`, `h2h_h1`, `h2h_3_way_h1`,
  `spreads_h1`, `totals_h1`, `h2h_h2`, `h2h_3_way_h2`, `spreads_h2`, `totals_h2` (plus `team_totals_*` and the alternates).
- **Budget as run** (`live_capture_log.credits`): 794,856 credits from 10-20 to 12-01. November used 592,050 credits for
  196 games, about 3,020 per game and **11.8% of the START 5M plan** (5,000,000 credits, $119/month, `configs/odds_live.yaml`
  `plan`). At the configured peak of 215 games a month, that is about 650k (13%), under the 50% `max_plan_fraction`.
- **The halves' share of that bill:** 16 of the 89 requested keys are h1/h2 (10 main and 6 alternate). As an upper bound
  that is 16 x 3 regions = 48 of 267 credits per call, about 106k credits a month at November volume (about 2% of the
  plan). That money is **already being spent**. Showing these markets in the app costs nothing more at the vendor.
- **The real cost is the export:** a new `game_lines` table in `nba/export` that reads `live_book_odds` for the game and
  period keys. It would use the same pre-tip pairing as `prop_lines`, the same Polymarket placeholder filter, and one row
  per (game, book, market, side, point, snapshot). Then `export_store.py` fills `market_home`, and a `/api/games/{id}/lines`
  route serves the rest.
- This is a **live-path change** (`nba/export`): it needs the replay oracle IDENTICAL and Devin's go. It should be additive
  only (a new table, no existing column touched), so the oracle should not move.
- **Size risk:** the export is 45 MB today. Main lines only (no alternates), Pinnacle plus DraftKings, FanDuel, Kalshi and
  Polymarket, and the latest pre-tip snapshot per kind come to about 8 games x 11 keys x 5 books x 17 kinds x ~2 sides,
  roughly 30k rows a night. That is small. Alternates would multiply it about 20 times, so leave them out.

### Kalshi half-game series: free to read, a small code change

- Kalshi's market-data reads are public and unauthenticated (`nba/kalshi/client.py`: `GET /series`, `GET /markets`,
  `GET /markets/trades`, candlesticks). No credential and no order endpoint is involved. The cost is zero credits plus more
  GETs per 15-minute snapshot.
- **Ticker names are not confirmed.** We know the `KXNBA1H*` / `KXNBA1Q*` prefixes exist (10-08 discovery) and, from the
  odds vendor, which contract types Kalshi lists. One public GET confirms the exact names (maintainer's run; one request,
  no key):
  `uv run python -m nba.kalshi discover | grep -E 'KXNBA(1H|2H|1Q|2Q|3Q|4Q)'`
- **To ingest:**
  1. Add the series to `configs/kalshi.yaml` `game_series`.
  2. Add entries to `GAME_SERIES` in `nba/kalshi/parse.py`. The 1st-half winner is 3-way (tie), which the 2-way
     `game_win` parser does not express.
  3. Add fixtures and tests in `tests/kalshi`.
- `configs/` is live-path territory (CLAUDE.md, branches). The snapshot job reads it, so the change needs Devin's go.
  It does not touch the prediction replay.
- **Storage flag:** `data/kalshi/raw` is **3.2 GB** against the 5 GB warning in `docs/KALSHI_READINESS_2026-10-09.md`. Full
  snapshot days run about 90-105 MB a day (11-20 to 11-24). At that rate the warning trips around **12-20 with no new
  series**. Adding half and quarter ladders (about 30 rungs per game per market, like the full-game spread and total)
  would bring it closer. The writer-side fix (keep only changed quotes) should come first.
- For display only, the odds vendor already relays Kalshi's 1H prices. Kalshi-native ingest is needed only for a true
  bid/ask and the fee-correct EV (`nba/parlay/ev.py` with the `configs/parlay.yaml` fee object).

## D. Model side: what we forecast, and whether it is checked

The app shows only checked chances; raw model-only chances are hidden (DECISIONS 2026-11-30 16:35 and 2026-12-01 13:19).

| market | our forecast | calibrated or raw | screen would be |
|---|---|---|---|
| Moneyline / game winner | `rung0_injury_elo` v2 `p_home` (export `win_probs`, primary) | **Checked**: T128 OOF 2022-24, n = 3,951 games, log loss vs MOV-Elo -0.0081 [-0.0121, -0.0038], ECE +0.0108 [-0.0059, +0.0209]; `docs/PROJECT_STATUS.md` "calibrated". The app shows it today. | **Price plus a checked chance.** But the market beats it (2025-26 replay, Brier 0.0064 worse than Kalshi) and WINNER_RECAL is closed. Show the two side by side, never as an edge. |
| Full-game spread (cover chance) | `margin_mu(p_home)` Normal with `margin_sd` 13.63 (`data/parlay/joint_model.json`, fit 2022-24), in `combo.games[].game.mu_m/sd_m` | **Raw.** No cover-probability calibration test exists. GAME_SCRIPTS_FORWARD is not frozen. | **Market price only** |
| Full-game total | `mu_t` = `total_a + total_c x` as-of total feature, `sd_t` 18.82 | **Raw.** PACE_TOTALS (T472) chose blend weight w = 0 in every block, so the line already carries the pace. | **Market price only** |
| Team totals | none | none | **Market price only** |
| 1st-half winner / spread / total | none | none | **Market price only** |
| 2nd-half winner / spread / total | none | none | **Market price only** (DraftKings and FanDuel pre-game only) |
| Quarters | none | none | **Market price only** |

In `parlay_of_day.json` the engine's `model_prob` for game legs is the market's number (`model_weight` 0.0 everywhere).
`raw_model_prob` is the raw margin or total model and must not be shown under the 12-01 rule.

## E. Kalshi prop ladders, season 2026 (`kalshi_markets`, `close_time >= 2026-10-20`)

Titles are "Name: N+ stat", so rung N means at least N (the same as over N-0.5). Ladders are grouped by (event, player_id).
Markets whose player name did not match share a NULL player_id, so a few ladder counts below are slightly inflated. The steps are not
affected.

| series (stat) | markets | listed rungs (union) | step within a ladder | starting rung (ladders) | rungs per ladder (mode) |
|---|---:|---|---|---|---|
| KXNBAPTS (points) | 16,690 | 5, 10, ..., 60 | **5, always** (11,546 of 11,546 gaps) | 10 (2,644), 5 (632), 15 (509), 20 (122), 25 (37), 30 (4) | 4 (range 2-10) |
| KXNBAREB (rebounds) | 18,166 | 2, 4, ..., 22 | **2, always** (12,989) | 2 (2,834), 4 (732), 6 (154), 8 (99), 10 (5) | 4 (3-9) |
| KXNBAAST (assists) | 13,840 | 2, 4, ..., 20 | **2, always** (9,741) | 2 (3,092), 4 (332), 6 (28) | 3 (3-9) |
| KXNBA3PT (threes) | 18,630 | 1, 2, ..., 10 | **1, always** (13,943) | 1 (3,319), 2 (99), 3 (17) | 5 (4-9) |
| KXNBASTL (steals) | 6,543 | 1, 2, 3, 4 | **1, always** (4,031) | 1 (2,367), 2 (19) | 3 (2-4) |
| KXNBABLK (blocks) | 3,040 | 1, ..., 5 | **1, always** (1,750) | 1 (1,234), 3 (18), 2 (5) | 2 (2-4) |
| KXNBAPRA (pts+reb+ast) | 10,361 | 10, 15, ..., 60 | **5, always** (6,847) | 15 (673), 10 (658), 20 (643), 25 (510), 30 (344), 35 (110) | 3 (2-6) |
| KXNBAPR / PA / RA | 0 | (configured, none listed in season 2026) | | | |

Devin's description is right: points every 5, rebounds and assists every 2, threes and steals every 1. **No ladder changes
step at high values.** What moves is the starting rung (stars start higher) and the length (role players get 2-3 rungs).

For the app:

- The export already prices the four modelled stats at these rungs (`parlay_of_day.json`, `rung_cal`).
- Steals, blocks and PRA are left out as `unsupported_series_or_stat` (manifest: STL 212, BLK 57, PRA 326 asks tonight).
  There is no checked chance for them, so they would be "market price only".

## F. Four factors and pace

| what | where | season 2026 state |
|---|---|---|
| `team_game_advanced` (off/def/net rating, pace, efg_pct, tov_pct, oreb_pct, ft_rate) | production `nba.duckdb` | **0 rows in any season.** The schema exists, and the writer `nba/ingest/team_advanced.py` (nba_api BoxScoreAdvancedV3 + FourFactorsV3) is not in the nightly path. |
| `team_context` (rest_days, b2b, travel_miles, injured_out) | production | **0 rows in any season** |
| `possessions` (play-by-play possessions, incl. oreb, fta, pts) | production | 59,808 rows, **303 games, 2026-10-20 to 11-30 (current)** |
| `player_game_stats` (fgm, fga, fg3m, fg3a, ftm, fta, oreb, dreb, tov) | production | 8,367 rows, 303 games, through 11-30 (current) |
| export `box_scores` | `export.duckdb` | pts, reb, ast, fg3m, stl, blk, tov only: **no FGA, FTA, OREB or DREB**, so the four factors and a possessions estimate cannot be computed from it |

Team four factors come straight from the summed box: eFG% = (FGM + 0.5 x 3PM) / FGA, TOV% = TOV / (FGA + 0.44 FTA + TOV),
ORB% = OREB / (OREB + opponent DREB), FT rate = FTA / FGA (or FTM / FGA). Pace = possessions per 48 from `possessions`
(OT-adjusted), or the box estimate.

**Smallest change: an export addition, not app-only.** Computing in the app API from the export's `box_scores` is not
possible, because the needed columns are absent.

- **Option 1 (smallest):** add `fgm`, `fga`, `fg3a`, `ftm`, `fta`, `oreb`, `dreb` to export `box_scores` (7 integer columns;
  `nba/export` reads `player_game_stats`, which has them). The app API then sums per team and game and computes the four
  factors and an estimated pace. This is a live-path change: replay oracle and Devin's go. It is additive, so the oracle
  should be IDENTICAL.
- **Option 2:** a `team_game_factors` export table (one row per team-game) built in `nba/export` from `player_game_stats`
  plus `possessions` counts, so pace is the real possession count. It is the same gate and slightly more code, but the
  app does no arithmetic and the definitions live in one place.
- Do not revive `team_game_advanced` for this. It is an nba_api pull per game (network, rate limits) that duplicates what
  the box and the possession table already give. ADVANCED_RATES closed null on 2026-10-11, so it has no model use either.

Four factors and pace are descriptive (what happened), not forecasts, so the 12-01 hide rule does not apply. Anything
labelled "expected pace tonight" would be a raw model number and would be hidden.

## Alias review (from the snapshot log, not reworked here)

- Unmatched Kalshi player names: 39 (latest `data/kalshi/snapshot.err` line, 2026-12-01 19:45Z; full list in
  `data/kalshi/unmatched_names.json`).
- Export `left_out.unmatched_player`: 142 asks tonight.
- No candidates were written and none are proposed in this note.

## No-edge note

The export's 3,918 evaluated Kalshi contracts tonight are all `no_positive_ev_found`, including all 1,022 game contracts.
Showing spreads, moneylines and halves is a **display and learning feature**, not an edge. The market beats our winner model,
and we have no checked spread, total or half model. These screens should read "market price" with the checked win chance
beside it, never as a pick.

## Summary

| item | have it today? | smallest step to show it | cost | live-path change or app-only |
|---|---|---|---|---|
| Moneyline, Kalshi (tonight) | Yes: in `parlay_of_day.json` (KXNBAGAME ask and bid/ask width) | API: filter game contracts from `parlay_of_day.json`; web: fill the existing "market" row | none | **app-only** |
| Spread / total ladders, Kalshi (tonight) | Yes: `parlay_of_day.json` (526 spread, 464 total records) | Same filter, ladder view | none | **app-only** |
| Moneyline / spread / total, sportsbooks (Pinnacle, DK, FD, Polymarket) | Stored in `market_asof.live_book_odds` (285 games, 17 pre-tip kinds); **not exported** | New `game_lines` export table; fill `market_home`; new route | 0 vendor credits (already pulled) | **live path** (`nba/export`; oracle + Devin's go) |
| 1st-half winner / spread / total | Stored (`h2h_h1`, `h2h_3_way_h1`, `spreads_h1`, `totals_h1`; 285 games, 11-16 books incl. Kalshi 3-way and Polymarket); not exported | Same `game_lines` table with the h1 keys | 0 credits (already about 2% of plan, together with h2) | **live path** |
| 2nd-half winner / spread / total | Stored pre-game only, DraftKings and FanDuel (`h2h_h2`, `spreads_h2`, `totals_h2`); no Kalshi 2H winner; nothing in-game | Same `game_lines` table; label "pre-game, 2 books" | 0 credits | **live path** |
| Kalshi-native half/quarter markets (true bid/ask, fee EV) | Not ingested (`KXNBA1H*`/`KXNBA1Q*` exist) | Run `discover`, then add series to `configs/kalshi.yaml` and `parse.py` (3-way 1H winner) | 0 credits; more raw storage (5 GB warning about 12-20 already) | **live path** (configs; snapshot job) |
| Checked win chance | Yes (`rung0_injury_elo` v2, T128) | Already shown | none | n/a |
| Spread-cover / total / half chances | Raw only (margin/total) or none (halves) | Hidden under the 12-01 rule; needs a frozen calibration rule first | a pre-registration | n/a (model work, not a screen) |
| Kalshi prop ladders | Yes: grids as in E; 4 stats checked via `rung_cal`; STL/BLK/PRA price only | App ladder view from `parlay_of_day.json` / `prop_lines` | none | **app-only** |
| Four factors + pace | Production has the inputs (`player_game_stats`, `possessions`, current to 11-30); `team_game_advanced` empty; export lacks FGA/FTA/OREB/DREB | Add 7 shooting/rebound columns to export `box_scores` (or a `team_game_factors` table) | small | **live path** (`nba/export`; oracle + Devin's go) |
