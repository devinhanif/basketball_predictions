# Kalshi gap backfill: build (2026-12-02)

Work label: *follows advice* (survey `docs/reviews/capture_gaps_backfill_survey_2026-12-02.md` on branch
`agent/market-capture-backfill-survey`, decision 2 "build the heal job, additive modules first"; DECISIONS
2026-12-02 backfill isolation rule). Additive only: no launchd job, no change to the snapshot job, the candles
job or any live table; no vendor call was made; nothing paid; no credential exists anywhere in it.

## What was built

| Piece | Path |
|---|---|
| detect / plan / fetch / load / reparse, display helper, CLI | `nba/kalshi/backfill.py` |
| CLI entry `python -m nba.kalshi backfill <gaps\|plan\|fetch\|load\|reparse>` (lazy import, first argument only; the snapshot path is unchanged) | `nba/kalshi/__main__.py` |
| tests (20, recorded fixtures only) | `tests/kalshi/test_backfill.py` |
| hand-built candle fixtures in the documented shape (not confirmed by a live call) | `tests/kalshi/fixtures/backfill_batch_candles.json`, `backfill_single_candles.json` |

- `find_gaps(live_db, tips)`: reads `kalshi_prices` (`source='live'` only) and `kalshi_markets` READ-ONLY. A gap is
  two consecutive live snapshot times more than 2 x 15 min apart. Per gap, every market open in it whose game's
  pre-tip window `[tip - 6 h, tip]` overlaps it; window = `(max(gap start, tip - 6 h), min(gap end, tip)]`. Tips come
  from `game_tips` + `lineup_snapshots.team_abbr` (`load_tips`, read-only) as Kalshi event codes (`26NOV29DENTOR`);
  events with no tip are listed in `events_without_tip`, never guessed. Counts and times only.
- `plan(report)`: 1-minute candles. Live-tier markets with the same window are packed into the batch route
  `GET /markets/candlesticks` (at most 100 tickers and 10,000 periods, periods counted conservatively as
  `ceil(minutes) + 1` per ticker; a 6-hour window packs 27 tickers). `--single` uses
  `GET /series/{s}/markets/{t}/candlesticks`; markets settled before `--historical-cutoff` use
  `GET /historical/markets/{t}/candlesticks`. Newest window first; hard cap `--max-requests` (default 1,000);
  `total_needed` is the uncapped count; wall time at `--rate` (default 1 request/s).
- `fetch(plan)`: through `KalshiClient._get` (the existing public GET path; its own retries switched off), exponential
  backoff 2, 4, 8, 16 s (cap 60) on 429, 5xx and transport errors; a request still 429 after 5 attempts stops the run
  (`rate_limited`), a 401/403 stops it (`unauthorized`: means "switch to `--single`", never "add a key"). Raw is written
  once, gzipped, to `data/raw/kalshi_backfill_<UTC date of start_ts>/<request_id>.json.gz`, `request_id` = first 20
  hex of sha256 of the canonical (path, params). An existing raw file is re-read with zero calls; a JSONL state file
  (`data/raw/kalshi_backfill_state.jsonl`) records every request's outcome, status and attempts.
- `load(raw_root, db)` / `reparse`: raw into `data/kalshi/kalshi_backfill.duckdb`, table `kalshi_backfill_prices`;
  reparse drops and rebuilds from raw only (tested equal to load).
- `prices_with_backfill(live_db, backfill_db, tickers)`: both stores ATTACHed READ_ONLY; live and backfill rows side by
  side, each with `capture_mode`, `known_at` and `vendor_ts`; never one unlabeled series. Not wired to the app or the
  export.

## Table schema (`data/kalshi/kalshi_backfill.duckdb`)

```sql
CREATE TABLE kalshi_backfill_prices (
    ticker VARCHAR NOT NULL,
    vendor_ts TIMESTAMP NOT NULL,      -- candle end_period_ts, vendor clock, naive UTC
    fetched_at TIMESTAMP NOT NULL,     -- our clock after the response arrived, naive UTC
    capture_mode VARCHAR NOT NULL DEFAULT 'backfill' CHECK (capture_mode = 'backfill'),
    period_s INTEGER NOT NULL,         -- 60 for 1-minute candles
    yes_bid_open, yes_bid_high, yes_bid_low, yes_bid_close DOUBLE,
    yes_ask_open, yes_ask_high, yes_ask_low, yes_ask_close DOUBLE,
    price_close DOUBLE,                -- last trade close in the period; NULL when no trade
    volume DOUBLE, open_interest DOUBLE,
    tier VARCHAR NOT NULL,             -- 'live' | 'historical' vendor route
    raw_path VARCHAR NOT NULL, request_id VARCHAR NOT NULL,
    PRIMARY KEY (ticker, vendor_ts, period_s),
    CHECK (fetched_at > vendor_ts)
)
```

## How known-at stays honest

- Two clocks on every row: `vendor_ts` (when the vendor says the minute closed) and `fetched_at` (when we learned it,
  always after the fact). `fetched_at` is stored inside each raw file, so reparse reproduces it; it is never set to the
  vendor time. A candle whose `end_period_ts >= fetched_at` is refused at parse and the CHECK refuses it in SQL.
- `capture_mode = 'backfill'` is a CHECKed constant: the table cannot hold a row claiming to be live.
- The store is separate. `open_backfill_store` is the only writable connection in the module and refuses any path that
  resolves (symlinks followed) to `kalshi.duckdb`, `market_asof.duckdb`, `nba.duckdb` or `lineups.duckdb`, or whose name
  lacks `backfill`. Tests: writers refuse those names (direct, via `load`/`reparse`/CLI, via a symlink); a spy proves the
  dry run opens the live stores `read_only=True` and writes nothing; an AST scan fails if any write SQL names
  `kalshi_prices`, `kalshi_markets`, `live_book_odds`, `live_capture_log`, `forward_scores` or `odds_history`, if any
  `duckdb.connect` outside the guard is writable, or if an ATTACH is not READ_ONLY.
- Consequence for frozen rules: nothing they read changes; backfilled rows can only enter a rule pre-registered after
  2026-12-02 that names this table.

## Dry run against the real store (read-only, no vendor call)

Command per episode (from the worktree, live stores by absolute path):
`uv run python -m nba.kalshi backfill fetch --dry-run --live-db /Users/devin/Downloads/nba-prediction/data/kalshi/kalshi.duckdb --lineups-db /Users/devin/Downloads/nba-prediction/data/lineups/lineups.duckdb --since <UTC> --until <UTC> --max-requests 100000`

| Episode (UTC) | Gaps > 30 min | Gap hours | Missed ticks | Gaps with no pre-tip market | Market-windows | Games | Batch requests | Est. at 1/s |
|---|---|---|---|---|---|---|---|---|
| E1 opening week 10-20..10-26 | 17 | 47.5 | 170 | 8 | 17,633 | 32 | 266 | 4.4 min |
| E1b 10-27..11-23 (scattered) | 13 | 8.8 | 22 | 5 | 16,173 | 42 | 168 | 2.8 min |
| E2 battery 11-24..11-30 | 52 | 135.4 | 490 | 30 | 52,672 | 36 | 707 | 11.8 min |
| E3 12-01..12-02 | 3 | 4.6 | 15 | 1 | 4,274 | 8 | 44 | 0.7 min |
| **All 10-20..12-02** | **85** | **196.2** | **697** | 43 | **93,423** | 125 | **1,212** | **20.2 min** |

Single-ticker fallback (if the batch route needs a key): 93,423 requests, about 26 h at 1/s. Largest single gap:
11-29 16:03Z to 11-30 17:57Z, 1,553 min, 3,980 pre-tip market-windows. 0 games without team ids since 10-20.

These counts differ from the survey (73 gaps, 182.1 h, 622 ticks): the survey counted distinct snapshot minutes up to
12-02 18:45Z; this counts distinct snapshot timestamps from 10-20 00:00Z to the newest row, and episode edges were cut
at midnight UTC. Not reconciled further; the plan is recomputed from the store at run time anyway.

## First live call checklist (for the main session or Devin; nothing here has been called)

Run one call at a time, from the main checkout, saving output to `data/raw/kalshi_backfill_probe_2026-12-02/`.

1. Tier boundary: `curl -s -D - 'https://api.elections.kalshi.com/trade-api/v2/historical/cutoff'`.
   Look at: `market_settled_ts`. If it is after 2026-10-20, pass `--historical-cutoff <that value>` to the plan
   (those markets go to the single historical route).
2. The smallest batch request, one thin prop market, 15 minutes before tip in the 11-29 gap (DEN at TOR, tip 23:00Z;
   this market had 2 live snapshots all season and volume 0):
   `curl -s -D - 'https://api.elections.kalshi.com/trade-api/v2/markets/candlesticks?market_tickers=KXNBA3PT-26NOV29DENTOR-TORSBARNES4-2&start_ts=1795989600&end_ts=1795990500&period_interval=1'`
   Look at, before running any plan:
   - HTTP status: 200 means the batch route is public; 401 means use `--single` (never add a key); 400 read `details`.
   - Response headers: any rate-limit header (the unauthenticated limit is not documented).
   - Shape: `markets[0].market_ticker` and `markets[0].candlesticks[*]` with `end_period_ts`, `yes_bid` / `yes_ask`
     `*_dollars`, `price` (nullable), `volume_fp`, `open_interest_fp`, as in `tests/kalshi/fixtures/backfill_batch_candles.json`.
     A difference means update the fixture and `parse_raw` first.
   - Coverage: how many candles for 15 minutes (15 or 16 = one per minute even without trades; fewer = thin markets
     skip minutes, and the backfill is sparse for props: say so on screen).
   - `end_period_ts` on minute boundaries, inside `(start_ts, end_ts]`.
3. The same window on the single route, to compare:
   `curl -s -D - 'https://api.elections.kalshi.com/trade-api/v2/series/KXNBA3PT/markets/KXNBA3PT-26NOV29DENTOR-TORSBARNES4-2/candlesticks?start_ts=1795989600&end_ts=1795990500&period_interval=1'`
4. Then the smallest real run, capped: E3 (44 requests, under a minute):
   `uv run python -m nba.kalshi backfill fetch --since 2026-11-30T23:59 --until 2026-12-02T23:59 --max-requests 50 --rate 1`
   then `uv run python -m nba.kalshi backfill load`. Check the state file for 429s, the row count, and that
   `SELECT count(*) FROM kalshi_backfill_prices WHERE fetched_at <= vendor_ts` is 0 (the CHECK makes it so).
   Only then E2 (707) and the rest, each under its own `--max-requests`.

## Not built

- The launchd heal job (`local.nba.capture-heal`) and its `ops/` launcher, heartbeat and watchdog alert.
- The sportsbook backfill (`nba/odds/backfill.py`, the-odds-api.com credits: Devin's money decision).
- Any display: the app, the export and the prop-history job are not wired to `prices_with_backfill`.
- Trades backfill for the 15-second game-winner candles (11-24..11-29).
- Disk growth: about 93k market-windows x up to 361 one-minute candles is up to about 8.1M rows; raw is gzipped, size
  not measured until a real run.

## Later steps that touch the live path (replay oracle unchanged + Devin's go)

- Installing the heal job (ops/, launchd), the watchdog changes, any config change under `configs/`.
- Wiring `prices_with_backfill` into the app or the export (app review; label "filled in later from Kalshi's archive").
- This branch itself touches `nba/kalshi/__main__.py` (the live snapshot entry point) with a lazy, first-argument-only
  dispatch; the snapshot code path is unchanged and `tests/kalshi` passes, but it is a live-path file, so the merge
  wants the replay oracle unchanged per the branch rule.
