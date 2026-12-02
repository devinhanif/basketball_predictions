# Market capture gaps, backfill and self-healing capture: survey (2026-12-02)

Read-only survey and design. No code changed, nothing bought, no paid call, no credential read or printed, no
order (the project never places one). Stores opened `read_only=True` from the main checkout; counts and times
only (no forecast, no outcome, nothing from season 2025). Work label: *follows advice* (Devin asked for it
2026-12-02; it extends the 2026-11-17 keep-awake rule and the 2026-10-14 mini-PC decision).

## Phone summary

1. Biggest hole: Mac on battery 11-25 to 11-30 (battery sleep = 1 min; charge fell to 1% on 11-29). Kalshi lost 463 of 15-min ticks, the books lost T-60 for 26 games.
2. Second: the-odds-api.com key was DEACTIVATED 11-14 to 11-16 ("cancelation or a failed payment", HTTP 401): 21 games without T-60, 17 without a close.
3. Third: opening week 10-20 to 10-25 (battery, OOM kills, store-lock fights): 123 Kalshi ticks, 11 games without T-60.
4. Kalshi can give it back free: public 1-minute candles carry bid/ask open/high/low/close; about 2.6k-5k batch requests, 0 dollars.
5. Sportsbooks: the-odds-api.com historical keeps 5-minute snapshots (props since 2023-05-03) at 10x credits; T-60 + close for the 58-63 missed games is about 25k credits (core markets) to 323k (all 89), inside the 4.96M left on the paid plan: no new dollars, still Devin's call.
6. Backfill never makes a row "captured live before tip": LINE_CAL_LIVE and every frozen rule must never see it. Display, closing-line and new pre-registered rules only.
7. 70% of scored prop rows without a T-60 line is mostly Pinnacle not listing the player, not our outages: backfill cannot fix that.
8. Recommend: switch on battery-sleep prevention now (free), then a 0-dollar Kalshi backfill job, then a capped book backfill; the mini PC (about $250 once) is the real cure.

## 1. Gap map (2026-10-20 to 2026-12-02 18:45 UTC)

Games: 311 tipped games in `data/lineups/lineups.duckdb` `game_tips` (10-20 19:00Z to 12-02 04:00Z). Gap = consecutive
captures further apart than twice the cadence. "Pre-tip game-hours" = overlap of the gap with each game's window before
tip (window stated per stream); a game counted once per gap it touches ("game-windows"). Times UTC unless marked CT.

### 1a. Kalshi 15-minute snapshot (`kalshi_prices`, source `live`, launchd `local.nba.kalshi-snapshot`, StartInterval 900)

3,415 distinct snapshot minutes since 10-20; 73 gaps over 30 min, 182.1 h in total; 622 missed 15-min ticks (about
2,395 market rows per tick on 11-16..11-23, so about 1.49M missing rows). Pre-tip window T-6h.

| Episode | Gaps | Hours | Missed ticks | Game-windows | Pre-tip game-h | Cause (evidence) |
|---|---|---|---|---|---|---|
| E1 10-20..10-26 | 13 | 35.6 | 123 | 54 | 117.4 | ALERTS: "on battery" (10-21 08:01), `launchctl last exit status 1 for local.nba.kalshi-snapshot` (10-21), morning jobs killed rc=137 and timing out, `nba.duckdb` lock waits. Largest: 10-23 14:21Z to 10-24 00:09Z (three back-to-back gaps, 9.8 h, 12 games) |
| E1b 10-26..11-24 | 6 | 7.0 | 21 | 21 | 10.4 | scattered single misses (11-13 12:55-15:18Z, no games in window) |
| E2 11-24..11-30 | 51 | 134.5 | 463 | 136 | 208.2 | `pmset -g log`: every sleep entry 11-25..11-29 says "Using Batt" (269, 337, 319, 181, 100 per day); charge 49% (11-25) down to 4% (11-29 00:10) and 1% (11-29 10:04). Battery sleep setting is 1 minute. Snapshots ran only in dark wakes (3-22 per day). Largest: 11-29 16:03Z to 11-30 17:57Z, 25.9 h, 10 games, 56.3 pre-tip game-h |
| E3 12-01..12-02 | 3 | 5.0 | 15 | 18 | 13.4 | ALERTS 12-01 10:24 CT "on battery"; gap 12-01 15:21-18:43Z |

Daily tick counts (93-94 is a full day): 11-25 18, 11-26 18, 11-27 13, 11-28 9, 11-29 3, 11-30 22, 12-01 79.

### 1b. Kalshi 15-second candles and trades (game winners; `local.nba.kalshi-candles`, `data/kalshi/candles15/<date>/`)

Polls every 15 s from first tip - 30 min to the last game's close. Days 11-10..11-23, 11-30, 12-01: 0 gaps over 2 min.
Gaps on the battery days: 11-24 21 gaps, 11-25 43, 11-27 43, 11-28 16 (only 55 polls), 11-29 no folder at all (10 games
lost). 12-01: 6 HTTP 429 on `/markets/trades` out of 10,171 requests (`data/ops/heartbeat/kalshi_candles15.json`),
the job cooled down and finished `status: done`; no visible gap. The prop price history job is not installed
(see section 2), so prop candles have no stream of their own.

### 1c. Sportsbook odds (`data/markets/market_asof.duckdb`: `live_capture_log`, `live_book_odds`; the-odds-api.com)

Per-game schedule (configs/odds_live.yaml): morning, T-480..T-240 hourly (since 11-08), T-180, T-120, T-90, T-60, T-45,
T-30, T-20, T-15, T-10, T-5, close. 20 of 311 games have no capture-log row at all. Pinnacle has the same counts as the
whole call (one call returns every book): Pinnacle T-60 253/311, Pinnacle close 248/311; T-60 player props (any book)
253/311. 296 games have rows from each of the top 20 books.

| Episode | Games missing T-60 | Missing close | Cause (evidence) |
|---|---|---|---|
| 10-20..10-26 | 11 (of 52) | 13 | `market_asof.duckdb` write-lock conflicts ("Could not set lock", lineups_20261021.log, 8 lines), `odds capture all rc=4`; 137 `unmatched` rows "no unique vendor event" (fixed 10-26, docs/reviews/odds_teamid_fallback_2026-10-26.md) |
| 11-02, 11-04, 11-09 | 0 | 7 | not traced (close window is 5 min; one missed tick loses it) |
| 11-14..11-16 | 21 (of 22) | 17 | the-odds-api.com 401 `DEACTIVATED_KEY`: "API key is deactivated. This could be due to cancelation or a failed payment" (199 lines 11-14/15, 62 on 11-16 until about 19:50 CT). The billing counter reset between 11-13 and 11-16 (server_used 313,767 then 5,688), consistent with a re-subscription |
| 11-24..11-30 | 26 (of 45) | 26 | Mac on battery (as E2) |
| all | 58 of 311 (18.6%) | 63 of 311 (20.3%) | |

Missed scheduled points: 1,896 game-kind slots of 5,287 if every game had all 17 kinds (an over-count before 11-08, when
the hourly kinds did not exist yet).

**The 18,823 of 27,056 scored prop rows without a T-60 line.** Only 58 of 311 games lack a T-60 capture. The frozen
rule's own capture audit (docs/prereg/LINE_CAL_LIVE.md section 5) found 4,241 of 6,028 rows dropped because "Pinnacle lists
fewer players" (70.4%, the same ratio as 18,823 / 27,056 = 69.6%). Most of the missing rows are players Pinnacle never
priced; the vendor's history holds the same book coverage, so backfill cannot recover them. I did not recompute the
27,056 split by cause (needs forward_scores in nba.duckdb; out of scope).

### 1d. Official injury reports (`data/availability_official/Injury-Report_<ET date>_<time>.pdf`)

962 report PDFs since 10-20, 15-minute stamps. Gaps over 30 min that touch a T-4h window: 65; almost all are the overnight
quiet period ending 12:00-14:00Z (the league does not publish overnight; a game-window touch of 0.2 h is the early
matinee edge). Real losses: 11-03 01:45Z to 11-04 12:00Z (34.2 h, 4 games), 11-26 02:45Z to 11-27 14:00Z (35.2 h, 2 games)
and 11-29 14:00Z to 11-30 18:15Z (28.2 h, 10 games, 40.0 pre-tip game-h, battery). The PDFs are public and kept by the
league per date, so these can be refetched at no cost (not verified that 11-29's PDFs are still posted).

### 1e. Lineups (`snapshot_log`, `local.nba.lineups`, every 300 s, polls only when a game is in its window)

1,665 fetches; gaps over 10 min that touch T-90..tip: 90, but most are the designed overnight idle ending about 22:00Z,
which clips early matinee windows (0.5-3.4 game-h each). Real loss: 11-29 20:08Z to 11-30 23:11Z, 14 games, 14.4 game-h
(battery). Lineup pages are point-in-time: there is no vendor history to backfill from.

## 2. What exists in the repo

| Piece | Path | Network | Time stamps per row |
|---|---|---|---|
| Kalshi client (GET only, public, live + `/historical` tiers, cutoff, trades, candlesticks) | `nba/kalshi/client.py` | `api.elections.kalshi.com/trade-api/v2` | n/a |
| 15-min snapshot + historical backfill of settled markets (`run_backfill_historical` pages `/historical/markets`, optional candlesticks) | `nba/kalshi/snapshot.py`, `nba/kalshi/ingest.py`, `nba/kalshi/cutoff.py`; launchd `local.nba.kalshi-snapshot` (StartInterval 900, RunAtLoad) | yes | `kalshi_prices.ts` = OUR snapshot time (one per run); no vendor quote time stored; `source` = `live`/`historical`; raw pages kept under `data/kalshi/raw/` |
| 15-s game-winner poller + official 1-min candles (`period_interval=1`) | `nba/kalshi/poll15.py`, `nba/kalshi/candles15.py`, `ops/nba_kalshi_candles.sh`, launchd `local.nba.kalshi-candles` (StartInterval 600) | yes, unauthenticated, 0.5 s spacing, 60/min budget, cooldown on 429 | quotes: `request_at`, `fetched_at` (ours), `market_updated` (vendor); trades: `created_time` (vendor), `fetched_at`; 1-min candles: `end_ts` (vendor) |
| Prop price history (display only) | `nba/kalshi/prop_history.py`, `nba/kalshi/prop_history_job.py`, `ops/nba_kalshi_prop_history.sh`, plist `ops/launchd/local.nba.kalshi-prop-history.plist` | **none**: it rebuilds from stores already on disk | as its inputs. Merged c4b1ef94 (2026-11-18), **not installed** (Devin's terminal step in NEXT_SESSION.md; adversary re-check of the fix round not done). It cannot fill a gap: it has no fetcher |
| the-odds-api.com live per-game capture (T-480..close, morning) | `nba/odds/live_close.py`, `nba/odds/capture.py`; driven by `ops/nba_lineups.sh` ticks and `nba/pulls/` (on-demand Pinnacle, launchd `local.nba.pulls` every 120 s) | `api.the-odds-api.com/v4`, key `THE_ODDS_API_KEY` | `requested_at`, `received_at` (ours), `last_update` (vendor, per book), `tipoff`; raw files `data/odds/raw/the_odds_api_live/` |
| the-odds-api.com resumable historical puller (T-60, T-5; props, games, periods, movement, alt) | `nba/odds/history_pull.py`, `nba/odds/the_odds_api.py`, `ops/odds_history_pull.sh`; config `configs/odds_history.yaml` (0.35 s between calls; season 2025 refused for movement/alt) | historical endpoints | `odds_history`: `requested_at` (ours), `snapshot_ts` (vendor snapshot), `last_update` (vendor, per book). Separate store `data/odds/odds_history.duckdb` |
| theoddsapi.com client (the OTHER vendor) | `nba/odds/theoddsapi.py`, base `https://api.theoddsapi.com`, key `ODDS_API_KEY` | `/me/`, `/odds/`, `/props/` | not used by the live capture. The live capture and the history puller both call **the-odds-api.com** (`https://api.the-odds-api.com/v4`), confirmed in code |
| Credit guards | `configs/odds_live.yaml` (`daily_max_credits` 102,000, `min_server_remaining` 100,000, plan START 5M, 5,000,000 credits, $119/month), `configs/pulls.yaml` (on-demand 20,000/day), ledgers `data/odds/budget/` | | |
| `configs/cost.yaml` | Colab units only; it says nothing about odds credits | | |

Credit state (ledger `data/odds/budget/the_odds_api_live_2026-12-02.json`, 18:29Z): server_remaining 4,956,935,
server_used 43,065 this period. Live spend 10-20..12-01: about 3.5k-49k per day, median about 20k.

## 3. What the vendors can give back (current public docs, read 2026-12-02)

### Kalshi (docs.kalshi.com)

- **Candlesticks**, `GET /series/{series_ticker}/markets/{ticker}/candlesticks`
  (https://docs.kalshi.com/api-reference/market/get-market-candlesticks): "Valid values are 1 (1 minute), 60 (1 hour), or
  1440 (1 day)"; "One request can span at most 5,000 periods"; each candle has `end_period_ts`, `yes_bid` and `yes_ask`
  open/low/high/close, `price` (trade OHLC, null when no trade), `volume_fp`, `open_interest_fp`. OpenAPI `security: []`.
  Markets settled before the historical cutoff "are only available via `GET /historical/markets/{ticker}/candlesticks`".
- **Batch candlesticks**, `GET /markets/candlesticks` (https://docs.kalshi.com/api-reference/market/batch-get-market-candlesticks):
  "up to 100 market tickers per request", "at most 10,000 candlestick periods in total"; `security: []` but a 401 response
  is listed (to test on one recorded request before relying on it).
- **Historical tier** (https://docs.kalshi.com/getting_started/historical_data): cutoffs from `GET /historical/cutoff`,
  "regularly updated, advancing forward"; `GET /historical/markets`, `/historical/markets/{ticker}/candlesticks`
  (https://docs.kalshi.com/api-reference/historical/get-historical-market-candlesticks: same 1/60/1440, same 5,000, bid/ask
  OHLC, `security: []`), `GET /historical/trades`. The last cutoff on disk (2026-10-08) was `market_settled_ts`
  2026-08-09, so this season's markets are on the live tier today; settled ones stay available, they only move tier.
- **Trades**, `GET /markets/trades` (https://docs.kalshi.com/api-reference/market/get-trades): `ticker`, `min_ts`, `max_ts`
  (seconds), `limit` up to 1000, cursor; fields include `created_time`, `yes_price_dollars`, `count_fp`; `security: []`.
- **Rate limits** (https://docs.kalshi.com/getting_started/rate_limits): Basic tier 20 reads/s; "unauthenticated public
  requests have separate limits" whose values are not stated; 429 without `Retry-After`, "no penalty or cooldown", use
  exponential backoff. We stay unauthenticated, so the safe pace is our own measured one.
- **Evidence from our own store**: the 15-s poller's unauthenticated 1-min candles for 12-01 game winners have one row per
  minute over the whole span (e.g. 428 of 428 minutes, trade fields null on 0-10 minutes), so minutes without a trade
  still carry bid/ask. Not checked for thin prop markets.

### the-odds-api.com (https://the-odds-api.com/liveapi/guides/v4/, plans at https://the-odds-api.com/#get-access)

- Historical odds `GET /v4/historical/sports/{sport}/odds`: "available from June 6th 2020, with snapshots taken at 10
  minute intervals. From September 2022 ... at 5 minute intervals"; cost "10 x [number of markets specified] x [number of
  regions specified]"; "only available on paid usage plans".
- Historical event odds `GET /v4/historical/sports/{sport}/events/{eventId}/odds`: additional markets (player props,
  alternates, periods) "after 2023-05-03T05:30:00Z", "Snapshots are available at 5 minute intervals", cost
  "10 x [number of unique markets returned] x [number of regions specified]".
- Historical events `GET /v4/historical/sports/{sport}/events`: "costs 1 ... If no events are found, it will not cost."
- Headers `x-requests-remaining`, `x-requests-used`, `x-requests-last`.
- Plans (get-access): 20K $30, 100K $59, **5M $119** (ours per the repo), 15M $249; historical "available on paid usage plans".

Not the same company as theoddsapi.com (`api.theoddsapi.com`), the vendor of the 2026-10-10 mix-up; nothing here concerns it.

## 4. Cost and feasibility of backfilling each gap

| Gap | Source and request | Requests | Credits / dollars | Wall time | Recovers | Resolution vs live |
|---|---|---|---|---|---|---|
| Kalshi 15-min snapshot, all 73 gaps (622 ticks, about 1.49M rows; 49,844 markets open in a gap, 194,526 market-gap pairs, 25.7M open market-minutes) | batch 1-min candles, 100 tickers and 10,000 periods per call | about 2,600-5,000 | 0 (public, unauthenticated) | 45-85 min at 1 request/s; 11-21 min at the config's 4/s (unauthenticated limit unknown) | bid, ask, last, volume, open interest at every missed tick, if candles exist for thin prop markets (unverified) | finer: 1-min close bid/ask instead of an instant 15-min poll. Not identical: a candle close is the quote at minute end, the live poll is the quote at poll time |
| same, single-ticker route (fallback if batch needs a key) | 1-min candles per market, at most 5,000 minutes per call | about 50k-100k | 0 | 14-28 h at 1/s | same | same |
| Same, only game windows (T-6h..tip, the 349 pre-tip game-h) | batch | about 1/3 of the above (estimate) | 0 | under 30 min | the part that matters for pre-tip price history | same |
| Kalshi 15-s game-winner candles 11-24..11-29 | trades by ticker and window + 1-min candles | a few hundred | 0 | minutes | every trade print (true candles); quotes only at 1 min | 15-s quote points are lost for good; trade candles complete |
| Books: T-60 + close for the 58 / 63 games, 7 core markets, 3 regions | historical event odds at the T-60 and close timestamps + 1 events call each | about 242 | about 25.5k credits (10 x 7 x 3 + 1, upper bound) | about 2 min at 0.35 s | the line as of the vendor's 5-min snapshot at or before the time | 5-min snapshot vs our exact-minute pull; same books |
| Same, the full 89-market set | same | about 242 | about 287k-323k credits (live calls cost 237-267; x10) | about 2 min | all groups incl. alternates and periods | same |
| Same, Pinnacle player props only (eu, 4 markets) | same | about 116 | about 4.7k credits | 1 min | Pinnacle T-60 props | same |
| Every missed scheduled point (1,896 slots, over-count) | same | about 3,800 | core about 400k; full set up to about 5.06M (more than the whole plan) | 25 min | the whole schedule | same |
| Injury PDFs 11-03, 11-26/27, 11-29/30 | official.nba.com public PDFs | about 200 | 0 | minutes | the report text, if still posted | same file |
| Lineups | none | n/a | n/a | n/a | nothing: no history exists | n/a |

**Money:** the Kalshi and injury backfills cost nothing. The book backfills cost credits from the prepaid START 5M plan
(4,956,935 left this period; live use about 0.75M a month), so the core and Pinnacle options add **no new dollars**; the
"every point, full set" option would exceed the plan and need the 15M plan ($249/month): money, Devin's decision, not
recommended. Nothing was spent.

## 5. Design: self-healing capture (design only)

**Shape.** One small module per vendor, `nba/kalshi/backfill.py` and `nba/odds/backfill.py`, each a pure "detect, plan,
fetch, write" pass run by a new launchd job `local.nba.capture-heal` (StartInterval 900, RunAtLoad true) and by hand.
Not inside the live jobs: a live tick never waits on a backfill, and a backfill never takes a live store's write slot.

1. **Detect.** Read the live store read-only: newest good row per stream (Kalshi `max(ts)` with `source='live'`; books:
   per tipped game, scheduled kinds with no `ok` row in `live_capture_log`). A gap = consecutive live captures further
   apart than twice the cadence, or a scheduled (game, kind) missing after its window closed.
2. **Plan.** Turn gaps into requests (Kalshi: batch of up to 100 tickers x 10,000 periods; books: one historical event call
   per (game, kind) at the kind's nominal time). Sort by value: pre-tip windows of games in the last 72 h first. Price each
   request before it runs (books: 10 x markets x regions + 1).
3. **Cap.** Books: a daily backfill cap in `configs/odds_live.yaml` (proposed `backfill_daily_max_credits: 30000`) inside
   the existing `daily_max_credits` and `min_server_remaining`, and never while a slate game is within the close guard
   (`close_guard_min`); the live close always has priority. Kalshi: 1 request/s, stop on the second 429 and resume next
   tick (the 15-s poller's cooldown logic, reused). A run that hits its cap stops and leaves the rest for tomorrow.
4. **Idempotent and resumable.** Request key = pure function of (endpoint, params); a JSONL state file per vendor records
   each key's outcome (the `history_pull.py` pattern and `nba/kalshi/client.fetch_cached_json`); a rerun re-reads raw at 0
   cost. Rows keyed on (source, ticker or game, vendor time) with replace-on-reingest.
5. **Raw write-once** in its own dated folder: `data/kalshi/raw_backfill/<UTC fetch date>/...json.gz`,
   `data/odds/raw/the_odds_api_backfill/<UTC fetch date>/...json.gz`; written before parsing, never overwritten.
6. **Separate stores, marked rows.** New files `data/kalshi/kalshi_backfill.duckdb` (table `kalshi_prices_backfill`) and
   `data/odds/odds_backfill.duckdb` (table `book_odds_backfill`), never `kalshi_prices` or `live_book_odds`. Every row
   carries `capture_mode = 'backfill'`, `vendor_ts` (candle `end_period_ts` / the-odds-api `snapshot_ts` and per-book
   `last_update`), `fetched_at` (ours, always after the fact), `gap_id`, and `raw_file`. A union view for display may
   expose both, with `capture_mode` always visible.
7. **Watchdog.** The heal job writes its own heartbeat and a line per run (gaps found, requests, credits, rows); an
   unhealed gap older than 24 h is an alert.

**What LINE_CAL_LIVE accepts (frozen; not edited).** Section 3, item 1: legs are production prop rows scored in
`forward_scores`, season 2026, pts/reb/ast/fg3m, "joined to Pinnacle's main line from its `t60` snapshot (newest t60
`received_at` strictly before tip ...), lead >= 55 min, x.5 lines only", reading `live_book_odds`. So only rows our live
capture received before tip qualify. A backfilled row's `fetched_at` is after tip, so it fails on its own, but if a
writer ever put the vendor time into `received_at` or wrote `snapshot_kind='t60'` into `live_book_odds`, it would pass
silently, add games and legs, and move the rule's one-look date (the >= 200 games / >= 5,000 legs gate). Hence separate
stores, a distinct `capture_mode`, and a test that fails if any backfill writer can reach `live_book_odds` or
`kalshi_prices`. The same holds for every frozen rule (FORWARD_PREREG_2026_27 scorecard, CAL_FORWARD, GAME_SCRIPTS_FORWARD,
INGAME_LINE_CAL_FWD): **backfilled rows never enter a frozen rule's population.**

**Honest uses of backfilled data:** price history on screen (labelled "filled in later from the vendor's archive");
closing-line and line-movement comparisons that are about the market itself; coverage reports; new rules pre-registered
after today that declare backfill in their population and say how they treat it. **Not:** anything that claims "known
before tip" or "captured live" (forward scorecard, calibration tests, JARVIS, alerts, EV, paper trades), and no
retro-scoring of an earlier prediction with a line it never saw.

## 6. Prevention

Evidence:
- **launchd after sleep** (`man launchd.plist`): StartInterval "If the system is asleep during the time of the next
  scheduled interval firing, that interval will be missed"; StartCalendarInterval firings missed in sleep "will be
  coalesced into one event upon wake". So the snapshot, pulls, lineups, candles and live-capture launchers simply skip
  sleep time and resume at the next interval after wake; the pretip calendar runs once on wake. Nothing catches up.
- **Crash restart:** no plist has `KeepAlive`. Interval jobs "self-heal" at the next tick (2-15 min); the long-running
  candles and live-capture runs are restarted by their launchers within 10 min inside the window (stale-lock clearing).
  Data lost in between is not refetched.
- **Power:** `pmset -g custom`: AC `sleep 0`, **Battery `sleep 1`** (one minute idle), `standby 1`, `hibernatemode 3`,
  `powernap 1`. Now on AC at 100%. `caffeinate -i` (used by live capture) does not stop sleep on battery with the lid
  closed (the watchdog already says so).

Smallest set of changes, per gap:

| Gap | Would have prevented it |
|---|---|
| E2 battery 11-25..11-30, E3 12-01, E1 battery days | AC power; or (Devin's terminal) `sudo pmset -b sleep 0` so battery idle does not sleep (does not help a closed lid or a dead battery); plus an alert at "on battery and charge < 30% on a game day" with the watchdog's existing channel |
| Odds key deactivated 11-14..11-16 | a billing check: the watchdog alerts on the first 401 `DEACTIVATED_KEY` (it currently surfaces as `rc=4` lines) and a calendar reminder before the plan renews; the card or plan is Devin's |
| 10-21 store-lock fights | already fixed by later store-retry settings (`configs/pulls.yaml` `store_retries`); nothing new |
| Every gap, after the fact | the heal job of section 5 |

**Off the laptop (at most two):**

| Option | Monthly cost | What moves | What stays | Fit |
|---|---|---|---|---|
| A. The home mini PC already decided 2026-10-14 (Intel N100/N150, 16 GB, Ubuntu 24.04, wired, small UPS) | about $250 once (DECISIONS 2026-10-14), plus power (a few dollars, unmeasured) | every capture job (Kalshi snapshot, candles, live capture, books, lineups, injury PDFs) and later the pipeline; `ops/vm/bootstrap.sh`, `install_cron.sh`, `sync_from_mac.sh`, `check_vm_reachability.sh` already exist | analysis, fits, app dev on the Mac | local, residential IP (stats.nba.com), keys in that box's environment only, read-only GETs: fits all rules |
| B. Free Oracle Always-Free VM (already kept for the public API) running only the market capture | $0 | Kalshi snapshot + candles, the-odds-api capture | everything that touches stats.nba.com (datacenter-IP risk) | free, but splits writers across two machines (stores must sync back), puts the odds key on a cloud box, and mixes the internet-facing API with capture against the 10-14 security split |

**Recommendation: A**, the decision already taken, as the cure; meanwhile the free `pmset -b sleep 0` plus a low-battery
alert, and the heal job for whatever still slips through. Not B.

## 7. Live path vs additive

| Piece | Touches live path? | Needs |
|---|---|---|
| `nba/kalshi/backfill.py`, `nba/odds/backfill.py`, their stores, tests on recorded fixtures | no (new files, new stores; read-only on live stores) | review |
| new launchd job `local.nba.capture-heal` + `ops/` launcher | yes (ops/, launchd) | replay oracle unchanged and Devin's go; install is Devin's terminal step |
| watchdog: heal heartbeat, `DEACTIVATED_KEY` alert, low-battery alert | yes (`nba/ops/watchdog`, ops/) | oracle + Devin's go |
| `configs/odds_live.yaml` `backfill_daily_max_credits` | yes (configs) | oracle + Devin's go |
| `pmset -b sleep 0` | machine setting | Devin |
| display union view / app "filled in later" label | app only | app review |
| one-off backfill runs (Kalshi, injury PDFs, books) | no (separate stores) | Devin's go for any credits |

## Decisions for Devin (each with a default)

1. Battery sleep: run `sudo pmset -b sleep 0` on game days or keep AC. **Default: AC rule stays; add `pmset -b sleep 0`.**
2. Build the heal job (Kalshi first, 0 dollars). **Default: yes, additive modules first; the launchd install after the oracle.**
3. Spend plan credits on the book backfill. **Default: Pinnacle props T-60 + core close for the 58-63 games, about 30k credits of the 4.96M left; no plan upgrade.**
4. Mini PC purchase (decided 10-14, deferred). **Default: buy it; exact model and store URL to be named before buying.**
5. The 11-14 key deactivation: check the card or plan status. **Default: Devin checks the account; we add the 401 alert.**
6. Prop price history job install (merged, not installed, adversary re-check pending). **Default: re-check first, then install.**

## Could not verify

- Unauthenticated Kalshi rate limit (docs do not state it); whether the batch candlestick route works without a key
  (spec `security: []` but lists 401); whether 1-min candles exist for every minute of thin prop markets; the current
  `/historical/cutoff` value (not called; last on disk 2026-08-09 from 10-08).
- Causes of the 7 missed closes on 11-02, 11-04, 11-09; of E1 snapshot gaps beyond the alerts quoted; sleep evidence before
  11-25 (pmset log starts 2026-11-25 12:53 CT).
- Whether the-odds-api.com historical snapshots for 11-14/15 include every book we capture live (expected yes, not tested).
- Whether the league still serves the 11-29/30 injury PDFs.
- The split of the 18,823 missing T-60 rows by cause (needs forward_scores).
- Mini-PC running cost per month (power not measured).
